"""Speaking submission; private recording persists regardless of STT/evaluation availability.
Matches strict submitAttemptSchema (the current source rejects manualTranscript in body).
"""
from __future__ import annotations
import os
from uuid import uuid4
import httpx
from fastapi import APIRouter,Request
from . import main as core
from .db import row_to_dict
from .speaking_workflow_port import ATTEMPT_COLUMNS
from .step19_storage import valid_key,head_object,read_object
from .step31_learning_production import _language
from . import step31_coach as coach
from .rate_limit import evaluation_limit
from .ai_runtime import request_json
from .owner_ai_control_port import status as ai_status
router=APIRouter()

async def transcribe(object_key,mime,duration,language,*,user_id=None):
    def fail(reason,retryable=False):return {'ok':False,'failure':{'reason':reason,'retryable':retryable}}
    selected=(os.getenv('STT_PRIMARY_PROVIDER') or 'none').strip()
    if selected!='openai':return fail('not_configured')
    key=(os.getenv('OPENAI_API_KEY') or '').strip();model=(os.getenv('OPENAI_STT_MODEL') or '').strip()
    if not key or not model:return fail('not_configured')
    if not (await ai_status())['effective']['externalEnabled']:
        return fail('not_configured')
    try:
        # The original first performs a private HEAD, then reads the private bytes.
        if not valid_key(object_key):return fail('provider_error')
        if not await head_object(object_key):return fail('network')
        data=await read_object(object_key,0,24*1024*1024)
        if not data or len(data)>24*1024*1024:return fail('provider_error')
        mime=(mime or '').split(';')[0].strip()
        ext={'audio/webm':'webm','video/webm':'webm','audio/mp4':'mp4','audio/mpeg':'mp3','audio/wav':'wav','audio/x-wav':'wav','audio/ogg':'ogg','audio/flac':'flac'}.get(mime)
        if not ext:return fail('capability_missing')
        status,response=await request_json(user_id,'https://api.openai.com/v1/audio/transcriptions',{'Authorization':f'Bearer {key}'},
             data={'model':model,'response_format':'json','language':language},files={'file':(f'recording.{ext}',data,mime)},timeout=60,max_bytes=100000,with_status=True)
        if status!=200:return fail('auth_failed' if status in (401,403) else 'rate_limited' if status==429 else 'network' if status==0 else 'provider_error',status==0 or status>=500)
        if not isinstance(response,dict):return fail('invalid_response')
        text=response.get('text')
        if not isinstance(text,str) or not text.strip() or len(text)>40000:return fail('invalid_response')
        return {'ok':True,'transcript':text.strip(),'providerId':'openai'}
    except (ValueError,TypeError,KeyError,OSError,httpx.HTTPError):return fail('network',True)

@router.post('/api/speaking/attempts/{id}/submit')
async def speaking_submit(req:Request,id:str):
    aid=core.uuid_value(id)
    if not aid:return core.j({'error':'not_found'},404)
    user=await core.current_user(req,active=True)
    if not user:return core.j({'error':'unauthenticated'},401)
    mode=req.query_params.get('mode')
    practice=mode=='practice'
    retry=mode=='retry'
    b=await core.payload(req)
    if b is None:b={}
    if not isinstance(b,dict) or set(b)-{'durationMs'} or ('durationMs' in b and (type(b['durationMs']) is not int or not 1<=b['durationMs']<=3600000)):
        return core.j({'error':'invalid_input'},400)
    duration=b.get('durationMs')
    if not practice:
        limited=await evaluation_limit(user['id'],lightweight=False)
        if limited is not None:return limited

    db=await core.pool()
    token=None if practice else uuid4()
    async with db.acquire() as con, con.transaction():
        attempt=await con.fetchrow("""SELECT s.*,evaluation_claim_expires_at>clock_timestamp() evaluating
            FROM speaking_attempts s WHERE id=$1 FOR UPDATE""",aid)
        if not attempt:return core.j({'error':'not_found'},404)
        if attempt['user_id']!=user['id']:return core.j({'error':'forbidden'},403)
        if not attempt['recording_object_key']:return core.j({'error':'no_recording'},409)
        if retry:
            if attempt['status'] not in ('submitted','evaluated'):
                return core.j({'error':'not_submitted'},409)
            previous=await con.fetchval("""SELECT id FROM evaluations WHERE user_id=$1
                AND source_type='speaking_attempt' AND source_id=$2""",user['id'],aid)
            if previous:
                return core.j({'ok':True,'evaluated':True,'evaluationId':str(previous),'reused':True})
        elif attempt['status']!='recording':
            return core.j({'error':'attempt_already_submitted'},409)
        if attempt.get('evaluating'):
            return core.j({'error':'evaluation_in_progress'},409)
        updated=await con.fetchrow(f'''UPDATE speaking_attempts
            SET status='submitted',submitted_at=COALESCE(submitted_at,now()),
                recording_duration_ms=COALESCE($2,recording_duration_ms),
                evaluation_claim_token=$3,
                evaluation_claim_expires_at=CASE WHEN $3::uuid IS NOT NULL THEN now()+interval '3 minutes' END,
                evaluation_error=NULL WHERE id=$1 RETURNING {ATTEMPT_COLUMNS}''',
            aid,None if retry else duration,token)
    if practice:
        return core.j({'ok':True,'attempt':row_to_dict(updated),'recordingSaved':True,'evaluated':False})

    failure=None
    evaluation=None
    error=None
    try:
        if not updated['transcript']:
            speech=await transcribe(attempt['recording_object_key'],attempt['recording_mime_type'],
                updated['recordingDurationMs'],'en',user_id=user['id'])
            failure=None if speech['ok'] else speech['failure']
            if speech['ok']:
                async with db.acquire() as con:
                    saved=await con.fetchrow(f'''UPDATE speaking_attempts SET transcript=COALESCE(transcript,$2),
                        transcript_origin=COALESCE(transcript_origin,'stt'),
                        transcript_provider=CASE WHEN transcript IS NULL THEN $3 ELSE transcript_provider END
                        WHERE id=$1 AND evaluation_claim_token=$4 RETURNING {ATTEMPT_COLUMNS}''',
                        aid,speech['transcript'],speech.get('providerId'),token)
                if saved is None:return core.j({'error':'evaluation_in_progress'},409)
                updated=saved
        if updated['transcript']:
            async with db.acquire() as con:
                prompt=await con.fetchval('SELECT prompt_text FROM speaking_prompts WHERE id=$1',attempt['prompt_id']) if attempt['prompt_id'] else None
            result=await coach.evaluate(user['id'],'speaking','speaking_attempt',aid,
                {'part':attempt['part'],'promptText':prompt,'transcript':updated['transcript'],
                 'transcriptOrigin':updated['transcriptOrigin'],'durationMs':updated['recordingDurationMs'],
                 'pronunciationAvailable':False},_language(req))
            if result['ok']:
                ev=result['evaluation']
                evaluation={key:ev[key] for key in ('id','fallbackUsed','overallEstimate','verdict')}
                evaluation['checkedBy']='RIWI'
            else:error=result['error']
    except Exception:
        error='evaluation_unavailable'
    finally:
        async with db.acquire() as con:
            await con.execute("""UPDATE speaking_attempts SET evaluation_claim_token=NULL,evaluation_claim_expires_at=NULL,
                evaluation_error=$3 WHERE id=$1 AND evaluation_claim_token=$2""",
                aid,token,'evaluation_unavailable' if error or failure else None)
    return core.j({'ok':True,'attempt':row_to_dict(updated),'transcriptOrigin':updated['transcriptOrigin'],
        'transcriptionFailure':failure,'evaluationError':error,'recordingSaved':True,
        'evaluated':evaluation is not None,'evaluation':evaluation})


def install(app):app.include_router(router)
