"""Reuse aggregate results within the same PostgreSQL visibility snapshot."""
from __future__ import annotations

import asyncio
from collections import OrderedDict
from collections.abc import Awaitable, Callable
from datetime import datetime

from .tuition_ledger import business_date

_reports: OrderedDict[tuple, dict] = OrderedDict()
_pending: dict[tuple, asyncio.Future[dict | None]] = {}
_max_reports = 32


async def report_values(key: tuple, read: Callable[[datetime], Awaitable[dict]], observed: datetime) -> dict:
    while True:
        cached = _reports.get(key)
        if cached is not None:
            _reports.move_to_end(key)
            return cached
        pending = _pending.get(key)
        if pending is None:
            break
        result = await asyncio.shield(pending)
        if result is not None:
            return result

    # Evaluate on the caller's already-pinned connection. Other requests for
    # this snapshot can wait for the aggregate without executing it again.
    pending = asyncio.get_running_loop().create_future()
    _pending[key] = pending
    values = None
    try:
        values = await read(observed)
        _reports[key] = values
        if len(_reports) > _max_reports:
            _reports.popitem(last=False)
        return values
    finally:
        del _pending[key]
        pending.set_result(values)


async def read_report(conn, key, read, *, timestamp_field):
    # The caller starts a read-only repeatable-read transaction. Its first
    # query pins visibility before inspecting the cache or reading any totals.
    state = await conn.fetchrow("""SELECT pg_current_snapshot()::text AS snapshot,
        pg_postmaster_start_time() AS server_started, current_database() AS database,
        inet_server_addr()::text AS server_address, current_user AS database_role,
        transaction_timestamp() AS observed""")
    observed = state['observed']
    key = (state['database'], state['server_address'], state['server_started'],
           state['database_role'], business_date(observed), key, state['snapshot'])
    values = await report_values(key, read, observed)
    return {**values, timestamp_field: observed.isoformat()}
