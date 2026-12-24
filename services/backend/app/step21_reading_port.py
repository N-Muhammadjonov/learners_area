"""Reading answer submission + general progress + Academic start.
The client never supplies a score or unlocks a key. PostgreSQL owns the deadline.
"""
from __future__ import annotations
import json,re
from datetime import datetime,timezone
from fastapi import APIRouter,Request
from . import main as core
from .db import row_to_dict
from .js_text import collapse, trim, words, length as js_length
from .reading_answer_budget import exceeds_word_budget
from .reading_draft import draft_hash, reading_clock, reading_deadline
from .reading_choices import bind_choice_slots
from .reading_editorial import EDITORIAL_POLICY
from .reading_evidence_windows import current_question
from .reading_revision import pinned
from pathlib import Path
router=APIRouter()
PRIVATE={'Cache-Control':'private, no-store'}
STAFF=('teacher','admin','owner')
OMISSIONS={'reading105:test:08':('t08-p2-european-heat-wave',14),
'reading105:test:12':('t12-p1-how-printed-books-began',14),
'reading105:test:30':('t30-p1-the-terracotta-army',16),
'reading105:test:31':('t31-p1-this-is-very-much-the-story-of-a-story',14)}

def is_live(r):return bool(r and (r['publication_state']=='published' or (r['publication_state']=='scheduled' and r['publish_at'] and r['publish_at']<=datetime.now(timezone.utc))))
def norm(s):
 return re.sub(r'\.$','',collapse(trim(s).lower().replace('\u2018',"'").replace('\u2019',"'").replace('\u02bc',"'").replace('\u2013','-').replace('\u2014','-').replace('_',' ')))
def matches(a,b):
 a=norm(a);b=norm(b)
 if not a:return False
 if a==b:return True
 def label(s):
  m=re.match(r'^([a-z])\s*-\s*\S',s)
  return m.group(1) if m else None
 la=label(a);lb=label(b)
 return (la is not None and lb is not None and la==lb) or (la is not None and la==b) or (lb is not None and lb==a)

READING_TYPES=json.loads(Path(__file__).with_name('reading_question_types.json').read_text())
TYPE_IDS={alias.lower():kind for kind,aliases,_ in READING_TYPES for alias in [kind,*aliases]}

def choice_shape(value):
 value=trim(value)
 matched=re.match(r'^((?:[ivx]+|[a-z]))\s*[)—–.:\-]\s*(.+)$',value,re.I|re.ASCII)
 if matched:return matched[1].lower(),collapse(trim(matched[2])).lower()
 if re.fullmatch(r'(?:[ivx]+|[a-z])',value,re.I|re.ASCII):return value.lower(),''
 return None,collapse(value.lower())

def choice_matches(answer,key,options):
 left,text=choice_shape(answer);right,expected=choice_shape(key)
 if not left and not text:return False
 if left and right:return left==right
 if text and expected:return text==expected
 def option_label(text):
  return next((label for value in options for label,body in [choice_shape(value)] if label and body==text),None)
 return option_label(expected)==left if left and expected else option_label(text)==right if text and right else False

def align_source_choices(questions,answers):
 # A source's Choose TWO/THREE slots are unordered. Match each selected letter
 # once to its server key, preserving partial credit without duplicate points.
 result=dict(answers);groups={}
 for q in questions:
  key=(q.get('answer_constraint') or {}).get('source_multi_group')
  if key:groups.setdefault(key,[]).append(q)
 for rows in groups.values():
  rows=sorted(rows,key=lambda q:q['question_no']);available=[]
  for q in rows:
   value=result.get(str(q['id']),'').strip()
   if value and value.lower() not in [x.lower() for x in available]:available.append(value)
  pending=[]
  for q in rows:
   match=next((i for i,v in enumerate(available) if choice_matches(v,q['correct_answer'],q.get('options') or [])),None)
   if match is None:pending.append(q)
   else:result[str(q['id'])]=available.pop(match)
  for q in pending:result[str(q['id'])]=available.pop(0) if available else ''
 return result

def correct(q,answer,choices=None):
 raw=q['accepted_answers'] or []
 constraints=q['answer_constraint'] or {}
 max_words=constraints.get('max_words',constraints.get('maxWords'))
 if type(max_words) in (float,int) and exceeds_word_budget(answer,max_words,constraints):return False
 kind=TYPE_IDS.get((q['type_code'] or q['type'] or '').lower())
 if not kind:return False
 options=[]
 for index,value in enumerate(q.get('options') or choices or []):
  label,text=choice_shape(value)
  options.append((label or chr(65+index))+') '+(text or value))
 if kind in ('true_false_not_given','yes_no_not_given'):
  allowed=constraints.get('allowed_values')
  if isinstance(allowed,list) and all(isinstance(v,str) for v in allowed):
   values={collapse(trim(v).upper()).replace(' ','_') for v in allowed}
   if values=={'YES','NO','NOT_GIVEN'}:kind='yes_no_not_given'
   elif values=={'TRUE','FALSE','NOT_GIVEN'}:kind='true_false_not_given'
  valid=('YES','NO','NOT GIVEN') if kind=='yes_no_not_given' else ('TRUE','FALSE','NOT GIVEN')
  value=collapse(trim(answer)).replace('_',' ').upper()
  return value in valid and value==collapse(trim(q['correct_answer'])).replace('_',' ').upper()
 if kind=='multiple_choice_multi':
  split=lambda s:[x.strip() for x in re.split(r'[,;]|\s+and\s+',s,flags=re.I) if x.strip()]
  provided=split(answer)
  for expected in [q['correct_answer'],*raw]:
   keys=split(expected)
   number=constraints.get('selection_count',len(keys))
   remaining=keys.copy()
   for value in provided:
    match=next((i for i,key in enumerate(remaining) if choice_matches(value,key,options)),None)
    if match is not None:remaining.pop(match)
   if len(keys)==number==len(provided) and len({x.lower() for x in provided})==len(provided) and not remaining:return True
  return False
 if kind=='multiple_choice':return choice_matches(answer,q['correct_answer'],options)
 if kind.startswith('matching_') or kind=='classification':
  return choice_matches(answer,q['correct_answer'],options) or any(matches(answer,x) for x in [q['correct_answer'],*raw])
 if kind!='short_answer' and not isinstance(max_words,(float,int)) and len(words(answer))>3:return False
 return any(matches(answer,x) for x in [q['correct_answer'],*raw])

def assessment_question_selection(source,rows):
 if len(rows)==40:return rows
 miss=OMISSIONS.get(source)
 if len(rows)!=41 or not miss:return None
 omitted=[q for q in rows if q['external_id']==miss[0] and q['question_no']==miss[1]]
 return [q for q in rows if q['id']!=omitted[0]['id']] if len(omitted)==1 else None

@router.post('/api/reading/general/progress')
async def general_progress(req:Request):
 u=await core.current_user(req,active=True)
 if not u:return core.auth_error()
 b=await core.payload(req)
 if not isinstance(b,dict) or not core.uuid_value(b.get('passageId')) or not isinstance(b.get('answers'),dict) or len(b['answers'])>60 or any(not core.uuid_value(k) or not isinstance(v,str) or len(v)>500 for k,v in b['answers'].items()) or ('check' in b and type(b['check'])!=bool) or ('start' in b and type(b['start'])!=bool):return core.j({'error':'invalid_input'},400)
 if b.get('expectedUserId') is not None and b['expectedUserId']!=str(u['id']):
  return core.j({'error':'draft_owner_changed'},409,PRIVATE)
 expected=None
 if b.get('expectedDraftVersion') is not None:
  try:
   expected=datetime.fromisoformat(b['expectedDraftVersion'])
   if expected.tzinfo is None:raise ValueError()
  except (TypeError,ValueError):return core.j({'error':'invalid_input'},400,PRIVATE)
 db=await core.pool()
 async with db.acquire() as con:
  record=await con.fetchrow('''SELECT g.set_id,g.reading_mode,s.* FROM general_reading_passages g
     JOIN general_reading_sets s ON s.id=g.set_id WHERE g.passage_id=$1''',core.uuid_value(b['passageId']))
  passage=await con.fetchrow('SELECT * FROM reading_passages WHERE id=$1',core.uuid_value(b['passageId']))
  if not record or record['reading_mode']!='general_practice' or not passage or (u['role'] not in STAFF and (not is_live(record) or not is_live(passage))):return core.j({'error':'not_found'},404)
  qs=bind_choice_slots([current_question(row,passage['body_text']) for row in
      await con.fetch('SELECT * FROM reading_questions WHERE passage_id=$1',passage['id'])])
  allowed={str(q['id']) for q in qs}
  if b.get('start'):
   await con.execute('''INSERT INTO general_reading_progress(user_id,set_id,passage_id,answers)
      VALUES($1,$2,$3,'{}'::jsonb) ON CONFLICT(user_id,passage_id) DO NOTHING''',u['id'],record['set_id'],passage['id'])
   row=await con.fetchrow('SELECT * FROM general_reading_progress WHERE user_id=$1 AND passage_id=$2',u['id'],passage['id'])
   return core.j({'ok':True,'updatedAt':row_to_dict({'updatedAt':row['updated_at']})['updatedAt'], 'draftVersion':row['updated_at'].isoformat(),'score':row['score'],'total':row['total'],'result':None})
  answers={k:v[:500] for k,v in b['answers'].items() if k in allowed}
  result=None;score=None;checked=bool(b.get('check'))
  if checked:
   answers=align_source_choices(qs,answers)
   groups={g['id']:g['shared_choices'] for g in await con.fetch(
       'SELECT id,shared_choices FROM reading_question_groups WHERE passage_id=$1',passage['id'])}
   result=[{'questionId':str(q['id']),'isCorrect':correct(q,answers.get(str(q['id']),''),groups.get(q.get('group_id'))),
           'correctAnswer':q['correct_answer'],'acceptedAnswers':q['accepted_answers'] or [],
           'evidenceQuote':q['evidence_quote'],'explanation':q['explanation'].strip() if q['explanation'] and q['explanation'].strip() else None} for q in qs]
   score=sum(r['isCorrect'] for r in result)
  evidence={}
  if checked and any(answer.strip() for answer in answers.values()):
   for question, grade in zip(qs,result):
    kind=TYPE_IDS.get((question['type_code'] or question['type'] or '').lower())
    if kind:
     counts=evidence.setdefault(kind,{'correct':0,'total':0})
     counts['total']+=1
     counts['correct']+=int(grade['isCorrect'])
  save_progress='''INSERT INTO general_reading_progress(user_id,set_id,passage_id,answers,score,total,checked_at,updated_at)
      VALUES($1,$2,$3,$4::jsonb,$5,$6,CASE WHEN $7 THEN NOW() ELSE NULL END,NOW())
      ON CONFLICT(user_id,passage_id) DO UPDATE SET answers=excluded.answers,score=excluded.score,total=excluded.total,
      checked_at=excluded.checked_at,updated_at=excluded.updated_at
      WHERE ($8::timestamptz IS NULL OR general_reading_progress.updated_at=$8)
      RETURNING updated_at,score,total'''
  values=(u['id'],record['set_id'],passage['id'],json.dumps(answers),score,len(qs) if checked else None,checked,expected)
  saved=None
  if evidence:
   try:
    saved=await con.fetchrow(f'''WITH saved AS ({save_progress}), evidence AS (
      INSERT INTO study_reading_practice_evidence(user_id,passage_id,scores,checked_at)
      SELECT $1,$3,$9::jsonb,updated_at FROM saved
      ON CONFLICT(user_id,passage_id) DO UPDATE SET scores=excluded.scores,checked_at=excluded.checked_at
    ) SELECT * FROM saved''',*values,json.dumps(evidence))
   except Exception as exc:
    # During a rolling deployment, older schemas can still save and grade Reading.
    if getattr(exc,'sqlstate',None)!='42P01' or 'study_reading_practice_evidence' not in str(exc):
     raise
  if saved is None:
   saved=await con.fetchrow(save_progress,*values)
  if not saved:return core.j({'error':'draft_conflict'},409,PRIVATE)
  return core.j({'ok':True,'draftVersion':saved['updated_at'].isoformat(),'updatedAt':row_to_dict({'updatedAt':saved['updated_at']})['updatedAt'],
     'score':saved['score'],'total':saved['total'],'result':result})

@router.post('/api/reading/attempts/{id}/submit')
async def reading_submit(req:Request,id:str):
 if not core.uuid_value(id):return core.j({'error':'not_found'},404)
 u=await core.current_user(req,active=True)
 if not u:return core.auth_error()
 b=await core.payload(req)
 if not isinstance(b,dict):return core.j({'error':'invalid_input'},400)
 reason=b.get('reason','manual')
 entries=b.get('answers',[] if reason=='timeout' else None)
 expected=b.get('expectedDraftHash')
 if reason not in ('manual','timeout') or not isinstance(entries,list) or len(entries)>60 or (reason=='timeout' and entries) or any(
   not isinstance(x,dict) or not core.uuid_value(x.get('questionId')) or not isinstance(x.get('answer'),str) or js_length(x['answer'])>500 for x in entries
 ):return core.j({'error':'invalid_input'},400)
 if expected is not None and (not isinstance(expected,str) or not re.fullmatch(r'[0-9a-f]{64}',expected)):
  return core.j({'error':'invalid_input'},400)
 db=await core.pool()
 async with db.acquire() as con:
  async with con.transaction():
   attempt=await con.fetchrow('''SELECT a.*,p.suggested_minutes FROM reading_attempts a
          JOIN reading_passages p ON p.id=a.passage_id WHERE a.id=$1 AND a.user_id=$2 FOR UPDATE OF a''',core.uuid_value(id),u['id'])
   if not attempt:return core.j({'error':'not_found'},404)
   if attempt['status']=='completed':return core.j({'ok':True,'score':attempt['score'],'totalQuestions':attempt['total_questions'],'idempotent':True},headers=PRIVATE)
   if attempt['status']!='in_progress':return core.j({'error':'already_submitted'},409,PRIVATE)
   snapshot=await pinned(con,attempt)
   slots=[] if snapshot else await con.fetch('SELECT passage_id FROM reading_assessment_passages WHERE attempt_id=$1 ORDER BY passage_no',attempt['id'])
   passage_ids=[r['passage_id'] for r in slots] if slots else [attempt['passage_id']]
   metadata=None if snapshot and len(snapshot['sections'])==1 else await con.fetchrow('SELECT duration_minutes,set_id FROM reading_assessments WHERE attempt_id=$1',attempt['id'])
   duration=metadata['duration_minutes'] if metadata else attempt['suggested_minutes']
   if snapshot and not metadata:
    duration=snapshot['sections'][0]['passage']['suggested_minutes']
   deadline=reading_deadline(attempt['started_at'],duration)
   now=datetime.now(timezone.utc)
   timed_out=now>=deadline
   if reason=='timeout' and not timed_out:
    return core.j({'ok':False,'state':'in_progress',**reading_clock(deadline,now)},headers=PRIVATE)
   selected=[] if snapshot else await con.fetch('SELECT question_id FROM reading_assessment_questions WHERE attempt_id=$1 ORDER BY position',attempt['id'])
   if selected and len(selected)!=40:return core.j({'error':'not_found'},409)
   questions=([q for s in snapshot['sections'] for q in s['questions']] if snapshot else
              await con.fetch('''SELECT * FROM reading_questions WHERE passage_id=ANY($1::uuid[])''',passage_ids))
   if attempt.get('score_policy_version')==EDITORIAL_POLICY:
    questions=[current_question(row,legacy=True) for row in questions]
   required_counts={}
   for q in questions:
    gid=str(q['group_id']) if q['group_id'] else f"passage:{q['passage_id']}"
    required_counts[gid]=required_counts.get(gid,0)+1
   if snapshot:
    permitted=set(snapshot['selection'])
    questions=[q for q in questions if q['id'] in permitted]
    if len(questions)!=len(permitted):return core.j({'error':'content_revision_unavailable'},409)
   elif selected:
    permitted={r['question_id'] for r in selected};questions=[q for q in questions if q['id'] in permitted]
    if len(questions)!=40:return core.j({'error':'not_found'},409)
   groups=([g for s in snapshot['sections'] for g in s['groups']] if snapshot else
           await con.fetch('SELECT * FROM reading_question_groups WHERE passage_id=ANY($1::uuid[])',passage_ids))
   groups_map={g['id']:g for g in groups}
   allowed={str(q['id']) for q in questions}
   entered={str(core.uuid_value(x['questionId'])):x['answer'] for x in entries}
   if len(entered)!=len(entries) or not entered.keys()<=allowed:
    return core.j({'error':'invalid_input'},400)
   prior=await con.fetch('SELECT question_id,user_answer FROM reading_answers WHERE attempt_id=$1 AND is_correct IS NULL',attempt['id']) if timed_out or expected is not None else []
   saved={str(x['question_id']):x['user_answer'] for x in prior}
   if not timed_out and expected is not None:
    if expected!=draft_hash(saved) and entered!=saved:
     return core.j({'error':'draft_conflict'},409,PRIVATE)
   by_answer=saved if timed_out else entered
   by_answer=align_source_choices(questions,by_answer)
   question_ids,submitted_answers,verdicts=[],[],[]
   for question in questions:
    answer=by_answer.get(str(question['id']),'')
    group=groups_map.get(question['group_id'])
    question_ids.append(question['id'])
    submitted_answers.append(answer)
    verdicts.append(bool(correct(question,answer,group['shared_choices'] if group else None)))
   await con.execute('DELETE FROM reading_answers WHERE attempt_id=$1 AND is_correct IS NULL',attempt['id'])
   if question_ids:
    await con.execute('''INSERT INTO reading_answers(attempt_id,question_id,user_answer,is_correct)
         SELECT $1,answer.question_id,answer.value,answer.verdict
         FROM unnest($2::uuid[],$3::text[],$4::boolean[]) AS answer(question_id,value,verdict)''',
         attempt['id'],question_ids,submitted_answers,verdicts)
   score=sum(verdicts)
   await con.execute("UPDATE reading_attempts SET status='completed',score=$2,total_questions=$3,submitted_at=NOW() WHERE id=$1 AND status='in_progress'",attempt['id'],score,len(questions))
   await con.execute('''INSERT INTO activity_events(user_id,type,payload) VALUES($1,'READING_ATTEMPT_COMPLETED', $2::jsonb)''',
         u['id'],json.dumps({'attemptId':id,'score':score,'totalQuestions':len(questions)}))
   from .coin_rewards import award_answers, award_academic_test
   # Academic sets select 40 questions across three passages. Pay once for
   # the set, even when a published edition omits a question in a group.
   if metadata and metadata.get('set_id'):
    sections=snapshot['sections'] if snapshot else slots
    await award_academic_test(con,u['id'],metadata['set_id'],attempt['id'],len(sections),submitted_answers)
   else:
    grouped={}
    for q in questions:
     gid=str(q['group_id']) if q['group_id'] else f"passage:{q['passage_id']}"
     grouped.setdefault(gid,[]).append(by_answer.get(str(q['id']),''))
    for gid,given in grouped.items():
     if len(given)!=required_counts[gid]:continue
     await award_answers(con,u['id'],f"reading:{gid}",given,module='reading',activity_type='exercise',
                         parent_content_id=str(attempt['passage_id']),exercise_id=gid,evidence_id=str(attempt['id']))
 return core.j({'ok':True,'score':score,'totalQuestions':len(questions)})

def install(app):app.include_router(router)
