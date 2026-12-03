import asyncio
from datetime import datetime, timedelta, timezone
from uuid import uuid4

import pytest

from app.finance_report_snapshot import read_report


class SnapshotConnection:
    def __init__(self, database, *, snapshot='20:22:21', observed=None):
        self.state = {
            'snapshot': snapshot,
            'server_started': datetime(2026, 12, 1, tzinfo=timezone.utc),
            'database': database,
            'server_address': '127.0.0.1',
            'database_role': 'fixture',
            'observed': observed or datetime(2026, 12, 3, 10, tzinfo=timezone.utc),
        }

    async def fetchrow(self, _sql):
        return self.state


@pytest.mark.asyncio
async def test_concurrent_reports_share_only_the_same_scope_and_snapshot():
    database = str(uuid4())
    first = SnapshotConnection(database)
    second = SnapshotConnection(database, observed=first.state['observed'] + timedelta(seconds=1))
    reading = asyncio.Event()
    release = asyncio.Event()
    calls = 0

    async def read(_observed):
        nonlocal calls
        calls += 1
        reading.set()
        await release.wait()
        return {'balance': calls}

    owner_report = asyncio.create_task(read_report(first, ('summary', 'owner'), read, timestamp_field='asOf'))
    await reading.wait()
    duplicate = asyncio.create_task(read_report(second, ('summary', 'owner'), read, timestamp_field='asOf'))
    await asyncio.sleep(0)
    assert calls == 1
    release.set()
    a, b = await asyncio.gather(owner_report, duplicate)
    assert a['balance'] == b['balance'] == 1
    assert a['asOf'] != b['asOf']

    next_snapshot = SnapshotConnection(database, snapshot='22:24:23')
    fresh = await read_report(next_snapshot, ('summary', 'owner'), read, timestamp_field='asOf')
    other_actor = await read_report(second, ('summary', 'other'), read, timestamp_field='asOf')
    assert (fresh['balance'], other_actor['balance']) == (2, 3)


@pytest.mark.asyncio
async def test_waiter_retries_on_its_own_connection_after_reader_cancellation():
    conn = SnapshotConnection(str(uuid4()))
    reading = asyncio.Event()

    async def cancelled_read(_observed):
        reading.set()
        await asyncio.Future()

    async def retry(_observed):
        return {'balance': 100}

    owner = asyncio.create_task(read_report(conn, ('debts', 'owner'), cancelled_read, timestamp_field='asOf'))
    await reading.wait()
    waiter = asyncio.create_task(read_report(conn, ('debts', 'owner'), retry, timestamp_field='asOf'))
    await asyncio.sleep(0)
    owner.cancel()
    with pytest.raises(asyncio.CancelledError):
        await owner
    assert (await asyncio.wait_for(waiter, timeout=1))['balance'] == 100
