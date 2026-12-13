"""Exercise the real assessment, usage and ledger transaction without outbound traffic."""
import asyncio
import json
from uuid import uuid4

import pytest

from app import step23_writing_provider as provider
from test_academy_learning_journey import create_actor, journey, request


async def setup(journey, monkeypatch, mode):
    db, http = journey
    student = await create_actor(db, 'Learner', 'student')
    peer = await create_actor(db, 'Other learner', 'student')
    lexeme = await db.fetchval("""INSERT INTO lexemes(term,sense_key,definition_en)
        VALUES('orchard','isolated','Land planted with fruit trees') RETURNING id""")
    entry = await db.fetchval("""INSERT INTO user_vocabulary(user_id,lexeme_id,next_review_at)
        VALUES($1,$2,now()) RETURNING id""", student['id'], lexeme)
    body = dict(sessionId=str(uuid4()), entryId=str(entry), mode=mode,
                targetLevel='7.0', uzbekPrompt=False, answer='Our orchard produces pears every autumn.')
    path = '/api/writing/activation/check'
    state = {'verdict': 'correct', 'error': None, 'calls': 0}

    async def available():
        return {'id': 'test', 'model': 'local-only', 'headers': {'private': 'not-for-storage'}}

    async def evaluate(*args, **kwargs):
        state['calls'] += 1
        if state['error']:
            return None, state['error']
        assert kwargs['user_id'] == student['id']
        data = dict(verdict=state['verdict'], confidence=0.9, overallEstimate=None,
                    criteria=[dict(key=k, band=7) for k in provider.CHECK_KEYS['activation']],
                    issues=[], nextActions=[], strengths=[], weaknesses=[], recommendedExercises=[])
        return {'provider': await available(), 'data': data}, None

    monkeypatch.setattr(provider, 'provider_spec', available)
    monkeypatch.setattr(provider, 'evaluate', evaluate)

    async def send(actor=student, status=200, **changes):
        return await request(http, actor, 'POST', path, status, json={**body, **changes})

    return db, student, peer, send, state


@pytest.mark.asyncio
@pytest.mark.parametrize('mode', ['writing', 'speaking'])
async def test_accepted_usage_has_its_own_real_receipt(journey, monkeypatch, mode):
    db, student, peer, send, state = await setup(journey, monkeypatch, mode)
    await send(peer, 404)
    assert state['calls'] == 0
    if mode == 'speaking':
        state['verdict'] = 'mostly_correct'
    responses = await asyncio.gather(send(), send())
    ids = set()
    for result in responses:
        assert result['usageRecorded'] and result['result']['evaluationId']
        assert 'not-for-storage' not in json.dumps(result)
        ids.add(result['result']['evaluationId'])
    assert len(ids) == 2
    rows = await db.fetch("""SELECT u.id, u.evaluation_id, e.id AS receipt_id, e.user_id, e.source_id,
        e.verdict, e.assessment_contract_key, e.criteria, e.prompt_version, e.rubric_version, u.points_awarded
        FROM vocabulary_usages u JOIN evaluations e ON e.id=u.evaluation_id
        WHERE e.source_type='vocabulary_usage' AND u.user_id=$1""", student['id'])
    assert len(rows) == 2 and sum(r['points_awarded'] for r in rows) == 2
    for row in rows:
        assert str(row['receipt_id']) in ids and row['source_id'] == row['id']
        assert row['user_id'] == student['id'] and row['verdict'] == state['verdict']
        assert row['assessment_contract_key'] == 'writing.check.activation-' + mode
        assert row['prompt_version'] and row['rubric_version'] and len(row['criteria']) == 5
    events = await db.fetch("SELECT payload FROM activity_events WHERE type='WRITING_ACTIVATION_CHECK' AND user_id=$1", student['id'])
    assert {r['payload']['evaluationId'] for r in events} == ids
    assert await db.fetchval("SELECT active_use_count FROM user_vocabulary WHERE user_id=$1", student['id']) == 1


@pytest.mark.asyncio
async def test_no_receipt_for_missing_failed_or_rejected_activation(journey, monkeypatch):
    db, student, _, send, state = await setup(journey, monkeypatch, 'writing')
    assert not (await send(answer='We grow pears.'))['usageRecorded']
    assert state['calls'] == 0
    state['verdict'] = 'needs_correction'
    assert not (await send())['usageRecorded']
    state['error'] = 'failed'
    await send(status=503)
    for table in ['vocabulary_usages', 'vocab_point_events', 'evaluations']:
        assert await db.fetchval(f'SELECT count(*) FROM {table} WHERE user_id=$1', student['id']) == 0


@pytest.mark.asyncio
async def test_failed_receipt_rolls_back_both_usage_and_points_then_recovers(journey, monkeypatch):
    db, student, _, send, _ = await setup(journey, monkeypatch, 'writing')
    await db.execute("""CREATE FUNCTION reject_receipt() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'fixture: temporarily unavailable'; END; $$;
        CREATE TRIGGER deny_eval BEFORE INSERT ON evaluations FOR EACH ROW EXECUTE FUNCTION reject_receipt()""")
    result = await send(status=503)
    assert result['error']['code'] == 'save_failed' and result['error']['retryable']
    for table in ['vocabulary_usages', 'vocab_point_events', 'evaluations']:
        assert await db.fetchval(f'SELECT count(*) FROM {table} WHERE user_id=$1', student['id']) == 0
    assert await db.fetchval("SELECT active_use_count FROM user_vocabulary WHERE user_id=$1", student['id']) == 0
    await db.execute('DROP TRIGGER deny_eval ON evaluations')
    result = await send()
    assert result['usageRecorded'] and result['result']['evaluationId']
    assert await db.fetchval("SELECT sum(points) FROM vocab_point_events WHERE user_id=$1", student['id']) == 2
