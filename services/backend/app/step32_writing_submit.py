"""Writing submission finalization with persisted RIWI/provider evaluation and event."""
from __future__ import annotations
import json
from uuid import uuid4
from fastapi import APIRouter,Request
from . import main as core
from . import step31_coach as coach
from .step31_learning_production import _language
from .notification_events import notify_writing_review_required
from .rate_limit import evaluation_limit
from .riwi_assessment_contracts import canonical_writing_subtype
from .writing_prompt_snapshot import attempt_prompt
router=APIRouter()

async def save_practice_submission(con, submission_id, user_id):
    async with con.transaction():
        row = await con.fetchrow("""SELECT s.status,s.content,p.task_type,s.prompt_snapshot
            FROM writing_submissions s JOIN writing_prompts p ON p.id=s.prompt_id
            WHERE s.id=$1 AND s.user_id=$2
            AND NOT EXISTS(SELECT 1 FROM writing_exam_paper_entries e WHERE e.submission_id=s.id)
            AND NOT EXISTS(SELECT 1 FROM writing_exam_sessions e WHERE e.submission_id=s.id) FOR UPDATE OF s""", submission_id, user_id)
        if row is None:
            return core.j({"error": "not_found"}, 404)
        if row["status"] != "draft":
            return core.j({"ok": True, "status": row["status"]})
        snapshot = row['prompt_snapshot']
        if isinstance(snapshot,str):snapshot=json.loads(snapshot)
        minimum = snapshot['minimum_word_count'] if snapshot else 250 if row["task_type"] == "task2" else 150
        count = len((row["content"] or "").split())
        if count < minimum:
            return core.j({"error": "too_short", "minimumWords": minimum}, 400)
        await con.execute("""UPDATE writing_submissions
            SET status='submitted',word_count=$3,submitted_at=now(),updated_at=now()
            WHERE id=$1 AND user_id=$2""", submission_id, user_id, count)
        return core.j({"ok": True, "status": "submitted", "evaluationId": None})


@router.post('/api/writing/submissions/{id}/submit')
async def writing_submit(req:Request,id:str):
    sid=core.uuid_value(id)
    if not sid:return core.j({'error':'not_found'},404)
    user=await core.current_user(req,active=True)
    if not user:return core.j({'error':'unauthenticated'},401)
    if req.query_params.get("mode") == "practice":
        db = await core.pool()
        async with db.acquire() as con:
            return await save_practice_submission(con, sid, user["id"])
    limited=await evaluation_limit(user['id'],lightweight=False)
    if limited is not None:return limited
    db=await core.pool()
    token=uuid4()
    async with db.acquire() as con, con.transaction():
        submission=await con.fetchrow('''SELECT s.*,evaluation_claim_expires_at>clock_timestamp() AS evaluating
            FROM writing_submissions s WHERE s.id=$1 AND s.user_id=$2
            AND NOT EXISTS(SELECT 1 FROM writing_exam_paper_entries e WHERE e.submission_id=s.id)
            AND NOT EXISTS(SELECT 1 FROM writing_exam_sessions e WHERE e.submission_id=s.id) FOR UPDATE OF s''',sid,user['id'])
        if not submission:return core.j({'error':'not_found'},404)
        if submission['status']=='evaluated':
            receipt=await con.fetchrow("""SELECT id,fallback_used FROM evaluations WHERE user_id=$1
                AND source_type='writing_submission' AND source_id=$2""",user['id'],sid)
            if receipt:
                return core.j({'ok':True,'evaluationId':str(receipt['id']),'checkedBy':'RIWI','fallbackUsed':receipt['fallback_used']})
            return core.j({'error':'already_submitted'},409)
        if submission['status'] not in ('draft','submitted'):return core.j({'error':'already_submitted'},409)
        if submission.get('evaluating'):
            return core.j({'error':'evaluation_in_progress'},409)
        if len((submission['content'] or '').split())<20:return core.j({'error':'too_short'},400)
        prompt=await attempt_prompt(con,submission)
        if not prompt['prompt']:return core.j({'error':'historical_prompt_unavailable'},409)
        await con.execute("""UPDATE writing_submissions
            SET status='submitted',submitted_at=COALESCE(submitted_at,NOW()),updated_at=NOW(),
                evaluation_claim_token=$3,evaluation_claim_expires_at=NOW()+interval '3 minutes',evaluation_error=NULL
            WHERE id=$1 AND user_id=$2""",sid,user['id'],token)
    try:
        result=await coach.evaluate(user['id'],'writing','writing_submission',sid,
            {'taskType':prompt['task_type'],'prompt':prompt['prompt'],'content':submission['content'],
             'targetWordCount':prompt['target_word_count'],'writingSubtype':canonical_writing_subtype(prompt)},_language(req))
    except Exception:
        result={'ok':False,'error':'evaluation_unavailable'}
    if not result['ok']:
        async with db.acquire() as con:
            await con.execute("""UPDATE writing_submissions SET evaluation_claim_token=NULL,
                evaluation_claim_expires_at=NULL,evaluation_error='evaluation_unavailable'
                WHERE id=$1 AND evaluation_claim_token=$2""",sid,token)
        return core.j({'error':result['error'],'saved':True},502)
    ev=result['evaluation']
    async with db.acquire() as con:
        async with con.transaction():
            transitioned=await con.fetchrow('''UPDATE writing_submissions SET status='evaluated',updated_at=NOW(),evaluation_claim_token=NULL,
                evaluation_claim_expires_at=NULL,evaluation_error=NULL
                WHERE id=$1 AND user_id=$2 AND status='submitted' AND content=$3 AND evaluation_claim_token=$4
                RETURNING id''',sid,user['id'],submission['content'],token)
            if transitioned:
                await con.execute('''INSERT INTO activity_events(user_id,type,payload)
                                 VALUES($1,'WRITING_SUBMITTED',$2::jsonb)''',user['id'],json.dumps({'submissionId':str(sid),'overallBand':ev['overallEstimate'],'evaluatedBy':ev['providerId']}))
                await notify_writing_review_required(con, submission_id=sid, student_id=user['id'])
                from .coin_rewards import award_coin
                await award_coin(con,user['id'],f"writing:{submission['prompt_id']}",module='writing',activity_type='submission',
                                 parent_content_id=str(submission['prompt_id']),exercise_id=str(sid),evidence_id=str(sid))
    return core.j({'ok':True,'evaluationId':ev['id'],'checkedBy':'RIWI','fallbackUsed':ev['fallbackUsed']})

def install(app):app.include_router(router)
