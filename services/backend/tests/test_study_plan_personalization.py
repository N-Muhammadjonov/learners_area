from datetime import date

from app import main  # Load the application before route modules.
from app.study_plan_materials import assign_materials
from app.study_plan_personalization import SKILLS, Personalization, adapt_workload, combine_evidence
from app.study_plan_thirty import make_thirty_day_schedule


def test_first_week_increases_time_on_the_primary_gap_by_at_least_thirty_percent():
    # Four equally weighted learner profiles with the same total placement
    # score, different verified weakest skills and the same calendar.
    start = date(2026, 11, 23)
    baseline = make_thirty_day_schedule("B2", start, days=7)
    totals = [0, 0]
    for weak in SKILLS:
        placement = {skill: {"correct": 1 if skill == weak else 3, "total": 3}
                     for skill in SKILLS}
        rows = [
            {"skill": skill, "source": f"{skill}:{i}", "correct": 4 if skill == weak else 9, "total": 10}
            for skill in SKILLS for i in range(2)
        ]
        profile = combine_evidence(rows, placement, {}, [], 0, 0)
        assert profile.priorities == (weak,)
        adapted = adapt_workload(baseline, profile, "B2")
        for index, plan in enumerate((baseline, adapted)):
            totals[index] += sum(task.minutes for day in plan for task in day["tasks"] if task.kind == weak)
            assert all(sum(task.minutes for task in day["tasks"]) == 120 for day in plan)
    assert totals[1] >= totals[0] * 1.30


def test_recent_graded_work_outweighs_quiz_and_complete_output_is_exposure_only():
    def sample(skill, index, correct):
        return {"skill": skill, "source": f"{skill}:{index}", "correct": correct, "total": 10}

    profile = combine_evidence(
        [sample("reading", 1, 9), sample("reading", 2, 10),
         sample("listening", 1, 2), sample("listening", 2, 4)],
        {"reading": {"correct": 0, "total": 3}, "listening": {"correct": 3, "total": 3}},
        {}, ["writing"], 4, 3,
    )
    assert profile.priorities == ("listening", "writing")
    assert profile.scores["reading"] > profile.scores["listening"]
    assert "writing" not in profile.scores and "speaking" not in profile.scores
    assert (profile.writing_samples, profile.speaking_samples) == (4, 3)
    cold = combine_evidence([sample("reading", 1, 0)], {}, {}, [], 0, 0)
    assert cold.priorities == ()
    assert not cold.ready_for_full_reading("B2", 7)


def test_sequence_uses_open_next_mcqs_and_reserves_enough_time_for_full_listening():
    profile = Personalization(practiced=frozenset({"listening-mcq:4", "reading-practice:first"}))
    start = date(2026, 11, 23)
    base = make_thirty_day_schedule("B2", start, days=7)
    adapted = adapt_workload(base, profile, "B2", short_listening_days=2)
    pools = {
        "listening_mcq": [
            {"source_key": f"listening-mcq:{n}", "title": f"MCQ {n}", "href": f"/app/listening/mcq/day/{n}"}
            for n in (4, 5, 6)
        ],
        "listening": [
            {"source_key": "listening:full", "title": "Full Listening", "href": "/app/listening/tests/full/1"},
        ],
        "general_reading": [
            {"source_key": f"reading-practice:{n}", "title": str(n), "href": f"/app/reading/general/{n}?passage=1"}
            for n in ("first", "second")
        ],
    }
    plan = assign_materials(adapted, pools, personalization=profile, level="B2")
    assert [day["tasks"][2].source_key for day in plan[:3]] == [
        "listening-mcq:5", "listening-mcq:6", "listening:full"]
    assert all(day["tasks"][2].minutes >= 35 for day in plan[2:])
    assert plan[0]["tasks"][1].source_key == "reading-practice:second"


def test_only_essay_days_with_forty_minutes_use_task_two():
    base = make_thirty_day_schedule("B2", date(2026, 11, 23))
    profile = Personalization(scores={"grammar": .45}, writing_samples=2)
    plan = assign_materials(adapt_workload(base, profile, "B2"), {
        "writing_exam": [
            {"source_key": f"writing:{task}", "title": task, "task_type": task,
             "href": f"/app/writing/prompts/{task}"}
            for task in ("task1", "task2")
        ],
    }, personalization=profile, level="B2")
    essays = [day for day in plan if day["tasks"][3].source_key == "writing:task2"]
    assert [day["day"] for day in essays] == [20, 24, 27, 30]
    assert all(day["tasks"][3].minutes >= 40 for day in essays)


def test_plan_writing_submission_saves_without_evaluation(monkeypatch):
    from contextlib import asynccontextmanager

    from fastapi.testclient import TestClient
    from app import step32_writing_submit
    from app.study_plan_thirty_port import _practice_href

    class Connection:
        status = "draft"
        answer = " ".join(["word"] * 149)

        @asynccontextmanager
        async def transaction(self):
            yield

        async def fetchrow(self, query, submission_id, owner_id):
            assert str(owner_id) == "37b3eb5c-b650-4800-a78c-b3ce12d03d62"
            return {"status": self.status, "content": self.answer, "task_type": "task1", "prompt_snapshot": None}

        async def execute(self, query, submission_id, owner_id, word_count):
            assert word_count == 150
            assert "status='submitted'" in query
            self.status = "submitted"

    con = Connection()

    class Pool:
        @asynccontextmanager
        async def acquire(self):
            yield con

    async def pool():
        return Pool()

    async def user(*args, **kwargs):
        return {"id": main.uuid_value("37b3eb5c-b650-4800-a78c-b3ce12d03d62")}

    async def no_provider(*args, **kwargs):
        raise AssertionError("A plan exercise must not invoke an AI provider")

    monkeypatch.setattr(main, "pool", pool)
    monkeypatch.setattr(main, "current_user", user)
    monkeypatch.setattr(step32_writing_submit.coach, "evaluate", no_provider)
    monkeypatch.setattr(step32_writing_submit, "evaluation_limit", no_provider)
    path = "/api/writing/submissions/76f13dc2-497f-4600-b584-3f931b377e52/submit?mode=practice"
    client = TestClient(main.app)
    assert client.post(path).json() == {"error": "too_short", "minimumWords": 150}
    con.answer += " word"
    assert client.post(path).json() == {"ok": True, "status": "submitted", "evaluationId": None}
    assert client.post(path).json()["status"] == "submitted"
    assert _practice_href("/app/writing/prompts/a") == "/app/writing/prompts/a?fromPlan=1"
    assert _practice_href("/app/speaking/ai?part=part2") == "/app/speaking/ai?part=part2&fromPlan=1"
