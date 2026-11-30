import asyncio
import json
import logging
import signal
from contextlib import suppress

from aiohttp import web
from aiogram import Bot, Dispatcher
from aiogram.client.default import DefaultBotProperties
from aiogram.enums import ParseMode
from aiogram.fsm.storage.memory import MemoryStorage
from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup
from aiogram.webhook.aiohttp_server import SimpleRequestHandler, setup_application

from commands import install_commands
from config import config
from html_text import esc as _esc
from handlers.admission import admission_router
from handlers.channels import channels_router
from handlers.auth import auth_router
from handlers.guardian import guardian_router
from handlers.menu import menu_router
from handlers.owner import owner_router
from handlers.panel import panel_router
from handlers.parents import parents_router
from handlers.support import support_router
from middlewares.auth import AuthMiddleware, DedupMiddleware
from owner_callbacks import notice_button_specs
from services.api_client import api_client

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s %(message)s")
logging.getLogger("aiogram").setLevel(logging.WARNING)
logging.getLogger("aiogram.event").setLevel(logging.WARNING)
log = logging.getLogger("learners-bot")

ALLOWED_UPDATES = ["message", "callback_query", "my_chat_member"]
BACKEND_RELEASE_TIMEOUT = 240
BACKEND_RELEASE_POLL = 3


def _notice_markup(notice: dict) -> InlineKeyboardMarkup | None:
    specs = notice_button_specs(notice.get("type"), notice.get("correlationId"))
    if not specs:
        return None
    return InlineKeyboardMarkup(
        inline_keyboard=[[InlineKeyboardButton(text=label, callback_data=data) for label, data in specs]]
    )


def build_dispatcher() -> Dispatcher:
    # Chat compose state may live in memory. Outbound confirms do not: they are
    # server drafts bound to the actor, target and expiry.
    dp = Dispatcher(storage=MemoryStorage())
    dp.update.outer_middleware(DedupMiddleware())
    dp.message.outer_middleware(AuthMiddleware())
    dp.callback_query.outer_middleware(AuthMiddleware())
    dp.include_router(guardian_router)  # before auth_router: its contact handler is state-bound
    dp.include_router(auth_router)
    dp.include_router(owner_router)
    dp.include_router(channels_router)
    dp.include_router(menu_router)
    dp.include_router(admission_router)
    dp.include_router(support_router)
    dp.include_router(parents_router)
    dp.include_router(panel_router)
    return dp


async def _deliver_broadcasts(bot: Bot) -> None:
    deliveries = await api_client.claim_broadcasts()
    results = []
    for item in deliveries:
        delivery = {"deliveryId": item["deliveryId"], "leaseVersion": item.get("leaseVersion")}
        try:
            sent = await bot.send_message(int(item["chatId"]), _esc(item.get("text") or ""))
            results.append({**delivery, "status": "sent", "telegramMessageId": str(sent.message_id)})
        except Exception as exc:
            text = str(exc).lower()
            retry = getattr(exc, "retry_after", None)
            blocked = "blocked" in text or "chat not found" in text or "user is deactivated" in text
            results.append({
                **delivery,
                "status": "blocked" if blocked else "failed",
                "error": "delivery_failed",
                "retryAfterSeconds": retry,
            })
    if results:
        await api_client.report_broadcasts(results)


async def _deliver_guardian_messages(bot: Bot) -> None:
    # Parent messages: only rows of batches a human already approved; failures are retried by the backend.
    parent_results = []
    for item in await api_client.claim_guardian_deliveries():
        try:
            parent_markup = InlineKeyboardMarkup(inline_keyboard=[[
                InlineKeyboardButton(text="↩️ Javob qaytarish", callback_data=f"gmr:{item['deliveryId']}")
            ]])
            sent = await bot.send_message(int(item["chatId"]), _esc(item.get("text") or ""),
                                         reply_markup=parent_markup)
            parent_results.append({"deliveryId": item["deliveryId"], "status": "sent", "telegramMessageId": str(sent.message_id)})
        except Exception as exc:
            text = str(exc).lower()
            blocked = "blocked" in text or "chat not found" in text or "user is deactivated" in text
            parent_results.append({"deliveryId": item["deliveryId"], "status": "blocked" if blocked else "failed",
                                   "error": "delivery_failed", "retryAfterSeconds": getattr(exc, "retry_after", None)})
    if parent_results:
        await api_client.report_guardian_deliveries(parent_results)


async def _deliver_guardian_replies(bot: Bot) -> None:
    # Replies are always queued by an explicit Telegram message; the backend
    # checks the original sender and live student/guardian relationship.
    reply_results = []
    for item in await api_client.claim_guardian_replies():
        try:
            markup = InlineKeyboardMarkup(inline_keyboard=[[
                InlineKeyboardButton(text="↩️ Javob qaytarish", callback_data=f"gmr:{item['deliveryId']}")
            ]])
            sent = await bot.send_message(int(item["chatId"]), _esc(item.get("text") or ""),
                                          reply_markup=markup)
            reply_results.append({"replyId": item["replyId"], "status": "sent",
                                  "telegramMessageId": str(sent.message_id)})
        except Exception as exc:
            detail = str(exc).lower()
            blocked = "blocked" in detail or "chat not found" in detail or "user is deactivated" in detail
            reply_results.append({"replyId": item["replyId"],
                                  "status": "blocked" if blocked else "failed",
                                  "retryAfterSeconds": getattr(exc, "retry_after", None)})
    if reply_results:
        await api_client.report_guardian_replies(reply_results)


async def _deliver_notices(bot: Bot) -> None:
    notices = await api_client.claim_notices()
    notice_results = []
    for notice in notices:
        delivery = {"id": notice["id"], "leaseVersion": notice.get("leaseVersion")}
        if notice.get("unavailable") or not notice.get("chatId"):
            notice_results.append({**delivery, "status": "blocked", "error": "unavailable"})
            continue
        try:
            body = notice.get("body") or ""
            markup = _notice_markup(notice)
            await bot.send_message(
                int(notice["chatId"]),
                f"{_esc(notice.get('title'))}\n{_esc(body)}".strip(),
                reply_markup=markup,
            )
            notice_results.append({**delivery, "status": "sent"})
        except Exception as exc:
            blocked = "blocked" in str(exc).lower()
            notice_results.append({**delivery, "status": "blocked" if blocked else "failed", "error": "delivery_failed"})
    if notice_results:
        await api_client.report_notices(notice_results)


async def _delivery_loop(bot: Bot, stop: asyncio.Event) -> None:
    """Keep independent delivery queues running even when one backend call fails."""
    stages = (
        ("broadcasts", _deliver_broadcasts),
        ("guardian-messages", _deliver_guardian_messages),
        ("guardian-replies", _deliver_guardian_replies),
        ("notices", _deliver_notices),
    )
    while not stop.is_set():
        for label, handler in stages:
            try:
                await handler(bot)
            except asyncio.CancelledError:
                raise
            except Exception:
                log.exception("delivery stage failed: %s", label)
        try:
            await asyncio.wait_for(stop.wait(), timeout=3)
        except TimeoutError:
            continue

def health(_request: web.Request) -> web.Response:
    return web.json_response({"ok": True, "service": "learners-area-telegram-bot"})


async def ready(_request: web.Request) -> web.Response:
    try:
        ok = await api_client.ready()
    except Exception:
        ok = False
    if not ok:
        return web.json_response({"ok": False}, status=503)
    return web.json_response({"ok": True})


async def wait_for_backend_release(stop: asyncio.Event) -> bool:
    try:
        async with asyncio.timeout(BACKEND_RELEASE_TIMEOUT):
            while not stop.is_set():
                try:
                    if await api_client.ready():
                        return True
                except Exception:
                    pass
                with suppress(TimeoutError):
                    await asyncio.wait_for(stop.wait(), BACKEND_RELEASE_POLL)
    except TimeoutError:
        pass
    return False


async def _install_webhook(bot: Bot) -> None:
    secret = config.WEBHOOK_SECRET.get_secret_value() if config.WEBHOOK_SECRET else None
    await bot.set_webhook(
        url=f"{config.WEBHOOK_BASE_URL.rstrip('/')}{config.WEBHOOK_PATH}",
        secret_token=secret,
        allowed_updates=ALLOWED_UPDATES,
        drop_pending_updates=False,
    )


class CompletingWebhookHandler(SimpleRequestHandler):
    async def _handle_request(self, bot: Bot, request: web.Request) -> web.Response:
        try:
            async with asyncio.timeout(45):
                update = json.loads((await request.read()).decode("utf-8"))
                result = await self.dispatcher.feed_raw_update(bot=bot, update=update, **self.data)
        except TimeoutError:
            raise web.HTTPServiceUnavailable(text="update processing deadline reached") from None
        return web.Response(body=self._build_response_writer(bot=bot, result=result))


def webhook_handler(dispatcher: Dispatcher, bot: Bot) -> SimpleRequestHandler:
    secret = config.WEBHOOK_SECRET.get_secret_value() if config.WEBHOOK_SECRET else None
    return CompletingWebhookHandler(dispatcher=dispatcher, bot=bot, secret_token=secret,
                                    handle_in_background=False)


async def main() -> None:
    config.validate_startup()
    bot = Bot(token=config.TELEGRAM_BOT_TOKEN.get_secret_value(), default=DefaultBotProperties(parse_mode=ParseMode.HTML))
    dp = build_dispatcher()
    stop = asyncio.Event()
    worker: asyncio.Task | None = None
    runner: web.AppRunner | None = None
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGTERM, signal.SIGINT):
        with suppress(NotImplementedError):
            loop.add_signal_handler(sig, stop.set)
    try:
        if config.BOT_MODE == "webhook":
            # A candidate service must not claim the existing bot's webhook
            # until the production backend and migrations are ready.
            if not await wait_for_backend_release(stop):
                if stop.is_set():
                    return
                raise RuntimeError("production backend is not ready; webhook unchanged")
            identity = await bot.get_me()
            expected_username = (config.TELEGRAM_BOT_USERNAME or "").lstrip("@").lower()
            if not expected_username or (identity.username or "").lower() != expected_username:
                raise RuntimeError("existing bot identity mismatch; webhook unchanged")
            await _install_webhook(bot)
        await install_commands(bot)
        worker = asyncio.create_task(_delivery_loop(bot, stop))
        app = web.Application()
        app.router.add_get("/health", health)
        app.router.add_get("/ready", ready)
        if config.BOT_MODE == "webhook":
            webhook_handler(dp, bot).register(app, path=config.WEBHOOK_PATH)
            setup_application(app, dp, bot=bot)
        runner = web.AppRunner(app)
        await runner.setup()
        await web.TCPSite(runner, config.HOST, config.PORT).start()
        log.info("listening")
        if config.BOT_MODE == "webhook":
            await stop.wait()
        else:
            await dp.start_polling(bot, allowed_updates=ALLOWED_UPDATES)
    finally:
        stop.set()
        if worker:
            worker.cancel()
            with suppress(asyncio.CancelledError):
                await worker
        if runner:
            await runner.cleanup()
        await api_client.close()
        await bot.session.close()


if __name__ == "__main__":
    asyncio.run(main())
