"""Opt-in browser proof with disposable accounts, the real website and PostgreSQL."""
import asyncio
import json
import os
import socket
from datetime import datetime, timezone

import pytest
import uvicorn

from app import tuition_ledger as ledger
from app.asgi import application
from app.security import issue_token
from test_academy_learning_journey import ROOT, journey
from test_self_service_payments import family


@pytest.mark.asyncio
async def test_finance_browser(family, tmp_path):
    conn, _, people, _ = family
    owner, admin = people['owner']['id'], people['admin']['id']
    day = ledger.business_date(datetime.now(timezone.utc))
    await conn.execute("UPDATE users SET onboarding_completed_at=now(),locale='uz'")
    course = await conn.fetchval("INSERT INTO courses(slug,title) VALUES('qa-fin','IELTS') RETURNING id")
    for key, name, group, amount in [('student','Madina Karimova','IELTS-701',100000),
                                     ('second','Jamshid Aliyev','IELTS-805',50000)]:
        student = people[key]['id']
        await conn.execute("UPDATE users SET name=$1 WHERE id=$2",name,student)
        gid=await conn.fetchval("""INSERT INTO academy_groups(course_id,name,branch,capacity,starts_on)
            VALUES($1,$2,'Toshkent',10,$3) RETURNING id""",course,group,day)
        await conn.execute("""INSERT INTO academy_group_memberships(group_id,course_id,student_user_id,starts_on,status)
            VALUES($1,$2,$3,$4,'active')""",gid,course,student,day)
        contract=await ledger.create_contract(conn,actor_user_id=admin,student_user_id=student,
                                             course_id=course,monthly_amount_minor=240000,starts_on=day)
        await ledger.approve_contract(conn,actor_user_id=owner,contract_id=contract['id'])
        await ledger.activate_contract(conn,actor_user_id=owner,contract_id=contract['id'])
        await ledger.record_payment(conn,actor_user_id=admin,student_user_id=student,amount_minor=amount,
                                    idempotency_key='qa-'+key,method='cash' if key=='student' else 'bank')
    with socket.socket() as listener:
        listener.bind(('127.0.0.1',0))
        origin = f'http://127.0.0.1:{listener.getsockname()[1]}'
        server = uvicorn.Server(uvicorn.Config(application,lifespan='off',log_config=None,access_log=False))
        running = asyncio.create_task(server.serve(sockets=[listener]))
        process = None
        try:
            async with asyncio.timeout(10):
                while not server.started:
                    await asyncio.sleep(.05)
            process = await asyncio.create_subprocess_exec('node',str(ROOT/'frontend/vanilla/tests/browser-finance.mjs'),
                cwd=ROOT,env={**os.environ,'ACADEMY_UX_ORIGIN':origin,
                             'ACADEMY_UX_OUTPUT':os.getenv('ACADEMY_UX_OUTPUT',str(tmp_path))},
                stdin=asyncio.subprocess.PIPE,stdout=asyncio.subprocess.PIPE,stderr=asyncio.subprocess.PIPE)
            out, errors=await asyncio.wait_for(process.communicate(json.dumps({
                'token':issue_token(people['owner'])}).encode()),timeout=100)
            assert process.returncode==0, out.decode()+errors.decode()
            assert (await ledger.journal_is_balanced(conn))['balanced']
            assert await conn.fetchval('SELECT count(*) FROM tuition_charges')==4
            assert await conn.fetchval('SELECT count(*) FROM tuition_payments')==3
        finally:
            if process and process.returncode is None:
                process.kill()
                await process.wait()
            server.should_exit=True
            await asyncio.wait_for(running, timeout=10)
