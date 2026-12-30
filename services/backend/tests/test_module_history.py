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
    assert set(focused)=={'skill','summary','series','unit','average'}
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
        if skill in ('reading', 'listening'):
            assert focused.pop('questionTypes') == []  # Historical score only, no question verdicts.
        assert set(focused)=={'skill','summary','series','unit','average'}
        average = focused['average']
        assert average['period'] == 'month' and average['start'].endswith('-01')
        assert average['value'] == {'reading': None, 'listening': 6, 'writing': 6.5,
                                    'speaking': None, 'grammar': 0, 'vocabulary': 6}[skill]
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


@pytest.mark.asyncio
async def test_scored_month_keeps_early_days_and_tashkent_midnight(journey, monkeypatch):
    from datetime import datetime
    from app import workspace_preferences as history

    db, client = journey
    learner = await create_actor(db, 'Month learner', 'student')
    start = datetime(2025, 1, 1, tzinfo=history.TASHKENT)
    monkeypatch.setattr(history, 'history_start', lambda period: start)
    audio = await db.fetchval("""INSERT INTO listening_tests(created_by_user_id,title,audio_type,audio_url)
        VALUES($1,'Daily','audio','/fixture') RETURNING id""", learner['id'])
    await db.execute("""INSERT INTO listening_attempts(user_id,test_id,status,score,total_questions,submitted_at)
        SELECT $1,$2,'completed',n,40,$3::timestamptz+n*interval '24 hours'
        FROM generate_series(0,30) AS n""", learner['id'], audio, start)
    result = await request(client, learner, 'GET', '/api/learning/history-summary?period=month&skill=listening')
    assert result['summary']==dict(earned=465,possible=1240,samples=31)
    assert [x['date'] for x in result['series']]==[f'2025-01-{n:02d}' for n in range(1,32)]
    assert result['series'][0]['earned']==0


@pytest.mark.asyncio
async def test_speaking_history_pages_and_writing_draft_dates(journey):
    from urllib.parse import quote
    import httpx
    from app.asgi import application
    db, client = journey
    learner = await create_actor(db, 'History pages', 'student')
    other = await create_actor(db, 'Other account', 'student')
    await db.execute("""INSERT INTO speaking_attempts(user_id,part,status,started_at,submitted_at)
        SELECT $1,'part1','submitted',now()-interval '90 days',now()-n*interval '1 minute'
          FROM generate_series(0,100) AS n""", learner['id'])
    await db.execute("""INSERT INTO speaking_attempts(user_id,part,status,started_at,submitted_at)
        VALUES ($1,'part1','submitted',now()-interval '80 days',now()-interval '80 days'),
               ($2,'part2','submitted',now(),now())""",learner['id'],other['id'])

    async def view(route, status=200):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=application),
                                     base_url='https://journey.test') as browser:
            result=await request(browser,learner,'GET','/api/frontend/view?route='+quote(route,safe=''),status)
        return result.get('data',{})

    pages=[await view('/app/speaking/history?period=all&page='+str(n)) for n in (1,2,3)]
    assert [p['more'] for p in pages]==[True,True,False]
    assert [len(p['attempts']) for p in pages]==[50,50,2]
    rows=[r for p in pages for r in p['attempts']]
    assert len({r['id'] for r in rows})==102
    assert {r['userId'] for r in rows}=={str(learner['id'])}
    weekly=await view('/app/speaking/history?period=week&page=1')
    assert weekly['attempts'][0]['id']==rows[0]['id']
    await view('/app/speaking/history?period=week&page=0',400)

    prompt=await db.fetchval("""INSERT INTO writing_prompts(task_type,category,prompt,target_word_count)
        VALUES('task2','test','prompt',250) RETURNING id""")
    await db.execute('INSERT INTO writing_submissions(user_id,prompt_id) VALUES ($1,$2)',learner['id'],prompt)
    writing=await view('/app/writing/history')
    draft=writing['rows'][0]['submission']
    assert draft['submittedAt'] is None and draft['updatedAt']
    assert (await request(client,learner,'GET','/api/learning/history-summary?skill=writing'))['summary']['samples']==0


@pytest.mark.asyncio
async def test_current_week_uses_exact_my_progress_sources_and_only_own_module(journey):
    from datetime import datetime
    from app.browser_trends import TASHKENT, monday, weekly_practice, attempt_band_summary
    db, client = journey
    me = await create_actor(db, 'Weekly bands', 'student')
    other = await create_actor(db, 'Separate bands', 'student')
    teacher = await create_actor(db, 'Writing teacher', 'teacher')
    uid = me['id']
    today = datetime.now(TASHKENT).date()
    start = monday(today).isoformat()

    async def card(skill, period='week'):
        report = await request(client,me,'GET',f'/api/learning/history-summary?skill={skill}&period={period}')
        assert report['skill']==skill and 'skills' not in report
        average = report['average']
        assert average['period'] == period and average['start'] == start
        return {k: average[k] for k in ('unit', 'value', 'count')}

    # One first attempt this week. Retakes, other people's scores, short tests
    # and a previous week's result must not change this week's band.
    tests=[await db.fetchval("""INSERT INTO listening_tests(created_by_user_id,title,audio_type,audio_url)
        VALUES($1,'Weekly','audio','/fixture') RETURNING id""",uid) for _ in range(3)]
    await db.execute("""INSERT INTO listening_attempts(user_id,test_id,status,score,total_questions,submitted_at)
        VALUES ($1,$2,'completed',27,40,now()), ($1,$2,'completed',40,40,now()+interval '1 second'),
               ($1,$3,'completed',0,40,now()-interval '7 days'), ($1,$4,'completed',3,5,now()),
               ($5,$2,'completed',40,40,now())""",uid,*tests,other['id'])
    score=await card('listening')
    assert score=={'unit':'band','value':6.5,'count':1}
    all_time = await request(client,me,'GET','/api/learning/history-summary?skill=listening&period=all')
    assert all_time['average']['value'] == 3.25 and all_time['average']['count'] == 2
    assert (await card('reading'))['value'] is None
    for n in (32,35):
        passage=await db.fetchval("""INSERT INTO reading_passages(title,body_text,publication_state)
            VALUES('Reading','text','published') RETURNING id""")
        await db.execute("""INSERT INTO reading_attempts(user_id,passage_id,status,score,total_questions,submitted_at)
            VALUES($1,$2,'completed',$3,40,now())""",uid,passage,n)
    assert (await card('reading'))['value']==7.5
    for skill in ('reading','listening'):
        point=(await attempt_band_summary(db,uid,skill,today=today))['weeklyBand'][-1]
        assert point.pop('weekStart') == start
        assert await card(skill)=={**point,'unit':'band'}

    prompt=await db.fetchval("""INSERT INTO writing_prompts(task_type,category,prompt,target_word_count)
        VALUES('task2','test','prompt',250) RETURNING id""")
    essay=await db.fetchval("""INSERT INTO writing_submissions(user_id,prompt_id,status,submitted_at)
        VALUES($1,$2,'evaluated',now()) RETURNING id""",uid,prompt)
    speech=await db.fetchval("""INSERT INTO speaking_attempts(user_id,part,status,submitted_at)
        VALUES($1,'part1','reviewed',now()) RETURNING id""",uid)
    for skill,src,key,grade in [('writing','writing_submission',essay,5),('speaking','speaking_attempt',speech,8)]:
        await db.execute("""INSERT INTO evaluations(user_id,evaluation_type,source_type,source_id,provider_id,
            provider_display_name,provider_type,provider_version,prompt_version,rubric_version,checked_by_name,overall_estimate)
            VALUES($1,$2,$3,$4,'test','test','internal','1','1','1','test',$5)""",uid,skill,src,key,grade)
    await db.execute("""INSERT INTO writing_feedback(submission_id,teacher_id,source,overall_band)
        VALUES($1,$2,'teacher',7)""",essay,teacher['id'])
    practice=await weekly_practice(db,uid,today)
    for skill,expected in [('writing',7),('speaking',8)]:
        assert await card(skill)==practice[skill]
        assert practice[skill]['value']==expected and practice[skill]['count']==1

    await db.execute("""INSERT INTO activity_events(user_id,type,payload) VALUES
        ($1,'GRAMMAR_TOPIC_ATTEMPTED','{"correct":3,"total":4}'),
        ($1,'GRAMMAR_PRODUCTION_SUBMITTED','{"verdict":"correct"}'),
        ($1,'VOCAB_REVIEWED','{"outcome":"correct"}'),
        ($1,'VOCAB_REVIEWED','{"outcome":"incorrect"}'),
        ($1,'VOCAB_REVIEWED','{"outcome":"correct","source":"game"}')""",uid)
    assert await card('grammar')==dict(unit='practice9',value=7.2,count=2)
    assert await card('vocabulary')==dict(unit='practice9',value=4.5,count=2)
    for skill in ('grammar','vocabulary'):
        page=await request(client,me,'GET','/api/learning/history/'+skill)
        assert page['skill']==skill
    assert await card('listening')==score



@pytest.mark.asyncio
async def test_history_month_includes_december_11_when_current_week_is_empty(journey, monkeypatch):
    from datetime import datetime
    from app import workspace_preferences as history

    class December30(datetime):
        @classmethod
        def now(cls, tz=None):
            return datetime(2026, 12, 30, 11, tzinfo=history.TASHKENT).astimezone(tz)

    monkeypatch.setattr(history, 'datetime', December30)
    db, client = journey
    learner = await create_actor(db, 'December learner', 'student')
    uid = learner['id']
    tests = [await db.fetchval("""INSERT INTO listening_tests(created_by_user_id,title,audio_type,audio_url)
        VALUES($1,'Monthly','audio','/fixture') RETURNING id""", uid) for _ in range(5)]

    async def report(period):
        path = '/api/learning/history-summary?skill=listening&period=' + period
        return await request(client, learner, 'GET', path)

    await db.execute("""INSERT INTO listening_attempts(user_id,test_id,status,score,total_questions,submitted_at)
        VALUES ($1,$2,'completed',27,40,'2026-12-11 11:00+05'),
               ($1,$3,'completed',40,40,'2026-11-30 18:59:59Z')""", uid, *tests[:2])
    week = await report('week')
    assert week['average'] == dict(period='week', start='2026-12-28', end='2027-01-03',
                                   unit='band', count=0, value=None)
    month = await report('month')
    assert month['average'] == dict(period='month', start='2026-12-01', end='2026-12-31',
                                    unit='band', count=1, value=6.5)
    assert month['summary'] == dict(earned=27, possible=40, samples=1)
    assert month['series'][0]['date'] == '2026-12-11'
    all_time = await report('all')
    assert all_time['average'] == dict(period='all', start=None, end=None, unit='band', count=2, value=7.75)

    # Local midnight, two scores in the same week and an excluded January score.
    # Average the three individual bands (6.5, 8, 0), never the weekly averages.
    await db.execute("""INSERT INTO listening_attempts(user_id,test_id,status,score,total_questions,submitted_at)
        VALUES ($1,$2,'completed',35,40,'2026-11-30 19:00Z'),
               ($1,$3,'completed',0,40,'2026-12-02 00:00+05'),
               ($1,$4,'completed',40,40,'2026-12-31 19:00Z')""", uid, *tests[2:])
    month = await report('month')
    assert month['average']['value'] == 4.83 and month['average']['count'] == 3
    assert month['summary']['samples'] == 3
    assert (await report('week'))['average']['value'] == 9

@pytest.mark.asyncio
async def test_type_accuracy_uses_graded_answers_across_attempts_and_passages(journey, monkeypatch):
    from datetime import datetime
    from app import workspace_preferences as history

    db, client = journey
    me = await create_actor(db, 'Type breakdown', 'student')
    other = await create_actor(db, 'Other learner', 'student')
    uid = me['id']
    start = datetime(2026, 12, 1, tzinfo=history.TASHKENT)
    monkeypatch.setattr(history, 'history_start', lambda period: start if period == 'month' else start.replace(day=28))

    async def types(skill, period='month'):
        report = await request(client, me, 'GET', f'/api/learning/history-summary?period={period}&skill={skill}')
        return report['questionTypes']

    test = await db.fetchval("""INSERT INTO listening_tests(created_by_user_id,title,audio_type,audio_url)
        VALUES($1,'Types','audio','/fixture') RETURNING id""", uid)
    await db.execute("""INSERT INTO listening_packages(test_id,source_id,payload,audio_object_key,source_hash)
        VALUES($1,'types','{"questions":[{"number":4,"kind":"map"}]}','test','hash')""", test)
    questions = [await db.fetchval("""INSERT INTO listening_questions
        (test_id,"order",type,type_code,question_text,correct_answer,explanation)
        VALUES($1,$2,'multiple_choice',$3,'private prompt','private key','private explanation') RETURNING id""",
        test, index, code) for index, code in enumerate(['NOTE','note_completion','notes_completion',None,'MCQ'],1)]

    async def score(owner, date, results, status='completed'):
        aid = await db.fetchval("""INSERT INTO listening_attempts
            (user_id,test_id,status,submitted_at,score,total_questions)
            VALUES($1,$2,$3,$4::text::timestamptz,$5,$6) RETURNING id""",
            owner, test, status, date, results.count(True), len(results))
        await db.executemany("""INSERT INTO listening_answers(attempt_id,question_id,is_correct,user_answer)
            VALUES($1,$2,$3,'private answer')""", [(aid, q, correct) for q, correct in zip(questions, results)])

    await score(uid, '2026-11-30T19:00Z', [True, False, False, True, False])
    await score(uid, '2026-12-29T09:00Z', [True, None])
    await score(uid, '2026-11-30T18:59Z', [False])
    await score(other['id'], '2026-12-12T09:00Z', [False])
    await score(uid, '2026-12-20T09:00Z', [False], 'in_progress')
    assert await types('listening') == [
        dict(type='map_labeling', correct=1, total=1),
        dict(type='note_completion', correct=2, total=4),
        dict(type='mcq_single', correct=0, total=1)]
    assert await types('listening', 'week') == [dict(type='note_completion', correct=1, total=1)]
    assert await types('reading') == []

    passages = [await db.fetchval("""INSERT INTO reading_passages(title,body_text)
        VALUES('Fixture','Body') RETURNING id""") for _ in range(3)]
    group = await db.fetchval("""INSERT INTO reading_question_groups(passage_id,position,type_code)
        VALUES($1,1,'TFNG') RETURNING id""", passages[2])
    ids = [await db.fetchval("""INSERT INTO reading_questions
        (passage_id,"order",type,type_code,group_id,question_text,correct_answer,explanation)
        VALUES ($1,1,'multiple_choice',$2,$3,'private prompt','private key','hidden') RETURNING id""",
        passage, code, gid) for passage, code, gid in zip(passages,['MCQ','MH',None],[None,None,group])]
    revision = await db.fetchval("""INSERT INTO content_versions
        (module,content_type,source_ref,version_no,title,content_hash,semantic_hash,answer_key_hash,content_snapshot)
        VALUES ('reading','attempt_snapshot','fixture',1,'Fixture','h','s','k',$1) RETURNING id""",
        {'sections':[{'questions':[{'id':str(ids[0]),'type_code':'matching_headings'}]}]})
    aid = await db.fetchval("""INSERT INTO reading_attempts
        (user_id,passage_id,status,score,total_questions,submitted_at,content_version_id)
        VALUES ($1,$2,'completed',2,3,'2026-12-11T10:00Z',$3) RETURNING id""",uid,passages[0],revision)
    await db.executemany("""INSERT INTO reading_answers(attempt_id,question_id,is_correct)
        VALUES($1,$2,$3)""", [(aid,q,correct) for q,correct in zip(ids,[True,False,True])])
    assert await types('reading') == [
        dict(type='true_false_not_given', correct=1, total=1),
        dict(type='matching_headings', correct=1, total=2)]
    assert await types('reading','week') == []


@pytest.mark.asyncio
async def test_original_listening_formats_survive_coarse_legacy_codes(journey):
    from app.step17_listening_course_port import ORIGINAL1
    db, client = journey
    me = await create_actor(db, 'Original formats', 'student')
    await db.execute("""INSERT INTO listening_tests(id,created_by_user_id,title,audio_type,audio_url)
        VALUES($1,$2,'Original','audio','/fixture')""", ORIGINAL1, me['id'])
    await db.execute("""INSERT INTO listening_packages(test_id,source_id,payload,audio_object_key,source_hash)
        VALUES($1,'listening-test-1','{}','fixture','hash')""", ORIGINAL1)
    aid = await db.fetchval("""INSERT INTO listening_attempts(user_id,test_id,status,score,total_questions,submitted_at)
        VALUES($1,$2,'completed',27,40,now()) RETURNING id""",me['id'],ORIGINAL1)
    await db.execute("""WITH rows AS (
        INSERT INTO listening_questions(test_id,"order",type,question_text,correct_answer,explanation)
        SELECT $1,n,'short_answer','hidden prompt','hidden key','hidden explanation'
          FROM generate_series(1,40) n RETURNING id,"order")
        INSERT INTO listening_answers(attempt_id,question_id,is_correct)
        SELECT $2,id,"order" <= 27 FROM rows""",ORIGINAL1,aid)
    report = await request(client,me,'GET','/api/learning/history-summary?period=all&skill=listening')
    assert {r['type']:(r['correct'],r['total']) for r in report['questionTypes']} == {
        'sentence_completion':(17,17), 'map_labeling':(3,3), 'mcq_single':(4,4),
        'mcq_multi':(3,6), 'note_completion':(0,10)}
    assert 'hidden' not in str(report) and ORIGINAL1 not in str(report)
