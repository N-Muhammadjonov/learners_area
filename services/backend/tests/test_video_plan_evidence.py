"""Standalone playback, assigned questions and scoped, server-clock plan evidence."""
from datetime import timedelta
from uuid import UUID
import pytest
from app.coin_rewards import media_heartbeat
from app.video_evidence import VIDEO_COMPLETION
from test_academy_learning_journey import create_actor, journey, request


@pytest.mark.asyncio
@pytest.mark.parametrize('authored', [None, 30])
async def test_resume_seek_and_ended_are_not_verified_plan_or_coin_evidence(journey, authored):
    con, client = journey
    user = await create_actor(con, 'Viewer', 'owner')
    peer = await create_actor(con, 'Other viewer', 'student')
    video = await con.fetchval("""INSERT INTO video_lessons(video_id,title,duration_seconds,
        publication_state,media_kind) VALUES('abcdefghijk','Test',$1,'published','video') RETURNING id""", authored)
    start = await con.fetchval('SELECT clock_timestamp()')
    path = f'/api/video-lessons/{video}/progress'

    async def eligible(actor=user, since=start):
        now = await con.fetchval('SELECT clock_timestamp()')
        return await con.fetchval(VIDEO_COMPLETION, actor['id'], video, since, now)

    for actor in (user,peer):
        await request(client, actor, 'POST', path, json={'watchedSeconds':30,'durationSeconds':30,'ended':True})
        assert await eligible(actor) is None
    assert not await con.fetchval('SELECT count(*) FROM coin_ledger')

    async def report(session, seconds):
        return await media_heartbeat(con, user['id'], session_id=session, media_id=str(video),
            module='ted', position_ms=seconds*1000, playing=True, playback_rate=2, duration_ms=30000)
    session = UUID((await report(None,0))['sessionId'])
    assert (await report(session,30))['awarded']==0
    assert await eligible() is None
    await report(session,0)
    for seconds in (12,24):
        await con.execute("UPDATE coin_media_sessions SET last_at=clock_timestamp()-interval '6 seconds' WHERE id=$1",session)
        assert (await report(session,seconds))['awarded']==0
        assert bool(await eligible()) == (seconds==24)
    assert not await eligible(peer)
    assert not await eligible(since=start+timedelta(days=1))
    assert not await con.fetchval('SELECT count(*) FROM coin_ledger')
    question = await con.fetchval("""INSERT INTO video_lesson_questions
        (video_lesson_id,stage,position,prompt,accepted_answers)
        VALUES($1,'comprehension',1,'What is the topic?','["design"]') RETURNING id""",video)
    assert not await eligible()
    for answer, expected in [('sport', False), ('design', True)]:
        await request(client,user,'POST',f'/api/video-lessons/{video}/answers',
                      json={'answers':{str(question):answer}})
        assert bool(await eligible()) is expected
    await con.execute("UPDATE video_lessons SET is_active=false WHERE id=$1",video)
    assert not await eligible()
