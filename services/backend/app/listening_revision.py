"""Pinned Listening keys and prompts; legacy drift is held instead of misgraded."""
import json,re
from fastapi import HTTPException

def plain(value):return json.loads(value) if isinstance(value,str) else value
def normal(value):return re.sub(r'\s+',' ',str(value or '').strip().lower())

def question_snapshot(data):
    """Normalize CMS and imported snapshots while keeping stored revisions immutable."""
    if not isinstance(data, dict) or not isinstance(data.get('questions'), list):
        raise HTTPException(409, 'content_revision_unavailable')
    if data.get('questionSchemaVersion', 1) != 1:
        raise HTTPException(409, 'content_revision_unavailable')
    legacy_cms = any(isinstance(q, dict) and 'order' in q for q in data['questions'])
    if legacy_cms and not all(isinstance(q, dict) and 'order' in q for q in data['questions']):
        raise HTTPException(409, 'content_revision_unavailable')
    questions, numbers = [], set()
    for row in data['questions']:
        if not isinstance(row, dict):
            raise HTTPException(409, 'content_revision_unavailable')
        if legacy_cms:
            q = {**row, 'number': row['order'], 'text': row.get('questionText'),
                 'key': row.get('correctAnswer'), 'evidence': {'why': row.get('explanation')}}
        else:
            q = dict(row)
        number = q.get('number')
        if (type(number) is not int or number < 1 or number in numbers
            or any(not isinstance(q.get(field), str) or not q[field].strip() for field in ('text', 'key'))):
            raise HTTPException(409, 'content_revision_unavailable')
        numbers.add(number)
        for field in ('alternatives', 'options'):
            values = q.get(field)
            if values is None:
                q[field] = []
            elif not isinstance(values, list) or any(not isinstance(value, str) for value in values):
                raise HTTPException(409, 'content_revision_unavailable')
        pair = q.get('pair', [])
        if not isinstance(pair, list) or any(type(value) is not int for value in pair):
            raise HTTPException(409, 'content_revision_unavailable')
        q['pair'] = pair
        q.setdefault('section', data.get('sectionNo') or (number - 1) // 10 + 1)
        q.setdefault('instruction', 'Answer the question.')
        questions.append(q)
    if any(set(q['pair']) - numbers for q in questions):
        raise HTTPException(409, 'content_revision_unavailable')
    return {**data, 'questions': questions, **({'questionSchemaVersion': 1} if legacy_cms else {})}


async def revision_package(con,attempt,current=None):
    if not attempt.get('content_version_id'):return current
    row=await con.fetchrow("SELECT content_snapshot,target_id FROM content_versions WHERE id=$1 AND module='listening'",attempt['content_version_id'])
    data=plain(row['content_snapshot']) if row else None
    if row is None or row['target_id'] is not None and str(row['target_id'])!=str(attempt['test_id']):
        raise HTTPException(409,'content_revision_unavailable')
    return question_snapshot(data)

def revision_rows(package,rows):
    source={q.get('number'):q for q in package['questions'] if isinstance(q,dict)}
    if len(source)!=len(package['questions']) or len(source)!=len(rows):raise HTTPException(409,'content_revision_unavailable')
    result=[]
    for row in rows:
        q=source.get(row['order']);key=q.get('key') if q else None
        if not q or not isinstance(key,str) or not key.strip() or normal(q.get('text'))!=normal(row['question_text']):raise HTTPException(409,'content_revision_unavailable')
        choices=q.get('options') or []
        allowed=[key,*q.get('alternatives',[])]
        allowed.extend(option for option in choices if any(re.match(r'^'+re.escape(str(k))+r'(?:\s|[).])',option,re.I) for k in allowed.copy()))
        if normal(row['correct_answer']) not in {normal(v) for v in allowed}:raise HTTPException(409,'content_revision_unavailable')
        explanation=(q.get('evidence') or {}).get('why')
        result.append({**dict(row),'question_text':q['text'],'correct_answer':row['correct_answer'],
                       'accepted_answers':allowed,
                       'explanation':explanation if isinstance(explanation,str) and explanation.strip() else row.get('explanation')})
    return result
