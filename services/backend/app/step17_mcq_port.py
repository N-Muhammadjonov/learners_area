"""Listening MCQ Mastery: server-locked stages, session ownership, source version binding."""
from __future__ import annotations
import json,re
import asyncpg
from fastapi import APIRouter,Request
from . import main as core
from .listening_order import material_order
from . import mcq_programme_copy as programme_copy
router=APIRouter()
PRIVATE={'Cache-Control':'private, no-store'}
FLOW=[
    ('listen','revealed','own_answer',1),
    ('notes','revealed','own_answer',1),
    ('committed','revealed',None,0),
    ('revealed','chosen','chosen_answer',1),
    ('chosen','reasoned','reasoning',10),
]
LEGACY_TRANSITIONS={('listen','notes'):('listen','notes','notes',3),
                    ('notes','committed'):('notes','committed','own_answer',1)}
STAGES=['listen','notes','committed','revealed','chosen','reasoned']
# Programme position is independent of original question IDs and media keys.
MCQ_SOURCE_DAYS = (
    14, 27, 5, 20, 2, 16, 30, 9, 23, 11,
    25, 4, 18, 1, 29, 7, 21, 12, 26, 3,
    17, 10, 28, 6, 22, 13, 24, 8, 19, 15,
)
MCQ_DISPLAY_DAYS = {source: day for day, source in enumerate(MCQ_SOURCE_DAYS, 1)}


def mcq_display_day(source: int) -> int:
    return MCQ_DISPLAY_DAYS.get(source, source)


def mcq_source_day(day: int) -> int:
    return MCQ_SOURCE_DAYS[day - 1] if 1 <= day <= len(MCQ_SOURCE_DAYS) else day


def mcq_day_title(day: int) -> str:
    return f'DAY {day}'


def staff(user):return user['role'] in ('teacher','admin','owner')
def live(row):
    from datetime import datetime,timezone
    if row['publication_state']=='published':return True
    at=row['publish_at']
    return row['publication_state']=='scheduled' and at is not None and at<=datetime.now(timezone.utc)
def correct_options(key,options,multi):
    try: values=json.loads(key) if multi and key.strip().startswith('[') else re.split(r'\s*[,;|]\s*',key) if multi else [key]
    except ValueError:return None
    if not isinstance(values,list) or any(not isinstance(x,str) for x in values) or multi and len(values)<2:return None
    result=[]
    for value in values:
        candidates=[x for x in options if x==value.strip() or re.sub(r'^[A-Z][).\s]+','',x)==value.strip() or (re.match(r'^([A-Z])[).\s]',x) and re.match(r'^([A-Z])[).\s]',x).group(1)==value.strip())]
        if len(candidates)!=1 or candidates[0] in result:return None
        result.append(candidates[0])
    return result or None
def selected(text,options,multi):
    try:value=json.loads(text) if multi else [text]
    except ValueError:return None
    if not isinstance(value,list) or not value or any(not isinstance(x,str) or x not in options for x in value) or len(set(value))!=len(value):return None
    return value
def correct(text,key,opts,multi):
    expected=correct_options(key,opts,multi)
    chosen=selected(text,opts,multi) or (correct_options(text,opts,False) if not multi else None)
    return bool(expected and chosen and len(expected)==len(chosen) and all(x in chosen for x in expected))
def view(session,question,day=None):
    stage=session['stage']; at=STAGES.index(stage); visible=at>=3; graded=at>=4
    step=next(({'to':v,'field': {'own_answer':'ownAnswer','chosen_answer':'chosenAnswer'}.get(field,field),'minLength':n} for start,v,field,n in FLOW if start==stage),None)
    options=question['options'] or [];options=json.loads(options) if isinstance(options,str) else options;multi=question['type_code']=='mcq_multi'
    labels = programme_copy.option_labels(day, question, options) if visible else {}
    chosen = session['chosen_answer']
    mastered = stage == 'reasoned' and correct(session['chosen_answer'] or '', question['correct_answer'], options, multi)
    return {'mastered':mastered, 'session':{'id':str(session['id']),'stage':stage,'notes':session['notes'],'ownAnswer':session['own_answer'],'chosenAnswer':labels.get(chosen, chosen),'reasoning':session['reasoning']},
        'question':{'id':str(question['id']),'order':question['order'],'questionText':programme_copy.prompt(day, question['order'], question['question_text'])},
        'multiple':multi if visible else None,'options':([labels.get(v, v) for v in options] if labels else options) if visible else None,
        'correctAnswer':labels.get(question['correct_answer'], question['correct_answer']) if graded else None,
        'explanation':question['explanation'] if graded else None,
        'outcome':('correct' if correct(session['chosen_answer'] or '',question['correct_answer'],options,multi) else 'incorrect') if graded else None,'next':step}
async def available_set(con,test):
    version=await con.fetchrow("""SELECT id FROM content_versions WHERE target_type='listening_test' AND target_id=$1 AND status='published' ORDER BY version_no DESC LIMIT 1""",test)
    if version:
        rows=await con.fetch('SELECT id FROM listening_questions WHERE test_id=$1 AND content_version_id=$2 ORDER BY "order"',test,version['id'])
        if rows:return {str(r['id']) for r in rows}
    rows=await con.fetch('SELECT id FROM listening_questions WHERE test_id=$1 AND content_version_id IS NULL ORDER BY "order"',test)
    if not rows:rows=await con.fetch('SELECT id FROM listening_questions WHERE test_id=$1 ORDER BY "order"',test)
    return {str(r['id']) for r in rows}
async def programme_snapshot(con,user,include_drafts=False):
    condition="t.program_ref='listening-mcq-program' AND t.program_ordinal IS NOT NULL AND NOT EXISTS(SELECT 1 FROM activity_events d WHERE d.id=md5('deleted-content:'||t.id::text)::uuid AND d.type='CONTENT_DELETED')"
    if not include_drafts:condition+=" AND (t.publication_state='published' OR (t.publication_state='scheduled' AND t.publish_at<=now()))"
    tests=await con.fetch('SELECT t.* FROM listening_tests t WHERE '+condition+' ORDER BY t.program_ordinal,t.id')
    tests=sorted(tests,key=lambda row: (mcq_display_day(row['program_ordinal']), row['id']))
    if not tests:return []
    ids=[r['id'] for r in tests]
    questions=await con.fetch("""WITH latest AS (SELECT DISTINCT ON (target_id) target_id,id FROM content_versions
      WHERE target_type='listening_test' AND target_id=ANY($2::uuid[]) AND status='published' ORDER BY target_id,version_no DESC)
      SELECT q.test_id,q.id,s.stage,s.updated_at FROM listening_questions q LEFT JOIN latest v ON v.target_id=q.test_id
      LEFT JOIN listening_mcq_sessions s ON s.question_id=q.id AND s.user_id=$1
      WHERE q.test_id=ANY($2::uuid[]) AND q.type='multiple_choice'
       AND q.options IS NOT NULL AND q.options<>'[]'::jsonb
       AND coalesce(q.type_code,'') NOT LIKE 'matching%'
       AND coalesce(q.type_code,'') NOT LIKE 'map%'
       AND coalesce(q.type_code,'') NOT LIKE 'plan%' AND CASE
       WHEN EXISTS(SELECT 1 FROM listening_questions x WHERE x.test_id=q.test_id AND x.content_version_id=v.id) THEN q.content_version_id=v.id
       WHEN EXISTS(SELECT 1 FROM listening_questions x WHERE x.test_id=q.test_id AND x.content_version_id IS NULL) THEN q.content_version_id IS NULL
       ELSE true END""",user['id'],ids)
    grouped={id:[] for id in ids}
    for question in questions:grouped[question['test_id']].append(question)
    result=[]
    for test in tests:
        values=grouped[test['id']];total=len(values);completed=sum(q['stage']=='reasoned' for q in values)
        # Do not expose a timestamp for incomplete, foreign or legacy sessions.
        times = [q.get('updated_at') for q in values if q['stage']=='reasoned' and q.get('updated_at')]
        finished = max(times) if total and len(times) == total else None
        result.append({**dict(test),'reasoned_at':finished,'status':{'state':'completed' if total and completed==total else 'in_progress' if any(q['stage'] for q in values) else 'not_started','total':total,'completed':completed}})
    return result

async def plan_listening_access(con, uid, cache):
    if 'study_plan_listening' not in cache:
        rows = await con.fetch("""SELECT t.id FROM study_plan_30_cycles c
          JOIN study_plan_30_tasks d ON d.cycle_id=c.id AND d.kind='listening'
          JOIN listening_tests t ON d.source_key='listening:'||t.id::text
          WHERE c.user_id=$1 AND (c.duration_days=30 OR d.day_budget IS NOT NULL)
            AND (d.completed_at IS NOT NULL OR (c.status='active' AND d.day_number=c.current_day))
            AND d.href='/app/listening/tests/'||t.id::text||'/1'""", uid)
        cache['study_plan_listening'] = {row['id'] for row in rows}
    return cache['study_plan_listening']


async def sequence(con,user,test,cache=None):
    if staff(user):return True
    if cache is None:cache={}
    if test['program_ref']=='listening-mcq-program':
        if 'programme' not in cache:
            snapshot=await programme_snapshot(con,user);access={};previous=True
            for row in snapshot:
                access[row['id']]=previous;previous=previous and row['status']['state']=='completed'
            cache['programme']=access
        return cache['programme'].get(test['id'],False)
    if 'course' in cache:
        return cache['course'].get(test['id'],True) or test['id'] in await plan_listening_access(con, user['id'], cache)
    # Cards and direct access share numbered material order, even after a replacement upload.
    from .step17_listening_course_port import SPEC,read_work,course_status,runtime_source,state_key
    rows=await con.fetch(f"""SELECT t.id,t.title,t.source_ref,p.source_id,c.values,
      EXISTS(SELECT 1 FROM listening_attempts a WHERE a.test_id=t.id AND a.user_id=$1 AND a.status='completed') AS original_exam_submitted
      FROM listening_packages p JOIN listening_tests t ON t.id=p.test_id
      LEFT JOIN listening_authored_checkpoints c ON c.test_id=t.id AND c.user_id=$1
      WHERE (t.publication_state='published' OR (t.publication_state='scheduled' AND t.publish_at<=now()))
      AND NOT EXISTS(SELECT 1 FROM activity_events d WHERE d.id=md5('deleted-content:' || t.id::text)::uuid AND d.type='CONTENT_DELETED')
      ORDER BY t.source_ref,t.id""",user['id'])
    previous_complete=True;access={}
    for row in sorted(rows,key=material_order):
        if not runtime_source(str(row['id']),row['source_id']):continue
        source=row['source_id'];spec=SPEC.get(source)
        if not spec:continue
        values=row['values'] or {}
        if isinstance(values,str):values=json.loads(values)
        work=read_work(values,spec)
        if not work['exam'] and row['original_exam_submitted']:
            try:state=json.loads(values.get(state_key(source),'{}'))
            except (ValueError,TypeError):state={}
            results=state.get('lastResults')
            if state.get('attemptStatus')=='submitted' and isinstance(results,list) and len(results)==40:
                work={**work,'exam':True,'retry':[str(r.get('q')) for r in results if r.get('ok') is False]}
        complete=course_status(spec,work)['complete']
        access[row['id']]=previous_complete
        previous_complete=previous_complete and complete
    cache['course']=access
    return access.get(test['id'],True) or test['id'] in await plan_listening_access(con,user['id'],cache)
async def access(con,user,q):
    test=await con.fetchrow('SELECT * FROM listening_tests WHERE id=$1',q['test_id'])
    if not test or (not staff(user) and not live(test)):return 'not_found', None
    if not await sequence(con,user,test):return 'sequence_locked', None
    in_progress=await con.fetchval("SELECT EXISTS(SELECT 1 FROM listening_attempts WHERE user_id=$1 AND test_id=$2 AND status='in_progress')",user['id'],q['test_id'])
    if in_progress:return 'exam_in_progress', None
    if str(q['id']) not in await available_set(con,q['test_id']):return 'not_found', None
    return 'ok', programme_copy.source_day(test)
def err(error):return core.j({'error':error},404 if error=='not_found' else 403 if error=='sequence_locked' else 409)
@router.post('/api/listening/mcq')
async def start(req:Request):
    user=await core.current_user(req,active=True)
    if not user:return core.auth_error()
    body=await core.payload(req)
    if not isinstance(body,dict) or not core.uuid_value(body.get('questionId')):return core.j({'error':'invalid_input'},400)
    db=await core.pool()
    async with db.acquire() as con:
        question=await con.fetchrow('SELECT * FROM listening_questions WHERE id=$1',core.uuid_value(body['questionId']))
        if not question or question['type']!='multiple_choice':return err('not_found')
        status,day=await access(con,user,question)
        if status!='ok':return err(status)
        session=await con.fetchrow('SELECT * FROM listening_mcq_sessions WHERE user_id=$1 AND question_id=$2',user['id'],question['id'])
        if not session:
            session=await con.fetchrow('''INSERT INTO listening_mcq_sessions(user_id,test_id,question_id) VALUES($1,$2,$3) ON CONFLICT(user_id,question_id) DO NOTHING RETURNING *''',user['id'],question['test_id'],question['id'])
            if not session:session=await con.fetchrow('SELECT * FROM listening_mcq_sessions WHERE user_id=$1 AND question_id=$2',user['id'],question['id'])
    return core.j(view(session,question,day),headers=PRIVATE)
async def owned(con,user,id):
    return await con.fetchrow('SELECT * FROM listening_mcq_sessions WHERE user_id=$1 AND id=$2',user['id'],core.uuid_value(id))
@router.get('/api/listening/mcq/{id}')
async def get(req:Request,id:str):
    if not core.uuid_value(id):return err('not_found')
    user=await core.current_user(req,active=True)
    if not user:return core.auth_error()
    db=await core.pool()
    async with db.acquire() as con:
        session=await owned(con,user,id)
        if not session:return err('not_found')
        q=await con.fetchrow('SELECT * FROM listening_questions WHERE id=$1',session['question_id'])
        if not q:return err('not_found')
        status,day=await access(con,user,q)
        if status!='ok':return err(status)
    return core.j(view(session,q,day),headers=PRIVATE)
@router.patch('/api/listening/mcq/{id}')
async def advance(req:Request,id:str):
    if not core.uuid_value(id):return err('not_found')
    user=await core.current_user(req,active=True)
    if not user:return core.auth_error()
    db=await core.pool()
    async with db.acquire() as con:
        session=await owned(con,user,id)
        if not session:return err('not_found')
        body=await core.payload(req)
        if not isinstance(body,dict) or not isinstance(body.get('step'),str) or not 1<=len(body['step'])<=20 or 'text' in body and (not isinstance(body['text'],str) or len(body['text'])>2000):return core.j({'error':'invalid_input'},400)
        q=await con.fetchrow('SELECT * FROM listening_questions WHERE id=$1',session['question_id'])
        if not q:return err('not_found')
        status,day=await access(con,user,q)
        if status!='ok':return err(status)
        action=next((row for row in FLOW if row[:2]==(session['stage'],body['step'])),None)
        if (session['stage'] == body['step'] == 'reasoned' and
                session['reasoning'] == (body.get('text') or '').strip()):
            return core.j(view(session,q,day),headers=PRIVATE)
        if action is None:action=LEGACY_TRANSITIONS.get((session['stage'],body['step']))
        if not action:return core.j({'error':'out_of_order','stage':session['stage']},409)
        text=(body.get('text') or '').strip()
        if action[2] and len(text)<action[3]:return core.j({'error':'missing_text','stage':session['stage']},409)
        if action[2]=='chosen_answer':
            options = json.loads(q['options']) if isinstance(q['options'], str) else q['options'] or []
            # Both a newly rendered label and a selection made before deployment
            # resolve to the original option. The database and grader use that value.
            for stored, label in programme_copy.option_labels(day, q, options).items():
                if text == label:
                    text = stored
            if not selected(text, options, q['type_code']=='mcq_multi'):
                return core.j({'error':'not_in_options','stage':session['stage']},400)
        field=action[2]
        statement=f'UPDATE listening_mcq_sessions SET stage=$1,updated_at=now()'+(f',{field}=$2 WHERE id=$3 AND user_id=$4 AND stage=$5 RETURNING *' if field else ' WHERE id=$2 AND user_id=$3 AND stage=$4 RETURNING *')
        args=(action[1],text,session['id'],user['id'],session['stage']) if field else (action[1],session['id'],user['id'],session['stage'])
        if action[1] != 'reasoned':
            updated = await con.fetchrow(statement, *args)
            if not updated:
                return core.j({'error':'out_of_order'}, 409)
        else:
            # Finishing an explanation unlocks subsequent practice. A mastery
            # coin additionally requires a correct server-graded choice.
            try:
                async with con.transaction():
                    updated = await con.fetchrow(statement, *args)
                    if not updated:
                        updated = await owned(con, user, id)
                        if not updated or updated['stage'] != 'reasoned' or updated['reasoning'] != text:
                            return core.j({'error':'out_of_order'}, 409)
                    elif view(updated, q,day)['mastered']:
                        from .coin_rewards import award_coin
                        await award_coin(con,user['id'],f"listening:mcq:{q['id']}",module='listening',
                                         activity_type='mcq_mastery',parent_content_id=str(q['test_id']),
                                         exercise_id='mcq:'+str(q['id']),evidence_id=str(updated['id']),strict=True)
            except asyncpg.PostgresError:
                return core.j({'error':'mcq_save_failed'},503,PRIVATE)
    return core.j(view(updated,q,day),headers=PRIVATE)
def install(app):app.include_router(router)
