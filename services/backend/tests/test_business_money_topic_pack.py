"""Business & Money content and seven-game coverage."""
import pytest
from app.step19_vocab_games_port import GAMES
from app.step21_vocab_batch import normalize_term, sense_key
from app.vocabulary_flashcard_batches import named_parts
from app.vocabulary_game_content import eligible_words, gap_item
from app.vocabulary_packs_port import built_in_packs, built_in_summaries

def pack():
    return next(p for p in built_in_packs() if p["id"] == "business_money")

def test_business_money_catalog():
    words = pack()["words"]
    assert len(words) == len({sense_key(w) for w in words}) == 180
    assert len({normalize_term(w["term"]) for w in words}) == 180
    assert len({w["example"] for w in words}) == 180
    assert all(w["partOfSpeech"] and w["definitionEn"] and w["translationUz"] and w["example"] for w in words)
    assert [p["wordCount"] for p in built_in_summaries() if p["id"] == "business_money"] == [180]

@pytest.mark.parametrize("game", GAMES)
def test_business_money_all_cards_playable(game):
    words = pack()["words"]
    rows = [{"id": str(i), "topic_pack": "business_money", "sense_key": sense_key(w)}
            for i, w in enumerate(words)]
    parts = named_parts(rows)
    assert len(parts) == 14
    assert [i for _, members in parts for i in members] == [str(i) for i in range(180)]
    for label, members in parts:
        assert label and 4 <= len(members) <= 24
        imported = [{**words[int(i)], "id": i, "term": normalize_term(words[int(i)]["term"]),
                     "exampleSentence": words[int(i)]["example"]} for i in members]
        assert eligible_words(imported, game) == imported
        if game == "gap":
            for w in imported:
                prompt, answer = gap_item(w)
                assert prompt.count("______") == 1
                assert prompt.replace("______", answer) == w["exampleSentence"]
