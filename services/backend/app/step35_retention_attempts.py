"""Score immutable attempts before taking the short result/rotation write lock."""
from __future__ import annotations
import asyncio, hashlib, json, secrets
from contextlib import nullcontext
from datetime import datetime,timezone,timedelta
from fastapi import APIRouter,Request
from . import main as core
from .step20_retention_transitions_port import RECALL_SECONDS, RETENTION_LEVELS, draft_version, learner_payload,phase,problem
from .step35_retention_scoring import evaluate_recall, VERSION as LEGACY_VERSION, CONTEXT_VERSION as VERSION
router=APIRouter()
class RetentionFault(Exception):
    def __init__(self,code):self.code=code

def now():return datetime.now(timezone.utc)

def utf16len(s):return len(s.encode('utf-16-le'))//2

# A duplicate submit may arrive before the first result is visible. Share
# only work currently in flight in the same loop. A DB lock is still the
# authority across workers. No learner answer is retained after scoring.
_submissions = {}
_TERMINAL = ('completed', 'timed_out')
_LOCK = 'SELECT * FROM retention_attempts WHERE id=$1 AND user_id=$2 FOR UPDATE'


async def _submit_once(db, row, when, recall, expected):
    if row['status'] in _TERMINAL:
        return row, True
    version = draft_version(row)
    expired = phase(row, when) == 'timed_out'
    answer = row['recall_text'] if expired or recall is None else recall
    if answer != row['recall_text'] and expected is not None and expected != version:
        raise RetentionFault('retention_draft_conflict')
    key = (asyncio.get_running_loop(), row['user_id'], row['id'],
           row['retention_text_version_id'], row['evaluator_version'], version,
           expired, hashlib.sha256(answer.encode('utf-8')).digest())
    task = _submissions.get(key)
    duplicate = task is not None
    if not duplicate:
        task = asyncio.create_task(_settle(row, when, recall=answer, expected=expected, pool=db))
        _submissions[key] = task
        task.add_done_callback(lambda done: _submissions.pop(key, None))
    result, replay = await asyncio.shield(task)
    return result, replay or duplicate


async def _settle(row, when, *, recall=None, expected=None, pool=None, con=None):
    """Validate before scoring and recheck the exact snapshot under lock.

    'when' is the server acceptance time. CPU work must not turn a timely
    submission into a timeout. Expired attempts use only the saved draft.
    """
    if row['status'] in _TERMINAL:
        return row, True
    state = phase(row, when)
    if state == 'reading':
        raise RetentionFault('retention_wrong_phase')
    status = 'timed_out' if state == 'timed_out' else 'completed'
    answer = row['recall_text'] or ''
    if status == 'completed' and recall is not None and answer != recall:
        if expected is not None and expected != draft_version(row):
            raise RetentionFault('retention_draft_conflict')
        answer = recall
    if con is not None:
        structure = await con.fetchval(
            'SELECT scoring_structure FROM retention_text_versions WHERE id=$1',
            row['retention_text_version_id'])
    else:
        structure = row['scoring_structure']
    try:
        if isinstance(structure, str):
            structure = json.loads(structure)
        grade = await asyncio.to_thread(evaluate_recall, answer, structure,
                                        version=row['evaluator_version'] or LEGACY_VERSION)
    except (TypeError, KeyError, ValueError):
        grade = None

    async with (pool.acquire() if pool is not None else nullcontext(con)) as writer:
        async with writer.transaction():
            current = await writer.fetchrow(_LOCK, row['id'], row['user_id'])
            if not current:
                raise RetentionFault('retention_attempt_not_found')
            if current['status'] in _TERMINAL:
                return current, True
            if (any(current[k] != row[k] for k in ('retention_text_version_id', 'evaluator_version',
                                                   'read_ends_at', 'write_ends_at'))
                    or (draft_version(current) != draft_version(row) and current['recall_text'] != answer)):
                raise RetentionFault('retention_draft_conflict')
            if grade is not None:
                return await _persist(writer, current, when, status, answer, *grade), False
            # Save a valid draft even when an invalid rubric cannot be scored.
            if status == 'completed' and current['recall_text'] != answer:
                await writer.execute('UPDATE retention_attempts SET recall_text=$2,updated_at=$3 WHERE id=$1',
                                     row['id'], answer, when)
    raise RetentionFault('retention_scoring_failed')


async def finalize(con, row, when, status):
    if status != 'timed_out' or (row['status'] not in _TERMINAL and phase(row, when) != status):
        raise RetentionFault('retention_wrong_phase')
    result, _ = await _settle(row, when, con=con)
    return result


async def _persist(con, row, when, status, answer, score, breakdown):
    updated=await con.fetchrow('''UPDATE retention_attempts SET recall_text=$7,status=$2,score=$3,score_breakdown=$4::jsonb,evaluator_version=$5,
       submitted_at=COALESCE(submitted_at,$6),completed_at=$6,updated_at=$6
       WHERE id=$1 AND status IN ('reading','recall') RETURNING *''',row['id'],status,score,json.dumps(breakdown,ensure_ascii=False),breakdown['evaluatorVersion'],when,answer)
    if not updated:
        result=await con.fetchrow('SELECT * FROM retention_attempts WHERE id=$1',row['id'])
        if not result:raise RetentionFault('retention_attempt_not_found')
        return result
    if not updated['retention_text_id']:raise RetentionFault('retention_scoring_failed')
    await con.execute('''INSERT INTO retention_rotation_completions(user_id,level,cycle_number,retention_text_id,completed_at)
      VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING''',updated['user_id'],updated['level'],updated['rotation_cycle'],updated['retention_text_id'],when)
    await con.execute('''UPDATE retention_rotation_state SET last_completed_text_id=$3,updated_at=$4 WHERE user_id=$1 AND level=$2''',
         updated['user_id'],updated['level'],updated['retention_text_id'],when)
    return updated

async def locked_rotation(con,user,level):
    state=await con.fetchrow('SELECT cycle_number,last_completed_text_id FROM retention_rotation_state WHERE user_id=$1 AND level=$2',user,level)
    cycle=state['cycle_number'] if state else 1
    completed=await con.fetch('''SELECT retention_text_id FROM retention_rotation_completions WHERE user_id=$1 AND level=$2 AND cycle_number=$3''',user,level,cycle)
    return cycle,{r['retention_text_id'] for r in completed},state['last_completed_text_id'] if state else None

async def choose(con,level,cycle,done,last):
    for _ in range(3):
        candidates=await con.fetch('''SELECT id,current_version_id FROM retention_texts WHERE level=$1 AND active=true
          AND current_version_id IS NOT NULL ORDER BY sequence ASC''',level)
        if not candidates:return None
        unseen=[c for c in candidates if c['id'] not in done]
        new_cycle=not unseen
        allowed=unseen or [c for c in candidates if not (len(candidates)>1 and last and c['id']==last)]
        if not allowed:allowed=candidates
        chosen=allowed[secrets.randbelow(len(allowed))]
        locked=await con.fetchrow('SELECT active,current_version_id,internal_label FROM retention_texts WHERE id=$1 FOR SHARE',chosen['id'])
        if locked and locked['active'] and locked['current_version_id']==chosen['current_version_id']:
            return chosen['id'],chosen['current_version_id'],cycle+int(new_cycle),locked['internal_label']
    return None

@router.post('/api/retention/attempts')
async def start(req:Request):
    user=await core.current_user(req,active=True)
    if not user:return core.auth_error()
    body=await core.payload(req)
    level=body.get('level') if isinstance(body,dict) else None
    if not isinstance(level,str) or level not in RETENTION_LEVELS:return problem('retention_invalid_level')
    db=await core.pool()
    try:
        async with db.acquire() as con:
            async with con.transaction():
                await con.execute('SELECT pg_advisory_xact_lock(hashtext($1))','retention.start:'+str(user['id'])+':'+level)
                live=await con.fetchrow('''SELECT * FROM retention_attempts WHERE user_id=$1 AND level=$2
                   AND status IN ('reading','recall') FOR UPDATE LIMIT 1''',user['id'],level)
                timestamp=now()
                if live:
                    if phase(live,timestamp)=='timed_out':
                        outcome='finalized'
                    else:outcome='resumed'
                else:
                    cycle,done,last=await locked_rotation(con,user['id'],level)
                    selected=await choose(con,level,cycle,done,last)
                    if not selected:raise RetentionFault('retention_no_content')
                    text,version,cycle,label=selected
                    start_at=timestamp;read_end=start_at+timedelta(seconds=120);write_end=read_end+timedelta(seconds=RECALL_SECONDS)
                    live=await con.fetchrow('''INSERT INTO retention_attempts(user_id,retention_text_id,retention_text_version_id,
                      retention_label_snapshot,level,rotation_cycle,status,evaluator_version,read_started_at,read_ends_at,write_started_at,write_ends_at,recall_text)
                      VALUES($1,$2,$3,$4,$5,$6,'reading',$7,$8,$9,$9,$10,'') RETURNING *''',
                      user['id'],text,version,label,level,cycle,VERSION,start_at,read_end,write_end)
                    await con.execute('''INSERT INTO retention_rotation_state(user_id,level,cycle_number,updated_at) VALUES($1,$2,$3,$4)
                      ON CONFLICT (user_id,level) DO UPDATE SET cycle_number=GREATEST(retention_rotation_state.cycle_number,excluded.cycle_number),
                      updated_at=excluded.updated_at''',user['id'],level,cycle,now())
                    outcome='created'
            if outcome == 'finalized':
                live = await finalize(con, live, timestamp, 'timed_out')
            payload=await learner_payload(con,live,timestamp)
            if payload is None:raise RetentionFault('retention_attempt_not_found')
        return core.j({'outcome':outcome,**payload})
    except RetentionFault as e:return problem(e.code)
    except Exception:return core.j({'error':'retention_unavailable'},500)

@router.post('/api/retention/attempts/{id}/submit')
async def submit(req:Request,id:str):
    user=await core.current_user(req,active=True)
    if not user:return core.auth_error()
    body=await core.payload(req)
    recall=body.get('recallText') if isinstance(body,dict) else None
    expected=body.get('expectedDraftVersion') if isinstance(body,dict) else None
    if recall is not None and (not isinstance(recall,str) or utf16len(recall)>6000):return problem('retention_invalid_input')
    identifier=core.uuid_value(id)
    if not identifier:return problem('retention_attempt_not_found')
    db = await core.pool()
    try:
        async with db.acquire() as con:
            row = await con.fetchrow('''SELECT a.*, v.scoring_structure
                FROM retention_attempts a LEFT JOIN retention_text_versions v
                  ON v.id=a.retention_text_version_id AND a.status IN ('reading','recall')
                WHERE a.id=$1 AND a.user_id=$2''', identifier, user['id'])
        if not row:
            return problem('retention_attempt_not_found')
        row, idempotent = await _submit_once(db, row, now(), recall, expected)
        # Finalized attempts normally carry their own immutable label.
        if row['retention_label_snapshot'] is None:
            async with db.acquire() as con:
                result = await learner_payload(con, row, now())
        else:
            result = await learner_payload(None, row, now())
        return core.j({'idempotent':idempotent, **result})
    except RetentionFault as e:return problem(e.code)
    except Exception:return core.j({'error':'retention_unavailable'},500)

def install(app):app.include_router(router)
