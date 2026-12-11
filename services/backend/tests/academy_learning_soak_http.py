"""Paced two-hour verification against a disposable loopback PostgreSQL fixture."""
from __future__ import annotations

import asyncio
import base64
import json
import os
from pathlib import Path
import resource
import subprocess
import time
from soak_scenarios import MixedPulse

import asyncpg
import httpx
import uvicorn
from academy_http import DSN, seed, ORIGIN
from measurements import Measurements
from app.asgi import application
from app.security import issue_token, SESSION_COOKIE

async def main():
    if (os.environ.get('DATABASE_URL') != DSN or os.environ.get('APP_ENV') != 'test'
            or os.environ.get('LOAD_TEST_ONLY') != '1' or os.environ.get('RATE_LIMIT_BACKEND') != 'postgres'):
        raise RuntimeError('The Academy soak requires its isolated PostgreSQL fixture')
    users, volume = await seed()
    by_name = {u['name']: u for u in users}
    cookies = {u['name']: SESSION_COOKIE + '=' + issue_token(u) for u in users}
    db = await asyncpg.connect(DSN)
    output = Path(os.environ['ACADEMY_LOAD_RECEIPT'])
    receipt = {'commit': subprocess.check_output(['git', 'rev-parse', 'HEAD'], text=True).strip(), 'fixture': volume,
               'postgres': await db.fetchval('SHOW server_version'), 'keepAliveSeconds': {'client': 3, 'server': 5},
               'requiredSeconds': int(os.environ['ACADEMY_LOAD_SECONDS'])}
    def write_receipt(**updates):
        receipt.update(updates)
        temporary = output.with_suffix('.tmp')
        temporary.write_text(json.dumps(receipt, indent=2)+'\n')
        temporary.replace(output)
    passage, question, listening, audio_question = await db.fetchrow("""
        WITH p AS (INSERT INTO reading_passages(title,body_text,publication_state)
          VALUES('Synthetic mixed reading','The evidence names a lighthouse.','published') RETURNING id),
        q AS (INSERT INTO reading_questions(passage_id,"order",type,type_code,question_text,correct_answer,explanation)
          SELECT id,1,'short_answer','short_answer','Which building?','lighthouse','Synthetic review' FROM p RETURNING id),
        l AS (INSERT INTO listening_tests(created_by_user_id,title,audio_type,audio_url,publication_state)
          VALUES(md5('owner1')::uuid,'Mixed listening','audio','/api/resources/listening/fixture.mp3','published') RETURNING id),
        a AS (INSERT INTO listening_questions(test_id,"order",type,type_code,question_text,correct_answer,explanation)
          SELECT id,1,'short_answer','short_answer','Which place?','station','Synthetic review' FROM l RETURNING id)
        SELECT p.id,q.id,l.id,a.id FROM p,q,l,a
    """)
    server = uvicorn.Server(uvicorn.Config(application,host='127.0.0.1',port=4197,access_log=False,
                                           log_config=None,timeout_keep_alive=5))
    running = asyncio.create_task(server.serve())
    pulse = None
    os.environ.update(PAYME_ENVIRONMENT='sandbox', PAYME_SANDBOX_VERIFIED='1', PAYME_LIVE_VERIFIED='0',
        PAYME_MERCHANT_ID='isolated-soak', PAYME_KEY='isolated-soak-key', PAYME_LOGIN='Paycom',
        PAYMENTS_RETURN_ORIGIN='https://isolated.invalid')
    callback_auth = 'Basic ' + base64.b64encode(b'Paycom:isolated-soak-key').decode()
    measured_seconds = int(os.environ['ACADEMY_LOAD_SECONDS'])
    assert measured_seconds >= 7200
    try:
        async with httpx.AsyncClient(base_url=ORIGIN, trust_env=False, timeout=10,
                                     limits=httpx.Limits(max_connections=240, max_keepalive_connections=220,
                                                         keepalive_expiry=3)) as client:
            for _ in range(70):
                try:
                    if (await client.get('/readyz')).status_code == 200:
                        break
                except httpx.HTTPError:
                    pass
                await asyncio.sleep(.1)
            else:
                raise RuntimeError('Local app readiness did not pass')

            pulse = MixedPulse(client, by_name, cookies, callback_auth, DSN)
            await pulse.prepare()

            count = 100
            obs = Measurements()
            ordinary = Measurements()
            seen = set()
            confirmed = {}
            cpu = time.process_time()
            start = time.monotonic()
            stop = start + measured_seconds
            peak_connections = 0

            async def observe():
                nonlocal peak_connections
                while time.monotonic() < stop:
                    open_connections = await db.fetchval("""
                        SELECT count(*) FROM pg_stat_activity WHERE datname=current_database()
                          AND backend_type='client backend' AND pid<>pg_backend_pid()
                    """)
                    peak_connections = max(peak_connections,open_connections)
                    await asyncio.sleep(.5)

            async def request(label, user, method, path, body=None):
                began = time.monotonic()
                complex_report = label == 'owner_pdf'
                try:
                    response = await client.request(method, path, json=body,
                        headers={'Cookie':cookies[user], 'Origin':ORIGIN})
                    status = response.status_code
                    result = {} if complex_report and status == 200 else response.json()
                    if complex_report and status == 200 and not response.content.startswith(b'%PDF-'):
                        raise ValueError('invalid report content')
                    reason = None if status == 200 else result.get('reason') or result.get('error') or str(status)
                    if status != 200:
                        print(json.dumps({'failedEndpoint':label,'status':status,'reason':reason}),flush=True)
                except (httpx.HTTPError,ValueError) as exc:
                    causes = []
                    cause = exc
                    while cause is not None:
                        causes.append({'type': type(cause).__name__, 'detail': str(cause)})
                        cause = cause.__cause__
                    print(json.dumps({'failedEndpoint':label,'transportOrPayload':causes}),flush=True)
                    status, result, reason = 0, None, type(exc).__name__
                duration_ms = 1000*(time.monotonic()-began)
                obs.add(label,status,duration_ms,str(reason) if reason else None)
                if not complex_report:
                    ordinary.add(label,status,duration_ms,str(reason) if reason else None)
                return result if status == 200 else None

            async def worker(number):
                await asyncio.sleep(number/count)
                tick = 0
                while time.monotonic() < stop:
                    began = time.monotonic()
                    n = 1+(number + count*tick) % 10000
                    user = 'student'+str(n)
                    seen.add(n)
                    choice = (number+tick) % 12
                    if choice < 5:
                        label, route = [('reading','/app/reading/academic'),('listening','/app/listening/academic'),
                            ('vocabulary',None),('grammar','/app/grammar'),('progress','/app/progress&region=progressSummary')][choice]
                        path = '/api/vocabulary?limit=50&offset=0' if route is None else '/api/frontend/view?route='+route
                        await request(label,user,'GET',path)
                    elif choice == 5:
                        p = 1+n % 1000
                        target = by_name['student'+str(p)]['id']
                        await request('guardian','guardian'+str(p),'GET',f'/api/guardian/children/{target}/attendance')
                    elif choice == 6:
                        await request('academy',user,'GET','/api/academy/journey')
                    elif choice == 7:
                        await request('finance','owner1','GET','/api/staff/finance/summary')
                    elif choice == 8:
                        await request('report',user,'GET','/api/reports?scope=student&period=on_demand&format=json&lang=uz')
                    else:
                        is_reading = choice != 11
                        kind, context, q, correct = ('reading', {'passageId':str(passage)}, question, 'lighthouse') if is_reading else (
                            'listening', {'testId':str(listening)}, audio_question, 'station')
                        opened = await request(kind+'_start',user,'POST',f'/api/{kind}/attempts',context)
                        if opened and opened.get('id'):
                            ident = opened['id']
                            result = await request(kind+'_submit',user,'POST',f'/api/{kind}/attempts/{ident}/submit',
                                {'answers':[{'questionId':str(q),'answer':correct}]})
                            if result:
                                confirmed[ident] = (kind,by_name[user]['id'],result['score'])
                    tick += 1
                    await asyncio.sleep(max(0,2-(time.monotonic()-began)))

            async def pdf_reports():
                await asyncio.sleep(4)
                while time.monotonic() < stop:
                    now = time.monotonic()
                    await request('owner_pdf','owner1','GET','/api/reports?scope=owner&period=on_demand&format=pdf&lang=uz')
                    await asyncio.sleep(min(max(0,30-(time.monotonic()-now)),max(0,stop-time.monotonic())))

            async def heartbeats():
                while time.monotonic() < stop:
                    await asyncio.sleep(min(60, max(0,stop-time.monotonic())))
                    current = obs.summary()
                    checkpoint = {'elapsedSeconds':round(time.monotonic()-start),
                          'requests':current['requests'],'status':current['status'],
                          'p95Ms':ordinary.times.percentile(.95),'dbConnectionsPeak':peak_connections,
                          'ownerPdfP95Ms':current['endpoints'].get('owner_pdf',{}).get('p95Ms'),
                          'financePulses':pulse.pulses,
                          'errors':current['errors'],
                          'failuresByEndpoint':{name:{code:total for code,total in row['status'].items() if code != 200}
                            for name,row in current['endpoints'].items() if any(code != 200 for code in row['status'])}}
                    write_receipt(status='running', checkpoint=checkpoint)
                    print(json.dumps(checkpoint),flush=True)
                    if any(status != 200 for status in obs.status):
                        raise RuntimeError('Soak acceptance failed during the active interval')

            tasks = [asyncio.create_task(job) for job in (observe(), heartbeats(), pulse.run(stop), pdf_reports(),
                                                          *(worker(i) for i in range(count)))]
            try:
                await asyncio.gather(*tasks)
            except Exception as exc:
                for task in tasks:
                    task.cancel()
                await asyncio.gather(*tasks, return_exceptions=True)
                write_receipt(status='failed', error={'type':type(exc).__name__,'detail':str(exc)},
                              measurements=obs.summary())
                raise
            duration = time.monotonic() - start
            cpu_seconds = round(time.process_time()-cpu,2)
            lost, extra, wrong_scores = 0, 0, 0
            for kind, column, parent in [('reading','passage_id',passage),('listening','test_id',listening)]:
                rows = await db.fetch(f"SELECT id,user_id,score FROM {kind}_attempts WHERE {column}=$1 AND status='completed'",parent)
                recorded = {str(row['id']):row for row in rows}
                expected = {ident:(owner,score) for ident,(record_kind,owner,score) in confirmed.items() if record_kind == kind}
                lost += sum(ident not in recorded or recorded[ident]['user_id'] != owner for ident,(owner,_) in expected.items())
                extra += len(recorded.keys()-expected.keys())
                wrong_scores += sum(score != 1 or (ident in recorded and recorded[ident]['score'] != score)
                                    for ident,(_,score) in expected.items())
            result = {**obs.summary(),'sessions':count,'distinctLearners':len(seen),
                      'rps':round(obs.times.count/duration,2),'activeSeconds':round(duration,2),
                      'appAndClientCpuSeconds':cpu_seconds,
                      'appAndClientPeakRssKiB':resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
                      'databaseConnectionsPeak':peak_connections,'verifiedSubmissions':len(confirmed),
                      'lostConfirmedSubmissions':lost,'extraCompletedSubmissions':extra,'incorrectScores':wrong_scores,
                      'ordinary':ordinary.summary()}
            write_receipt(status='verifying', measurements=result)
            result['mixedFinance'] = await pulse.verify()
            pdf_p95 = result['endpoints']['owner_pdf']['p95Ms']
            accepted = (duration >= measured_seconds and len(seen) >= 1000 and
                        all(code == 200 for code in obs.status) and not (lost or extra or wrong_scores) and
                        ordinary.summary()['readObjectiveMet'] and pdf_p95 is not None and pdf_p95 <= 2000 and
                        result['mixedFinance']['cashWriteObjectiveMet'] and result['mixedFinance']['pulses'] >= 200)
            write_receipt(status='passed' if accepted else 'failed', levels=[result])
            print(json.dumps(result),flush=True)
            assert accepted, 'Soak acceptance checks failed'
    except Exception as exc:
        if receipt.get('status') != 'failed':
            write_receipt(status='failed', error={'type':type(exc).__name__,'detail':str(exc)})
        raise
    finally:
        if pulse:
            pulse.close()
        server.should_exit=True
        await running
        await db.close()

if __name__ == '__main__':
    asyncio.run(main())
