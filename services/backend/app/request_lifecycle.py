"""Per-worker admission and bounded blocking work; no user or database authority."""
import asyncio
import logging
import math
import os
import time
import weakref
from dataclasses import dataclass, field

from starlette.responses import JSONResponse
from starlette.datastructures import QueryParams
from starlette.exceptions import HTTPException

from .request_body_limits import MIB, MAX_MOCK_GRADING_JSON_BYTES, MAX_MOCK_SPEAKING_AUDIO_BYTES, MAX_RIWI_DOCUMENT_BYTES

LOG = logging.getLogger('uvicorn.error')
_busy_log_at: dict[tuple[str, str], tuple[float, int]] = {}


def bounded_setting(name: str, default: float, minimum: float, maximum: float) -> float:
    try:
        value = float(os.getenv(name, str(default)))
    except ValueError:
        value = default
    if not math.isfinite(value):
        value = default
    return max(minimum, min(maximum, value))


def hash_concurrency() -> int:
    return int(bounded_setting('AUTH_HASH_CONCURRENCY', max(2, os.cpu_count() or 1), 1, 8))


def ordinary_budget() -> int:
    return int(bounded_setting('REQUEST_BUDGET_ORDINARY', 64, 1, 1024))


class WorkBusy(Exception):
    pass


def unavailable(reason='busy', *, budget=''):
    if reason in {'busy', 'blocking_work_busy', 'auth_hash_busy', 'draining'}:
        now = time.monotonic()
        key = reason, budget
        previous, suppressed = _busy_log_at.get(key, (float('-inf'), 0))
        if now - previous >= 60:
            LOG.warning('Request admission returned 503: reason=%s budget=%s suppressed=%s',
                        reason, budget or 'unspecified', suppressed)
            _busy_log_at[key] = (now, 0)
        else:
            _busy_log_at[key] = (previous, suppressed + 1)
    return JSONResponse({'error': 'service_unavailable', 'reason': reason}, 503,
                        headers={'Cache-Control': 'private, no-store', 'Retry-After': '1',
                                 'X-Content-Type-Options': 'nosniff'})


@dataclass
class WorkerState:
    active: int = 0
    ordinary_waiters: int = 0
    bulk: int = 0
    streams: int = 0
    media: int = 0
    exports: int = 0
    probes: int = 0
    draining: bool = False
    work_slots: asyncio.Semaphore = field(default_factory=lambda: asyncio.Semaphore(2))
    hash_slots: asyncio.Semaphore = field(default_factory=lambda: asyncio.Semaphore(hash_concurrency()))
    io_slots: asyncio.Semaphore = field(default_factory=lambda: asyncio.Semaphore(4))
    ordinary_slot_released: asyncio.Event = field(default_factory=asyncio.Event)
    jobs: set = field(default_factory=set)


class WorkerControl:
    def __init__(self):
        self.states = weakref.WeakKeyDictionary()

    def state(self):
        loop = asyncio.get_running_loop()
        reference = self.states.get(loop)
        state = reference() if reference else None
        if state is None:
            state = WorkerState()
            self.states[loop] = weakref.ref(state)
        return state

    def start(self):
        state = self.state()
        state.draining = False
        LOG.info('Request budgets ready: ordinary=%s bulk=4 streams=256 media=64 blocking=2 storage=4 auth_hash=%s workers=1', ordinary_budget(), hash_concurrency())
        return state

    async def run_blocking(self, func, *args, **kwargs):
        state = self.state()
        # All existing bcrypt call sites, including reset/admin re-authentication,
        # share the password limiter without changing their reservation handling.
        if getattr(func, '__module__', '') == 'bcrypt._bcrypt' and getattr(func, '__name__', '') in {'hashpw', 'checkpw'}:
            return await self._run(state, state.hash_slots, func, args, kwargs,
                                   wait=bounded_setting('AUTH_HASH_WAIT_SECONDS', 3, .5, 10),
                                   busy='auth_hash_busy')
        return await self._run(state, state.work_slots, func, args, kwargs)

    async def run_io(self, func, *args, **kwargs):
        state = self.state()
        return await self._run(state, state.io_slots, func, args, kwargs)

    async def _run(self, state, slots, func, args, kwargs, *, wait=1, busy='blocking_work_busy'):
        if state.draining:
            raise WorkBusy('worker_draining')
        try:
            await asyncio.wait_for(slots.acquire(), timeout=wait)
        except TimeoutError:
            raise WorkBusy(busy) from None
        if state.draining:
            slots.release()
            raise WorkBusy('worker_draining')
        # Cancelling an HTTP waiter cannot stop a running thread. Keep its slot
        # reserved until the actual work ends, rather than over-admitting work.
        job = asyncio.create_task(asyncio.to_thread(func, *args, **kwargs))
        state.jobs.add(job)

        def finished(task):
            state.jobs.discard(task)
            slots.release()
            if not task.cancelled():
                task.exception()  # Retrieve failures even if the HTTP waiter disconnected.

        job.add_done_callback(finished)
        return await asyncio.shield(job)

    async def drain(self, timeout=5, *, state=None):
        state = state or self.state()
        state.draining = True
        state.ordinary_slot_released.set()
        state.ordinary_slot_released = asyncio.Event()
        if state.jobs:
            _, pending = await asyncio.wait(tuple(state.jobs), timeout=timeout)
            if pending:
                LOG.warning('Shutdown blocking-work grace expired: pending=%s', len(pending))


control = WorkerControl()
run_blocking = control.run_blocking
run_io = control.run_io


class RequestBudget:
    def __init__(self, app, *, controller=control, ordinary=None, bulk=4, streams=256,media=64,
                 ordinary_wait=0, read_timeout=30, body_timeout=30, probe_timeout=5):
        self.app = app
        self.control = controller
        self.ordinary = ordinary_budget() if ordinary is None else ordinary
        self.ordinary_wait = ordinary_wait
        self.bulk = bulk
        self.streams = streams
        self.media = media
        self.read_timeout = read_timeout
        self.body_timeout = body_timeout
        self.probe_timeout = probe_timeout

    async def _wait_for_ordinary_slot(self, state):
        state.ordinary_waiters += 1
        try:
            async with asyncio.timeout(self.ordinary_wait):
                while state.active >= self.ordinary and not state.draining:
                    await state.ordinary_slot_released.wait()
        except TimeoutError:
            return False
        finally:
            state.ordinary_waiters -= 1
        return not state.draining

    async def __call__(self, scope, receive, send):
        if scope['type'] != 'http':
            return await self.app(scope, receive, send)
        state = self.control.state()
        path, method = scope.get('path', ''), scope.get('method', 'GET')
        probe = path in ('/health', '/healthz', '/readyz')
        stream = path == '/api/auth/changes' and method == 'GET'
        media = path.startswith(('/api/resources/','/api/mocks/media/')) and method=='GET' and QueryParams(scope.get('query_string',b'')).get('capability')!='1'
        export = method == 'GET' and (
            path == '/api/owner/student-export'
            or path.startswith('/api/staff/mocks/exports/') and path.endswith('/download')
        )
        directory_export = method=='GET' and path.startswith(
            ('/api/staff/academy/directory/export/','/api/staff/academy/directory/imports/'))
        mock_audio_upload = (method == 'PUT' and path.startswith('/api/mocks/attempts/')
                             and '/speaking/uploads/' in path and len(path.split('/')) == 8)
        mock_grading_upload = method == 'POST' and path in (
            '/api/staff/mocks/grade-imports/validate', '/api/staff/mocks/grade-imports/commit')
        riwi_document = method == 'POST' and path == '/api/riwi/documents/export'
        bulk_report = path == '/api/reports'
        if bulk_report and method == 'GET':
            params = QueryParams(scope.get('query_string', b''))
            # This response contains a fixed set of metrics for one learner.
            bulk_report = params.get('scope') != 'student' or params.get('format') != 'json'
        bulk = (bulk_report or path.startswith('/api/uploads') or path.endswith('/import')
                or path.startswith('/api/staff/academy/directory/import/')
                or path=='/api/staff/mocks/materials' or path.endswith('/speaking/responses') or export
                or directory_export or mock_audio_upload or mock_grading_upload or riwi_document)
        if path in ('/health', '/healthz'):
            return await self.app(scope, receive, send)
        ordinary = not (probe or stream or media or bulk)
        wait_for_slot = (ordinary and self.ordinary_wait > 0 and not state.draining
                         and state.active >= self.ordinary and state.ordinary_waiters < self.ordinary)
        rejected = state.draining or (probe and (state.probes >= 2 or state.active >= self.ordinary))
        if not probe:
            rejected |= state.streams >= self.streams if stream else state.media >= self.media if media else (
                state.active >= self.ordinary or bulk and state.bulk >= self.bulk)
            rejected |= export and state.exports>=1
        if wait_for_slot:
            rejected = not await self._wait_for_ordinary_slot(state)
        if rejected:
            budget = ('probe' if probe else 'stream' if stream else 'media' if media else
                      'export' if export and state.exports >= 1 else
                      'bulk_report' if bulk_report and state.bulk >= self.bulk else
                      'bulk' if bulk and state.bulk >= self.bulk else 'ordinary')
            return await unavailable('draining' if state.draining else 'busy', budget=budget)(scope, receive, send)
        if probe:
            state.probes += 1
        elif stream:
            state.streams += 1
        elif media:
            state.media += 1
        else:
            state.active += 1
            state.bulk += int(bulk)
            state.exports += int(export)
        started = False
        body_done = False
        body_deadline = None
        body_bytes=0
        upload_limit=(11*1024*1024 if path.endswith('/speaking/responses') else
                      49*1024*1024 if path=='/api/staff/mocks/materials' else None)
        # Large file and base64 import routes have their own tighter domain limits.
        if path=='/api/uploads':
            upload_limit=61*1024*1024
        elif path=='/api/profile/photo':
            upload_limit=320000
        elif mock_audio_upload:
            upload_limit = MAX_MOCK_SPEAKING_AUDIO_BYTES
        elif mock_grading_upload:
            # The grading result can also arrive as a JSON-escaped string.
            upload_limit = MAX_MOCK_GRADING_JSON_BYTES * 6 + MIB // 4
        elif riwi_document:
            # Base64 source bytes plus the JSON envelope and replacement text.
            upload_limit = ((MAX_RIWI_DOCUMENT_BYTES + 2) // 3) * 4 + MIB
        elif upload_limit is None and path.startswith('/api/'):
            upload_limit=(8 if '/import' in path else 2)*1024*1024
        over_limit = False
        too_large = JSONResponse({'error':'payload_too_large'}, status_code=413,
                                 headers={'Cache-Control':'private, no-store'})
        # Safe reads have a response-start deadline. Mutations retain their own
        # operation timeouts so a successful commit is not cancelled mid-response.
        safe_read = method in ('GET', 'HEAD') and not path.startswith('/api/auth/') and path != '/api/frontend/session'
        timeout = self.probe_timeout if probe else self.read_timeout if safe_read and not stream else None

        async def bounded_receive():
            nonlocal body_done, body_deadline, body_bytes, over_limit
            if started or body_done:
                return await receive()
            if body_deadline is None:
                body_deadline = asyncio.get_running_loop().time() + self.body_timeout
            async with asyncio.timeout_at(body_deadline):
                message = await receive()
            if message['type']=='http.request':
                body_bytes+=len(message.get('body',b''))
                if upload_limit and body_bytes>upload_limit:
                    over_limit = True
                    raise HTTPException(413,'payload_too_large')
            if message['type'] == 'http.request' and not message.get('more_body', False):
                body_done = True
            return message

        deadline = None
        async def guarded_send(message):
            nonlocal started
            if message['type'] == 'http.response.start':
                started = True
                if deadline is not None:deadline.reschedule(None)
                if over_limit:
                    # A form/parser handler can catch HTTPException and send its
                    # own error. Keep the transport status consistent.
                    return await too_large(scope, receive, send)
            if not over_limit:
                await send(message)

        # HTTP framing gives a bodyless GET/HEAD no incoming payload to time.
        bodyless = method in ('GET','HEAD') and not any(
            k.lower()==b'transfer-encoding' or k.lower()==b'content-length' and v.strip()!=b'0'
            for k,v in scope.get('headers',()))
        incoming = receive if bodyless else bounded_receive
        try:
            if upload_limit and any(
                name.lower()==b'content-length' and value.strip().isdigit()
                and (len(value.strip().lstrip(b'0'))>20 or
                     int(value.strip().lstrip(b'0') or b'0')>upload_limit)
                for name,value in scope.get('headers',())
            ):
                return await too_large(scope, receive, send)
            if timeout is None:
                await self.app(scope, incoming, guarded_send)
            else:
                async with asyncio.timeout(timeout) as deadline:
                    await self.app(scope, incoming, guarded_send)
        except HTTPException:
            if started or not over_limit:
                raise
            await too_large(scope, receive, send)
        except (TimeoutError, WorkBusy) as exc:
            if started:
                raise  # Never append a second response or claim a partial stream succeeded.
            await unavailable('busy' if isinstance(exc, WorkBusy) else 'request_timeout')(scope, receive, send)
        finally:
            if probe:
                state.probes -= 1
            elif stream:
                state.streams -= 1
            elif media:
                state.media -= 1
            else:
                state.active -= 1
                state.bulk -= int(bulk)
                state.exports -= int(export)
                if state.ordinary_waiters:
                    state.ordinary_slot_released.set()
                    state.ordinary_slot_released = asyncio.Event()
