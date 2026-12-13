"""Recover unordered slots from complete, reciprocal legacy Reading groups."""
import re
from collections import defaultdict

CHOICE_EDITION = 'reciprocal-slots-v1'


def bind_choice_slots(questions):
    """Only new projections use this. Never repair a previously frozen attempt."""
    groups = defaultdict(list)
    for row in questions:
        if row.get('group_id'):
            groups[row.get('passage_id'), row['group_id']].append(row)
    replacements = {}
    for (pid, gid), rows in groups.items():
        size = len(rows)
        if size not in (2, 3):
            continue
        constraints = [r.get('answer_constraint') or {} for r in rows]
        if any(not isinstance(c, dict) or c.get('selection_count') != size
               or 'source_multi_group' in c for c in constraints):
            continue
        options = rows[0].get('options')
        if not isinstance(options, list) or len(options) <= size or any(
                r.get('type_code') != 'MCQ' or r.get('options') != options for r in rows):
            continue
        numbers = [r.get('question_no') for r in rows]
        if not all(isinstance(n, int) for n in numbers) or sorted(numbers) != list(
                range(min(numbers), min(numbers) + size)):
            continue
        keys = {r.get('correct_answer') for r in rows}
        labels = [m[1] for option in options if isinstance(option, str)
                  and (m := re.match(r'^([A-Z])\s*[)—–.:\-]\s*\S', option))]
        if len(keys) != size or len(set(labels)) != len(options) or not keys <= set(labels):
            continue
        if any({v for v in r.get('accepted_answers') or []
                if isinstance(v, str) and re.fullmatch('[A-Z]', v)} != keys for r in rows):
            continue
        for r, c in zip(rows, constraints):
            replacements[r['id']] = {**dict(r), 'answer_constraint': {
                **c, 'source_multi_group': f'reading:{pid}:{gid}'}}
    return [replacements.get(q['id'], q) for q in questions]
