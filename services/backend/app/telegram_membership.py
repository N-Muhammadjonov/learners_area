"""Share only in-flight membership checks in the current worker."""
from __future__ import annotations

import asyncio
from weakref import WeakKeyDictionary

import httpx


_in_flight = WeakKeyDictionary()


async def _request_membership(token: str, chat_id: str, telegram_user_id: str) -> str:
    try:
        async with asyncio.timeout(5), httpx.AsyncClient(timeout=5) as client:
            response = await client.get(f'https://api.telegram.org/bot{token}/getChatMember',
                                        params={'chat_id': chat_id, 'user_id': telegram_user_id})
            payload = response.json()
    except (httpx.HTTPError, TimeoutError, ValueError):
        return 'unavailable'
    member = payload.get('result') if isinstance(payload, dict) else None
    if not response.is_success or not isinstance(member, dict) or not payload.get('ok'):
        return 'unavailable'
    status = member.get('status')
    if status in ('creator', 'administrator', 'member') or (
            status == 'restricted' and member.get('is_member') is True):
        return 'ok'
    if status in ('restricted', 'left', 'kicked'):
        return 'not_subscribed'
    return 'unavailable'


async def membership_status(token: str, chat_id: str, telegram_user_id: str) -> str:
    if not token:
        return 'unavailable'
    loop = asyncio.get_running_loop()
    tasks = _in_flight.setdefault(loop, {})
    key = token, chat_id, telegram_user_id
    task = tasks.get(key)
    if task is None or task.done():
        task = loop.create_task(_request_membership(*key))
        tasks[key] = task

        def finished(completed):
            if tasks.get(key) is completed:
                del tasks[key]
            if not completed.cancelled():
                completed.exception()

        task.add_done_callback(finished)
    return await asyncio.shield(task)
