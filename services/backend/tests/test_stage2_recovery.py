"""Isolated HTTP and database regressions for replay, ownership and rollback."""
import asyncio
import threading
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock

import asyncpg
import httpx
from app.asgi import application
import pytest

from app import coin_rewards, step35_retention_attempts as attempts
from app.step35_retention_scoring import CONTEXT_VERSION, VERSION, evaluate_recall
from app.study_plan_thirty_port import _repair_saved_plan_practice, _sync
from test_academy_learning_journey import create_actor, journey, request


RUBRIC = {'schemaVersion':1, 'maxScore':100, 'claims':[{
    'id':'bus', 'points':100, 'scope':'sentence', 'label':'Sara missed the seven o’clock bus.',
    'groups':[
        {'id':'event','kind':'concept','points':35,'anyOf':['missed', 'did not catch']},
        {'id':'detail','kind':'concept','points':40,'anyOf':["seven o'clock bus"]},
        {'id':'time','kind':'number','critical':True,'points':25,'anyOf':['seven']},
    ],
    'acceptedPhrases':["Sara did not catch the seven o'clock bus."],
    'rejectPhrases':["Sara caught the seven o'clock bus."],
}]}


def test_retention_context_requires_more_than_an_isolated_number_or_verb():
    def score(text):
        return evaluate_recall(text, RUBRIC, version=CONTEXT_VERSION)[0]
    assert score("Sara did not catch the seven o'clock bus.") == 100
    assert score("Sara caught the seven o'clock bus.") == 0
    assert score('Someone missed seven strings.') < 100
    assert score('My neighbour missed a concert.') == score('The concert had seven songs.') == 0
    assert score('Sara missed it.') == 35
    assert score("Sara missed the eight o'clock bus.") < 100
    assert score("Sara missed the seven o'clock bus. This is not true.") == 0
    assert evaluate_recall('They have seven violins.', RUBRIC, version=VERSION)[0] == 25


@pytest.mark.asyncio
async def test_retention_parallel_edit_and_timeout_use_persisted_version(journey, monkeypatch):
    conn, client = journey
    learner = await create_actor(conn,'Retention student','student')
    peer = await create_actor(conn,'Other student','student')
    text = await conn.fetchval("""INSERT INTO retention_texts(level,internal_label,sequence)
        VALUES('B1','B1-099',1) RETURNING id""")
    version = await conn.fetchval("""INSERT INTO retention_text_versions
        (retention_text_id,version_number,body_text,word_count,scoring_structure)
        VALUES($1,1,'Sara missed the seven o’clock bus.',6,$2) RETURNING id""",text,RUBRIC)
    await conn.execute('UPDATE retention_texts SET current_version_id=$2 WHERE id=$1',text,version)
    start = await request(client,learner,'POST','/api/retention/attempts',json={'level':'B1'})
    ident = start['attemptId']
    base = '/api/retention/attempts/'+ident
    assert await conn.fetchval('SELECT evaluator_version FROM retention_attempts WHERE id=$1',ident) == CONTEXT_VERSION
    await request(client,peer,'POST',base+'/submit',404,json={'recallText':'foreign'})
    await request(client,learner,'POST',base+'/submit',409,json={'recallText':'early'})
    first = await request(client,learner,'POST',base+'/finish-reading')
    began, release = threading.Event(), threading.Event()

    def paused(*args, **kwargs):
        began.set()
        assert release.wait(5)
        return evaluate_recall(*args, **kwargs)

    with monkeypatch.context() as patch:
        patch.setattr(attempts, 'evaluate_recall', paused)
        submit = asyncio.create_task(request(client,learner,'POST',base+'/submit',409,
            json={'recallText':'Older answer','expectedDraftVersion':first['draftVersion']}))
        try:
            assert await asyncio.to_thread(began.wait, 5)
            # The evaluator holds neither a row lock nor a transaction.
            await conn.fetchrow('SELECT id FROM retention_attempts WHERE id=$1 FOR UPDATE NOWAIT',ident)
            saved = await request(client,learner,'PATCH',base+'/draft',
                json={'recallText':"Sara did not catch the seven o'clock bus.",'expectedDraftVersion':first['draftVersion']})
        finally:
            release.set()
        assert (await submit)['error'] == 'retention_draft_conflict'
    assert saved['draftVersion'] != first['draftVersion']
    await conn.execute("""UPDATE retention_attempts SET read_started_at=now()-interval '8 minutes',
        read_ends_at=now()-interval '6 minutes',write_started_at=now()-interval '6 minutes',
        write_ends_at=now()-interval '1 minute' WHERE id=$1""",ident)
    terminal = await asyncio.gather(request(client,learner,'POST',base+'/finish-reading'),
                                    request(client,learner,'POST',base+'/submit',json={'recallText':'late'}))

    for result in [*terminal, await request(client,learner,'GET',base)]:
        assert result['phase']=='timed_out' and result['score']==100 and result['evaluatorVersion']==CONTEXT_VERSION
        assert 'recallDraft' not in result and 'bodyText' not in result
    assert await conn.fetchval('SELECT count(*) FROM retention_rotation_completions WHERE user_id=$1',learner['id'])==1


@pytest.mark.asyncio
async def test_mcq_mastery_rollback_concurrent_retry_and_saved_day_identity(journey, monkeypatch):
    conn,client=journey
    teacher=await create_actor(conn,'Author','teacher')
    learner=await create_actor(conn,'MCQ student','student')
    peer=await create_actor(conn,'Other learner','student')
    test=await conn.fetchval("""INSERT INTO listening_tests
        (created_by_user_id,title,audio_type,audio_url,publication_state,program_ref,program_ordinal)
        VALUES($1,'MCQ fixture','audio','/api/resources/listening/fixture.mp3','published',
               'listening-mcq-program',14) RETURNING id""",teacher['id'])
    question=await conn.fetchval('''INSERT INTO listening_questions(test_id,"order",type,type_code,
        question_text,options,correct_answer,explanation)
        VALUES($1,1,'multiple_choice','mcq_single','Choose A','["A","B"]','A','First answer') RETURNING id''',test)
    opened=datetime.now(timezone.utc)
    async def choose(user, choice):
        data=await request(client,user,'POST','/api/listening/mcq',json={'questionId':str(question)})
        url='/api/listening/mcq/'+data['session']['id']
        for step in ['revealed','chosen']:
            await request(client,user,'PATCH',url,json={'step':step,'text':choice})
        return url

    url=await choose(learner,'A')
    body={'step':'reasoned','text':'The first answer was spoken.'}
    await request(client,peer,'PATCH',url,404,json=body)
    wrong=await request(client,peer,'PATCH',await choose(peer,'B'),json=body)
    assert wrong['outcome']=='incorrect' and wrong['session']['stage']=='reasoned' and not wrong['mastered']
    assert await conn.fetchval("SELECT count(*) FROM coin_ledger WHERE user_id=$1",peer['id'])==0
    with monkeypatch.context() as patch:
        patch.setattr(coin_rewards,'award_coin',AsyncMock(side_effect=asyncpg.PostgresError('fixture failure')))
        await request(client,learner,'PATCH',url,503,json=body)
    assert (await request(client,learner,'GET',url))['session']['stage']=='chosen'
    results=await asyncio.gather(*(request(client,learner,'PATCH',url,json=body) for _ in range(2)))
    assert all(r['mastered'] and r['outcome']=='correct' for r in results)
    assert await conn.fetchval("SELECT count(*) FROM coin_ledger WHERE user_id=$1",learner['id'])==1
    await request(client,learner,'PATCH',url,409,json={**body,'text':'A different explanation'})
    cycle=await conn.fetchrow("""INSERT INTO study_plan_30_cycles
        (user_id,started_on,timezone,cefr_level,duration_days,opened_at)
        VALUES($1,current_date,'Asia/Tashkent','B2',7,$2) RETURNING *""",learner['id'],opened)
    for slot,kind in enumerate(('grammar','reading','listening','writing','speaking','vocabulary')):
        await conn.execute("""INSERT INTO study_plan_30_tasks
            (cycle_id,day_number,slot,kind,title,href,source_key,minutes,stage_index,block_weights)
            VALUES($1,1,$2,$3,'Test','/app/listening/mcq/day/1',$4,20,$5,$6)""",
            cycle['id'],slot,kind,'listening-mcq:14' if kind=='listening' else kind,
            0 if slot==0 else None,[1,1,1] if slot==0 else None)
    await _repair_saved_plan_practice(conn,cycle,owner=False)
    await conn.execute("UPDATE listening_tests SET program_ordinal=27 WHERE id=$1",test)
    await _repair_saved_plan_practice(conn,cycle,owner=False)
    sql="SELECT source_key,completed_at FROM study_plan_30_tasks WHERE cycle_id=$1 AND kind='listening'"
    assert (await conn.fetchrow(sql,cycle['id']))['source_key']==f'listening-mcq:{test}'
    now=datetime.now(timezone.utc)
    await _sync(conn,{**cycle,'opened_at':now},now+timedelta(minutes=1))
    assert (await conn.fetchrow(sql,cycle['id']))['completed_at'] is None
    await _sync(conn,dict(cycle),now)
    actual=await conn.fetchval('SELECT updated_at FROM listening_mcq_sessions WHERE user_id=$1',learner['id'])
    assert (await conn.fetchrow(sql,cycle['id']))['completed_at']==actual


@pytest.mark.asyncio
async def test_vocab_batch_order_replay_senses_folders_and_sql_budget(journey):
    from app.step21_vocab_batch import add_batch
    conn,client=journey
    student=await create_actor(conn,'Vocabulary student','student')
    peer=await create_actor(conn,'Vocabulary peer','student')
    items=[dict(term='bank',definitionEn='a financial institution',partOfSpeech='noun'),
           dict(term='bank',definitionEn='the side of a river',partOfSpeech='noun')]
    items.extend(dict(term=f'example {i}',definitionEn=f'Meaning {i}') for i in range(98))
    log=[]
    with conn.query_logger(log.append):
        async with conn.transaction():
            result=await add_batch(conn,student['id'],items)
        await asyncio.sleep(0)
    assert result['added']==len(set(result['ids']))==100
    assert len(log)<=11, [q.query.strip()[:68] for q in log]
    ids=result['ids']
    assert await conn.fetchval("""SELECT count(DISTINCT l.lexical_unit_id) FROM lexemes l
        JOIN user_vocabulary v ON l.id=v.lexeme_id WHERE v.id=ANY($1::uuid[])""",ids[:2])==1
    await request(client,student,'POST',f'/api/vocabulary/{ids[0]}/review',json={'outcome':'correct'})
    folder=await conn.fetchval("INSERT INTO vocab_folders(user_id,name) VALUES($1,'Saved') RETURNING id",student['id'])
    args={'items':items[::-1],'sourceType':'article','folderId':str(folder)}
    await request(client,peer,'POST','/api/vocabulary',404,json=args)
    results=await asyncio.gather(*(request(client,student,'POST','/api/vocabulary',json=args) for _ in range(2)))
    assert sum(r['moved'] for r in results)==100
    assert all(r['ids']==ids[::-1] and r['added']==0 and r['duplicates']==100 for r in results)
    assert await conn.fetchval('SELECT correct_count FROM user_vocabulary WHERE id=$1',ids[0])==1
    assert await conn.fetchval('SELECT count(*) FROM user_vocabulary WHERE user_id=$1',peer['id'])==0
    lexeme=await conn.fetchval('SELECT lexeme_id FROM user_vocabulary WHERE id=$1',ids[0])
    async with conn.transaction():
        mixed=await add_batch(conn,peer['id'],[{**items[0],'canonicalLexemeId':lexeme},items[0],items[1]])
    assert mixed['added']==2 and mixed['ids'][0]==mixed['ids'][1]!=mixed['ids'][2]
    assert set(mixed['ids']).isdisjoint(ids)


@pytest.mark.asyncio
async def test_plan_get_is_read_only_and_sync_uses_distinct_owned_evidence(journey, monkeypatch):
    from app import study_plan_thirty_port as port

    # The Sunday exception and the weekday reward both run on every CI date.
    monday = datetime(2026, 12, 7, 7, tzinfo=timezone.utc)

    class Clock(datetime):
        instant = monday

        @classmethod
        def now(cls, tz=None):
            return cls.instant.astimezone(tz)

    monkeypatch.setattr(port, 'datetime', Clock)
    from app.study_plan_thirty_port import _records, _repair_revision
    from app.study_plan_thirty import make_thirty_day_schedule
    conn,client=journey
    endpoint='/api/study-plan/monthly/sequence'
    teacher=await create_actor(conn,'Plan staff','teacher')
    await request(client,teacher,'POST',endpoint+'/sync',403)
    assert (await client.post(endpoint+'/sync',headers={'origin':'https://journey.test'})).status_code==401
    for role in ('student','owner'):
        user=await create_actor(conn,'Plan '+role,role)
        started=monday-timedelta(minutes=2)
        cycle=await conn.fetchrow("""INSERT INTO study_plan_30_cycles
            (user_id,started_on,timezone,cefr_level,duration_days,opened_at,repair_revision)
            VALUES($1,$4,'Asia/Tashkent','B2',7,$2,$3) RETURNING *""",
            user['id'],started,_repair_revision(role=='owner'),monday.date())
        from app.study_plan_thirty_port import INSERT_TASK
        plan=make_thirty_day_schedule('B2',cycle['started_on'],days=7,intensive=role=='owner')
        await conn.executemany(INSERT_TASK,_records(cycle['id'],plan))
        async def add_reviews(uid,keys):
            await conn.executemany("""INSERT INTO activity_events(user_id,type,payload,created_at)
                VALUES($1,'VOCAB_REVIEWED',$2,$3)""",[(uid,{'id':str(i),'outcome':'correct'},monday-timedelta(seconds=30)) for i in keys])
        await add_reviews(user['id'],[*range(9),0,0,1])
        await add_reviews(teacher['id'],range(12))
        await conn.execute("""INSERT INTO activity_events(user_id,type,created_at,payload)
            VALUES($1,'VOCAB_REVIEWED',$2,'{"id":"old","outcome":"correct"}')""",user['id'],started-timedelta(days=1))
        before=await request(client,user,'GET',endpoint)
        assert not before.get('needsSync')
        await add_reviews(user['id'],[9])
        if role=='owner':
            Clock.instant = monday + timedelta(days=6)
            assert not (await request(client,user,'GET',endpoint)).get('needsSync')
            await request(client,user,'POST',endpoint+'/sync')
            assert not await conn.fetchval('SELECT count(*) FROM study_plan_30_tasks WHERE cycle_id=$1 AND completed_at IS NOT NULL',cycle['id'])
            Clock.instant = monday
        sql="SELECT completed_at FROM study_plan_30_tasks WHERE cycle_id=$1 AND day_number=1 AND kind='vocabulary'"
        for _ in range(2):
            assert (await request(client,user,'GET',endpoint))['needsSync']
            assert await conn.fetchval(sql,cycle['id']) is None
        results=await asyncio.gather(*(request(client,user,'POST',endpoint+'/sync') for _ in range(2)))
        for synced in results:
            assert synced['days'][0]['tasks'][5]['status']=='completed'
            assert synced['days'][1]['tasks'][5]['status']=='locked'
        done=await conn.fetchval(sql,cycle['id'])
        assert done and not (await request(client,user,'GET',endpoint)).get('needsSync')
        await request(client,user,'POST',endpoint+'/sync')
        assert await conn.fetchval(sql,cycle['id'])==done


@pytest.mark.asyncio
async def test_reading_pinned_content_survives_edit_draft_grading_and_history(journey):
    conn,client=journey
    first,other=[await create_actor(conn,person,'student') for person in ('Early reader','Later reader')]
    passage=await conn.fetchval("""INSERT INTO reading_passages(title,body_text,publication_state)
        VALUES('Old article','An oak grew by the river.','published') RETURNING id""")
    q=await conn.fetchval('''INSERT INTO reading_questions(passage_id,"order",type,type_code,question_text,
        correct_answer,accepted_answers,explanation)
        VALUES($1,1,'short_answer','short_answer','Which tree grew by the river?',
               'oak','[]'::jsonb,'The first sentence names an oak.') RETURNING id''',passage)

    async def start(user):
        return (await request(client,user,'POST','/api/reading/attempts',
                              json={'passageId':str(passage)}))['id']

    async def detail(user,ident,expected=200):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=application),base_url='https://journey.test') as web:
            return await request(web,user,'GET','/api/frontend/view',expected,
                             params={'route':'/app/reading/attempts/'+ident})

    a,b=await asyncio.gather(start(first),start(other))
    versions=await conn.fetch("SELECT content_version_id FROM reading_attempts WHERE id=ANY($1::uuid[])",[a,b])
    assert len(versions)==2 and versions[0][0] and versions[0][0]==versions[1][0]
    await conn.execute("UPDATE reading_passages SET title='New article',body_text='A pine grew by the road.' WHERE id=$1",passage)
    await conn.execute("UPDATE reading_questions SET correct_answer='pine',question_text='New question',explanation='New key' WHERE id=$1",q)
    await detail(other,a,404)
    before=(await detail(first,a))['data']['detail']
    assert before['passage']['bodyText']=='An oak grew by the river.'
    assert before['questions'][0]['questionText']=='Which tree grew by the river?'
    assert not {'correctAnswer','acceptedAnswers','explanation','evidenceQuote'}.intersection(before['questions'][0])
    assert 'contentSnapshot' not in before['attempt']
    base='/api/reading/attempts/'+a
    answers=[{'questionId':str(q),'answer':'oak'}]
    await request(client,first,'PATCH',base,json={'answers':answers})
    assert (await request(client,first,'POST',base+'/submit',json={'answers':answers}))['score']==1
    grade=(await detail(first,a))['data']['detail']
    assert grade['questions'][0]['correctAnswer']=='oak' and grade['answers'][0]['isCorrect']
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=application),base_url='https://journey.test') as web:
        history=await request(web,first,'GET','/api/frontend/view',params={'route':'/app/reading/history'})
    assert history['data']['rows'][0]['passage']['title']=='Old article'
    newer=await start(first)
    assert await conn.fetchval("SELECT content_version_id FROM reading_attempts WHERE id=$1",newer)!=versions[0][0]
    assert (await detail(first,newer))['data']['detail']['passage']['title']=='New article'
    # A cache hit for the original hash must never serve tampered bytes.
    # The HTTP client uses a different connection, so commit both writes.
    original=await conn.fetchval('SELECT content_snapshot FROM content_versions WHERE id=$1',versions[0][0])
    try:
        await conn.execute("UPDATE content_versions SET content_snapshot='{}' WHERE id=$1",versions[0][0])
        await detail(other,b,409)
    finally:
        await conn.execute('UPDATE content_versions SET content_snapshot=$2 WHERE id=$1',versions[0][0],original)
    assert (await detail(other,b))['data']['detail']['passage']['title']=='Old article'
    await conn.execute('UPDATE reading_attempts SET content_version_id=NULL WHERE id=$1',b)
    await request(client,other,'POST','/api/reading/attempts/'+b+'/submit',409,json={'answers':answers})
    assert await conn.fetchval("SELECT status FROM reading_attempts WHERE id=$1",b)=='in_progress'
