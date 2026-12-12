"""Upload abort/sweep and speaking-recording claim/discard transitions.
Ported from data/uploads.ts, speaking/attempts/[id] route.ts.
"""
from __future__ import annotations
from fastapi import APIRouter,Request
from . import main as core
from .step19_storage import delete_object, read_object
from .speaking_duration import DecoderUnavailable, measure_recording
router=APIRouter()

@router.delete('/api/uploads/{id}')
async def abort_upload(req:Request,id:str):
    if not core.uuid_value(id):return core.j({'error':'not_found'},404)
    user=await core.current_user(req,active=True)
    if not user:return core.auth_error()
    db=await core.pool()
    async with db.acquire() as con:
        intent=await con.fetchrow('SELECT id,user_id,status,object_key FROM upload_intents WHERE id=$1',id)
        if not intent or intent['user_id']!=user['id'] or intent['status']=='attached':return core.j({'error':'cannot_abort'},409)
        claimed=await con.fetchval('''UPDATE upload_intents SET status='aborted' WHERE id=$1
          AND status IN ('pending','finalized','aborted') RETURNING id''',id)
        if not claimed:return core.j({'error':'cannot_abort'},409)
        try:await delete_object(intent['object_key'])
        except Exception:pass # Original logs but returns successful abort.
        return core.j({'ok':True})

@router.post('/api/admin/uploads/cleanup')
async def cleanup_uploads(req:Request):
    user=await core.current_user(req,active=True)
    if not user:return core.auth_error()
    if user['role'] not in ('admin','owner'):return core.j({'error':'forbidden'},403)
    db=await core.pool(); removed_intents=0;removed_objects=0
    try:
        async with db.acquire() as con:
            stale=await con.fetch('''SELECT id,object_key FROM upload_intents WHERE status IN ('pending','aborted')
              AND expires_at<NOW() ORDER BY expires_at LIMIT 500''')
            for r in stale:
                claimed=await con.fetchval('''UPDATE upload_intents SET status='aborted' WHERE id=$1
                    AND status IN ('pending','aborted') AND expires_at<NOW() RETURNING id''',r['id'])
                if not claimed:continue
                try:await delete_object(r['object_key'])
                except Exception:continue
                removed_objects+=1
                gone=await con.fetchval("DELETE FROM upload_intents WHERE id=$1 AND status='aborted' RETURNING id",r['id'])
                removed_intents+=1 if gone else 0
        return core.j({'ok':True,'removedIntents':removed_intents,'removedObjects':removed_objects})
    except Exception:return core.j({'error':'cleanup_failed'},500)

@router.delete('/api/speaking/attempts/{id}')
async def delete_attempt(req:Request,id:str):
    if not core.uuid_value(id):return core.j({'error':'not_found'},404)
    user=await core.current_user(req,active=True)
    if not user:return core.auth_error()
    db=await core.pool()
    async with db.acquire() as con:
        attempt=await con.fetchrow('SELECT user_id,status,recording_object_key FROM speaking_attempts WHERE id=$1',id)
        if not attempt:return core.j({'error':'not_found'},404)
        if attempt['user_id']!=user['id']:return core.j({'error':'forbidden'},403)
        if attempt['status']!='recording':return core.j({'error':'attempt_already_submitted'},409)
        async with con.transaction():
            # Submission can win after the preview read. Recheck the state in
            # the mutation before deleting any saved evaluation or media.
            deleted=await con.fetchrow('''DELETE FROM speaking_attempts
              WHERE id=$1 AND user_id=$2 AND status='recording' RETURNING recording_object_key''',id,user['id'])
            if not deleted:return core.j({'error':'attempt_already_submitted'},409)
            # Evaluation source ids are polymorphic: no FK cascade.
            await con.execute("DELETE FROM evaluations WHERE source_type='speaking_attempt' AND source_id=$1 AND user_id=$2",id,user['id'])
    if deleted['recording_object_key']:
        try:await delete_object(deleted['recording_object_key'])
        except Exception:pass
    return core.j({'ok':True})

@router.patch('/api/speaking/attempts/{id}')
async def attach_attempt(req:Request,id:str):
    if not core.uuid_value(id):return core.j({'error':'not_found'},404)
    user=await core.current_user(req,active=True)
    if not user:return core.auth_error()
    body=await core.payload(req)
    upload=body.get('uploadId') if isinstance(body,dict) else None
    upload=core.uuid_value(upload) if isinstance(upload,str) else None
    if not upload:return core.j({'error':'invalid_upload_id'},400)
    db=await core.pool()
    # Authorize the immutable object before reading private bytes. No connection
    # or row lock is held while fetching or decoding the recording.
    async with db.acquire() as con:
        source=await con.fetchrow('''SELECT i.object_key,i.mime_type,i.size
            FROM upload_intents i JOIN speaking_attempts a ON a.id=i.speaking_attempt_id
            WHERE i.id=$1 AND i.user_id=$2 AND a.user_id=$2 AND a.id=$3
              AND i.status='finalized' AND i.used_at IS NULL
              AND i.purpose='speaking_recording' AND a.status='recording' ''',upload,user['id'],id)
    duration=None
    if source:
        try:
            data=await read_object(source['object_key'],0,source['size']-1)
            if not data or len(data)!=source['size']:
                return core.j({'error':'storage_unavailable'},503)
            duration=await measure_recording(data,source['mime_type'])
        except DecoderUnavailable:
            return core.j({'error':'audio_decoder_unavailable'},503)
        if duration is None:return core.j({'error':'invalid_recording'},422)
    async with db.acquire() as con:
        async with con.transaction():
            intent=await con.fetchrow('SELECT * FROM upload_intents WHERE id=$1 FOR UPDATE',upload)
            if not intent or intent['user_id']!=user['id']:return core.j({'error':'upload_not_found'},404)
            if intent['purpose']!='speaking_recording' or str(intent['speaking_attempt_id'])!=id:
                return core.j({'error':'upload_purpose_mismatch'},400)
            attempt=await con.fetchrow('''SELECT user_id,status,recording_object_key
                FROM speaking_attempts WHERE id=$1 FOR UPDATE''',id)
            if not attempt or attempt['user_id']!=user['id']:return core.j({'error':'attempt_not_found'},404)
            if attempt['status']!='recording':return core.j({'error':'attempt_already_submitted'},409)
            state=await con.fetchval('SELECT account_status FROM users WHERE id=$1 FOR UPDATE',user['id'])
            if state!='active':return core.j({'error':'forbidden'},403)
            if (intent['status']=='attached' and intent['used_at'] and
                    attempt['recording_object_key']==intent['object_key']):
                return core.j({'ok':True,'objectKey':intent['object_key']})
            if intent['status']!='finalized' or intent['used_at']:
                return core.j({'error':'upload_not_finalized'},409)
            if not source or any(source[k]!=intent[k] for k in ('object_key','mime_type','size')):
                return core.j({'error':'upload_changed'},409)
            await con.execute("UPDATE upload_intents SET status='attached',used_at=NOW() WHERE id=$1",upload)
            await con.execute("""UPDATE speaking_attempts SET recording_object_key=$2,recording_original_name=$3,
                recording_mime_type=$4,recording_size=$5,recording_duration_ms=$6 WHERE id=$1""",
                id,intent['object_key'],intent['original_name'],intent['mime_type'],intent['size'],duration)
            await con.execute('''UPDATE users SET last_meaningful_activity_at=GREATEST(last_meaningful_activity_at,NOW())
              WHERE id=$1''',user['id'])
            return core.j({'ok':True,'objectKey':intent['object_key']})

def install(app):app.include_router(router)
