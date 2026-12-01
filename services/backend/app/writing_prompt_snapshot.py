"""Freeze the question, rubric metadata and materials shown on a Writing attempt."""
from __future__ import annotations

import hashlib
import json

from .browser_common import camel, live
from .writing_source_materials import metadata_for_prompt

MINIMUM_WORDS = {'task1': 150, 'task2': 250}

# Older submissions have no full attempt snapshot. A published revision linked
# to that exact prompt can establish the historical wording and task metadata.
# An unpinned submission has no evidence from which to recover its question.
HISTORY_JOIN = """LEFT JOIN content_versions wpv ON wpv.id={submission}.content_version_id
    AND wpv.target_type='writing_prompt' AND wpv.target_id={submission}.prompt_id
    AND wpv.module='writing' AND wpv.content_type IN ('task1','task2')
    AND (wpv.published_at IS NOT NULL OR wpv.status IN ('published','superseded'))
    AND nullif(wpv.content_snapshot->>'prompt','') IS NOT NULL"""
HISTORY_PROMPT = "COALESCE({submission}.prompt_snapshot->>'prompt',wpv.content_snapshot->>'prompt')"
HISTORY_TASK = "COALESCE({submission}.prompt_snapshot->>'task_type',wpv.content_type,{task})"
HISTORY_CATEGORY = "COALESCE({submission}.prompt_snapshot->>'category',wpv.content_snapshot->>'category')"


def decoded(value):
    return json.loads(value) if isinstance(value, str) else value


async def live_prompt(con, prompt_id):
    """Read the active target and its ordered materials at one database snapshot."""
    row = await con.fetchrow(f"""SELECT p.id,p.task_type,p.task_category,p.category,p.prompt,
        p.target_word_count,p.source_ref,
        (SELECT v.id FROM content_versions v
         WHERE v.target_type='writing_prompt' AND v.target_id=p.id
         AND v.content_type=p.task_type::text
         AND (v.status='published' OR (v.publication_state='scheduled' AND p.publication_state='scheduled'))
         AND v.content_snapshot->>'prompt'=p.prompt
         AND v.content_snapshot->>'category'=p.category
         AND COALESCE(v.content_snapshot->>'targetWordCount',v.content_snapshot->>'wordMinimum')=p.target_word_count::text
         ORDER BY v.version_no DESC,v.id LIMIT 1) AS version_id,
        (SELECT coalesce(jsonb_agg(jsonb_build_object(
           'id',b.id,'type',b.type,'position',b.position,'textContent',b.text_content,
           'linkUrl',b.link_url,'objectKey',b.object_key,'originalName',b.original_name,
           'mimeType',b.mime_type,'size',b.size) ORDER BY b.position,b.id), '[]'::jsonb)
         FROM resource_blocks b WHERE b.owner_type='writing' AND b.owner_id=p.id) AS materials
        FROM writing_prompts p WHERE p.id=$1 AND p.is_active AND {live('p')}
        AND NOT EXISTS (SELECT 1 FROM activity_events e
          WHERE e.id=md5('deleted-content:'||p.id::text)::uuid AND e.type='CONTENT_DELETED')""", prompt_id)
    if not row:
        return None
    prompt = dict(row)
    prompt['materials'] = decoded(prompt['materials'])
    return prompt


def freeze_prompt(prompt):
    fields = ('task_type', 'task_category', 'category', 'prompt', 'target_word_count', 'source_ref', 'materials')
    return {
        'schema': 1,
        **{field: prompt[field] for field in fields},
        'minimum_word_count': MINIMUM_WORDS[prompt['task_type']],
        'practice': metadata_for_prompt(prompt),
    }


def draft_key(snapshot, version_id):
    body = json.dumps([snapshot, str(version_id) if version_id else None], sort_keys=True, ensure_ascii=False)
    return hashlib.sha256(body.encode()).hexdigest()


def historical_prompt(prompt_id, snapshot, revision, *, task_type=None):
    snapshot = decoded(snapshot)
    if isinstance(snapshot, dict) and snapshot.get('schema') == 1:
        return {'id': prompt_id, **snapshot, 'history': 'frozen'}
    revision = decoded(revision)
    if isinstance(revision, dict) and revision.get('taskType') in MINIMUM_WORDS:
        task = revision['taskType']
        target = revision.get('targetWordCount', revision.get('wordMinimum'))
        return {
            'id': prompt_id, 'task_type': task, 'category': revision.get('category'),
            'prompt': revision['prompt'], 'target_word_count': target if type(target) is int else None,
            'minimum_word_count': MINIMUM_WORDS[task], 'materials': [],
            'practice': None, 'history': 'legacy_revision',
        }
    return {
        'id': prompt_id, 'task_type': task_type, 'category': None, 'prompt': None,
        'target_word_count': None, 'minimum_word_count': MINIMUM_WORDS.get(task_type),
        'materials': [], 'practice': None, 'history': 'unavailable',
    }


async def attempt_prompt(con, submission):
    row = dict(submission)
    revision = None
    if row.get('prompt_snapshot') is None and row.get('content_version_id'):
        revision = await con.fetchval(f"""SELECT wpv.content_snapshot
            FROM writing_submissions s {HISTORY_JOIN.format(submission='s')}
            WHERE s.id=$1""", row['id'])
    return historical_prompt(row['prompt_id'], row.get('prompt_snapshot'), revision, task_type=row.get('task_type'))


def prompt_view(prompt):
    fields = ('id', 'task_type', 'category', 'prompt', 'target_word_count', 'source_ref',
              'minimum_word_count', 'history', 'materials', 'practice')
    return camel({field: prompt.get(field) for field in fields})
