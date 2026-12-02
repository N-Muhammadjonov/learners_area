"""Check web credential isolation and startup enforcement on PostgreSQL."""
import importlib.util
from pathlib import Path
from unittest.mock import AsyncMock
from uuid import uuid4

import asyncpg
import pytest

from _finance_schema import DSN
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


@pytest.mark.asyncio
async def test_runtime_start_rejects_role_membership_ddl_and_relation_ownership(monkeypatch):
    suffix = uuid4().hex
    runtime, privileged, database = [kind + '_' + suffix for kind in ('runtime', 'priv', 'runtime_db')]
    try:
        admin = await asyncpg.connect(DSN)
    except OSError:
        import os
        if os.getenv('CI'):
            raise
        pytest.skip('Disposable PostgreSQL is not running')
    try:
        await admin.execute(f"""CREATE ROLE "{runtime}" LOGIN NOINHERIT PASSWORD 'isolated-runtime-test-password'""")
        await admin.execute(f'CREATE ROLE "{privileged}" NOLOGIN CREATEROLE')
        await admin.execute(f'CREATE DATABASE "{database}"')
        setup = await asyncpg.connect(DSN.rsplit('/', 1)[0] + '/' + database)
        target = f'postgresql://{runtime}:isolated-runtime-test-password@127.0.0.1:55439/{database}'
        monkeypatch.setenv('DATABASE_URL', target)
        monkeypatch.setenv('DATABASE_EXPECTED_ROLE', runtime)
        try:
            pool = await db._create_pool()
            await pool.close()
            await admin.execute(f'GRANT "{privileged}" TO "{runtime}"')
            with pytest.raises(RuntimeError, match='database_runtime_role_mismatch'):
                await db._create_pool()
            await admin.execute(f'REVOKE "{privileged}" FROM "{runtime}"')
            await setup.execute(f'GRANT CREATE ON SCHEMA public TO "{runtime}"')
            with pytest.raises(RuntimeError, match='database_runtime_role_mismatch'):
                await db._create_pool()
            await setup.execute(f'REVOKE CREATE ON SCHEMA public FROM "{runtime}"')
            await setup.execute('CREATE TABLE public.fixture(id integer)')
            await setup.execute(f'GRANT TRUNCATE ON public.fixture TO "{runtime}"')
            with pytest.raises(RuntimeError, match='database_runtime_role_mismatch'):
                await db._create_pool()
            await setup.execute(f'REVOKE TRUNCATE ON public.fixture FROM "{runtime}"')
            await setup.execute('CREATE SCHEMA maintenance')
            await setup.execute(f'GRANT CREATE ON SCHEMA maintenance TO "{runtime}"')
            with pytest.raises(RuntimeError, match='database_runtime_role_mismatch'):
                await db._create_pool()
            await setup.execute(f'REVOKE CREATE ON SCHEMA maintenance FROM "{runtime}"')
            await setup.execute(f'ALTER TABLE public.fixture OWNER TO "{runtime}"')
            with pytest.raises(RuntimeError, match='database_runtime_role_mismatch'):
                await db._create_pool()
        finally:
            await setup.close()
    finally:
        await admin.execute(f'DROP DATABASE IF EXISTS "{database}"')
        await admin.execute(f'DROP ROLE IF EXISTS "{runtime}"')
        await admin.execute(f'DROP ROLE IF EXISTS "{privileged}"')
        await admin.close()
