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


def test_switch_positions_do_not_match_as_prefixes():
    bank = rubric('confirmed the pump was switched off')
    bank['claims'][0]['rejectPhrases'] = ['The station report confirmed the pump was switched on.']
    assert evaluate_recall('The station report confirmed the pump was switched off.', bank,
                           version=CONTEXT_VERSION)[0] == 100
    assert evaluate_recall('The station report confirmed the pump was switched on.', bank,
                           version=CONTEXT_VERSION)[0] == 0


def test_explicit_denial_cannot_earn_the_number_at_the_end_of_a_paraphrase():
    bank = rubric('recorded five new arrivals')
    claim = bank['claims'][0]
    claim['groups'][1].update(kind='number', critical=True, anyOf=['five'])
    claim['acceptedPhrases'].append('They noted an increase of five visitors at the station.')
    wording = claim['acceptedPhrases'][-1]
    assert evaluate_recall(wording, bank, version=CONTEXT_VERSION)[0] == 100
    assert evaluate_recall('It is not true that ' + wording, bank, version=CONTEXT_VERSION)[0] == 0
    assert evaluate_recall('It is not false that ' + wording, bank, version=CONTEXT_VERSION)[0] == 100


def test_short_rejection_does_not_cancel_a_longer_valid_compound():
    bank = rubric('mentioned a fire station')
    claim = bank['claims'][0]
    correct = 'The station report mentioned a fire station.'
    incomplete = 'The station report mentioned a fire.'
    claim['rejectPhrases'] = [incomplete]
    def result(s):
        return evaluate_recall(s, bank, version=CONTEXT_VERSION)[0]
    assert result(correct) == 100
    assert result(incomplete) == 0
    assert result(incomplete + ' ' + correct) == 0
    assert result(correct + ' ' + incomplete) == 0


def test_preposition_is_not_independent_evidence_of_an_action():
    bank = rubric('smiled on Tuesday')
    bank['claims'][0]['groups'][1]['anyOf'] = ['smiled']
    assert evaluate_recall('The babysitter smiled on Thursday.', bank, version=CONTEXT_VERSION)[0] == 0
