import httpx
import pytest

from test_academy_learning_journey import create_actor, journey, request
from app import tuition_ledger as ledger
from app.asgi import application


@pytest.mark.asyncio
async def test_branch_opening_carries_only_unassigned_receivables(journey):
    conn, client = journey
    owner = await create_actor(conn, 'Opening QA owner', 'owner')
    admin = await create_actor(conn, 'Opening QA cashier', 'admin')
    student = await create_actor(conn, 'Opening QA student', 'student')
    day = ledger.business_date(ledger.datetime.now(ledger.timezone.utc))
    charge = await ledger.create_charge(
        conn, actor_user_id=admin['id'], student_user_id=student['id'],
        period=ledger.period_key(day), due_date=day, gross_amount_minor=900000,
    )
    await ledger.approve_charge(conn, actor_user_id=owner['id'], charge_id=charge['id'])
    await ledger.post_charge(conn, actor_user_id=admin['id'], charge_id=charge['id'])
    await ledger.record_payment(
        conn, actor_user_id=admin['id'], student_user_id=student['id'],
        amount_minor=200000, idempotency_key='opening-test-before',
    )
    base = '/api/staff/academy/branches'
    branch = await request(client, owner, 'POST', base, expected=201, json={'name':'Opening QA', 'slug':'opening-qa'})
    branch_id = branch['branch']['id']
    member = f"{base}/{branch_id}/members/{student['id']}"
    await request(client, owner, 'PUT', member)
    await request(client, owner, 'PUT', member)
    await ledger.record_payment(
        conn, actor_user_id=admin['id'], student_user_id=student['id'],
        amount_minor=300000, idempotency_key='opening-test-after',
    )
    scope = (await request(client, owner, 'GET', f'{base}/{branch_id}/finance'))['branch']
    assert scope['openingReceivableMinor'] == '700000'
    assert scope['receivableMovementMinor'] == '-300000'
    assert scope['receivableBalanceMinor'] == '400000'
    assert await conn.fetchval("""SELECT count(*) FROM finance_audit_events
        WHERE action='branch_receivable_opened' AND subject_id=$1""", student['id']) == 1
    assert (await ledger.student_position(conn, student['id']))['balanceDueMinor'] == 400000


@pytest.mark.asyncio
async def test_branch_finance_authority_tracks_assignment_and_account_status(journey, monkeypatch):
    conn, client = journey
    monkeypatch.setenv('ACADEMY_FEATURES_ENABLED', '1')
    owner = await create_actor(conn, 'Scope owner', 'owner')
    admin = await create_actor(conn, 'Scope centre admin', 'admin')
    branch_admin = await create_actor(conn, 'Scope branch admin', 'admin')
    teacher = await create_actor(conn, 'Scope teacher', 'teacher')
    guardian = await create_actor(conn, 'Scope guardian', 'guardian')
    student = await create_actor(conn, 'Scope student', 'student')
    base = '/api/staff/academy/branches'
    branch_ids = [
        (await request(client, owner, 'POST', base, expected=201,
                       json={'name': f'Scope {slug}', 'slug': f'scope-{slug}'}))['branch']['id']
        for slug in ('one', 'two')
    ]
    own, other = (f'{base}/{branch}/finance' for branch in branch_ids)
    assignment = f"{base}/{branch_ids[0]}/members/{branch_admin['id']}"
    await request(client, admin, 'PUT', assignment, expected=403)
    await request(client, owner, 'PUT', assignment)
    current = dict(await conn.fetchrow('SELECT * FROM users WHERE id=$1', branch_admin['id']))
    assert current['role'] == 'branch_admin'

    await request(client, branch_admin, 'GET', own, expected=403)
    await request(client, branch_admin, 'GET', '/api/auth/state', expected=401)
    state = await request(client, current, 'GET', '/api/auth/state')
    assert state['role'] == 'branch_admin'
    assert (await request(client, current, 'GET', base))['branches'][0]['id'] == branch_ids[0]
    assert len((await request(client, current, 'GET', base))['branches']) == 1
    await request(client, current, 'GET', own)
    await request(client, current, 'GET', other, expected=404)
    for branch_path in (own, other):
        await request(client, owner, 'GET', branch_path)
        for actor in (admin, teacher, guardian, student):
            await request(client, actor, 'GET', branch_path, expected=403)

    payload = {'kind': 'cash_day', 'scopeKey': '2026-11-30', 'countedMinor': 0}
    await request(client, current, 'POST', other + '/closes', expected=404, json=payload)
    assert (await request(client, current, 'POST', own + '/closes', expected=201,
                          json=payload))['close']['counted_minor'] == 0
    assert (await request(client, current, 'POST', own + '/closes',
                          json=payload))['idempotent']
    assert await conn.fetchval('SELECT count(*) FROM academy_branch_finance_closes') == 1
    assert await conn.fetchval("""SELECT count(*) FROM finance_audit_events
        WHERE action='branch_finance_closed'""") == 1

    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=application),
                                 base_url='https://journey.test') as public:
        session = await request(public, current, 'GET', '/api/frontend/session')
        assert session['session']['user']['role'] == 'branch_admin'
        for path in (
            '/api/staff/finance/summary', '/api/staff/academy/today', '/api/finance/me/payments',
            '/api/frontend/staff/people', '/api/frontend/staff/admissions',
            f"/api/frontend/staff/student-results?id={student['id']}",
            '/api/frontend/view?route=/app/reports',
        ):
            await request(public, current, 'GET', path, expected=403)

    await conn.execute("UPDATE users SET account_status='suspended' WHERE id=$1", current['id'])
    await request(client, current, 'GET', own, expected=403)
    await request(client, current, 'POST', own + '/closes', expected=403, json=payload)
