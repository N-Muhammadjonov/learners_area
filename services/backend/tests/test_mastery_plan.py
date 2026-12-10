from datetime import date
from app.study_plan_thirty import read_grammar_catalog, make_thirty_day_schedule
from app.study_plan_thirty_port import mastery_grammar_replacements
from app.coin_rewards import grammar_exercise


def test_mastery_plan_and_server_catalogue_agree():
    catalogue = {unit["id"]: unit for unit in read_grammar_catalog() if unit["source"] == "mastery"}
    assert len(catalogue) == 390
    for unit_id, unit in catalogue.items():
        for stage in range(3):
            for exercise in range(3):
                block = grammar_exercise("v62", unit_id, stage, exercise)
                assert block is not None
                assert len(block["items"]) == unit["weights"][stage][exercise]
    for level in ("A0", "A1", "A2", "B1", "B2", "C1", "C2"):
        for day in make_thirty_day_schedule(level, date(2026, 12, 10)):
            task = day["tasks"][0]
            if task.source_key.startswith("grammar-book:"):
                _, version, unit_id, stage = task.source_key.split(":")
                assert version == "v62"
                assert unit_id in catalogue
                assert task.href.endswith("&stage=" + stage)


def test_pending_legacy_plan_rebind_preserves_day_and_slot():
    cycle = {"cefr_level": "B2", "started_on": date(2026, 12, 10), "revision": 1, "duration_days": 30}
    rows = [{"day_number": 4, "slot": 0, "minutes": 20, "source_key": "grammar-book:b2:b2-13:0"},
            {"day_number": 5, "slot": 0, "minutes": 25, "source_key": "grammar-book:v62:GM-T001:0"}]
    result = list(mastery_grammar_replacements(cycle, rows, owner=True))
    assert len(result) == 1
    assert result[0][:2] == (4, 0)
    assert result[0][4] == "grammar-book:v62:GM-T358:0"
