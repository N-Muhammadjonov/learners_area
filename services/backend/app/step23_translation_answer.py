"""Current sentence-only Translation answer; canonical matches are checked without AI.
AI outages persist as unchecked rather than fabricated evaluations.
"""
from __future__ import annotations
import hashlib,json,math,re,unicodedata,uuid
from fastapi import APIRouter,Request
from . import main as core
from . import step23_writing_provider as ai
from .writing_translation_port import done,translation_view
from .rate_limit import evaluation_limit
router=APIRouter()

def norm(s):
    t=unicodedata.normalize('NFKC',s).lower().translate(str.maketrans({'\u2018':"'",'\u2019':"'",'\u02bc':"'",'`':"'",'\u201c':'"','\u201d':'"','\u2013':'-','\u2014':'-'}))
    return re.sub(r'\s+',' ',re.sub(r'[.,;:!?"]+',' ',t)).strip()

def invalid():return core.j({'error':{'code':'invalid_input','message':'Write your English sentence first.','field':'answer'}},400)

def problem(code):
    return core.j({'error':{'code':code,'message':'This sentence is not the current one.' if code=='not_current' else 'Could not check this sentence.'}},404 if code=='not_found' else 400 if code=='empty' else 409)

async def answer_view(req, attempt_id, answer):
    result=await translation_view(req,attempt_id)
    if result.status_code!=200:return result
    verdict='unchecked' if answer['evaluation_status']=='unavailable' else answer['verdict']
    return core.j({'ok':True,'verdict':verdict,'view':json.loads(result.body)['view']})

@router.post('/api/writing/translation/{id}/answer')
async def submit(req:Request,id:str):
    user=await core.current_user(req,active=True)
    if not user:return core.j({'error':{'code':'unauthenticated','message':'Sign in again.'}},401)
    limited=await evaluation_limit(user['id'],lightweight=True)
    if limited is not None:return limited
    b=await core.payload(req)
    if not core.uuid_value(id) or not isinstance(b,dict) or set(b)!={'position','answer'} or type(b.get('position')) is not int or not 1<=b['position']<=40 or not isinstance(b.get('answer'),str) or len(b['answer'])>1200:return invalid()
    text=b['answer'].strip()
    if not text:return problem('empty')
    db=await core.pool()
    token=uuid.uuid4()
    fingerprint=hashlib.sha256(f"{b['position']}:{text}".encode()).hexdigest()
    async with db.acquire() as con, con.transaction():
        attempt=await con.fetchrow('''SELECT *,answer_claim_expires_at>now() AS answer_claim_active
            FROM writing_translation_attempts WHERE id=$1 AND user_id=$2 FOR UPDATE''',core.uuid_value(id),user['id'])
        if not attempt:return problem('not_found')
        sentences=await con.fetch('SELECT * FROM writing_translation_sentences WHERE set_id=$1 ORDER BY position',attempt['set_id'])
        previous=await con.fetch('SELECT * FROM writing_translation_answers WHERE attempt_id=$1',attempt['id'])
        old={str(a['sentence_id']):dict(a) for a in previous}
        submitted_sentence=next((s for s in sentences if s['position']==b['position']),None)
        prior=old.get(str(submitted_sentence['id'])) if submitted_sentence else None
        if prior and prior['answer_text']==text:
            duplicate=prior
        else:
            duplicate=None
        if not duplicate and attempt['status']=='completed':return problem('completed')
        current=next((s for s in sentences if not done(old.get(str(s['id'])))),None)
        if not duplicate:
            if current is None or current['position']!=b['position']:return problem('not_current')
            if attempt['answer_claim_active'] and attempt['answer_claim_fingerprint']==fingerprint:
                return problem('answer_check_pending')
            await con.execute("""UPDATE writing_translation_attempts SET answer_claim_token=$2,
                answer_claim_fingerprint=$3,answer_claim_expires_at=now()+interval '3 minutes' WHERE id=$1""",
                attempt['id'],token,fingerprint)
    if duplicate:
        return await answer_view(req,id,duplicate)
    eqs=[current['model_english'],*(current['accepted_alternatives'] or [])]
    rec={'answer':text,'evaluation_status':'exact','verdict':'correct','meaning':100,'grammar':None,'vocabulary':None,'feedback':None,'improved':None}
    needs_ai=not norm(text) or not any(norm(t)==norm(text) for t in eqs)
    if needs_ai:
        async with db.acquire() as con:
            doc=await con.fetchrow('SELECT target_band FROM writing_translation_sets WHERE id=$1',attempt['set_id'])
        if not doc:return problem('stale_answer')
        r,error=await ai.check(user.get('locale','en'),'translation',{'kind':'translation','uzbekSource':current['uzbek_source'],'referenceEnglish':current['model_english'],'acceptedAlternatives':current['accepted_alternatives'] or [],'targetBand':doc['target_band'],'answer':text},user_id=user['id'])
        if error:
            rec.update(evaluation_status='unavailable',verdict=None,meaning=None)
        else:
            rec.update(evaluation_status='evaluated',verdict=r['verdict'],meaning=round(r['bands']['meaning']/9*100) if r['bands']['meaning'] is not None else None,
                       grammar=r['bands']['grammar'],vocabulary=r['bands']['vocabulary'],feedback=r['feedback'],improved=r['improved'])
    async with db.acquire() as con, con.transaction():
        current_token=await con.fetchval("""SELECT answer_claim_token FROM writing_translation_attempts
            WHERE id=$1 AND user_id=$2 AND status='in_progress' FOR UPDATE""",attempt['id'],user['id'])
        if current_token!=token:return problem('stale_answer')
        prev=old.get(str(current['id']));tries=(prev['tries'] if prev else 0)+1
        await con.execute('''INSERT INTO writing_translation_answers(attempt_id,sentence_id,answer_text,evaluation_status,verdict,meaning_preserved,grammar_band,vocabulary_band,feedback,improved_version,tries)
             VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT(attempt_id,sentence_id) DO UPDATE
             SET answer_text=excluded.answer_text,evaluation_status=excluded.evaluation_status,verdict=excluded.verdict,
                 meaning_preserved=excluded.meaning_preserved,grammar_band=excluded.grammar_band,vocabulary_band=excluded.vocabulary_band,
                 feedback=excluded.feedback,improved_version=excluded.improved_version,tries=excluded.tries''',attempt['id'],current['id'],text,rec['evaluation_status'],rec['verdict'],rec['meaning'],rec['grammar'],rec['vocabulary'],rec['feedback'],rec['improved'],tries)
        await con.execute('''UPDATE writing_translation_attempts SET answer_claim_token=NULL,
            answer_claim_fingerprint=NULL,answer_claim_expires_at=NULL WHERE id=$1''',attempt['id'])
        old[str(current['id'])]={**rec,'answer_text':text,'tries':tries,'meaning_preserved':rec['meaning'],'grammar_band':rec['grammar'],'vocabulary_band':rec['vocabulary'],'improved_version':rec['improved']}
        if all(done(old.get(str(s['id']))) for s in sentences):
            vals=[old[str(s['id'])] for s in sentences]
            doc=await con.fetchrow('SELECT target_band FROM writing_translation_sets WHERE id=$1',attempt['set_id'])
            target=float(doc['target_band'])
            def average(items):return sum(items)/len(items) if items else None
            checked=[v for v in vals if v['evaluation_status']!='unavailable']
            grammar=average([float(v['grammar_band'] if v['evaluation_status']!='exact' else target) for v in checked if v['evaluation_status']=='exact' or v['grammar_band'] is not None])
            vocab=average([float(v['vocabulary_band'] if v['evaluation_status']!='exact' else target) for v in checked if v['evaluation_status']=='exact' or v['vocabulary_band'] is not None])
            meaning=average([v['meaning_preserved'] for v in vals if v['meaning_preserved'] is not None])
            half=lambda n:math.floor(n*2+0.5)/2
            completed = await con.fetchval('''UPDATE writing_translation_attempts SET status='completed',completed_at=NOW(),
              elapsed_ms=(EXTRACT(EPOCH FROM(NOW()-started_at))*1000)::int,overall_estimate=$2,meaning_score=$3,grammar_band=$4,vocabulary_band=$5
              WHERE id=$1 AND status='in_progress' RETURNING id''',attempt['id'],half((grammar+vocab)/2) if grammar is not None and vocab is not None else None,round(meaning) if meaning is not None else None,half(grammar) if grammar is not None else None,half(vocab) if vocab is not None else None)
            if completed:
                from .coin_rewards import award_coin
                await award_coin(con,user['id'],f"writing:translation:{attempt['set_id']}",
                                 module='writing',activity_type='translation',
                                 parent_content_id=str(attempt['set_id']),
                                 exercise_id=str(attempt['id']),evidence_id=str(attempt['id']))
    return await answer_view(req,id,rec)

def install(app):app.include_router(router)
