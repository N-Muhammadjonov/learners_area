"""Canonical Listening exam submission. Source: listening-attempt-write.ts.

The attempt's revision-bound question set is used for the score and answer writes.
"""
from __future__ import annotations
import json
import re
from fastapi import APIRouter,Request
from . import main as core
from .step17_mcq_port import live, sequence, staff
from .step17_listening_work_port import graded, normalize as norm
from .listening_draft import listening_draft_hash
from .listening_revision import revision_package,revision_rows
from .listening_runtime import corrected_grade_material
from .listening_exam_clock import deadline_reached,exam_deadline,source_exam_duration

router=APIRouter()

def matches(question, answer):
    if not answer.strip():
        return False
    keys = [question['correct_answer'], *question.get('accepted_answers', [])]
    options = question['options'] if isinstance(question['options'], list) else []
    code = question['type_code'] or ''
    if code.endswith(('choose_two', 'choose_three')):
        size = 2 if code.endswith('choose_two') else 3

        def choices(value):
            return [norm(part) for part in re.split(r'[,;]', value)]

        submitted = choices(answer)
        return (len(submitted) == len(set(submitted)) == size and all(submitted)
                and any(sorted(submitted) == sorted(choices(key)) for key in keys))

    normalized = norm(answer)
    for key in keys:
        expected = norm(key)
        if normalized == expected:
            return True
        if code in ('multiple_choice', 'mcq_single', 'multiple_choice_single') and re.fullmatch('[a-z]', expected):
            index = ord(expected) - ord('a')
            if index < len(options) and normalized == norm(str(options[index])):
                return True
    return False

async def assigned_questions(con,attempt,revision=None):
    rows=[]
    if attempt['content_version_id']:
        rows=await con.fetch('''SELECT * FROM listening_questions WHERE test_id=$1 AND content_version_id=$2 ORDER BY "order"''',attempt['test_id'],attempt['content_version_id'])
    if not rows:rows=await con.fetch('''SELECT * FROM listening_questions WHERE test_id=$1 AND content_version_id IS NULL ORDER BY "order"''',attempt['test_id'])
    if not rows:rows=await con.fetch('''SELECT * FROM listening_questions WHERE test_id=$1 ORDER BY "order"''',attempt['test_id'])
    if revision is None:
        revision=await revision_package(con,attempt)
    return revision_rows(revision,rows) if revision is not None else rows

async def sync_checkpoint(con, attempt, pkg, questions, submitted, verdicts):
    """Project only the committed answers, inside the same transaction as the score."""
    from .step21_listening_authored_reads import submitted_checkpoint
    from .step17_listening_course_port import runtime_source, state_key
    source = pkg['source_id']
    if not runtime_source(str(attempt['test_id']), source):
        return
    values = pkg['checkpoint']
    if isinstance(values, str):
        values = json.loads(values)
    if not isinstance(values, dict):
        return
    try:
        state = json.loads(values.get(state_key(source), '{}'))
    except (TypeError, ValueError):
        return
    if not isinstance(state, dict):
        return
    if pkg['linked_id'] != attempt['id']:
        # Only advance an older completed exam or a practice-only checkpoint.
        # A different active browser draft must remain intact.
        if state.get('attemptStatus') not in (None, 'none', 'submitted'):
            return
        state = {**state, 'attemptKey': str(attempt['id']), 'audioPosition': 0}
    results = [{'q': q['order'], 'user': answer, 'ok': ok}
               for q, answer, ok in zip(questions, submitted, verdicts, strict=True)]
    answers = {str(row['q']): row['user'] for row in results}
    saved = submitted_checkpoint(values, source, state, answers, results)
    await con.execute('''UPDATE listening_authored_checkpoints
        SET values=$1::jsonb,updated_at=NOW(),attempt_id=$4
        WHERE user_id=$2 AND test_id=$3 AND attempt_id IS NOT DISTINCT FROM $5::uuid''',
        json.dumps(saved, ensure_ascii=False), attempt['user_id'], attempt['test_id'],
        attempt['id'], pkg['linked_id'])


@router.post('/api/listening/attempts/{id}/submit')
async def submit(req:Request,id:str):
    aid=core.uuid_value(id)
    if not aid:return core.j({'error':'not_found'},404)
    user=await core.current_user(req,active=True)
    if not user:return core.auth_error()
    body=await core.payload(req)
    submitted=body.get('answers') if isinstance(body,dict) else None
    expected=body.get('expectedDraftHash') if isinstance(body,dict) else None
    if expected is not None and (not isinstance(expected,str) or not re.fullmatch(r'[0-9a-f]{64}',expected)):
        return core.j({'error':'invalid_input'},400)
    if not isinstance(submitted,list) or len(submitted)>200 or any(
        not isinstance(entry,dict) or not core.uuid_value(entry.get('questionId'))
        or not isinstance(entry.get('answer'),str) or len(entry['answer'])>500
        for entry in submitted
    ):
        return core.j({'error':'invalid_input'},400)
    db=await core.pool()
    async with db.acquire() as con:
        test=await con.fetchrow('''SELECT t.id,t.program_ref,t.publication_state,t.publish_at
            FROM listening_attempts a JOIN listening_tests t ON t.id=a.test_id
            WHERE a.id=$1 AND a.user_id=$2 AND NOT EXISTS (
              SELECT 1 FROM activity_events d WHERE d.id=md5('deleted-content:' || t.id::text)::uuid
                AND d.type='CONTENT_DELETED')''',aid,user['id'])
        if not test or (not staff(user) and not live(test)):
            return core.j({'error':'not_found'},404)
        if not await sequence(con,user,test):
            return core.j({'error':'sequence_locked'},403)
        async with con.transaction():
            # Same lock order as authored saves and progress. Resolve the account
            # first in this statement, before taking the attempt row lock.
            attempt=await con.fetchrow('''SELECT * FROM listening_attempts WHERE id=$1
                AND user_id=(SELECT id FROM users WHERE id=$2 FOR UPDATE) FOR UPDATE''',aid,user['id'])
            if not attempt or attempt['test_id']!=test['id']:return core.j({'error':'not_found'},404)
            if attempt['status']=='completed':
                return core.j({'ok':True,'score':attempt['score'],'totalQuestions':attempt['total_questions'],'idempotent':True})
            if attempt['status']!='in_progress':return core.j({'error':'already_submitted'},409)
            pkg=await con.fetchrow('''SELECT p.source_id,p.audio_object_key,p.payload,c.values AS checkpoint,
                       c.attempt_id AS linked_id
                FROM listening_packages p LEFT JOIN listening_authored_checkpoints c
                ON c.test_id=p.test_id AND c.user_id=$2 AND (
                    c.attempt_id IS NULL OR c.attempt_id=$3 OR EXISTS (
                        SELECT 1 FROM listening_attempts prior WHERE prior.id=c.attempt_id
                        AND prior.user_id=c.user_id AND prior.test_id=c.test_id
                        AND prior.status='completed' AND prior.started_at<$4))
                WHERE p.test_id=$1''',attempt['test_id'],user['id'],aid,attempt['started_at'])
            package=pkg['payload'] if pkg else None
            if isinstance(package,str):package=json.loads(package)
            revision=await revision_package(con,attempt)
            questions=await assigned_questions(con,attempt,revision)
            allowed={str(q['id']) for q in questions}
            by={entry['questionId']:entry['answer'] for entry in submitted}
            if len(by)!=len(submitted) or not by.keys()<=allowed:return core.j({'error':'invalid_input'},400)
            source=pkg['source_id'] if pkg else None
            package,questions=corrected_grade_material(source,revision if revision is not None else package,questions)
            duration=source_exam_duration(pkg.get('source_id'),pkg.get('audio_object_key'),package) if pkg else None
            if duration is not None or expected is not None:
                draft=await con.fetchrow('SELECT answers,audio_position,audio_started_at FROM listening_drafts WHERE attempt_id=$1',aid)
                deadline=exam_deadline(draft['audio_started_at'],duration) if draft and duration is not None else None
                saved=draft['answers'] if draft else {}
                if isinstance(saved,str):saved=json.loads(saved)
                if deadline_reached(deadline):
                    by={key:value for key,value in (saved or {}).items() if key in allowed}
                elif expected is not None and expected != listening_draft_hash(saved, draft['audio_position'] if draft else 0):
                    return core.j({'error':'draft_conflict'},409)
            full=graded(package,{str(q['order']):by.get(str(q['id']),'') for q in questions}) if isinstance(package,dict) and isinstance(package.get('questions'),list) and 'questionSchemaVersion' not in package else None
            result={r['number']:r['correct'] for r in full} if full is not None else {}
            question_ids,submitted_answers,verdicts=[],[],[]
            for question in questions:
                answer=by.get(str(question['id']),'')
                number=int(question['order'])
                verdict=result[number] if number in result else matches(question,answer)
                question_ids.append(question['id'])
                submitted_answers.append(answer)
                verdicts.append(bool(verdict))
            if question_ids:
                await con.execute('''INSERT INTO listening_answers(attempt_id,question_id,user_answer,is_correct)
                    SELECT $1,answer.question_id,answer.value,answer.verdict
                    FROM unnest($2::uuid[],$3::text[],$4::boolean[]) AS answer(question_id,value,verdict)''',
                    aid,question_ids,submitted_answers,verdicts)
            if pkg and pkg['checkpoint'] is not None and len(questions) == 40:
                await sync_checkpoint(con, attempt, pkg, questions, submitted_answers, verdicts)
            score=sum(verdicts)
            await con.execute('''UPDATE listening_attempts SET status='completed',score=$2,total_questions=$3,submitted_at=NOW() WHERE id=$1''',aid,score,len(questions))
            await con.execute('''INSERT INTO activity_events(user_id,type,payload) VALUES($1,'LISTENING_ATTEMPT_COMPLETED',$2::jsonb)''',user['id'],json.dumps({'attemptId':id,'score':score,'totalQuestions':len(questions)}))
            if questions and all(by.get(str(q['id']),'').strip() for q in questions):
                from .coin_rewards import award_coin
                identity=source or str(attempt['test_id'])
                await award_coin(con,user['id'],f"listening:{identity}:exam",module='listening',activity_type='exam',
                                 parent_content_id=str(attempt['test_id']),exercise_id='exam',evidence_id=str(aid))
            await con.execute('''UPDATE users SET last_meaningful_activity_at=GREATEST(last_meaningful_activity_at,NOW()) WHERE id=$1''',user['id'])
    return core.j({'ok':True,'score':score,'totalQuestions':len(questions)})

def install(app):app.include_router(router)
