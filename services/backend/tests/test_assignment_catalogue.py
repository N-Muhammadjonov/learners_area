"""Assignment selection, lifecycle and roster rules on isolated PostgreSQL."""
import pytest

from test_academy_learning_journey import create_actor, journey, request

BASE = '/api/assignments'


async def version(db, module, kind, target, ident, source, state='published', number=1):
    vid = await db.fetchval("""INSERT INTO content_versions(
        module,content_type,source_ref,title,version_no,status,publication_state,target_type,target_id,
        content_snapshot,content_hash,semantic_hash,answer_key_hash)
        VALUES($1,$2,$3,'Practice', $4,'published',$5,$6,$7,'{}'::jsonb,
               repeat('a',64),repeat('b',64),repeat('c',64)) RETURNING id""",
        module,kind,source,number,state,target,ident)
    return dict(module=module,contentType=kind,sourceRef=source,contentVersionId=str(vid),title='Practice')


async def setup(db):
    owner = await create_actor(db, 'School owner', 'owner')
    teacher = await create_actor(db, 'Group teacher', 'teacher')
    student = await create_actor(db, 'Active learner', 'student')
    reading = await db.fetchval("""INSERT INTO reading_passages(title,body_text,is_active,publication_state)
        VALUES('Course passage','Sample text.',true,'published') RETURNING id""")
    ref = await version(db,'reading','passage','reading_passage',reading,'passage')
    ref['targetUserId'] = str(student['id'])
    return owner,teacher,student,reading,ref


@pytest.mark.asyncio
async def test_assignment_catalogue_and_create_share_visibility(journey):
    db,cl = journey
    owner,teacher,student,r,ref = await setup(db)
    peer = await create_actor(db,'Unassigned','student')
    grammar = await db.fetchval("""INSERT INTO grammar_topics(title,explanation,"order")
        VALUES('Grammar','Topic explanation',1) RETURNING id""")
    speech = await db.fetchval("""INSERT INTO speaking_prompts(part,category,prompt_text,is_active)
        VALUES('part1','part1','Describe a place.',true) RETURNING id""")
    pack = await db.fetchval("""INSERT INTO vocabulary_topic_packs(source_ref,slug,label_en,publication_state)
        VALUES('topic-pack','topic-pack','Topic','published') RETURNING id""")
    parent = await db.fetchval("""INSERT INTO retention_texts(level,internal_label,sequence)
        VALUES('A2','A2-099',99) RETURNING id""")
    rev = await db.fetchval("""INSERT INTO retention_text_versions(retention_text_id,version_number,body_text,word_count,scoring_structure)
        VALUES($1,1,'Simple synthetic item.',3,'{}'::jsonb) RETURNING id""",parent)
    await db.execute('UPDATE retention_texts SET current_version_id=$2 WHERE id=$1',parent,rev)
    memory = await version(db,'vocabulary','retention_text','retention_text_version',rev,'memory')
    topic = await version(db,'grammar','topic','grammar_topic',grammar,'topic')
    question = await version(db,'speaking','part1_question','speaking_prompt',speech,'question')
    words = await version(db,'vocabulary','topic_pack','vocabulary_topic_pack',pack,'words')
    mock = await version(db,'mock','reading',None,None,'mock')
    dormant = await version(db,'reading','passage','reading_passage',r,'dormant',state='archived')
    half = await version(db,'reading','passage','reading_passage',None,'incomplete')
    wrong = await version(db,'grammar','topic','reading_passage',r,'mismatched')
    newer = await version(db,'reading','passage','reading_passage',r,'passage',number=2)
    await request(cl,student,'GET',BASE+'/assignable',403)
    await request(cl,peer,'POST',BASE,403,json=ref)
    for staff in [teacher,owner]:
        listed = (await request(cl,staff,'GET',BASE+'/assignable'))['items']
        assert {x['versionId'] for x in listed} == {
            b['contentVersionId'] for b in (newer,topic,question,words,memory)}
    for item in [mock,dormant,half,wrong]:
        await request(cl,owner,'POST',BASE,422,json={**item,'targetUserId':str(student['id'])})
    for item in [ref,topic,question,words,memory]:
        await request(cl,owner,'POST',BASE,201,json={**item,'targetUserId':str(student['id'])})
    assert await db.fetchval('SELECT count(*) FROM assignment_targets') == 5
    assert str(await db.fetchval("SELECT content_version_id FROM assignments WHERE module='reading'"))==ref['contentVersionId']
    await db.execute('UPDATE reading_passages SET is_active=false WHERE id=$1',r)
    await db.execute("UPDATE grammar_topics SET publication_state='archived' WHERE id=$1",grammar)
    await db.execute('UPDATE speaking_prompts SET is_active=false WHERE id=$1',speech)
    await db.execute("UPDATE vocabulary_topic_packs SET publication_state='draft' WHERE id=$1",pack)
    next_rev = await db.fetchval("""INSERT INTO retention_text_versions(retention_text_id,version_number,body_text,word_count,scoring_structure)
        VALUES($1,2,'Changed synthetic item.',3,'{}'::jsonb) RETURNING id""",parent)
    await db.execute('UPDATE retention_texts SET current_version_id=$2 WHERE id=$1',parent,next_rev)
    assert (await request(cl,owner,'GET',BASE+'/assignable'))['items']==[]
    for item in [ref,topic,question,words,memory]:
        await request(cl,owner,'POST',BASE,422,json={**item,'targetUserId':str(student['id'])})
    assert await db.fetchval('SELECT count(*) FROM assignments')==5


@pytest.mark.asyncio
async def test_academy_group_does_not_implicitly_grant_individual_academic_access(journey):
    db,cl = journey
    owner,teacher,student,r,ref = await setup(db)
    other = await create_actor(db,'Other learner','student')
    course = await db.fetchval("INSERT INTO courses(slug,title) VALUES('academic','Academic') RETURNING id")
    group = await db.fetchval("""INSERT INTO academy_groups(course_id,name,branch,capacity,starts_on)
        VALUES($1,'Cohort','North',15,current_date) RETURNING id""",course)
    await db.execute('INSERT INTO academy_group_teachers(group_id,teacher_user_id) VALUES($1,$2)',group,teacher['id'])
    await db.execute("""INSERT INTO academy_group_memberships(group_id,course_id,student_user_id,starts_on,status)
        VALUES($1,$2,$3,current_date,'active')""",group,course,student['id'])
    deny = await request(cl,teacher,'POST',BASE,403,json=ref)
    assert deny['issues'][0]['code']=='assign_forbidden_outside_roster'
    link = await db.fetchval("""INSERT INTO teacher_student_links(teacher_user_id,student_user_id,assigned_by_user_id)
        VALUES($1,$2,$3) RETURNING id""",teacher['id'],student['id'],owner['id'])
    await request(cl,teacher,'POST',BASE,201,json=ref)
    await request(cl,teacher,'POST',BASE,403,json={**ref,'targetUserId':str(other['id'])})
    await db.execute("UPDATE users SET account_status='suspended' WHERE id=$1",student['id'])
    for staff in [teacher,owner]:
        await request(cl,staff,'POST',BASE,403,json=ref)
    await db.execute("UPDATE users SET account_status='active' WHERE id=$1",student['id'])
    await db.execute('DELETE FROM teacher_student_links WHERE id=$1',link)
    await request(cl,teacher,'POST',BASE,403,json=ref)
    assert await db.fetchval('SELECT count(*) FROM assignment_targets')==1


@pytest.mark.asyncio
async def test_catalogue_map_matches_approved_content_writers_and_migrated_tables(journey):
    from app.assignable_content_port import ASSIGNMENT_TARGETS, KNOWN, live_target_sql
    from app.content_capabilities_port import LABELS
    db,_ = journey
    assert set(LABELS) <= set(ASSIGNMENT_TARGETS) <= KNOWN
    assert not any(module == 'mock' for module,_ in ASSIGNMENT_TARGETS)
    for target in sorted(set(ASSIGNMENT_TARGETS.values())):
        query = live_target_sql(target)
        assert query, target
        assert await db.fetch(query,[]) == []
        async with db.transaction():
            assert await db.fetch(query+' FOR SHARE',[]) == []


@pytest.mark.asyncio
async def test_writing_assignment_is_bound_to_the_exact_published_revision(journey):
    from app.browser_staff_academic import ASSIGNMENT_RESPONSE_JOIN, ASSIGNMENT_EVALUATION_JOIN
    db,cl=journey
    owner,teacher,student,_,_=await setup(db)
    prompt=await db.fetchval("""INSERT INTO writing_prompts(task_type,category,prompt,target_word_count,publication_state)
        VALUES('task2','Opinion','Should schools grow food?',250,'published') RETURNING id""")
    await db.execute("INSERT INTO teacher_student_links(teacher_user_id,student_user_id) VALUES($1,$2)",
                     teacher['id'],student['id'])
    ref=await version(db,'writing','task2','writing_prompt',prompt,'essay')
    await db.execute("""UPDATE content_versions SET content_snapshot=jsonb_build_object(
        'taskType','task2','category','Opinion','prompt','Should schools grow food?','targetWordCount',250)
        WHERE id=$1""",ref['contentVersionId'])
    task=await request(cl,teacher,'POST',BASE,201,json={**ref,'targetUserId':str(student['id'])})
    aid=task['assignment']['id']
    assert await db.fetchval('SELECT related_writing_prompt_id FROM assignments WHERE id=$1',aid)==prompt
    legacy=await request(cl,teacher,'POST',BASE,json={'title':'Another essay',
        'targetUserId':str(student['id']),'relatedWritingPromptId':str(prompt)})
    assert str(await db.fetchval('SELECT content_version_id FROM assignments WHERE id=$1',legacy['assignment']['id']))==ref['contentVersionId']
    submit='/api/writing/submissions'
    submission=await request(cl,student,'POST',submit,json={'promptId':str(prompt)})
    sid=submission['id']
    assert str(await db.fetchval('SELECT content_version_id FROM writing_submissions WHERE id=$1',sid))==ref['contentVersionId']
    await request(cl,student,'PATCH',submit+'/'+sid,json={'content':'Schools should grow food because children can learn biology outdoors. For example, school gardens make plant growth easy to observe.'})
    await request(cl,student,'POST',submit+'/'+sid+'/submit')
    eval_url=BASE+'/'+aid+'/evaluate'
    await request(cl,student,'POST',eval_url,409,json={'expectedContentVersionId':None})
    await request(cl,student,'POST',eval_url,json={'expectedContentVersionId':ref['contentVersionId']})
    eval_query=f"""SELECT e.created_at FROM assignments a
        LEFT JOIN assignment_targets t ON t.assignment_id=a.id AND t.student_user_id=$2
        {ASSIGNMENT_RESPONSE_JOIN} {ASSIGNMENT_EVALUATION_JOIN} WHERE a.id=$1"""
    assert await db.fetchval(eval_query,aid,student['id']) is not None
    later=await request(cl,teacher,'POST',BASE,201,json={**ref,'targetUserId':str(student['id'])})
    later_id=later['assignment']['id']
    assert await db.fetchval(eval_query,later_id,student['id']) is None
    revised=await version(db,'writing','task2','writing_prompt',prompt,'essay',number=2)
    # Simulate an imported task pinned to a different revision of this prompt.
    await db.execute("UPDATE assignments SET content_version_id=$1 WHERE id=$2",revised['contentVersionId'],legacy['assignment']['id'])
    await request(cl,student,'POST',BASE+'/'+legacy['assignment']['id']+'/evaluate',409,json={})
    assert await db.fetchval(eval_query,legacy['assignment']['id'],student['id']) is None
    assert await db.fetchval("SELECT count(*) FROM assignment_targets WHERE status='completed'")==1


@pytest.mark.asyncio
async def test_removing_teacher_link_while_assigning_cannot_leave_a_new_target(journey):
    import asyncio
    db, cl = journey
    owner, teacher, student, _, ref = await setup(db)
    await db.execute("""INSERT INTO teacher_student_links(teacher_user_id,student_user_id,assigned_by_user_id)
        VALUES($1,$2,$3)""", teacher['id'], student['id'], owner['id'])
    async with db.transaction():
        await db.execute("DELETE FROM teacher_student_links WHERE teacher_user_id=$1",teacher['id'])
        sending = asyncio.create_task(request(cl,teacher,'POST',BASE,403,json=ref))
        for _ in range(200):
            blocked = await db.fetchval("""SELECT EXISTS(
                SELECT 1 FROM pg_stat_activity WHERE datname=current_database()
                AND pid<>pg_backend_pid() AND pg_backend_pid()=ANY(pg_blocking_pids(pid)))""")
            if blocked or sending.done():
                break
            await asyncio.sleep(.01)
    result = await sending
    assert blocked
    assert result['issues'][0]['code']=='assign_forbidden_outside_roster'
    assert await db.fetchval('SELECT count(*) FROM assignment_targets')==0
    assert await db.fetchval("SELECT count(*) FROM activity_events WHERE type='ASSIGNMENT_CREATED'")==0
