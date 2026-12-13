"""Server-side daily practice uses the last card mark, without grading a self-review."""
import asyncio
from datetime import datetime,timedelta,timezone

import pytest

from app import study_plan_thirty_port as plan
from app.step21_vocab_batch import add_batch
from app.study_plan_thirty import make_thirty_day_schedule
from test_academy_learning_journey import create_actor,journey,request


@pytest.mark.asyncio
@pytest.mark.parametrize('role,mixed',[('student',False),('owner',True)])
async def test_learned_outside_plan_counts_once_without_awarding_mastery(journey,role,mixed,monkeypatch):
    con, client = journey
    user = await create_actor(con,'Card learner',role)
    peer = await create_actor(con,'Unrelated student','student')
    today = datetime.now(timezone.utc)
    monday = (today - timedelta(days=today.weekday()+7)).replace(hour=7,minute=0,second=0,microsecond=0)

    class Clock(datetime):
        @classmethod
        def now(cls,tz=None):
            return monday.astimezone(tz)
    monkeypatch.setattr(plan,'datetime',Clock)
    cycle = await con.fetchrow("""INSERT INTO study_plan_30_cycles
        (user_id,started_on,timezone,cefr_level,duration_days,opened_at,repair_revision)
        VALUES($1,$2,'Asia/Tashkent','B2',7,$3,$4) RETURNING *""", user['id'],
        monday.date(),monday-timedelta(minutes=3),plan._repair_revision(role=='owner'))
    schedule=make_thirty_day_schedule('B2',monday.date(),days=7,intensive=role=='owner')
    await con.executemany(plan.INSERT_TASK,plan._records(cycle['id'],schedule))
    async with con.transaction():
        result=await add_batch(con,user['id'],[dict(term=f'word {i}', definitionEn=f'Sense {i}')
                                                   for i in range(10)])
    ids=result['ids']
    endpoint='/api/study-plan/monthly/sequence'
    async def mark(index,known,actor=user,expected=200):
        response=await request(client,actor,'POST','/api/vocabulary/games',expected,json={
            'entryId':ids[index],'gameId':'cards','set':'all','submission':{'kind':'self','known':known}})
        if expected==200:
            assert not response['verified'] and response['srsUntouched'] and response['awarded']==0
    async def align_time():
        # Move only fixture events into this synthetic weekday. Preserve submission order.
        await con.execute("""WITH timed AS (
           SELECT id, row_number() OVER (ORDER BY created_at,id) AS n
           FROM activity_events WHERE user_id=$1 AND type IN ('VOCAB_GAME_PRACTICED','VOCAB_REVIEWED'))
           UPDATE activity_events e SET created_at=$2::timestamptz + n * interval '1 millisecond'
           FROM timed WHERE e.id=timed.id""",user['id'],monday-timedelta(minutes=1))
    await mark(0, True, peer, 404)
    for i in range(10):
        await mark(i, True)
    await mark(0,True)
    await mark(9,False)
    if mixed:
        await request(client,user,'POST',f'/api/vocabulary/{ids[0]}/review',json={'outcome':'correct'})
    await align_time()
    assert not (await request(client,user,'GET',endpoint)).get('needsSync')
    row="SELECT completed_at,proof FROM study_plan_30_tasks WHERE cycle_id=$1 AND day_number=1 AND kind='vocabulary'"
    assert not (await con.fetchrow(row,cycle['id']))['completed_at']
    if mixed:
        await request(client,user,'POST',f'/api/vocabulary/{ids[9]}/review',json={'outcome':'correct'})
    else:
        await mark(9,True)
    await align_time()
    assert (await request(client,user,'GET',endpoint))['needsSync']
    assert not (await con.fetchrow(row,cycle['id']))['completed_at']
    await asyncio.gather(*(request(client,user,'POST',endpoint+'/sync') for _ in range(2)))
    saved=await con.fetchrow(row,cycle['id'])
    assert saved['completed_at'] and saved['proof']=={'source':'vocab_flashcard_practice','verified':False}
    assert await con.fetchval("SELECT count(*) FROM vocab_point_events WHERE user_id=$1 AND kind='game_answer'",user['id'])==0
    assert await con.fetchval("SELECT sum(correct_count) FROM user_vocabulary WHERE user_id=$1",user['id'])==(2 if mixed else 0)
    assert not (await request(client,user,'GET',endpoint)).get('needsSync')
    await request(client,user,'POST',endpoint+'/sync')
    assert saved==await con.fetchrow(row,cycle['id'])


@pytest.mark.asyncio
async def test_seven_game_modes_preserve_due_state_on_miss_and_credit_once_on_retry(journey):
    con, client = journey
    user=await create_actor(con,'Practice learner','student')
    terms=['river','hill','tree','stone','cloud','rain','snow']
    items=[dict(term=term,definitionEn='Meaning of '+term,exampleSentence=f'I can see the {term}.',
                translationUz='Tarjima') for term in terms]
    async with con.transaction():
        ids=(await add_batch(con,user['id'],items))['ids']
    query="""SELECT srs_stage,correct_count,incorrect_count,next_review_at,mastery
             FROM user_vocabulary WHERE user_id=$1 AND id=$2"""
    for i,mode in enumerate(('cards','choice','match','gap','race','translation','builder')):
        async def answer(ok):
            if mode=='cards':
                sub=dict(kind='self',known=ok)
            elif mode=='match':
                sub=dict(kind='pair',pairEntryId=ids[i] if ok else ids[0])
            elif mode=='builder':
                sub=dict(kind='sentence',text=items[i]['exampleSentence'] if ok else 'An unrelated sentence')
            else:
                sub=dict(kind='spelling',text=terms[i] if ok else 'unrelated')
            return await request(client,user,'POST','/api/vocabulary/games',
                json=dict(entryId=ids[i],gameId=mode,set='all',submission=sub))
        before=await con.fetchrow(query,user['id'],ids[i])
        wrong=await answer(False)
        assert not wrong['correct'] and wrong['srsUntouched'] and not wrong['awarded']
        assert before==await con.fetchrow(query,user['id'],ids[i])
        responses=await asyncio.gather(answer(True),answer(True))
        assert all(r['correct'] and r['verified']==(mode!='cards') for r in responses)
        assert sum(r['revisionPoints'] for r in responses)==int(mode!='cards')
        assert sum(r['awarded'] for r in responses)==int(mode!='cards')
        after=await con.fetchrow(query,user['id'],ids[i])
        assert after['correct_count']==int(mode!='cards')
        assert (after==before)==(mode=='cards')
        assert (await answer(False))['srsUntouched']
        assert after==await con.fetchrow(query,user['id'],ids[i])
