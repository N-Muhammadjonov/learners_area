"""Activity summaries use only the signed-in account, never terms or answers."""
import pytest

from test_academy_learning_journey import create_actor, journey, request


@pytest.mark.asyncio
async def test_pack_summary_scope_and_timer(journey):
    db, client = journey
    learner = await create_actor(db, 'History', 'student')
    other = await create_actor(db, 'Second', 'student')
    for actor, correct in ((learner, True), (learner, False), (other, True)):
        await db.execute("""
            INSERT INTO activity_events(user_id,type,payload)
            VALUES ($1, 'VOCAB_GAME_PRACTICED',jsonb_build_object('kind','pair',
              'pack','travel','verified',true,'correct',$2::boolean,'term','never expose this'))
            """, actor['id'], correct)
    await db.execute("""
        INSERT INTO activity_events(user_id,type,payload)
        VALUES ($1,'VOCAB_GAME_PRACTICED','{"pack":"travel","verified":false,"correct":true}'),
               ($1,'GRAMMAR_PRACTICE_SUBMITTED','{"activity":"edit","verdict":"correct"}')
        """, learner['id'])
    rows = await request(client, learner, 'GET', '/api/learning/history/vocabulary')
    assert len(rows['rows']) == 1
    group = rows['rows'][0]
    assert group['kind'] == 'pack' and group['count'] == 3 and group['graded'] == 2
    assert group['correct'] == 1 and 'never expose' not in str(rows)
    path = '/api/learning/history-summary'
    stats = (await request(client, learner, 'GET', path+'?period=week'))['skills']
    assert set(stats) == {'reading','listening','speaking','writing','vocabulary','grammar'}
    assert stats['vocabulary'] == {'earned':1,'possible':2,'samples':2}
    assert stats['grammar']['earned'] == 1
    assert stats['writing']['samples'] == 0
    await request(client, learner, 'GET', path+'?period=invalid', 400)
    timer = await request(client, learner, 'GET', '/api/study-time/today')
    assert timer == {'studentId':str(learner['id']), 'seconds':0}
