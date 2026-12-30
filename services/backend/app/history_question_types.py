"""Per-format accuracy over the same completed attempts as the history trend."""
import json
from pathlib import Path


# Use each skill's own import registry. The same abbreviation may have a
# different meaning in the other skill. Never return a raw author-supplied code.
def _aliases():
    listening = json.loads(Path(__file__).with_name('listening_authored_question_types.json').read_text())
    reading = json.loads(Path(__file__).with_name('reading_question_types.json').read_text())
    return {
        'reading': {alias.lower(): name for name, aliases, _ in reading for alias in [name, *aliases]},
        'listening': {
            **{alias.lower(): item['id'] for item in listening for alias in [item['id'], *item['aliases']]},
            'multiple_choice_single': 'mcq_single', 'multiple_choice_choose_two': 'mcq_multi',
            'multiple_choice_choose_three': 'mcq_multi', 'multiple_choice_multi': 'mcq_multi',
            'matching_classification': 'classification', 'completion': 'short_answer',
        },
    }


ALIASES = _aliases()

# Read type metadata only from revisions in this learner's selection. A Reading
# set can contain several passages, so join by question ID, not the first passage.
_READING = """
    WITH frozen AS MATERIALIZED (
        SELECT DISTINCT ON (v.id, item->>'id') v.id, item->>'id' AS question,
               coalesce(item->>'type_code', item->>'typeCode') AS code
        FROM (SELECT DISTINCT content_version_id FROM scored) s
        JOIN content_versions v ON v.id=s.content_version_id
          AND v.module='reading' AND v.content_type='attempt_snapshot'
        CROSS JOIN LATERAL jsonb_path_query(v.content_snapshot, '$.sections[*].questions[*]') item
    )
    SELECT a.id, NULL::text AS original, NULL::int AS position,
           f.code AS pinned, q.type_code AS code, g.type_code AS family,
           q.type::text AS fallback, r.question_id, r.is_correct
      FROM scored a JOIN reading_answers r ON r.attempt_id=a.id
      JOIN reading_questions q ON q.id=r.question_id
      LEFT JOIN frozen f ON f.id=a.content_version_id AND f.question=q.id::text
      LEFT JOIN reading_question_groups g ON g.id=q.group_id AND g.passage_id=q.passage_id
     WHERE r.is_correct IS NOT NULL
"""

# Legacy Listening imports sometimes have only a coarse storage enum. Look
# up their declared kind by question number, never infer MCQ from option lists.
_LISTENING = """
    WITH source AS MATERIALIZED (
        SELECT DISTINCT ON (s.test_id, s.content_version_id, coalesce(item->>'number',item->>'order'))
               s.test_id, s.content_version_id, coalesce(item->>'number',item->>'order') AS number,
               item->>'typeCode' AS code, item->>'kind' AS kind
        FROM (SELECT DISTINCT test_id, content_version_id FROM scored) s
        LEFT JOIN content_versions v ON v.id=s.content_version_id AND v.module='listening'
          AND (v.target_id IS NULL OR v.target_id=s.test_id)
        LEFT JOIN listening_packages p ON p.test_id=s.test_id AND s.content_version_id IS NULL
        CROSS JOIN LATERAL jsonb_path_query(coalesce(v.content_snapshot,p.payload),'$.questions[*]') item
    )
    SELECT a.id, original.source_id AS original,
           CASE WHEN original.source_id IS NOT NULL THEN q."order" END AS position,
           s.code AS pinned, q.type_code AS code, s.kind AS family,
           q.type::text AS fallback, r.question_id, r.is_correct
      FROM scored a JOIN listening_answers r ON r.attempt_id=a.id
      JOIN listening_questions q ON q.id=r.question_id AND q.test_id=a.test_id
      LEFT JOIN listening_packages original ON original.test_id=a.test_id
         AND original.source_id ~ '^listening-test-[0-9]{1,2}$'
      LEFT JOIN source s ON s.test_id=a.test_id AND s.number=q."order"::text
         AND s.content_version_id IS NOT DISTINCT FROM a.content_version_id
     WHERE r.is_correct IS NOT NULL
"""


def question_totals_sql(skill):
    evidence = {'listening': _LISTENING, 'reading': _READING}.get(skill)
    if not evidence:
        return ''
    # One verdict per question per attempt, including incorrect blanks. A
    # contradictory duplicate cannot establish a score. Only counts leave SQL.
    return f"""
        , (SELECT coalesce(jsonb_agg(t), '[]'::jsonb)::text FROM (
            SELECT original, position, pinned, code, family, fallback, count(*) AS total,
                   count(*) FILTER (WHERE correct) AS correct
            FROM (
                SELECT id, question_id, original, position, pinned, code, family, fallback, bool_and(is_correct) AS correct
                  FROM ({evidence}) answers
                 GROUP BY id, question_id, original, position, pinned, code, family, fallback
                HAVING bool_and(is_correct)=bool_or(is_correct)
            ) graded GROUP BY original, position, pinned, code, family, fallback
        ) t) AS question_totals
    """


def _original_format(source, position):
    # The native exam distinguishes maps and grouped choices even on older
    # imports that stored both as "matching". Consult the same review metadata.
    from .listening_order import _ORIGINAL_NUMBERS
    from .listening_runtime import practice_data
    number = _ORIGINAL_NUMBERS.get(source)
    if not number:
        return None
    try:
        question = practice_data(number)['questions'].get(str(position), {})
    except (OSError, KeyError, ValueError):
        return None
    if question.get('mapQuestion'):
        return 'map_labeling'
    if question.get('reviewGroup'):
        return 'mcq_multi'
    label = (question.get('type') or '').lower().replace(' ', '_')
    return ALIASES['listening'].get(label)


def question_types(skill, raw):
    aliases = ALIASES[skill]
    totals = {}
    for row in json.loads(raw):
        for key in ('pinned', 'code', 'family', 'fallback'):
            code = (row[key] or '').strip().lower().replace('-', '_')
            if code in aliases:
                break
        else:
            continue
        name = aliases[code]
        if skill == 'listening' and row['original'] and name in ('matching', 'mcq_single', 'short_answer'):
            name = _original_format(row['original'], row['position']) or name
        group = totals.setdefault(name, {'type': name, 'correct': 0, 'total': 0})
        group['correct'] += row['correct']
        group['total'] += row['total']
    return sorted(totals.values(), key=lambda g: (-g['correct'] / g['total'], -g['total'], g['type']))
