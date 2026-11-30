"""Reuse aggregate results within the same PostgreSQL visibility snapshot."""
from __future__ import annotations

from collections import OrderedDict

from .tuition_ledger import business_date

_reports = OrderedDict()
_max_reports = 32


async def read_report(conn, key, read, *, timestamp_field):
    # The caller starts a read-only repeatable-read transaction. Its first
    # query pins visibility before inspecting the cache or reading any totals.
    state = await conn.fetchrow("""SELECT pg_current_snapshot()::text AS snapshot,
        pg_postmaster_start_time() AS server_started, current_database() AS database,
        inet_server_addr()::text AS server_address, current_user AS database_role,
        transaction_timestamp() AS observed""")
    observed = state['observed']
    key = (state['database'], state['server_address'], state['server_started'],
           state['database_role'], business_date(observed), key)
    snapshot = state['snapshot']
    entry = _reports.pop(key, None)
    if entry is not None and entry[0] == snapshot:
        values = entry[1]
    else:
        values = await read(observed)
    _reports[key] = snapshot, values
    if len(_reports) > _max_reports:
        _reports.popitem(last=False)
    return {**values, timestamp_field: observed.isoformat()}
