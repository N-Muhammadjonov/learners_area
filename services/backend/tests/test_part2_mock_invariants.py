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
