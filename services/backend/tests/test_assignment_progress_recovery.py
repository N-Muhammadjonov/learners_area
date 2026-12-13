"""Legacy parents, authoritative targets and feedback on a disposable database."""
import asyncio

import pytest

from app import browser_activity, browser_dashboard_snapshot, browser_summary, browser_staff_academic
from app import step33_assignment as assignments
from test_academy_learning_journey import journey, create_actor, request


async def shared(con):
    owner = await create_actor(con, 'Publisher', 'owner')
    first = await create_actor(con, 'First', 'student')
    second = await create_actor(con, 'Second', 'student')
    peer = await create_actor(con, 'Other', 'student')
    aid = await con.fetchval("""INSERT INTO assignments(title,created_by_user_id,target_user_id)
        VALUES('Classwork',$1,$2) RETURNING id""", owner['id'], first['id'])
    for user in (first, second):
        await con.execute("""INSERT INTO assignment_targets(assignment_id,student_user_id,due_at)
            VALUES($1,$2,now()+interval '4 days')""", aid, user['id'])
    return owner, first, second, peer, aid


@pytest.mark.asyncio
async def test_open_tasks_follow_each_target_and_legacy_row_once(journey):
    con, client = journey
    owner, first, second, peer, aid = await shared(con)
    await assignments.completed(aid, first['id'])
    legacy = await con.fetchval("""INSERT INTO assignments(title,created_by_user_id,target_user_id)
        VALUES('Old task',$1,$2) RETURNING id""", owner['id'], first['id'])
    for user, pending, complete in [(second, aid, 0), (first, legacy, 1), (peer, None, 0)]:
        uid = user['id']
        expected = {'total': int(bool(pending))+complete, 'open': int(bool(pending)), 'completed': complete}
        listed = await request(client, user, 'GET', '/api/assignments')
        assert len(listed['assignments']) == expected['total']
        assert (await browser_summary.summary_snapshot(con, uid))['assignments'] == expected
        assert (await browser_activity.summary_sequential(con, uid))['assignments'] == expected
        for result in [await browser_dashboard_snapshot.dashboard_snapshot(con, uid),
                       await browser_activity.dashboard_sequential(None, con, uid)]:
            rows = result['openAssignments']
            assert [str(a['id']) for a in rows] == ([str(pending)] if pending else [])
            if pending == aid:
                assert rows[0]['dueAt']


@pytest.mark.asyncio
async def test_two_targets_completing_together_finish_the_parent(journey):
    con, _ = journey
    _, first, second, _, aid = await shared(con)
    # Hold each commit long enough that racing independent updates can overlap.
    await con.execute("""CREATE FUNCTION slow_commit() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN PERFORM pg_sleep(0.3); RETURN NEW; END; $$;
        CREATE CONSTRAINT TRIGGER overlap AFTER UPDATE ON assignment_targets
        DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION slow_commit()""")
    await asyncio.gather(*(assignments.completed(aid, u['id']) for u in [first, second]))
    assert await con.fetchval("SELECT count(*) FROM assignment_targets WHERE status='completed'") == 2
    assert await con.fetchval('SELECT status FROM assignments WHERE id=$1', aid) == 'completed'


@pytest.mark.asyncio
async def test_evaluation_failure_retry_and_both_feedback_readers(journey, monkeypatch):
    con, http = journey
    owner, first, second, peer, aid = await shared(con)
    url = f'/api/assignments/{aid}/evaluate'
    text = 'It is useful to practise reading in a quiet room.'
    state = {'offline': True}

    async def resolve(*args, **kwargs):
        if state['offline']:
            return None, 'evaluation_unavailable'
        return dict(overallEstimate=None, confidence=0.9, verdict='correct', criteria=[], strengths=[],
                    weaknesses=[], issues=[], nextActions=[], recommendedExercises=[]), dict(
            providerId='test', providerDisplayName='Test', providerType='external', providerVersion='1',
            model='synthetic', fallbackUsed=False, fallbackFrom=None)

    monkeypatch.setattr(assignments.coach, 'resolve', resolve)
    await request(http, peer, 'POST', url, 403, json={'response': text})
    await request(http, second, 'POST', url, 502, json={'response': text})
    rid = await con.fetchval("SELECT id FROM assignment_responses WHERE user_id=$1", second['id'])
    assert rid and await con.fetchval("SELECT count(*) FROM assignment_targets WHERE status='completed'") == 0
    state['offline'] = False
    async def retry():
        return await request(http, second, 'POST', url, json={'response': text})
    saved = await retry()
    completed = await con.fetchval('SELECT completed_at FROM assignment_targets WHERE student_user_id=$1', second['id'])
    assert completed
    assert (await retry())['evaluationId'] == saved['evaluationId']
    assert await con.fetchval("SELECT count(*) FROM assignment_responses") == 1
    assert await con.fetchval("SELECT count(*) FROM evaluations WHERE source_id=$1", rid) == 1
    assert await con.fetchval('SELECT completed_at FROM assignment_targets WHERE student_user_id=$1', second['id']) == completed
    async def detail(user):
        return (await browser_activity.read(None, user, '/app/assignments', {}, 'assignmentDetails'))['assignmentDetails']
    student = (await detail(second))[0]
    assert student['responseId'] == str(rid) and student['evaluation']['verdict'] == 'correct'
    assert not await detail(peer)
    assert (await detail(first))[0]['evaluation'] is None
    group = await browser_staff_academic._assignment_detail(con, owner, {'student':str(second['id']), 'id':str(aid)})
    assert group['assignment']['response']['content'] == text
    assert group['assignment']['evaluation']['verdict'] == 'correct'


@pytest.mark.asyncio
@pytest.mark.parametrize("failure", ["write", "receipt", "replaced", "retargeted", "newer_answer"])
async def test_pending_grade_must_commit_with_its_original_target(journey, monkeypatch, failure):
    con, http = journey
    _, first, second, peer, aid = await shared(con)
    url = f'/api/assignments/{aid}/evaluate'
    payload = {'response': 'I find practising every day helpful for developing fluency.'}
    if failure in ('write', 'receipt'):
        await con.execute("""CREATE FUNCTION refuse_completion() RETURNS trigger LANGUAGE plpgsql AS $$
            BEGIN RAISE EXCEPTION 'synthetic failed completion'; END; $$;
            CREATE TRIGGER fail_completion BEFORE UPDATE ON assignment_targets FOR EACH ROW
            EXECUTE FUNCTION refuse_completion()""")

    if failure == 'receipt':
        await con.execute("""DROP TRIGGER fail_completion ON assignment_targets;
            CREATE TRIGGER fail_receipt BEFORE INSERT ON evaluations FOR EACH ROW
            EXECUTE FUNCTION refuse_completion()""")

    async def resolve(*args, **kwargs):
        if failure == 'replaced':
            await con.execute("UPDATE assignments SET title='Changed work' WHERE id=$1", aid)
        elif failure == 'retargeted':
            await con.execute("UPDATE assignment_targets SET student_user_id=$1 WHERE assignment_id=$2 AND student_user_id=$3",
                              peer['id'], aid, second['id'])
        elif failure == 'newer_answer':
            await con.execute("INSERT INTO assignment_responses(assignment_id,user_id,content) VALUES($1,$2,$3)",
                              aid, second['id'], 'A second revision is ready for review.')
        return dict(overallEstimate=None, confidence=0.9, verdict='correct', criteria=[], strengths=[],
                    weaknesses=[], issues=[], nextActions=[], recommendedExercises=[]), dict(
            providerId='test', providerDisplayName='Test', providerType='external', providerVersion='1',
            model='synthetic', fallbackUsed=False, fallbackFrom=None)

    monkeypatch.setattr(assignments.coach, 'resolve', resolve)
    from app.security import issue_token
    result = await http.post(url, headers={'origin': 'https://journey.test',
        'cookie': 'la_session=' + issue_token(second)}, json=payload)
    grades = await con.fetchval("SELECT count(*) FROM evaluations WHERE user_id=$1", second['id'])
    done = await con.fetchval("SELECT count(*) FROM assignment_targets WHERE status='completed'")
    assert (result.status_code, grades, done) == (503 if failure in ('write', 'receipt') else 409, 0, 0)
    assert await con.fetchval("SELECT count(*) FROM activity_events WHERE type='COACH_EVALUATION_COMPLETED'") == 0
    if failure in ('write', 'receipt'):
        if failure == 'write':
            await con.execute("DROP TRIGGER fail_completion ON assignment_targets")
        else:
            await con.execute("DROP TRIGGER fail_receipt ON evaluations")
        await request(http, second, 'POST', url, json=payload)
        assert await con.fetchval("SELECT count(*) FROM assignment_responses") == 1
        assert await con.fetchval("SELECT count(*) FROM evaluations") == 1
        assert await con.fetchval("SELECT count(*) FROM assignment_targets WHERE status='completed'") == 1
