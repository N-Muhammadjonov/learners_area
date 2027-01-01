"""Regression coverage for real cycle transitions and personalized workloads."""
from datetime import date, datetime, timezone
from unittest.mock import AsyncMock
from uuid import UUID

import pytest

from app import study_plan_thirty_port as plan
from app.study_plan_budget import audio_minutes, cover_paper
from app.study_plan_level import read_bank
from app.study_plan_personalization import Personalization
from test_academy_learning_journey import create_actor, journey, request

ROUTE = "/api/study-plan/monthly/sequence"


def pools():
    def items(kind, source, count=35):
        return [dict(source_key=f"{source}:{i}", title=f"{kind} Test {i}",
                     href=f"/app/{kind}/{i}/1", audio_minutes=39)
                for i in range(1, count + 1)]
    return {"reading": items("reading/academic", "reading"),
            "general_reading": items("reading/general", "reading-practice"),
            "listening": items("listening/tests", "listening")}


def materials(monkeypatch, score=.9):
    monkeypatch.setattr(plan, "load_material_pools", AsyncMock(return_value=pools()))
    monkeypatch.setattr(plan, "load_owner_pack_pool", AsyncMock(return_value=[]))
    monkeypatch.setattr(plan, "load_personalization", AsyncMock(
        return_value=Personalization(scores={"reading":score})))


@pytest.mark.asyncio
@pytest.mark.parametrize("minutes", [5, 15, 30, 45, 59, 60, 75, 90, 120, 180, 540, 600])
@pytest.mark.parametrize("days", [7, 30])
async def test_budget_and_sunday_papers(minutes, days, monkeypatch):
    materials(monkeypatch)
    monkeypatch.setattr(plan, "daily_minutes", AsyncMock(return_value=minutes))
    rows = await plan._build_plan(None, dict(id=1,role="student"), "C2", date(2027,1,1),
                                  datetime.now(timezone.utc),duration=days)
    tests = []
    full = []
    for d in rows:
        assert sum(t.minutes for t in d["tasks"]) == d["budget"] == minutes
        assert all(5 <= t.minutes <= 90 for t in d["tasks"])
        for task in d["tasks"]:
            if task.kind == "listening":
                assert task.minutes >= 39
                tests.append(int(task.source_key.split(":")[1]))
            if task.source_key.startswith("reading:"):
                assert task.minutes >= 60
                full.append(d["day"])
    assert full == ([10,17,24] if days == 30 and minutes >= 60 else [])
    if days == 30:
        assert tests == list(range(1,len(tests)+1))
        if minutes >= 120:
            assert len(tests) == 30


def test_recording_floors_keep_credit_and_round_up():
    assert audio_minutes(2340.1) == 40
    previous = [{"kind":kind,"source_key":kind+":id","completed_at":kind=="writing"}
                for kind in ("reading","listening","writing","grammar")]
    old = dict(reading=40,listening=15,writing=40,grammar=25)
    result = cover_paper(previous, old.copy(), 2339)
    assert result["listening"]==39 and result["writing"]==40
    assert result["reading"]==60 and result["grammar"]>=5


@pytest.mark.asyncio
@pytest.mark.parametrize("days", [7,30])
async def test_profile_is_for_creation_only_and_completed_cycle_can_restart(journey, monkeypatch, days):
    db, client = journey
    student = await create_actor(db, "Budget learner", "student")
    uid = student["id"]
    materials(monkeypatch)
    await db.execute("INSERT INTO onboarding_profiles(user_id,daily_study_minutes) VALUES ($1,60)", uid)

    async def post(path, body, status=200):
        return await request(client,student,"POST",ROUTE+path,status,json=body)

    await post("/level/manual",{"level":"B2"})
    available = await request(client,student,"GET",ROUTE)
    assert available["dailyMinutes"]==60 and available["level"]=="B2"
    first = await post("/start",{"days":days},201)
    assert first["level"]=="B2"
    cid = UUID(first["cycleId"])
    await db.execute("""UPDATE study_plan_30_tasks SET completed_at=now(),proof='{"ok":true}'
        WHERE cycle_id=$1 AND day_number=1 AND slot=(SELECT min(slot) FROM study_plan_30_tasks
          WHERE day_number=1 AND cycle_id=$1)""",cid)
    now = await post("/sync",{})
    await post("/level/manual",{"level":"C2"})
    alt = 7 if days==30 else 30
    changed = await post("/regenerate",{"confirmed":True,"days":alt})
    assert changed["level"]=="B2" and changed["days"][0]==now["days"][0]
    assert all(d["minutes"]==60 for d in changed["days"])

    async def check(passed):
        quiz = await post("/level/start",{"level":"C1"},201)
        items = await db.fetchval("SELECT question_order FROM study_plan_30_level_checks WHERE user_id=$1",uid)
        answers = [(q["options"].index(read_bank()[q["id"]]["answer"])+int(not passed))%len(q["options"])
                   for q in items]
        grade = await post("/level/submit",{"attemptId":quiz["attemptId"],"answers":answers})
        assert grade["passed"] is passed

    await check(True)
    await post("/level/manual",{"level":"B1"})
    result = await post("/sync",{})
    assert result["level"]=="C1" and result["days"][0]==changed["days"][0]
    await check(False)
    assert (await post("/sync",{}))["level"]=="C1"
    await db.execute("UPDATE study_plan_30_tasks SET completed_at=now() WHERE cycle_id=$1",cid)
    await db.execute("UPDATE study_plan_30_cycles SET current_day=duration_days WHERE id=$1",cid)
    assert (await post("/sync",{}))["state"]=="completed"
    second = await post("/start",{"days":days},201)
    assert second["level"]=="C1" and second["cycleId"]!=str(cid)
    assert second["currentDay"]==1 and second["completedDays"]==0
    assert (await post("/start",{"days":days}))["cycleId"]==second["cycleId"]
    archive = await db.fetchrow("SELECT * FROM study_plan_30_archive WHERE cycle_id=$1 AND user_id=$2",cid,uid)
    assert archive["cycle"]["status"]=="completed"
    assert all(t["completed_at"] for t in archive["tasks"])
    assert archive["tasks"][0]["proof"]=={"ok":True}


@pytest.mark.asyncio
async def test_existing_recording_uses_real_length_and_does_not_change_an_answer(journey):
    db, client = journey
    student = await create_actor(db, "Existing student", "student")
    teacher = await create_actor(db, "Recording teacher", "teacher")
    uid = student["id"]
    start = datetime.now(timezone.utc)
    paper = await db.fetchval("""INSERT INTO listening_tests
        (created_by_user_id,title,audio_type,audio_url,publication_state)
        VALUES($1,'Test 1','audio','/api/resources/listening/test.mp3','published')
        RETURNING id""", teacher["id"])
    await db.execute("""INSERT INTO listening_packages(test_id,source_id,payload,source_hash,audio_object_key)
        VALUES($1,'plan:1',$2,repeat('a',64),'listening/test.mp3')""", paper,
        {"collection":"academic","sections":[],"questions":[],"audio":{"durationSec":2341}})
    await db.execute("INSERT INTO onboarding_profiles(user_id,current_level,daily_study_minutes) VALUES($1,'C1',60)",uid)
    cid = await db.fetchval("""INSERT INTO study_plan_30_cycles
        (user_id,started_on,timezone,cefr_level,opened_at,repair_revision)
        VALUES($1,$2,'Asia/Tashkent','B1',$3,'sequence-20261213-student') RETURNING id""",
        uid,start.date(),start)
    days = plan.student_retention_days(plan.make_thirty_day_schedule("B1",start.date()),"B1")
    await db.executemany(plan.INSERT_TASK,plan._records(cid,days))
    await db.execute("""UPDATE study_plan_30_tasks SET href=$2,source_key=$3 WHERE cycle_id=$1 AND slot=2""",
                     cid,f"/app/listening/tests/{paper}/1",f"listening:{paper}")
    await db.execute("""UPDATE study_plan_30_tasks SET completed_at=now(),proof='{"ok":true}'
        WHERE cycle_id=$1 AND day_number=1 AND slot=0""",cid)
    first = await request(client,student,"POST",ROUTE+"/sync")
    assert first["level"]=="B1" and first["days"][0]["tasks"][0]["status"]=="completed"
    assert first["days"][0]["tasks"][2]["minutes"]>=40
    assert all(d["minutes"]==60 for d in first["days"][1:])
    assert all(t["minutes"]>=40 for d in first["days"] for t in d["tasks"] if t["kind"]=="listening")
    assert first==await request(client,student,"POST",ROUTE+"/sync")
