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
