"""Authenticated level-check and voluntary profile level selection for 30-day plans."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse, Response

from . import main as core
from .study_plan_level import (
    LEVELS, QUESTION_COUNT, interpretation, new_attempt, public_questions,
    guest_placement, read_bank, score_attempt, completed_public_result, record_public_result,
)
from .study_plan_port import body_object, failure, response, plan_participant
from .study_plan_thirty import normalize_level
from .study_plan_personalization import PLACEMENT_EVENT
from .step19_storage import head_object
from .media_streaming import object_response

router = APIRouter(prefix="/api/study-plan/monthly/sequence/level")
WINDOW = timedelta(minutes=30)
PUBLIC_MCQS = frozenset({1, 2, 4, 7, 8, 9, 10, 11, 13, 15, 16, 26, 28, 29, 30})


def _public(row: dict, bank: dict) -> dict:
    return {
        "state": "quiz", "attemptId": row["attempt_id"],
        "level": row["selected_level"],
        "expiresAt": (row["started_at"] + WINDOW).isoformat(),
        "questions": public_questions(row["question_order"], bank),
        "total": QUESTION_COUNT,
    }


async def _save_level(con, user_id, level: str) -> None:
    await con.execute(
        """INSERT INTO onboarding_profiles(user_id,current_level)
           VALUES($1,$2)
           ON CONFLICT(user_id) DO UPDATE SET current_level=EXCLUDED.current_level""",
        user_id, level)


@router.post('/landing/attempt')
async def guest_level_attempt(req: Request) -> JSONResponse:
    """Anonymous 17-question diagnostic. No profile, database or storage access."""
    result = guest_placement(await body_object(req, {'ids', 'raw_answers'}))
    if result is None:
        return failure('invalid_public_assessment', 400)
    return response(result)


@router.post('/landing/import')
async def import_public_level(req: Request) -> JSONResponse:
    user, error = await plan_participant(req)
    if error is not None:
        return error
    allowed = {'version', 'source', 'level', 'estimated_ielts', 'goal_band', 'exam_date',
               'daily_minutes', 'correct_answers', 'total_questions', 'skill_results',
               'created_at', 'raw_answers', 'account_id'}
    data = await body_object(req, allowed)
    if isinstance(data, dict) and 'account_id' in data and data.pop('account_id') != str(user['id']):
        return failure('invalid_public_assessment', 409)
    grade = completed_public_result(data)
    if grade is None:
        return failure('invalid_public_assessment', 400)
    db = await core.pool()
    async with db.acquire() as con, con.transaction():
        claimed = await record_public_result(con, user["id"], grade)
        if not claimed:
            return response({'state': 'ignored'})
        # Both conditions are checked in the write. Concurrent in-app/manual
        # results always take precedence; public imports never reset them.
        saved = await con.fetchval(
            '''INSERT INTO onboarding_profiles(user_id,current_level)
               SELECT $1,$2 WHERE NOT EXISTS(SELECT 1 FROM study_plan_30_level_checks
                   WHERE user_id=$1 AND submitted_at IS NOT NULL)
               ON CONFLICT(user_id) DO UPDATE SET current_level=EXCLUDED.current_level
               WHERE coalesce(onboarding_profiles.current_level,'')=''
                 AND NOT EXISTS(SELECT 1 FROM study_plan_30_level_checks
                     WHERE user_id=$1 AND submitted_at IS NOT NULL)
               RETURNING current_level''', user['id'], grade['level'])
    return response({'state': 'saved' if saved else 'ignored'})


@router.get("/landing/audio/{day}")
async def landing_mcq_audio(req: Request, day: int) -> Response:
    """Public preview of 15 allowlisted published MCQ clips, one per day.

    No arbitrary object keys, correct answers, or private programme access
    are accepted. Other media resources retain their existing access policy.
    """
    if day not in PUBLIC_MCQS:
        return Response(status_code=404)
    key = f"listening/mcq/day-{day:02d}/question-01.mp3"
    db = await core.pool()
    async with db.acquire() as con:
        found = await con.fetchval("""SELECT EXISTS (
            SELECT 1 FROM listening_tests t
            JOIN listening_packages p ON p.test_id=t.id
            WHERE t.program_ref IS NOT NULL AND t.program_ordinal=$1
              AND p.audio_object_key=$2 AND t.publication_state='published'
              AND t.is_active
              AND NOT EXISTS(SELECT 1 FROM activity_events e
                  WHERE e.id=md5('deleted-content:'||t.id::text)::uuid
                    AND e.type='CONTENT_DELETED'))""", day, key)
    if not found:
        return Response(status_code=404)
    info = await head_object(key)
    if not info or not 1000 <= info["size"] <= 4_000_000:
        return Response(status_code=404)
    return await object_response(
        req, key, info, {
            "Content-Type": "audio/mpeg",
            "Content-Disposition": "inline",
            "Cache-Control": "public, max-age=900",
            "X-Content-Type-Options": "nosniff",
        }, None, False)


@router.get("")
async def read_level_check(req: Request) -> JSONResponse:
    user, error = await plan_participant(req)
    if error is not None:
        return error
    db = await core.pool()
    now = datetime.now(timezone.utc)
    async with db.acquire() as con:
        level = normalize_level(await con.fetchval(
            "SELECT current_level FROM onboarding_profiles WHERE user_id=$1", user["id"]))
        row = await con.fetchrow(
            "SELECT * FROM study_plan_30_level_checks WHERE user_id=$1", user["id"])
        if (row and not row["submitted_at"] and row["started_at"] + WINDOW > now
                and len(row["question_order"] or []) == QUESTION_COUNT):
            return response({**_public(dict(row), read_bank()), 'currentLevel': level})
        return response({
            "state": "select", "levels": list(LEVELS),
            "currentLevel": level,
            "total": QUESTION_COUNT, "skills": 5, "estimatedMinutes": 20,
        })


@router.post("/start")
async def start_level_check(req: Request) -> JSONResponse:
    user, error = await plan_participant(req)
    if error is not None:
        return error
    data = await body_object(req, {"level"})
    if data is None or set(data) != {"level"} or data["level"] not in LEVELS:
        return failure("invalid_level", 400)
    selected = data["level"]
    db = await core.pool()
    async with db.acquire() as con, con.transaction():
        bank = read_bank()
        rows = new_attempt(selected, bank)
        row = await con.fetchrow(
            """INSERT INTO study_plan_30_level_checks
                 (user_id, selected_level, question_order)
               VALUES($1,$2,$3)
               ON CONFLICT(user_id) DO UPDATE SET
                 attempt_id=gen_random_uuid(),selected_level=EXCLUDED.selected_level,
                 question_order=EXCLUDED.question_order,started_at=now(),
                 last_passed_level=COALESCE(study_plan_30_level_checks.approved_level,
                      study_plan_30_level_checks.last_passed_level),
                 submitted_at=NULL,correct=NULL,approved_level=NULL
               RETURNING *""",
            user["id"], selected, rows)
        return response(_public(dict(row), bank), 201)


@router.post("/submit")
async def submit_level_check(req: Request) -> JSONResponse:
    user, error = await plan_participant(req)
    if error is not None:
        return error
    data = await body_object(req, {"attemptId", "answers"})
    if data is None or set(data) != {"attemptId", "answers"}:
        return failure("invalid_answers", 400)
    db = await core.pool()
    now = datetime.now(timezone.utc)
    async with db.acquire() as con, con.transaction():
        row = await con.fetchrow(
            "SELECT * FROM study_plan_30_level_checks WHERE user_id=$1 FOR UPDATE", user["id"])
        if (row is None or str(row["attempt_id"]) != data["attemptId"] or
                row["submitted_at"] is not None or row["started_at"] + WINDOW <= now or
                len(row["question_order"] or []) != QUESTION_COUNT):
            return failure("assessment_expired", 409)
        bank = read_bank()
        grade = score_attempt(row["question_order"], data["answers"], bank)
        if grade is None:
            return failure("invalid_answers", 400)
        level = row["selected_level"]
        approved = level if grade["passed"] else None
        await con.execute(
            """UPDATE study_plan_30_level_checks
               SET submitted_at=$2,correct=$3,approved_level=$4,
                   last_passed_level=COALESCE($4,last_passed_level)
               WHERE user_id=$1""",
            user["id"], now, grade["correct"], approved)
        await con.execute(
            """INSERT INTO activity_events(id,user_id,type,payload,created_at)
               VALUES($1,$2,$3,$4,$5) ON CONFLICT(id) DO NOTHING""",
            row["attempt_id"], user["id"], PLACEMENT_EVENT,
            {"level": level, "skills": grade["skills"], "passed": approved is not None}, now)
        if approved is not None:
            await _save_level(con, user["id"], approved)
            # The next authenticated sync adapts future work under the cycle lock.
            await con.execute("""UPDATE study_plan_30_cycles SET repair_revision='placement-pending'
                WHERE user_id=$1 AND status='active'""", user["id"])
        details = interpretation(level, grade["correct"], grade["passed"])
        return response({
            "state": "result", "level": level, "correct": grade["correct"],
            "total": grade["total"], "passed": grade["passed"],
            "savedLevel": approved, "label": details["label"],
            "suggestedLevel": details["suggestedLevel"],
            "nextLevel": details["nextLevel"],
            "skills": grade["skills"], "review": grade["review"],
            "qualification": "study_guidance_not_cefr_certificate",
        })


@router.post("/manual")
async def set_profile_level(req: Request) -> JSONResponse:
    user, error = await plan_participant(req)
    if error is not None:
        return error
    data = await body_object(req, {"level"})
    if data is None or set(data) != {"level"} or data["level"] not in LEVELS:
        return failure("invalid_level", 400)
    db = await core.pool()
    async with db.acquire() as con, con.transaction():
        await _save_level(con, user["id"], data["level"])
    return response({"state": "saved", "level": data["level"], "source": "self_reported"})


def install(app) -> None:
    app.include_router(router)
