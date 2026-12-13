"""PostgreSQL access. Reads existing Learners Area tables; no schema mutation on startup."""
import os
import logging
import asyncio
import json
import math
import time
from uuid import UUID
from contextlib import asynccontextmanager
from fastapi import Request
from fastapi.responses import JSONResponse

LOG = logging.getLogger(__name__)
try:
    import asyncpg
except ImportError:
    asyncpg = None

_pool = None
_pool_lock = None


class DatabaseAcquireTimeout(TimeoutError):
    """Acquiring a usable database lease exceeded its deadline."""


class DatabaseConnectTimeout(TimeoutError):
    """Establishing the initial database pool exceeded its deadline."""


class TimedAcquire:
    """Preserve asyncpg's await/context-manager interface while timing only acquire."""
    def __init__(self, lease, observe):
        self.lease = lease
        self.observe = observe

    async def _wait(self):
        start = time.monotonic()
        try:
            return await self.lease
        except TimeoutError as exc:
            raise DatabaseAcquireTimeout from exc
        finally:
            self.observe(time.monotonic() - start)

    def __await__(self):
        return self._wait().__await__()

    async def __aenter__(self):
        start = time.monotonic()
        try:
            return await self.lease.__aenter__()
        except TimeoutError as exc:
            raise DatabaseAcquireTimeout from exc
        finally:
            self.observe(time.monotonic() - start)

    async def __aexit__(self, *args):
        return await self.lease.__aexit__(*args)


class BoundedPool:
    """Keep every existing acquire call bounded, including context-manager use."""
    def __init__(self, raw, acquire_timeout):
        self._raw = raw
        self.acquire_timeout = acquire_timeout
        self._acquire_warning_at = float('-inf')

    def _observe_acquire(self, seconds):
        now = time.monotonic()
        if seconds > .25 and now - self._acquire_warning_at >= 60:
            self._acquire_warning_at = now
            LOG.warning('Database pool acquire wait exceeded 250ms: wait_ms=%.0f', seconds * 1000)

    def acquire(self, *, timeout=None):
        wait = self.acquire_timeout if timeout is None else min(timeout, self.acquire_timeout)
        return TimedAcquire(self._raw.acquire(timeout=wait), self._observe_acquire)

    def __getattr__(self, name):
        return getattr(self._raw, name)


class PooledReads:
    """Borrow only while a metadata query runs, not while its caller awaits R2."""
    def __init__(self, pool):
        self.pool = pool

    async def fetch(self, query, *args):
        async with self.pool.acquire() as con:
            return await con.fetch(query, *args)

    async def fetchrow(self, query, *args):
        async with self.pool.acquire() as con:
            return await con.fetchrow(query, *args)

    async def fetchval(self, query, *args):
        async with self.pool.acquire() as con:
            return await con.fetchval(query, *args)


def pool_settings():
    try:
        size = max(1, min(int(os.environ.get('DATABASE_POOL_MAX', '5')), 20))
        wait = float(os.environ.get('DATABASE_POOL_ACQUIRE_TIMEOUT', '5'))
    except ValueError:
        raise OSError('Invalid database pool setting') from None
    if not math.isfinite(wait) or not 0.05 <= wait <= 20:
        raise OSError('Invalid database pool acquire timeout')
    return size, wait


def connection_mode(dsn):
    from urllib.parse import urlsplit
    parts=urlsplit(dsn);host=(parts.hostname or '').lower()
    if host.endswith('.pooler.supabase.com'):
        return 'supabase_transaction_pooler' if parts.port==6543 else 'supabase_session_pooler' if parts.port in (None,5432) else 'custom_pooler'
    return 'supabase_direct' if host.endswith('.supabase.co') else 'custom'


def statement_cache_size(dsn):
    mode = connection_mode(dsn)
    if mode == 'supabase_session_pooler':
        return 100 if os.getenv('DATABASE_SESSION_STATEMENT_CACHE') == '1' else 0
    if mode.endswith('pooler') or os.getenv('DATABASE_DIRECT_STATEMENT_CACHE') != '1':
        return 0
    return 100


def encode_json(value):
    # Existing ports already serialize documents; newer selectors may pass objects.
    # Preserve serialized documents instead of encoding them a second time.
    if isinstance(value, str):
        json.loads(value)
        return value
    return json.dumps(value, ensure_ascii=False, separators=(',', ':'))


async def initialize_connection(con):
    await con.set_type_codec('uuid', schema='pg_catalog', encoder=str, decoder=UUID, format='text')
    for kind in ('json', 'jsonb'):
        await con.set_type_codec(kind, schema='pg_catalog', encoder=encode_json, decoder=json.loads, format='text')


async def pool():
    global _pool, _pool_lock
    if _pool is not None:
        return _pool
    if _pool_lock is None:
        _pool_lock = asyncio.Lock()
    async with _pool_lock:
        if _pool is None:
            _pool = await _create_pool()
    return _pool


async def _create_pool():
    if asyncpg is None:
        raise RuntimeError('asyncpg must be installed')
    dsn = os.environ.get('DATABASE_URL')
    if not dsn:
        raise OSError('DATABASE_URL is required')
    dsn,tls=connection_settings(dsn)
    size,wait=pool_settings()
    cache_size = statement_cache_size(dsn)
    try:
        raw = await asyncpg.create_pool(dsn=dsn, min_size=1, max_size=size,
                                       timeout=8, command_timeout=20, ssl=tls, init=initialize_connection,
                                       statement_cache_size=cache_size)
    except TimeoutError as exc:
        raise DatabaseConnectTimeout from exc
    expected_role=os.getenv('DATABASE_EXPECTED_ROLE')
    if expected_role or os.getenv('DATABASE_ROLE_AUDIT')=='1':
        try:
            async with raw.acquire(timeout=wait) as con:
                role = await con.fetchrow("""SELECT rolname, rolsuper OR rolbypassrls
                    OR rolcreaterole OR rolcreatedb OR rolreplication
                    OR has_schema_privilege(current_user, 'public', 'CREATE')
                    OR has_database_privilege(current_user, current_database(), 'CREATE')
                    OR EXISTS (
                        SELECT 1 FROM pg_roles elevated
                        WHERE elevated.oid <> runtime.oid
                          AND (elevated.rolsuper OR elevated.rolbypassrls OR elevated.rolcreaterole
                               OR elevated.rolcreatedb OR elevated.rolreplication
                               OR left(elevated.rolname, 3) = 'pg_')
                          AND pg_has_role(current_user, elevated.oid, 'MEMBER')
                    )
                    OR EXISTS (
                        SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                        WHERE n.nspname = 'public' AND c.relkind IN ('r','p','S','v','m','f')
                          AND pg_has_role(current_user, c.relowner, 'MEMBER')
                    ) AS elevated
                    FROM pg_roles runtime WHERE rolname = current_user""")
            elevated = role['elevated']
            deployment=os.getenv('RAILWAY_DEPLOYMENT_ID','local')
            logging.getLogger('uvicorn.error').info('DB runtime identity: deployment=%s role=%s elevated=%s',
                                                   deployment,role['rolname'],elevated)
            if expected_role and (role['rolname']!=expected_role or elevated):
                raise RuntimeError('database_runtime_role_mismatch')
        except BaseException:
            raw.terminate()
            raise
    logging.getLogger('uvicorn.error').info(
        'Database pool ready: max=%s acquire_timeout=%ss transport=%s verified_tls=%s statement_cache=%s',
        size, wait, connection_mode(dsn), bool(tls and tls.check_hostname), cache_size)
    return BoundedPool(raw,wait)


def connection_settings(dsn):
    # Existing server uses a private CA for Supabase. asyncpg respects TLS verify-full
    # only with an explicitly provided trust chain. Never silently disable TLS.
    import ssl
    from pathlib import Path
    from urllib.parse import urlsplit, urlunsplit, parse_qsl, urlencode
    host = (urlsplit(dsn).hostname or '').lower()
    tls = None
    if host.endswith('.pooler.supabase.com') or host.endswith('.supabase.co'):
        ca_file = os.environ.get('SUPABASE_CA_FILE') or str(Path(__file__).with_name('supabase_root_ca.pem'))
        tls = ssl.create_default_context(cafile=ca_file)
        parts = urlsplit(dsn)
        query = urlencode([(k, v) for k, v in parse_qsl(parts.query) if not k.lower().startswith('ssl')])
        dsn = urlunsplit((parts.scheme, parts.netloc, parts.path, query, parts.fragment))
    return dsn,tls


async def close_pool(timeout=10):
    global _pool, _pool_lock
    if _pool:
        closing = _pool
        try:
            await asyncio.wait_for(closing.close(), timeout=timeout)
        except asyncio.CancelledError:
            closing.terminate()
            raise
        except Exception:
            # asyncpg also terminates on a cancelled close; make the resource
            # bound explicit for adapters and log no connection credentials.
            closing.terminate()
            LOG.warning('Database pool shutdown required termination')
        finally:
            _pool = None
            _pool_lock = None


def db_failure(exc: Exception) -> JSONResponse:
    code = getattr(exc, 'sqlstate', None) or getattr(exc, 'code', None)
    reasons = {'42P01': 'schema_missing', '42703': 'column_missing', '3D000': 'database_missing',
               '28P01': 'auth_failed', '28000': 'auth_failed', '53300': 'capacity', '57P03': 'capacity'}
    for conn in ('08000', '08001', '08003', '08004', '08006'):
        reasons[conn] = 'unreachable'
    if isinstance(exc, DatabaseAcquireTimeout):
        reason = 'pool_timeout'
    elif isinstance(exc, DatabaseConnectTimeout):
        reason = 'unreachable'
    else:
        reason = reasons.get(code, 'query_timeout' if isinstance(exc, TimeoutError) or code == '57014' else 'unreachable')
    hints = {
        'schema_missing': "The database has not received this deployment's migrations.",
        'column_missing': "The database has not received this deployment's migrations.",
        'pool_timeout': 'A database connection was not available in time.',
        'query_timeout': 'The database operation did not complete in time.',
    }
    hint = hints.get(reason, 'The database is not reachable with the configured credentials.')
    # Log diagnostic classes/codes, never the exception message or DSN: those
    # can contain credentials. Public responses keep the existing safe hint.
    LOG.warning('Database unavailable: %s exception=%s sqlstate=%s errno=%s',
                reason, type(exc).__name__, code, getattr(exc,'errno',None))
    return JSONResponse({'error': 'service_unavailable', 'reason': reason, 'hint': hint}, status_code=503)


def row_to_dict(row):
    from datetime import date, datetime
    from uuid import UUID
    from decimal import Decimal
    def transform(value):
        if isinstance(value, datetime):
            # JS Date.toJSON emits ISO 8601 with milliseconds and Z in UTC.
            v = value.astimezone(__import__('datetime').timezone.utc)
            return v.isoformat(timespec='milliseconds').replace('+00:00', 'Z')
        if isinstance(value, date): return value.isoformat()
        if isinstance(value, UUID): return str(value)
        if isinstance(value, Decimal): return float(value)
        if isinstance(value, (list, tuple)): return [transform(v) for v in value]
        if isinstance(value, dict): return {k: transform(v) for k, v in value.items()}
        return value
    return {k: transform(v) for k, v in dict(row).items()}


def is_database_unavailable(exc):
    return getattr(exc, 'sqlstate', None) in {
        '42P01','42703','3D000','28P01','28000','53300','57P03',
        '08000','08001','08003','08004','08006','57014'}
