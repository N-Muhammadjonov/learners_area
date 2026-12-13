"""Immutable server-only Reading editions shared by attempts, never assignable drafts."""
from functools import lru_cache
from hashlib import sha256
import json

from fastapi import HTTPException

from .reading_choices import CHOICE_EDITION
from .reading_evidence_windows import EDITION as EVIDENCE_EDITION, project_section
from .reading_editorial import CORRECTIONS, SCORING_POLICY, WORD_BANK
from .reading_presentation import for_passage
from .reading_review_layout import REVIEW_EDITION, current_layout


def _digest(value):
    return sha256(json.dumps(value, sort_keys=True, ensure_ascii=False,
                             separators=(',', ':')).encode()).hexdigest()


async def freeze(con, passage_ids, *, title=None, question_ids=None):
    # All source components come from the same statement snapshot. Keep
    # answer keys out of the attempt row and every learner-facing projection.
    # Hash the ordered source rows in Postgres before materializing any JSON.
    # The lookup and any cold projection use one MVCC snapshot. Changes to
    # questions, layout, selections or overrides all create a different key.
    edition = _digest([SCORING_POLICY, CORRECTIONS, WORD_BANK, REVIEW_EDITION, CHOICE_EDITION, EVIDENCE_EDITION, title, [str(q) for q in question_ids or []],
                       [for_passage(pid) for pid in passage_ids]])
    rows = await con.fetch("""WITH marker AS MATERIALIZED (
        SELECT encode(sha256(convert_to(ARRAY[$2::text, $1::uuid[]::text,
            ARRAY(SELECT p::text FROM reading_passages p WHERE p.id=ANY($1) ORDER BY p.id)::text,
            ARRAY(SELECT q::text FROM reading_questions q WHERE q.passage_id=ANY($1) ORDER BY q.id)::text,
            ARRAY(SELECT g::text FROM reading_question_groups g WHERE g.passage_id=ANY($1) ORDER BY g.id)::text,
            ARRAY(SELECT b::text FROM reading_passage_paragraphs b WHERE b.passage_id=ANY($1) ORDER BY b.id)::text,
            ARRAY(SELECT ROW(o.id,o.passage_id,o.start_char,o.end_char,o.surface_form)::text
                FROM lexical_occurrences o WHERE o.passage_id=ANY($1) ORDER BY o.id)::text
        ]::text, 'UTF8')), 'hex') AS ref
    ), hit AS MATERIALIZED (
        SELECT m.ref,v.id FROM marker m LEFT JOIN content_versions v ON v.module='reading'
            AND v.content_type='attempt_snapshot' AND v.source_ref=m.ref AND v.version_no=1
    )
    SELECT h.ref,h.id,CASE WHEN h.id IS NULL THEN to_jsonb(p) END passage,
        CASE WHEN h.id IS NULL THEN (SELECT jsonb_agg(q ORDER BY q."order",q.id)
          FROM reading_questions q WHERE q.passage_id=p.id) END questions,
        CASE WHEN h.id IS NULL THEN (SELECT jsonb_agg(g ORDER BY g.position,g.id)
          FROM reading_question_groups g WHERE g.passage_id=p.id) END groups,
        CASE WHEN h.id IS NULL THEN (SELECT jsonb_agg(b ORDER BY b.position,b.id)
          FROM reading_passage_paragraphs b WHERE b.passage_id=p.id) END paragraphs,
        CASE WHEN h.id IS NULL THEN (SELECT jsonb_agg(jsonb_build_object('id',o.id,'start_char',o.start_char,
            'end_char',o.end_char,'surface_form',o.surface_form) ORDER BY o.start_char,o.id)
          FROM lexical_occurrences o WHERE o.passage_id=p.id) END occurrences
        FROM hit h CROSS JOIN reading_passages p WHERE p.id=ANY($1) ORDER BY array_position($1,p.id)""",
        passage_ids, edition)
    if len(rows) != len(passage_ids):
        raise HTTPException(409, 'content_revision_unavailable')
    if rows[0]['id']:
        return rows[0]['id']
    source_ref = rows[0]['ref']
    sections = []
    for row in rows:
        section = {key: row[key] for key in ('passage','groups','paragraphs','occurrences')}
        passage = section['passage']
        for field in ('groups','paragraphs','occurrences'):
            section[field] = section[field] or []
        (section['passage'], section['questions'], section['groups'], section['paragraphs'],
         section['occurrences']) = project_section(passage, row['questions'] or [], section['groups'],
                                                   section['paragraphs'], section['occurrences'])
        section['layout'] = current_layout(for_passage(passage['id']), section['passage'])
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
        VALUES ('reading','attempt_snapshot',$1,1,'archived',$2,$5,$5,$3,'archived',$4)
        ON CONFLICT(module,content_type,source_ref,version_no) DO NOTHING RETURNING id""",
        source_ref, snapshot['title'][:200], _digest(keys), snapshot, digest)
    version = version or await con.fetchval("""SELECT id FROM content_versions
        WHERE module='reading' AND content_type='attempt_snapshot' AND source_ref=$1
          AND content_hash=$2 AND version_no=1""", source_ref, digest)
    if not version:
        raise HTTPException(409, 'content_revision_unavailable')
    return version


def _verify(raw, digest):
    snapshot = json.loads(raw)
    if (isinstance(snapshot, dict) and snapshot.get('policy') == SCORING_POLICY
            and snapshot.get('sections') and snapshot.get('selection') and _digest(snapshot) == digest):
        return snapshot
    return None


# Only immutable shared lesson data is cached. The exact bytes and hash are
# re-read for every authorized attempt. Never store learner answers or session data.
_verify_small = lru_cache(maxsize=16)(_verify)


async def pinned(con, attempt):
    if attempt.get('score_policy_version') != SCORING_POLICY:
        return None
    row = await con.fetchrow("""SELECT content_snapshot::text AS raw,content_hash FROM content_versions
        WHERE id=$1 AND module='reading' AND content_type='attempt_snapshot'""",
        attempt['content_version_id'])
    if row and row['raw']:
        verify = _verify_small if len(row['raw']) <= 262144 else _verify
        snapshot = verify(row['raw'], row['content_hash'])
        if snapshot and snapshot['sections'][0]['passage']['id'] == str(attempt['passage_id']):
            return snapshot
    # A lost revision must never silently fall through to live answer keys.
    raise HTTPException(409, 'content_revision_unavailable')
