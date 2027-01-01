"""Student 30-day sequences require one verified recall; seven-day plans stay short."""
import asyncio
from datetime import datetime, timedelta, timezone

import pytest

from app import study_plan_thirty_port as plan
from app.study_plan_thirty import LEVELS, make_thirty_day_schedule
from test_academy_learning_journey import create_actor, journey, request

ROUTE = '/api/study-plan/monthly/sequence'


@pytest.mark.parametrize('level', LEVELS)
def test_student_addition_preserves_daily_load_and_six_other_activities(level):
    before = make_thirty_day_schedule(level, datetime.now(timezone.utc).date())
    after = plan.student_retention_days(before, level)
    assert len(after) == 30
    for a,b in zip(before,after):
        old,new=a['tasks'],b['tasks']
        assert len(old)==6 and len(new)==7
        assert [(t.slot,t.kind,t.source_key) for t in new[:6]] == [(t.slot,t.kind,t.source_key) for t in old]
        assert sum(t.minutes for t in new)==120 and min(t.minutes for t in new)>=5
        assert new[6].kind=='retention' and new[6].minutes==10
        target='B1' if level in ('A0','A1','A2') else level
        assert new[6].href=='/app/reading/retention?level='+target
        assert new[6].source_key=='retention:'+target
    assert plan.student_retention_days(after, level)==after


@pytest.mark.asyncio
async def test_saved_sequence_upgrades_once_and_only_own_recall_unlocks_it(journey):
    db,client=journey
    student=await create_actor(db,'Plan learner','student')
    peer=await create_actor(db,'Peer','student')
    admin=await create_actor(db,'Plan administrator','admin')
    now=datetime.now(timezone.utc)
    start=(now-timedelta(days=3)).date()
    cycle=await db.fetchrow("""INSERT INTO study_plan_30_cycles
      (user_id,started_on,timezone,cefr_level,duration_days,opened_at,current_day,repair_revision)
      VALUES($1,$2,'Asia/Tashkent','C2',30,$3,2,'sequence-20261212-student') RETURNING *""",
      student['id'],start,now-timedelta(hours=1))
    cid=cycle['id']
    await db.executemany(plan.INSERT_TASK,plan._records(cid,make_thirty_day_schedule('C2',start)))
    await db.execute("""UPDATE study_plan_30_tasks SET completed_at=$2,proof='{"fixture":true}'
      WHERE cycle_id=$1 AND (day_number=1 OR (day_number=2 AND slot=0))""",cid,now-timedelta(days=2))
    history="""SELECT * FROM study_plan_30_tasks WHERE cycle_id=$1 AND completed_at IS NOT NULL ORDER BY day_number,slot"""
    old=await db.fetch(history,cid)
    count='SELECT count(*) FROM study_plan_30_tasks WHERE cycle_id=$1'
    pending=await request(client,student,'GET',ROUTE)
    assert pending.get('needsSync') and await db.fetchval(count,cid)==180
    async def sync():
        return await request(client,student,'POST',ROUTE+'/sync')
    first,again=await asyncio.gather(sync(),sync())
    assert first==again
    assert await db.fetchval(count,cid)==209 and await db.fetch(history,cid)==old
    assert len(first['days'][0]['tasks'])==6 and first['days'][0]['status']=='completed'
    assert all(len(d['tasks'])==7 and d['minutes']==120 for d in first['days'][1:])
    assert first['days'][1]['tasks'][-1]['href']=='/app/reading/retention?level=C2'
    assert first['days'][2]['tasks'][-1]['href'] is None
    await db.execute("""UPDATE study_plan_30_tasks SET completed_at=$2
      WHERE cycle_id=$1 AND day_number=2 AND kind<>'retention' AND completed_at IS NULL""",cid,now)
    assert (await sync())['days'][1]['status']=='active'
    staff=await request(client,admin,'GET',ROUTE+'/staff')
    summary=next(x for x in staff['students'] if x['studentId']==str(student['id']))
    assert (summary['currentTotal'],summary['totalTasks'],summary['currentCompleted'])==(7,209,6)
    await request(client,peer,'GET',ROUTE+'/staff',403)
    answer='The students planted five young trees in the school garden.'
    for level in ('C2','B1'):
        text=await db.fetchval("""INSERT INTO retention_texts(level,internal_label,sequence)
            VALUES($1,$2,1) RETURNING id""",level,level+'-099')
        rubric={'schemaVersion':1,'maxScore':100,'claims':[{
            'id':'fact','label':answer,'points':100,'scope':'sentence',
            'groups':[{'id':'plant','kind':'concept','points':100,'anyOf':['planted five young trees']}],
            'acceptedPhrases':[answer],'rejectPhrases':[]}]}
        vid=await db.fetchval("""INSERT INTO retention_text_versions
           (retention_text_id,version_number,body_text,word_count,scoring_structure)
           VALUES($1,1,$2,10,$3) RETURNING id""",text,answer,rubric)
        await db.execute('UPDATE retention_texts SET current_version_id=$2 WHERE id=$1',text,vid)
    async def submit(who,level,body):
        started=await request(client,who,'POST','/api/retention/attempts',json={'level':level})
        base='/api/retention/attempts/'+started['attemptId']
        await request(client,who,'POST',base+'/finish-reading')
        return await request(client,who,'POST',base+'/submit',json={'recallText':body})
    for user,level,reply in [(peer,'C2',answer),(student,'B1',answer),(student,'C2','This response has no relevant facts whatsoever.')]:
        await submit(user,level,reply)
        assert (await sync())['days'][1]['tasks'][6]['status']=='ready'
    assert (await submit(student,'C2',answer))['score']==100
    assert (await request(client,student,'GET',ROUTE))['needsSync']
    assert (await request(client,admin,'GET',ROUTE+'/staff/'+str(student['id'])))['plan']['days'][1]['tasks'][6]['status']=='ready'
    done=await sync()
    assert done['days'][1]['status']=='completed'
    assert done['days'][2]['status']=='locked'
    assert (await sync())==done
    assert await db.fetchval(count,cid)==209


@pytest.mark.asyncio
async def test_student_start_and_regenerate_use_actual_assignment_pipeline(journey):
    db,client=journey
    student=await create_actor(db,'New student','student')
    author=await create_actor(db,'Content teacher','teacher')
    await db.execute("INSERT INTO onboarding_profiles(user_id,current_level) VALUES($1,'A1')",student['id'])
    listening=await db.fetchval("""INSERT INTO listening_tests
      (created_by_user_id,title,audio_type,audio_url,publication_state)
      VALUES($1,'Academic listening test','audio','/api/resources/listening/plan.mp3','published')
      RETURNING id""",author['id'])
    await db.execute("""INSERT INTO listening_packages(test_id,source_id,payload,source_hash,audio_object_key)
      VALUES($1,'plan:1',$2,repeat('a',64),'listening/plan.mp3')""",listening,
      {'collection':'academic','sections':[],'questions':[],'audio':{'durationSec':120}})
    async def start():
        return await request(client,student,'POST',ROUTE+'/start',201,json={'days':30})
    first=await start()
    assert first['currentDay']==1 and first['totalDays']==30
    assert all(len(d['tasks'])==7 and d['minutes']==120 for d in first['days'])
    assert first['level']=='B1'
    assert first['days'][0]['tasks'][6]['href']=='/app/reading/retention?level=B1'
    assert all(t['kind'] not in ('article','video') for d in first['days'] for t in d['tasks'])
    again=await request(client,student,'POST',ROUTE+'/regenerate',json={'days':30,'confirmed':True})
    assert again['level']=='B1'
    assert first['days'][0]==again['days'][0]
    assert sum(t['kind']=='retention' for d in again['days'] for t in d['tasks'])==30
    assert await db.fetchval("""SELECT count(*) FROM study_plan_30_tasks t JOIN study_plan_30_cycles c ON c.id=t.cycle_id
        WHERE c.user_id=$1""",student['id'])==210


@pytest.mark.asyncio
async def test_upgrade_leaves_finished_days_and_small_remaining_estimates_intact(journey):
    db,client=journey
    student=await create_actor(db,'In-progress learner','student')
    now=datetime.now(timezone.utc)
    cycle=await db.fetchrow("""INSERT INTO study_plan_30_cycles
        (user_id,started_on,timezone,cefr_level,duration_days,opened_at,current_day)
        VALUES($1,$2,'Asia/Tashkent','A2',30,$3,1) RETURNING *""",student['id'],now.date(),now)
    cid=cycle['id']
    await db.executemany(plan.INSERT_TASK,plan._records(cid,make_thirty_day_schedule('A2',now.date())))
    await db.execute("""UPDATE study_plan_30_tasks SET completed_at=$2, proof='{"done":true}'
        WHERE cycle_id=$1 AND day_number=1 AND kind<>'vocabulary'""",cid,now)
    query="SELECT * FROM study_plan_30_tasks WHERE cycle_id=$1 AND day_number=1 AND slot<6 ORDER BY slot"
    original=await db.fetch(query,cid)
    result=await request(client,student,'POST',ROUTE+'/sync')
    assert result['level']=='B1'
    assert result['days'][0]['minutes']==130
    assert result['days'][0]['tasks'][6]['status']=='ready'
    assert result['days'][1]['minutes']==120
    assert await db.fetch(query,cid)==original


@pytest.mark.asyncio
async def test_recalibration_waits_for_missing_materials_and_retries_on_sync(journey):
    db, client = journey
    student = await create_actor(db, 'Returning learner', 'student')
    teacher = await create_actor(db, 'Audio teacher', 'teacher')
    now = datetime.now(timezone.utc)
    start = (now - timedelta(days=4)).date()
    cid = await db.fetchval("""INSERT INTO study_plan_30_cycles
        (user_id,started_on,timezone,cefr_level,duration_days,opened_at,current_day,repair_revision)
        VALUES($1,$2,'Asia/Tashkent','B1',30,$3,3,$4) RETURNING id""",
        student['id'], start, now - timedelta(days=2), plan._repair_revision(False))
    days = plan.student_retention_days(make_thirty_day_schedule('B1', start), 'B1')
    await db.executemany(plan.INSERT_TASK, plan._records(cid, days))
    await db.execute("""UPDATE study_plan_30_tasks SET completed_at=$2, proof='{"done":true}'
        WHERE cycle_id=$1 AND day_number<=3""", cid, now - timedelta(days=1))
    history = """SELECT day_number,slot,source_key,completed_at,proof FROM study_plan_30_tasks
        WHERE cycle_id=$1 AND day_number<=3 ORDER BY day_number,slot"""
    original = await db.fetch(history, cid)
    opened = await request(client, student, 'POST', ROUTE+'/sync')
    assert opened['currentDay'] == 4 and len(opened['days'][29]['tasks']) == 7
    assert (await request(client, student, 'GET', ROUTE))['needsSync']
    await db.execute("INSERT INTO onboarding_profiles(user_id,current_level) VALUES($1,'B2')", student['id'])
    waiting = await request(client, student, 'POST', ROUTE+'/sync')
    assert waiting['currentDay'] == 4 and (await request(client, student, 'GET', ROUTE))['needsSync']
    test = await db.fetchval("""INSERT INTO listening_tests
        (created_by_user_id,title,audio_type,audio_url,publication_state)
        VALUES($1,'Listening test','audio','/api/resources/listening/plan.mp3','published')
        RETURNING id""", teacher['id'])
    await db.execute("""INSERT INTO listening_packages(test_id,source_id,payload,source_hash,audio_object_key)
        VALUES($1,'plan:1',$2,repeat('a',64),'listening/plan.mp3')""", test,
        {'collection':'academic','sections':[],'questions':[],'audio':{'durationSec':120}})
    result = await request(client, student, 'POST', ROUTE+'/sync')
    # A late profile edit is not a passed placement check.
    assert result['level'] == 'B1' and result['currentDay'] == 4
    current = result['days'][3]['tasks']
    # The missing Listening link is repaired in place. Other active work stays put.
    assert current[2]['href'] == f'/app/listening/tests/{test}/1'
    assert [t for t in current if t['kind'] != 'listening'] == [
        t for t in waiting['days'][3]['tasks'] if t['kind'] != 'listening']
    assert result['days'][4]['tasks'][0]['title'] == opened['days'][4]['tasks'][0]['title']
    assert result['days'][4]['tasks'][2]['title'].startswith('Listening')
    assert await db.fetch(history, cid) == original
    assert not (await request(client, student, 'GET', ROUTE)).get('needsSync')
