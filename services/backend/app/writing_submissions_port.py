"""Learner writing submission draft creation & autosave. Source route.ts + attempt-binding."""
from fastapi import APIRouter,Request
import json
import re
from . import main as core
from .lesson_writing_port import is_js_uuid,js_length
from .exam_lifecycle_port import count_essay_words
from .writing_prompt_snapshot import draft_key, freeze_prompt, live_prompt
router=APIRouter()

@router.post('/api/writing/submissions')
async def create_submission(req:Request):
    user=await core.current_user(req,active=True)
    if not user:return core.auth_error()
    b=await core.payload(req)
    if (not isinstance(b,dict) or not is_js_uuid(b.get('promptId',''))
        or set(b)-{'promptId','promptRevision'}
        or ('promptRevision' in b and (not isinstance(b['promptRevision'],str)
            or not re.fullmatch(r'[0-9a-f]{64}',b['promptRevision'])))):
        return core.j({'error':'invalid_input'},400)
    pid = core.uuid_value(b['promptId'])
    db = await core.pool()
    async with db.acquire() as conn, conn.transaction():
        prompt = await live_prompt(conn, pid)
        if prompt is None:
            return core.j({'error':'not_found'},404)
        snapshot = freeze_prompt(prompt)
        version = prompt['version_id']
        key = draft_key(snapshot, version)
        if b.get('promptRevision', key) != key:
            return core.j({'error':'prompt_revision_changed'},409)
        created = await conn.fetchval("""INSERT INTO writing_submissions
            (user_id,prompt_id,content_version_id,prompt_snapshot,practice_draft_key)
            VALUES($1,$2,$3,$4::jsonb,$5)
            ON CONFLICT (user_id,prompt_id,practice_draft_key)
            WHERE status='draft' AND practice_draft_key IS NOT NULL
            DO UPDATE SET practice_draft_key=EXCLUDED.practice_draft_key RETURNING id""",
            user['id'], pid, version, json.dumps(snapshot, ensure_ascii=False), key)
    return core.j({'id':str(created)})


@router.patch('/api/writing/submissions/{id}')
async def update_submission(req:Request,id:str):
    if not is_js_uuid(id):return core.j({'error':'not_found'},404)
    user=await core.current_user(req,active=True)
    if not user:return core.auth_error()
    body=await core.payload(req)
    if not isinstance(body,dict) or not isinstance(body.get('content'),str) or js_length(body['content'])>20000:
        return core.j({'error':'invalid_input'},400)
    db=await core.pool()
    async with db.acquire() as conn:
        updated=await conn.fetchrow('''UPDATE writing_submissions SET content=$3,word_count=$4,updated_at=NOW()
            WHERE id=$1 AND user_id=$2 AND status='draft'
              AND NOT EXISTS(SELECT 1 FROM writing_exam_paper_entries e WHERE e.submission_id=writing_submissions.id)
              AND NOT EXISTS(SELECT 1 FROM writing_exam_sessions e WHERE e.submission_id=writing_submissions.id)
            RETURNING id, word_count''',id,user['id'],body['content'],count_essay_words(body['content']))
    return core.j({'ok':True,'wordCount':updated['word_count']}) if updated else core.j({'error':'not_found_or_locked'},404)


def install(app):app.include_router(router)
