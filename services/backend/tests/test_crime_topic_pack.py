"""Crime source coverage, learner-facing meanings and seven-game compatibility."""
import json
from pathlib import Path

import pytest

from app.step19_vocab_games_port import GAMES, attempt_deck_limit
from app.step21_vocab_batch import normalize_term, sense_key
from app.vocabulary_flashcard_batches import batch_plan, named_parts, source_groups
from app.vocabulary_game_content import eligible_words, gap_item
from app.vocabulary_packs_port import built_in_packs, built_in_summaries


def crime_pack():
    return next(pack for pack in built_in_packs() if pack['id'] == 'crime')


def imported_words():
    return [{**word, 'id': str(index), 'term': normalize_term(word['term']),
             'exampleSentence': word['example']}
            for index, word in enumerate(crime_pack()['words'])]


def test_crime_catalogue_has_one_translated_pack_with_all_authored_fields():
    pack = crime_pack()
    assert pack['label'] == {'en': 'Crime', 'uz': 'Jinoyat va jazo'}
    assert len(pack['words']) == 271
    assert len([item for item in built_in_summaries() if item['id'] == 'crime']) == 1
    assert len({sense_key(word) for word in pack['words']}) == 271
    assert len({normalize_term(word['term']) for word in pack['words']}) == 271
    for word in pack['words']:
        for field, limit in [('term', 120), ('partOfSpeech', 30), ('definitionEn', 500),
                             ('translationUz', 500), ('example', 500), ('collocations', 500)]:
            assert isinstance(word[field], str) and 0 < len(word[field]) <= limit, word['term']
        assert '/' not in word['term'], 'Different answers must not be combined into one label'
        aliases = word.get('acceptedTranslations', [])
        assert len(aliases) <= 4 and all(alias.strip() for alias in aliases)


def test_both_uploads_are_fully_accounted_for_and_extra_vocabulary_is_distinct():
    coverage = json.loads((Path(__file__).with_name('fixtures') / 'crime_pack_coverage.json').read_text())
    terms = {word['term'] for word in crime_pack()['words']}
    assert [len(source['items']) for source in coverage['sources']] == [123, 59]
    for source, prefix in zip(coverage['sources'], ('h', 'd'), strict=True):
        assert [item['id'] for item in source['items']] == [prefix + str(i + 1) for i in range(len(source['items']))]
        assert all(item['source'] and item['terms'] for item in source['items'])
    sourced = {term for source in coverage['sources'] for item in source['items'] for term in item['terms']}
    extras = set(coverage['additionalTerms'])
    assert len(sourced) == coverage['sourceCardCount'] == 219
    assert len(extras) == 52 and not sourced.intersection(extras)
    assert sourced | extras == terms
    assert {'identity theft', 'cybercrime', 'bribery', 'money laundering', 'manslaughter',
            'presumption of innocence', 'restorative justice', 'probation', 'parole'} <= extras


@pytest.mark.parametrize('game', GAMES)
def test_every_imported_crime_word_is_eligible_in_each_game(game):
    words = imported_words()
    assert [word['id'] for word in eligible_words(words, game)] == [word['id'] for word in words]


def test_gap_answers_are_the_actual_authored_phrase_and_can_restore_the_sentence():
    for word in imported_words():
        prompt, answer = gap_item(word)
        assert prompt.count('______') == 1, word['term']
        assert normalize_term(answer) == normalize_term(word['term']), word['term']
        assert prompt.replace('______', answer) == word['exampleSentence'], word['term']


def test_all_twelve_source_sections_keep_every_word_and_unlock_in_order():
    words = crime_pack()['words']
    source_groups.cache_clear()
    lookup = source_groups()
    rows = [{'id': str(i), 'topic_pack': 'crime', 'sense_key': sense_key(word)}
            for i, word in enumerate(words)]
    parts = named_parts(list(reversed(rows)))
    assert len(parts) == 12
    ids = [entry_id for _, members in parts for entry_id in members]
    assert ids == [str(i) for i in range(len(words))]
    assert all(0 < len(members) <= attempt_deck_limit('cards') for _, members in parts)
    assert [lookup[('crime', sense_key(word))][2] for word in words] == list(range(len(words)))
    marks = {}
    for index, (_, members) in enumerate(parts):
        batches = batch_plan(ids, marks, parts)
        assert batches[index]['unlocked'] is True
        assert all(not later['unlocked'] for later in batches[index + 1:])
        marks.update({entry_id: 'known' for entry_id in members})
    assert all(batch['complete'] for batch in batch_plan(ids, marks, parts))


def test_confusable_source_terms_keep_their_distinct_meanings_and_correct_usage():
    words = {word['term']: word for word in crime_pack()['words']}
    assert 'thing taken' in words['steal']['definitionEn']
    assert 'person or place' in words['rob']['definitionEn']
    assert 'not rob my phone' in words['rob']['collocations']
    assert 'not necessarily a law' in words['law']['definitionEn']
    assert 'does not mean finding them guilty' in words['prosecute']['definitionEn']
    assert 'not automatically make it manslaughter' in words['unpremeditated murder']['definitionEn']
    assert 'not a conviction' in words['be charged with murder']['definitionEn']
    assert 'does not require imprisonment' in words['non-custodial penalty']['definitionEn']
    assert 'involves detention or imprisonment' in words['custodial penalty']['definitionEn']
    assert 'go on a crime spree' in words['crime spree']['collocations']
    assert words['offence']['acceptedTranslations'] == ['offense']
    assert words['defence lawyer']['acceptedTranslations'] == ['defense lawyer']
    assert words['organised crime']['acceptedTranslations'] == ['organized crime']
