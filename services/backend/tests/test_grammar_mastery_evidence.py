"""Regression coverage for the exact v62 server content and proof policy."""
from app.coin_rewards import grammar_exercise
from app.grammar_mastery_evidence import mastery_submission_ok


def test_v62_first_stage_uses_authored_options_and_rejects_forgery():
    for index in range(3):
        block = grammar_exercise("v62", "GM-T001", 0, index)
        assert block is not None
        answers = [item["a"][0] for item in block["items"]]
        assert mastery_submission_ok(block, answers)
        assert not mastery_submission_ok(block, answers[:-1])
        assert not mastery_submission_ok(block, ["forged", *answers[1:]])
    assert grammar_exercise("v62", "GM-T999999", 0, 0) is None
    assert grammar_exercise("v62", "GM-T001", 4, 0) is None


def test_v62_bank_one_answer_per_item_and_word_multiplicity():
    block = {"kind": "bank", "bank": ["A", "B"], "items": [{"a": ["A"], "accept": ["A."]}, {"a": ["B"]}]}
    assert mastery_submission_ok(block, ["a", "B"])
    assert not mastery_submission_ok(block, ["A", "A"])


def test_v62_objective_case_and_alternatives_and_free_work():
    block = {"kind": "typed", "items": [{"a": ["A"], "case_sensitive": True}]}
    assert mastery_submission_ok(block, ["A"])
    assert not mastery_submission_ok(block, ["a"])
    block["items"][0]["accept"] = ["B"]
    assert mastery_submission_ok(block, ["B"])
    for kind in ("speak", "write"):
        assert not mastery_submission_ok({"kind": kind, "items": [{"a": ["yes"]}]}, ["yes"])


def test_v62_bank_authored_full_sentence_and_multiplicity():
    block = {"kind": "bank", "bank": ["be displayed", "opened"], "items": [
        {"a": ["be displayed"], "accept": ["The painting must be displayed in the gallery."]},
        {"a": ["opened"], "accept": ["The door opened."]},
    ]}
    assert mastery_submission_ok(block, ["The painting must be displayed in the gallery.", "opened"])
    assert mastery_submission_ok(block, ["The painting must be displayed in the gallery", "The door opened."])
    assert not mastery_submission_ok(block, ["A random painting must be displayed.", "opened"])
    assert not mastery_submission_ok(block, ["The painting must be displayed in the gallery.", "be displayed"])


def test_v62_bank_authored_alphabet_full_sentences():
    block = grammar_exercise("v62", "GM-T001", 1, 0)
    assert block and block["kind"] == "bank"
    answers = [item["a"][0] for item in block["items"]]
    assert mastery_submission_ok(block, answers)
    answers[0] = block["items"][0]["accept"][0]
    assert mastery_submission_ok(block, answers)


def test_v62_objective_answers_have_to_match_the_key():
    for kind in ('mcq', 'match', 'judge'):
        block = {'kind': kind, 'items': [{'opts': ['A', 'B'], 'a': ['A']}]}
        assert mastery_submission_ok(block, ['A'])
        assert not mastery_submission_ok(block, ['B'])

    ordered = {'kind': 'order', 'items': [{'words': ['Studying', 'helps.'], 'a': ['Studying helps.']}]}
    assert mastery_submission_ok(ordered, ['Studying helps.'])
    assert not mastery_submission_ok(ordered, ['helps. Studying'])

    bank = {'kind': 'bank', 'bank': ['R', 'S'], 'items': [
        {'a': ['R'], 'case_sensitive': True, 'accept': ['The letter is R.']}, {'a': ['S']},
    ]}
    assert mastery_submission_ok(bank, ['The letter is R', 'S'])
    assert not mastery_submission_ok(bank, ['r', 'S'])
    assert not mastery_submission_ok(bank, ['S', 'R'])
