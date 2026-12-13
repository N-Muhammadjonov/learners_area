"""Coin policy, verified media heartbeats and grammar-book completion."""
from __future__ import annotations

from fastapi import APIRouter, Request

from . import main as core
from .coin_policy import public_policy
from .coin_rewards import award_grammar_book, media_heartbeat, wallet

router = APIRouter()
PRIVATE = {"Cache-Control": "private, no-store"}
HISTORY_LIMIT = 50


@router.get("/api/coins/policy")
async def policy(req: Request):
    user = await core.current_user(req, active=True)
    if not user:
        return core.j({"error": "unauthenticated"}, 401, PRIVATE)
    return core.j(public_policy(), headers=PRIVATE)


async def coin_history(con, user_id) -> dict:
    rows = await con.fetch(
        """SELECT entry_key, module, delta, happened_at FROM (
             SELECT event_key AS entry_key, module, coins::int AS delta, earned_at AS happened_at
             FROM coin_ledger WHERE user_id=$1
             UNION ALL
             SELECT spend_key, 'purchase', -coins::int, spent_at FROM coin_spend WHERE user_id=$1
             UNION ALL
             SELECT purchase_id::text, 'refund', coins, refunded_at FROM coin_gift_refunds WHERE user_id=$1
           ) AS history
           ORDER BY happened_at DESC, module, entry_key LIMIT $2""",
        user_id, HISTORY_LIMIT)
    return {"entries": [
        {"module": row["module"], "delta": row["delta"], "at": row["happened_at"].isoformat()}
        for row in rows
    ]}


@router.get("/api/coins/wallet")
async def coin_wallet(req: Request, view: str = "balance"):
    user = await core.current_user(req, active=True)
    if not user:
        return core.j({"error": "unauthenticated"}, 401, PRIVATE)
    db = await core.pool()
    async with db.acquire() as con:
        state = await coin_history(con, user["id"]) if view == "history" else await wallet(con, user["id"])
    return core.j(state, headers=PRIVATE)


@router.post("/api/coins/media/heartbeat")
async def heartbeat(req: Request):
    user = await core.current_user(req, active=True)
    if not user:
        return core.j({"error": "unauthenticated"}, 401, PRIVATE)
    body = await core.payload(req)
    if not isinstance(body, dict):
        return core.j({"error": "invalid_input"}, 400, PRIVATE)
    module = body.get("module")
    media_id = body.get("mediaId")
    position = body.get("positionMs")
    rate = body.get("playbackRate", 1)
    playing = body.get("playing")
    ended = body.get("ended", False)
    duration = body.get("durationMs")
    session = body.get("sessionId")
    # Client heartbeat has no verifiable microphone/speech evidence. Never mint Speaking coins here.
    if module not in ("ted", "podcast") or not isinstance(media_id, str) or not media_id.strip():
        return core.j({"error": "invalid_input"}, 400, PRIVATE)
    if type(position) is not int or position < 0 or position > 24 * 60 * 60 * 1000:
        return core.j({"error": "invalid_input"}, 400, PRIVATE)
    if (type(playing) is not bool or type(ended) is not bool or type(rate) not in (int, float)
            or not 0.5 <= rate <= 2.0):
        return core.j({"error": "invalid_input"}, 400, PRIVATE)
    if duration is not None and (type(duration) is not int or duration < 0 or duration > 24 * 60 * 60 * 1000):
        return core.j({"error": "invalid_input"}, 400, PRIVATE)
    if session is not None and core.uuid_value(session) is None:
        return core.j({"error": "invalid_input"}, 400, PRIVATE)
    db = await core.pool()
    async with db.acquire() as con:
        result = await media_heartbeat(
            con, user["id"], session_id=core.uuid_value(session) if session else None,
            media_id=media_id.strip(), module=module, position_ms=position,
            playback_rate=float(rate), playing=playing, duration_ms=duration, ended=ended)
    if result.get("error"):
        return core.j(result, 400, PRIVATE)
    return core.j(result, headers=PRIVATE)


@router.get("/api/coins/grammar-book/progress")
async def grammar_progress(req: Request):
    """Return participation only. Older evidence contains neither answers nor scores."""
    user = await core.current_user(req, active=True)
    if not user:
        return core.j({"error": "unauthenticated"}, 401, PRIVATE)
    db = await core.pool()
    async with db.acquire() as con:
        # One indexed user scope. Twelve possible blocks per unit fit in one
        # integer. Never serialize responses or infer grades from old records.
        rows = await con.fetch(
            """SELECT unit_id,bit_or(1 << (3 * stage + exercise)) AS completed
               FROM grammar_book_evidence
               WHERE user_id=$1 AND level='v62' AND stage BETWEEN 0 AND 3
                   AND exercise BETWEEN 0 AND 2 AND answer_count>0
                   AND unit_id ~ '^GM-T[0-9]{3}$' AND (stage<3 OR exercise=0)
                   AND content_kind NOT IN ('speak','write')
                   AND event_key='grammar-book:v62:'||unit_id||':'||stage::text||':'||exercise::text
               GROUP BY unit_id""", user["id"])
    return core.j({"userId": str(user["id"]), "blocks": {
        row["unit_id"]: row["completed"] for row in rows}}, headers=PRIVATE)


@router.post("/api/coins/grammar-book/complete")
async def grammar_book(req: Request):
    user = await core.current_user(req, active=True)
    if not user:
        return core.j({"error": "unauthenticated"}, 401, PRIVATE)
    body = await core.payload(req)
    if not isinstance(body, dict):
        return core.j({"error": "invalid_input"}, 400, PRIVATE)
    level = body.get("level")
    unit_id = body.get("unitId")
    stage = body.get("stage")
    exercise = body.get("exercise")
    answers = body.get("answers")
    if level not in ("b1", "b2", "c1", "c2", "v62") or not isinstance(unit_id, str) or len(unit_id) > 40:
        return core.j({"error": "invalid_input"}, 400, PRIVATE)
    if type(stage) is not int or type(exercise) is not int or stage < 0 or exercise < 0 or stage > 6 or exercise > 40:
        return core.j({"error": "invalid_input"}, 400, PRIVATE)
    if not isinstance(answers, list) or len(answers) > 80 or any(not isinstance(item, str) or len(item) > 4000 for item in answers):
        return core.j({"error": "invalid_input"}, 400, PRIVATE)
    db = await core.pool()
    async with db.acquire() as con:
        result = await award_grammar_book(con, user["id"], level=level, unit_id=unit_id,
                                          stage=stage, exercise=exercise, answers=answers)
    status = 404 if result.get("error") == "not_found" else 200
    return core.j(result, status, PRIVATE)


def install(app):
    app.include_router(router)

