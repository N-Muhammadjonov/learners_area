"""Keep directional facts and negative prefixes distinct from spelling errors."""
import pytest
from app.step35_retention_scoring import CONTEXT_VERSION, VERSION, STAGED_VERSION, evaluate_recall


def rubric(detail):
    return {'schemaVersion': 1, 'maxScore': 100, 'claims': [{
        'id': 'station', 'label': 'The station report ' + detail + '.', 'scope': 'sentence', 'points': 100,
        'groups': [
            {'id': 'topic', 'kind': 'concept', 'points': 40, 'anyOf': ['station report']},
            {'id': 'finding', 'kind': 'concept', 'points': 60, 'anyOf': [detail]},
        ],
        'acceptedPhrases': ['The station report ' + detail + '.'],
    }]}


@pytest.mark.parametrize('correct,changed', [
    ('arrived before the storm', 'arrived after the storm'),
    ('arrived after the storm', 'arrived before the storm'),
    ('was unavailable online', 'was available online'),
    ('described a qualified guide', 'described an unqualified guide'),
    ('recorded increased rainfall', 'recorded decreased rainfall'),
    ('recorded decreased rainfall', 'recorded increased rainfall'),
    ('covered most districts', 'covered only two districts'),
    ('showed costs over budget', 'showed costs under budget'),
])
def test_key_distinctions_are_not_typos(correct,changed):
    bank=rubric(correct)
    def score(response):
        return evaluate_recall(response,bank,version=CONTEXT_VERSION)[0]
    assert score('The station report ' + correct + '.') == 100
    assert score('The station report ' + changed + '.') < 100
    assert score('It is not false that the station report ' + correct + '.') == 100
    assert score('It is not true that the station report ' + correct + '.') == 0
    assert score('The station report ' + correct + '. This is not true.') == 0


def test_preserve_earlier_tokenization_and_real_typo_credit():
    bank=rubric('arrived before sunrise')
    changed='The station report arrived after sunrise.'
    for version in (VERSION, STAGED_VERSION, 'retention-deterministic-v7'):
        assert evaluate_recall(changed,bank,version=version)[0] == 100
    assert evaluate_recall('The station report arived before sunrise.',bank,version=CONTEXT_VERSION)[0] == 100
    assert evaluate_recall(changed,bank,version=CONTEXT_VERSION)[0] < 100
