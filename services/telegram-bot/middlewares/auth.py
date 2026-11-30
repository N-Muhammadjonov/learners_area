from collections import OrderedDict
from typing import Any, Awaitable, Callable
from uuid import uuid4

from aiogram import BaseMiddleware
from aiogram.types import CallbackQuery, Message, TelegramObject, Update
from aiohttp.web import HTTPServiceUnavailable

from services.api_client import api_client

_SEEN: OrderedDict[int, None] = OrderedDict()
_INFLIGHT: set[int] = set()


def _remember(update_id: int) -> bool:
    if update_id in _SEEN:
        return False
    _SEEN[update_id] = None
    if len(_SEEN) > 5000:
        _SEEN.popitem(last=False)
    return True


class DedupMiddleware(BaseMiddleware):
    async def __call__(
        self,
        handler: Callable[[TelegramObject, dict[str, Any]], Awaitable[Any]],
        event: TelegramObject,
        data: dict[str, Any],
    ) -> Any:
        update_id = getattr(event, "update_id", None)
        if isinstance(event, Update):
            update_id = event.update_id
        if not isinstance(update_id,int):
            return await handler(event,data)
        if update_id in _SEEN:
            return None
        if update_id in _INFLIGHT:
            raise HTTPServiceUnavailable(text="update is still processing")
        _INFLIGHT.add(update_id)
        lease=str(uuid4())
        try:
            state=await api_client.update_lease(update_id,"claim",lease)
            if state=="completed":
                _remember(update_id)
                return None
            if state!="claimed":
                raise HTTPServiceUnavailable(text="temporarily unavailable")
            result=await handler(event,data)
            completed=await api_client.update_lease(update_id,"complete",lease)
            if completed!="completed":
                raise HTTPServiceUnavailable(text="temporarily unavailable")
            _remember(update_id)
            return result
        finally:
            _INFLIGHT.discard(update_id)


class AuthMiddleware(BaseMiddleware):
    async def __call__(
        self,
        handler: Callable[[TelegramObject, dict[str, Any]], Awaitable[Any]],
        event: TelegramObject,
        data: dict[str, Any],
    ) -> Any:
        message = event if isinstance(event, Message) else getattr(event, "message", None)
        from_user = getattr(event, "from_user", None)
        if (not isinstance(message, Message) or not from_user or
                message.chat.type != "private" or message.chat.id != from_user.id):
            if isinstance(event, CallbackQuery):
                await event.answer()
            return None
        user = None
        bot_access = {"isPrimaryOwner": False, "permissions": [], "active": False}
        contact = None
        backend_error = False
        if isinstance(event, (Message, CallbackQuery)):
            telegram_user_id = str(from_user.id)
            try:
                payload = await api_client.get_user(telegram_user_id)
            except Exception:
                payload = None
                backend_error = True
            if payload:
                user = payload.get("user")
                bot_access = payload.get("botAccess") or bot_access
                contact = payload.get("contact")
            if isinstance(event, Message) and event.chat and not backend_error:
                try:
                    await api_client.sync_contact(
                        {
                            "telegramUserId": telegram_user_id,
                            "chatId": str(event.chat.id),
                            "username": from_user.username,
                            "firstName": from_user.first_name,
                            "lastName": from_user.last_name,
                            "languageCode": from_user.language_code,
                            "restarted": bool(event.text and event.text.startswith("/start")),
                        }
                    )
                except Exception:
                    pass
        data["db_user"] = user
        data["bot_access"] = bot_access
        data["contact"] = contact
        data["backend_error"] = backend_error
        return await handler(event, data)


def allows(bot_access: dict | None, permission: str) -> bool:
    if not bot_access or bot_access.get("backendError"):
        return False
    if bot_access.get("isPrimaryOwner"):
        return True
    return permission in (bot_access.get("permissions") or [])


def denial_key(bot_access: dict | None, backend_error: bool, permission: str | None = None) -> str | None:
    if backend_error:
        return "temporary_error"
    if permission and not allows(bot_access, permission):
        return "no_permission"
    return None
