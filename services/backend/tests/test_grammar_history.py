"""An empty local profile can restore account-specific Grammar participation."""
import asyncio

import pytest
from test_academy_learning_journey import create_actor, journey, request
from app.coin_rewards import grammar_exercise

URL = '/api/coins/grammar-book/progress'


@pytest.mark.asyncio
async def test_progress_history_is_private_read_only_and_does_not_regrade_legacy_evidence(journey):
    db, cl = journey
    student = await create_actor(db, 'Grammar learner', 'student')
    other = await create_actor(db, 'Other learner', 'student')
    owner = await create_actor(db, 'Owner', 'owner')
    assert (await cl.get(URL)).status_code == 401
    block = grammar_exercise('v62', 'GM-T001', 0, 0)
    correct = [item['a'][0] for item in block['items']]
    post = '/api/coins/grammar-book/complete'
    body = dict(level='v62', unitId='GM-T001', stage=0, exercise=0, answers=correct)
    invalid = await request(cl, student, 'POST', post, json={**body, 'answers':['invalid']*len(correct)})
    assert invalid['reason'] == 'incomplete'
    assert (await request(cl, student, 'GET', URL))['blocks'] == {}
    results = await asyncio.gather(*(request(cl, student, 'POST', post, json=body) for _ in range(2)))
    assert all(r['ok'] and r['reason'] in (None, 'already_rewarded') for r in results)
    for unit, stage, exercise, kind in [('GM-T002', 2, 1, 'typed'), ('GM-T003', 3, 2, 'speak'),
                                        ('GM-T004', 3, 1, 'write'), ('GM-T005', 7, 2, 'typed')]:
        await db.execute("""INSERT INTO grammar_book_evidence(user_id,event_key,level,unit_id,stage,
                   exercise,answer_count,content_kind) VALUES($1,$2,'v62',$3,$4,$5,1,$6)""",
                   student['id'], f'grammar-book:v62:{unit}:{stage}:{exercise}',unit,stage,exercise,kind)
    query = '''SELECT event_key,created_at FROM grammar_book_evidence WHERE user_id=$1 ORDER BY event_key'''
    existing = await db.fetch(query, student['id'])
    assert len(existing) == 5
    assert (await request(cl, other, 'GET', URL+'?userId='+str(student['id'])))['blocks'] == {}
    assert (await request(cl, owner, 'GET', URL))['blocks'] == {}
    pairs = await asyncio.gather(*(request(cl, student, 'GET', URL) for _ in range(2)))
    assert pairs[0] == pairs[1] == {'userId':str(student['id']), 'blocks':{'GM-T001':1, 'GM-T002':128}}
    assert await db.fetch(query, student['id']) == existing
    assert await db.fetchval("SELECT count(*) FROM coin_ledger WHERE user_id=$1 AND module='grammar'",student['id']) <= 1
