"""Published Exam Mode sources for immutable Mock material bindings.

Catalogue is deliberately limited to full Listening tests, Academic Reading sets,
and the same published Writing prompts shown in the Writing Exam picker.
"""
import json
import re
import uuid
from urllib.parse import urlsplit

from fastapi import HTTPException

from .listening_exam_clock import source_exam_duration, split_recording_parts
from .listening_runtime import corrected_answer, question_stem
from .listening_revision import question_snapshot, revision_package, revision_rows

from .browser_common import live
from .browser_listening import NOT_DELETED, PRODUCT_SQL
from .browser_reading import academic_question_count
from .step17_mcq_port import available_set
from .step21_academic_start_port import eligible
from .reading_evidence_windows import project_section
from .step21_reading_port import TYPE_IDS
from .writing_exam_bank import catalogue as writing_exam_catalogue


def _plain(value):
    return json.loads(json.dumps(value, ensure_ascii=False, default=str))


def _payload(value):
    if isinstance(value, str):
        return json.loads(value)
    return value if isinstance(value, dict) else {}


def _payload_list(value):
    if isinstance(value,str):
        value=json.loads(value)
    return value if isinstance(value,list) else []


def _has_audio(row, package):
    audio = package.get('audio') if isinstance(package.get('audio'), dict) else {}
    key = row.get('audio_object_key')
    return (row.get('audio_url') or package.get('audioUrl') or audio.get('url')
            or (('/api/resources/' + key) if isinstance(key, str) and key else None))


def restore_linked_listening(payload, source_id=None, audio_key=None, *, version_id=None):
    """Repair the presentation of frozen source links, keeping question IDs and keys."""
    audio = payload.get('audioUrl') or payload.get('audio_url')
    if isinstance(audio,str):
        try:
            path = urlsplit(audio).path
        except ValueError:
            path = ''
        key = path.removeprefix('/api/resources/')
        match = re.fullmatch(r'listening/academic/test-(\d{2})/(?:full|part-1)\.mp3', key)
        if match:
            source_id = source_id or f'listening-test-{int(match[1])}'
            audio_key = audio_key or key
    if source_id in ('listening-test-1','listening-test-8'):
        test_number = int(source_id.rsplit('-',1)[-1])

        def fix(row, field, number):
            text = row.get(field)
            stem = question_stem(test_number, number, text)
            return {**row, field:stem} if stem != text else row

        updated = []
        for question in payload.get('questions', []):
            number = question.get('order')
            field = 'questionText' if 'questionText' in question else 'question_text'
            updated.append(fix(question, field, number) if type(number) is int else question)
        numbers = {str(q.get('id')):q.get('order') for q in updated}
        groups = []
        for group in payload.get('groups', []):
            members = group.get('questionIds') or []
            number = numbers.get(str(members[0])) if members else None
            groups.append(fix(group, 'prompt', number) if type(number) is int else group)
        payload = {**payload, 'questions':updated, **({'groups':groups} if 'groups' in payload else {})}
    if source_id == 'listening-test-17':
        updated = []
        for row in payload.get('questions', []):
            field = 'correctAnswer' if 'correctAnswer' in row else 'correct_answer'
            key = corrected_answer(source_id, row.get('order'), row.get(field))
            updated.append({**row, field:key, 'alternatives':[]} if key != row.get(field) else row)
        payload = {**payload, 'questions':updated}
    if source_id == 'listening-test-25':
        from .listening_recording import playback_url
        payload = {**payload, 'audioUrl':playback_url(audio)}
    clips = split_recording_parts(source_id, audio_key)
    if clips:
        tracks = [
            {'url':f'/api/mocks/media/{version_id}?part={index}' if version_id else '/api/resources/'+item['objectKey'],
             'duration':item['durationSeconds']}
            for index,item in enumerate(clips,1)
        ]
        payload = {**payload, 'audioUrl':tracks[0]['url'], 'recordingParts':tracks}
    return payload


async def existing_catalogue(con):
    # The Academic full-test product excludes MCQ programmes, exercise formats,
    # General sections, script completion, and other activity-only records.
    listening = await con.fetch(f"""
        SELECT t.id,t.title FROM listening_tests t
        JOIN listening_packages p ON p.test_id=t.id
        WHERE {live('t')} AND {NOT_DELETED}
          AND ({PRODUCT_SQL})='academic_full_test'
          AND CASE WHEN jsonb_typeof(p.payload->'questions')='array'
                   THEN jsonb_array_length(p.payload->'questions') ELSE 0 END=40
          AND CASE WHEN jsonb_typeof(p.payload->'sections')='array'
                   THEN jsonb_array_length(p.payload->'sections') ELSE 0 END=4
          AND COALESCE(NULLIF(t.audio_url,''),NULLIF(p.payload->>'audioUrl',''),
                       NULLIF(p.payload->'audio'->>'url',''),NULLIF(p.audio_object_key,'')) IS NOT NULL
        ORDER BY t.source_ref,t.id LIMIT 300
    """)
    # These are the exact Academic Exam set sources; General Reading's practice
    # materials are not consulted. The existing 41->40 exception is retained.
    reading = await con.fetch(f"""
        SELECT s.id,s.title FROM general_reading_sets s
        WHERE {live('s')}
          AND (SELECT COUNT(*) FROM general_reading_passages g WHERE g.set_id=s.id)=3
          AND NOT EXISTS (
             SELECT 1 FROM general_reading_passages g
             JOIN reading_passages p ON p.id=g.passage_id
             WHERE g.set_id=s.id AND (g.passage_no NOT IN (1,2,3) OR
                 NOT ({live('p')}) OR
                 NOT EXISTS(SELECT 1 FROM reading_questions q WHERE q.passage_id=p.id))
          )
          AND {academic_question_count()}
          AND NOT EXISTS (SELECT 1 FROM activity_events d WHERE
              d.id=md5('deleted-content:'||s.id::text)::uuid AND d.type='CONTENT_DELETED')
        ORDER BY s.created_at,s.id LIMIT 300
    """)
    writing_rows = await con.fetch(f"""
        SELECT p.id,p.task_type,p.category,p.prompt,p.source_ref FROM writing_prompts p
        WHERE p.is_active AND {live('p')}
          AND NOT EXISTS(SELECT 1 FROM activity_events e WHERE
              e.id=md5('deleted-content:'||p.id::text)::uuid AND e.type='CONTENT_DELETED')
        ORDER BY p.created_at DESC,p.id LIMIT 2000
    """)
    exam = writing_exam_catalogue(writing_rows)
    return {
        'listening': [{'id': str(r['id']), 'title': r['title']} for r in listening],
        'reading': [{'id': str(r['id']), 'title': r['title']} for r in reading],
        'writingTask1': [{'id': q['id'], 'title': q['title']}
                         for q in exam['questions'] if q['taskType']=='task1'],
        'writingTask2': [{'id': q['id'], 'title': q['title']}
                         for q in exam['questions'] if q['taskType']=='task2'],
    }


async def source_snapshot(con, slot: str, source_id: uuid.UUID):
    """Read only published, canonical content and freeze its actual answer keys."""
    from . import mock_system_port as mock
    if slot == 'listening':
        row = await con.fetchrow(f"""
            SELECT t.id,t.title,t.audio_url,p.payload,p.audio_object_key,p.source_id,
                   ({PRODUCT_SQL}) AS product
            FROM listening_tests t JOIN listening_packages p ON p.test_id=t.id
            WHERE t.id=$1 AND {live('t')} AND {NOT_DELETED}
        """, source_id)
        if not row or row['product']!='academic_full_test':
            return None
        package = _payload(row['payload'])
        version = await con.fetchval("""SELECT id FROM content_versions
            WHERE module='listening' AND status='published'
            AND (target_id=$1 OR (target_id IS NULL AND content_type='full_test' AND source_ref=$2))
            ORDER BY (target_id IS NOT NULL) DESC,version_no DESC LIMIT 1""", source_id,row['source_id'])
        try:
            package = question_snapshot(await revision_package(con,{'content_version_id':version,'test_id':source_id},package))
        except HTTPException:
            return None
        if len(package.get('sections') or [])!=4 or len(package['questions'])!=40:
            return None
        audio = _has_audio(dict(row), package)
        if not audio:
            return None
        selected = await available_set(con, source_id)
        if len(selected)!=40:
            return None
        raw_questions = await con.fetch("""
            SELECT id,"order",question_text,type,type_code,options,correct_answer,explanation
            FROM listening_questions WHERE test_id=$1 ORDER BY "order",id
        """, source_id)
        selected_rows = [q for q in raw_questions if str(q['id']) in selected]
        try:
            revision_rows(package, selected_rows)
        except HTTPException:
            return None
        source_questions = {q['number']:q for q in package['questions']}
        groups, questions = {}, []
        for row_q in selected_rows:
            number = row_q['order']
            q = source_questions[number]
            qid = str(row_q['id'])
            part = q['section']
            rule = {**_payload(q.get('answerConstraint') or q.get('answer_constraint'))}
            max_words = q.get('maxWords',q.get('max_words'))
            if type(max_words) is int:
                rule.setdefault('max_words', max_words)
            if isinstance(q.get('allowedValues'), list):
                rule.setdefault('allowed_values', q['allowedValues'])
            type_code = q.get('typeCode') or row_q['type_code'] or q.get('kind') or row_q['type']
            options = q['options'] or _payload_list(row_q['options'])
            question = {'id':qid, 'order':number, 'part':part, 'questionText':q['text'],
                'type':row_q['type'], 'typeCode':type_code, 'options':options,
                'correctAnswer':q['key'], 'explanation':(q.get('evidence') or {}).get('why') or row_q['explanation'],
                'alternatives':q['alternatives'], 'pair':q['pair'], 'answerConstraint':rule,
                'instruction':q.get('instruction'), 'sourceScoring':'listening-package-v1'}
            if isinstance(q.get('stimulusText'),str):
                question['stimulusText']=q['stimulusText']
            members = sorted(set([number, *q['pair']]))
            if len(members)>1 and options and ('mcq' in type_code or 'choice' in type_code):
                group_id = 'choice-' + str(members[0])
                group = groups.setdefault(group_id, {'id':group_id,'part':part,
                    'type':'multiple_choice_multi','title':f'Questions {members[0]}–{members[-1]}',
                    'instructions':q.get('instruction'),'prompt':q['text'],'options':options,
                    'selectionCount':len(members),'questionIds':[]})
                group['questionIds'].append(qid)
                question['groupId']=group_id
            questions.append(question)
        if any(group['selectionCount']!=len(group['questionIds']) for group in groups.values()):
            return None
        duration = source_exam_duration(row['source_id'],row['audio_object_key'],package)
        return _plain(restore_linked_listening({
            'title':row['title'], 'audioUrl':audio, 'audioDurationSeconds':duration,
            'questions':questions,'groups':list(groups.values()),'mockMaterialSlot':slot,
        }, row['source_id'], row['audio_object_key']))

    if slot == 'reading':
        row = await con.fetchrow(f"""
            SELECT s.* FROM general_reading_sets s WHERE s.id=$1 AND {live('s')}
            AND NOT EXISTS(SELECT 1 FROM activity_events d WHERE
                d.id=md5('deleted-content:'||s.id::text)::uuid AND d.type='CONTENT_DELETED')
        """, source_id)
        if not row:
            return None
        membership = await eligible(con, row)
        if not membership:
            return None
        slots, selected = membership
        passages = await con.fetch("""
            SELECT id,title,body_text FROM reading_passages WHERE id=ANY($1::uuid[])
        """, [s['passage_id'] for s in slots])
        lookup = {p['id']:p for p in passages}
        passage_data = [{'id':str(s['passage_id']), 'passageNo':s['passage_no'],
            'title':lookup[s['passage_id']]['title'],
            'bodyText':lookup[s['passage_id']]['body_text']} for s in slots if s['passage_id'] in lookup]
        if len(passage_data)!=3 or any(not p['bodyText'] for p in passage_data):
            return None
        qrows = await con.fetch("""
            SELECT id,passage_id,question_text,type,type_code,options,correct_answer,
                   explanation,accepted_answers,answer_constraint,group_id,question_no,
                   evidence_quote,evidence_start_char,evidence_end_char
            FROM reading_questions WHERE id=ANY($1::uuid[])
        """, [q['id'] for q in selected])
        q_by_id = {}
        passage_numbers = {slot['passage_id']:slot['passage_no'] for slot in slots}
        group_ids = {q['group_id'] for q in qrows if q['group_id']}
        group_rows = await con.fetch("""SELECT id,passage_id,display_title,instructions_text,shared_choices,from_question_no,to_question_no
            FROM reading_question_groups WHERE id=ANY($1::uuid[]) ORDER BY position,id""",list(group_ids)) if group_ids else []
        # Project only during publication. Existing mock material is immutable.
        projected_groups = []
        for item, source_slot in zip(passage_data, slots):
            pid = source_slot['passage_id']
            passage, revised, bank, _, _ = project_section(
                lookup[pid], [q for q in qrows if q['passage_id'] == pid],
                [g for g in group_rows if g['passage_id'] == pid], [], [])
            item['bodyText'] = passage['body_text']
            q_by_id.update((q['id'], q) for q in revised)
            projected_groups.extend(bank)
        groups = {str(g['id']):{'id':str(g['id']),'part':passage_numbers[g['passage_id']],
            'title':g['display_title'],'instructions':g['instructions_text'],'sharedChoices':_payload_list(g['shared_choices']),'questionIds':[]}
            for g in projected_groups if g['passage_id'] in passage_numbers}
        questions = []
        pairs = {}
        for number, m in enumerate(selected,1):
            q = q_by_id.get(m['id'])
            if not q:
                return None
            qid=str(q['id'])
            part=passage_numbers[q['passage_id']]
            parent_id=str(q['group_id']) if q['group_id'] else 'question-'+qid
            parent=groups.setdefault(parent_id,{'id':parent_id,'part':part,'questionIds':[]})
            constraints=_payload(q['answer_constraint'])
            multi=constraints.get('source_multi_group')
            options=_payload_list(q['options'])
            stem = q['question_text']
            if multi and options and not (stem or '').strip() and parent.get('instructions'):
                stem = 'Choose one letter for this box.'
            if multi and options:
                key=(part,multi)
                group=pairs.get(key)
                if not group:
                    group={**parent,'id':'pair-'+qid,'questionIds':[],'type':'multiple_choice_multi',
                           'options':options,'prompt':q['question_text'] or parent.get('title')}
                    pairs[key]=group
                    groups[group['id']]=group
            else:
                group=parent
            group['questionIds'].append(qid)
            code=q['type_code'] or q['type']
            questions.append({'id':qid,'order':number,'question_no':q['question_no'] or number,
                'part':part,'groupId':group['id'],'passageId':str(q['passage_id']),
                'questionText':stem,'type':q['type'],'type_code':TYPE_IDS.get(code.lower(),code),
                'options':options,'correct_answer':q['correct_answer'],
                'accepted_answers':_payload_list(q['accepted_answers']),'answer_constraint':constraints,
                'explanation':q['explanation'],'evidenceQuote':q.get('evidence_quote'),
                'sourceScoring':'academic-reading-v1'})
        by_id={q['id']:q for q in questions}
        for pair in pairs.values():
            pair['selectionCount']=len(pair['questionIds'])
            for qid in pair['questionIds']:
                by_id[qid]['pair']=pair['questionIds']
        group_data=sorted((g for g in groups.values() if g['questionIds']),
                          key=lambda g:by_id[g['questionIds'][0]]['order'])
        if len(questions)!=40 or any(not q['questionText'] or not mock._question_has_answer_key(q) for q in questions):
            return None
        return _plain({'title':row['title'], 'layout':'ielts-native-v1','passages':passage_data,
            'questions':questions,'groups':group_data,'mockMaterialSlot':slot})

    if slot in ('writingTask1','writingTask2'):
        task = 'task1' if slot=='writingTask1' else 'task2'
        row = await con.fetchrow(f"""
            SELECT p.id,p.task_type,p.category,p.prompt,p.target_word_count,p.source_ref
            FROM writing_prompts p WHERE p.id=$1 AND p.task_type=$2
              AND p.is_active AND {live('p')}
              AND NOT EXISTS(SELECT 1 FROM activity_events e WHERE
                  e.id=md5('deleted-content:'||p.id::text)::uuid AND e.type='CONTENT_DELETED')
        """, source_id, task)
        if not row or not str(row['prompt'] or '').strip():
            return None
        block = await con.fetchrow("""
            SELECT object_key FROM resource_blocks WHERE owner_type='writing'
             AND owner_id=$1 AND type='image' AND object_key IS NOT NULL
             ORDER BY position LIMIT 1
        """, source_id)
        image_key = block['object_key'] if block else None
        if not image_key and task=='task1':
            from .writing_exam_bank import PROMPTS as EXAM_PROMPTS
            from .writing_source_materials import PROMPTS as LEGACY_PROMPTS
            for bank in (EXAM_PROMPTS,LEGACY_PROMPTS):
                entry=bank.get(str(source_id))
                if entry and entry.get('sourceRef')==row['source_ref'] and entry.get('prompt')==row['prompt']:
                    image_key=(entry.get('image') or {}).get('objectKey')
                    if image_key: break
        return _plain({'title':str(row['prompt']).splitlines()[0],
            'promptId':str(row['id']), 'taskType':task,
            'category':row['category'], 'prompt':row['prompt'],
            'targetWordCount':row['target_word_count'],
            'mediaObjectKey':image_key, 'mockMaterialSlot':slot})
    return None
