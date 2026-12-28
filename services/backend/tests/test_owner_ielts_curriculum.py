"""Regressions for the owner-only IELTS Band 8 accuracy curriculum."""
from __future__ import annotations

import asyncio
from dataclasses import asdict
from datetime import date, datetime, timedelta, timezone

import pytest

from app.study_plan_thirty import make_thirty_day_schedule, owner_total_minutes
from app.study_plan_owner_curriculum import (
    ARTICLES, MEDIA_MINUTES, OWNER_GRAMMAR_SEQUENCE, OWNER_MEDIA_DAYS,
    SRS_DELAYS, enrich_owner_plan, select_owner_grammar,
    owner_media_assignments,
)
from app.study_plan_thirty_port import _owner_slots_valid, _sync
from app.study_plan_materials import assign_materials


START = date(2026, 11, 22)


def video_pool():
    return {source: {"id": f"10000000-0000-4000-8000-{day:012d}",
                     "title": f"Published TED video {day}"}
            for day, (kind, source, _) in OWNER_MEDIA_DAYS.items()
            if kind == "video"}


def test_grammar_is_source_authored_and_exam_accuracy_first():
    curriculum = make_thirty_day_schedule("B2", START, intensive=True)
    assert len(OWNER_GRAMMAR_SEQUENCE) == 30
    ids = [day["tasks"][0].source_key.split(":")[-2] for day in curriculum]
    assert ids[:7] == ["GM-T286", "GM-T255", "GM-T256", "GM-T358",
                        "GM-T258", "GM-T255", "GM-T260"]
    assert ids[20] == "GM-T329"
    assert ids[29] == "GM-T363"
    assert all(day["tasks"][0].source_key.startswith("grammar-book:v62:") for day in curriculum)
    assert all("IELTS 7+ Grammar" in curriculum[index]["tasks"][0].title for index in (0, 3, 5))
    assert all(day["tasks"][0].stage == 0 for day in curriculum)
    assert select_owner_grammar("B1", 1, []) is None
    assert not any("IELTS 7+ Grammar" in day["tasks"][0].title
                   for day in make_thirty_day_schedule("B1", START))
    assert not any("IELTS 7+ Grammar" in day["tasks"][0].title
                   for day in make_thirty_day_schedule("B2", START))


def test_owner_reading_progresses_from_passages_to_full_papers():
    pools = {
        "reading": [{"source_key": f"reading:test_{i}",
                     "title": f"Academic Reading Test {i}",
                     "href": f"/app/reading/academic/{i}"}
                    for i in range(1, 20)],
        "general_reading": [{"source_key": f"reading-practice:passage_{i}",
                             "title": f"Reading Passage {i}",
                             "href": f"/app/reading/general/{i}?passage=1",
                             "minutes": 20, "question_count": 13}
                            for i in range(1, 40)],
    }
    monday = date(2026, 11, 23)
    days = assign_materials(make_thirty_day_schedule("B2", monday, intensive=True),
                            pools, intensive=True)
    for day in days:
        reading = day["tasks"][1]
        if day["day"] >= 10 and day["day"] % 2 == 0:
            assert reading.source_key.startswith("reading:")
            assert reading.href.startswith("/app/reading/academic/")
        else:
            assert reading.source_key.startswith("reading-practice:")
            assert reading.href.startswith("/app/reading/general/")
    student = assign_materials(make_thirty_day_schedule("B2", monday), pools)
    assert student[1]["tasks"][1].source_key.startswith("reading-practice:")


def test_retention_article_ted_are_real_tasks_with_no_extra_time():
    from app.study_plan_thirty import owner_total_minutes_step
    baseline = make_thirty_day_schedule("B2", START, intensive=True)
    curated = enrich_owner_plan(baseline, video_pool(), level="B2")
    assert len(curated) == len(OWNER_MEDIA_DAYS) == 30
    assert SRS_DELAYS == (1, 3, 7, 16)
    assert MEDIA_MINUTES == 20
    assert all(len(day["tasks"]) == 8 for day in curated)
    assert all(_owner_slots_valid([asdict(task) for task in day["tasks"]])
               for day in curated)
    for before, after in zip(baseline, curated):
        assert sum(task.minutes for task in after["tasks"]) == owner_total_minutes_step(after["day"])
        assert all(5 <= task.minutes <= 90 for task in after["tasks"])
        assert [task.source_key for task in before["tasks"]] == [
            task.source_key for task in after["tasks"][:6]]
        retention = after["tasks"][6]
        assert retention.kind == "retention"
        level = 'A2' if after['day'] <= 10 else 'B1' if after['day'] <= 20 else 'B2'
        assert retention.source_key == 'retention:' + level
        assert retention.href == '/app/reading/retention?level=' + level
        assert '5 min' in retention.title
        media = after["tasks"][7]
        kind, source, objective = OWNER_MEDIA_DAYS[after["day"]]
        assert media.kind == kind and objective in media.title
        if kind == "video":
            assert media.source_key == "video:" + video_pool()[source]["id"]
        else:
            assert media.source_key == "article:" + source


def test_media_stays_on_real_intensive_days_after_owner_start_date_rebase():
    from app.study_plan_thirty import owner_study_date, owner_total_minutes_step
    monday = date(2026, 11, 23)
    base = make_thirty_day_schedule("B2", monday, intensive=True)
    media = owner_media_assignments(base)
    assert sorted(media) == list(range(1, 31))
    assert all(date.fromisoformat(day["date"]).weekday() != 6 for day in base)
    assert [date.fromisoformat(day["date"]) for day in base] == [
        owner_study_date(monday, offset) for offset in range(30)]
    plan = enrich_owner_plan(base, video_pool(), level="B2")
    assert all(sum(task.minutes for task in day["tasks"]) ==
               owner_total_minutes_step(day["day"]) for day in plan)


def test_owner_supplements_are_not_fabricated_when_video_is_unpublished():
    from app.study_plan_thirty import owner_total_minutes_step
    base = make_thirty_day_schedule("B2", START, intensive=True)
    plan = enrich_owner_plan(base, {}, level="B2")
    for day in plan:
        assert sum(task.minutes for task in day["tasks"]) == owner_total_minutes_step(day["day"])
        assert len(day["tasks"]) == 8
        assert day["tasks"][7].kind == "article"
        assert day["tasks"][7].href.startswith("/app/reading/articles/")
    assert enrich_owner_plan(base, {}, level="C1") is base


@pytest.mark.parametrize("kind,source_key", [
    ("retention", "retention:A2"),
    ("retention", "retention:B1"),
    ("retention", "retention:B2"),
    ("retention", "retention:C1"),
    ("article", "article:advertising"),
    ("video", "video:10000000-0000-4000-8000-000000000005"),
])
def test_daily_completion_demands_server_evidence(kind, source_key):
    now = datetime(2026, 11, 23, 8, tzinfo=timezone.utc)
    tasks = make_thirty_day_schedule("B2", START, intensive=True)[0]["tasks"]
    rows = [
        {"kind": task.kind, "source_key": task.source_key, "minutes": task.minutes,
         "completed_at": None}
        for task in tasks
    ]
    rows[1]["minutes"] -= 7
    rows[2]["minutes"] -= 8
    rows.append({"kind": "retention", "source_key": source_key if kind == 'retention' else 'retention:A2',
                 "minutes": 15, "completed_at": None})
    if kind in ("article", "video"):
        rows.append({"kind": kind, "source_key": source_key, "minutes": 20,
                     "completed_at": None})
        rows[1 if kind == "article" else 2]["minutes"] -= 20
    # Real owner supplements always follow the first six primary slots.
    async def run(eligible: bool):
        class Connection:
            def __init__(self):
                self.writes = []

            async def fetch(self, query, *args):
                return rows if "FROM study_plan_30_tasks" in query else []

            async def fetchrow(self, query, *args):
                if "VOCAB_GAME_PRACTICED" in query:
                    return {"completed": 0, "at": None}
                return None

            async def fetchval(self, query, *args):
                if "retention_attempts" in query or (
                    "READING_ARTICLE_PLAN_COMPLETED" in query) or (
                    "FROM video_lesson_progress" in query):
                    return now if eligible else None
                if "count(*)::int FROM study_plan_30_tasks" in query:
                    return 1
                return None

            async def execute(self, query, *args):
                self.writes.append((query, args))

        conn = Connection()
        cycle = {"status": "active", "id": "cycle", "user_id": "owner",
                 "current_day": 1, "opened_at": now - timedelta(hours=1),
                 "started_on": START, "timezone": "Asia/Tashkent"}
        await _sync(conn, cycle, now, owner=True)
        return [args[2] for query, args in conn.writes
                if "UPDATE study_plan_30_tasks" in query and len(args) >= 5]

    assert kind not in asyncio.run(run(False))
    assert kind in asyncio.run(run(True))


def test_owner_academic_passages_are_preferred_on_light_steps_regardless_of_weekday():
    start = date(2026, 11, 24)  # Tuesday: never infer heavy work from weekday.
    plan = make_thirty_day_schedule("B2", start, intensive=True)
    pools = {
        "reading": [{"source_key": "reading:full-1",
                     "title": "Academic Reading Test 1",
                     "href": "/app/reading/academic/full-1"}],
        "academic_passage": [{"source_key": "reading-practice:academic-1",
                              "title": "Academic Reading passage 1",
                              "href": "/app/reading/general/academic-1?passage=1"}],
        "general_reading": [{"source_key": "reading-practice:general-1",
                             "title": "General practice",
                             "href": "/app/reading/general/general-1?passage=1"}],
    }
    assigned = assign_materials(plan, pools, intensive=True)
    assert assigned[0]["tasks"][1].source_key == "reading-practice:general-1"
    assert assigned[1]["tasks"][1].source_key == "reading-practice:academic-1"
    assert assigned[2]["tasks"][1].source_key == "reading-practice:academic-1"
    assert assigned[9]["tasks"][1].source_key == "reading:full-1"
    assert assigned[0]["tasks"][2].source_key == "listening-mcq:1"
    assert assigned[2]["tasks"][2].source_key == "listening-mcq:3"


def test_owner_day_one_projects_distinct_writing_activities():
    from app.study_plan_owner_curriculum import owner_writing_assignments
    from app.study_plan_thirty_port import _owner_writing_exercises

    title, href, key = owner_writing_assignments([])[1]
    task = {"day_number": 1, "title": title, "href": href, "source_key": key,
            "minutes": 40, "completed_at": None,
            "proof": {"typingCompleted": True, "answers": {"sentences": "Five sentences."}}}
    activities = _owner_writing_exercises(task, can_open=True)
    assert [item["id"] for item in activities] == ["typing", "note", "language-stealing"]
    assert sum(item.get("minutes", 0) for item in activities) == 40
    assert (activities[0]["minutes"], href, key) == (5, "/app/writing?tab=typing", "typing:300")
    assert [item["status"] for item in activities] == ["completed", "ready", "ready"]
    assert activities[1]["answer"] is None
    assert "100–130-word paragraph" in activities[1]["instruction"]
    assert activities[-1]["href"] == "/app/writing?tab=language-stealing"
    assert all(item["href"] is None for item in _owner_writing_exercises(task, can_open=False))


@pytest.mark.parametrize(("answers", "qualifying_run", "completed"), [
    ({}, True, False),
    ({"verifiedBook": "wc-G01"}, True, True),
    ({"verifiedBook": "wc-G01"}, False, False),
    ({"verifiedBook": "wc-G09"}, True, False),
    ({"sentences": "An answer."}, True, False),
    ({"note": "A paragraph."}, False, False),
    ({"note": "A paragraph."}, True, False),
    ({"note": " ".join(["word"] * 100)}, True, True),
    ({"sentences": "An answer.", "note": " ".join(["word"] * 130)}, True, True),
])
def test_owner_foundation_requires_cumulative_typing_and_the_paragraph(answers, qualifying_run, completed):
    from app.study_plan_owner_curriculum import owner_writing_assignments

    now = datetime(2026, 11, 28, 8, tzinfo=timezone.utc)
    tasks = [asdict(task) for task in make_thirty_day_schedule("B2", START, intensive=True)[0]["tasks"]]
    for task in tasks:
        task["completed_at"] = now
    tasks[3].update(source_key=owner_writing_assignments([])[1][2],
                    completed_at=None, proof={"answers": answers})

    class Connection:
        def __init__(self):
            self.writes = []

        async def fetch(self, query, *args):
            return tasks if "FROM study_plan_30_tasks" in query else []

        async def fetchval(self, query, *args):
            if "TYPING_RUN_COMPLETED" in query:
                assert args[-1] == 300000
                return now if qualifying_run else None
            return 1

        async def execute(self, query, *args):
            self.writes.append(query)

    conn = Connection()
    cycle = {"status": "active", "id": "cycle", "user_id": "owner",
             "current_day": 1, "opened_at": now - timedelta(hours=1),
             "started_on": START, "timezone": "Asia/Tashkent"}
    asyncio.run(_sync(conn, cycle, now, owner=True))
    assert any("SET completed_at" in query for query in conn.writes) is completed
    assert any('"typingCompleted":true' in query for query in conn.writes) is (qualifying_run and not completed)


def test_all_nine_writing_foundations_link_to_scored_lessons_by_difficulty():
    from app.study_plan_owner_curriculum import foundation_lesson, OWNER_TYPING_KEY
    from app.study_plan_thirty_port import _owner_writing_exercises, _score_skill_stage
    from app.writing_course import topic_for

    levels = []
    books = set()
    for day in range(1, 10):
        task = {"day_number": day, "minutes": 40, "completed_at": None,
                "source_key": OWNER_TYPING_KEY, "proof": {}}
        typing, exercise, optional = _owner_writing_exercises(task, True)
        assert [typing["id"], exercise["id"], optional["id"]] == ["typing", "assignment", "language-stealing"]
        assert exercise["minutes"] == 35
        lesson = foundation_lesson(day)
        assert exercise["href"] == "/app/grammar?tab=writing&book=" + lesson["book"]
        assert _owner_writing_exercises(task, False)[1]["href"] is None
        topic = topic_for(lesson["book"])
        assert topic["title"] == exercise["instructionUz"]
        assert _score_skill_stage(lesson["source_key"], topic["answers"], writing_course=True)["passed"]
        levels.append(topic["level"])
        books.add(lesson["book"])
        task["proof"] = {"answers": {"verifiedBook": lesson["book"]}}
        typing, exercise, _ = _owner_writing_exercises(task, True)
        assert exercise["status"] == "completed" and exercise["href"] is None
        assert typing["status"] == "ready"
    assert books == {f"wc-G0{n}" for n in range(1, 10)}
    assert levels == sorted(levels)
    assert foundation_lesson(10) is None


def test_writing_progression_never_drops_a_level_between_report_and_essay():
    from app.study_plan_thirty import writing_course_plan_task
    from app.writing_course import topic_for
    books = [writing_course_plan_task(day, 3, 20).source_key.split(":")[3] for day in range(1, 31)]
    assert len(set(books)) == 30
    levels = [topic_for(book)["level"] for book in books]
    assert levels == sorted(levels)
    assert books[-1] == "wc-E22"


def test_foundation_verification_binds_the_current_book_and_keeps_typing(monkeypatch):
    from contextlib import nullcontext
    from types import SimpleNamespace
    from unittest.mock import AsyncMock
    from app import study_plan_thirty_port as port
    from app.writing_course import topic_for

    class Clock(datetime):
        @classmethod
        def now(cls, tz=None):
            return cls(2026, 12, 28, 8, tzinfo=timezone.utc)

    row = {"status": "active", "id": "cycle", "current_day": 2, "timezone": "Asia/Tashkent"}
    task = {"source_key": "typing:300", "completed_at": None,
            "proof": {"typingCompleted": True, "answers": {"draft": "Partial draft"}}}

    async def fetchrow(query, *args):
        return task if "study_plan_30_tasks" in query else row

    con = SimpleNamespace(transaction=lambda: nullcontext(), fetchrow=fetchrow, execute=AsyncMock())
    pool = SimpleNamespace(acquire=lambda: nullcontext(con))
    monkeypatch.setattr(port, "datetime", Clock)
    monkeypatch.setattr(port, "plan_participant", AsyncMock(return_value=({"id": "learner", "role": "owner"}, None)))
    monkeypatch.setattr(port.core, "pool", AsyncMock(return_value=pool))
    monkeypatch.setattr(port, "_current", AsyncMock(return_value={"days": []}))
    body = {"kind": "writing", "course": "writing-course", "book": "wc-G01", "day": 2,
            "answers": topic_for("wc-G08")["answers"]}
    monkeypatch.setattr(port.core, "payload", AsyncMock(return_value=body))
    assert asyncio.run(port.verify_skill_grammar(None)).status_code == 409
    body.update(book="wc-G08", answers=[["incorrect"]] * 3)
    assert asyncio.run(port.verify_skill_grammar(None)).status_code == 422
    con.execute.assert_not_awaited()
    body["answers"] = topic_for("wc-G08")["answers"]
    assert asyncio.run(port.verify_skill_grammar(None)).status_code == 200
    con.execute.assert_awaited_once()
    assert con.execute.await_args.args[-1] == {
        "typingCompleted": True, "answers": {"draft": "Partial draft", "verifiedBook": "wc-G08"}}
