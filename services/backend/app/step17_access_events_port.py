"""GET /api/auth/changes -- Postgres LISTEN-backed invalidation SSE.

One subscription per browser stream; the listener does not confer authorization.
"""
import asyncio
import os
import time
from fastapi import APIRouter, Request
from fastapi.responses import StreamingResponse
from . import main as core
router=APIRouter()
from .access_events import LIVE_ACCESS_CHANGED, bus, access_event_user_id

SESSION_REVOKED = b'event: session-revoked\ndata: {}\n\n'

@router.get('/api/auth/changes')
async def changes(req:Request):
    dsn=os.environ.get('AUTH_EVENTS_DATABASE_URL','').strip() or os.environ.get('DATABASE_URL','').strip()
    if not dsn:return core.j({'error':'access_events_disabled'},503)
    authority=await core.current_authority(req)
    if not authority:return core.j({'error':'unauthenticated'},401)
    live_access_event = (b'event: live-access-changed\ndata: {}\n\n'
                         if req.query_params.get('contentEvents') == '1'
                         else b'event: access-changed\ndata: {}\n\n')
    async def stream():
        user_id=str(authority['user']['id'])
        events=await bus.subscribe(user_id,dsn,authority['authVersion'])
        try:
            yield b'retry: 5000\n\n'
            if not await bus.ready(dsn):
                yield b'event: unavailable\ndata: {}\n\n'
                return
            # LISTEN is established before this second snapshot, closing the
            # gap between the first access check and the event subscription.
            core.forget_authority(req)
            latest=await core.current_authority(req)
            if not latest:
                yield SESSION_REVOKED
                return
            yield b'event: ready\ndata: {}\n\n'
            while (remaining := authority['expiresAt'] - time.time()) > 0:
                try:
                    event = await asyncio.wait_for(events.get(), timeout=min(25, remaining))
                except asyncio.TimeoutError:
                    if authority['expiresAt'] > time.time():
                        yield b': keep-alive\n\n'
                    continue
                if event == LIVE_ACCESS_CHANGED:
                    yield live_access_event
                    continue
                # This stream is bound to one account and cookie. Another
                # device's logout can leave this exact session valid.
                core.forget_authority(req)
                if not await core.current_authority(req):
                    break
            yield SESSION_REVOKED
        finally:
            await bus.unsubscribe(user_id,events)
    return StreamingResponse(stream(),media_type='text/event-stream',headers={
        'Cache-Control':'private, no-store, no-transform','X-Accel-Buffering':'no',
        'Content-Type':'text/event-stream; charset=utf-8'})

def install(app):app.include_router(router)
