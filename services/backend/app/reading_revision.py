"""Immutable server-only Reading editions shared by attempts, never assignable drafts."""
from hashlib import sha256
import json

from fastapi import HTTPException

from .reading_editorial import SCORING_POLICY, current_question
from .reading_presentation import for_passage


def _digest(value):
    return sha256(json.dumps(value, sort_keys=True, ensure_ascii=False,
                             separators=(',', ':')).encode()).hexdigest()


async def freeze(con, passage_ids, *, title=None, question_ids=None):
    # All source components come from the same statement snapshot. Keep
    # answer keys out of the attempt row and every learner-facing projection.
    rows = await con.fetch("""SELECT to_jsonb(p) passage,
        (SELECT jsonb_agg(q ORDER BY q."order",q.id) FROM reading_questions q
           WHERE q.passage_id=p.id) questions,
        (SELECT jsonb_agg(g ORDER BY g.position,g.id) FROM reading_question_groups g
           WHERE g.passage_id=p.id) groups,
        (SELECT jsonb_agg(b ORDER BY b.position,b.id) FROM reading_passage_paragraphs b
           WHERE b.passage_id=p.id) paragraphs,
        (SELECT jsonb_agg(jsonb_build_object('id',o.id,'start_char',o.start_char,
            'end_char',o.end_char,'surface_form',o.surface_form) ORDER BY o.start_char,o.id)
           FROM lexical_occurrences o WHERE o.passage_id=p.id) occurrences
        FROM reading_passages p WHERE p.id=ANY($1::uuid[]) ORDER BY array_position($1,p.id)""",
        passage_ids)
    if len(rows) != len(passage_ids):
        raise HTTPException(409, 'content_revision_unavailable')
    sections = []
    for row in rows:
        section = dict(row)
        passage = section['passage']
        section['layout'] = for_passage(passage['id'])
        section['questions'] = [current_question(q, passage['body_text']) for q in row['questions'] or []]
        for field in ('groups','paragraphs','occurrences'):
            section[field] = section[field] or []
        sections.append(section)
    questions = [q for s in sections for q in s['questions']]
    selection = [str(i) for i in question_ids] if question_ids else [q['id'] for q in questions]
    if not selection or not set(selection).issubset({q['id'] for q in questions}):
        raise HTTPException(409, 'content_revision_unavailable')
    snapshot = {'policy':SCORING_POLICY, 'sections':sections, 'selection':selection,
                'title':title or sections[0]['passage']['title']}
    digest = _digest(snapshot)
    keys = [(q['id'],q['correct_answer'],q['accepted_answers']) for q in questions]
    # Content addressing avoids creating a full copy per learner and avoids
    # serializing unrelated users on an UPDATE of the same revision.
    version = await con.fetchval("""INSERT INTO content_versions(module,content_type,source_ref,
        version_no,status,title,content_hash,semantic_hash,answer_key_hash,publication_state,content_snapshot)
        VALUES ('reading','attempt_snapshot',$1,1,'archived',$2,$1,$1,$3,'archived',$4)
        ON CONFLICT(module,content_type,source_ref,version_no) DO NOTHING RETURNING id""",
        digest, snapshot['title'][:200], _digest(keys), snapshot)
    return version or await con.fetchval("""SELECT id FROM content_versions
        WHERE module='reading' AND content_type='attempt_snapshot' AND source_ref=$1
          AND content_hash=$1 AND version_no=1""", digest)


async def pinned(con, attempt):
    if attempt.get('score_policy_version') != SCORING_POLICY:
        return None
    row = await con.fetchrow("""SELECT content_snapshot,content_hash FROM content_versions
        WHERE id=$1 AND module='reading' AND content_type='attempt_snapshot'""",
        attempt['content_version_id'])
    if row:
        snapshot = row['content_snapshot']
        if (snapshot and snapshot.get('policy') == SCORING_POLICY
                and snapshot['sections'][0]['passage']['id'] == str(attempt['passage_id'])
                and _digest(snapshot) == row['content_hash']):
            return snapshot
    # A lost revision must never silently fall through to live answer keys.
    raise HTTPException(409, 'content_revision_unavailable')
