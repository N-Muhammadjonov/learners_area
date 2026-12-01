"""Part 2 learner regressions over disposable native PostgreSQL and ASGI."""
import asyncio
from datetime import datetime, timedelta, timezone
import json

import httpx
import pytest

from app.asgi import application
from app import main as core
from app.reading_draft import draft_hash
from app.step21_listening_authored_reads import checkpoint_revision
from app.step27_listening_authored_write import Stale, save
from app import step23_writing_provider as provider
from test_academy_learning_journey import create_actor, journey, request


@pytest.mark.asyncio
async def test_reading_timeout_preserves_draft_and_manual_empty_clears(journey):
    conn, client = journey
    learner = await create_actor(conn, 'Reading learner', 'student')
    passage = await conn.fetchval("""INSERT INTO reading_passages(title,body_text,publication_state,suggested_minutes)
        VALUES('Timeout fixture','A green lighthouse stands beside the harbour.','published',20) RETURNING id""")
    question = await conn.fetchval("""INSERT INTO reading_questions(passage_id,"order",type,type_code,
        question_text,correct_answer,explanation) VALUES($1,1,'short_answer','short_answer',
        'What stands by the harbour?','lighthouse','The passage names it.') RETURNING id""",passage)
    answers = [{'questionId':str(question),'answer':'lighthouse'}]
    aid = (await request(client,learner,'POST','/api/reading/attempts',json={'passageId':str(passage)}))['id']
    base = '/api/reading/attempts/'+aid
    saved = await request(client,learner,'PATCH',base,json={'answers':answers,'expectedDraftHash':draft_hash({})})
    early = await request(client,learner,'POST',base+'/submit',json={'reason':'timeout'})
    assert early['state']=='in_progress' and early['deadlineAt']>early['serverNow']
    assert saved['draftHash']==draft_hash({str(question):'lighthouse'})
    await request(client,learner,'POST',base+'/submit',409,
                  json={'reason':'manual','answers':[],'expectedDraftHash':draft_hash({})})
    await conn.execute("UPDATE reading_attempts SET started_at=now()-interval '21 minutes' WHERE id=$1",aid)
    first = await request(client,learner,'POST',base+'/submit',json={'reason':'timeout'})
    again = await request(client,learner,'POST',base+'/submit',json={'reason':'timeout'})
    assert first['score']==again['score']==1 and again['idempotent']
    aid = (await request(client,learner,'POST','/api/reading/attempts',json={'passageId':str(passage)}))['id']
    base = '/api/reading/attempts/'+aid
    saved = await request(client,learner,'PATCH',base,json={'answers':answers,'expectedDraftHash':draft_hash({})})
    cleared=await request(client,learner,'POST',base+'/submit',json={'reason':'manual','answers':[],
                                                                   'expectedDraftHash':saved['draftHash']})
    assert cleared['score']==0


async def draft(client, owner, module, kind, ref, title, payload):
    return await request(client,owner,'POST','/api/admin/content/drafts',201,
                         json={'module':module,'contentType':kind,'sourceRef':ref,'title':title,'payload':payload})


async def publish(client, owner, version):
    return await request(client,owner,'POST',f'/api/admin/content/versions/{version}/publication',json={'to':'published'})


@pytest.mark.asyncio
@pytest.mark.parametrize('kind,count', [('section',1), ('full_test',40)])
async def test_cms_listening_snapshot_opens_answers_and_reviews(journey,kind,count):
    conn, client = journey
    owner = await create_actor(conn,'Listening author','owner')
    learner = await create_actor(conn,'Listening learner','student')
    content=await draft(client,owner,'listening',kind,'part2-listening','Audio question fixture',
        {'audioType':'audio','audioUrl':'/api/resources/listening/example.mp3',
         'questions':[{'order':n,'type':'short_answer','questionText':f'Question {n}: write the place.',
                        'correctAnswer':'station','explanation':'The speaker names it.'}
                       for n in range(1,count+1)]})
    await publish(client,owner,content['versionId'])
    testid=content['targetId']
    attempt=await (request(client,learner,'POST',f'/api/listening/full/{testid}/start',json={})
                   if kind=='full_test' else request(client,learner,'POST','/api/listening/attempts',json={'testId':testid}))
    aid=attempt['id']
    assert str(await conn.fetchval('SELECT content_version_id FROM listening_attempts WHERE id=$1',aid))==content['versionId']
    questions=await conn.fetch('SELECT id FROM listening_questions WHERE content_version_id=$1 ORDER BY "order"',content['versionId'])
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=application),base_url='https://journey.test') as public:
        view='/api/frontend/view?route=/app/listening/attempts/'+aid
        opened=(await request(public,learner,'GET',view))['data']
        assert 'station' not in json.dumps(opened)
        answers=[{'questionId':str(row['id']),'answer':'station'} for row in questions]
        scored=await request(client,learner,'POST',f'/api/listening/attempts/{aid}/submit',json={'answers':answers})
        assert scored['score']==count
        review=(await request(public,learner,'GET',view))['data']
        assert 'station' in json.dumps(review)


@pytest.mark.asyncio
async def test_authored_checkpoint_cas_competing_postgres_connections(journey):
    conn, _ = journey
    learner=await create_actor(conn,'Two-device learner','student')
    owner=await create_actor(conn,'Checkpoint author','owner')
    testid=await conn.fetchval("""INSERT INTO listening_tests(title,audio_type,audio_url,created_by_user_id)
        VALUES('CAS fixture','audio','/api/resources/listening/example.mp3',$1) RETURNING id""",owner['id'])
    pkg={'source_id':'listening-test-1','payload':{}}
    await conn.execute("""INSERT INTO listening_packages(test_id,source_id,payload,audio_object_key,source_hash)
        VALUES($1,$2,'{}','listening/fixture.mp3',repeat('a',64))""",testid,pkg['source_id'])
    baseline=checkpoint_revision({})
    pool=await core.pool()
    async with pool.acquire() as connection_a, pool.acquire() as connection_b:
        assert connection_a.get_server_pid()!=connection_b.get_server_pid()
        async def write(connection,value):
            async with connection.transaction():
                try:
                    return await save(connection,learner,str(testid),{'notes':value},pkg,expected_revision=baseline)
                except Stale as stale:
                    return stale
        first,second=await asyncio.gather(write(connection_a,'first'),write(connection_b,'second'))
        winner = second if isinstance(first,Stale) else first
        loser = first if isinstance(first,Stale) else second
        assert isinstance(loser,Stale) and loser.values==winner['values']
        receipt=await write(connection_b,winner['values']['notes'])
        assert receipt==winner


@pytest.mark.asyncio
async def test_writing_open_draft_and_exam_freeze_prompt_revisions(journey):
    conn, client = journey
    owner=await create_actor(conn,'Writing author','owner')
    learner=await create_actor(conn,'Writing learner','student')
    first=await draft(client,owner,'writing','task2','part2-prompt','First revision',
                      {'taskType':'task2','prompt':'Original question about parks','category':'opinion','targetWordCount':250})
    pid=first['targetId']
    await publish(client,owner,first['versionId'])
    starts=await asyncio.gather(*[request(client,learner,'POST','/api/writing/submissions',json={'promptId':pid}) for _ in range(2)])
    assert starts[0]['id']==starts[1]['id']
    paper=await request(client,learner,'POST','/api/writing/exam',json={'mode':'task2','promptId':pid})
    second=await draft(client,owner,'writing','task2','part2-prompt','Second revision',
                       {'taskType':'task2','prompt':'Replacement question about trains','category':'opinion','targetWordCount':260})
    assert second['targetId']==pid
    assert await conn.fetchval('SELECT prompt FROM writing_prompts WHERE id=$1',pid)=='Original question about parks'
    await publish(client,owner,second['versionId'])
    new=await request(client,learner,'POST','/api/writing/submissions',json={'promptId':pid})
    assert new['id']!=starts[0]['id']
    assert await conn.fetchval("SELECT prompt_snapshot->>'prompt' FROM writing_submissions WHERE id=$1",new['id'])=='Replacement question about trains'
    old=await request(client,learner,'GET','/api/writing/exam/'+paper['id'])
    assert old['paper']['entries'][0]['prompt']=='Original question about parks'
    assert old['paper']['entries'][0]['targetWordCount']==250


@pytest.mark.asyncio
async def test_delayed_translation_result_cannot_rewrite_completed_answer(journey,monkeypatch):
    conn,client=journey
    learner=await create_actor(conn,'Translation learner','student')
    sid=await conn.fetchval("""INSERT INTO writing_translation_sets(title,topic,question_type,target_band,prompt_text,provenance,publication_state)
        VALUES('One sentence','Transit','opinion',7,'Describe the station','Synthetic','published') RETURNING id""")
    await conn.execute("""INSERT INTO writing_translation_sentences(set_id,position,uzbek_source,model_english)
        VALUES($1,1,'Bekat ochildi.','The station opened.')""",sid)
    started=await request(client,learner,'POST','/api/writing/translation',json={'setId':str(sid)})
    aid=started['id']
    path=f'/api/writing/translation/{aid}/answer'
    entered, release = asyncio.Event(), asyncio.Event()
    async def delayed(*args, **kwargs):
        entered.set()
        await release.wait()
        return {'verdict':'needs_revision','bands':{'meaning':1,'grammar':2,'vocabulary':2},
                'feedback':'Different meaning','improved':None},None
    monkeypatch.setattr(provider,'check',delayed)
    slow=asyncio.create_task(request(client,learner,'POST',path,409,json={'position':1,'answer':'A false answer'}))
    try:
        await asyncio.wait_for(entered.wait(),3)
        fast=await request(client,learner,'POST',path,json={'position':1,'answer':'The station opened.'})
        assert fast['verdict']=='correct'
    finally:
        release.set()
    assert (await slow)['error']['code']=='stale_answer'
    assert await conn.fetchval("SELECT status FROM writing_translation_attempts WHERE id=$1",aid)=='completed'
    assert await conn.fetchval("SELECT meaning_preserved FROM writing_translation_answers WHERE attempt_id=$1",aid)==100


@pytest.mark.asyncio
async def test_writing_failed_evaluation_keeps_essay_and_can_retry(journey,monkeypatch):
    from app import step31_coach

    conn,client=journey
    owner=await create_actor(conn,'Recovery author','owner')
    learner=await create_actor(conn,'Recovery learner','student')
    prompt=await draft(client,owner,'writing','task2','recovery-fixture','Recovery prompt',
                       {'taskType':'task2','prompt':'Should local councils invest in public gardens?',
                        'category':'opinion','targetWordCount':250})
    await publish(client,owner,prompt['versionId'])
    sid=(await request(client,learner,'POST','/api/writing/submissions',json={'promptId':prompt['targetId']}))['id']
    base='/api/writing/submissions/'+sid
    content=('Public gardens provide a comfortable place for people to meet. I believe councils should fund well '
             'maintained gardens because the benefits reach young and older people. For example, a local garden can '
             'become a community meeting point. In conclusion, accessibility should guide the investment.')
    await request(client,learner,'PATCH',base,json={'content':content})
    async def unavailable(*args,**kwargs):
        raise TimeoutError('Synthetic provider timeout')
    with monkeypatch.context() as patch:
        patch.setattr(step31_coach,'evaluate',unavailable)
        failed=await request(client,learner,'POST',base+'/submit',502,json={})
    assert failed['saved']
    record=await conn.fetchrow('SELECT content,status,evaluation_error FROM writing_submissions WHERE id=$1',sid)
    assert dict(record)=={'content':content,'status':'submitted','evaluation_error':'evaluation_unavailable'}
    again=await request(client,learner,'POST',base+'/submit',json={})
    repeated=await request(client,learner,'POST',base+'/submit',json={})
    assert again['evaluationId']==repeated['evaluationId']
    assert await conn.fetchval("SELECT count(*) FROM evaluations WHERE source_type='writing_submission' AND source_id=$1",sid)==1
