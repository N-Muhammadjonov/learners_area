"""Present reviewed programme wording without rewriting learner selections."""
from __future__ import annotations

import hashlib
import json
import os
import re


def _digest(text):
    return hashlib.sha256(text.encode('utf-8')).hexdigest()


def _text(value):
    return isinstance(value, str) and 0 < len(value) <= 2000 and value == value.strip()


def _hash(value):
    return isinstance(value, str) and re.fullmatch('[0-9a-f]{64}', value)


def load_edits(raw):
    """Fail before serving traffic if a configured edition is malformed."""
    try:
        rows = json.loads(raw)
    except ValueError:
        raise ValueError('Invalid MCQ edition JSON') from None
    if not isinstance(rows, list) or len(rows) > 150:
        raise ValueError('Invalid MCQ edition size')
    result = {}
    for row in rows:
        if not isinstance(row, dict) or row.keys() - {'day', 'position', 'sha256', 'prompt', 'label'}:
            raise ValueError('Invalid MCQ edition fields')
        day, index = row.get('day'), row.get('position')
        if (type(day) is not int or not 1 <= day <= 30 or type(index) is not int
                or not 1 <= index <= 5 or (day, index) in result or not _hash(row.get('sha256'))):
            raise ValueError('Invalid MCQ source identity')
        if 'prompt' in row and not _text(row['prompt']):
            raise ValueError('Invalid prompt')
        if 'label' in row:
            label = row['label']
            if (not isinstance(label, dict) or label.keys() != {'sha256', 'text'}
                    or not _hash(label['sha256']) or not _text(label['text'])):
                raise ValueError('Invalid choice label')
        elif 'prompt' not in row:
            raise ValueError('Missing MCQ edit')
        result[day, index] = row
    return result


# Read once at process startup. Material is supplied outside the public build.
_EDITS = load_edits(os.environ.get('LISTENING_MCQ_COPY_JSON', '[]'))


def source_day(test):
    if test.get('program_ref') == 'listening-mcq-program':
        return test.get('program_ordinal')
    return None


def _match(day, position, text):
    row = _EDITS.get((day, position))
    if row and row['sha256'] == _digest(text):
        return row
    return {}


def prompt(day, position, text):
    return _match(day, position, text).get('prompt', text)


def option_labels(day, question, options):
    """Preserve option codes and make the display-to-storage map reversible."""
    if day is None or question['type_code'] != 'mcq_single':
        return {}
    label = _match(day, question['order'], question['question_text']).get('label')
    if not label or label['text'] in options or not all(isinstance(x, str) for x in options):
        return {}
    matches = [x for x in options if _digest(x) == label['sha256']]
    if len(matches) != 1 or not re.match(r'^[A-Z]\) .', matches[0]) or not label['text'].startswith(matches[0][:3]):
        return {}
    return {matches[0]: label['text']}
