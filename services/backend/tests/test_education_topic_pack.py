"""Education source coverage and all seven game formats."""
import json
from pathlib import Path

import pytest

from app.step19_vocab_games_port import GAMES
from app.step21_vocab_batch import normalize_term, sense_key
from app.vocabulary_flashcard_batches import named_parts
from app.vocabulary_game_content import eligible_words, gap_item
from app.vocabulary_packs_port import built_in_packs, built_in_summaries


def education():
    return next(p for p in built_in_packs() if p["id"] == "education")


def test_education_source_coverage_and_legacy_cards():
    words = education()["words"]
    fixture = json.loads((Path(__file__).parent / "fixtures" / "education_pack_coverage.json").read_text())
    assert len(fixture["items"]) == 136
    assert [i["id"] for i in fixture["items"]] == list(range(1, 137))
    previous = fixture["existingCardCount"] + fixture["sourceCardCount"]
    supplement = json.loads((Path(__file__).parent / "fixtures" / "education_docx_supplement.json").read_text())
    assert previous == supplement["previousCardCount"] == 187
    assert len(words) == previous + supplement["addedCardCount"] == 243
    assert len(supplement["sourceReview"]) == supplement["sourceParagraphCount"] == 63
    assert [r["sourceParagraph"] for r in supplement["sourceReview"]] == list(range(2, 65))
    assert all(r["terms"] or r.get("note") for r in supplement["sourceReview"])
    assert [(w["term"], w["partOfSpeech"]) for w in words[previous:]] == [
        (i["term"], i["partOfSpeech"]) for i in supplement["items"]]
    assert not ({normalize_term(w["term"]) for w in words[:previous]} &
                {normalize_term(w["term"]) for w in words[previous:]})
    assert len({sense_key(w) for w in words}) == len(words)
    assert {(w["term"], w["partOfSpeech"]) for w in words[fixture["existingCardCount"]:previous]} == {
        (t["term"], t["partOfSpeech"]) for i in fixture["items"] for t in i["terms"]}
    assert len([p for p in built_in_summaries() if p["id"] == "education"]) == 1
    assert all(w["translationUz"] and w["example"] and w["definitionEn"] for w in words)


@pytest.mark.parametrize("game", GAMES)
def test_every_education_card_is_playable_in_its_section(game):
    words = education()["words"]
    rows = [{"id": str(i), "topic_pack": "education", "sense_key": sense_key(w)}
            for i, w in enumerate(words)]
    parts = named_parts(rows)
    assert [i for _, members in parts for i in members] == [str(i) for i in range(len(words))]
    for _, members in parts:
        assert 0 < len(members) <= 24
        imported = [{**words[int(i)], "id": i, "term": normalize_term(words[int(i)]["term"]),
                     "exampleSentence": words[int(i)]["example"]} for i in members]
        eligible = eligible_words(imported, game)
        assert len(eligible) == len(imported)
        if game == "gap":
            for w in eligible:
                prompt, answer = gap_item(w)
                assert prompt.count("______") == 1
                assert prompt.replace("______", answer) == w["exampleSentence"]
