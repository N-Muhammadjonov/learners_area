"""The Question Types warm-up never substitutes for the assigned passage."""
from datetime import date, datetime, timezone
import asyncio

from fastapi.testclient import TestClient
import pytest

from app import main as core
from app.study_plan_questions import grade, session, _keys
from app.study_plan_thirty_port import _present


def test_all_extracts_have_one_day_and_all_steps_have_a_grade():
    visited = set()
    for day in range(1, 31):
        plan = session(day)
        assert len(plan["types"]) in (2, 3)
        for i in range(len(plan["marks"])):
            group, stage = divmod(i, 5)
            extra, pos = divmod(group, len(plan["types"]))
            t = plan["types"][pos]
            n = plan["first"] + extra
            visited.add((t, n, stage))
            answer = _keys()[t][n][stage]
            assert grade(plan, i, [" " + v.upper() + " " for v in reversed(answer)])["correct"]
            assert not grade(plan, i, ["?"] * len(answer))["correct"]
    assert len(visited) == 1600
    for first in range(1, 31, 6):
        assert sorted(t for d in range(first, first + 6) for t in session(d)["types"]) == list(range(16))


def test_retry_is_per_question_and_rejects_invalid_input():
    plan = session(1)
    result = grade(plan, 0, ["wrong"])
    assert result["marks"] == "0" + "-" * 39
    plan = session(1, result["marks"])
    result = grade(plan, 0, _keys()[0][0][0])
    assert result["marks"] == "1" + "-" * 39
    for i, answers in ((True, ["a"]), (-1, ["b"]), (40, ["a"]), (1, [None]),
                       (0, []), (0, [""]), (0, ["a", "b"]), (0, ["a"*161])):
        with pytest.raises(ValueError):
            grade(plan, i, answers)


@pytest.mark.parametrize("duration", [7, 30])
def test_completed_and_current_days_keep_progress_and_locked_days_have_no_practice(duration):
    class Fake:
        async def fetch(self, sql, cid):
            return [
                dict(day_number=day, slot=i, kind=kind, title=kind, minutes=20,
                     href="/app/"+kind, source_key=kind, stage_index=None,
                     question_marks="10"+"-"*38 if day == 1 and i == 1 else None,
                     completed_at=now if day == 1 else None)
                for day in range(1, duration+1)
                for i, kind in enumerate(["grammar","reading","listening","writing","speaking","vocabulary"])
            ]

    cycle = dict(id="one", current_day=2, duration_days=duration, timezone="Asia/Tashkent",
                 status="active", cefr_level="B2", started_on=date(2026, 11, 1), revision=1)
    now = datetime(2026, 11, 15, 8, tzinfo=timezone.utc)
    days = asyncio.run(_present(Fake(), cycle, now))["days"]
    assert days[0]["questionTypes"]["marks"].startswith("10")
    assert days[1]["questionTypes"] == session(2)
    assert days[1]["minutes"] == 120 and len(days[1]["tasks"]) == 6
    assert days[1]["tasks"][1]["href"] == "/app/reading"
    assert all("questionTypes" not in day for day in days[2:])


@pytest.mark.parametrize("user,status", [(None,401), ({"role":"teacher"},403), ({"role":"student"},400)])
def test_answer_route_rejects_foreign_roles_and_client_scores(monkeypatch, user, status):
    async def identity(*args, **kwargs):
        return user

    async def unexpected():
        raise AssertionError("No database reads for invalid requests")

    monkeypatch.setattr(core, "current_user", identity)
    monkeypatch.setattr(core, "pool", unexpected)
    res = TestClient(core.app).post("/api/study-plan/monthly/sequence/reading/answer",
        json={"cycleId": "one", "day": 1, "index": 0, "answers": ["a"], "correct": True})
    assert res.status_code == status

