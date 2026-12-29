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
    focused=await request(client, learner, 'GET', path+'?period=week&skill=vocabulary')
    assert focused['skill']=='vocabulary' and focused['unit']=='day'
    assert focused['summary']==stats['vocabulary']
    assert set(focused)=={'skill','summary','series','unit'}
    assert focused['series'][0]['earned']==1 and focused['series'][0]['possible']==2
    assert 'travel' not in str(focused) and 'never expose' not in str(focused)
    other_focus=await request(client, other, 'GET', path+'?period=week&skill=vocabulary')
    assert other_focus['summary']=={'earned':1,'possible':1,'samples':1}
    assert other_focus['series'][0]['possible']==1
    empty=await request(client, learner, 'GET', path+'?skill=writing')
    assert empty['summary']=={'earned':0,'possible':0,'samples':0} and empty['series']==[]
    await request(client, learner, 'GET', path+'?skill=invalid', 400)
    await request(client, learner, 'GET', path+'?period=invalid', 400)
    timer = await request(client, learner, 'GET', '/api/study-time/today')
    assert timer == {'studentId':str(learner['id']), 'seconds':0}


@pytest.mark.asyncio
async def test_six_history_metrics_and_periods(journey):
    db, client = journey
    me = await create_actor(db, 'HistoryMetrics', 'student')
    uid = me['id']
    passage = await db.fetchval("INSERT INTO reading_passages(title,body_text,publication_state) VALUES('fixture','text','published') returning id")
    await db.execute("""INSERT INTO reading_attempts(user_id,passage_id,status,score,total_questions,submitted_at) values
        ($1,$2,'completed',7,10,now()), ($1,$2,'completed',2,5,now()-interval '55 days')""", uid, passage)
    audio = await db.fetchval("INSERT INTO listening_tests(created_by_user_id,title,audio_type,audio_url) VALUES($1,'fixture','audio','/fixture') returning id",uid)
    await db.execute("""INSERT INTO listening_attempts(user_id,test_id,status,score,total_questions,submitted_at)
        VALUES ($1,$2,'completed',25,40,now()), ($1,$2,'in_progress',null,null,null)""",uid, audio)
    prompt = await db.fetchval("INSERT INTO writing_prompts(task_type,category,prompt,target_word_count) VALUES('task2','test','prompt',250) returning id")
    writing = await db.fetchval("""INSERT INTO writing_submissions(user_id,prompt_id,status,submitted_at)
        VALUES ($1,$2,'evaluated',now()) returning id""",uid, prompt)
    speaking = await db.fetchval("""INSERT INTO speaking_attempts(user_id,part,status,submitted_at)
        VALUES ($1,'part1','submitted',now()) returning id""",uid)
    for kind, src, key, grade in [('writing','writing_submission',writing,6.5),('speaking','speaking_attempt',speaking,8)]:
        await db.execute("""INSERT INTO evaluations(user_id,evaluation_type,source_type,source_id,provider_id,
            provider_display_name,provider_type,provider_version,prompt_version,rubric_version,checked_by_name,overall_estimate)
            VALUES($1,$2,$3,$4,'test','test','internal','1','1','1','test',$5)""",uid,kind,src,key,grade)
    folder = await db.fetchval("INSERT INTO vocab_folders(user_id,name) VALUES($1,'class-list.xlsx') returning id",uid)
    await db.execute("""INSERT INTO activity_events(user_id,type,payload)
        VALUES($1,'VOCAB_GAME_PRACTICED',jsonb_build_object('folder',$2::text,'verified',true,'correct',true)),
              ($1,'VOCAB_GAME_PRACTICED',jsonb_build_object('folder',$2::text,'verified',true,'correct',false)),
              ($1,'VOCAB_GAME_PRACTICED','{"pack":"travel","verified":true,"correct":true,"term":"not a history row"}'),
              ($1,'GRAMMAR_PRACTICE_SUBMITTED','{"activity":"edit","verdict":"needs_correction"}')""",uid,str(folder))
    path='/api/learning/history-summary'
    report=(await request(client,me,'GET',path+'?period=month'))['skills']
    for skill, earned, possible in [('reading',7,10),('listening',25,40),('writing',6.5,9),('speaking',8,9),('vocabulary',2,3),('grammar',0,1)]:
        assert (report[skill]['earned'],report[skill]['possible']) == (earned,possible)
        focused=await request(client,me,'GET',path+f'?period=month&skill={skill}')
        assert focused['skill']==skill and focused['unit']=='day'
        assert focused['summary']==report[skill]
        assert set(focused)=={'skill','summary','series','unit'}
        assert len(focused['series'])==1
        assert {key:focused['series'][0][key] for key in ('earned','possible','samples')}==report[skill]
    assert (await request(client,me,'GET',path))['skills']['reading']==dict(earned=9,possible=15,samples=2)
    full=await request(client,me,'GET',path+'?skill=reading')
    assert full['unit']=='month' and full['summary']==dict(earned=9,possible=15,samples=2)
    assert [(x['earned'],x['possible'],x['samples']) for x in full['series']]==[(2,5,1),(7,10,1)]
    assert full['series'][0]['date']<full['series'][1]['date']
    groups=(await request(client,me,'GET','/api/learning/history/vocabulary'))['rows']
    assert len(groups)==2 and {g['kind'] for g in groups}=={'folder','pack'}
    assert next(g for g in groups if g['kind']=='folder')['title']=='class-list.xlsx'
    assert next(g for g in groups if g['kind']=='folder')['count']==2
    assert next(g for g in groups if g['kind']=='pack')['count']==1
    assert 'not a history row' not in str(groups)
