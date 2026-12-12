"""Native persisted original Listening course units and canonical progress semantics."""
from __future__ import annotations
import asyncio,json,re
from pathlib import Path
from fastapi import APIRouter,Request,HTTPException
from . import main as core
from .rate_limit import async_counter as counter,RULES
from .step17_listening_start_port import test_detail,PRIVATE
from .listening_course_proof import extend_script_units, upgrade, verified_units, record_proof, reward_status
router=APIRouter()
SPEC=extend_script_units(json.loads(Path(__file__).with_name('original_listening_course.json').read_text()))
CATALOGUE=json.loads(Path(__file__).with_name('original_listening_catalogue.json').read_text())
COURSE_KEY='la-course-progress-v1'; ORIGINAL1='e44e3d4b-3af6-41a9-b465-7d4bc21e1019'
RULES.setdefault('listening_course_work',(240,60))
def runtime_source(id,source):return source in CATALOGUE or source=='listening-test-1' and id==ORIGINAL1
def state_key(source):return CATALOGUE.get(source,{}).get('storageKey','la_listening_test_1_v2')
def read_work(values,spec):
    try:
        v=json.loads(values.get(COURSE_KEY,'null'))
        if v.get('version')==spec['version'] and type(v.get('exam')) is bool and isinstance(v.get('retry'),list) and isinstance(v.get('units'),dict):return upgrade(v,spec)
    except (TypeError,ValueError,AttributeError):pass
    return upgrade({'version':spec['version'],'exam':False,'retry':[],'units':{}},spec)
def with_exam_results(values, source, results, *, reset):
    """The graded attempt owns retry progress. Keep other course activities."""
    if source not in SPEC or len(results) != 40:
        return values
    work = read_work(values, SPEC[source])
    if reset:
        work.pop('correctRetries', None)
        work['units'].pop('retry', None)
    work.update(exam=True, retry=[str(row['q']) for row in results if not row['ok']])
    return {**values, COURSE_KEY: json.dumps(work, ensure_ascii=False, separators=(',', ':'))}


def course_status(spec,work):
    activities={}
    for key,required in spec['activities'].items():
        units=work['retry'] if key=='retry' and work['exam'] else required['units']
        total=len(units) if key=='retry' else required['minimum']
        submitted=set(work['units'].get(key,[]));done=total if key=='exam' and work['exam'] else 0 if key=='exam' else min(total,sum(x in submitted for x in units))
        activities[key]={'done':done,'total':total,'complete':(False if not work['exam'] else done==total) if key=='retry' else done==total,'available':total>0}
        if key!='exam':
            verified=work.get('correctRetries',[]) if key=='retry' else work.get('verifiedUnits',{}).get(key,[])
            correct=len(set(verified).intersection(units))
            activities[key].update(correct=correct,mastered=bool(total and correct>=total and done==total))
        if key=='script' and work.get('legacyScriptComplete') and done<total:
            activities[key].update(complete=True,legacyCompletion=True)
    if 'retry' in activities and work.get('correctRetries'):
        activities['retry']['correctQuestions'] = work['correctRetries']
    avail=[v for v in activities.values() if v['available']]
    return {'activities':activities,'completed':sum(v['complete'] for v in avail),'total':len(avail),'complete':all(v['complete'] for v in activities.values()) and work['exam']}
async def current_work(con,user_id,test_id,source_id,values,*,completed_attempts=None):
    spec=SPEC.get(source_id)
    if not spec:return None
    work=read_work(values,spec)
    if work['exam']:return work
    try:state=json.loads(values.get(state_key(source_id),'{}'))
    except ValueError:return work
    if state.get('attemptStatus')!='submitted':return work
    row=await con.fetchrow("""SELECT id FROM listening_attempts WHERE user_id=$1 AND test_id=$2 AND status='completed' ORDER BY submitted_at DESC LIMIT 1""",user_id,core.uuid_value(test_id)) if completed_attempts is None else completed_attempts.get(core.uuid_value(test_id))
    if not row:return work
    count=await con.fetchval('SELECT count(*) FROM listening_answers WHERE attempt_id=$1',row['id']) if completed_attempts is None else row['answer_count']
    results=state.get('lastResults',[])
    if count!=40 or not isinstance(results,list) or len(results)!=40:return work
    return {**work,'exam':True,'retry':[str(r.get('q')) for r in results if r.get('ok') is False]}
def _validate_activity(spec,work,activity,answers):
    expected=spec['activities'].get(activity)
    if not expected or activity=='exam':raise ValueError('invalid_activity')
    ids=work['retry'] if activity=='retry' and work['exam'] else expected['units']
    if activity=='multi':
        for key,value in answers.items():
            n=len({v.strip() for v in value.split(',') if v.strip()})
            if n!=expected.get('choices',{}).get(key,2):raise ValueError('invalid_answers')
    if not answers or any(key not in ids or not isinstance(val,str) or not val.strip() or len(val)>4000 for key,val in answers.items()):raise ValueError('invalid_answers')
def _submitted(work,activity,answers):
    return {**work,'units':{**work['units'],activity:list(dict.fromkeys([*work['units'].get(activity,[]),*answers.keys()]))}}
def combine(spec,work,activity,answers):
    _validate_activity(spec,work,activity,answers)
    return _submitted(work,activity,answers)
async def context(con,req,id,user):
    if not user:return None,core.auth_error()
    if not core.uuid_value(id):return None,core.j({'error':'not_found'},404,PRIVATE)
    detail=await test_detail(con,user,id,requires_package=True)
    if detail=='sequence_locked':return None,core.j({'error':'sequence_locked'},403,PRIVATE)
    if not detail or not runtime_source(id,detail[1]['source_id']):return None,core.j({'error':'not_found'},404,PRIVATE)
    return (user,detail[1]['source_id']),None
@router.get('/api/listening/full/{id}/progress')
async def progress_get(req:Request,id:str):
    user=await core.current_user(req,active=True)
    if not user:return core.j({'error':'unauthenticated'},401,PRIVATE)
    if not core.uuid_value(id):return core.j({'error':'not_found'},404,PRIVATE)
    db=await core.pool()
    async with db.acquire() as con:
        ctx,err=await context(con,req,id,user)
        if err:return err
        u,source=ctx
        from .step21_listening_authored_reads import loaded_values
        values=await loaded_values(con,u,id,source)
        work=await current_work(con,u['id'],id,source,values)
        answer=course_status(SPEC[source],work) if source in SPEC else None
    return core.j(answer,headers=PRIVATE)
@router.post('/api/listening/full/{id}/progress')
async def progress_post(req:Request,id:str):
    user=await core.current_user(req,active=True)
    if not user:return core.j({'error':'unauthenticated'},401,PRIVATE)
    if not core.uuid_value(id):return core.j({'error':'not_found'},404,PRIVATE)
    db=await core.pool()
    async with db.acquire() as con:
        ctx,err=await context(con,req,id,user)
        if err:return err
        u,source=ctx
        delay=await counter('listening_course_work',str(u['id']),consume=True, connection=con)
        if delay:return core.j({'error':'rate_limited'},429,{'Retry-After':str(delay)})
        b=await core.payload(req)
        act=b.get('activity') if isinstance(b,dict) else None;answers=b.get('answers') if isinstance(b,dict) else None
        if act not in ('review','script','mcq','matching','map','multi','completion','vocab','retry') or not isinstance(answers,dict) or len(answers)>80 or any(not isinstance(k,str) or not 1<=len(k)<=160 or not isinstance(v,str) or not 1<=len(v)<=4000 for k,v in answers.items()):
            return core.j({'error':'invalid_input'},400,PRIVATE)
        spec=SPEC.get(source)
        if not spec:return core.j({'error':'not_found'},404,PRIVATE)
        if act!='retry':
            # Validate IDs and grade from immutable material before taking the
            # user's row lock. Cold HTML parsing cannot block the event loop.
            try:
                _validate_activity(spec,{},act,answers)
            except ValueError as ex:
                return core.j({'error':str(ex)},400,PRIVATE)
            verified=await asyncio.to_thread(verified_units,source,act,answers)
        async with con.transaction():
            await con.fetchrow('SELECT id FROM users WHERE id=$1 FOR UPDATE',u['id'])
            from .step21_listening_authored_reads import loaded_values
            values, linked = await loaded_values(con, u, id, source, include_attempt=True)
            work=await current_work(con,u['id'],id,source,values)
            previous_status=course_status(spec,work)
            # Never retroactively pay for historical participation.
            if 'verifiedUnits' not in work:
                work['priorCompletions']=[k for k,v in previous_status['activities'].items() if v['complete']]
                work['verifiedUnits']={}
            if act=='retry':
                from .listening_runtime import practice_data
                from .listening_practice import retry_questions
                from .step17_listening_work_port import graded, normalize
                saved = json.loads(values.get(state_key(source), '{}'))
                if not work['exam'] or saved.get('attemptStatus') != 'submitted':
                    return core.j({'error':'exam_required'},409,PRIVATE)
                # A separate native tab may have started a new exam without
                # touching the previous browser checkpoint. Starts and submits
                # share our account lock, so the latest attempt is stable here.
                latest = await con.fetchrow('''SELECT id,status FROM listening_attempts
                    WHERE user_id=$1 AND test_id=$2
                    ORDER BY started_at DESC,id DESC LIMIT 1''', u['id'], core.uuid_value(id))
                if not latest or latest['status'] != 'completed' or (linked and linked != latest['id']):
                    return core.j({'error':'exam_required'},409,PRIVATE)
                rows = retry_questions(practice_data(int(source.rsplit('-', 1)[1])))
                previous = saved.get('lastResults', [])
                locked = {str(r['q']):r.get('user','') for r in previous if r.get('ok')}
                if set(answers) & locked.keys():
                    return core.j({'error':'invalid_answers'},400,PRIVATE)
                for row in rows:
                    if str(row['number']) in answers:
                        required = {str(n) for n in row['pair']} - locked.keys()
                        if not required.issubset(answers):
                            return core.j(previous_status,headers=PRIVATE)
                    row['locked'] = {normalize(locked[str(n)]) for n in row.get('pair', []) if str(n) in locked}
                passed = {str(r['number']) for r in graded({'questions':rows},answers) if r['correct']}
                if passed != set(answers):
                    return core.j(previous_status,headers=PRIVATE)
                work['correctRetries'] = sorted(set(work.get('correctRetries', [])) | passed, key=int)
                try:work=combine(spec,work,act,answers)
                except ValueError as ex:return core.j({'error':str(ex)},400,PRIVATE)
            else:
                work=record_proof(_submitted(work,act,answers),act,verified)
            values[COURSE_KEY]=json.dumps(work,ensure_ascii=False,separators=(',',':'))
            await con.execute('''INSERT INTO listening_authored_checkpoints(user_id,test_id,values,attempt_id) VALUES($1,$2,$3::jsonb,$4)
                ON CONFLICT(user_id,test_id) DO UPDATE SET values=excluded.values,updated_at=now()''',u['id'],core.uuid_value(id),json.dumps(values,ensure_ascii=False),linked)
            from .coin_rewards import sync_listening_activities
            if act not in work.get('priorCompletions',[]):
                try:
                    await sync_listening_activities(con,u['id'],source,id,reward_status(course_status(spec,work)),
                                                    str(spec.get('version') or ''),reward_status(previous_status),
                                                    strict=True)
                except Exception as error:
                    raise HTTPException(503, 'listening_progress_unavailable', headers=PRIVATE) from error
    return core.j(course_status(spec,work),headers=PRIVATE)
def install(app):app.include_router(router)
