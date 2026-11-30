"""Host the existing signalling protocol in the single-worker Railway process."""
from __future__ import annotations

import asyncio
from functools import lru_cache
import importlib.util
import os
from pathlib import Path
from urllib.parse import urlsplit

from starlette.responses import JSONResponse

PREFIX = '/api/live-partner/signaling'


async def session_authorized(identity):
    from .db import pool
    from uuid import UUID
    try:
        session_id, user_id, peer_id = (UUID(identity[key]) for key in ('sessionId','userId','peerId'))
        async with asyncio.timeout(2):
            db=await pool()
            async with db.acquire() as con:
                return bool(await con.fetchval("""SELECT EXISTS(
                    SELECT 1 FROM live_partner_sessions s
                    JOIN users a ON a.id=s.user_a JOIN users b ON b.id=s.user_b
                    WHERE s.id=$1 AND s.ended_at IS NULL
                      AND ((s.user_a=$2 AND s.user_b=$3) OR (s.user_a=$3 AND s.user_b=$2))
                      AND a.account_status='active' AND b.account_status='active'
                )""",session_id,user_id,peer_id))
    except Exception:
        return False


def configuration() -> tuple[str, str] | None:
    secret = os.getenv('LIVE_PARTNER_SIGNAL_SECRET', '')
    public = os.getenv('PUBLIC_BASE_URL', '').rstrip('/')
    endpoint = urlsplit(public)
    if len(secret) < 32 or endpoint.scheme != 'https' or not endpoint.netloc or endpoint.path:
        return None
    return secret, public


def hosted_url() -> str | None:
    settings = configuration()
    return 'wss://' + urlsplit(settings[1]).netloc + PREFIX + '/signal' if settings else None


@lru_cache(maxsize=1)
def relay(secret: str, origin: str):
    # The standalone service lives in a legacy directory with a hyphen. Load
    # that trusted file so both deployments retain one protocol implementation.
    source = Path(__file__).resolve().parents[2] / 'live-signal' / 'server.py'
    spec = importlib.util.spec_from_file_location('learners_area_signal', source)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.create_app(secret=secret, allowed_origins=[origin], authorize=session_authorized)


async def dispatch(scope, receive, send):
    settings = configuration()
    if not settings:
        if scope['type'] == 'websocket':
            await send({'type': 'websocket.close', 'code': 1008})
        else:
            await JSONResponse({'error': 'realtime_not_configured'}, 503,
                               headers={'Cache-Control': 'private, no-store'})(scope, receive, send)
        return
    child = dict(scope)
    child['path'] = scope['path'][len(PREFIX):] or '/'
    await relay(*settings)(child, receive, send)
