"""Reading catalogue, owned attempts and explicit learning-check hydration."""
from .reading_presentation import for_passage
from .reading_review_layout import current_layout
from .reading_lexical_policy import is_basic_reading_word, outside_reading_glosses, reading_glosses, paragraph_offsets
from .reading_editorial import EDITORIAL_POLICY
from .reading_evidence_windows import current_question, project_section
from .reading_revision import pinned
from .reading_draft import draft_hash, reading_clock, reading_deadline
from .reading_passage_glossary import passage_glosses, supplements_stored_glosses
import hashlib
import math
import re
from fastapi import HTTPException
from . import main as core
from .browser_common import camel, existing, identifier, live, number
from .reading_schedules import activate_reading_schedules
from .step21_reading_port import TYPE_IDS, correct
from .step21_academic_start_port import OMISSIONS, eligible
from .step17_mcq_port import staff
from .step20_retention_transitions_port import RETENTION_LEVELS

SECRET = {'correctAnswer','acceptedAnswers','evidenceQuote','explanation','answerKey'}

# The Reading 30 import replaced these five standalone passages with reviewed copies.
# Old practice links still point at the retired single-passage wrappers.
STANDALONE_REPLACEMENTS = {
    'reading105:standalone:07117a0c-16a0-567d-8cf9-d8781e2f8e21':
        'learnersarea-reading-105-child-s-play-in-medieval-england',
    'reading105:standalone:1f82de94-6423-5cf2-9b4b-6bd2e7669664':
        'learnersarea-reading-100-roller-coaster-the-great-fairground-attraction',
    'reading105:standalone:8ebdf9b8-7876-5896-b7c8-cc3191c270a7':
        'learnersarea-reading-103-tasmania-s-museum-of-old-and-new-art',
    'reading105:standalone:b89cab7d-d727-5b0b-b3ba-09eaeab212ef':
        'learnersarea-reading-101-the-contradictions-of-tourism',
    'reading105:standalone:f7b93027-ee58-5cdc-ba39-18a9f784a111':
        'learnersarea-reading-104-why-good-ideas-fail',
}


async def standalone_replacement(con, source_ref: str | None) -> list:
    external_id = STANDALONE_REPLACEMENTS.get(source_ref)
    if not external_id:
        return []
    rows = await con.fetch(f"""SELECT p.id AS passage_id, 1 AS passage_no
        FROM reading_passages p
        JOIN general_reading_passages g ON g.passage_id=p.id
        JOIN general_reading_sets s ON s.id=g.set_id
        WHERE p.external_id=$1 AND {live('p')} AND {live('s')}
          AND EXISTS(SELECT 1 FROM reading_questions q WHERE q.passage_id=p.id)
          AND NOT EXISTS(SELECT 1 FROM activity_events d
              WHERE d.type='CONTENT_DELETED' AND d.id IN
                (md5('deleted-content:'||p.id::text)::uuid, md5('deleted-content:'||s.id::text)::uuid))
        LIMIT 2""", external_id)
    return rows if len(rows) == 1 else []


def academic_question_count():
    # The existing start endpoint omits exactly one reviewed item in four
    # 41-question sources. Keep those valid assessments visible in the library.
    cases = ' '.join("WHEN '"+source+"' THEN (p.external_id='"+external+"' AND q.question_no="+str(number)+")"
                     for source,(external,number) in OMISSIONS.items())
    total = '(SELECT count(*) FROM reading_questions q JOIN general_reading_passages g ON g.passage_id=q.passage_id WHERE g.set_id=s.id)'
    return f'''({total}=40 OR ({total}=41 AND (SELECT count(*) FROM reading_questions q
      JOIN general_reading_passages g ON g.passage_id=q.passage_id
      JOIN reading_passages p ON p.id=q.passage_id WHERE g.set_id=s.id
      AND NOT coalesce(CASE s.source_ref {cases} ELSE false END,false))=40))'''


async def academic_catalogue(con,user):
    rows=await con.fetch(f"""SELECT s.id,s.title,s.created_at FROM general_reading_sets s WHERE {live('s')}
      AND (SELECT count(*) FROM general_reading_passages g WHERE g.set_id=s.id)=3
      AND NOT EXISTS(SELECT 1 FROM general_reading_passages g JOIN reading_passages p ON p.id=g.passage_id WHERE g.set_id=s.id AND (g.passage_no NOT IN (1,2,3) OR NOT {live('p')} OR NOT EXISTS(SELECT 1 FROM reading_questions q WHERE q.passage_id=p.id)))
      AND {academic_question_count()}
      AND NOT EXISTS(SELECT 1 FROM activity_events d WHERE d.id=md5('deleted-content:'||s.id::text)::uuid AND d.type='CONTENT_DELETED')
      ORDER BY (s.source_ref LIKE 'reading30:%'), CASE WHEN s.source_ref LIKE 'reading30:%' THEN substring(s.source_ref from '[0-9]+$')::int ELSE 0 END, (SELECT min(p.test_no) FROM general_reading_passages g JOIN reading_passages p ON p.id=g.passage_id WHERE g.set_id=s.id) NULLS LAST,
        (SELECT min(p.external_id) FROM general_reading_passages g JOIN reading_passages p ON p.id=g.passage_id WHERE g.set_id=s.id) NULLS LAST,s.created_at,s.id""")
    if not rows:return []
    ids=[r['id'] for r in rows]
    slots=await con.fetch('SELECT g.set_id,g.passage_no,p.title FROM general_reading_passages g JOIN reading_passages p ON p.id=g.passage_id WHERE g.set_id=ANY($1::uuid[]) ORDER BY g.passage_no',ids)
    states=await con.fetch("""SELECT DISTINCT ON (a.set_id) a.set_id,r.id,r.status,r.total_questions,
      (SELECT count(DISTINCT x.question_id)::int FROM reading_answers x WHERE x.attempt_id=r.id AND btrim(coalesce(x.user_answer,''))<>'') answered_count,
      EXISTS(SELECT 1 FROM reading_assessments done JOIN reading_attempts x ON x.id=done.attempt_id WHERE done.set_id=a.set_id AND x.user_id=$1 AND x.status='completed') completed
      FROM reading_assessments a JOIN reading_attempts r ON r.id=a.attempt_id
      WHERE r.user_id=$1 AND a.set_id=ANY($2::uuid[]) ORDER BY a.set_id,r.started_at DESC,r.id DESC""",user['id'],ids)
    by_id={r['set_id']:r for r in states};previous=True;result=[]
    for row in rows:
        state=by_id.get(row['id'])
        result.append({'id':str(row['id']),'title':row['title'],'locked':not staff(user) and not previous,
          'assessmentStatus':state['status'] if state else 'not_started','attemptId':str(state['id']) if state else None,
          'answeredCount':state['answered_count'] if state else 0,'totalQuestions':state['total_questions'] if state else 40,
          'passages':[camel({k:s[k] for k in ('passage_no','title')}) for s in slots if s['set_id']==row['id']]})
        previous=previous and bool(state and state['completed'])
    return result

async def academic_locked(con,user,row):
    if staff(user):return False
    return next((item['locked'] for item in await academic_catalogue(con,user) if item['id']==str(row['id'])),True)


def public_question(row, reveal=False):
    r = camel(row)
    return r if reveal else {k:v for k,v in r.items() if k not in SECRET}


async def section(con, passage_id, reveal=False, inline_glosses=False, *, current_edition=True):
    passage = await con.fetchrow('SELECT * FROM reading_passages WHERE id=$1',passage_id)
    if not passage: raise HTTPException(404,'not_found')
    questions = await con.fetch('SELECT * FROM reading_questions WHERE passage_id=$1 ORDER BY "order",id',passage_id)
    groups = await con.fetch('SELECT * FROM reading_question_groups WHERE passage_id=$1 ORDER BY position,id',passage_id)
    paragraphs = await con.fetch('SELECT * FROM reading_passage_paragraphs WHERE passage_id=$1 ORDER BY position,id',passage_id)
    if inline_glosses:
        body = passage['body_text']
        paragraphs = paragraph_offsets(body, paragraphs)
        contextual = passage_glosses(passage_id, body)
        occurrences = [row for row in contextual or [] if not is_basic_reading_word(row['surface_form'])]
        if contextual is None or supplements_stored_glosses(passage_id):
            stored = await con.fetch('''SELECT o.id,o.start_char,o.end_char,o.surface_form,
               l.definition_en,l.translation_uz,l.part_of_speech
               FROM lexical_occurrences o JOIN lexemes l ON l.id=o.lexeme_id
               WHERE o.passage_id=$1 AND o.resolution_status='resolved'
               ORDER BY o.start_char,o.end_char,o.id''', passage_id)
            occurrences = reading_glosses(body, occurrences + outside_reading_glosses(stored, occurrences))
        occurrences = [
            {'id':row['id'],'start_char':row['start_char'],'end_char':row['end_char'],
             'surface_form':row['surface_form'],'definition_en':row['definition_en'],
             'translation_uz':row['translation_uz'],'part_of_speech':row['part_of_speech']}
            for row in occurrences
        ]
    else:
        occurrences = await con.fetch('SELECT id,start_char,end_char,surface_form FROM lexical_occurrences WHERE passage_id=$1',passage_id)
    if current_edition == EDITORIAL_POLICY:
        questions = [current_question(q, passage['body_text'],legacy=True) for q in questions]
    elif current_edition:
        passage,questions,groups,paragraphs,occurrences=project_section(
            passage,questions,groups,paragraphs,occurrences)
    layout=for_passage(passage_id)
    if current_edition and current_edition != EDITORIAL_POLICY:
        layout=current_layout(layout,passage)
    group_rows=[{**camel(r),**({'sourceHtml':layout['groups'][str(r['id'])]} if str(r['id']) in layout.get('groups',{}) else {})} for r in groups]
    return {'passage':{**camel(passage),**({'sourceHtml':layout['passageHtml']} if layout.get('passageHtml') else {})},'questions':[public_question(r,reveal) for r in questions],'groups':group_rows,'paragraphs':[camel(r) for r in paragraphs],'occurrences':[camel(r) for r in occurrences]}


async def attempt(con, uid, id):
    row = await con.fetchrow('SELECT * FROM reading_attempts WHERE id=$1 AND user_id=$2',id,uid)
    if not row: raise HTTPException(404,'not_found')
    metadata = await con.fetchrow('SELECT title,duration_minutes FROM reading_assessments WHERE attempt_id=$1',id)
    slots = await con.fetch('SELECT passage_id FROM reading_assessment_passages WHERE attempt_id=$1 ORDER BY passage_no',id)
    if slots and len(slots)!=3: raise HTTPException(409,'invalid_assessment_membership')
    ids = [r['passage_id'] for r in slots] or [row['passage_id']]
    snapshot = await pinned(con, row)
    if snapshot:
        selected = set(snapshot['selection'])
        sections = []
        for source in snapshot['sections']:
            layout = source['layout']
            passage = camel(source['passage'])
            if layout.get('passageHtml'):
                passage['sourceHtml'] = layout['passageHtml']
            groups = [camel(g) for g in source['groups']]
            for group in groups:
                if group['id'] in layout.get('groups', {}):
                    group['sourceHtml'] = layout['groups'][group['id']]
            sections.append({'passage':passage, 'groups':groups,
                'questions':[public_question(q,row['status']=='completed') for q in source['questions']
                             if q['id'] in selected],
                'paragraphs':[camel(r) for r in source['paragraphs']],
                'occurrences':[camel(r) for r in source['occurrences']]})
        if [s['passage']['id'] for s in sections] != list(map(str,ids)):
            raise HTTPException(409,'invalid_assessment_membership')
    else:
        sections = [await section(con,p,row['status']=='completed',
                                  current_edition=EDITORIAL_POLICY if row.get('score_policy_version')==EDITORIAL_POLICY else False) for p in ids]
        selected = await con.fetch('SELECT question_id FROM reading_assessment_questions WHERE attempt_id=$1 ORDER BY position',id)
    if selected and not snapshot:
        if len(selected)!=40: raise HTTPException(409,'invalid_assessment_membership')
        allowed = {str(r['question_id']) for r in selected}
        for s in sections: s['questions'] = [q for q in s['questions'] if q['id'] in allowed]
        if sum(len(s['questions']) for s in sections)!=40: raise HTTPException(409,'invalid_assessment_membership')
    offset = 0
    for s in sections:
        numbers = {q.get('questionNo') or q['order']:offset+i+1 for i,q in enumerate(s['questions'])}
        for i,q in enumerate(s['questions']):
            q['sourceQuestionNo'] = q.get('questionNo')
            q['order'] = offset+i+1
            if metadata: q['questionNo'] = offset+i+1
        if metadata:
            for g in s['groups']:
                for key in ('fromQuestionNo','toQuestionNo'): g[key] = numbers.get(g.get(key),g.get(key))
        offset += len(s['questions'])
    first = sections[0]
    passage = dict(first['passage'])
    if metadata:
        passage.update(title=metadata['title'],suggestedMinutes=metadata['duration_minutes'])
        if row['status']!='in_progress': passage['bodyText'] = '\n\n'.join(s['passage']['title']+'\n\n'+s['passage']['bodyText'] for s in sections)
    occurrences = first['occurrences']
    if metadata:
        occurrences = []
        prefix = 0
        for s in sections:
            start = prefix+len(s['passage']['title'])+2
            occurrences.extend({**o,'startChar':o['startChar']+start,'endChar':o['endChar']+start} for o in s['occurrences'])
            prefix += len(s['passage']['title'])+2+len(s['passage']['bodyText'])+2
    answers = [camel(r) for r in await con.fetch('SELECT id,question_id,user_answer,is_correct FROM reading_answers WHERE attempt_id=$1',id)]
    token=draft_hash({a['questionId']:a['userAnswer'] for a in answers if a['isCorrect'] is None})
    clock=reading_clock(reading_deadline(row['started_at'],passage['suggestedMinutes']))
    return {'kind':'attempt','detail':{'attempt':camel(row),**clock,'draftHash':token,'sections':sections,'passage':passage,'questions':[q for s in sections for q in s['questions']],'groups':[g for s in sections for g in s['groups']],'paragraphs':first['paragraphs'],'occurrences':occurrences,'answers':answers}}


def canonical_sql():
    # Registry constants only; request values are always parameters.
    return 'CASE lower(COALESCE(q.type_code,q.type::text)) ' + ' '.join("WHEN '"+key.replace("'","''")+"' THEN '"+value+"'" for key,value in TYPE_IDS.items()) + ' ELSE NULL END'


def general_library_order(rows):
    """Shuffle each passage column independently; own unfinished work comes first.

    IDs, passage numbers, assessment membership and saved answers remain intact.
    The 1/2/3 columns are interleaved; any surplus legacy slots follow at the end.
    """
    columns={n:[] for n in (1,2,3)};other=[]
    for row in rows:
        (columns[row['passage_no']] if row['passage_no'] in columns else other).append(row)
    for column in columns.values():
        column.sort(key=lambda row:(0 if row.get('status')=='in_progress' else 1,
            hashlib.sha256(f"general-passage-order-v2:{row['id']}".encode()).hexdigest()))
    return [columns[n][i] for i in range(max((len(c) for c in columns.values()),default=0))
            for n in (1,2,3) if i<len(columns[n])] + other


async def library(con, uid, q):
    args = [uid]
    conds = [live('p'),live('s')]
    status = q.get('status','')
    if status in ('passage1','passage2','passage3'):
        args.append(int(status[-1]));conds.append(f'g.passage_no=${len(args)}')
    if q.get('q','').strip():
        escaped = re_escape_like(q['q'].strip())
        args.append('%'+escaped+'%');conds.append(f'p.title ILIKE ${len(args)}')
    if q.get('topic','').strip():
        args.append(q['topic'].strip());conds.append(f'p.topic_code=${len(args)}')
    if q.get('type','').strip():
        value = q['type'].strip()
        canonical = TYPE_IDS.get(value.lower())
        args.append(canonical or value)
        conds.append(f'EXISTS(SELECT 1 FROM reading_questions q WHERE q.passage_id=p.id AND '+(canonical_sql() if canonical else 'q.type_code')+f'=${len(args)})')
    if status == 'completed': conds.append('r.checked_at IS NOT NULL')
    if status == 'in_progress': conds.append('r.passage_id IS NOT NULL AND r.checked_at IS NULL')
    if status == 'not_started': conds.append('r.passage_id IS NULL')
    source = ' FROM general_reading_passages g JOIN general_reading_sets s ON s.id=g.set_id JOIN reading_passages p ON p.id=g.passage_id LEFT JOIN general_reading_progress r ON r.passage_id=p.id AND r.user_id=$1 WHERE '+' AND '.join(conds)
    total = await con.fetchval('SELECT count(*)::int'+source,*args)
    pages = 1; page = 1
    rows = await con.fetch('''SELECT p.id,p.title,p.test_no,p.external_id,g.passage_no,p.topic_code,p.suggested_minutes,g.set_id,
      (SELECT count(*)::int FROM reading_questions q WHERE q.passage_id=p.id) question_count,
      (SELECT count(*)::int FROM reading_questions q WHERE q.passage_id=p.id AND btrim(coalesce(r.answers->>q.id::text,''))<>'') answered_count,
      CASE WHEN r.checked_at IS NOT NULL THEN 'completed' WHEN r.passage_id IS NOT NULL THEN 'in_progress' ELSE 'not_started' END status,
      CASE WHEN r.checked_at IS NOT NULL THEN r.score END last_score,NULL::uuid last_attempt_id'''+source+f' ORDER BY p.test_no NULLS LAST,p.external_id NULLS LAST,s.created_at,g.passage_no,p.id',*args)
    rows = general_library_order(rows)
    topics = await con.fetch(f'SELECT p.topic_code code,count(*)::int count FROM reading_passages p WHERE {live("p")} AND p.topic_code IS NOT NULL GROUP BY p.topic_code ORDER BY p.topic_code')
    types = await con.fetch(f'SELECT {canonical_sql()} code,count(DISTINCT p.id)::int count FROM reading_passages p JOIN reading_questions q ON q.passage_id=p.id WHERE {live("p")} GROUP BY code')
    return {'filter':{'query':q.get('q',''),'topic':q.get('topic',''),'type':q.get('type',''),'status':status},'facets':{'topics':[dict(r) for r in topics],'types':[dict(r) for r in types if r['code']]},'library':{'items':[camel({k:v for k,v in r.items() if k!='external_id'}) for r in rows],'total':total,'page':page,'pageCount':pages},'facetsUnavailable':False,'libraryUnavailable':False}


def re_escape_like(s):
    return ''.join('\\'+c if c in '%_\\' else c for c in s)


async def read(req, user, path, q):
    uid = user['id']
    if path == '/app/reading/retention/session':
        path = '/app/reading/retention'
    if path == '/app/reading/retention':
        # Each read owns one region. A history/summary outage must not remove
        # the level selector or the learner's still valid reading session.
        values = {}
        level = q.get('level')
        attempts = 'attempts?level=' + level if level in RETENTION_LEVELS else 'attempts'
        for region, endpoint in (('session',attempts),('summary','summary'),('history','history')):
            try:
                values[region] = await existing(req, '/api/retention/'+endpoint)
            except Exception as error:
                if isinstance(error, HTTPException) and error.status_code in (401,403):
                    raise
                import logging
                logging.getLogger(__name__).warning('Retention %s read failed', region, exc_info=True)
                values[region] = None
        session = values['session']
        return {'initial':session.get('active') if session else None,
                'sessionFailed':session is None,'summary':values['summary'],'history':values['history']}
    if path.startswith('/app/reading/retention/results/'):
        id = identifier(path.rsplit('/',1)[1])
        data = await existing(req,f'/api/retention/attempts/{id}')
        return {'kind':'result','payload':data} if data['phase'] in ('completed','timed_out') else {'kind':'live'}
    db = await core.pool()
    async with db.acquire() as con:
        await activate_reading_schedules(con)
        if path == '/app/reading/history':
            rows = await con.fetch("""SELECT a.id,a.status,a.score,a.total_questions,a.started_at,a.submitted_at,
                coalesce(s.title,v.title,p.title) title FROM reading_attempts a JOIN reading_passages p ON p.id=a.passage_id
                LEFT JOIN reading_assessments s ON s.attempt_id=a.id
                LEFT JOIN content_versions v ON v.id=a.content_version_id AND v.content_type='attempt_snapshot'
                WHERE a.user_id=$1 ORDER BY a.started_at DESC""",uid)
            return {'rows':[{'attempt':camel({k:r[k] for k in ('id','status','score','total_questions','started_at','submitted_at')}),'passage':{'title':r['title']}} for r in rows]}
        if path.startswith('/app/reading/attempts/'):
            return await attempt(con,uid,identifier(path.rsplit('/',1)[1]))
        if path == '/app/reading/general':
            return await library(con,uid,q)
        if path == '/app/reading/academic':
            return {'sets':await academic_catalogue(con,user)}
        if path.startswith(('/app/reading/general/','/app/reading/academic/')):
            id = identifier(path.rsplit('/',1)[1]); academic = '/academic/' in path
            row = await con.fetchrow(f'''SELECT id,title,description,source_ref,created_at FROM general_reading_sets WHERE id=$1 AND {live()}
              AND NOT EXISTS(SELECT 1 FROM activity_events d WHERE d.id=md5('deleted-content:'||general_reading_sets.id::text)::uuid AND d.type='CONTENT_DELETED')''',id)
            if not row: raise HTTPException(404,'not_found')
            slots = await con.fetch(f'SELECT g.passage_id,g.passage_no FROM general_reading_passages g JOIN reading_passages p ON p.id=g.passage_id WHERE g.set_id=$1 AND {live("p")} ORDER BY g.passage_no',id)
            if len(slots)!=await con.fetchval('SELECT count(*)::int FROM general_reading_passages WHERE set_id=$1',id): raise HTTPException(404,'not_found')
            if not slots and not academic:
                slots = await standalone_replacement(con, row['source_ref'])
            if not slots:
                raise HTTPException(404,'not_found')
            if academic:
                if not await eligible(con,row): raise HTTPException(404,'not_found')
                if await academic_locked(con,user,row): raise HTTPException(403,'sequence_locked')
                return {'set':camel({k:row[k] for k in ('id','title','description')}),'passages':[{'passageNo':s['passage_no'],'title':await con.fetchval('SELECT title FROM reading_passages WHERE id=$1',s['passage_id'])} for s in slots]}
            passages, progress = [], {}
            for slot in slots:
                s = await section(con,slot['passage_id'],inline_glosses=True)
                p = s['passage']; pid = p['id']
                saved = await con.fetchrow('SELECT * FROM general_reading_progress WHERE user_id=$1 AND passage_id=$2',uid,pid)
                if saved:
                    result = None
                    if saved['checked_at']:
                        qs = await con.fetch('SELECT * FROM reading_questions WHERE passage_id=$1 ORDER BY "order"',pid)
                        qs = [current_question(q,p['bodyText']) for q in qs]
                        group_map = {g['id']:g for g in s['groups']}
                        result = [{'questionId':str(question['id']),'isCorrect':correct(question,(saved['answers'] or {}).get(str(question['id']),''),(group_map.get(str(question['group_id'])) or {}).get('sharedChoices')),'correctAnswer':question['correct_answer'],'acceptedAnswers':question['accepted_answers'] or [],'evidenceQuote':question['evidence_quote'],'explanation':question['explanation']} for question in qs]
                        if saved['total']!=len(qs) or sum(r['isCorrect'] for r in result)!=saved['score']:
                            result = None
                    progress[pid] = {'draftVersion':saved['updated_at'].isoformat() if saved.get('updated_at') else None,'answers':saved['answers'],'score':saved['score'],'total':saved['total'],'checked':bool(saved['checked_at']),'result':result}
                passages.append({'passageNo':slot['passage_no'],'passageId':pid,'title':p['title'],'body':p['bodyText'],'sourceHtml':p.get('sourceHtml'),'paragraphs':s['paragraphs'],'questions':s['questions'],'groups':s['groups'],'occurrences':s['occurrences']})
            return {'set':camel({k:row[k] for k in ('id','title','description')}),'passages':passages,'initialProgress':progress}
        if path == '/app/reading': return {}
    raise HTTPException(404,'not_found')
