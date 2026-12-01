"""Owner-only DataRetentionService policy (services/retention.ts).

Each work table is fixed in server code. Preview never deletes. Execution is
serialized with a transaction-scoped advisory lock; storage references are
checked before an object is removed, and failed removals stay retryable.
"""
from __future__ import annotations
import calendar, hashlib, hmac, json, os, re
from datetime import datetime,timezone,timedelta
from dataclasses import dataclass
from asyncpg import LockNotAvailableError, QueryCanceledError
from fastapi import APIRouter,Request
from . import main as core
from .step19_storage import delete_object
from .security import secret
router=APIRouter()

OLD_WORK=[('writing_submissions','greatest(t.created_at,t.updated_at,t.submitted_at)',['writing_submission'],'writing'),
 ('reading_attempts','greatest(t.started_at,t.submitted_at)',['reading_attempt'],'reading'),
 ('listening_attempts','greatest(t.started_at,t.submitted_at)',['listening_attempt'],'listening'),
 ('grammar_attempts','t.attempted_at',['grammar_attempt'],'grammar'),
 ('vocabulary_usages','t.created_at',['vocabulary_usage'],'vocabulary'),
 ('assignment_responses','greatest(t.created_at,t.updated_at)',['assignment','assignment_response'],'assignments'),
 ('typing_runs','t.created_at',[],'typing'),
 ('mock_attempts','greatest(t.started_at,t.finished_at)',['mock_attempt'],'mocks'),
 ('speaking_attempts','greatest(t.created_at,t.submitted_at)',['speaking_attempt'],'speaking')]
ACTIVITY_SOURCES=[('user_vocabulary','greatest(a.created_at,a.last_reviewed_at)','true'),
 ('vocab_point_events','a.created_at',"a.kind in ('new_word','revision','game_answer','sentence')"),
 ('activity_events','a.created_at',"a.type = 'VOCAB_GAME_PRACTICED'"),
 ('vocabulary_usages','a.created_at','length(trim(a.sentence)) > 0'),
 ('reading_attempts','a.submitted_at',"a.status = 'completed'"),
 ('listening_attempts','a.submitted_at',"a.status = 'completed'"),
 ('listening_mcq_sessions','a.updated_at',"a.stage <> 'listen'"),
 ('writing_submissions','greatest(a.submitted_at,a.updated_at)','length(trim(a.content)) > 0'),
 ('typing_runs','a.created_at','a.typed_chars > 0'),
 ('upload_intents','greatest(a.finalized_at,a.used_at)',"a.purpose = 'speaking_recording' and a.status in ('finalized', 'attached')"),
 ('speaking_attempts','a.submitted_at','a.submitted_at is not null'),
 ('grammar_attempts','a.attempted_at','true'),
 ('assignment_responses','a.updated_at','length(trim(a.content)) > 0'),
 ('lesson_progress','a.completed_at',"a.state = 'completed'"),
 ('video_lesson_progress','a.updated_at',"a.watched_seconds > 0 or coalesce(a.answers, '{}'::jsonb) <> '{}'::jsonb or length(trim(coalesce(a.response_text, '') || coalesce(a.summary_text, ''))) > 0"),
 ('live_class_attendance','a.joined_at','true'),
 ('mock_attempts','a.finished_at','a.finished_at is not null')]

def config():
    def num(key,fallback):
        raw=os.getenv(key)
        if not raw:return fallback
        m=re.match(r'^\s*([+-]?\d+)',raw)
        return int(m.group(1)) if m and int(m.group(1))>0 else fallback
    return {'inactiveStudentMonths':num('RETENTION_INACTIVE_STUDENT_MONTHS',6),
       'rawEventMonths':num('RETENTION_RAW_EVENT_MONTHS',2),
       'structuredResultMonths':num('RETENTION_STRUCTURED_MONTHS',18),
       'auditMonths':num('RETENTION_AUDIT_MONTHS',18),
       'generatedExportDays':num('RETENTION_EXPORT_DAYS',7),
       'batchSize':min(5000,num('RETENTION_BATCH_SIZE',500))}

def months_ago(months,now):
    month=now.year*12+(now.month-1)-months
    year,m=divmod(month,12)
    return now.replace(year=year,month=m+1,day=min(now.day,calendar.monthrange(year,m+1)[1]))

REFERENCES='''SELECT count(*)::int FROM (
 SELECT id FROM upload_intents WHERE object_key=$1 AND status='attached' AND
 (purpose<>'speaking_recording' OR speaking_attempt_id IS DISTINCT FROM $2::uuid OR greatest(created_at,finalized_at,used_at)>=$3)
 UNION ALL SELECT id FROM speaking_attempts WHERE recording_object_key=$1 AND id IS DISTINCT FROM $2::uuid
 UNION ALL SELECT id FROM speaking_materials WHERE primary_object_key=$1
 UNION ALL SELECT id FROM material_blocks WHERE object_key=$1
 UNION ALL SELECT id FROM resource_blocks WHERE object_key=$1
) refs'''

def work_filter(table,column,protected):
    veto=(" AND NOT EXISTS (SELECT 1 FROM evaluations e WHERE e.source_type IN ("+
       ','.join("'"+name+"'" for name in protected)+") AND e.source_id=t.id)") if protected else ''
    if table=='assignment_responses':
        # Historical evaluations used the parent assignment as their source.
        # Retain that learner's response while its legacy evaluation exists.
        veto+=" AND NOT EXISTS (SELECT 1 FROM evaluations e WHERE e.source_type='assignment' AND e.source_id=t.assignment_id AND e.user_id=t.user_id)"
    if table=='speaking_attempts':
        veto+=''' AND t.recording_object_key IS NULL AND NOT EXISTS(
          SELECT 1 FROM upload_intents u WHERE u.speaking_attempt_id=t.id AND u.purpose='speaking_recording'
          AND ((u.status IN ('finalized','attached') AND greatest(u.created_at,u.finalized_at,u.used_at)>=$1)
               OR (u.status='pending' AND u.expires_at>=$2)))'''
    return f'{column}<$1'+veto


AUDIT_FILTER = """t.created_at<$1 AND
      (t.action IS DISTINCT FROM 'ai.control.set' OR t.id IS DISTINCT FROM (
        SELECT id FROM audit_log WHERE action='ai.control.set' ORDER BY created_at DESC,id DESC LIMIT 1
      ))"""
RECORDING_FILTER = """greatest(t.created_at,t.submitted_at)<$1 AND t.recording_object_key IS NOT NULL
  AND NOT EXISTS(SELECT 1 FROM upload_intents u WHERE u.speaking_attempt_id=t.id
  AND u.object_key=t.recording_object_key AND u.purpose='speaking_recording'
  AND greatest(u.created_at,u.finalized_at,u.used_at)>=$1)"""
APPLICANT_FILTER = 't.decided_at<$1 AND (t.message IS NOT NULL OR t.decision_note IS NOT NULL)'
ACTIVITY_VETO = ' OR '.join(
    f'EXISTS(SELECT 1 FROM {table} a WHERE a.user_id=t.id AND {ts}>=$1 AND ({condition}))'
    for table, ts, condition in ACTIVITY_SOURCES
)
INACTIVE_FILTER = f"""t.role='student' AND
  (t.last_meaningful_activity_at<$1 OR (t.last_meaningful_activity_at IS NULL AND t.created_at<$1))
  AND t.account_status IN ('active','pending','rejected') AND NOT ({ACTIVITY_VETO})"""
POLICY_TABLES = sorted(
    {table for table, *_ in OLD_WORK} | {table for table, *_ in ACTIVITY_SOURCES} |
    {'access_requests', 'audit_log', 'evaluations', 'material_blocks', 'notifications',
     'resource_blocks', 'speaking_materials', 'upload_intents', 'users'}
)
PREVIEW_SECONDS = 600

@dataclass
class Selection:
    rule: str
    table: str
    rows: list
    action: str = 'delete'

async def make_plan(con, now, observed_at, cfg):
    raw = months_ago(now=now, months=cfg['rawEventMonths'])
    structured = months_ago(now=now, months=cfg['structuredResultMonths'])
    audit = months_ago(now=now, months=cfg['auditMonths'])
    inactive = months_ago(now=now, months=cfg['inactiveStudentMonths'])
    size = cfg['batchSize']
    async def select(rule, table, condition, *args, limit=None, action='delete', key=None):
        cols = 't.id, t.xmin::text AS revision'
        if key:
            cols += f', t.{key} AS object_key'
        sql = f'SELECT {cols} FROM {table} t WHERE {condition} ORDER BY t.id'
        if limit is not None:
            args += (limit,)
            sql += f' LIMIT ${len(args)}'
        rows = list(await con.fetch(sql, *args))
        if action in ('recording','upload'):
            eligible = []
            for row in rows:
                if action == 'upload':
                    if not await con.fetchval(REFERENCES, row['object_key'], None, structured):
                        eligible.append(row)
                    continue
                if not await con.fetchval(REFERENCES, row['object_key'], row['id'], structured):
                    attached = await con.fetch("""SELECT id, xmin::text AS revision FROM upload_intents
                        WHERE object_key=$1 AND purpose='speaking_recording' AND speaking_attempt_id=$2
                        ORDER BY id""", row['object_key'], row['id'])
                    eligible.append({**row, 'attached': attached})
            rows = eligible
        return Selection(rule, table, rows, action)

    plan = [
        await select('learning_history', 'activity_events', "t.created_at<$1 AND t.type<>'CONTENT_DELETED'", structured),
        await select('read_notifications', 'notifications', 't.created_at<$1 AND t.read_at IS NOT NULL', raw),
        await select('abandoned_uploads', 'upload_intents', "t.status IN ('pending','aborted') AND t.expires_at<$1",
                     now, limit=500, action='upload', key='object_key'),
        await select('structured_evaluations', 'evaluations', 't.created_at<$1', structured),
        await select('speaking_recordings', 'speaking_attempts', RECORDING_FILTER, structured,
                     limit=size, action='recording', key='recording_object_key'),
    ]
    for table, column, protected, _ in OLD_WORK:
        args = (structured, observed_at) if table == 'speaking_attempts' else (structured,)
        plan.append(await select('evaluated_work_past_window', table, work_filter(table,column,protected), *args))
    plan.extend([
        await select('audit_history', 'audit_log', AUDIT_FILTER, audit),
        Selection('generated_exports', '', [], 'disabled'),
        await select('applicant_free_text', 'access_requests', APPLICANT_FILTER, inactive, limit=size, action='scrub'),
        await select('inactive_student_accounts', 'users', INACTIVE_FILTER, inactive, limit=size, action='anonymise'),
    ])
    return plan

def signed_preview(actor, stamp, nonce, cfg, plan):
    digest = hmac.new(secret(), b'owner-retention:v1\0', hashlib.sha256)
    def add(value):
        digest.update(json.dumps(value, sort_keys=True, separators=(',',':')).encode() + b'\n')
    add([str(actor), 'owner', 'global', stamp, nonce, cfg])
    for target in plan:
        add([target.rule, target.table, target.action])
        for row in target.rows:
            add([str(row['id']), row['revision'], row.get('object_key'),
                 [[str(ref['id']), ref['revision']] for ref in row.get('attached', [])]])
    return f'{stamp}.{nonce}.{digest.hexdigest()}'

def summarize(plan, dry, counts=None):
    totals = {}
    for i, target in enumerate(plan):
        rule = target.rule
        row = totals.setdefault(rule, {'rule':rule, 'affected':0, 'applied':not dry and target.action!='disabled'})
        row['affected'] += len(target.rows) if dry else counts[i]
    notes = {
        'abandoned_uploads': 'up to 500 eligible uploads per preview',
        'speaking_recordings': 'eligible recordings in this batch; transcript and attempt record stay',
        'evaluated_work_past_window': 'only work with no evaluation at preview time; answers cascade with their attempt',
        'generated_exports': 'no export generation is enabled in this phase',
        'applicant_free_text': 'up to one batch of notes; decision records stay',
        'inactive_student_accounts': 'up to one batch of eligible accounts; structured work stays until its own window closes',
    }
    for rule, note in notes.items():
        totals[rule]['note'] = note
    return list(totals.values())

async def apply_selection(con, target, now, size):
    rows, table = target.rows, target.table
    if target.action in ('upload', 'recording'):
        applied = 0
        for row in rows:
            try:
                await delete_object(row['object_key'])
            except Exception:
                continue
            if target.action == 'recording':
                await con.execute('UPDATE speaking_attempts SET recording_object_key=NULL WHERE id=$1', row['id'])
                await con.execute('DELETE FROM upload_intents WHERE id=ANY($1::uuid[])',
                                  [ref['id'] for ref in row['attached']])
            else:
                await con.execute('DELETE FROM upload_intents WHERE id=$1', row['id'])
            applied += 1
        return applied
    for offset in range(0, len(rows), size):
        ids = [row['id'] for row in rows[offset:offset + size]]
        if target.action == 'scrub':
            await con.execute('UPDATE access_requests SET message=NULL,decision_note=NULL WHERE id=ANY($1::uuid[])', ids)
        elif target.action == 'anonymise':
            await con.execute("""UPDATE users SET name='Former student',email=NULL,telegram_id=NULL,
                password_hash=NULL,account_status='suspended',status_reason='anonymised_by_retention',status_updated_at=$2
                WHERE id=ANY($1::uuid[])""", ids, now)
        else:
            await con.execute(f'DELETE FROM {table} WHERE id=ANY($1::uuid[])', ids)
    return len(rows)

async def run_policy(con, dry, actor, now=None, preview_token=None):
    now = now or datetime.now(timezone.utc)
    cfg = config()
    if dry:
        stamp = int(now.timestamp())
        nonce = os.urandom(16).hex()
        cutoff = datetime.fromtimestamp(stamp,timezone.utc)
        plan = await make_plan(con, cutoff, cutoff, cfg)
        return {'config':cfg, 'dryRun':True, 'locked':True, 'results':summarize(plan, True),
                'previewToken':signed_preview(actor, stamp, nonce, cfg, plan)}

    if not await con.fetchval('SELECT pg_try_advisory_xact_lock(hashtext($1))','learners_area.retention'):
        return {'error':'retention_busy', 'status':409}
    match = re.fullmatch(r'(\d{1,12})\.([0-9a-f]{32})\.[0-9a-f]{64}', preview_token or '')
    if not match:
        return {'error':'retention_preview_required', 'status':409}
    stamp, nonce = int(match[1]), match[2]
    if not 0 <= now.timestamp() - stamp < PREVIEW_SECONDS:
        return {'error':'retention_preview_changed', 'status':409}
    # Prevent eligibility changes, including inserts into referenced tables, between matching and mutation.
    await con.execute("SET LOCAL lock_timeout = '1500ms'")
    await con.execute('LOCK TABLE ' + ', '.join(POLICY_TABLES) + ' IN SHARE ROW EXCLUSIVE MODE')
    receipt = hashlib.sha256(preview_token.encode()).hexdigest()
    if await con.fetchval("""SELECT EXISTS(SELECT 1 FROM audit_log WHERE action='retention.cleanup'
                           AND metadata->>'previewReceipt'=$1)""", receipt):
        return {'error':'retention_preview_used', 'status':409}
    plan = await make_plan(con, datetime.fromtimestamp(stamp,timezone.utc), now, cfg)
    if not hmac.compare_digest(preview_token, signed_preview(actor, stamp, nonce, cfg, plan)):
        return {'error':'retention_preview_changed', 'status':409}
    owner = await con.fetchrow('SELECT role,account_status FROM users WHERE id=$1', actor)
    if not owner or owner['role']!='owner' or owner['account_status']!='active':
        return {'error':'forbidden', 'status':403}
    counts = [await apply_selection(con, target, now, cfg['batchSize']) for target in plan]
    results = summarize(plan, False, counts)
    await con.execute("""INSERT INTO audit_log(actor_user_id,action,metadata)
        VALUES($1,'retention.cleanup',$2::jsonb)""", actor,
        json.dumps({'previewReceipt':receipt,'rules':[{'rule': r['rule'], 'affected':r['affected']} for r in results]}))
    return {'config':cfg, 'dryRun':False, 'results':results}

@router.post('/api/owner/retention')
async def retention_policy(req:Request):
    user = await core.current_user(req,active=True)
    if not user or user['role'] != 'owner':
        return core.j({'error':'forbidden'},403)
    body = await core.payload(req)
    dry = not isinstance(body,dict) or body.get('dryRun') is not False
    token = None
    if not dry:
        if set(body) - {'dryRun','confirm','previewToken'}:
            return core.j({'error':'invalid_retention_parameters'},400)
        token = body.get('previewToken')
        if body.get('confirm') is not True or not isinstance(token,str) or len(token)>111:
            return core.j({'error':'retention_preview_required'},409)
    db = await core.pool()
    try:
        async with db.acquire() as con:
            if dry:
                async with con.transaction(isolation='repeatable_read',readonly=True):
                    result = await run_policy(con,True,user['id'])
            else:
                async with con.transaction():
                    result = await run_policy(con,False,user['id'],preview_token=token)
    except (LockNotAvailableError, QueryCanceledError):
        return core.j({'error':'retention_busy'},409)
    if 'error' in result:
        return core.j({'error':result['error']},result['status'])
    return core.j({'ok':True, **result})

def install(app):app.include_router(router)
