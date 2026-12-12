"""Two clients sharing one Listening attempt must see the same graded retry set."""
import asyncio
import json
from uuid import uuid4

import pytest

from app import listening_runtime
from app.step17_listening_course_port import state_key
from test_academy_learning_journey import journey, create_actor, request

SOURCE = 'listening-test-2'
KEY = state_key(SOURCE)


async def fixture(journey, monkeypatch):
    db, client = journey
    author = await create_actor(db, 'Course author', 'owner')
    learner = await create_actor(db, 'Student', 'student')
    test = uuid4()
    await db.execute("""INSERT INTO listening_tests(id,title,audio_type,audio_url,created_by_user_id,publication_state)
        VALUES($1,'Test','audio','/api/resources/listening/demo.mp3',$2,'published')""", test, author['id'])
    questions = [{'number': i, 'key': f'unit {i}'} for i in range(1, 41)]
    await db.execute("""INSERT INTO listening_packages(test_id,source_id,payload,audio_object_key,source_hash)
        VALUES($1,$2,$3::jsonb,'listening/demo.mp3',repeat('d',64))""", test, SOURCE, json.dumps({'questions': questions}))
    ids = []
    for q in questions:
        uid = await db.fetchval('''INSERT INTO listening_questions(test_id,"order",type,type_code,
            question_text,options,correct_answer,explanation)
            VALUES($1,$2,'multiple_choice','mcq_single','Demo','[]',$3,'Sample') RETURNING id''',
            test, q['number'], q['key'])
        ids.append(str(uid))
    data = {'answers': {str(q['number']): q['key'] for q in questions}, 'alternatives': {},
            'questions': {str(i): {'q': i, 'evidence': 'Example'} for i in range(1, 41)}}
    monkeypatch.setattr(listening_runtime, 'practice_data', lambda _: data)
    return db, client, learner, test, ids


def selection(*missed):
    return {str(i): ('incorrect' if i in missed else f'unit {i}') for i in range(1, 41)}


def payload(revision, status, answers):
    state = {'attemptKey': str(uuid4()), 'attemptStatus': status, 'answers': answers}
    return {'values': {KEY: json.dumps(state)}, 'expectedRevision': revision}


def native(ids, *missed):
    answers = selection(*missed)
    return {'answers': [{'questionId': uid, 'answer': answers[str(i)]}
                        for i, uid in enumerate(ids, start=1)]}


@pytest.mark.asyncio
async def test_official_retake_replaces_only_the_prior_retry_set(journey, monkeypatch):
    db, cl, user, test, ids = await fixture(journey, monkeypatch)
    path = f'/api/listening/full/{test}'
    url = path + '/authored-state'
    before = await request(cl, user, 'GET', url)
    first = await request(cl, user, 'PUT', url, json=payload(before['revision'], 'submitted', selection(1)))
    progress = await request(cl, user, 'POST', path+'/progress', json={'activity': 'retry', 'answers': {'1':'unit 1'}})
    assert progress['activities']['retry']['correct'] == 1
    active = await request(cl, user, 'PUT', url, json=payload(first['revision'], 'in_progress', selection(2, 3)))
    submit = '/api/listening/attempts/' + active['attemptId'] + '/submit'
    results = await asyncio.gather(*(request(cl, user, 'POST', submit, json=native(ids, 2, 3)) for _ in range(2)))
    assert sorted(bool(v.get('idempotent')) for v in results) == [False, True]
    assert all(r['score'] == 38 for r in results)
    check = await request(cl, user, 'GET', url)
    reviewed = json.loads(check['values'][KEY])
    assert [r['q'] for r in reviewed['lastResults'] if not r['ok']] == [2, 3]
    retry = check['course']['activities']['retry']
    assert (retry['total'], retry['done'], retry['correct']) == (2, 0, 0)
    await request(cl, user, 'POST', path+'/progress', 400, json={'activity':'retry', 'answers':{'1':'unit 1'}})
    new = await request(cl, user, 'POST', path+'/progress', json={'activity':'retry', 'answers':{'2':'unit 2', '3':'unit 3'}})
    assert new['activities']['retry']['mastered']
    replay = await request(cl, user, 'GET', url)
    assert replay['course']['activities']['retry'] == new['activities']['retry']
    assert await db.fetchval('SELECT count(*) FROM listening_answers WHERE attempt_id=$1', active['attemptId']) == 40


@pytest.mark.asyncio
async def test_native_checkpoint_read_is_side_effect_free_and_put_adopts_same_attempt(journey, monkeypatch):
    db, cl, user, test, ids = await fixture(journey, monkeypatch)
    url = f'/api/listening/full/{test}/authored-state'
    started = await request(cl, user, 'POST', '/api/listening/attempts', json={'testId':str(test)})
    submit = '/api/listening/attempts/' + started['id'] + '/submit'
    await request(cl, user, 'POST', submit, json=native(ids, 4))
    count = 'SELECT count(*) FROM listening_authored_checkpoints WHERE user_id=$1 AND test_id=$2'
    initial = await db.fetchval(count, user['id'], test)
    first, second = await asyncio.gather(*(request(cl, user, 'GET', url) for _ in range(2)))
    assert first == second and first['course']['activities']['retry']['total'] == 1
    assert await db.fetchval(count, user['id'], test) == initial
    saved = await request(cl, user, 'PUT', url, json={'values':first['values'], 'expectedRevision':first['revision']})
    assert saved['attemptId'] == started['id']
    assert await db.fetchval('SELECT count(*) FROM listening_attempts WHERE test_id=$1', test) == 1


@pytest.mark.asyncio
async def test_second_native_completion_updates_persisted_course_without_touching_first_exam(journey, monkeypatch):
    db, cl, user, test, ids = await fixture(journey, monkeypatch)
    path = f'/api/listening/full/{test}'
    async def submit(*missed):
        started = await request(cl, user, 'POST', '/api/listening/attempts', json={'testId':str(test)})
        await request(cl, user, 'POST', '/api/listening/attempts/'+started['id']+'/submit', json=native(ids, *missed))
        return started['id']
    first = await submit(6)
    await request(cl, user, 'POST', path+'/progress', json={'activity':'retry', 'answers':{'6':'unit 6'}})
    second = await submit(7, 8, 9)
    assert second != first
    latest = await request(cl, user, 'GET', path+'/authored-state')
    state = json.loads(latest['values'][KEY])
    assert state['attemptKey'] == second
    assert [row['q'] for row in state['lastResults'] if not row['ok']] == [7, 8, 9]
    assert latest['course']['activities']['retry']['total'] == 3
    assert latest['course']['activities']['retry']['correct'] == 0
    assert await db.fetchval('SELECT score FROM listening_attempts WHERE id=$1', first) == 39
    assert await db.fetchval('SELECT score FROM listening_attempts WHERE id=$1', second) == 37


@pytest.mark.asyncio
async def test_concurrent_tab_save_submit_and_retry_have_one_terminal_state(journey, monkeypatch):
    db, cl, user, test, ids = await fixture(journey, monkeypatch)
    path = f'/api/listening/full/{test}'
    url = path + '/authored-state'
    for missed in (10, 11, 12, 13):
        before = await request(cl, user, 'GET', url)
        body = payload(before['revision'], 'in_progress', selection(missed))
        active = await request(cl, user, 'PUT', url, json=body)
        aid = active['attemptId']
        submitted = json.loads(active['values'][KEY])
        submitted.update(attemptStatus='submitted', submitted=True)
        form = {'values':{KEY:json.dumps(submitted)}, 'expectedRevision':active['revision']}
        await request(cl, user, 'POST', path+'/progress', 409,
                      json={'activity':'retry','answers':{str(missed):f'unit {missed}'}})
        from app.security import issue_token
        from test_academy_learning_journey import SESSION_COOKIE
        headers = {'origin':'https://journey.test','cookie':SESSION_COOKIE+'='+issue_token(user)}
        calls = [cl.put(url, headers=headers, json=form),
                 cl.post('/api/listening/attempts/'+aid+'/submit', headers=headers, json=native(ids, missed)),
                 cl.post(path+'/progress', headers=headers,
                         json={'activity':'retry','answers':{str(missed):f'unit {missed}'}})]
        written, grade, retry = await asyncio.wait_for(asyncio.gather(*calls), timeout=8)
        assert written.status_code in (200, 409) and grade.status_code == 200
        if written.status_code == 409:
            assert written.json()['error'] == 'stale_checkpoint'
        assert grade.json()['score'] == 39 and retry.status_code in (200, 409)
        if retry.status_code == 409:
            assert retry.json()['error'] == 'exam_required'
        state = await request(cl, user, 'GET', url)
        official = json.loads(state['values'][KEY])
        assert official['attemptStatus'] == 'submitted'
        assert [r['q'] for r in official['lastResults'] if not r['ok']] == [missed]
        stats = state['course']['activities']['retry']
        assert stats['total'] == 1 and stats['correct'] == int(retry.status_code == 200)
        assert await db.fetchval('SELECT count(*) FROM listening_answers WHERE attempt_id=$1', aid) == 40
        assert await db.fetchval("""SELECT count(*) FROM activity_events WHERE type='LISTENING_ATTEMPT_COMPLETED'
                                    AND payload->>'attemptId'=$1""", aid) == 1


@pytest.mark.asyncio
async def test_prior_checkpoint_cannot_approve_retry_during_a_new_native_exam(journey, monkeypatch):
    db, cl, user, test, ids = await fixture(journey, monkeypatch)
    path = f'/api/listening/full/{test}'
    before = await request(cl, user, 'GET', path+'/authored-state')
    await request(cl, user, 'PUT', path+'/authored-state',
                  json=payload(before['revision'], 'submitted', selection(5)))
    await request(cl, user, 'POST', '/api/listening/attempts', json={'testId':str(test)})
    await request(cl, user, 'POST', path+'/progress', 409, json={'activity':'retry','answers':{'5':'unit 5'}})
    saved = await request(cl, user, 'GET', path+'/progress')
    assert saved['activities']['retry']['correct'] == 0


@pytest.mark.asyncio
async def test_checkpoint_write_error_rolls_back_grade_and_retry_then_recovers(journey, monkeypatch):
    db, cl, user, test, ids = await fixture(journey, monkeypatch)
    path = f'/api/listening/full/{test}/authored-state'
    before = await request(cl, user, 'GET', path)
    active = await request(cl, user, 'PUT', path, json=payload(before['revision'], 'in_progress', selection(4)))
    aid = active['attemptId']
    submit = '/api/listening/attempts/' + aid + '/submit'
    from app import step22_listening_submit as api
    from fastapi import HTTPException
    original = api.sync_checkpoint
    async def fail_after_write(*args):
        await original(*args)
        raise HTTPException(503, 'synthetic checkpoint error')
    with monkeypatch.context() as scoped:
        scoped.setattr(api, 'sync_checkpoint', fail_after_write)
        await request(cl, user, 'POST', submit, 503, json=native(ids, 4))
    assert await db.fetchval('SELECT count(*) FROM listening_answers WHERE attempt_id=$1', aid) == 0
    assert await db.fetchval('SELECT status FROM listening_attempts WHERE id=$1', aid) == 'in_progress'
    restored = await request(cl, user, 'GET', path)
    assert restored['revision'] == active['revision']
    result = await request(cl, user, 'POST', submit, json=native(ids, 4))
    assert result['score'] == 39
    assert await db.fetchval('SELECT count(*) FROM listening_answers WHERE attempt_id=$1', aid) == 40
