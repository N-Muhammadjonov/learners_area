"""Check web credential isolation and startup enforcement on PostgreSQL."""
import asyncio
import importlib.util
import os
from collections.abc import AsyncIterator
from pathlib import Path
from secrets import token_hex
from unittest.mock import AsyncMock
from uuid import uuid4

import asyncpg
import httpx
import pytest
import pytest_asyncio

from _finance_schema import DSN, apply_finance_migrations
from app import db

ROOT = Path(__file__).resolve().parents[3]
SPEC = importlib.util.spec_from_file_location('runtime_launcher', ROOT / 'scripts' / 'serve.py')
launcher = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(launcher)


def test_runtime_prefers_restricted_database_and_removes_migration_credentials():
    configured = {
        'DATABASE_URL': 'postgresql://admin@fixture/app',
        'ACADEMY_MIGRATION_DATABASE_URL': 'postgresql://migration@fixture/app',
        'DATABASE_RUNTIME_URL': 'postgresql://learners_backend@fixture/app',
        'DATABASE_EXPECTED_ROLE': 'learners_backend',
        'AUTH_EVENTS_DATABASE_URL': 'postgresql://admin@fixture/app',
        'PAYMENTS_MIGRATION_DATABASE_URL': 'postgresql://payments_migration@fixture/app',
        'PREPAID_MIGRATION_DATABASE_URL': 'postgresql://prepaid_migration@fixture/app',
        'BACKUP_DATABASE_URL': 'postgresql://backup@fixture/app',
        'RESTORE_DATABASE_URL': 'postgresql://restore@fixture/app',
        'ACADEMY_BACKUP_KEY': 'fixture-only',
        'BACKUP_R2_ACCESS_KEY_ID': 'fixture-only',
        'BACKUP_R2_SECRET_ACCESS_KEY': 'fixture-only',
    }
    prepared = launcher.application_environment(configured)
    assert prepared == {
        'DATABASE_URL': configured['DATABASE_RUNTIME_URL'],
        'DATABASE_EXPECTED_ROLE': 'learners_backend',
    }
    assert launcher.application_environment(prepared) == prepared
    assert configured['DATABASE_URL'] == 'postgresql://admin@fixture/app'


def test_legacy_release_can_still_use_one_database_account():
    dsn = 'postgresql://postgres@fixture/app'
    assert launcher.application_environment({
        'DATABASE_URL': dsn, 'ACADEMY_MIGRATION_DATABASE_URL': dsn,
    }) == {'DATABASE_URL': dsn}


@pytest.mark.parametrize('settings', [
    {'DATABASE_RUNTIME_URL': 'postgresql://app@fixture/db'},
    {'DATABASE_RUNTIME_URL': '', 'DATABASE_EXPECTED_ROLE': 'app'},
    {'DATABASE_RUNTIME_URL': 'admin', 'DATABASE_URL': 'admin', 'DATABASE_EXPECTED_ROLE': 'app'},
    {'DATABASE_RUNTIME_URL': 'admin', 'ACADEMY_MIGRATION_DATABASE_URL': 'admin',
     'DATABASE_EXPECTED_ROLE': 'app'},
    {'DATABASE_RUNTIME_URL': 'maintenance', 'BACKUP_DATABASE_URL': 'maintenance',
     'DATABASE_EXPECTED_ROLE': 'app'},
    {'DATABASE_URL': 'maintenance', 'RESTORE_DATABASE_URL': 'maintenance',
     'DATABASE_EXPECTED_ROLE': 'app'},
])
def test_incomplete_or_shared_runtime_configuration_fails_closed(settings):
    with pytest.raises(ValueError):
        launcher.application_environment(settings)


@pytest.mark.asyncio
async def test_api_startup_rejects_invalid_database_identity(monkeypatch):
    from app import api

    monkeypatch.setenv('DATABASE_EXPECTED_ROLE', 'learners_backend')
    check = AsyncMock(side_effect=RuntimeError('database_runtime_role_mismatch'))
    monkeypatch.setattr(api.core, 'pool', check)
    with pytest.raises(RuntimeError, match='database_runtime_role_mismatch'):
        async with api.lifespan(api.app):
            pytest.fail('The API started before checking its database identity')
    check.assert_awaited_once()


@pytest_asyncio.fixture
async def runtime_database(monkeypatch: pytest.MonkeyPatch) -> AsyncIterator[
    tuple[asyncpg.Connection, asyncpg.Connection, str, str, str, str]
]:
    suffix = uuid4().hex
    runtime, privileged, database = [kind + '_' + suffix for kind in ('runtime', 'priv', 'runtime_db')]
    try:
        admin = await asyncpg.connect(DSN)
    except OSError:
        if os.getenv('CI'):
            raise
        pytest.skip('Disposable PostgreSQL is not running')

    password = token_hex(24)
    try:
        await admin.execute(f"""CREATE ROLE "{runtime}" LOGIN NOINHERIT PASSWORD '{password}'""")
        await admin.execute(f'CREATE ROLE "{privileged}" NOLOGIN CREATEROLE')
        await admin.execute(f'CREATE DATABASE "{database}"')
        await admin.execute(f'REVOKE TEMPORARY ON DATABASE "{database}" FROM PUBLIC')
        setup = await asyncpg.connect(DSN.rsplit('/', 1)[0] + '/' + database)
        target = f'postgresql://{runtime}:{password}@127.0.0.1:55439/{database}'
        monkeypatch.setenv('APP_ENV', 'test')
        monkeypatch.setenv('DATABASE_URL', target)
        monkeypatch.setenv('DATABASE_EXPECTED_ROLE', runtime)
        monkeypatch.setattr(db, '_pool', None)
        monkeypatch.setattr(db, '_pool_lock', None)
        try:
            yield admin, setup, runtime, privileged, database, target
        finally:
            await setup.close()
    finally:
        try:
            await admin.execute(f'DROP DATABASE IF EXISTS "{database}"')
            await admin.execute(f'DROP ROLE IF EXISTS "{runtime}"')
            await admin.execute(f'DROP ROLE IF EXISTS "{privileged}"')
        finally:
            await admin.close()


@pytest.mark.asyncio
async def test_runtime_start_rejects_role_membership_ddl_and_relation_ownership(runtime_database, monkeypatch):
    admin, setup, runtime, privileged, database, _ = runtime_database
    pool = await db._create_pool()
    await pool.close()

    monkeypatch.setenv('DATABASE_EXPECTED_ROLE', privileged)
    with pytest.raises(RuntimeError, match='database_runtime_role_mismatch'):
        await db._create_pool()
    monkeypatch.setenv('DATABASE_EXPECTED_ROLE', runtime)

    await setup.execute('CREATE TABLE public.fixture(id integer)')
    await setup.execute('CREATE SCHEMA maintenance')
    for connection, grant, revoke in (
        (admin, f'GRANT "{privileged}" TO "{runtime}"', f'REVOKE "{privileged}" FROM "{runtime}"'),
        (admin, f'GRANT TEMPORARY ON DATABASE "{database}" TO PUBLIC',
         f'REVOKE TEMPORARY ON DATABASE "{database}" FROM PUBLIC'),
        (setup, f'GRANT CREATE ON SCHEMA public TO "{runtime}"',
         f'REVOKE CREATE ON SCHEMA public FROM "{runtime}"'),
        (setup, f'GRANT TRUNCATE ON public.fixture TO "{runtime}"',
         f'REVOKE TRUNCATE ON public.fixture FROM "{runtime}"'),
        (setup, f'GRANT MAINTAIN ON public.fixture TO "{runtime}"',
         f'REVOKE MAINTAIN ON public.fixture FROM "{runtime}"'),
        (setup, f'GRANT CREATE ON SCHEMA maintenance TO "{runtime}"',
         f'REVOKE CREATE ON SCHEMA maintenance FROM "{runtime}"'),
    ):
        await connection.execute(grant)
        with pytest.raises(RuntimeError, match='database_runtime_role_mismatch'):
            await db._create_pool()
        await connection.execute(revoke)

    await setup.execute(f'ALTER TABLE public.fixture OWNER TO "{runtime}"')
    with pytest.raises(RuntimeError, match='database_runtime_role_mismatch'):
        await db._create_pool()


@pytest.mark.asyncio
async def test_restricted_runtime_can_authenticate_revoke_and_receive_access_events(runtime_database, monkeypatch):
    from datetime import datetime, timezone
    from app import api, tuition_ledger as ledger
    from app.access_events import AccessChangeBus
    from app.security import SESSION_COOKIE, issue_token

    _, setup, runtime, _, _, target = runtime_database
    monkeypatch.setenv('AUTH_SECRET', token_hex(32))
    await setup.execute(f"""
        CREATE TABLE public.users (
            id uuid PRIMARY KEY, name text NOT NULL, email text NOT NULL, role text NOT NULL,
            account_status text NOT NULL, locale text NOT NULL, onboarding_completed_at timestamptz,
            status_reason text, auth_version bigint NOT NULL DEFAULT 0
        );
        CREATE TABLE public.auth_session_revocations (
            token_hash text PRIMARY KEY, user_id uuid NOT NULL REFERENCES public.users(id),
            expires_at timestamptz NOT NULL
        );
        CREATE TABLE public.courses (id uuid PRIMARY KEY, title text);
        ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
        ALTER TABLE public.auth_session_revocations ENABLE ROW LEVEL SECURITY;
        GRANT USAGE ON SCHEMA public TO "{runtime}";
        GRANT SELECT ON public.users TO "{runtime}";
        GRANT SELECT, INSERT, DELETE ON public.auth_session_revocations TO "{runtime}";
        CREATE POLICY session_read ON public.users FOR SELECT TO "{runtime}" USING (true);
        CREATE POLICY revocation_read ON public.auth_session_revocations FOR SELECT TO "{runtime}" USING (true);
        CREATE POLICY revocation_insert ON public.auth_session_revocations FOR INSERT TO "{runtime}" WITH CHECK (true);
        CREATE POLICY revocation_expire ON public.auth_session_revocations FOR DELETE TO "{runtime}" USING (true);
    """)
    roles = ('owner', 'admin', 'branch_admin', 'teacher', 'student', 'guardian')
    users = [{'id': uuid4(), 'name': role, 'role': role, 'locale': 'uz'} for role in roles]
    await setup.executemany(
        """INSERT INTO public.users(id, name, email, role, account_status, locale)
           VALUES($1,$2,$3,$2,'active',$4)""",
        [(user['id'], user['role'], f"{user['role']}@local.test", user['locale']) for user in users],
    )

    bus = AccessChangeBus()
    student = next(user for user in users if user['role'] == 'student')
    owner = next(user for user in users if user['role'] == 'owner')
    admin = next(user for user in users if user['role'] == 'admin')
    await apply_finance_migrations(setup)
    for relation in ('tuition_charges', 'tuition_payment_allocations', 'tuition_credit_notes',
                     'tuition_payments', 'tuition_refunds'):
        await setup.execute(f"""
            GRANT SELECT ON public.{relation} TO "{runtime}";
            CREATE POLICY runtime_finance_read ON public.{relation} FOR SELECT TO "{runtime}" USING (true);
        """)
    observed = datetime.now(timezone.utc)
    charge = await ledger.create_charge(
        setup, actor_user_id=admin['id'], student_user_id=student['id'],
        period=ledger.period_key(observed), gross_amount_minor=800_000, due_date=ledger.business_date(observed),
    )
    await ledger.approve_charge(setup, actor_user_id=owner['id'], charge_id=charge['id'])
    await ledger.post_charge(setup, actor_user_id=owner['id'], charge_id=charge['id'])
    inbox = await bus.subscribe(str(student['id']), target, version=0)
    try:
        pool = await db.pool()
        async with pool.acquire() as con:
            assert await con.fetchval('SELECT current_user') == runtime
            for statement in (
                'CREATE TABLE public.should_be_refused(id integer)',
                'CREATE TEMP TABLE should_be_refused(id integer)',
                'TRUNCATE public.auth_session_revocations',
                "UPDATE public.users SET name = 'changed' WHERE false",
                'UPDATE public.tuition_charges SET net_amount_minor=1 WHERE false',
                'SELECT id FROM public.finance_accounts',
            ):
                with pytest.raises(asyncpg.InsufficientPrivilegeError):
                    await con.execute(statement)
        assert await bus.ready(target)
        assert await bus.connection.fetchval('SELECT current_user') == runtime

        origin = 'http://runtime.test'
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=api.app), base_url=origin) as client:
            tokens = {user['role']: issue_token(user) for user in users}
            for role, token in tokens.items():
                response = await client.get('/api/auth/state', headers={'cookie': f'{SESSION_COOKIE}={token}'})
                assert response.status_code == 200, response.text
                assert response.json()['role'] == role

            student_headers = {'cookie': f"{SESSION_COOKIE}={tokens['student']}", 'origin': origin}
            response = await client.get('/api/finance/me', headers=student_headers)
            assert response.status_code == 200 and response.json()['position']['balanceDueMinor'] == 800_000
            response = await client.get('/api/staff/finance/summary', headers=student_headers)
            assert response.status_code == 403
            response = await client.post('/api/auth/logout', headers=student_headers)
            assert response.status_code == 200, response.text
            assert await asyncio.wait_for(inbox.get(), timeout=5)
            denied = await client.get('/api/auth/state', headers=student_headers)
            assert denied.status_code == 401
            assert await setup.fetchval('SELECT count(*) FROM public.auth_session_revocations') == 1
    finally:
        await bus.close()
        await db.close_pool()
