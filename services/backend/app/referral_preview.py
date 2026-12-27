"""A shareable invitation. Viewing or scanning never records a referral."""
from functools import lru_cache
from html import escape
from io import BytesIO
import os
import re

from fastapi.responses import HTMLResponse, Response
from starlette.concurrency import run_in_threadpool

from . import main as core
from .seo import canonical_home


BOT_NAME = re.compile(r"[A-Za-z][A-Za-z0-9_]{4,31}")
REFERRAL_CODE = re.compile(r"[A-Za-z0-9_-]{24}")


def referral_bot():
    name = os.getenv("TELEGRAM_BOT_USERNAME", "").strip().lstrip("@")
    if not BOT_NAME.fullmatch(name):
        raise ValueError("referral_bot_not_configured")
    return name


def bot_link(bot, code):
    return f"https://t.me/{bot}?start=r_{code}"


def share_link(code):
    return f"{canonical_home()}invite/{code}"


@lru_cache(maxsize=256)
def qr_png(target):
    # Local encoding. Keep the four-module white margin even when scaled down.
    import segno
    stream = BytesIO()
    qr = segno.make_qr(target, error="m")
    qr.save(stream, kind="png", scale=14, border=4, dark="#08172e", light="#ffffff")
    return stream.getvalue()


async def active_invite(code):
    db = await core.pool()
    async with db.acquire() as con:
        return await con.fetchval(
            """SELECT 1 FROM coin_referral_codes c JOIN users u ON u.id=c.user_id
               WHERE c.code=$1 AND u.account_status='active'
               AND u.role IN ('student','teacher','admin','owner')""", code)


async def preview_response(path):
    parts = path.split("/")
    if (len(parts) not in (3, 4) or (len(parts) == 4 and parts[3] != "qr.png")
            or not REFERRAL_CODE.fullmatch(parts[2])):
        return Response(status_code=404, headers=core.PRIVATE)
    code = parts[2]
    try:
        url = share_link(code)
        target = bot_link(referral_bot(), code)
        if not await active_invite(code):
            return Response(status_code=404, headers=core.PRIVATE)
    except Exception:
        return Response(status_code=503, headers=core.PRIVATE)

    headers = {"X-Robots-Tag": "noindex, nofollow, noarchive",
               "Cache-Control": "public, max-age=300"}
    if len(parts) == 4:
        return Response(await run_in_threadpool(qr_png, target), media_type="image/png", headers=headers)
    title = "Learners Area · Do‘stingiz sizni taklif qildi"
    description = "IELTS mashqlariga qo‘shiling. QR-kodni skanerlang yoki Telegram orqali taklifni oching."
    image = escape(url + "/qr.png")
    return HTMLResponse(f"""<!doctype html>
<html lang="uz"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>{title}</title><meta name="description" content="{description}">
<meta property="og:type" content="website"><meta property="og:site_name" content="Learners Area">
<meta property="og:title" content="{title}"><meta property="og:description" content="{description}">
<meta property="og:url" content="{escape(url)}"><meta property="og:image" content="{image}">
<meta property="og:image:type" content="image/png"><meta property="og:image:alt" content="Telegram taklifi uchun QR-kod">
<meta name="twitter:card" content="summary"><meta name="twitter:image" content="{image}">
<style>
*{{box-sizing:border-box}}
body{{margin:0;display:grid;place-items:center;min-height:100svh;background:radial-gradient(ellipse at 20% 0%,#143e64,transparent 65%),#060e21;color:#f6faff;font:16px/1.55 system-ui}}
main{{width:min(92%,430px);margin:24px auto;text-align:center;padding:clamp(18px,5vw,34px);background:#132343ad;border:1px solid #95cbff40;border-radius:32px}}
strong{{color:#7df9ee;letter-spacing:.13em;font-size:13px}}h1{{font-size:clamp(25px,6vw,33px);line-height:1.15;letter-spacing:-.04em}}
p{{color:#cbdaef}}img{{display:block;width:min(100%,248px);height:auto;margin:24px auto;border-radius:16px}}
a{{display:block;padding:14px 12px;border-radius:32px;background:linear-gradient(105deg,#7df9ee,#81a2ff);font-weight:700;text-decoration:none;color:#08172e}}
a:focus-visible{{outline:3px solid white;outline-offset:4px}}
@media(hover:hover) and (prefers-reduced-motion:no-preference){{a{{transition:translate .2s,box-shadow .2s}}a:hover{{translate:0 -3px;box-shadow:0 9px 26px #6acbff44}}}}
</style></head><body>
<main><strong>LEARNERS AREA</strong><h1>Do‘stingiz sizni taklif qildi</h1><p>{description}</p>
<img src="{image}" alt="Telegram taklifi uchun QR-kod">
<a rel="noreferrer" href="{escape(target)}">Telegramda ochish ↗</a>
</main></body></html>""", headers=headers)
