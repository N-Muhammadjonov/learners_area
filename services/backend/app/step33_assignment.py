"""Assignment orchestrator and RIWI free-form evaluator port."""
from __future__ import annotations
import json,re,math
import asyncpg
from fastapi import APIRouter,Request
from . import main as core
from .step31_learning_production import _language
from .step31_riwi_text import analyse,LINK
from . import step31_coach as coach
from .rate_limit import evaluation_limit
from .riwi_assessment_contracts import canonical_writing_subtype
from .writing_prompt_snapshot import attempt_prompt
router=APIRouter()

WRITING_REASON='The assignment is linked to a writing prompt, so the writing rubric applies.'
FREE_REASON='No task type is attached to this assignment, so it is evaluated as a free-form response.'

UNSPECIFIED = object()

async def save_response(db,assignment_id,user_id,content,expected_response=UNSPECIFIED,expected_version=UNSPECIFIED):
    # Responses have no (assignment_id,user_id) unique constraint. Keep each
    # revision as its own source so classmates and changed answers cannot share
    # the assignment parent's cached evaluation. Serialize exact retries for one
    # learner without holding a transaction open during model evaluation.
    async with db.acquire() as con:
        async with con.transaction():
            await con.fetchrow('SELECT id FROM users WHERE id=$1 FOR UPDATE',user_id)
            if expected_version is not UNSPECIFIED:
                version=await con.fetchrow('SELECT content_version_id FROM assignments WHERE id=$1 FOR SHARE',assignment_id)
                if not version or version['content_version_id']!=expected_version:return None
            prior=await con.fetchrow('''SELECT id,content FROM assignment_responses
                WHERE assignment_id=$1 AND user_id=$2 ORDER BY created_at DESC,id DESC LIMIT 1''',assignment_id,user_id)
            if prior and prior['content']==content:return prior['id']
            if expected_response is not UNSPECIFIED and expected_response!=(prior['id'] if prior else None):
                return None
            row=await con.fetchrow('''INSERT INTO assignment_responses(assignment_id,user_id,content)
                VALUES($1,$2,$3) RETURNING id''',assignment_id,user_id,content)
            return row['id']

def aval(title,description,studentResponse):
    a=analyse(studentResponse);w=a['wordCount'];p=[x for x in re.split(r'\n{2,}',studentResponse) if x.strip()]
    links=[x for x in LINK if re.search(r'\b'+re.escape(x)+r'\b',a['lower'])]
    s=[];weak=[];actions=[]
    issues=[{**i,'excerpt':i.get('excerpt') or None} for i in a['issues'][:8]]
    short=w<80
    if short:
        weak.append(f'The response is {w} words; assignments here expect roughly 80+.')
        actions.append('Expand each point with a reason and one concrete example.')
        issues.append({'category':'WRITING_LENGTH','message':f'Short response: {w} words.','severity':'high' if w<30 else 'medium','suggestion':'Aim for a developed answer rather than a list of headings.'})
    else:s.append(f'Developed response ({w} words).')
    if len(p)>1:s.append(f'{len(p)} paragraphs — the response is structured.')
    elif w>120:weak.append('One long block of text — split it into paragraphs.')
    if not links:weak.append('No cohesive devices — the reader has to infer the connection between points.')
    else:s.append(f'Uses {len(links)} distinct cohesive device(s).')
    repeated=next(iter(a['topRepeatedContentWords']),None)
    if repeated and repeated['count']>=6:weak.append(f'"{repeated["word"]}" repeated {repeated["count"]} times.')
    high=sum(x['severity']=='high' for x in a['issues'])
    if high:weak.append(f'{high} grammatical error pattern(s) detected.')
    verdict='needs_correction' if short or any(i['severity']=='high' for i in issues) else 'mostly_correct' if issues else 'correct'
    labels={'correct':'Correct','mostly_correct':'Mostly correct','needs_correction':'Needs correction'}
    criteria=[{'key':'verdict','label':labels[verdict],'band':None,'note':'RIWI reports measured facts for this assignment type, not a band score.'},
       {'key':'development','label':'Development','band':None,'note':f'{w} words in {len(p)} paragraph(s).'},
       {'key':'cohesion','label':'Cohesion','band':None,'note':f'{len(links)} distinct cohesive device(s).'}]
    if description is None:actions.append('This assignment has no description — ask your teacher what the expected output is.')
    return {'overallEstimate':None,'confidence':math.floor(min(.7,.3+w/400)*100+.5)/100,'criteria':criteria,'strengths':s[:5],
       'weaknesses':weak[:5],'issues':issues[:8],'nextActions':actions[:4] if actions else ['Re-read your response once and cut anything that does not answer the assignment.'],
       'recommendedExercises':[{'kind':'writing','label':'Practice task','href':'/app/writing','reason':'Structured writing practice feeds the same weakness tracking as this assignment.'}],
       'verdict':verdict}

async def completed(assignment_id,subject):
    db=await core.pool()
    async with db.acquire() as con:
        async with con.transaction():
            await _complete(con,assignment_id,subject)


async def _complete(con,assignment_id,subject):
    # Serialize sibling completions within this assignment. The following
    # parent update then sees all previously committed target changes.
    await con.execute("""WITH parent AS (
                SELECT id FROM assignments WHERE id=$1 FOR NO KEY UPDATE
            )
            UPDATE assignment_targets t
            SET status='completed',completed_at=COALESCE(t.completed_at,now()),updated_at=now()
            FROM parent p WHERE t.assignment_id=p.id AND t.student_user_id=$2
              AND (t.status<>'completed' OR t.completed_at IS NULL)""",assignment_id,subject)
    # The legacy parent status describes the whole assignment, not one
    # target. Do not mark a multi-student assignment complete until every
    # authoritative target row is complete.
    await con.execute("""UPDATE assignments a SET status='completed',updated_at=now()
      WHERE a.id=$1 AND a.status<>'completed' AND NOT EXISTS(SELECT 1 FROM assignment_targets t WHERE t.assignment_id=a.id AND t.status<>'completed')""",assignment_id)

class AssignmentChanged(Exception):
    pass


async def evaluate_assignment(assignment, subject, target_id, kind, source, params, language):
    """Keep provider I/O outside locks. Commit grades and progress together."""
    aid=assignment['id']
    writing=kind=='writing'
    source_type='writing_submission' if writing else 'assignment_response'

    async def finalize(con):
        # Match save_response lock order. Re-read after waiting for a concurrent save.
        current=await con.fetchrow("""WITH actor AS MATERIALIZED (
                SELECT id FROM users WHERE id=$1 FOR UPDATE
            )
            SELECT a.* FROM actor CROSS JOIN assignments a WHERE a.id=$2 FOR NO KEY UPDATE OF a""",
            subject,aid)
        fields=('title','description','instructions','module','content_type','source_ref',
                'content_version_id','related_writing_prompt_id','target_user_id','created_by_user_id')
        if not current or any(current[key]!=assignment[key] for key in fields):
            raise AssignmentChanged
        # The second snapshot sees any save that held the learner lock above.
        # A removed target must not silently become a legacy assignment.
        eligibility="""WITH selected AS (
                SELECT id FROM assignment_targets WHERE assignment_id=$1 AND student_user_id=$2 FOR UPDATE
            )
            SELECT CASE WHEN $3::uuid IS NULL THEN NOT EXISTS (
                SELECT 1 FROM assignment_targets WHERE assignment_id=$1
            ) ELSE EXISTS (SELECT 1 FROM selected WHERE id=$3) END AS eligible, """
        if writing:
            check=await con.fetchrow(eligibility+"""(
                SELECT id=$4 AND content=$5 FROM writing_submissions WHERE user_id=$2
                  AND prompt_id=$6 AND status<>'draft' AND submitted_at >= $7
                  AND ($8::uuid IS NULL OR content_version_id=$8)
                ORDER BY submitted_at DESC,id DESC LIMIT 1 FOR SHARE) AS latest""",
                aid,subject,target_id,source,params['content'],current['related_writing_prompt_id'],
                current['created_at'],current['content_version_id'])
        else:
            check=await con.fetchrow(eligibility+"""(
                SELECT id=$4 AND content=$5 FROM assignment_responses WHERE assignment_id=$1
                AND user_id=$2 ORDER BY created_at DESC,id DESC LIMIT 1 FOR SHARE) AS latest""",
                aid,subject,target_id,source,params['studentResponse'])
        if not check['eligible'] or not check['latest']:
            raise AssignmentChanged
        await _complete(con,aid,subject)

    try:
        return await coach.evaluate(subject,kind,source_type,source,params,language,on_grade=finalize)
    except AssignmentChanged:
        return {'ok':False,'error':'assignment_revision_changed','status':409}
    except asyncpg.PostgresError:
        return {'ok':False,'error':'assignment_save_unavailable','status':503}


@router.post('/api/assignments/{id}/evaluate')
async def assignment_evaluate(req:Request,id:str):
    aid=core.uuid_value(id)
    if not aid:return core.j({'error':'not_found'},404)
    user=await core.current_user(req,active=True)
    if not user:return core.j({'error':'unauthenticated'},401)
    limited=await evaluation_limit(user['id'],lightweight=False)
    if limited is not None:return limited
    db=await core.pool()
    async with db.acquire() as con:
        assignment=await con.fetchrow('SELECT * FROM assignments WHERE id=$1',aid)
        if not assignment:return core.j({'error':'not_found'},404)
        targets=await con.fetch('SELECT id,student_user_id FROM assignment_targets WHERE assignment_id=$1',aid)
        is_target=user['role']=='student' and (any(x['student_user_id']==user['id'] for x in targets) if targets else user['id']==assignment['target_user_id'])
        subject=user['id'] if is_target else assignment['target_user_id']
        is_manager=user['role']=='owner' or (user['role']=='teacher' and user['id']==assignment['created_by_user_id'])
        if is_manager and user['role']=='teacher':
            visible=await con.fetchval("""SELECT EXISTS(SELECT 1 FROM users u JOIN teacher_student_links l
              ON l.student_user_id=u.id WHERE u.id=$1 AND u.role='student' AND u.account_status='active' AND l.teacher_user_id=$2)""",subject,user['id'])
            is_manager=bool(visible)
    if not is_target and not is_manager:return core.j({'error':'forbidden'},403)
    target_id=next((t['id'] for t in targets if t['student_user_id']==subject),None)
    if targets and target_id is None:return core.j({'error':'forbidden'},403)
    body=await core.payload(req)
    if body is None:body={}
    if not isinstance(body,dict) or set(body)-{'response','expectedResponseId','expectedContentVersionId'} or ('response' in body and (not isinstance(body['response'],str) or not 20<=len(body['response'])<=20000)):
        return core.j({'error':'invalid_input'},400)
    expected = {}
    for field, argument in [('expectedResponseId','expected_response'),('expectedContentVersionId','expected_version')]:
        if field in body:
            value = core.uuid_value(body[field]) if body[field] is not None else None
            if body[field] is not None and value is None:return core.j({'error':'invalid_input'},400)
            expected[argument] = value
    response=body.get('response')
    if 'expected_version' in expected and expected['expected_version'] != assignment['content_version_id']:
        return core.j({'error':'assignment_revision_changed'},409)
    if assignment['related_writing_prompt_id']:
        async with db.acquire() as con:
            submission=await con.fetchrow('''SELECT s.* FROM writing_submissions s
                 WHERE s.user_id=$1 AND s.prompt_id=$2 AND s.status<>'draft'
                   AND s.submitted_at >= $3
                   AND ($4::uuid IS NULL OR s.content_version_id=$4)
                 ORDER BY s.submitted_at DESC,s.id DESC LIMIT 1''',
                 subject,assignment['related_writing_prompt_id'],assignment['created_at'],assignment['content_version_id'])
            if not submission:return core.j({'error':'no_submission','reason':WRITING_REASON},409)
            if not (submission['content'] or '').strip():return core.j({'error':'submission_not_written'},409)
            prompt=await attempt_prompt(con,submission)
            if not prompt['prompt']:return core.j({'error':'historical_prompt_unavailable'},409)
        outcome=await evaluate_assignment(assignment,subject,target_id,'writing',submission['id'],
            {'taskType':prompt['task_type'],'prompt':prompt['prompt'],'content':submission['content'],'targetWordCount':prompt['target_word_count'],'writingSubtype':canonical_writing_subtype(prompt)},_language(req))
        if not outcome['ok']:return core.j({'error':outcome['error']},outcome.get('status',502))
        return core.j({'ok':True,'dispatchedTo':'writing','evaluationId':outcome['evaluation']['id'],'checkedBy':'RIWI','reason':WRITING_REASON})
    if not response:return core.j({'error':'response_required'},400)
    if not is_target:return core.j({'error':'student_response_required'},400)
    response_id=await save_response(db,aid,user['id'],response,**expected)
    if response_id is None:return core.j({'error':'assignment_revision_changed'},409)
    outcome=await evaluate_assignment(assignment,subject,target_id,'assignment',response_id,
         {'title':assignment['title'],'description':assignment['description'],'studentResponse':response},_language(req))
    if not outcome['ok']:return core.j({'error':outcome['error']},outcome.get('status',502))
    return core.j({'ok':True,'dispatchedTo':'free_form','evaluationId':outcome['evaluation']['id'],
       'checkedBy':'RIWI','verdict':outcome['evaluation']['verdict'],'reason':FREE_REASON})

def install(app):app.include_router(router)
