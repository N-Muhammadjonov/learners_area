"""Real HTTP, isolated PostgreSQL and journal invariants for the finance workbench."""
import asyncio
from datetime import datetime, timezone, timedelta
from uuid import uuid4

import pytest

from app import tuition_ledger as ledger
from test_self_service_payments import family, journey, request

API = '/api/staff/finance'
DAY = ledger.business_date(datetime.now(timezone.utc))
PERIOD = ledger.period_key(DAY)


async def register(client, actor, view, **filters):
    return await request(client, actor, 'GET', API+'/register',
                         params=dict(view=view, start=str(DAY), end=str(DAY), **filters))


@pytest.mark.asyncio
async def test_expense_register_counts_once_and_closes_cash(family):
    conn, client, a, _ = family
    payload = dict(commandId=str(uuid4()), category='rent', method='cash', note='Room',
                   amountMinor=60000, businessDate=str(DAY))
    for role in ('teacher', 'student', 'guardian'):
        await request(client,a[role],'POST',API+'/expenses',403,json=payload)
        await request(client,a[role],'POST',API+'/charges/bulk',403,json={})
        await request(client,a[role],'GET',API+'/register',403,
                      params=dict(view='expenses',start=str(DAY),end=str(DAY)))
    async def expense(expected=200, **changes):
        return await request(client,a['admin'],'POST',API+'/expenses',expected,json={**payload,**changes})
    for invalid in [True,1.2,-1,0,'123']:
        await expense(422, amountMinor=invalid)
    await expense(422,category='fees')
    await expense(422,businessDate=str(DAY+timedelta(days=1)))
    await expense(403,businessDate=str(DAY-timedelta(days=2)))
    answers = await asyncio.gather(expense(),expense())
    assert sorted(x['duplicate'] for x in answers)==[False,True]
    await expense(409, amountMinor=12)
    await expense(commandId=str(uuid4()),category='other',method='bank',amountMinor=12000)
    filtered = await register(client,a['admin'],'expenses',category='rent')
    assert filtered['total']==1 and filtered['items'][0]['note']=='Room'
    assert filtered['expenseMinor']==72000 and filtered['profitMinor']==-72000
    assert filtered['categories']['rent']==60000
    assert (await register(client,a['owner'],'expenses',category='marketing'))['total']==0
    assert (await ledger.reconcile_summary(conn,start=DAY,end=DAY))['ok']
    close = await ledger.close_day(conn,actor_user_id=a['owner']['id'],business_date=DAY,
                                   counted_minor=40000,opening_minor=100000)
    assert close['variance_minor']==0
    await expense(409,commandId=str(uuid4()))


@pytest.mark.asyncio
async def test_registers_and_bulk_contract_scope(family):
    conn,client,a,_=family
    admin,owner,student=a['admin'],a['owner'],a['student']['id']
    course=await conn.fetchval("INSERT INTO courses(slug,title) VALUES('test','Test') RETURNING id")
    group=await conn.fetchval("""INSERT INTO academy_groups(course_id,name,branch,capacity,starts_on)
        VALUES($1,'Group A','Central',10,$2) RETURNING id""",course,DAY)
    await conn.execute("""INSERT INTO academy_group_memberships(group_id,course_id,student_user_id,starts_on,status)
        VALUES($1,$2,$3,$4,'active')""",group,course,student,DAY)
    for person in (student,a['second']['id']):
        contract=await ledger.create_contract(conn,actor_user_id=admin['id'],student_user_id=person,
                    course_id=course,monthly_amount_minor=240000,starts_on=DAY)
        await ledger.approve_contract(conn,actor_user_id=owner['id'],contract_id=contract['id'])
        await ledger.activate_contract(conn,actor_user_id=owner['id'],contract_id=contract['id'])
    await ledger.add_discount(conn,actor_user_id=owner['id'],contract_id=contract['id'],
                              period=PERIOD,amount_minor=10000,reason='Test discount')
    body=dict(commandId=str(uuid4()),groupId=str(group),dueDate=str(DAY),note='December')
    async def bulk(**changes):
        return await request(client,admin,'POST',API+'/charges/bulk',json={**body,**changes})
    first=await bulk()
    assert first['created']==1 and first['skipped']==0 and (await bulk())['duplicate']
    assert (await bulk(commandId=str(uuid4())))['skipped']==1
    concurrent=await asyncio.gather(*(bulk(commandId=str(uuid4()),groupId=None) for _ in range(3)))
    assert sum(r['created'] for r in concurrent)==1
    charges=await register(client,admin,'charges')
    assert sorted(x['amountMinor'] for x in charges['items'] if x['status']=='draft')==[230000,240000]
    assert charges['total']==4 and sum(x['note']=='December' for x in charges['items'])==2
    assert (await register(client,admin,'charges',offset=4))['items']==[]
    await ledger.record_payment(conn,actor_user_id=admin['id'],student_user_id=student,
                                amount_minor=110000,idempotency_key='test-payment')
    payments=await register(client,owner,'payments')
    assert payments['total']==1 and payments['items'][0]['groups']==['Group A']
    trends=await register(client,admin,'trends')
    assert len(trends['items'])==6 and trends['items'][-1]['cash']==110000
    debt=await request(client,owner,'GET',API+'/debtors',params={'groupId':str(group)})
    assert debt['total']==1 and debt['items'][0]['paidMinor']==110000
    assert debt['items'][0]['chargedMinor']==900000 and debt['items'][0]['balanceDueMinor']==790000
    totals=await request(client,admin,'GET',API+'/summary')
    assert totals['debtorCount']==2 and totals['paymentCount']==1
    assert totals['postedCount']==2 and totals['chargeCount']==4


@pytest.mark.asyncio
async def test_reminder_is_a_private_reviewable_draft_and_rechecks_balance(family):
    conn,client,a,_=family
    route='/api/staff/academy/assistant/proposals'
    student=a['student']['id']
    body=dict(action='payment_reminder',studentId=str(student),locale='uz')
    await request(client,a['teacher'],'POST',route,403,json=body)
    draft=await request(client,a['owner'],'POST',route,json=body)
    assert draft['brand']=='RIWI' and draft['approvalRequired'] and not draft['canExecute']
    assert [row['id'] for row in draft['workflows']]==['collections']
    assert '900 000' in draft['draftText'] and draft['mode']=='local'
    await ledger.record_payment(conn,actor_user_id=a['admin']['id'],student_user_id=student,
                                amount_minor=900000,idempotency_key='reminder-paid')
    cleared=await request(client,a['admin'],'POST',route,json=body)
    assert not cleared['draftText'] and cleared['evidence'][0]['value']==0
    assert await conn.fetchval('SELECT count(*) FROM guardian_message_batches')==0
