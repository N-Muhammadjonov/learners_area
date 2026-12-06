"""Native PostgreSQL regressions for Mock timing and grading."""
import asyncio
import json

import pytest

from app.mock_scoring_engine import WRITING_TASK1_CRITERIA, WRITING_TASK2_CRITERIA
from test_academy_learning_journey import create_actor, journey, request


async def mock_definition(conn, owner):
    course = await conn.fetchval("INSERT INTO courses(slug,title) VALUES('ielts','IELTS') RETURNING id")
    return await conn.fetchval("""INSERT INTO mock_tests(course_id,title,skill,created_by_user_id,publication_state)
        VALUES($1,'Mock invariant fixture','reading',$2,'published') RETURNING id""",course,owner['id'])


async def attempt(conn, student, mock_id, skills, position):
    sections = [{'skill':skill,'position':index} for index,skill in enumerate(skills,1)]
    return await conn.fetchval("""INSERT INTO mock_attempts(user_id,mock_test_id,started_at,deadline_at,
        active_section_position,status,mock_snapshot) VALUES($1,$2,now(),now()+interval '90 minutes',$3,
        'in_progress',$4::jsonb) RETURNING id""",student['id'],mock_id,position,json.dumps({'sections':sections}))


@pytest.mark.asyncio
async def test_current_grade_concurrency_and_partial_publish(journey):
    conn,client=journey
    owner=await create_actor(conn,'Grader','owner')
    learner=await create_actor(conn,'Learner one','student')
    second=await create_actor(conn,'Learner two','student')
    mock_id=await mock_definition(conn,owner)
    one=await attempt(conn,learner,mock_id,['writing'],1)
    two=await attempt(conn,second,mock_id,['writing'],1)
    batch=await conn.fetchval("""INSERT INTO mock_grading_batches(batch_code,scope,section,created_by,
        export_manifest_hash,manifest_json) VALUES('W-SYNTHETIC','owner','writing',$1,repeat('a',64),$2::jsonb)
        RETURNING id""",owner['id'],json.dumps({'entries':[{'attemptId':str(one)},{'attemptId':str(two)}]}))
    await conn.execute("""INSERT INTO mock_section_submissions(attempt_id,skill,status,submitted_at)
        VALUES($1,'writing','awaiting_export',now()),($2,'writing','awaiting_export',now())""",one,two)
    original=await conn.fetchval("""INSERT INTO mock_grading_revisions(attempt_id,section,batch_id,rubric_version,
        status,payload_json,payload_sha256,source_sha256,author_user_id)
        VALUES($1,'writing',$2,'fixture','needs_review','{}',repeat('b',64),repeat('c',64),$3) RETURNING id""",
        one,batch,owner['id'])
    uri=lambda grade,action:f'/api/staff/mocks/grades/{grade}/{action}'
    publish=f'/api/staff/mocks/batches/{batch}/publish'
    criteria={'tasks':{'task1':{'criteria':dict.fromkeys(WRITING_TASK1_CRITERIA,6)},
                       'task2':{'criteria':dict.fromkeys(WRITING_TASK2_CRITERIA,9)}}}
    outsider=await create_actor(conn,'Unassigned teacher','teacher')
    await request(client,outsider,'POST',uri(original,'revise'),403,json=criteria)
    from app.security import SESSION_COOKIE, issue_token
    headers={'origin':'https://journey.test','cookie':SESSION_COOKIE+'='+issue_token(owner)}
    results=await asyncio.gather(*[client.post(uri(original,'revise'),headers=headers,json=criteria) for _ in range(2)])
    assert sorted(result.status_code for result in results)==[200,409]
    winner=next(result.json() for result in results if result.status_code==200)
    assert winner['calculatedBand']==8
    revised=winner['revisionId']
    await request(client,owner,'POST',uri(original,'approve'),409,json={})
    await request(client,owner,'POST',uri(revised,'approve'),json={})
    await request(client,owner,'POST',publish,409,json={'expectedRevisionIds':[str(original)]})
    summary=await request(client,owner,'POST',publish,json={'expectedRevisionIds':[revised]})
    assert summary['publishedCount']==1 and summary['expectedCount']==2 and summary['missingCount']==1
    assert await conn.fetchval('SELECT status FROM mock_grading_batches WHERE id=$1',batch)=='partially_published'
    await request(client,owner,'POST',uri(revised,'revise'),400,json=criteria)
    corrected=await request(client,owner,'POST',uri(revised,'revise'),
                            json={**criteria,'correctionReason':'Criterion updated after review.'})
    assert await conn.fetchval("SELECT status='published' AND NOT is_current FROM mock_grading_revisions WHERE id=$1",
                               revised)
    assert await conn.fetchval("SELECT count(*) FROM mock_grading_revisions WHERE attempt_id=$1 AND is_current",one)==1
    await request(client,owner,'POST',uri(corrected['revisionId'],'approve'),json={})
    await request(client,owner,'POST',publish,409,json={'expectedRevisionIds':[revised]})
    await request(client,owner,'POST',publish,json={'expectedRevisionIds':[corrected['revisionId']]})
    assert await conn.fetchval("SELECT count(*) FROM mock_grading_revisions WHERE attempt_id=$1 AND published_at IS NOT NULL",one)==2


@pytest.mark.asyncio
async def test_mock_speaking_expiry_reconciles_partial_recording(journey):
    conn,client=journey
    owner=await create_actor(conn,'Mock author','owner')
    learner=await create_actor(conn,'Mock learner','student')
    mock_id=await mock_definition(conn,owner)
    aid=await attempt(conn,learner,mock_id,['speaking'],1)
    await conn.execute("""INSERT INTO mock_section_submissions(attempt_id,skill,status,started_at,deadline_at)
        VALUES($1,'speaking','in_progress',now()-interval '30 minutes',now()-interval '60 seconds')""",aid)
    await conn.execute("""INSERT INTO mock_speaking_audio(attempt_id,part,object_key,codec,bytes,duration_ms,sha256,capture_status)
        VALUES($1,'P1','mock/fixture.webm','webm',100,9000,repeat('a',64),'incomplete')""",aid)
    endpoint=f'/api/mocks/attempts/{aid}/sections/speaking/submit'
    result=await request(client,learner,'POST',endpoint,json={})
    assert result['status']=='incomplete' and result['allSectionsSubmitted']
    assert (await request(client,learner,'POST',endpoint,json={}))['idempotent']
    assert await conn.fetchval('SELECT status FROM mock_attempts WHERE id=$1',aid)=='awaiting_grading'
    assert await conn.fetchval('SELECT count(*) FROM mock_speaking_audio WHERE attempt_id=$1',aid)==1


@pytest.mark.asyncio
async def test_mock_early_submit_caps_the_next_section(journey):
    conn,client=journey
    owner=await create_actor(conn,'Schedule author','owner')
    learner=await create_actor(conn,'Schedule learner','student')
    mock_id=await mock_definition(conn,owner)
    listening={'audioUrl':'/api/resources/listening/fixture.mp3',
               'questions':[{'id':str(n),'order':n,'type':'short_answer',
                             'questionText':'Name the place.','correctAnswer':'station'} for n in range(1,41)]}
    version=await conn.fetchval("""INSERT INTO content_versions(module,content_type,source_ref,title,track,
        version_no,status,publication_state,content_snapshot,created_by_user_id,content_hash,semantic_hash,answer_key_hash)
        VALUES('mock','listening','clock-fixture','Clock fixture','academic',1,'published','published',$1::jsonb,$2,repeat('a',64),repeat('b',64),repeat('c',64))
        RETURNING id""",json.dumps(listening),owner['id'])
    aid=await attempt(conn,learner,mock_id,['listening','reading'],1)
    await conn.execute("""INSERT INTO mock_section_submissions(attempt_id,skill,started_at,deadline_at,content_version_id)
        VALUES($1,'listening',now()-interval '1 minute',now()+interval '29 minutes',$2),
              ($1,'reading',now()+interval '29 minutes',now()+interval '89 minutes',NULL)""",aid,version)
    path=f'/api/mocks/attempts/{aid}/sections/listening/submit'
    response=await request(client,learner,'POST',path,json={'answers':{'1':'station'}})
    dates=response['nextSectionWindow']
    assert response['rawScore']==1
    assert dates['startsAt']<dates['deadlineAt']
    actual=await conn.fetchrow("""SELECT started_at,deadline_at FROM mock_section_submissions
        WHERE attempt_id=$1 AND skill='reading'""",aid)
    assert (actual['deadline_at']-actual['started_at']).total_seconds()==3600
    assert (await request(client,learner,'POST',path,json={}))['idempotent']
    assert await conn.fetchval("""SELECT deadline_at FROM mock_section_submissions
        WHERE attempt_id=$1 AND skill='reading'""",aid)==actual['deadline_at']


@pytest.mark.parametrize(('length','reason'),[(12,None),(1680,None),(1680.01,'listening_duration_over_budget'),
                                                (2300,'listening_duration_over_budget'),(None,'unknown_audio_duration')])
def test_mock_listening_budget_includes_review_time(length,reason):
    from app.mock_audio_duration import listening_budget_issue
    issue=listening_budget_issue({'audioDurationSeconds':length},1800)
    assert (issue[0] if issue else None)==reason


@pytest.mark.asyncio
async def test_listening_clone_keeps_source_alternatives_and_pairs(journey):
    from app.mock_existing_sources import source_snapshot
    from app.mock_scoring_engine import grade_mock_section
    from app.step17_listening_work_port import graded

    conn,_=journey
    author=await create_actor(conn,'Package author','owner')
    test_id=await conn.fetchval("""INSERT INTO listening_tests(created_by_user_id,title,audio_type,audio_url,publication_state)
        VALUES($1,'Published package','audio','/api/resources/listening/fixture.mp3','published') RETURNING id""",author['id'])
    questions=[{'number':n,'text':f'Question {n}','key':'tower'} for n in range(1,41)]
    questions[0].update(key='colour',alternatives=['color'],maxWords=1)
    options=['A) Bridge','B) Station','C) Library']
    questions[1].update(key='A',pair=[3],typeCode='mcq_multi',options=options)
    questions[2].update(key='B',pair=[2],typeCode='mcq_multi',options=options)
    package={'collection':'academic','sections':[{}, {}, {}, {}],'questions':questions,
             'audio':{'durationSec':1500}}
    await conn.execute("""INSERT INTO listening_packages(test_id,source_id,payload,audio_object_key,source_hash)
        VALUES($1,'listening-test-1',$2::jsonb,'listening/fixture.mp3',repeat('a',64))""",test_id,json.dumps(package))
    await conn.executemany("""INSERT INTO listening_questions(test_id,"order",type,type_code,question_text,correct_answer,explanation)
        VALUES($1,$2,'short_answer',$3,$4,$5,'Source explanation.')""",
        [(test_id,q['number'],q.get('typeCode','short_answer'),q['text'],q['key']) for q in questions])
    clone=await source_snapshot(conn,'listening',test_id)
    assert clone['questions'][0]['answerConstraint']['max_words']==1
    assert clone['groups'][0]['selectionCount']==2
    assert clone['groups'][0]['options']==options
    for response, total in [({'1':'color','2':'B','3':'A'},3),({'1':'color','2':'B','3':'B'},2),
                            ({'1':'wrong','2':'C','3':'C'},0)]:
        assert sum(item['correct'] for item in graded(package,response))==total
        mapped={q['id']:response.get(str(q['order']),'') for q in clone['questions']}
        assert grade_mock_section('listening',clone['questions'],mapped)['rawScore']==total


@pytest.mark.asyncio
async def test_parallel_exports_have_unique_codes_and_retries_keep_the_manifest(journey):
    from uuid import uuid4
    from app.security import SESSION_COOKIE, issue_token

    conn,client=journey
    owner=await create_actor(conn,'Export owner','owner')
    a=await create_actor(conn,'Export learner A','student')
    b=await create_actor(conn,'Export learner B','student')
    mock_id=await mock_definition(conn,owner)
    one=await attempt(conn,a,mock_id,['writing'],1)
    two=await attempt(conn,b,mock_id,['writing'],1)
    await conn.execute("""INSERT INTO mock_section_submissions(attempt_id,skill,status,submitted_at)
        VALUES($1,'writing','awaiting_export',now()),($2,'writing','awaiting_export',now())""",one,two)
    await conn.execute("""INSERT INTO mock_writing_answers(attempt_id,task_type,prompt_text,content)
        SELECT a,t,'Synthetic question','Synthetic response' FROM unnest($1::uuid[]) a
        CROSS JOIN unnest(ARRAY['task1','task2']) t""",[one,two])
    path='/api/staff/mocks/exports'
    headers={'origin':'https://journey.test','cookie':SESSION_COOKIE+'='+issue_token(owner)}
    payloads=[{'section':'writing','attemptIds':[str(aid)],'requestId':str(uuid4())} for aid in (one,two)]
    results=await asyncio.gather(*(client.post(path,headers=headers,json=body) for body in payloads))
    assert all(r.status_code==200 for r in results), [(r.status_code,r.text) for r in results]
    first,second=(r.json()['batches'][0] for r in results)
    assert first['batchCode']!=second['batchCode']
    duplicate=await request(client,owner,'POST',path,json=payloads[0])
    assert duplicate['idempotent'] and duplicate['batches']==[first]
    await request(client,owner,'POST',path,409,json={**payloads[0],'attemptIds':[str(two)]})
    assert await conn.fetchval('SELECT count(*) FROM mock_grading_batches')==2


@pytest.mark.asyncio
async def test_explicit_section_start_is_locked_and_idempotent(journey):
    conn, client = journey
    owner = await create_actor(conn, 'Explicit timing author', 'owner')
    learner = await create_actor(conn, 'Explicit timing learner', 'student')
    mock_id = await mock_definition(conn, owner)
    aid = await attempt(conn, learner, mock_id, ['listening', 'reading'], 1)
    await conn.execute("""UPDATE mock_attempts SET mock_snapshot =
        mock_snapshot || '{"sectionTiming":"explicit-section-start-v2"}'::jsonb WHERE id=$1""", aid)
    await conn.execute("""INSERT INTO mock_section_submissions(attempt_id,skill,status,deadline_at)
        VALUES($1,'listening','pending_start',NULL),($1,'reading','pending_start',NULL)""", aid)
    prefix = f'/api/mocks/attempts/{aid}/sections'
    await request(client, learner, 'POST', f'{prefix}/reading/start', 409,
                  json={'acceptExamConditions': True})
    await request(client, learner, 'POST', f'{prefix}/listening/start', 400, json={})
    await request(client, learner, 'POST', f'{prefix}/listening/submit', 409, json={})
    first = await request(client, learner, 'POST', f'{prefix}/listening/start',
                          json={'acceptExamConditions': True})
    resumed = await request(client, learner, 'POST', f'{prefix}/listening/start',
                            json={'acceptExamConditions': True})
    assert first['resumed'] is False and resumed['resumed'] is True
    assert resumed['deadlineAt'] == first['deadlineAt']
    assert await conn.fetchval("""SELECT deadline_at IS NULL FROM mock_section_submissions
        WHERE attempt_id=$1 AND skill='reading'""", aid)
    await request(client, learner, 'POST', f'{prefix}/reading/start', 409,
                  json={'acceptExamConditions': True})
