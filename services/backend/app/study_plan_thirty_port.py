"""Learner and owner plan API for seven or thirty server-verified study days."""
from __future__ import annotations

import json
from dataclasses import replace
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

from . import main as core
from . import study_plan_questions as questions
from .browser_common import live
from .study_plan_evidence import EVENTS
from .study_plan_budget import KINDS, daily_minutes, fit_student, fit_owner, cover_paper
from .study_plan_port import failure, response, plan_participant
from .study_plan_rules import saved_practice_href
from .study_plan_speaking import completed_speaking_topic, repair_saved_speaking_topics
from .study_plan_thirty import (PlanTask, DAYS, SUPPORTED_DURATIONS, TARGET_MINUTES,
    OWNER_TARGET_MINUTES, OWNER_LIGHT_MINUTES, VALID_DAILY_TOTALS,
    CONVERSATION_GRAMMAR, RETIRED_WRITING_GRAMMAR, grammar_plan_task,
    make_thirty_day_schedule, normalize_level, plan_level, owner_study_date, read_grammar_catalog, writing_course_plan_task)
from .study_plan_personalization import adapt_owner_workload, adapt_workload, load_personalization
from .study_plan_materials import (assign_materials, load_material_pools,
    assign_intro_vocabulary, assign_owner_vocabulary, listening_plan_materials, owner_listening_sequence, load_owner_pack_pool)
from .study_plan_owner_curriculum import (OWNER_FOUNDATION_WRITING, OWNER_TYPING_HREF,
    OWNER_TYPING_KEY, OWNER_TYPING_MINUTES, OWNER_TYPING_SECONDS, OWNER_WRITING_PRACTICE,
    enrich_owner_plan, foundation_answer_in_range, foundation_lesson, load_owner_video_pool,
    owner_foundation_exercises, owner_retention_target, owner_writing_assignments)
from .video_evidence import VIDEO_COMPLETION
from .writing_course import topic_for

router = APIRouter(prefix="/api/study-plan/monthly/sequence")
OWNER_BASELINE_BANDS = {"listening": 6.5, "reading": 7.0, "writing": 5.5, "speaking": 6.0}
OWNER_TARGET_BAND = 8.0
CYCLE_READ = "SELECT * FROM study_plan_30_cycles WHERE user_id=$1"
CYCLE = CYCLE_READ + " FOR UPDATE"


def _repair_revision(owner: bool) -> str:
    return "sequence-20270101-owner" if owner else "sequence-20270101-student"


class _SyncNeeded(Exception):
    """A read-only projection found new authoritative evidence or a day change."""



CURRENT = """SELECT day_number,slot,kind,title,href,source_key,minutes,
             stage_index,block_weights,completed_at,proof,day_budget FROM study_plan_30_tasks
             WHERE cycle_id=$1 AND day_number=$2 ORDER BY slot"""
INSERT_TASK = """INSERT INTO study_plan_30_tasks
    (cycle_id,day_number,slot,kind,title,href,source_key,minutes,stage_index,block_weights,day_budget)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)"""
SKILL_ANSWER_FILE = Path(__file__).with_name("data") / "study_plan_30_skill_answers.json"
_SKILL_ANSWERS: dict[tuple[str, str, str], list[list[str]]] | None = None


def _timezone(name: str | None) -> ZoneInfo:
    try:
        return ZoneInfo(name or "Asia/Tashkent")
    except (KeyError, ValueError):
        return ZoneInfo("Asia/Tashkent")


async def _profile(con, user_id, *, active_level=None) -> tuple[str | None, ZoneInfo]:
    # The last successful check survives a retake. A self-reported change
    # cannot silently change the level of a running plan at a weekly refresh.
    level = await con.fetchval("""SELECT COALESCE(
        (SELECT COALESCE(approved_level,last_passed_level) FROM study_plan_30_level_checks WHERE user_id=$1),
        (SELECT payload->>'level' FROM activity_events WHERE user_id=$1 AND type='PUBLIC_LEVEL_HINT'
           AND payload ? 'skills' ORDER BY created_at DESC LIMIT 1),
        $2::text, (SELECT current_level FROM onboarding_profiles WHERE user_id=$1))""",
        user_id, active_level)
    zone = await con.fetchval(
        "SELECT timezone FROM study_plan_preferences WHERE user_id=$1", user_id)
    return plan_level(level), _timezone(zone)


def _records(cycle_id, days: list[dict], after_day: int = 0) -> list[tuple]:
    return [
        (cycle_id, day["day"], task.slot, task.kind, task.title, task.href,
         task.source_key, task.minutes, task.stage if task.kind == "grammar" else None,
         list(task.blocks) if task.kind == "grammar" and task.stage is not None else None, day.get("budget"))
        for day in days if day["day"] > after_day for task in day["tasks"]
    ]


def _owner_slots_valid(tasks: list) -> bool:
    kinds = [task["kind"] for task in tasks]
    return (kinds[:6] == ["grammar", "reading", "listening", "writing", "speaking", "vocabulary"]
            and (len(kinds) == 6 or
                 len(kinds) in (7, 8) and kinds[6] == "retention"
                 and (len(kinds) == 7 or kinds[7] in ("article", "video"))))


STUDENT_RECALL_MINUTES = 10
RECALL_LEVELS = ('A2', 'B1', 'B2', 'C1', 'C2')


def _student_recall(day, level):
    target = plan_level(level) or 'B1'
    return PlanTask(day, 6, 'retention',
                    f'Retention {target} — read, recall and review (50+ points, at least 30 characters)',
                    f'/app/reading/retention?level={target}', f'retention:{target}',
                    STUDENT_RECALL_MINUTES)


def _valid_day(tasks, owner):
    if tasks and tasks[0].get("day_budget") is not None:
        budget = tasks[0]["day_budget"]
        slots = [t["slot"] for t in tasks]
        return (5 <= budget <= 600 and sum(t["minutes"] for t in tasks) == budget
                and slots == sorted(set(slots))
                and all(t.get("day_budget") == budget and 5 <= t["minutes"] <= 90 for t in tasks)
                and (_owner_slots_valid(tasks) if owner else all(
                    0 <= t["slot"] < len(KINDS) and t["kind"] == KINDS[t["slot"]] for t in tasks)))
    if not _owner_slots_valid(tasks):
        return False
    minutes = sum(t['minutes'] for t in tasks)
    if owner:
        return minutes in VALID_DAILY_TOTALS
    if len(tasks) == 6:  # seven-day plan, completed history or pre-upgrade preview
        return minutes == TARGET_MINUTES
    return (len(tasks) == 7 and tasks[6]['minutes'] == STUDENT_RECALL_MINUTES
            and minutes in (TARGET_MINUTES, TARGET_MINUTES + STUDENT_RECALL_MINUTES))


def student_retention_days(days, level):
    """Add recall after material assignment. Leave core activity IDs intact."""
    result = []
    for day in days:
        tasks = list(day['tasks'])
        if len(tasks) == 6:
            donor = max(range(6), key=lambda slot: tasks[slot].minutes)
            tasks[donor] = replace(tasks[donor], minutes=tasks[donor].minutes - STUDENT_RECALL_MINUTES)
            tasks.append(_student_recall(day['day'], level))
        result.append({**day, 'tasks': tasks})
    return result


async def _upgrade_student_recall(con, cycle):
    """Called once under the cycle lock. Never reopen or reprice completed work."""
    if cycle.get('duration_days') != DAYS:
        return
    task = _student_recall(cycle['current_day'], cycle['cefr_level'])
    # The current day may have only a five-minute exercise left. Preserve
    # all historical estimates in that case and display the extra ten minutes.
    await con.execute("""WITH missing AS (
        SELECT day_number,
               (array_agg(slot ORDER BY minutes DESC, slot)
                FILTER (WHERE completed_at IS NULL AND minutes >= 5 + $6::int))[1] donor
        FROM study_plan_30_tasks
        WHERE cycle_id=$1 AND day_number >= $2
        GROUP BY day_number
        HAVING count(*)=6 AND max(slot)=5 AND count(day_budget)=0 AND bool_or(completed_at IS NULL)
               AND NOT bool_or(kind='retention')
    ), adjusted AS (
        UPDATE study_plan_30_tasks t SET minutes=t.minutes-$6::int
        FROM missing m WHERE t.cycle_id=$1 AND t.day_number=m.day_number
          AND t.slot=m.donor AND t.completed_at IS NULL
    )
    INSERT INTO study_plan_30_tasks(cycle_id,day_number,slot,kind,title,href,source_key,minutes)
    SELECT $1,day_number,6,'retention',$3,$4,$5,$6::int FROM missing""",
        cycle['id'], cycle['current_day'], task.title, task.href, task.source_key, task.minutes)


def _event_kind(key: str) -> str | None:
    if key.startswith(("reading:", "reading-practice:")):
        return "reading"
    if key.startswith("listening:"):
        return "listening"
    if key.startswith("writing:"):
        return "writing"
    if key.startswith("speaking:"):
        return "speaking"
    if key == "vocab":
        return "vocabulary"
    return None


def _skill_answer_bank() -> dict[tuple[str, str, str], list[list[str]]]:
    global _SKILL_ANSWERS
    if _SKILL_ANSWERS is None:
        data = json.loads(SKILL_ANSWER_FILE.read_text(encoding="utf-8"))
        if data.get("version") != 1 or not isinstance(data.get("units"), list):
            raise ValueError("invalid_skill_answer_bank")
        revised = json.loads(SKILL_ANSWER_FILE.with_name("study_plan_30_writing_v2_answers.json").read_text(encoding="utf-8"))
        if revised.get("version") != 1 or not isinstance(revised.get("units"), list):
            raise ValueError("invalid_writing_v2_answer_bank")
        writing = revised["units"]
        if len(writing) != 120 or len({unit["id"] for unit in writing}) != 120 or any(unit["track"] != "writing" or unit["stage"] != 0 for unit in writing):
            raise ValueError("invalid_writing_v2_answer_bank")
        _SKILL_ANSWERS = {
            (unit["track"], unit["group"], unit["id"]): unit["answers"]
            for unit in [u for u in data["units"] if u["track"] != "writing"] + writing if unit["stage"] == 0
        }
    return _SKILL_ANSWERS


def _score_skill_stage(source_key: str, answers: object, *, writing_course: bool = False) -> dict | None:
    """Grade actual first-stage choices using the backend's source-owned key."""
    parts = source_key.split(":")
    if len(parts) != 5 or parts[0] != "skill-grammar" or parts[4] != "0":
        return None
    group = "task2" if parts[1] == "writing" and parts[2] == "advanced" else parts[2]
    if writing_course or parts[3].startswith("wc-"):
        topic = topic_for(parts[3]) if parts[1] == "writing" else None
        expected = topic["answers"] if topic else None
    else:
        expected = _skill_answer_bank().get((parts[1], group, parts[3]))
    if not expected or not isinstance(answers, list) or len(answers) != 3:
        return None
    grades = []
    for supplied, correct in zip(answers, expected):
        if (not isinstance(supplied, list) or len(supplied) != len(correct)
                or not all(isinstance(item, str) and 0 < len(item) <= 500 for item in supplied)):
            return None
        grades.append(sum(actual == answer for actual, answer in zip(supplied, correct)))
    # Each exercise block must be submitted in full, with at least 75% accuracy.
    if any(correct * 4 < total * 3 for correct, total in zip(grades, map(len, expected))):
        return {"passed": False, "correct": grades,
                "total": [len(group) for group in expected]}
    return {"passed": True, "correct": grades,
            "total": [len(group) for group in expected]}


async def _typing_minimum_completed(con, uid, opened_at, now, evidence_zone):
    """Credit distinct signed runs, using actual unpaused time, not the selected mode."""
    return await con.fetchval("""SELECT MAX(verified_at) FROM (
        SELECT r.id, MAX(e.created_at) AS verified_at,
          MAX(LEAST(r.duration_ms::numeric, CASE
            WHEN jsonb_typeof(e.payload->'startedAt')='number'
              AND jsonb_typeof(e.payload->'finishedAt')='number'
              AND jsonb_typeof(e.payload->'pausedMs')='number'
            THEN GREATEST(0, (e.payload->>'finishedAt')::numeric
              - (e.payload->>'startedAt')::numeric
              - GREATEST(0, (e.payload->>'pausedMs')::numeric))
            ELSE 0 END)) AS active_ms
        FROM activity_events e
        JOIN typing_runs r ON r.user_id=e.user_id
          AND r.id::text=e.payload->>'runId'
          AND r.run_token_id::text=e.payload->>'runTokenId'
        WHERE e.user_id=$1 AND e.type='TYPING_RUN_COMPLETED'
          AND e.created_at BETWEEN $2 AND $3
          AND ($4::text IS NULL OR EXTRACT(ISODOW FROM e.created_at AT TIME ZONE $4) <> 7)
          AND CASE WHEN jsonb_typeof(e.payload->'startedAt')='number'
            THEN (e.payload->>'startedAt')::numeric >= EXTRACT(EPOCH FROM $2::timestamptz)*1000
            ELSE false END
          AND r.typed_chars > 0 AND r.duration_ms > 0
        GROUP BY r.id
      ) runs
      HAVING COALESCE(SUM(active_ms), 0) >= $5""",
        uid, opened_at, now, evidence_zone, OWNER_TYPING_SECONDS * 1000)


async def _sync(con, cycle: dict, now: datetime, *, owner: bool = False, preview: bool = False) -> dict:
    if cycle["status"] != "active":
        return cycle
    # Sunday has a separate owner programme and never advances this sequence.
    zone = _timezone(cycle["timezone"])
    if owner and now.astimezone(zone).weekday() == 6:
        return cycle
    evidence_zone = zone.key if owner else None
    uid, cid, day = cycle["user_id"], cycle["id"], cycle["current_day"]
    tasks = await con.fetch(CURRENT, cid, day)
    if not _valid_day(tasks, owner):
        raise ValueError("invalid_current_day_tasks")
    pending = {task["kind"]: task for task in tasks
               if task["completed_at"] is None and task["kind"] != "grammar"}
    if pending:
        # Backend evidence is authoritative. Client-provided completion flags are ignored.
        events = await con.fetch(f"""SELECT source_key, MIN(happened_at) AS happened_at,
                 count(DISTINCT event_key)::int AS evidence_count
          FROM ({EVENTS}) e WHERE happened_at >= $2 AND happened_at <= $3
            AND ($4::text IS NULL OR EXTRACT(ISODOW FROM happened_at AT TIME ZONE $4) <> 7)
          GROUP BY source_key""", uid, cycle["opened_at"], now, evidence_zone)
        verified = {}
        for item in events:
            kind = _event_kind(item["source_key"])
            if kind not in pending:
                continue
            required = pending[kind]["source_key"]
            if required != kind and required != item["source_key"]:
                continue
            if kind == "vocabulary" and item["evidence_count"] < 10:
                continue
            if kind not in verified or item["happened_at"] < verified[kind][0]:
                verified[kind] = (item["happened_at"], item["source_key"])

        if "vocabulary" in pending and "vocabulary" not in verified:
            # A completed practice task and a verified recall are different.
            # Count the same vocabulary entry once across reviews, games and
            # cards. Only the most recent self-assessment can contribute.
            practice = await con.fetchrow("""WITH activity AS MATERIALIZED (
                SELECT id, type, payload, created_at
                FROM activity_events
                WHERE user_id=$1 AND type IN ('VOCAB_GAME_PRACTICED', 'VOCAB_REVIEWED')
                  AND created_at BETWEEN $2 AND $3
                  AND ($4::text IS NULL OR EXTRACT(ISODOW FROM created_at AT TIME ZONE $4::text) <> 7)
            ), cards AS (
                SELECT DISTINCT ON (payload->>'entryId') payload, created_at
                FROM activity WHERE type='VOCAB_GAME_PRACTICED' AND payload->>'kind'='self'
                ORDER BY payload->>'entryId', created_at DESC, id DESC
            ), practice AS (
                SELECT payload, created_at, false AS self_mark
                FROM activity WHERE type='VOCAB_GAME_PRACTICED'
                  AND payload->>'verified'='true' AND payload->>'correct'='true'
                UNION ALL
                SELECT jsonb_build_object('entryId',payload->>'id'), created_at, false
                FROM activity WHERE type='VOCAB_REVIEWED' AND payload->>'outcome'='correct'
                UNION ALL
                SELECT payload, created_at, true FROM cards WHERE payload->>'correct'='true'
            )
            SELECT COUNT(DISTINCT payload->>'entryId')::int AS completed,
                   COUNT(DISTINCT payload->>'entryId') FILTER (WHERE NOT self_mark) AS recalls,
                   MAX(created_at) AS at
            FROM practice WHERE NULLIF(payload->>'entryId','') IS NOT NULL""",
                uid, cycle["opened_at"], now, evidence_zone)
            if practice and practice["completed"] >= 10:
                source = ("vocab_game_recall" if practice.get("recalls", practice["completed"]) >= 10
                          else "vocab_flashcard_practice")
                verified["vocabulary"] = (practice["at"], source)

        speaking = pending.get("speaking")
        if speaking and speaking["source_key"].startswith("speaking-topic:"):
            completed = await completed_speaking_topic(
                con, uid, speaking["source_key"], cycle["opened_at"], now, evidence_zone)
            if completed is not None:
                verified["speaking"] = (completed, speaking["source_key"])

        # Submission is proof of work. An AI grade is never required here.
        if "writing" in verified:
            selected = pending["writing"]["source_key"]
            prompt_id = selected.split(":", 1)[1] if selected.startswith("writing:") else None
            minimum = 120
            if owner and prompt_id and 10 <= day <= DAYS:
                task_type = OWNER_WRITING_PRACTICE[day - 10][0]
                minimum = 250 if task_type == "task2" else 150
            done_at = await con.fetchval("""SELECT MIN(submitted_at)
              FROM writing_submissions WHERE user_id=$1
                AND submitted_at >= $2 AND submitted_at <= $3
                AND status<>'draft' AND word_count >= $5
                AND ($6::text IS NULL OR EXTRACT(ISODOW FROM submitted_at AT TIME ZONE $6) <> 7)
                AND ($4::uuid IS NULL OR prompt_id=$4::uuid)""",
                uid, cycle["opened_at"], now, prompt_id, minimum, evidence_zone)
            if done_at is None:
                verified.pop("writing")
            else:
                verified["writing"] = (done_at, selected)

        writing_task = pending.get("writing")
        if writing_task and writing_task["source_key"].startswith("typing:"):
            try:
                seconds = int(writing_task["source_key"].split(":", 1)[1])
            except (ValueError, IndexError):
                seconds = 0
            if seconds == OWNER_TYPING_SECONDS:
                finished_at = await _typing_minimum_completed(
                    con, uid, cycle["opened_at"], now, evidence_zone)
                proof = writing_task.get("proof") or {}
                answers = proof.get("answers", {})
                exercises = owner_foundation_exercises(day, writing_task["minutes"]) if owner else []
                # Typed time and a graded lesson can arrive in either order.
                # Credits from answers already submitted before the switch still count.
                lesson = foundation_lesson(day) if exercises else None
                lesson_done = lesson and answers.get("verifiedBook") == lesson["book"]
                legacy_done = all(foundation_answer_in_range(item, answers.get(item["id"], ""))
                                  for item in exercises)
                if finished_at and (lesson_done or legacy_done):
                    verified["writing"] = (now if exercises else finished_at, OWNER_TYPING_KEY)
                elif finished_at and not proof.get("typingCompleted"):
                    if preview:
                        raise _SyncNeeded
                    await con.execute("""UPDATE study_plan_30_tasks
                        SET proof=COALESCE(proof, '{}'::jsonb) || '{"typingCompleted":true}'::jsonb
                        WHERE cycle_id=$1 AND day_number=$2 AND kind='writing'""", cid, day)
            elif seconds in (30, 60, 120, 180):
                finished_at = await con.fetchval("""SELECT MAX(finished_at)
                    FROM typing_runs WHERE user_id=$1
                    AND started_at >= $2 AND finished_at <= $3
                    AND finished_at IS NOT NULL AND duration_ms >= $4
                    AND ($5::text IS NULL OR EXTRACT(ISODOW FROM finished_at AT TIME ZONE $5) <> 7)
                    AND typed_chars >= 35 AND accuracy >= 75""",
                    uid, cycle["opened_at"], now, seconds * 1000, evidence_zone)
                if finished_at is not None:
                    verified["writing"] = (finished_at, writing_task["source_key"])

        if owner and writing_task and writing_task["source_key"] == "writing-full":
            finished_at = await con.fetchval("""SELECT MIN(paper.finished_at) FROM (
              SELECT p.finalized_at AS finished_at
              FROM writing_exam_papers p
              JOIN writing_exam_paper_entries e ON e.paper_id=p.id
              JOIN writing_submissions s ON s.id=e.submission_id AND s.user_id=p.user_id
              WHERE p.user_id=$1 AND p.mode='full' AND p.started_at >= $2 AND p.finalized_at <= $3
                AND p.finalize_reason IN ('submitted','timeout')
                AND EXTRACT(ISODOW FROM p.finalized_at AT TIME ZONE $4::text) <> 7
                AND s.status<>'draft' AND s.word_count >= CASE WHEN e.task_type='task1' THEN 150 ELSE 250 END
              GROUP BY p.id,p.finalized_at HAVING COUNT(DISTINCT e.task_type)=2
            ) paper""", uid, cycle["opened_at"], now, evidence_zone)
            if finished_at is not None:
                verified["writing"] = (finished_at, "writing-full")

        mcq_task = pending.get("listening")
        if mcq_task and mcq_task["source_key"].startswith("listening-mcq:"):
            from .step17_mcq_port import programme_snapshot
            programme = await programme_snapshot(con, {"id": uid})
            source_key = mcq_task["source_key"]
            assigned = next((row for row in programme
                             if f"listening-mcq:{row['id']}" == source_key), None)
            if assigned:
                finished = assigned["reasoned_at"]
                if (finished and cycle["opened_at"] <= finished <= now
                        and (not owner or finished.astimezone(zone).weekday() != 6)):
                    verified["listening"] = (finished, source_key)

        retention_task = pending.get("retention")
        if retention_task and retention_task["source_key"] in {f'retention:{v}' for v in RECALL_LEVELS}:
            completed_at = await con.fetchval("""SELECT MIN(completed_at)
                FROM retention_attempts WHERE user_id=$1 AND level=$2
                  AND status='completed' AND score >= 50
                  AND length(btrim(coalesce(recall_text,''))) >= 30
                  AND completed_at >= $3 AND completed_at <= $4
                  AND ($5::text IS NULL OR EXTRACT(ISODOW FROM completed_at AT TIME ZONE $5) <> 7)""",
                uid, retention_task["source_key"].split(":")[1], cycle["opened_at"], now, evidence_zone)
            if completed_at is not None:
                verified["retention"] = (completed_at, retention_task["source_key"])

        if owner:
            article_task = pending.get("article")
            if article_task and article_task["source_key"].startswith("article:"):
                article_id = article_task["source_key"].split(":", 1)[1]
                completed_at = await con.fetchval("""SELECT MIN(created_at)
                    FROM activity_events
                    WHERE user_id=$1 AND type='READING_ARTICLE_PLAN_COMPLETED'
                      AND payload->>'articleId'=$2 AND created_at >= $3
                      AND created_at <= $4 AND (payload->>'answerCount')::int > 0""",
                    uid, article_id, cycle["opened_at"], now)
                if completed_at is not None:
                    verified["article"] = (completed_at, article_task["source_key"])

            video_task = pending.get("video")
            if video_task and video_task["source_key"].startswith("video:"):
                target_id = core.uuid_value(video_task["source_key"].split(":", 1)[1])
                if target_id is not None:
                    completed_at = await con.fetchval(
                        VIDEO_COMPLETION, uid, target_id, cycle["opened_at"], now)
                    if completed_at is not None:
                        verified["video"] = (completed_at, video_task["source_key"])

        for kind, (completed_at, source) in verified.items():
            if preview:
                raise _SyncNeeded
            await con.execute("""UPDATE study_plan_30_tasks
              SET completed_at=$4,proof=COALESCE(proof, '{}'::jsonb) || $5::jsonb
              WHERE cycle_id=$1 AND day_number=$2
              AND kind=$3 AND completed_at IS NULL""",
              cid, day, kind, completed_at, {"source": source, "verified": source != "vocab_flashcard_practice"})

    grammar = next((task for task in tasks if task["kind"] == "grammar"
                    and task["completed_at"] is None), None)
    if grammar and grammar["source_key"].startswith("grammar-book:"):
        source = grammar["source_key"].split(":")
        if len(source) == 4:
            stage = int(source[3])
            grade = await con.fetchrow("""SELECT count(DISTINCT exercise)::int completed,
                max(created_at) AS at FROM grammar_book_evidence
                WHERE user_id=$1 AND level=$2 AND unit_id=$3 AND stage=$4
                AND created_at >= $5 AND created_at <= $6 AND exercise BETWEEN 0 AND 2""",
                uid, source[1], source[2], stage, cycle["opened_at"], now)
            if grade and grade["completed"] == 3:
                if preview:
                    raise _SyncNeeded
                await con.execute("""UPDATE study_plan_30_tasks
                    SET completed_at=$3,proof=$4 WHERE cycle_id=$1
                    AND day_number=$2 AND kind='grammar' AND completed_at IS NULL""",
                    cid, day, grade["at"], {"source": "grammar_book_evidence",
                                             "level": source[1], "unitId": source[2], "stage": stage})

    pending_count = await con.fetchval("""SELECT count(*)::int FROM study_plan_30_tasks
        WHERE cycle_id=$1 AND day_number=$2 AND completed_at IS NULL""", cid, day)
    if pending_count:
        return cycle
    today = now.astimezone(zone).date()
    if day == cycle.get("duration_days", DAYS):
        if preview:
            raise _SyncNeeded
        await con.execute("""UPDATE study_plan_30_cycles
            SET status='completed',updated_at=$2 WHERE id=$1""", cid, now)
        return {**cycle, "status": "completed"}
    # Every logical day must occupy at least one real calendar day.
    # Finishing yesterday's missed tasks today never unlocks a second
    # 120-minute study day immediately; the following day opens tomorrow.
    last_completed = await con.fetchval("""SELECT max(completed_at)
        FROM study_plan_30_tasks WHERE cycle_id=$1 AND day_number=$2""", cid, day)
    if not isinstance(last_completed, datetime):
        raise ValueError("invalid_completion_timestamp")
    finished_on = last_completed.astimezone(zone).date()
    opens_on = max(
        owner_study_date(cycle["started_on"], day) if owner
        else cycle["started_on"] + timedelta(days=day),
        owner_study_date(finished_on + timedelta(days=1), 0) if owner
        else finished_on + timedelta(days=1),
    )
    if today >= opens_on:
        if preview:
            raise _SyncNeeded
        await con.execute("""UPDATE study_plan_30_cycles SET
            current_day=$2,opened_at=$3,updated_at=$3 WHERE id=$1""",
            cid, day + 1, now)
        return {**cycle, "current_day": day + 1, "opened_at": now}
    return cycle


def _owner_writing_exercises(task, can_open: bool) -> list[dict]:
    completed = task["completed_at"] is not None
    minutes = task["minutes"]
    source_key = task["source_key"]
    proof = task.get("proof") or {}
    foundation = (owner_foundation_exercises(task["day_number"], minutes)
                  if source_key == OWNER_TYPING_KEY else [])
    if not foundation and source_key != OWNER_TYPING_KEY and not (
            source_key == "writing-full" or source_key.startswith(("writing:", "skill-grammar:writing:"))):
        return []

    def exercise(id, *, href=None, done=False, **fields):
        return {"id": id, **fields, "status": "completed" if done else
                "ready" if can_open else "locked", "href": href if can_open and not done else None}

    answers = proof.get("answers", {})
    typing_only = source_key == OWNER_TYPING_KEY and not foundation
    typing_instruction = "Practise for at least 5 minutes in total, using any typing mode."
    typing_instruction_uz = "Istalgan typing rejimida jami kamida 5 daqiqa mashq qiling."
    if typing_only:
        # Preparation when no published assessment prompt is available.
        exercises = [exercise("typing", href=OWNER_TYPING_HREF, done=completed,
                              minutes=OWNER_TYPING_MINUTES, instruction=typing_instruction,
                              instructionUz=typing_instruction_uz)]
    else:
        exercises = [exercise("typing", href=OWNER_TYPING_HREF,
                              done=bool(foundation) and (completed or proof.get("typingCompleted")),
                              minutes=OWNER_TYPING_MINUTES, optional=not foundation,
                              instruction=typing_instruction, instructionUz=typing_instruction_uz)]
        if foundation:
            lesson = foundation_lesson(task["day_number"])
            previous = foundation[0]
            answer = answers.get(previous["id"])
            # Continue an existing paragraph edit or display past work. A fresh
            # Start always goes to the assigned lesson, never an inline editor.
            if (completed and not answers.get("verifiedBook")) or (
                    task["day_number"] == 1 and ("sentences" in answers or "note" in answers)):
                exercises.append(exercise(**previous, done=completed, answer=answer))
            else:
                done = completed or answers.get("verifiedBook") == lesson["book"]
                if answer and foundation_answer_in_range(previous, answer):
                    exercises.append(exercise(**previous, done=True, answer=answer))
                else:
                    exercises.append(exercise(
                        "assignment", href=lesson["href"], done=done,
                        minutes=minutes - OWNER_TYPING_MINUTES, book=lesson["book"],
                        level=lesson["level"], instruction=lesson["title"],
                        instructionUz=lesson["titleUz"], **({"answer": answer} if answer else {})))
        if not foundation:
            exercises.append(exercise("assignment", href=_practice_href(task["href"]), done=completed,
                                      minutes=minutes - OWNER_TYPING_MINUTES, instruction=task["title"]))
    filter_by_task = ""
    if source_key.startswith("writing:"):
        filter_by_task = "&task=" + ("task1" if task["title"].startswith("Academic Task 1") else "task2")
    exercises.append(exercise("language-stealing",
                              href="/app/writing?tab=language-stealing" + filter_by_task, optional=True))
    return exercises


def _practice_href(href: str) -> str:
    href = saved_practice_href(href)
    if href.startswith("/app/writing/prompts/") or href.split("?", 1)[0] == "/app/speaking/ai":
        separator = "&" if "?" in href else "?"
        return href + separator + "fromPlan=1"
    return href


async def _present(con, cycle: dict, now: datetime, *, owner: bool = False) -> dict:
    rows = await con.fetch("""SELECT t.day_number,t.slot,t.kind,t.title,t.href,t.source_key,
      t.minutes,t.stage_index,t.completed_at,t.proof,t.day_budget,e.payload->>'marks' AS question_marks
      FROM study_plan_30_tasks t JOIN study_plan_30_cycles c ON c.id=t.cycle_id
      LEFT JOIN activity_events e ON e.id=md5('plan-questions:'||t.cycle_id::text||':'||t.day_number::text)::uuid
        AND e.user_id=c.user_id AND e.type='PLAN_READING_QUESTIONS'
      WHERE t.cycle_id=$1 ORDER BY t.day_number,t.slot""", cycle["id"])
    question_marks = {t["day_number"]: t.get("question_marks") for t in rows if t.get("question_marks")}
    mcq_ids = [core.uuid_value(task["source_key"].split(":", 1)[1]) for task in rows
               if task["source_key"].startswith("listening-mcq:") and task["completed_at"] is None]
    if mcq_ids:
        from .step17_mcq_port import mcq_display_day
        tests = await con.fetch(f"""SELECT t.id,t.program_ordinal FROM listening_tests t
            WHERE t.id=ANY($1::uuid[]) AND t.program_ref='listening-mcq-program'
              AND t.program_ordinal IS NOT NULL AND {live('t')} AND NOT EXISTS (
                SELECT 1 FROM activity_events e WHERE e.id=md5('deleted-content:'||t.id::text)::uuid
                  AND e.type='CONTENT_DELETED')""", mcq_ids)
        days = {f"listening-mcq:{test['id']}": mcq_display_day(test["program_ordinal"]) for test in tests}
        rows = [{**task, "title": f"Listening MCQ DAY {days[task['source_key']]}",
                 "href": f"/app/listening/mcq/day/{days[task['source_key']]}"}
                if task["source_key"] in days and task["completed_at"] is None else task
                for task in rows]
    duration = cycle.get("duration_days", DAYS)
    if duration not in SUPPORTED_DURATIONS:
        raise ValueError("invalid_cycle_duration")
    groups = {day: [] for day in range(1, duration + 1)}
    pending_days = {task["day_number"] for task in rows if task["completed_at"] is None}
    for task in rows:
        number = task["day_number"]
        completed = task["completed_at"] is not None
        can_open = (cycle["status"] == "active" and cycle["current_day"] == number
                    and number in pending_days
                    and not (owner and now.astimezone(_timezone(cycle["timezone"])).weekday() == 6))
        exercises = _owner_writing_exercises(task, can_open) if owner and task["kind"] == "writing" else []
        lesson = next((item for item in exercises if item.get("book")), None)
        groups[number].append({
            "slot": task["slot"], "kind": task["kind"], "day_budget": task.get("day_budget"),
            "title": "Grammar for Writing · " + lesson["instruction"] if lesson else task["title"],
            "minutes": task["minutes"], "stage": task["stage_index"],
            "href": (lesson["href"] if lesson and lesson["href"] else _practice_href(task["href"]))
                    if can_open and not completed else None,
            "status": "completed" if completed else "ready" if can_open else "locked",
            **({"exercises": exercises} if exercises else {}),
        })
    if any(not _valid_day(tasks, owner) for tasks in groups.values()):
        raise ValueError("incomplete_plan_schedule")
    zone = _timezone(cycle["timezone"])
    today = now.astimezone(zone).date()
    # Incomplete work belongs to the current local day even after absences.
    # The server projects future dates from that day; task IDs and evidence
    # never change, so an unfinished day cannot be skipped or marked done.
    current_index = cycle["current_day"]
    current_date = (owner_study_date(max(today, cycle["started_on"]), 0) if owner
                    else max(today, cycle["started_on"] + timedelta(days=current_index - 1)))
    completed_dates: dict[int, object] = {}
    for row in rows:
        if row["completed_at"] is not None:
            completed_on = row["completed_at"].astimezone(zone).date()
            completed_dates[row["day_number"]] = max(
                completed_on, completed_dates.get(row["day_number"], completed_on))
    result = []
    for day in range(1, duration + 1):
        tasks = groups[day]
        budget = tasks[0].get("day_budget")
        for task in tasks:
            task.pop("day_budget", None)
        complete = all(task["status"] == "completed" for task in tasks)
        status = ("completed" if complete else "active"
                  if cycle["status"] == "active" and day == current_index
                  else "locked")
        original_date = (owner_study_date(cycle["started_on"], day - 1) if owner
                         else cycle["started_on"] + timedelta(days=day - 1))
        if complete:
            display_date = completed_dates.get(day, original_date)
        elif cycle["status"] == "active":
            display_date = (owner_study_date(current_date, day - current_index) if owner
                            else current_date + timedelta(days=day - current_index))
        else:
            display_date = original_date
        daily = {
            "day": day, "date": display_date, "originalDate": original_date,
            "rescheduled": display_date != original_date,
            "status": status, "minutes": sum(task["minutes"] for task in tasks),
            "tasks": tasks,
            **({"budget": budget} if budget is not None else {}),
        }
        if status != "locked" and not (owner and today.weekday() == 6):
            daily["questionTypes"] = questions.session(day, question_marks.get(day))
        if owner:
            # Vocabulary practice can include self-marked cards. The separate
            # SRS reminder covers content from earlier study days.
            topics = []
            for offset in (1, 3, 7, 16):
                previous = groups.get(day - offset, [])
                vocab = next((item for item in previous
                              if item["kind"] == "vocabulary"), None)
                if vocab:
                    topic = vocab["title"].split(" · ", 1)[0]
                    if topic not in topics:
                        topics.append(topic)
            vocab_now = next(item for item in tasks
                             if item["kind"] == "vocabulary")
            daily["retention"] = {
                "reviewDays": [offset for offset in (1, 3, 7, 16)
                               if day - offset >= 1],
                "previousTopics": topics,
                "requiredReviews": 10,
                "minutesIncludedInVocabulary": vocab_now["minutes"],
                "status": vocab_now["status"],
                "href": ("/app/vocabulary?tab=revision"
                         if status == "active"
                         and vocab_now["status"] == "ready" else None),
                "gamesHref": ("/app/vocabulary/games"
                              if status == "active"
                              and vocab_now["status"] == "ready" else None),
            }
        result.append(daily)
    completed_days = sum(day["status"] == "completed" for day in result)
    if completed_days >= 20:
        sunday_writing = ("Writing — Task 1 (20 min) + Task 2 (40 min), then review",
                          "/app/writing?tab=exam")
    elif completed_days >= 10:
        sunday_writing = ("Writing — Academic Task 1 (20 min), then check the overview and figures",
                          "/app/writing?tab=exam")
    else:
        sunday_writing = ("Grammar and typing diagnostic — write and correct a short paragraph",
                          "/app/grammar")
    sunday_programme = {
        "title": "Sunday Mock · Yakshanba sinovi",
        "active": today.weekday() == 6,
        "minutes": 420,
        "separateFromMainCycle": True,
        "tasks": [
            {"title": "Mock Tests — fresh Listening and Academic Reading",
             "minutes": 90, "href": "/app/mocks"},
            {"title": "Speaking — record the mock, check two errors and repeat",
             "minutes": 50, "href": "/app/speaking/ai"},
            {"title": sunday_writing[0], "minutes": 90, "href": sunday_writing[1]},
            {"title": "Reading and Listening — review wrong and guessed answers",
             "minutes": 85, "href": "/app/reading"},
            {"title": "Vocabulary — spaced recall and active use",
             "minutes": 25, "href": "/app/vocabulary?tab=revision"},
            {"title": "Language Stealing — use a source phrase in your own words",
             "minutes": 35, "href": "/app/writing?tab=language-stealing"},
            {"title": "Review the scores and pick three priorities for next week",
             "minutes": 45, "href": "/app/progress"},
        ],
    }
    return {
        **({"sundayProgramme": sunday_programme} if owner else {}),
        "state": cycle["status"], "cycleId": cycle["id"],
        "level": cycle["cefr_level"], "totalDays": duration, "currentDay": cycle["current_day"],
        "completedDays": completed_days,
        "startedOn": cycle["started_on"], "today": today,
        "revision": cycle["revision"], "days": result,
    }


async def _build_plan(con, user: dict, level: str, start, now: datetime, *,
                      duration: int, revision: int = 1, after_day: int = 0, cycle_id=None):
    owner = user["role"] == "owner"
    level = plan_level(level)
    schedule = make_thirty_day_schedule(level, start, days=duration,
                                       revision=revision, intensive=owner)
    profile = await load_personalization(con, user["id"], now, level)
    pools = await load_material_pools(con, user, level, adaptive=not owner)
    daily_full_tests = duration == DAYS
    if (owner or daily_full_tests) and not pools["listening"]:
        return None
    if not owner:
        budget = await daily_minutes(con, user["id"])
        full_offset = 0
        if after_day:
            reserved = await con.fetch("""SELECT source_key,kind,href FROM study_plan_30_tasks
                WHERE cycle_id=$1 AND day_number<=$2""", cycle_id, after_day)
            profile = replace(profile, practiced=profile.practiced | {row["source_key"] for row in reserved})
            full_offset = sum(r["source_key"].startswith("listening:") and r["href"].endswith("/1")
                              for r in reserved)
            _, zone = await _profile(con, user["id"], active_level=level)
            start = max(start, now.astimezone(zone).date() - timedelta(days=after_day - 1))
        short_days = duration if pools.get("listening_section") else sum(
            item["source_key"] not in profile.practiced for item in pools.get("listening_mcq", []))
        schedule = adapt_workload(schedule[after_day:], profile, level,
                                  short_listening_days=0 if daily_full_tests else short_days)
        # Full-test Listening previously erased the Sunday Reading marker.
        # Select the actual paper before fitting the remaining exercises.
        for day in schedule:
            number = day["day"]
            date = start + timedelta(days=number - 1)
            day["date"] = date.isoformat()
            if (date.weekday() == 6 and budget >= 60 and pools.get("reading")
                    and profile.ready_for_full_reading(level, number)):
                day["tasks"][1] = replace(day["tasks"][1], minutes=60)
    plan = assign_materials(schedule, pools, revision=revision, intensive=owner,
                            personalization=profile if not owner else None, level=level,
                            daily_full_tests=daily_full_tests)
    if not owner and not after_day and not any(key.startswith("vocab:") for key in profile.practiced):
        plan = assign_intro_vocabulary(plan, await load_owner_pack_pool(con))
    if owner:
        plan = assign_owner_vocabulary(plan, await load_owner_pack_pool(con))
        plan = enrich_owner_plan(plan, await load_owner_video_pool(con),
                                 level=level, after_day=after_day)
        plan = adapt_owner_workload(plan, profile, after_day=after_day)
        return [{**day, "budget": sum(t.minutes for t in day["tasks"])}
                for day in fit_owner(plan, pools)]
    if daily_full_tests or budget > 540:
        plan = student_retention_days(plan, level)
    return fit_student(plan, budget, pools, profile.priorities, full_offset, daily_full_tests)


async def _replace_future(con, cycle_id, after_day: int, plan: list[dict]) -> None:
    await con.execute("""DELETE FROM study_plan_30_tasks
        WHERE cycle_id=$1 AND day_number>$2""", cycle_id, after_day)
    await con.executemany(INSERT_TASK, _records(cycle_id, plan, after_day=after_day))


def writing_grammar_replacements(cycle, rows, *, owner: bool = False):
    """Replace pending writing-preparation tasks while retaining their time and day."""
    catalog = read_grammar_catalog()
    writing = {unit["id"]: unit for unit in catalog if unit["source"] == "writing"
               and unit["id"] not in RETIRED_WRITING_GRAMMAR}
    schedule = make_thirty_day_schedule(
        cycle["cefr_level"], cycle["started_on"], catalog=catalog,
        revision=cycle["revision"], days=cycle["duration_days"], intensive=owner)
    for row in rows:
        day, slot, kind = row["day_number"], row["slot"], row["kind"]
        units = row["source_key"].split(":")
        url = urlsplit(row["href"])
        query = parse_qs(url.query)
        book = query.get("book", [""])[0]
        old_id = units[-2] if len(units) >= 4 else book
        replacement = RETIRED_WRITING_GRAMMAR.get(old_id) or RETIRED_WRITING_GRAMMAR.get(book)
        writing_key = row["source_key"].startswith("skill-grammar:writing:")
        writing_route = (url.path in ("/app/grammar", "/app/grammar/practice") and
                         (query.get("tab") == ["writing"] or query.get("track") == ["writing"]))
        if owner and kind == "grammar":
            task = replace(schedule[day - 1]["tasks"][0], minutes=row["minutes"])
        elif writing_key or writing_route:
            # A known stored source ID takes priority over its link. If it is
            # missing, use only a verified Writing-rule ID from the saved link.
            rule_id = old_id if writing_key and old_id in writing else book
            if rule_id not in writing:
                continue
            # Keep the assigned rule even if the previous title or group is stale.
            task = grammar_plan_task(writing[rule_id], day, slot, kind, row["minutes"])
        elif replacement:
            task = grammar_plan_task(writing[replacement], day, slot, kind, row["minutes"])
        elif kind == "writing":
            fallback_id = "wr-032" if normalize_level(cycle["cefr_level"]) in ("A0", "A1", "A2", "B1") else "wr-082"
            task = grammar_plan_task(writing[fallback_id], day, slot, kind, row["minutes"])
        else:
            task = replace(schedule[day - 1]["tasks"][0], minutes=row["minutes"])
        stage = task.stage if kind == "grammar" else None
        yield (day, slot, task.title, task.href, task.source_key,
               stage, list(task.blocks) if stage is not None else None)


async def _repair_writing_grammar(con, cycle, *, owner: bool = False) -> None:
    rows = await con.fetch("""SELECT day_number,slot,kind,source_key,href,minutes,
            title,stage_index,block_weights
        FROM study_plan_30_tasks
        WHERE cycle_id=$1 AND day_number >= $2 AND kind IN ('grammar','writing')
          AND completed_at IS NULL AND (kind='grammar' OR $5<>30) AND (
            source_key LIKE 'skill-grammar:speaking:%'
            OR source_key LIKE 'skill-grammar:writing:%'
            OR href LIKE '/app/grammar?tab=writing&book=wr-%'
            OR href LIKE '/app/grammar/practice?%track=writing%'
            OR split_part(source_key, ':', 4)=ANY($3::text[])
            OR split_part(source_key, ':', 3)=ANY($4::text[])
            OR substring(href from '[?&]book=([^&]+)')=ANY($3::text[])
            OR substring(href from '[?&]book=([^&]+)') ~ '^spk-[0-9]+$'
          ) ORDER BY day_number,slot""",
        cycle["id"], cycle["current_day"], list(RETIRED_WRITING_GRAMMAR), list(CONVERSATION_GRAMMAR),
        cycle.get("duration_days", DAYS))
    if not rows:
        return
    originals = {(row["day_number"], row["slot"]): row for row in rows}
    replacements = []
    for task in writing_grammar_replacements(cycle, rows, owner=owner):
        row = originals[task[:2]]
        if tuple(row.get(field) for field in ("title", "href", "source_key", "stage_index", "block_weights")) != task[2:]:
            replacements.append(task)
    if not replacements:
        return
    await con.executemany("""UPDATE study_plan_30_tasks
        SET title=$4,href=$5,source_key=$6,stage_index=$7,block_weights=$8
        WHERE cycle_id=$1 AND day_number=$2 AND slot=$3 AND completed_at IS NULL
          AND (title,href,source_key,stage_index,block_weights)
              IS DISTINCT FROM ($4,$5,$6,$7,$8)""",
        [(cycle["id"], *task) for task in replacements])


def mastery_grammar_replacements(cycle, rows, *, owner: bool = False):
    """Remap only pending legacy Grammar assignments to the authored new schedule."""
    schedule = make_thirty_day_schedule(
        cycle["cefr_level"], cycle["started_on"], revision=cycle["revision"],
        days=cycle["duration_days"], intensive=owner)
    for row in rows:
        day, slot = row["day_number"], row["slot"]
        source = row["source_key"]
        if not source.startswith("grammar-book:") or source.startswith("grammar-book:v62:"):
            continue
        if not 1 <= day <= len(schedule):
            continue
        task = schedule[day - 1]["tasks"][0]
        if not task.source_key.startswith("grammar-book:v62:"):
            # The general replacement must remain general, even when the
            # normal interleaved schedule selects a Writing Grammar rule.
            from .study_plan_thirty import eligible_grammar
            choices = [unit for unit in eligible_grammar(cycle["cefr_level"], read_grammar_catalog())
                       if unit["source"] == "mastery"]
            if not choices:
                raise ValueError("insufficient_mastery_grammar")
            foundation = [unit for unit in choices if unit["level"] == normalize_level(cycle["cefr_level"])]
            pool = foundation if day <= 14 and foundation else choices
            unit = pool[(day - 1 + (cycle["revision"] - 1) * 7) % len(pool)]
            task = grammar_plan_task(unit, day, slot, "grammar", row["minutes"])
        yield (day, slot, task.title, task.href, task.source_key, task.stage, list(task.blocks))


async def _repair_mastery_grammar(con, cycle, *, owner: bool = False) -> None:
    rows = await con.fetch("""SELECT day_number,slot,source_key,minutes
        FROM study_plan_30_tasks
        WHERE cycle_id=$1 AND day_number >= $2 AND kind='grammar'
          AND completed_at IS NULL AND source_key LIKE 'grammar-book:%'
          AND source_key NOT LIKE 'grammar-book:v62:%'
        ORDER BY day_number,slot""", cycle["id"], cycle["current_day"])
    if not rows:
        return
    replacements = list(mastery_grammar_replacements(cycle, rows, owner=owner))
    if replacements:
        await con.executemany("""UPDATE study_plan_30_tasks
            SET title=$4,href=$5,source_key=$6,stage_index=$7,block_weights=$8
            WHERE cycle_id=$1 AND day_number=$2 AND slot=$3 AND completed_at IS NULL
              AND source_key LIKE 'grammar-book:%' AND source_key NOT LIKE 'grammar-book:v62:%'""",
            [(cycle["id"], *task) for task in replacements])


async def _repair_saved_general_reading_routes(con, cycle) -> None:
    """Rebind unfinished General Reading links to their exact published passage, never its copy."""
    await con.execute(f"""UPDATE study_plan_30_tasks AS task
        SET href='/app/reading/general/' || g.set_id::text || '?passage=' || g.passage_no::text
        FROM general_reading_passages g
        JOIN general_reading_sets s ON s.id=g.set_id
        JOIN reading_passages p ON p.id=g.passage_id
        WHERE task.cycle_id=$1 AND task.day_number >= $2
          AND task.kind='reading' AND task.completed_at IS NULL
          AND task.source_key='reading-practice:' || g.passage_id::text
          AND g.reading_mode='general_practice' AND {live('s')} AND {live('p')}
          AND NOT EXISTS(SELECT 1 FROM activity_events e
              WHERE e.id=md5('deleted-content:'||s.id::text)::uuid AND e.type='CONTENT_DELETED')
          AND task.href IS DISTINCT FROM
              '/app/reading/general/' || g.set_id::text || '?passage=' || g.passage_no::text""",
        cycle["id"], cycle["current_day"])


async def _repair_saved_plan_practice(con, cycle, *, owner: bool) -> None:
    cid, day = cycle["id"], cycle["current_day"]
    if cycle.get("duration_days", DAYS) != DAYS:
        from .step17_mcq_port import MCQ_DISPLAY_DAYS
        # Translate historical *source* ordinals once. Completed rows keep
        # their original proof. Display numbering is resolved at read time.
        await con.execute(f"""UPDATE study_plan_30_tasks AS task
            SET source_key='listening-mcq:'||t.id::text,
                title='Listening MCQ DAY '||mapping.day,
                href='/app/listening/mcq/day/'||mapping.day
            FROM listening_tests t
            JOIN unnest($3::int[], $4::int[]) AS mapping(ordinal, day)
              ON mapping.ordinal=t.program_ordinal
            WHERE task.cycle_id=$1 AND task.day_number >= $2 AND task.kind='listening' AND task.day_budget IS NULL
              AND task.source_key='listening-mcq:'||mapping.ordinal::text
              AND task.completed_at IS NULL AND t.program_ref='listening-mcq-program'
              AND {live('t')} AND NOT EXISTS (
                SELECT 1 FROM activity_events e WHERE e.id=md5('deleted-content:'||t.id::text)::uuid
                  AND e.type='CONTENT_DELETED')""",
            cid, day, list(MCQ_DISPLAY_DAYS), list(MCQ_DISPLAY_DAYS.values()))
        return
    pending = await con.fetch("""SELECT day_number,slot,kind,title,href,source_key,minutes
        FROM study_plan_30_tasks
        WHERE cycle_id=$1 AND day_number >= $2 AND completed_at IS NULL AND day_budget IS NULL
          AND ((kind='writing' AND (NOT $3::boolean OR source_key LIKE 'skill-grammar:writing:%'))
            OR (kind='listening'
            AND ($3::boolean OR href NOT LIKE '/app/listening/tests/%/1') AND proof IS NULL))
        ORDER BY day_number,slot""", cid, day, owner)
    owner_writing = {}
    if owner and any(row["kind"] == "writing" for row in pending):
        pools = await load_material_pools(con, {"id": cycle["user_id"], "role": "owner"}, cycle["cefr_level"])
        owner_writing = owner_writing_assignments(pools.get("writing_exam", []))
    replacements = []
    missing = []
    for row in pending:
        number, slot = row["day_number"], row["slot"]
        if row["kind"] == "listening":
            missing.append(row)
            continue
        if owner:
            title, href, source_key = owner_writing[number]
        else:
            task = writing_course_plan_task(number, slot, row["minutes"])
            title, href, source_key = task.title, task.href, task.source_key
        if (title, href, source_key) != (row["title"], row["href"], row["source_key"]):
            replacements.append((cid, number, slot, title, href, source_key))
    if missing:
        from .browser_listening import catalogue
        listing = await catalogue(con, {"id": cycle["user_id"], "role": "owner" if owner else "student"},
                                  "academic_full_test", {})
        tests = listening_plan_materials(listing.get("cards", []))
        if owner:
            # A valid-looking full-test URL may still point to the wrong day.
            # Use absolute plan days, even when some earlier papers are complete.
            ordered = owner_listening_sequence(tests)
        else:
            used = await con.fetch("""SELECT source_key FROM study_plan_30_tasks
                WHERE cycle_id=$1 AND kind='listening' AND href LIKE '/app/listening/tests/%/1'""", cid)
            reserved = {row["source_key"] for row in used}
            ordered = [item for item in tests if item["source_key"] not in reserved]
        for index, row in enumerate(missing):
            if not tests:
                break
            if owner:
                item = ordered[(row["day_number"] - 1) % len(ordered)]
            else:
                item = ordered[index] if index < len(ordered) else tests[(index - len(ordered)) % len(tests)]
            if any(item[k] != row[k] for k in ("title", "href", "source_key")):
                replacements.append((cid, row["day_number"], row["slot"],
                                     item["title"], item["href"], item["source_key"]))
    if replacements:
        # A pending typing proof belongs exclusively to the former writing task.
        # Archive it in the same statement before rebinding the slot. The plan
        # constraint forbids inheriting a typing proof on a different source.
        await con.executemany("""WITH prior AS (
            SELECT t.cycle_id,t.day_number,t.slot,t.source_key,t.proof,c.user_id
            FROM study_plan_30_tasks t JOIN study_plan_30_cycles c ON c.id=t.cycle_id
            WHERE t.cycle_id=$1 AND t.day_number=$2 AND t.slot=$3
              AND t.completed_at IS NULL AND (t.kind <> 'listening' OR t.proof IS NULL)
            FOR UPDATE OF t
        ), archived AS (
            INSERT INTO activity_events(user_id,type,payload)
            SELECT user_id,'PLAN_WRITING_DRAFT_ARCHIVED',jsonb_build_object(
                'cycle',cycle_id,'day',day_number,'slot',slot,'source',source_key,'proof',proof)
            FROM prior WHERE proof IS NOT NULL AND source_key IS DISTINCT FROM $6::text
        )
        UPDATE study_plan_30_tasks t
        SET title=$4,href=$5,source_key=$6,stage_index=NULL,block_weights=NULL,
            proof=CASE WHEN prior.source_key=$6 THEN prior.proof END
        FROM prior WHERE (t.cycle_id,t.day_number,t.slot)=(prior.cycle_id,prior.day_number,prior.slot)
          AND t.completed_at IS NULL""", replacements)


async def _retarget_plan(con, cycle, now, *, owner):
    """Only replace unopened days. Retry unavailable materials on the next sync."""
    uid = cycle["user_id"]
    level, _ = await _profile(con, uid, active_level=plan_level(cycle["cefr_level"]))
    day = cycle["current_day"]
    revision = _repair_revision(owner)
    if day < cycle["duration_days"]:
        plan = await _build_plan(con, {"id": uid, "role": "owner" if owner else "student"},
            level, cycle["started_on"], now, duration=cycle["duration_days"],
            revision=cycle["revision"], after_day=day, cycle_id=cycle["id"])
        # Archived materials may still be usable in an existing schedule even
        # if a fresh plan cannot be generated. Always run the normal repairs
        # and completion sync, and never discard the existing tasks in that case.
        if plan is None:
            revision = "placement-pending"
        else:
            await _replace_future(con, cycle["id"], day, plan)
    await con.execute("""UPDATE study_plan_30_cycles SET cefr_level=$2,updated_at=$3,repair_revision=$4
        WHERE id=$1""", cycle["id"], level, now, revision)
    return {**cycle, "cefr_level": level, "repair_revision": revision}


async def _current(con, uid, now: datetime, *, owner: bool = False, preview: bool = False) -> dict:
    cycle = await con.fetchrow(CYCLE_READ if preview else CYCLE, uid)
    if not cycle:
        return await _available(con, uid, owner)
    active = cycle["status"] == "active"
    retired = cycle.get("cefr_level") in ("A0", "A1", "A2")
    retarget = retired or cycle.get("repair_revision") == "placement-pending"
    upgrade = active and (retired or cycle.get("repair_revision") != _repair_revision(owner))
    if upgrade and not preview:
        if retarget or not owner:
            cycle = await _retarget_plan(con, cycle, now, owner=owner)
        else:
            await con.execute("UPDATE study_plan_30_cycles SET repair_revision=$2 WHERE id=$1",
                              cycle["id"], _repair_revision(owner))
        # Only legacy rows need route/recall migration. A placement check or a
        # duration switch must not rewrite an already opened modern assignment.
        if await con.fetchval("""SELECT EXISTS (SELECT 1 FROM study_plan_30_tasks
                WHERE cycle_id=$1 AND day_number >= $2 AND day_budget IS NULL)""",
                cycle["id"], cycle["current_day"]):
            await _repair_cycle(con, cycle, owner)
            await _repair_budget(con, cycle)
    if preview:
        # No write locks or repairs on a GET. The browser posts only if
        # a change exists, and that operation recomputes all evidence.
        needs_sync = upgrade
        if active and not upgrade:
            try:
                await _sync(con, dict(cycle), now, owner=owner, preview=True)
            except _SyncNeeded:
                needs_sync = True
        state = dict(cycle)
    else:
        state = await _sync(con, dict(cycle), now, owner=owner)
        if (not owner and not retarget and state["status"] == "active"
                and state["current_day"] != cycle["current_day"]
                and state["current_day"] in (4, 11, 18, 25)
                and state["current_day"] < state.get("duration_days", DAYS)):
            # Recalibrate from completed work inside the existing cycle
            # lock. Only days after the newly opened one are replaced.
            state = await _retarget_plan(con, state, now, owner=False)
    payload = await _present(con, state, now, owner=owner)
    if preview and needs_sync:
        payload["needsSync"] = True
    return {**payload, "baselineBands": OWNER_BASELINE_BANDS,
            "targetBand": OWNER_TARGET_BAND} if owner else payload


async def _repair_budget(con, cycle):
    """Cover the actual audio length in existing schedules without moving work."""
    rows = await con.fetch("""SELECT t.day_number,t.slot,t.kind,t.minutes,t.completed_at,
        t.source_key,p.payload#>>'{audio,durationSec}' seconds
        FROM study_plan_30_tasks t LEFT JOIN listening_packages p
          ON t.kind='listening' AND t.source_key='listening:'||p.test_id::text
        WHERE t.cycle_id=$1 AND t.day_number >= $2 AND t.day_budget IS NULL
        ORDER BY t.day_number,t.slot""", cycle["id"], cycle["current_day"])
    days = {}
    for row in rows:
        days.setdefault(row["day_number"], []).append(row)
    changes = []
    for number, tasks in days.items():
        audio = next((t for t in tasks if t["kind"]=="listening"), None)
        if not audio or audio["completed_at"] or not audio["seconds"]:
            continue
        before = {t["kind"]:t["minutes"] for t in tasks}
        amounts = cover_paper(tasks, before.copy(), audio["seconds"])
        if before != amounts:
            total = sum(amounts.values())
            # Keep the original history intact unless a changed total requires
            # an explicit daily budget on the existing rows.
            budget = total if total != sum(before.values()) else None
            changes.extend((cycle["id"], number, t["slot"], amounts[t["kind"]], budget)
                           for t in tasks if budget or before[t["kind"]] != amounts[t["kind"]])
    if changes:
        await con.executemany("""UPDATE study_plan_30_tasks SET minutes=$4,day_budget=$5
            WHERE cycle_id=$1 AND day_number=$2 AND slot=$3""", changes)


async def _repair_cycle(con, cycle, owner):
    if cycle["status"] != "active":
        return
    await _repair_saved_plan_practice(con, cycle, owner=owner)
    await _repair_writing_grammar(con, cycle, owner=owner)
    await repair_saved_speaking_topics(con, cycle)
    await _repair_saved_general_reading_routes(con, cycle)
    if owner:
        await con.execute("""UPDATE study_plan_30_tasks
            SET title=COALESCE(($4::text[])[day_number],
                 regexp_replace(title, ' · Typing [0-9]+s$', '')),
                href=$2, source_key=$3
            WHERE cycle_id=$1 AND day_number >= $5
                AND kind='writing' AND source_key ~ '^typing:(30|60|120|180)$'
                AND completed_at IS NULL""",
            cycle["id"], OWNER_TYPING_HREF, OWNER_TYPING_KEY,
            [f"Writing foundation · {focus}" for focus in OWNER_FOUNDATION_WRITING],
            cycle["current_day"])
    # Repair stored links without replacing tasks, answers or completion history.
    await con.execute("""UPDATE study_plan_30_tasks
        SET href=$2, title=CASE
            WHEN day_number=1 AND title=$5 THEN $6
            WHEN title='Writing — Typing (5 minutes)'
            THEN 'Writing — Typing (at least 5 minutes total)' ELSE title END
        WHERE cycle_id=$1 AND day_number >= $3 AND kind='writing'
          AND source_key=$4 AND completed_at IS NULL
          AND (href<>$2 OR title='Writing — Typing (5 minutes)'
               OR (day_number=1 AND title=$5))""",
        cycle["id"], OWNER_TYPING_HREF, cycle["current_day"], OWNER_TYPING_KEY,
        "Writing foundation · Articles and countability · write five accurate sentences and a short personal note",
        f"Writing foundation · {OWNER_FOUNDATION_WRITING[0]}")
    if owner:
        days = list(range(cycle['current_day'], cycle.get('duration_days', DAYS) + 1))
        targets = [owner_retention_target(day) for day in days]
        await con.execute("""UPDATE study_plan_30_tasks AS task
            SET title=target.title, href=target.href, source_key=target.source_key
            FROM unnest($2::int[], $3::text[], $4::text[], $5::text[]) AS target(day, title, href, source_key)
            WHERE task.cycle_id=$1 AND task.day_number=target.day
                AND task.kind='retention' AND task.completed_at IS NULL
                AND (task.title, task.href, task.source_key)
                    IS DISTINCT FROM (target.title, target.href, target.source_key)""",
            cycle['id'], days, [item[0] for item in targets],
            [item[1] for item in targets], [item[2] for item in targets])
    await _repair_mastery_grammar(con, cycle, owner=owner)
    if not owner:
        await _upgrade_student_recall(con, cycle)


async def _available(con, uid, owner):
    level, _ = await _profile(con, uid)
    if level is None:
        return {"state": "level_required", "choices": ["placement_test", "profile"],
                "durationOptions": list(SUPPORTED_DURATIONS)}
    payload = {"state": "available", "level": level, "totalDays": DAYS,
               "durationOptions": list(SUPPORTED_DURATIONS),
               "dailyMinutes": OWNER_LIGHT_MINUTES if owner else await daily_minutes(con, uid)}
    return {**payload, "baselineBands": OWNER_BASELINE_BANDS,
            "targetBand": OWNER_TARGET_BAND} if owner else payload


async def _sequence_state(req: Request, *, preview: bool) -> JSONResponse:
    user, error = await plan_participant(req)
    if error is not None:
        return error
    pool = await core.pool()
    options = {"isolation": "repeatable_read", "readonly": True} if preview else {}
    async with pool.acquire() as con, con.transaction(**options):
        return response(await _current(con, user["id"], datetime.now(timezone.utc),
                                       owner=user["role"] == "owner", preview=preview))


@router.get("")
async def read_plan(req: Request) -> JSONResponse:
    return await _sequence_state(req, preview=True)


@router.post("/sync")
async def sync_plan(req: Request) -> JSONResponse:
    return await _sequence_state(req, preview=False)


@router.post("/start")
async def start_plan(req: Request) -> JSONResponse:
    user, error = await plan_participant(req)
    if error is not None:
        return error
    body = await core.payload(req)
    if body is None:
        body = {}
    if (not isinstance(body, dict) or set(body) - {"days"} or
            type(body.get("days", DAYS)) is not int or
            body.get("days", DAYS) not in SUPPORTED_DURATIONS):
        return failure("invalid_duration", 400)
    days = body.get("days", DAYS)
    now = datetime.now(timezone.utc)
    pool = await core.pool()
    async with pool.acquire() as con, con.transaction():
        is_owner = user["role"] == "owner"
        # Serialize double clicks and concurrent tabs even for a first plan.
        await con.fetchval("SELECT id FROM users WHERE id=$1 FOR UPDATE", user["id"])
        previous = await con.fetchrow(CYCLE, user["id"])
        if previous and previous["status"] != "completed":
            return response(await _current(con, user["id"], now, owner=is_owner))
        level, zone = await _profile(con, user["id"])
        if level is None:
            return failure("level_required", 409)
        today = now.astimezone(zone).date()
        if is_owner:
            today = owner_study_date(today, 0)
        plan = await _build_plan(con, user, level, today, now, duration=days)
        if plan is None:
            return failure("published_listening_tests_required", 409)
        if previous:
            # Archive and replace in one transaction. A failed insert rolls
            # back the whole transition including the prior cycle and proofs.
            await con.execute("""INSERT INTO study_plan_30_archive(cycle_id,user_id,cycle,tasks)
                SELECT c.id,c.user_id,to_jsonb(c),
                  (SELECT jsonb_agg(to_jsonb(t) ORDER BY day_number,slot)
                   FROM study_plan_30_tasks t WHERE t.cycle_id=c.id)
                FROM study_plan_30_cycles c WHERE c.id=$1 AND status='completed'""", previous["id"])
            await con.execute("""DELETE FROM study_plan_30_cycles c WHERE id=$1
                AND status='completed' AND EXISTS (SELECT FROM study_plan_30_archive a
                    WHERE a.cycle_id=c.id AND a.user_id=c.user_id)""", previous["id"])
        cid = await con.fetchval("""INSERT INTO study_plan_30_cycles
           (user_id,started_on,timezone,cefr_level,opened_at,duration_days,repair_revision)
           VALUES($1,$2,$3,$4,$5,$6,$7)
           ON CONFLICT(user_id) DO NOTHING RETURNING id""",
           user["id"], today, zone.key, level, now, days, _repair_revision(is_owner))
        if cid is not None:
            await con.executemany(INSERT_TASK, _records(cid, plan))
        return response(await _current(con, user["id"], now, owner=is_owner), 201 if cid is not None else 200)


@router.post("/regenerate")
async def regenerate_plan(req: Request) -> JSONResponse:
    user, error = await plan_participant(req)
    if error is not None:
        return error
    body = await core.payload(req)
    if (not isinstance(body, dict) or body.get("confirmed") is not True or
            set(body) - {"confirmed", "days"}):
        return failure("confirmation_required", 400)
    now = datetime.now(timezone.utc)
    pool = await core.pool()
    async with pool.acquire() as con, con.transaction():
        row = await con.fetchrow(CYCLE, user["id"])
        if not row:
            return failure("plan_not_found", 404)
        if row["status"] != "active":
            return failure("cycle_completed", 409)
        days = body.get("days", row["duration_days"])
        if type(days) is not int or days not in SUPPORTED_DURATIONS:
            return failure("invalid_duration", 400)
        if days < row["current_day"]:
            return failure("duration_change_would_lose_progress", 409)
        level, _ = await _profile(con, user["id"], active_level=plan_level(row["cefr_level"]))
        if level is None:
            return failure("level_required", 409)
        is_owner = user["role"] == "owner"
        plan = await _build_plan(con, user, level, row["started_on"], now,
                                 duration=days, revision=row["revision"] + 1,
                                 after_day=row["current_day"], cycle_id=row["id"])
        if plan is None:
            return failure("published_listening_tests_required", 409)
        await _replace_future(con, row["id"], row["current_day"], plan)
        await con.execute("""UPDATE study_plan_30_cycles SET cefr_level=$2,
           revision=revision+1,updated_at=$3,duration_days=$4,repair_revision=$5 WHERE id=$1""",
            row["id"], level, now, days, _repair_revision(is_owner))
        return response(await _current(con, user["id"], now, owner=is_owner))


@router.post("/reading/answer")
async def save_reading_answer(req: Request) -> JSONResponse:
    """Score one question, without awarding test credit or changing the daily workload."""
    user, error = await plan_participant(req)
    if error is not None:
        return error
    body = await core.payload(req)
    if (not isinstance(body, dict) or set(body) != {"cycleId", "day", "index", "answers"}
            or type(body["day"]) is not int or not 1 <= body["day"] <= DAYS):
        return failure("invalid_answer", 400)
    day = body["day"]
    pool = await core.pool()
    async with pool.acquire() as con, con.transaction():
        # Reuse the cycle lock so simultaneous answers and regeneration cannot
        # overwrite another question's progress. Never accept a client score.
        cycle = await con.fetchrow(CYCLE, user["id"])
        if (not cycle or str(cycle["id"]) != body["cycleId"] or day > cycle["current_day"]
                or day > cycle["duration_days"] or (user["role"] == "owner"
                and datetime.now(_timezone(cycle["timezone"])).weekday() == 6)):
            return failure("day_locked", 409)
        token = f"plan-questions:{cycle['id']}:{day}"
        previous = await con.fetchval("""SELECT payload->>'marks' FROM activity_events
            WHERE id=md5($1::text)::uuid AND user_id=$2 AND type='PLAN_READING_QUESTIONS'""",
            token, user["id"])
        try:
            result = questions.grade(questions.session(day, previous), body["index"], body["answers"])
        except ValueError:
            return failure("invalid_answer", 400)
        if previous != result["marks"]:
            await con.execute("""INSERT INTO activity_events(id,user_id,type,payload)
                VALUES(md5($1::text)::uuid,$2,'PLAN_READING_QUESTIONS',$3::jsonb)
                ON CONFLICT (id) DO UPDATE SET payload=EXCLUDED.payload,created_at=now()
                WHERE activity_events.user_id=EXCLUDED.user_id AND activity_events.type=EXCLUDED.type""",
                token, user["id"], {"cycleId": body["cycleId"], "day": day, "marks": result["marks"]})
        return response(result)


@router.post("/writing/answer")
async def save_foundation_answer(req: Request) -> JSONResponse:
    user, error = await plan_participant(req)
    if error is not None:
        return error
    if user["role"] != "owner":
        return failure("forbidden", 403)
    body = await core.payload(req)
    if not isinstance(body, dict) or set(body) != {"day", "exercise", "answer"}:
        return failure("invalid_answer", 400)
    day, exercise, answer = body["day"], body["exercise"], body["answer"]
    if (type(day) is not int or not isinstance(answer, str) or not answer.strip()
            or len(answer) > 4000):
        return failure("invalid_answer", 400)

    now = datetime.now(timezone.utc)
    pool = await core.pool()
    async with pool.acquire() as con, con.transaction():
        cycle = await con.fetchrow(CYCLE, user["id"])
        if (not cycle or cycle["status"] != "active" or cycle["current_day"] != day
                or now.astimezone(_timezone(cycle["timezone"])).weekday() == 6):
            return failure("day_locked", 409)
        task = await con.fetchrow("""SELECT source_key,minutes,completed_at,proof
            FROM study_plan_30_tasks WHERE cycle_id=$1 AND day_number=$2 AND kind='writing'
            FOR UPDATE""", cycle["id"], day)
        if (not task or task["source_key"] != OWNER_TYPING_KEY or
                not any(item["id"] == exercise for item in owner_foundation_exercises(day, task["minutes"]))):
            return failure("invalid_answer", 400)
        proof = task.get("proof") or {}
        answers = proof.get("answers", {})
        if not task["completed_at"] and not (day == 1 and ("sentences" in answers or "note" in answers)):
            # A stale plan tab must not substitute arbitrary text for a graded course.
            return failure("writing_answer_completed", 409)
        answer = answer.strip()
        if answers.get(exercise) != answer:
            if task["completed_at"]:
                return failure("writing_answer_completed", 409)
            await con.execute("""UPDATE study_plan_30_tasks SET proof=$3
                WHERE cycle_id=$1 AND day_number=$2 AND kind='writing'""",
                cycle["id"], day, {**proof, "answers": {**answers, exercise: answer}})
        return response(await _current(con, user["id"], now, owner=True))


@router.post("/grammar/verify")
async def verify_skill_grammar(req: Request) -> JSONResponse:
    user, error = await plan_participant(req)
    if error is not None:
        return error
    body = await core.payload(req)
    if (not isinstance(body, dict) or not {"day", "answers"} <= set(body)
            or set(body) - {"day", "answers", "kind", "course", "book"}
            or body.get("course") not in (None, "writing-course")):
        return failure("invalid_evidence", 400)
    day, answers = body.get("day"), body.get("answers")
    kind = body.get("kind", "grammar")
    if kind not in ("grammar", "writing", "speaking"):
        return failure("invalid_evidence", 400)
    if type(day) is not int or day < 1 or day > DAYS:
        return failure("invalid_evidence", 400)
    now = datetime.now(timezone.utc)
    pool = await core.pool()
    async with pool.acquire() as con, con.transaction():
        row = await con.fetchrow(CYCLE, user["id"])
        owner = user["role"] == "owner"
        if (not row or row["status"] != "active" or row["current_day"] != day
                or (owner and now.astimezone(_timezone(row["timezone"])).weekday() == 6)):
            return failure("day_locked", 409)
        task = await con.fetchrow("""SELECT source_key,completed_at,proof
          FROM study_plan_30_tasks WHERE cycle_id=$1 AND day_number=$2
            AND kind=$3 FOR UPDATE""", row["id"], day, kind)
        if not task:
            return failure("invalid_evidence", 409)
        source = task["source_key"]
        lesson = foundation_lesson(day) if owner and kind == "writing" and source == OWNER_TYPING_KEY else None
        if lesson:
            if body.get("course") != "writing-course" or body.get("book") != lesson["book"]:
                return failure("invalid_evidence", 409)
            source = lesson["source_key"]
        if (not source.startswith("skill-grammar:") or
                (kind != "grammar" and not source.startswith("skill-grammar:" + kind + ":"))):
            return failure("invalid_evidence", 409)
        if task["completed_at"]:
            return response(await _current(con, user["id"], now, owner=owner))
        result = _score_skill_stage(source, answers,
                                    writing_course=body.get("course") == "writing-course")
        if result is None:
            return failure("invalid_evidence", 400)
        if not result["passed"]:
            return response({"state": "retry", "correct": result["correct"],
                             "total": result["total"]}, 422)
        if lesson:
            # Retain the typing record and any older answers. Only this server
            # verification path may put a graded book ID in the evidence.
            proof = task.get("proof") or {}
            saved = proof.get("answers", {})
            if saved.get("verifiedBook") != lesson["book"]:
                await con.execute("""UPDATE study_plan_30_tasks SET proof=$3
                    WHERE cycle_id=$1 AND day_number=$2 AND kind='writing' AND completed_at IS NULL""",
                    row["id"], day, {**proof, "answers": {**saved, "verifiedBook": lesson["book"]}})
            return response(await _current(con, user["id"], now, owner=True))
        await con.execute("""UPDATE study_plan_30_tasks SET completed_at=$3,proof=$4
            WHERE cycle_id=$1 AND day_number=$2 AND kind=$5
            AND completed_at IS NULL""",
            row["id"], day, now, {"source": "server_scored_skill_grammar",
                                   "correct": result["correct"], "total": result["total"]},
            kind)
        return response(await _current(con, user["id"], now, owner=owner))


def install(app) -> None:
    app.include_router(router)
