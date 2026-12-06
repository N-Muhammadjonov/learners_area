"""Repeatable Academy 2.0 measurements on a fresh localhost-only synthetic database.

This is an observation runner, not a passing production-capacity assertion. It
records missed objectives and admission rejections without hiding them as success.
"""
from __future__ import annotations

import asyncio
import base64
from collections import Counter,deque
from collections.abc import Awaitable, Callable
import hashlib
import json
import os
from pathlib import Path
import platform
import resource
import subprocess
import sys
from time import perf_counter,process_time
from typing import Any, TypedDict
from uuid import UUID, uuid4

import asyncpg
import httpx
import uvicorn

from academy_http import DSN,ROOT,STUDENTS,percentile,seed
from measurements import Measurements
from soak_scenarios import MixedPulse
from app import db,tuition_ledger as ledger,self_service_payments as payments
from app.access_paths import BRANCH_API
from app.asgi import application
from app.security import SESSION_COOKIE,issue_token

ORIGIN='http://127.0.0.1:4197'
WAITS: deque[float]=deque(maxlen=200000)
SQL: Counter[str]=Counter()
SQL_MS: deque[float]=deque(maxlen=200000)


class ObservedConnection(asyncpg.Connection):
    async def observed(self,name: str,*args,**kwargs):
        started=perf_counter()
        try:return await getattr(super(),name)(*args,**kwargs)
        finally:
            SQL[name]+=1
            SQL_MS.append((perf_counter()-started)*1000)

    async def fetch(self,*args,**kwargs):return await self.observed('fetch',*args,**kwargs)
    async def fetchrow(self,*args,**kwargs):return await self.observed('fetchrow',*args,**kwargs)
    async def fetchval(self,*args,**kwargs):return await self.observed('fetchval',*args,**kwargs)
    async def execute(self,*args,**kwargs):return await self.observed('execute',*args,**kwargs)


def measured(values,point: float) -> float | None:
    return percentile(list(values),point) if values else None


PayloadReader = Callable[[str, str], Awaitable[tuple[int, dict[str, Any], str | None]]]


class ReadFixture(TypedDict):
    cookies: dict[str, str]
    student_ids: dict[str, str]
    expected_due: int
    part1_profile: bool


async def run_reads(
    request: PayloadReader, fixture: ReadFixture, concurrency: int, deadline: float,
    measurements: Measurements,
) -> int:
    cookies = fixture['cookies']
    children = fixture['student_ids']
    north = UUID(hashlib.md5(b'part1-north', usedforsecurity=False).hexdigest())
    kind_count = 14 if fixture['part1_profile'] else 10
    in_flight = peak_in_flight = 0

    async def read(index: int) -> tuple[str, int, float, str | None]:
        kind, n = index % kind_count, index % 1000 + 1
        student = f'student{index % STUDENTS + 1}'
        if kind < 4:
            who = 'student1' if kind == 0 else student
            path, name = '/api/finance/me/payments', 'student_payments'
        elif kind < 6:
            who = f'guardian{n}'
            path, name = f'/api/guardian/children/{children[f"student{n}"]}/payments', 'guardian_payments'
        elif kind == 6:
            who, path, name = student, '/api/academy/journey', 'student_journey'
        elif kind == 7:
            who, path, name = f'teacher{index % 100 + 1}', '/api/staff/academy/today', 'teacher_today'
        elif kind == 8:
            who, path, name = 'owner1', '/api/staff/finance/debtors', 'debtor_queue'
        elif kind == 9:
            who, path, name = 'owner1', '/api/staff/finance/summary', 'owner_summary'
        elif kind == 10:
            who, path, name = f'student{n}', '/api/frontend/session', 'student_session'
        elif kind == 11:
            who, path, name = 'branch-admin1', f'{BRANCH_API}/{north}/finance', 'branch_finance'
        elif kind == 12:
            who, name = f'guardian{n}', 'guardian_progress'
            path = f'/api/guardian/children/{children[f"student{n}"]}/progress?region=progressSummary'
        else:
            who, path, name = f'student{n}', '/api/vocabulary/packs', 'vocabulary_packs'

        started = perf_counter()
        code, value, reason = await request(path, cookies[who])
        if code == 200:
            if name.endswith('payments'):
                beneficiary = who if name == 'student_payments' else f'student{n}'
                assert value['beneficiaryStudentId'] == children[beneficiary]
            if name == 'student_payments' and who == 'student1':
                assert value['position']['balanceDueMinor'] == fixture['expected_due']
                assert len(value['history']) == 20
        elif code >= 500:
            reason = value.get('reason', value.get('error', 'unexplained'))
        return name, code, (perf_counter() - started) * 1000, reason

    async def worker(index: int) -> None:
        nonlocal in_flight, peak_in_flight
        while perf_counter() < deadline:
            in_flight += 1
            peak_in_flight = max(peak_in_flight, in_flight)
            try:
                measurements.add(*(await read(index)))
            finally:
                in_flight -= 1
            index += concurrency

    await asyncio.gather(*(worker(index) for index in range(concurrency)))
    return peak_in_flight


def http_client() -> httpx.AsyncClient:
    return httpx.AsyncClient(
        base_url=ORIGIN, trust_env=False, timeout=30,
        limits=httpx.Limits(max_connections=2100, max_keepalive_connections=2100),
    )


async def read_client() -> None:
    import aiohttp

    fixture, concurrency = json.loads(sys.stdin.buffer.readline())
    async with aiohttp.ClientSession(
        base_url=ORIGIN, timeout=aiohttp.ClientTimeout(total=30), trust_env=False,
        cookie_jar=aiohttp.DummyCookieJar(), connector=aiohttp.TCPConnector(limit=2100),
        headers={'Accept-Encoding': 'gzip, deflate'},
    ) as api:
        async def request(path: str, cookie: str) -> tuple[int, dict[str, Any], str | None]:
            try:
                async with api.get(path, headers={'cookie': cookie}, allow_redirects=False) as response:
                    return response.status, json.loads(await response.read()), None
            except (aiohttp.ClientError, TimeoutError) as exc:
                return 0, {}, type(exc).__name__

        print('ready', flush=True)
        deadline = float(sys.stdin.buffer.readline())
        measurements = Measurements()
        cpu_started = process_time()
        peak = await run_reads(request, fixture, concurrency, deadline, measurements)
        print(json.dumps({
            **measurements.summary(), 'readRequestsInFlightPeak': peak,
            'loadClientCpuSeconds': round(process_time() - cpu_started, 2),
            'loadClientPeakRssKiB': resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
        }), flush=True)


async def start_read_client(fixture: ReadFixture, concurrency: int) -> asyncio.subprocess.Process:
    client = await asyncio.create_subprocess_exec(
        sys.executable, __file__, '--read-client', stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
    )
    try:
        assert client.stdin is not None and client.stdout is not None
        client.stdin.write((json.dumps([fixture, concurrency]) + '\n').encode())
        await client.stdin.drain()
        if await asyncio.wait_for(client.stdout.readline(), 30) != b'ready\n':
            raise RuntimeError('isolated read client did not start')
    except BaseException:
        await stop_read_client(client)
        raise
    return client


async def stop_read_client(client: asyncio.subprocess.Process) -> None:
    if client.returncode is None:
        try:
            client.terminate()
        except ProcessLookupError:
            pass
        await client.wait()


async def main() -> None:
    # Exact DSN + empty-database guard in seed: production hosts, existing databases,
    # production environment and inherited live merchant credentials are refused.
    assert os.environ.get('DATABASE_URL')==DSN and os.getenv('APP_ENV')=='test'
    rate_backend = os.getenv('RATE_LIMIT_BACKEND')
    assert os.getenv('LOAD_TEST_ONLY')=='1' and rate_backend in ('memory', 'postgres')
    assert not any(os.getenv(key) for key in ('CLICK_SECRET_KEY','PAYME_KEY','UZUM_API_KEY'))
    duration=float(os.getenv('ACADEMY_LOAD_SECONDS','5'))
    assert 1<=duration<=86400
    levels=[int(n) for n in os.getenv('ACADEMY_LOAD_LEVELS','100,250,500,1000,2000').split(',')]
    assert levels and all(1<=n<=2000 for n in levels)
    part1_profile = os.getenv('ACADEMY_LOAD_PART1_PROFILE') == '1'
    users,volume=await seed(include_branches=part1_profile)
    actors={u['name']:u for u in users}
    owner,student=actors['owner1'],actors['student1']
    for key,value in {'PAYME_ENVIRONMENT':'sandbox','PAYME_SANDBOX_VERIFIED':'1','PAYME_LIVE_VERIFIED':'0',
        'PAYME_MERCHANT_ID':'isolated-load','PAYME_KEY':'isolated-load-key','PAYME_LOGIN':'Paycom',
        'PAYMENTS_RETURN_ORIGIN':'https://isolated.invalid'}.items():os.environ[key]=value
    conn=await asyncpg.connect(DSN)
    await db.initialize_connection(conn)
    try:
        # Populate the maximum default history page through the actual money service.
        async with conn.transaction():
            for n in range(10):
                await ledger.record_payment(conn,actor_user_id=owner['id'],student_user_id=student['id'],
                    amount_minor=1000,idempotency_key='isolated-load-cash-'+str(n))
                await payments.create_intent(conn,payer=student,student_id=student['id'],link_id=None,
                    body=payments.IntentCreate(amountMinor=137531,provider='payme',idempotencyKey=uuid4()))
        expected_due=(await ledger.student_position(conn,student['id']))['balanceDueMinor']
        version=await conn.fetchval('SHOW server_version')
        await conn.execute('ANALYZE')
    finally:await conn.close()
    original_create_pool=asyncpg.create_pool
    async def observed_pool(*args,**kwargs):
        return await original_create_pool(*args,**kwargs,connection_class=ObservedConnection)
    asyncpg.create_pool=observed_pool
    original_observe=db.BoundedPool._observe_acquire
    def observe(self,seconds):
        WAITS.append(seconds*1000)
        original_observe(self,seconds)
    db.BoundedPool._observe_acquire=observe
    cookies={name:SESSION_COOKIE+'='+issue_token(user) for name,user in actors.items()}
    fixture: ReadFixture = {
        'cookies': cookies,
        'student_ids': {name: str(user['id']) for name, user in actors.items() if name.startswith('student')},
        'expected_due': expected_due, 'part1_profile': part1_profile,
    }
    source=subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip()
    dirty=bool(subprocess.check_output(['git','status','--porcelain'],cwd=ROOT,text=True).strip())
    receipt={'sourceCommit':source,'workingTreeModified':dirty,'verificationLevel':'LOCALLY_TESTED',
        'sourceSha256':{str(p.relative_to(ROOT)):hashlib.sha256(p.read_bytes()).hexdigest() for p in (
            Path(__file__),Path(__file__).with_name('measurements.py'),Path(__file__).with_name('soak_scenarios.py'),
            ROOT/'services/backend/app/self_service_payments.py',ROOT/'services/backend/app/self_service_payment_port.py',
            ROOT/'services/backend/app/academy_workbench.py',ROOT/'services/backend/app/academy_workbench_port.py',
            ROOT/'services/backend/app/tuition_ledger.py',ROOT/'services/backend/app/db.py')},
        'externalProviderVerified':False,'registeredStudents':STUDENTS,'fixture':volume,
        'environment':{'python':platform.python_version(),'postgres':version,'cpuCount':os.cpu_count(),
            'poolMax':db.pool_settings()[0],'requestBudget':os.getenv('REQUEST_BUDGET_ORDINARY','64'),
            'rateBackend': rate_backend, 'statementCacheSize': db.statement_cache_size(DSN),
            'eventLoop': type(asyncio.get_running_loop()).__module__, 'workers': 1,
            'transport': 'localhost HTTP; application/DB share runner',
            'clientProcess': 'separate' if part1_profile else 'shared',
            'clientLibrary': 'aiohttp' if part1_profile else 'httpx'},'levels':[]}
    print(json.dumps({'fixture':receipt['fixture'],'environment':receipt['environment']}),flush=True)
    server=uvicorn.Server(uvicorn.Config(application,host='127.0.0.1',port=4197,backlog=4096,access_log=False,log_config=None))
    active=asyncio.create_task(server.serve())
    auth='Basic '+base64.b64encode(b'Paycom:isolated-load-key').decode()
    pulse=None
    try:
        async with http_client() as api:
            async def request(path: str, cookie: str) -> tuple[int, dict[str, Any], str | None]:
                try:
                    response = await api.get(path, headers={'cookie': cookie})
                    return response.status_code, response.json(), None
                except httpx.HTTPError as exc:
                    return 0, {}, type(exc).__name__

            for _ in range(100):
                try:
                    if (await api.get('/readyz')).status_code==200:break
                except httpx.ConnectError:pass
                await asyncio.sleep(.05)
            else:raise RuntimeError('isolated server did not become ready')
            if os.getenv('ACADEMY_LOAD_MIXED')=='1':
                pulse=MixedPulse(api,actors,cookies,auth,DSN)
                await pulse.prepare()
            south = UUID(hashlib.md5(b'part1-south', usedforsecurity=False).hexdigest())

            for concurrency in levels:
                read_client_process = await start_read_client(fixture, concurrency) if part1_profile else None
                WAITS.clear()
                SQL_MS.clear()
                SQL.clear()
                cpu, started = process_time(), perf_counter()
                deadline = started + duration
                lock_peak = 0
                event_loop_lag: deque[float] = deque(maxlen=200000)
                monitoring = True
                measurements = Measurements()
                async def monitor():
                    nonlocal lock_peak
                    observer=await asyncpg.connect(DSN)
                    try:
                        while monitoring:
                            expected=perf_counter()+.1;await asyncio.sleep(.1)
                            event_loop_lag.append(max(0,(perf_counter()-expected)*1000))
                            lock_peak=max(lock_peak,await observer.fetchval("SELECT count(*) FROM pg_stat_activity WHERE wait_event_type='Lock' AND pid<>pg_backend_pid()"))
                    finally:await observer.close()
                async def heartbeat():
                    while monitoring:
                        await asyncio.sleep(45)
                        if monitoring:
                            print(json.dumps({'heartbeatSeconds':round(perf_counter()-started),
                                'requests':measurements.times.count,'status':dict(measurements.status),
                                'rssKiB':resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
                                'mixedPulses':pulse.pulses if pulse else 0}),flush=True)
                monitor_task=asyncio.create_task(monitor())
                heartbeat_task = asyncio.create_task(heartbeat()) if not part1_profile else None
                pulse_task = asyncio.create_task(pulse.run(deadline)) if pulse else None
                try:
                    if read_client_process is None:
                        peak = await run_reads(request, fixture, concurrency, deadline, measurements)
                        sample = {**measurements.summary(), 'readRequestsInFlightPeak': peak}
                    else:
                        stdout, _ = await asyncio.wait_for(
                            read_client_process.communicate(f'{deadline}\n'.encode()), duration + 45,
                        )
                        if read_client_process.returncode != 0:
                            raise RuntimeError('isolated read client failed')
                        sample = json.loads(stdout)
                finally:
                    monitoring = False
                    if heartbeat_task:
                        heartbeat_task.cancel()
                        await asyncio.gather(heartbeat_task, return_exceptions=True)
                    if read_client_process:
                        await stop_read_client(read_client_process)
                    await monitor_task
                    if pulse_task:
                        await pulse_task
                elapsed = perf_counter() - started
                rss = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
                cpu_used = round(process_time() - cpu, 2)
                usage = {'applicationCpuSeconds': cpu_used, 'applicationPeakRssKiB': rss} if part1_profile else {
                    'appAndClientCpuSeconds': cpu_used, 'appAndClientPeakRssKiB': rss,
                }
                result = {**sample, **usage, 'concurrency': concurrency, 'admissionSeconds': duration,
                    'elapsedSeconds': round(elapsed, 2), 'rps': round(sample['requests'] / elapsed, 2),
                    'poolWaitP95Ms': measured(WAITS, .95), 'poolLeasesSampled': len(WAITS),
                    'sqlCalls': dict(SQL), 'sqlP95Ms': measured(SQL_MS, .95), 'lockWaitersPeak': lock_peak,
                    'eventLoopLagP95Ms': measured(event_loop_lag, .95)}
                # Probe a real unrelated child at every level; never infer isolation from latency.
                forbidden=await api.get(f"/api/guardian/children/{actors['student1001']['id']}/payments",headers={'cookie':cookies['guardian1']})
                assert forbidden.status_code==403
                if part1_profile:
                    denied = await api.get(f'{BRANCH_API}/{south}/finance',
                        headers={'cookie':cookies['branch-admin1']})
                    assert denied.status_code == 404
                result['crossScopeDenied']=True;receipt['levels'].append(result)
                print(json.dumps(result),flush=True)
                assert (await api.get('/readyz')).status_code==200
                await asyncio.sleep(.25)
            if pulse:receipt['mixedWorkload']=await pulse.verify()
            # Callback burst uses actual auth, durable intent and idempotent settlement.
            headers={'cookie':cookies['student1'],'origin':ORIGIN}
            created=await api.post('/api/finance/me/intents',headers=headers,json={
                'amountMinor':137531,'provider':'payme','idempotencyKey':str(uuid4())})
            assert created.status_code==200,created.text
            order=created.json()
            async def rpc(method,params):
                return await api.post('/api/payments/callbacks/payme',headers={'authorization':auth},json={'id':1,'method':method,'params':params})
            import time
            prepared=await rpc('CreateTransaction',{'id':'isolated-burst','time':int(time.time()*1000),
                'amount':13753100,'account':{'order_id':order['intentId']}})
            assert prepared.json()['result']['state']==1
            begin=perf_counter()
            replies=await asyncio.gather(*(rpc('PerformTransaction',{'id':'isolated-burst'}) for _ in range(50)))
            acknowledged=sum(r.status_code==200 and r.json().get('result',{}).get('state')==2 for r in replies)
            assert acknowledged==50
            check=await asyncpg.connect(DSN);await db.initialize_connection(check)
            try:
                effects=await check.fetchval("SELECT count(*) FROM finance_journal_entries WHERE source_type='provider_payment'")
                expected_effects=2 if pulse else 1
                assert effects==expected_effects and await check.fetchval('SELECT count(*) FROM tuition_provider_events')==expected_effects
                assert (await ledger.journal_is_balanced(check))['balanced']
                receipt['callbackBurst']={'requests':50,'acknowledged':acknowledged,'journalEffects':effects,
                    'seconds':round(perf_counter()-begin,3),'balanced':True,'externalProviderVerified':False}
            finally:await check.close()
    finally:
        if pulse:pulse.close()
        server.should_exit=True;await active
        asyncpg.create_pool=original_create_pool;db.BoundedPool._observe_acquire=original_observe
    output=Path(os.getenv('ACADEMY_LOAD_RECEIPT',str(ROOT/'docs/verification/academy-ux/load-receipt.json')))
    output.parent.mkdir(parents=True,exist_ok=True);output.write_text(json.dumps(receipt,indent=2)+'\n')
    print(json.dumps({'receipt':str(output),'callbackBurst':receipt['callbackBurst']}),flush=True)


if __name__ == '__main__':
    native_profile = os.getenv('ACADEMY_LOAD_PART1_PROFILE') == '1'
    loop_factory = uvicorn.Config(application).get_loop_factory() if native_profile else None
    with asyncio.Runner(loop_factory=loop_factory) as runner:
        runner.run(read_client() if sys.argv[1:] == ['--read-client'] else main())
