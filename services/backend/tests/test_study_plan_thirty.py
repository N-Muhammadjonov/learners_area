"""Contract and regression coverage for the 30-day sequential plan."""
import asyncio
import json
from pathlib import Path
from datetime import date, datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from app import main as core
from app.study_plan_thirty import (
    CONVERSATION_GRAMMAR, DAYS, RETIRED_WRITING_GRAMMAR, SUPPORTED_DURATIONS,
    TARGET_MINUTES, eligible_grammar, level_range,
    make_thirty_day_schedule, normalize_level, read_grammar_catalog,
)
from app.study_plan_materials import assign_materials
from app.study_plan_port import plan_participant
from app.study_plan_thirty_port import (
    _event_kind, _present, _score_skill_stage, _skill_answer_bank, _sync,
    writing_grammar_replacements, _repair_writing_grammar, _typing_minimum_completed, _owner_writing_exercises,
)

START = date(2026, 11, 12)


def test_requires_a_real_cefr_level_from_the_profile():
    assert normalize_level("B2") == "B2"
    assert normalize_level("upper-intermediate") == "B2"
    assert normalize_level("advanced") == "C1"
    assert normalize_level("B2/C1") is None
    assert normalize_level("IELTS 7.5") is None
    assert normalize_level(None) is None
    assert level_range("B2") == ("B2", "C1")
    assert level_range("C2") == ("C2",)
    with pytest.raises(ValueError, match="level_required"):
        level_range("unspecified")


def test_grammar_catalog_reuses_authored_lessons_and_their_real_links():
    content = read_grammar_catalog()
    assert len(content) == 761
    assert sum(unit["source"] == "mastery" for unit in content) == 390
    assert len({(unit["source"], unit["id"]) for unit in content}) == len(content)
    assert sum(unit["source"] == "legacy" for unit in content) == 80
    assert sum(unit["source"] == "speaking" for unit in content) == 77
    assert sum(unit["source"] == "writing" for unit in content) == 214
    for unit in content:
        assert unit["href"].startswith("/app/grammar")
        if unit["source"] in ("speaking", "writing"):
            assert unit["group"] in ("pre","inter","upper","advanced","academic","general","task2")
        assert all(len(stage) == 3 for stage in unit["weights"])


def test_b2_to_c1_grammar_is_interleaved_across_old_and_new_lessons():
    chosen = eligible_grammar("B2", read_grammar_catalog())
    assert len(chosen) >= 30
    assert {unit["level"] for unit in chosen} == {"B2", "C1"}
    assert {unit["source"] for unit in chosen} == {"mastery", "writing"}
    assert all(unit["id"] not in RETIRED_WRITING_GRAMMAR for unit in chosen)


@pytest.mark.parametrize("level", ("B2", "C1", "C2"))
def test_conversation_lessons_are_not_scheduled_as_general_grammar(level):
    for revision in (1, 2, 5):
        days = make_thirty_day_schedule(level, START, revision=revision)
        assert all(day["tasks"][0].href.split("book=")[-1] not in {"c1-3", "c2-4"} for day in days)


def test_thirty_days_each_have_six_exercises_and_120_minute_budget():
    catalog = read_grammar_catalog()
    plan = make_thirty_day_schedule("B2", START, catalog)
    assert plan == make_thirty_day_schedule("B2", START, catalog)
    assert len(plan) == DAYS == 30
    for index, day in enumerate(plan):
        assert day["day"] == index + 1
        assert day["date"] == (START + timedelta(days=index)).isoformat()
        assert len(day["tasks"]) == 6
        assert sum(task.minutes for task in day["tasks"]) == TARGET_MINUTES == 120
        assert {task.kind for task in day["tasks"]} == {
            "grammar", "reading", "listening", "writing", "speaking", "vocabulary"
        }
        assert [task.slot for task in day["tasks"]] == list(range(6))
        assert all(task.href.startswith("/app/") for task in day["tasks"])
    changed = make_thirty_day_schedule("B2", START, catalog, revision=2)
    assert [day["tasks"][0].source_key for day in plan] != [
        day["tasks"][0].source_key for day in changed
    ]


def test_small_curriculum_uses_additional_verified_legacy_stages():
    plan = make_thirty_day_schedule("C2", START)
    assert len(plan) == 30
    assert {day["tasks"][0].stage for day in plan} == {0, 1}
    assert all(day["tasks"][0].source_key.startswith("grammar-book:v62:")
               for day in plan)


def test_server_scores_skill_grammar_answer_keys_not_client_reported_scores():
    bank = _skill_answer_bank()
    assert len(bank) == 197
    assert _score_skill_stage("skill-grammar:writing:advanced:wr-098:0", bank["writing", "task2", "wr-098"])["passed"]
    track, group, unit = next(key for key in bank if key[0] == "speaking" and key[1] == "upper")
    source = f"skill-grammar:{track}:{group}:{unit}:0"
    perfect = [list(items) for items in bank[track,group,unit]]
    result = _score_skill_stage(source, perfect)
    assert result["passed"]
    assert sum(result["correct"]) == sum(result["total"])
    wrong = [["not in the answer key"] * len(items) for items in perfect]
    assert _score_skill_stage(source, wrong)["passed"] is False
    assert _score_skill_stage(source, perfect[:2]) is None
    assert _score_skill_stage(source.replace(":0", ":1"), perfect) is None
    assert _score_skill_stage(source, [[] for _ in range(3)]) is None


def test_client_cannot_pass_off_page_views_as_verified_exercises():
    assert _event_kind("reading:any-verified-attempt") == "reading"
    assert _event_kind("reading-practice:passage") == "reading"
    assert _event_kind("listening:attempt") == "listening"
    assert _event_kind("writing:submission") == "writing"
    assert _event_kind("speaking:attempt") == "speaking"
    assert _event_kind("vocab") == "vocabulary"
    assert _event_kind("grammar:unverified") is None
    assert _event_kind("page-view:reading") is None
    assert _event_kind("typing:run") is None


@pytest.mark.parametrize("path,verb", [
    ("/api/study-plan/monthly/sequence", "get"),
    ("/api/study-plan/monthly/sequence/start", "post"),
    ("/api/study-plan/monthly/sequence/regenerate", "post"),
    ("/api/study-plan/monthly/sequence/grammar/verify", "post"),
])
def test_plan_api_rejects_anonymous_without_database_access(monkeypatch, path, verb):
    async def anonymous(*args, **kwargs):
        return None

    async def unavailable_database():
        raise AssertionError("Unauthenticated requests must never query private plans")

    monkeypatch.setattr(core, "current_user", anonymous)
    monkeypatch.setattr(core, "pool", unavailable_database)
    client = TestClient(core.app)
    result = client.get(path) if verb == "get" else client.post(path, json={})
    assert result.status_code == 401


def test_calendar_hides_all_future_task_links_until_day_is_unlocked():
    class FakeConnection:
        async def fetch(self, query, cid):
            return [
                {"day_number": day, "slot": slot, "kind": kind,
                 "title": kind, "href": "/app/" + kind, "source_key": kind,
                 "minutes": minutes, "stage_index": 0 if slot == 0 else None,
                 "completed_at": None}
                for day in range(1, 31) for slot, (kind, minutes) in enumerate((
                    ("grammar",25), ("reading",30), ("listening",25),
                    ("writing",20), ("speaking",10), ("vocabulary",10)
                ))
            ]

    cycle = {"id": "fixture", "status": "active", "current_day": 1,
             "timezone": "Asia/Tashkent", "user_id": "fixture", "revision": 1,
             "cefr_level": "B2", "started_on": START}
    payload = asyncio.run(_present(FakeConnection(), cycle,
                                   datetime(2026, 11, 12, 8, tzinfo=timezone.utc)))
    assert len(payload["days"]) == 30
    assert payload["totalDays"] == 30
    assert payload["days"][0]["status"] == "active"
    assert all(item["href"] for item in payload["days"][0]["tasks"])
    assert all(day["status"] == "locked" for day in payload["days"][1:])
    assert all(item["href"] is None for day in payload["days"][1:]
               for item in day["tasks"])


def test_next_day_never_unlocks_before_previous_completion_or_calendar_date():
    class FakeConnection:
        def __init__(self, remaining):
            self.remaining = remaining
            self.executed = []

        async def fetch(self, query, *args):
            assert "study_plan_30_tasks" in query
            return [{"kind": kind, "minutes": minutes, "completed_at": START}
                    for kind, minutes in (("grammar",25), ("reading",30),
                    ("listening",25), ("writing",20), ("speaking",10), ("vocabulary",10))]

        async def fetchval(self, query, *args):
            if "max(completed_at)" in query:
                return datetime(2026, 11, 12, 8, tzinfo=timezone.utc)
            return self.remaining

        async def execute(self, query, *args):
            self.executed.append(query)

    row = {"status": "active", "user_id": "user", "id": "cycle",
           "current_day": 1, "started_on": START, "timezone": "Asia/Tashkent"}
    tomorrow = datetime(2026, 11, 13, 8, tzinfo=timezone.utc)
    pending = FakeConnection(1)
    assert asyncio.run(_sync(pending, row, tomorrow))["current_day"] == 1
    assert pending.executed == []
    early = FakeConnection(0)
    today = datetime(2026, 11, 12, 8, tzinfo=timezone.utc)
    assert asyncio.run(_sync(early, row, today))["current_day"] == 1
    assert early.executed == []
    finished = FakeConnection(0)
    assert asyncio.run(_sync(finished, row, tomorrow))["current_day"] == 2
    assert len(finished.executed) == 1


def test_missing_task_rows_cannot_unlock_empty_days():
    class MissingTaskConnection:
        async def fetch(self, query, *args):
            return []

    row = {"status": "active", "user_id": "user", "id": "cycle",
           "current_day": 1, "started_on": START, "timezone": "Asia/Tashkent"}
    now = datetime(2026, 11, 13, 8, tzinfo=timezone.utc)
    with pytest.raises(ValueError, match="invalid_current_day_tasks"):
        asyncio.run(_sync(MissingTaskConnection(), row, now))


def test_grammar_answer_manifest_matches_authored_skill_curriculum():
    source_root = Path(__file__).resolve().parents[3] / "frontend" / "vanilla" / "modules" / "grammar"
    catalog = read_grammar_catalog()
    by_group = {}
    for unit in catalog:
        if unit["source"] in ("speaking", "writing"):
            by_group.setdefault((unit["source"], unit["group"]), []).append(unit)
    answers = _skill_answer_bank()
    writing_index = json.loads((source_root / "writing-v2" / "index.json").read_text())
    writing_rules = {}
    for shard in {c["shard"] for c in writing_index["chapters"]}:
        for chapter in json.loads((source_root / "writing-v2" / shard).read_text()):
            for rule in chapter["rules"]:
                assert rule["id"] not in writing_rules
                writing_rules[rule["id"]] = rule
    assert len(writing_rules) == 120
    writing_course = {}
    for group in ("A", "GT", "E", "G", "L"):
        for lesson in json.loads((source_root / "writing-course" / f"{group}.json").read_text()):
            writing_course["wc-" + lesson["id"]] = lesson
    assert len(writing_course) == 94
    for (track, group), metadata in by_group.items():
        if track == "writing":
            for unit in metadata:
                if unit["id"] in writing_course:
                    lesson = writing_course[unit["id"]]
                    source = f"skill-grammar:writing:{group}:{unit['id']}:0"
                    exercises = lesson["exercises"]
                    choices = [[str(exercises[key]["right"])] for key in ("focus", "concept", "probe")]
                    assert _score_skill_stage(source, choices, writing_course=True)["passed"]
                    assert not _score_skill_stage(source, [["wrong"]] * 3, writing_course=True)["passed"]
                    continue
                rule = writing_rules[unit["id"]]
                actual = [[item["answer"] for item in rule["practice"] if item["stage"] == 1 and item["kind"] == kind] for kind in ("mcq", "judge", "match")]
                assert answers[(track,group,unit["id"])] == actual
                assert _score_skill_stage(f"skill-grammar:writing:{group}:{unit['id']}:0", actual)["passed"]
                assert _score_skill_stage(f"skill-grammar:writing:{group}:{unit['id']}:0", [["wrong"] * len(block) for block in actual])["passed"] is False
            continue
        original = json.loads((source_root / f"book-skill-source-{track}-{group}.json").read_text())
        source_units = {item["id"]: item for item in original["units"]}
        assert set(unit["id"] for unit in metadata) <= set(source_units)
        for unit in metadata:
            stages = source_units[unit["id"]]["stages"]
            actual_answers = [[item["answer"] for item in exercise["items"]]
                              for exercise in stages[0]["groups"]]
            assert answers[(track,group,unit["id"])] == actual_answers


def test_early_cefr_lessons_use_existing_b1_book_evidence_provider():
    for level in ("A0", "A1", "A2"):
        days = make_thirty_day_schedule(level, START)
        for day in days:
            task = day["tasks"][0]
            if task.source_key.startswith("grammar-book:"):
                assert task.source_key.startswith("grammar-book:v62:")
    for level in ("B2", "C1", "C2"):
        days = make_thirty_day_schedule(level, START)
        for day in days:
            task = day["tasks"][0]
            if task.source_key.startswith("grammar-book:"):
                assert not task.source_key.startswith("grammar-book:a")


def test_assignment_materials_uses_general_passages_on_weekdays_and_full_reading_on_sunday():
    schedule = make_thirty_day_schedule("B2", START)
    pools = {
        "reading": [
            {"title": "Reading Test 1", "href": "/app/reading/academic/11",
             "source_key": "reading:11"},
            {"title": "Reading Test 2", "href": "/app/reading/academic/12",
             "source_key": "reading:12"},
        ],
        "general_reading": [
            {"title": f"General Passage {number}",
             "href": f"/app/reading/general/set?passage={number}",
             "source_key": f"reading-practice:{number}",
             "question_count": number * 2, "minutes": 20}
            for number in range(1, 29)
        ],
        "listening": [
            {"title": "Listening Test 1", "href": "/app/listening/tests/21/1",
             "source_key": "listening:21"},
            {"title": "Listening Test 2", "href": "/app/listening/tests/22/1",
             "source_key": "listening:22"},
        ],
        "writing_lesson": [
            {"title": "Writing grammar lesson",
             "href": "/app/grammar?tab=writing&book=unit1",
             "source_key": "skill-grammar:writing:general:unit1:0"}
        ],
        "writing_exam": [
            {"title": "Writing Task 1", "href": "/app/writing/prompts/31",
             "source_key": "writing:31"}
        ],
        "typing": [
            {"title": "Typing 30s", "href": "/app/writing?tab=typing",
             "source_key": "typing:30"}
        ],
        "speaking_lesson": [
            {"title": "Speaking grammar lesson",
             "href": "/app/grammar?tab=speaking&book=unit1",
             "source_key": "skill-grammar:speaking:upper:unit1:0"}
        ],
        "speaking_part1": [
            {"title": "Speaking Part 1",
             "href": "/app/speaking/ai?part=part1&promptId=33",
             "source_key": "speaking:33"}
        ],
    }
    enriched = assign_materials(schedule, pools)
    assert len(enriched) == DAYS
    assert enriched[0]["tasks"][1].source_key.startswith("reading-practice:")
    assert enriched[3]["tasks"][1].source_key == "reading:11"
    assert enriched[10]["tasks"][1].source_key == "reading:12"
    assert enriched[0]["tasks"][2].source_key == "listening:21"
    assert enriched[1]["tasks"][2].source_key == "listening:22"
    assert enriched[0]["tasks"][3].source_key.startswith("skill-grammar:writing:")
    assert enriched[1]["tasks"][3].source_key == "typing:30"
    assert enriched[0]["tasks"][4].source_key.startswith("skill-grammar:speaking:")
    assert enriched[1]["tasks"][4].source_key == "speaking:33"
    assert all(sum(task.minutes for task in day["tasks"]) == TARGET_MINUTES
               for day in enriched)
    assert schedule[0]["tasks"][1].source_key == "reading"


def test_full_reading_only_on_sundays_and_general_passages_do_not_repeat():
    schedule = make_thirty_day_schedule("B1", START)
    pools = {
        "reading": [
            {"title": f"Reading Test {number}",
             "href": f"/app/reading/academic/{number}",
             "source_key": f"reading:{number}"}
            for number in range(1, 8)
        ],
        "general_reading": [
            {"title": f"General Passage {number}",
             "href": f"/app/reading/general/set?passage={number}",
             "source_key": f"reading-practice:{number}",
             "question_count": number, "minutes": 15}
            for number in range(1, 161)
        ],
    }
    enriched = assign_materials(schedule, pools)
    used = []
    sunday_tests = []
    for day in enriched:
        reading = day["tasks"][1]
        if date.fromisoformat(day["date"]).weekday() == 6:
            sunday_tests.append(reading.source_key)
            assert reading.href.startswith("/app/reading/academic/")
            assert reading.minutes == 60
        else:
            used.append(reading.source_key)
            assert reading.source_key.startswith("reading-practice:")
            assert reading.href.startswith("/app/reading/general/")
            assert reading.minutes < 60
    assert sunday_tests == ["reading:1", "reading:2", "reading:3", "reading:4"]
    assert len(used) == len(set(used))


def test_first_two_weeks_stay_at_the_learner_level():
    plan = make_thirty_day_schedule("B2", START)
    b2 = {unit["id"] for unit in read_grammar_catalog() if unit["level"] == "B2"}
    assert all(day["tasks"][0].source_key.split(":")[-2] in b2 for day in plan[:14])
    assert all(day["tasks"][0].minutes == (10 if date.fromisoformat(day["date"]).weekday() == 6
                                          else day["tasks"][0].minutes)
               for day in plan[:14])


def test_plan_materials_rejects_unsafe_or_fake_routes():
    schedule = make_thirty_day_schedule("B2", START)
    bad = {
        "reading": [
            {"title": "Untrusted", "href": "https://foreign.invalid",
             "source_key": "reading:fake"}
        ],
        "general_reading": [
            {"title": "Untrusted", "href": "//foreign.invalid",
             "source_key": "reading-practice:fake"}
        ],
    }
    enriched = assign_materials(schedule, bad)
    assert enriched[0]["tasks"][1].source_key == "reading"
    assert enriched[0]["tasks"][1].href == "/app/reading/general"
    assert enriched[3]["tasks"][1].source_key == "reading"
    assert enriched[3]["tasks"][1].href == "/app/reading/academic"


@pytest.mark.parametrize("duration", (7, 30))
def test_user_selected_durations_generate_real_six_task_days(duration):
    schedule = make_thirty_day_schedule("B2", START, days=duration)
    assert duration in SUPPORTED_DURATIONS
    assert len(schedule) == duration
    assert [d["day"] for d in schedule] == list(range(1, duration + 1))
    for day in schedule:
        assert len(day["tasks"]) == 6
        assert sum(task.minutes for task in day["tasks"]) == TARGET_MINUTES
    with pytest.raises(ValueError, match="invalid_duration"):
        make_thirty_day_schedule("B2", START, days=60)
    with pytest.raises(ValueError, match="invalid_duration"):
        make_thirty_day_schedule("B2", START, days=True)


def test_seven_day_api_projection_has_no_eighth_day_or_unlocked_future_links():
    class FakeConnection:
        async def fetch(self, query, cid):
            return [
                {"day_number": day, "slot": slot, "kind": kind,
                 "title": kind, "href": "/app/" + kind, "source_key": kind,
                 "minutes": minutes, "stage_index": 0 if slot == 0 else None,
                 "completed_at": None}
                for day in range(1, 8)
                for slot, (kind, minutes) in enumerate((
                    ("grammar", 25), ("reading", 30), ("listening", 25),
                    ("writing", 20), ("speaking", 10), ("vocabulary", 10),
                ))
            ]

    cycle = {"id": "fixture", "status": "active", "current_day": 1,
             "timezone": "Asia/Tashkent", "user_id": "fixture",
             "revision": 1, "cefr_level": "B2", "duration_days": 7,
             "started_on": START}
    payload = asyncio.run(_present(
        FakeConnection(), cycle, datetime(2026, 11, 12, 8, tzinfo=timezone.utc)))
    assert payload["totalDays"] == 7
    assert len(payload["days"]) == 7
    assert all(day["status"] == "locked" for day in payload["days"][1:])
    assert all(task["href"] is None for day in payload["days"][1:]
               for task in day["tasks"])


def test_seventh_completed_day_finishes_seven_day_cycle():
    class FakeConnection:
        def __init__(self):
            self.executed = []

        async def fetch(self, query, *args):
            return [{"kind": kind, "minutes": minutes, "completed_at": START}
                    for kind, minutes in (
                        ("grammar",25), ("reading",30), ("listening",25),
                        ("writing",20), ("speaking",10), ("vocabulary",10))]

        async def fetchval(self, query, *args):
            return 0

        async def execute(self, query, *args):
            self.executed.append(query)

    row = {"status": "active", "user_id": "user", "id": "cycle",
           "current_day": 7, "duration_days": 7,
           "started_on": START, "timezone": "Asia/Tashkent"}
    fake = FakeConnection()
    done = asyncio.run(_sync(
        fake, row, datetime(2026, 11, 18, 8, tzinfo=timezone.utc)))
    assert done["status"] == "completed"
    assert len(fake.executed) == 1
    assert "status='completed'" in fake.executed[0]


@pytest.mark.parametrize("role,allowed", [
    ("student", True), ("owner", True),
    ("teacher", False), ("admin", False),
])
def test_plan_access_is_scoped_without_widening_other_student_endpoints(
        monkeypatch, role, allowed):
    async def identity(req, active=True):
        return {"id": "fixture", "role": role}

    monkeypatch.setattr(core, "current_user", identity)
    user, error = asyncio.run(plan_participant(object()))
    assert (error is None) is allowed
    if allowed:
        assert user["role"] == role
    else:
        assert error.status_code == 403


@pytest.mark.parametrize("value", [60, 0, -7, True, "7", [], None])
def test_invalid_duration_is_rejected_before_database_reads(monkeypatch, value):
    async def authenticated(*args, **kwargs):
        return {"id": "fixture", "role": "owner"}

    async def database_not_needed():
        raise AssertionError("invalid duration must be rejected before opening database")

    monkeypatch.setattr(core, "current_user", authenticated)
    monkeypatch.setattr(core, "pool", database_not_needed)
    with TestClient(core.app) as client:
        result = client.post("/api/study-plan/monthly/sequence/start",
                             json={"days": value})
    assert result.status_code == 400
    assert result.json()["error"] == "invalid_duration"


def test_production_asgi_dispatch_exposes_sequenced_plan_and_level_check(monkeypatch):
    """The deployed launcher dispatches study-plan URLs to browser, not core.app."""
    from app.asgi import application, browser

    paths = {route.path for route in browser.routes}
    assert "/api/study-plan/monthly/sequence" in paths
    assert "/api/study-plan/monthly/sequence/start" in paths
    assert "/api/study-plan/monthly/sequence/regenerate" in paths
    assert "/api/study-plan/monthly/sequence/level" in paths
    assert "/api/study-plan/monthly/sequence/level/start" in paths

    async def anonymous(*args, **kwargs):
        return None

    async def db_not_needed():
        raise AssertionError("Anonymous plan routes must never connect to the DB")

    monkeypatch.setattr(core, "current_user", anonymous)
    monkeypatch.setattr(core, "pool", db_not_needed)
    with TestClient(application, raise_server_exceptions=False) as client:
        for path in ("/api/study-plan/monthly/sequence",
                     "/api/study-plan/monthly/sequence/level"):
            result = client.get(path)
            assert result.status_code == 401, (path, result.text)
            assert result.json()["error"] == "unauthenticated"


@pytest.mark.parametrize("duration", [7, 30])
def test_overdue_plan_days_roll_forward_and_preserve_source_task_links(duration):
    class Fake:
        async def fetch(self, query, cycle_id):
            return [
                {"day_number": day, "slot": slot, "kind": kind,
                 "title": kind, "href": "/app/" + kind, "source_key": kind,
                 "minutes": minutes, "stage_index": 0 if slot == 0 else None,
                 "completed_at": None}
                for day in range(1, duration + 1)
                for slot, (kind, minutes) in enumerate((
                    ("grammar", 25), ("reading", 30), ("listening", 25),
                    ("writing", 20), ("speaking", 10), ("vocabulary", 10),
                ))
            ]

    cycle = {"id": "fixture", "status": "active", "current_day": 1,
             "timezone": "Asia/Tashkent", "user_id": "user",
             "cefr_level": "B2", "revision": 1, "duration_days": duration,
             "started_on": START}
    now = datetime(2026, 11, 16, 8, tzinfo=timezone.utc)
    plan = asyncio.run(_present(Fake(), cycle, now))
    assert plan["days"][0]["date"] == date(2026, 11, 16)
    assert plan["days"][0]["originalDate"] == START
    assert plan["days"][0]["rescheduled"] is True
    assert plan["days"][1]["date"] == date(2026, 11, 17)
    assert plan["days"][-1]["date"] == date(2026, 11, 16) + timedelta(days=duration-1)
    assert all(task["status"] == "ready" for task in plan["days"][0]["tasks"])
    assert all(task["href"] is None for day in plan["days"][1:] for task in day["tasks"])
    assert all(day["status"] == "locked" for day in plan["days"][1:])


def test_completed_days_keep_verified_dates_while_remaining_days_shift():
    class Fake:
        async def fetch(self, query, cycle_id):
            rows = []
            for day in range(1, 8):
                for slot, (kind, minutes) in enumerate((
                    ("grammar",25), ("reading",30), ("listening",25),
                    ("writing",20), ("speaking",10), ("vocabulary",10),
                )):
                    done = (datetime(2026, 11, 12 + day, 10, tzinfo=timezone.utc)
                            if day < 3 else None)
                    rows.append({"day_number": day, "slot": slot, "kind": kind,
                                 "title": kind, "href": "/app/" + kind,
                                 "source_key": kind, "minutes": minutes,
                                 "stage_index": 0 if slot == 0 else None,
                                 "completed_at": done})
            return rows

    cycle = {"id": "fixture", "status": "active", "current_day": 3,
             "timezone": "Asia/Tashkent", "started_on": START,
             "user_id": "user", "cefr_level": "B2", "revision": 1,
             "duration_days": 7}
    plan = asyncio.run(_present(Fake(), cycle,
                                datetime(2026, 11, 20, 8, tzinfo=timezone.utc)))
    assert [x["date"] for x in plan["days"][:4]] == [
        date(2026,11,13), date(2026,11,14),
        date(2026,11,20), date(2026,11,21),
    ]
    assert [x["status"] for x in plan["days"][:4]] == [
        "completed", "completed", "active", "locked"]
    assert plan["completedDays"] == 2
    assert all(x["status"] == "completed" for x in plan["days"][0]["tasks"])


def test_late_daily_completion_waits_until_the_following_real_calendar_day():
    class FakeConnection:
        def __init__(self):
            self.executed = []

        async def fetch(self, query, *args):
            return [{"kind": kind, "minutes": minutes,
                     "completed_at": datetime(2026, 11, 16, 10, tzinfo=timezone.utc)}
                    for kind, minutes in (
                        ("grammar",25), ("reading",30), ("listening",25),
                        ("writing",20), ("speaking",10), ("vocabulary",10))]

        async def fetchval(self, query, *args):
            if "max(completed_at)" in query:
                return datetime(2026, 11, 16, 10, tzinfo=timezone.utc)
            return 0

        async def execute(self, query, *args):
            self.executed.append(query)

    cycle = {"status": "active", "user_id": "user", "id": "cycle",
             "current_day": 1, "duration_days": 7,
             "started_on": START, "timezone": "Asia/Tashkent"}
    same_day = FakeConnection()
    outcome = asyncio.run(_sync(
        same_day, cycle, datetime(2026, 11, 16, 14, tzinfo=timezone.utc)))
    assert outcome["current_day"] == 1
    assert same_day.executed == []
    following = FakeConnection()
    opened = asyncio.run(_sync(
        following, cycle, datetime(2026, 11, 17, 8, tzinfo=timezone.utc)))
    assert opened["current_day"] == 2
    assert len(following.executed) == 1


@pytest.mark.parametrize("level", ("A0", "A1", "A2", "B1", "B2", "C1", "C2"))
def test_plan_grammar_uses_written_material_for_all_levels(level):
    for revision in (1, 2, 5):
        for day in make_thirty_day_schedule(level, START, revision=revision):
            task = day["tasks"][0]
            assert "tab=speaking" not in task.href
            assert not any(task.href.endswith(unit) for unit in CONVERSATION_GRAMMAR)


def test_writing_grammar_replacements_keep_the_day_and_grading_route():
    cycle = {"cefr_level": "B2", "started_on": START, "revision": 1, "duration_days": 30}
    rows = [
        {"day_number": 15, "slot": 0, "kind": "grammar", "minutes": 25,
         "href": "/app/grammar?tab=speaking&book=spk-58", "source_key": "skill-grammar:speaking:upper:spk-58:0"},
        {"day_number": 18, "slot": 3, "kind": "writing", "minutes": 20,
         "href": "/app/grammar?tab=writing&book=wr-098", "source_key": "skill-grammar:writing:advanced:wr-098:0"},
    ]
    grammar, writing = writing_grammar_replacements(cycle, rows, owner=True)
    scheduled = make_thirty_day_schedule("B2", START, intensive=True)[14]["tasks"][0]
    assert grammar[:2] == (15, 0)
    assert grammar[2:] == (scheduled.title, scheduled.href, scheduled.source_key,
                           scheduled.stage, list(scheduled.blocks))
    assert grammar[4].startswith("grammar-book:v62:")
    assert writing[:2] == (18, 3)
    assert writing[3:] == ("/app/grammar?tab=writing&book=wr-098",
                           "skill-grammar:writing:task2:wr-098:0", None, None)
    assert ("writing", "task2", "wr-098") in _skill_answer_bank()



def test_owner_typing_link_and_partial_completion():
    from app.study_plan_owner_curriculum import OWNER_TYPING_HREF, OWNER_TYPING_KEY
    assert OWNER_TYPING_HREF == "/app/writing?tab=typing"
    task = {"day_number": 1, "minutes": 25, "source_key": OWNER_TYPING_KEY,
            "title": "Writing foundation", "href": OWNER_TYPING_HREF,
            "completed_at": None, "proof": {}}
    typing = _owner_writing_exercises(task, True)[0]
    assert typing["href"] == OWNER_TYPING_HREF
    assert typing["minutes"] == 5
    assert typing["status"] == "ready"
    assert "in total" in typing["instruction"]
    task["proof"] = {"typingCompleted": True}
    assert _owner_writing_exercises(task, True)[0]["status"] == "completed"


def test_typing_minimum_queries_all_signed_runs_in_the_open_day():
    from uuid import uuid4
    now = datetime(2026, 11, 28, 16, tzinfo=timezone.utc)
    opened = now - timedelta(hours=1)
    uid = uuid4()

    class Connection:
        async def fetchval(self, query, *args):
            assert args == (uid, opened, now, "Asia/Tashkent", 300000)
            assert "SUM(active_ms)" in query
            assert "GROUP BY r.id" in query
            assert "pausedMs" in query
            assert "run_token_id" in query
            assert "presetSeconds" not in query
            assert "accuracy" not in query
            return now

    assert asyncio.run(_typing_minimum_completed(
        Connection(), uid, opened, now, "Asia/Tashkent")) == now


def test_saved_tasks_open_existing_players_without_losing_the_exercise():
    from app.study_plan_thirty_port import _practice_href
    assert _practice_href("/app/listening/general/abc?part=2") == "/app/listening/tests/abc?part=2"
    assert _practice_href("/app/courses/ielts/lessons/unit") == "/app/assignments/lessons/unit"
    assert _practice_href("/app/reading/general/abc") == "/app/reading/general/abc"


def test_assigned_speaking_links_preserve_exact_prompt_and_plan_accounting():
    from app.study_plan_rules import speaking_practice_href
    from app.study_plan_store import task_payload
    from app.study_plan_thirty_port import _practice_href

    prompt = "00e26575-f133-4ffe-9d30-2aaceb6ee533"
    legacy = f"/app/speaking/ai?part=part1&promptId={prompt}"
    practice = f"/app/speaking/practice?part=part1&promptId={prompt}&fromPlan=1"
    assert speaking_practice_href("part1", prompt) == practice
    assert _practice_href(legacy) == practice
    assert _practice_href(practice) == practice
    assert _practice_href("/app/speaking/ai") == "/app/speaking/ai?fromPlan=1"
    entry = {"task_key": "speaking:" + prompt, "title": "Speaking", "skill": "speaking",
             "completed_at": None, "retired_at": None, "href": legacy, "reason": "diagnostic",
             "minutes": 10, "planned_on": START, "original_on": START, "state": "planned"}
    assert task_payload(entry, START)["href"] == practice
    assert task_payload(dict(entry, completed_at=START), START)["href"] is None


def test_completed_owner_day_cannot_expose_ready_optional_writing_exercises():
    done_at = datetime(2026, 11, 12, 8, tzinfo=timezone.utc)
    class Connection:
        async def fetch(self, query, cid):
            return [
                {"day_number": day, "slot": slot, "kind": kind, "title": kind,
                 "href": "/app/writing?tab=typing" if kind == "writing" else "/app/" + kind,
                 "source_key": "typing:300" if kind == "writing" else kind,
                 "minutes": minutes, "stage_index": 0 if slot == 0 else None,
                 "completed_at": done_at if day == 1 else None, "proof": {}}
                for day in range(1, 8)
                for slot, (kind, minutes) in enumerate((("grammar",20),("reading",30),
                    ("listening",15),("writing",40),("speaking",20),("vocabulary",55)))
            ]
    cycle = {"id": "cycle", "status": "active", "current_day": 1,
             "duration_days": 7, "timezone": "Asia/Tashkent", "cefr_level": "B2",
             "started_on": done_at.date(), "opened_at": done_at,
             "revision": 1, "completed_at": None}
    plan = asyncio.run(_present(Connection(), cycle, done_at, owner=True))
    day = plan["days"][0]
    assert day["status"] == "completed"
    writing = next(task for task in day["tasks"] if task["kind"] == "writing")
    assert all(item["status"] != "ready" and item["href"] is None
               for item in writing["exercises"])


def test_topic_plan_key_is_stable_and_route_targets_topic():
    from app.study_plan_rules import speaking_topic_href, speaking_topic_source_key
    from urllib.parse import parse_qs, urlsplit
    query = parse_qs(urlsplit(speaking_topic_href("part1", "work & study")).query)
    assert query == {"part": ["part1"], "topic": ["work & study"], "fromPlan": ["1"]}
    assert speaking_topic_source_key("part1", "study") != speaking_topic_source_key("part2", "study")
    assert len(speaking_topic_source_key("part1", "a" * 500)) < 100


def test_speaking_topic_materials_include_all_parts():
    from app.study_plan_speaking import load_speaking_topics
    from app.study_plan_rules import speaking_topic_source_key
    class Connection:
        async def fetch(self, query):
            assert "GROUP BY p.part" in query and "p.is_active" in query
            return [
                {"part": "part1", "topic_key": "work & study", "topic_title": "Work & study"},
                {"part": "part2", "topic_key": "study", "topic_title": "Study"},
                {"part": "part3", "topic_key": "study", "topic_title": "Study"},
            ]
    pools = asyncio.run(load_speaking_topics(Connection()))
    assert len(pools["part1"]) == len(pools["part2"]) == len(pools["part3"]) == 1
    assert pools["part1"][0]["source_key"] == speaking_topic_source_key("part1", "work & study")
    assert "topic=work+%26+study" in pools["part1"][0]["href"]
    assert "promptId" not in pools["part1"][0]["href"]

def test_saved_writing_plan_refreshes_every_group_to_current_topic_titles():
    cycle = {"id": "fixture", "cefr_level": "B2", "started_on": START,
             "revision": 1, "duration_days": 30, "current_day": 1}
    rows = [
        {"day_number": 2, "slot": 0, "kind": "grammar", "minutes": 20,
         "href": "/app/grammar?tab=writing&book=wr-083",
         "source_key": "skill-grammar:writing:task2:wr-083:0"},
        {"day_number": 3, "slot": 3, "kind": "writing", "minutes": 20,
         "href": "/app/grammar?tab=writing&book=wr-001",
         "source_key": "skill-grammar:writing:academic:wr-001:0"},
        {"day_number": 4, "slot": 3, "kind": "writing", "minutes": 20,
         "href": "/app/grammar?tab=writing&book=wr-032",
         "source_key": "skill-grammar:writing:general:wr-032:0"},
        {"day_number": 5, "slot": 3, "kind": "writing", "minutes": 20,
         "href": "/app/grammar?tab=writing&book=wr-078",
         "source_key": "skill-grammar:writing:task2:wr-078:0"},
    ]
    class Connection:
        async def fetch(self, query, *args):
            assert "source_key LIKE 'skill-grammar:writing:%'" in query
            assert "completed_at IS NULL" in query
            assert args[:2] == ("fixture", 1)
            return rows

        async def executemany(self, query, records):
            assert "completed_at IS NULL" in query
            assert "IS DISTINCT FROM" in query
            assert "proof=" not in query and "minutes=" not in query
            self.records = records

    con = Connection()
    asyncio.run(_repair_writing_grammar(con, cycle, owner=False))
    assert len(con.records) == 4
    titles = [r[3] for r in con.records]
    from app.writing_course import topic_for
    for title, old_id in zip(titles, ("wr-083", "wr-001", "wr-032", "wr-078")):
        assert topic_for(old_id)["title"] in title
    for row, record in zip(rows, con.records):
        assert record[1:3] == (row["day_number"], row["slot"])
        assert record[4] == row["href"]
        assert record[5] == row["source_key"]
    # Reopening the already repaired plan must not issue any writes.
    for row, record in zip(rows, con.records):
        row.update(zip(("title", "href", "source_key", "stage_index", "block_weights"), record[3:]))
    con.records = []
    asyncio.run(_repair_writing_grammar(con, cycle, owner=False))
    assert con.records == []


def test_new_writing_plan_uses_current_topics_and_scores_their_choices():
    from app.writing_course import topic_for
    catalog = read_grammar_catalog()
    current = [u for u in catalog if u["source"] == "writing" and u["id"].startswith("wc-")]
    assert len(current) == 94
    for unit in current:
        assert unit["title"] == topic_for(unit["id"])["title"]
        assert unit["href"].endswith("book=" + unit["id"])
        source = f"skill-grammar:writing:{unit['group']}:{unit['id']}:0"
        correct = topic_for(unit["id"])["answers"]
        assert _score_skill_stage(source, correct, writing_course=True)["passed"]
        wrong = [[str((int(block[0]) + 1) % 3)] for block in correct]
        assert not _score_skill_stage(source, wrong, writing_course=True)["passed"]

    for level in ("B1", "B2", "C1"):
        plan = make_thirty_day_schedule(level, START)
        writing = [task for day in plan for task in day["tasks"][:1]
                   if task.source_key.startswith("skill-grammar:writing:")]
        assert writing
        assert all("book=wc-" in task.href for task in writing)

    source = "skill-grammar:writing:task2:wr-083:0"
    assert _score_skill_stage(source, topic_for("wr-083")["answers"], writing_course=True)["passed"]
    assert not _score_skill_stage(source, [["99"], ["98"], ["97"]], writing_course=True)["passed"]


def test_saved_writing_plan_uses_known_rule_id_and_does_not_guess_unknown_ids():
    cycle = {"cefr_level": "B2", "started_on": START, "revision": 1, "duration_days": 30}
    rows = [
        {"day_number": 1, "slot": 0, "kind": "grammar", "minutes": 20,
         "href": "/app/grammar/practice?book=wr-078&track=writing&from=plan",
         "source_key": "old-writing-key"},
        {"day_number": 2, "slot": 0, "kind": "grammar", "minutes": 20,
         "href": "/app/grammar?tab=writing&book=wr-999",
         "source_key": "skill-grammar:writing:task2:wr-999:0"},
    ]
    replacements = list(writing_grammar_replacements(cycle, rows))
    assert len(replacements) == 1
    assert replacements[0][3:5] == ("/app/grammar?tab=writing&book=wr-078",
                                    "skill-grammar:writing:task2:wr-078:0")

@pytest.mark.parametrize("owner", [True, False])
def test_daily_full_tests_and_role_specific_writing_follow_exact_plan_days(owner):
    from app.study_plan_owner_curriculum import OWNER_TYPING_KEY
    from app.writing_course import topic_for
    tests = [{"source_key": f"listening:exam-{day}",
              "href": f"/app/listening/tests/exam-{day}/1", "title": f"Listening Test {day}"}
             for day in range(1, 33)]
    days = make_thirty_day_schedule("B2", START, intensive=owner)
    prompts = [{"source_key": f"writing:fixture-{kind}", "task_type": kind,
                "href": f"/app/writing/prompts/fixture-{kind}", "title": "Writing — Fixture"}
               for kind in ("task1", "task2")]
    catalogue = list(tests)
    if owner:
        catalogue[1], catalogue[11] = catalogue[11], catalogue[1]
    plan = assign_materials(days, {"listening": catalogue, "writing_exam": prompts},
                            intensive=owner, daily_full_tests=True)
    writing_keys = set()
    for number, day in enumerate(plan, 1):
        assert day["tasks"][2].source_key == tests[number - 1]["source_key"]
        assert day["tasks"][2].href == tests[number - 1]["href"]
        writing = day["tasks"][3]
        assert sum(task.minutes for task in day["tasks"]) == sum(task.minutes for task in days[number - 1]["tasks"])
        if owner:
            if number < 10:
                assert writing.source_key == OWNER_TYPING_KEY
            elif number < 20:
                assert writing.source_key == prompts[0]["source_key"]
            else:
                assert writing.source_key in {prompt["source_key"] for prompt in prompts} | {"writing-full"}
                if number == 20:
                    assert writing.source_key == prompts[1]["source_key"]
            continue
        assert writing.title.startswith("Grammar for Writing")
        assert writing.source_key not in writing_keys
        writing_keys.add(writing.source_key)
        lesson = topic_for(writing.source_key.split(":")[3])
        assert lesson["group"] == ("academic" if number < 20 else "task2")
        assert _score_skill_stage(writing.source_key, lesson["answers"], writing_course=True)["passed"]


def test_owner_saved_plan_repairs_only_wrong_papers_by_absolute_day(monkeypatch):
    from app import browser_listening
    from app.study_plan_materials import listening_plan_materials, owner_listening_sequence
    from app.study_plan_thirty_port import _repair_saved_plan_practice

    cards = [{"testId": str(i), "title": f"Listening Test {i}"} for i in range(1, 33)]
    cards[1], cards[11] = cards[11], cards[1]
    originals = listening_plan_materials(cards)
    ordered = owner_listening_sequence(originals)
    assert [r["source_key"] for r in ordered] == [f"listening:{n}" for n in range(1, 33)]
    assert originals[1]["source_key"] == "listening:12"
    extras = listening_plan_materials([{"title": "Intro", "testId": "a"}, cards[0],
                                        {"title": "Test 1", "testId": "b"}])
    assert owner_listening_sequence(extras) == [extras[1], extras[0], extras[2]]

    async def catalogue(con, user, kind, params):
        assert user["role"] == "owner" and kind == "academic_full_test"
        return {"cards": cards}

    monkeypatch.setattr(browser_listening, "catalogue", catalogue)

    class Connection:
        def __init__(self):
            self.changes = []

        async def fetch(self, sql, cid, start_day, owner):
            assert owner and start_day == 2 and "completed_at IS NULL" in sql and "proof IS NULL" in sql
            return [dict(originals[n - 1], day_number=n, slot=3, kind="listening")
                    for n in range(start_day, 31)]

        async def executemany(self, sql, rows):
            self.changes.extend(rows)

    con = Connection()
    asyncio.run(_repair_saved_plan_practice(con, {"id": 1, "current_day": 2, "user_id": 8}, owner=True))
    assert con.changes == [
        (1, n, 3, f"Listening — Listening Test {n}", f"/app/listening/tests/{n}/1", f"listening:{n}")
        for n in (2, 12)]
