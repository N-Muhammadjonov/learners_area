import pytest

from test_academy_learning_journey import create_actor, journey, request
from app import tuition_ledger as ledger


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
