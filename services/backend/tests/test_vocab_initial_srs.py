from datetime import datetime, timedelta, timezone

import pytest

from app.step19_vocab_srs_port import advance
from app.step21_vocab_batch import add_batch
from test_academy_learning_journey import create_actor, journey, request


@pytest.mark.asyncio
async def test_initial_batch_schedule_and_retry_preserve_progress(journey):
    conn, client = journey
    student = await create_actor(conn, "QA vocabulary learner", "student")
    item = {"term": "archipelago", "definitionEn": "A group of islands", "partOfSpeech": "noun"}
    async with conn.transaction():
        result = await add_batch(conn, student["id"], [item, item], topic_pack="geography")
    assert result["added"] == 1 and result["duplicates"] == 1
    entry = result["ids"][0]
    assert await conn.fetchval("SELECT srs_stage FROM user_vocabulary WHERE id=$1", entry) == -1

    path = f"/api/vocabulary/{entry}/review"
    first = await request(client, student, "POST", path, json={"outcome": "correct"})
    assert (first["srsStage"], first["intervalDays"], first["points"]) == (0, 1, 1)
    await request(client, student, "POST", path, expected=409, json={"outcome": "correct"})

    async with conn.transaction():
        repeat = await add_batch(conn, student["id"], [item], topic_pack="geography")
    assert repeat["added"] == 0 and repeat["ids"] == [entry]
    stored = await conn.fetchrow(
        "SELECT srs_stage, correct_count, topic_pack FROM user_vocabulary WHERE id=$1", entry,
    )
    assert tuple(stored.values()) == (0, 1, "geography")


def test_legacy_unreviewed_word_uses_first_interval_without_resetting_reviewed_word():
    now = datetime.now(timezone.utc)
    entry = {"srs_stage": 0, "correct_count": 0, "incorrect_count": 0, "active_use_count": 0}
    first = advance(entry, "correct", now)
    assert first["nextReviewAt"] == now + timedelta(days=1)
    second = advance({**entry, "correct_count": 1}, "correct", now)
    assert second["nextReviewAt"] == now + timedelta(days=3)
    wrong = advance({**entry, "srs_stage": 3, "correct_count": 4}, "incorrect", now)
    assert (wrong["srsStage"], wrong["intervalDays"]) == (0, 1)
