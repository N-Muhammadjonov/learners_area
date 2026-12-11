"""Retention recall autosave and early-reading transition.

The client cannot supply a clock, owner or alternate text ID. This module always
locks the owner-scoped row before changing the server-managed deadline.
"""
from __future__ import annotations
from datetime import datetime,timezone,timedelta
import hashlib
import regex,unicodedata
from fastapi import APIRouter,Request
from . import main as core
from .db import row_to_dict
router=APIRouter()
RETENTION_LEVELS = frozenset(('A2','B1','B2','C1','C2'))
RECALL_SECONDS = 300
STATUS={'retention_no_content':404,'retention_invalid_level':400,'retention_invalid_structure':422,'retention_scoring_failed':500,'retention_attempt_not_found':404,'retention_expired':410,'retention_wrong_phase':409,
        'retention_draft_conflict':409,'retention_invalid_input':400,'retention_unavailable':500}

def problem(code):return core.j({'error':code},STATUS.get(code,500))
def phase(row,now):
    if row['status'] in ('completed','timed_out'):return row['status']
    if now<row['read_ends_at']:return 'reading'
    if now<row['write_ends_at']:return 'recall'
    return 'timed_out'

def iso(t):return t.astimezone(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00','Z') if t else None

def word_count(value):
    value=regex.sub(r'(?<=\d)[,\u00a0\u202f\u2009](?=\d)','',value)
    value=unicodedata.normalize('NFKC',value)
    return len(regex.findall(r"[\p{L}\p{N}]+(?:['\u2019-][\p{L}\p{N}]+)*",value))

def draft_version(record):
    updated=record.get('updated_at')
    content=(updated.isoformat() if updated else '')+'\0'+(record.get('recall_text') or '')
    return hashlib.sha256(content.encode()).hexdigest()

async def learner_payload(con,record,now):
    state=phase(record,now)
    label=record['retention_label_snapshot']
    if label is None and record['retention_text_id']:
        label=await con.fetchval('SELECT internal_label FROM retention_texts WHERE id=$1',record['retention_text_id'])
    obj={'attemptId':str(record['id']),'level':record['level'],'label':label or '',
         'readStartedAt':iso(record['read_started_at']),'readEndsAt':iso(record['read_ends_at']),
         'writeStartedAt':iso(record['write_started_at']),'writeEndsAt':iso(record['write_ends_at']),
         'phase':state,'serverNow':iso(now)}
    if state=='reading':
        if not record['retention_text_version_id']:return None
        source=await con.fetchrow('SELECT body_text,word_count FROM retention_text_versions WHERE id=$1',record['retention_text_version_id'])
        if not source:return None
        spans=await con.fetch('''SELECT id,start_char AS "startChar",end_char AS "endChar",surface_form AS "surfaceForm"
          FROM lexical_occurrences WHERE source_type='retention' AND retention_text_version_id=$1''',record['retention_text_version_id'])
        obj.update(wordCount=source['word_count'],bodyText=source['body_text'],occurrences=[row_to_dict(r) for r in spans])
    elif state=='recall':obj.update(recallDraft=record['recall_text'] or '',draftVersion=draft_version(record))
    else:
        score=record['score'] or 0
        breakdown=record['score_breakdown'] or {'schemaVersion':1,'evaluatorVersion':'','maxScore':100,'score':score,
            'totals':{'captured':0,'partial':0,'missed':0,'contradicted':0,'matchedGroups':0,'totalGroups':0,
                      'mainIdeasRemembered':0,'mainIdeasPossible':0},'claims':[]}
        obj.update(score=score,breakdown=breakdown,evaluatorVersion=record['evaluator_version'] or '',
                   recallWordCount=word_count(record['recall_text'] or ''),submittedAt=iso(record['submitted_at']),completedAt=iso(record['completed_at']))
    return obj

@router.patch('/api/retention/attempts/{id}/draft')
async def draft(req:Request,id:str):
    user=await core.current_user(req,active=True)
    if not user:return core.auth_error()
    body=await core.payload(req)
    value=body.get('recallText') if isinstance(body,dict) else None
    expected=body.get('expectedDraftVersion') if isinstance(body,dict) else None
    if not isinstance(value,str) or len(value.encode('utf-16-le'))//2>6000:return problem('retention_invalid_input')
    db=await core.pool()
    async with db.acquire() as con:
        async with con.transaction():
            row=await con.fetchrow('SELECT * FROM retention_attempts WHERE id=$1 AND user_id=$2 FOR UPDATE',core.uuid_value(id),user['id']) if core.uuid_value(id) else None
            if not row:return problem('retention_attempt_not_found')
            if row['status'] in ('completed','timed_out'):return problem('retention_expired')
            now=datetime.now(timezone.utc)
            if phase(row,now)!='recall':return problem('retention_wrong_phase')
            if value!=(row['recall_text'] or ''):
                if expected is not None and expected!=draft_version(row):return problem('retention_draft_conflict')
                row=await con.fetchrow('UPDATE retention_attempts SET recall_text=$2,updated_at=$3 WHERE id=$1 RETURNING *',row['id'],value,now)
    return core.j({'ok':True,'savedAt':iso(now),'characterCount':len(value.encode('utf-16-le'))//2,
                   'draftVersion':draft_version(row)})

@router.post('/api/retention/attempts/{id}/finish-reading')
async def finish_reading(req:Request,id:str):
    user=await core.current_user(req,active=True)
    if not user:return core.auth_error()
    db=await core.pool()
    async with db.acquire() as con:
        async with con.transaction():
            row=await con.fetchrow('SELECT * FROM retention_attempts WHERE id=$1 AND user_id=$2 FOR UPDATE',core.uuid_value(id),user['id']) if core.uuid_value(id) else None
            if not row:return problem('retention_attempt_not_found')
            now=datetime.now(timezone.utc)
            state=phase(row,now)
            idempotent=True
            if state=='reading':
                next_at=now+timedelta(seconds=RECALL_SECONDS)
                updated=await con.fetchrow('''UPDATE retention_attempts SET read_ends_at=$2,write_started_at=$2,
                   write_ends_at=$3,updated_at=$2 WHERE id=$1 RETURNING *''',row['id'],now,next_at)
                row=updated
                idempotent=False
            elif state=='timed_out' and row['status'] not in ('completed','timed_out'):
                # Reuse the deterministic evaluator under the owner-scoped lock.
                from .step35_retention_attempts import finalize, RetentionFault
                try:
                    async with con.transaction():
                        row=await finalize(con,row,now,'timed_out')
                except RetentionFault as exc:
                    return problem(exc.code)
            obj=await learner_payload(con,row,now)
            if obj is None:return problem('retention_attempt_not_found')
    return core.j({'idempotent':idempotent,**obj})

@router.delete('/api/retention/attempts/{id}')
async def abandon(req:Request,id:str):
    """Discard only the caller's unfinished attempt; never touch finalized history."""
    user=await core.current_user(req,active=True)
    if not user:return core.auth_error()
    identifier=core.uuid_value(id)
    if not identifier:return problem('retention_attempt_not_found')
    try:
        db=await core.pool()
        async with db.acquire() as con:
            async with con.transaction():
                removed=await con.fetchval("""DELETE FROM retention_attempts
                  WHERE id=$1 AND user_id=$2 AND status IN ('reading','recall')
                  RETURNING id""",identifier,user['id'])
        return core.j({'ok':True,'discarded':bool(removed)},
                      headers={'Cache-Control':'private, no-store'})
    except Exception:
        return problem('retention_unavailable')


def install(app):app.include_router(router)
