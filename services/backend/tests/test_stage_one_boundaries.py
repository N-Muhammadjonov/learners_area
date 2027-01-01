"""Synthetic sessions. Check the real request gates before any domain writes."""
from contextlib import asynccontextmanager
from datetime import date
import json
from unittest.mock import AsyncMock
from uuid import uuid4

import pytest
from starlette.exceptions import HTTPException
from starlette.requests import Request
from starlette.responses import Response

from app import main as core
from app import study_plan_thirty_port as sequence
from app.security import SESSION_COOKIE, write_cookie
from app.study_plan_staff_port import authorized_staff


def browser_request(path, method='GET'):
    return Request({'type': 'http', 'scheme': 'https', 'path': path, 'method': method,
                    'headers': [(b'host', b'fixture.invalid')], 'query_string': b''})


@pytest.mark.asyncio
@pytest.mark.parametrize('role,allowed,denied', [
    ('student', '/api/study-plan/monthly/sequence', '/api/study-plan/monthly/sequence/staff'),
    ('teacher', '/api/study-plan/monthly/sequence/staff', '/api/study-plan/monthly/sequence/sync'),
    ('admin', '/api/study-plan/monthly/sequence/staff', '/api/study-plan/monthly/sequence/sync'),
    ('owner', '/api/study-plan/monthly/sequence/staff', None),
    ('guardian', '/api/guardian/children', '/api/study-plan/monthly/sequence/sync'),
    ('branch_admin', '/api/staff/academy/branches', '/api/study-plan/monthly/sequence/sync'),
])
async def test_role_gates_and_inactive_session_do_not_write(monkeypatch, role, allowed, denied):
    uid = uuid4()
    user = {'id': uid, 'role': role, 'account_status': 'active', 'auth_version': 2}
    reads = []

    class SessionReads:
        @asynccontextmanager
        async def acquire(self):
            yield self

        async def fetchrow(self, sql, *args):
            assert sql.lstrip().startswith('SELECT') and 'auth_session_revocations' in sql
            assert args == (uid, 2, 'fixture')
            reads.append(args)
            return user

    monkeypatch.setattr(core, 'verify_token', lambda _: {
        'sub': str(uid), 'authVersion': 2, 'sessionKey': 'fixture', 'expiresAt': 4102444800})
    monkeypatch.setattr(core, 'pool', AsyncMock(return_value=SessionReads()))
    allowed_req = browser_request(allowed)
    assert (await core.current_user(allowed_req, active=True))['id'] == uid
    if allowed.endswith('/staff'):
        assert (await authorized_staff(allowed_req))[1] is None
    if role in {'student', 'owner'}:
        assert (await sequence.plan_participant(allowed_req))[1] is None
    assert len(reads) == 1
    if role == 'student':
        assert (await authorized_staff(browser_request(denied)))[1].status_code == 403
    elif role in {'guardian', 'branch_admin'}:
        with pytest.raises(HTTPException) as error:
            await sequence.sync_plan(browser_request(denied, 'POST'))
        assert error.value.status_code == 403
    elif denied:
        assert (await sequence.sync_plan(browser_request(denied, 'POST'))).status_code == 403
    user['account_status'] = 'suspended'
    if role in {'guardian', 'branch_admin'}:
        assert await core.current_user(browser_request(allowed), active=True) is None
    else:
        req = browser_request('/api/study-plan/monthly/sequence/sync', 'POST')
        assert (await sequence.sync_plan(req)).status_code == 401


def test_first_party_session_cookie_is_private_and_secure():
    response = Response()
    write_cookie(response, browser_request('/api/auth/login'), SESSION_COOKIE, 'fixture', 60, http_only=True)
    attributes = set(response.headers['set-cookie'].split('; ')[1:])
    assert {'Secure', 'HttpOnly', 'SameSite=Lax', 'Path=/'} <= attributes
    assert 'Partitioned' not in attributes


@pytest.mark.asyncio
async def test_get_is_read_only_and_repeated_sync_repairs_only_once(monkeypatch):
    uid, cycle_id = uuid4(), uuid4()
    cycle = {'id': cycle_id, 'status': 'active', 'current_day': 1, 'user_id': uid,
             'repair_revision': 'old', 'cefr_level': 'B2', 'duration_days': 7,
             'started_on': date(2026, 12, 31), 'revision': 0}
    transactions, queries, writes = [], [], []

    class Cycle:
        @asynccontextmanager
        async def acquire(self):
            yield self

        @asynccontextmanager
        async def transaction(self, **options):
            transactions.append(options)
            yield self

        async def fetchrow(self, sql, user):
            assert user == uid
            queries.append(sql)
            return cycle.copy()

        async def fetchval(self, sql, *args):
            assert not transactions[-1].get('readonly')
            if 'day_budget IS NULL' in sql:
                assert args == (cycle_id, 1)
                return True
            if 'study_plan_preferences' in sql:
                assert args == (uid,)
                return 'Asia/Tashkent'
            assert 'approved_level' in sql and args == (uid, 'B2')
            return args[1]

        async def execute(self, sql, cid, level, updated_at, revision):
            assert not transactions[-1].get('readonly')
            assert cid == cycle_id and level == 'B2' and 'repair_revision=$4' in sql
            writes.append(revision)
            cycle['repair_revision'] = revision

    monkeypatch.setattr(core, 'current_user', AsyncMock(return_value={'id': uid, 'role': 'student'}))
    monkeypatch.setattr(core, 'pool', AsyncMock(return_value=Cycle()))
    repair = AsyncMock()
    budget, replace = AsyncMock(), AsyncMock()
    plan = [{'day': 2}]
    monkeypatch.setattr(sequence, '_build_plan', AsyncMock(return_value=plan))
    monkeypatch.setattr(sequence, '_replace_future', replace)
    monkeypatch.setattr(sequence, '_repair_budget', budget)
    monkeypatch.setattr(sequence, '_repair_cycle', repair)
    monkeypatch.setattr(sequence, '_sync', AsyncMock(side_effect=lambda con, state, *a, **kw: state))
    monkeypatch.setattr(sequence, '_present', AsyncMock(side_effect=lambda *a, **kw: {'currentDay': 1}))
    url = '/api/study-plan/monthly/sequence'
    preview = await sequence.read_plan(browser_request(url))
    assert json.loads(preview.body) == {'currentDay': 1, 'needsSync': True}
    assert 'no-store' in preview.headers['cache-control']
    assert not writes and not repair.await_count
    for _ in range(2):
        saved = await sequence.sync_plan(browser_request(url+'/sync', 'POST'))
        assert json.loads(saved.body) == {'currentDay': 1}
    assert json.loads((await sequence.read_plan(browser_request(url))).body) == {'currentDay': 1}
    read = {'isolation': 'repeatable_read', 'readonly': True}
    assert transactions == [read, {}, {}, read]
    assert queries == [sequence.CYCLE_READ, sequence.CYCLE, sequence.CYCLE, sequence.CYCLE_READ]
    assert writes == [sequence._repair_revision(False)] and repair.await_count == 1
    budget.assert_awaited_once()
    replace.assert_awaited_once()
    assert replace.await_args.args[1:] == (cycle_id, 1, plan)


@pytest.mark.asyncio
@pytest.mark.parametrize('execute,enabled', [(False, False), (False, True), (True, False), (True, True)])
async def test_riwi_cleanup_requires_both_gates(monkeypatch, execute, enabled):
    from importlib.util import module_from_spec, spec_from_file_location
    from pathlib import Path
    script = Path(__file__).resolve().parents[3] / 'scripts/riwi_chat_retention_worker.py'
    spec = spec_from_file_location('retention_worker_fixture', script)
    worker = module_from_spec(spec)
    spec.loader.exec_module(worker)
    purge = AsyncMock(return_value={})
    monkeypatch.setattr(worker, 'purge_expired_riwi_conversations', purge)
    conn = object()
    await worker.run_retention_worker(execute=execute, conn=conn, env={
        'RIWI_CHAT_RETENTION_DELETE_ENABLED': str(enabled)})
    purge.assert_awaited_once_with(conn, dry_run=not (execute and enabled))
