from functools import lru_cache
import json
from pathlib import Path
import re

import pytest

from app.step35_retention_scoring import STAGED_VERSION, VERSION, evaluate_recall

CONTENT = Path(__file__).resolve().parents[1] / 'assets' / 'retention-v2'


@lru_cache
def corpus():
    return [
        json.loads(line)
        for path in sorted(CONTENT.glob('*.jsonl'))
        for line in path.read_text().splitlines()
    ]


@pytest.mark.parametrize('item', corpus(), ids=lambda item: item['sourceId'])
def test_staged_retention_source_paraphrase_and_fact_controls(item):
    rubric = item['scoringStructure']
    lines = [claim['label'] for claim in rubric['claims']]
    assert evaluate_recall(item['bodyText'], rubric, version=STAGED_VERSION)[0] == 100

    paraphrase = '\n'.join(lines).replace('The purpose of', 'The objective of').replace(
        'The main problem was that', 'The main difficulty was that',
    ).replace('The result was that', 'The outcome was that')
    assert evaluate_recall(paraphrase, rubric, version=STAGED_VERSION)[0] == 100

    # A missing outcome and a wrong launch year must reduce the score without
    # relying on any extra filler or changing the marking threshold.
    assert evaluate_recall('\n'.join(lines[:-1]), rubric, version=STAGED_VERSION)[0] < 100
    wrong_year = re.sub(r'\b20\d\d\b', '1999', lines[0])
    assert wrong_year != lines[0]
    score, info = evaluate_recall('\n'.join([wrong_year, *lines[1:]]), rubric, version=STAGED_VERSION)
    assert score < 100
    assert info['claims'][0]['missingCriticalGroupIds']


def test_compound_numbers_and_directional_contradiction():
    rubric = {
        'schemaVersion': 1, 'maxScore': 100,
        'claims': [{
            'id': 'cohort', 'label': 'The pilot enrolled 21 people.', 'points': 100, 'scope': 'sentence',
            'groups': [
                {'id': 'claim', 'kind': 'concept', 'points': 20, 'anyOf': ['pilot enrolled']},
                {'id': 'number', 'kind': 'number', 'critical': True, 'points': 80, 'anyOf': ['21']},
            ],
        }],
    }
    for answer in ('The pilot enrolled 21 people.', 'The pilot enrolled twenty-one people.'):
        assert evaluate_recall(answer, rubric, version=STAGED_VERSION)[0] == 100
    assert evaluate_recall('The pilot enrolled twenty-two people.', rubric, version=STAGED_VERSION)[0] < 100
    assert evaluate_recall('The pilot did not enroll 21 people.', rubric, version=STAGED_VERSION)[0] < 100
    assert evaluate_recall('The pilot enrolled 21 people.', rubric)[1]['evaluatorVersion'] == VERSION

    item = next(row for row in corpus() if row['sourceId'] == 'C2-014')
    changed = item['bodyText'].replace('fewer projects qualified', 'more projects qualified')
    score, info = evaluate_recall(changed, item['scoringStructure'], version=STAGED_VERSION)
    assert score < 100
    assert info['claims'][-1]['status'] == 'contradicted'
