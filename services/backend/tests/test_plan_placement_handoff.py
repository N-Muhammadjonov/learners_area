"""End-to-end invariants shared by guest placement, user settings and plan generation."""
from datetime import datetime, timedelta, timezone

import pytest

from app import main  # Load the application before its route modules.
from app.migration_phase2 import _onboarding_values
from app.study_plan_level import completed_public_result, read_bank
from app.study_plan_thirty import make_thirty_day_schedule, plan_level
from app.study_plan_thirty_port import _student_recall
from app.study_plan_personalization import combine_evidence

NOW = datetime(2026, 12, 31, tzinfo=timezone.utc)


def placement():
    bank = read_bank()
    rows = []
    skills = ("grammar", "vocabulary", "reading", "listening", "use")
    for level in ("A1", "A2", "B1", "B2", "C1", "C2"):
        for _ in range(2 if level == "A1" else 3):
            skill = skills[len(rows) % 5]
            key = f"{level}-{skill}-1"
            answer = bank[key]["answer"]
            rows.append({"id": key, "answer": (answer+1) % 3 if skill == "reading" else answer})
    return {"version": 1, "source": "public-level-check", "created_at": NOW.isoformat(),
            "raw_answers": rows, "level": "A1", "skill_results": {"reading": {"correct": 3}}}


def test_guest_results_are_server_scored_and_only_complete_drafts_can_be_saved():
    data = placement()
    result = completed_public_result(data, now=NOW)
    assert result["skills"]["reading"] == {"correct": 0, "total": 3}
    profile = combine_evidence([], result["skills"], {}, [], 0, 0)
    assert profile.priorities == ("reading",)
    assert completed_public_result(data, now=NOW+timedelta(hours=1)) is None
    data["raw_answers"][7]["answer"] = -1
    assert completed_public_result(data, now=NOW) is None


@pytest.mark.parametrize("level,track", [
    ("A0", "B1"), ("A1", "B1"), ("A2", "B1"), ("B1", "B1"),
    ("B2", "B2"), ("C1", "C1"), ("C2", "C2"),
])
def test_published_plans_start_at_b1_and_preserve_advanced_tracks(level, track):
    assert plan_level(level) == track and plan_level(None) is None
    assert _student_recall(1, level).source_key == f"retention:{track}"
    for days in (7, 30):
        assert make_thirty_day_schedule(level, NOW.date(), days=days) == make_thirty_day_schedule(
            track, NOW.date(), days=days)


def test_unsubmitted_profile_values_are_absent_and_civil_date_is_midnight_utc():
    form = {"preferredLanguage": "uz", "targetBand": 7, "dailyStudyMinutes": 45,
            "examDate": "2027-01-01", "strongestSkill": "reading", "weakestSkill": "writing"}
    values = _onboarding_values(form)
    assert values[:2] == (None, None)
    assert values[3] == datetime(2027, 1, 1, tzinfo=timezone.utc)
    assert _onboarding_values({**form, "currentLevel": ""}) is None
    assert _onboarding_values({**form, "currentBand": 0})[1] == 0
