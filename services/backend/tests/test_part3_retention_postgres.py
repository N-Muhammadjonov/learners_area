"""Retention's exact selection, expiry, contention and replay on a migrated local database."""
import os
from datetime import datetime, timedelta, timezone
from urllib.parse import urlparse
from uuid import uuid4

import asyncpg
import pytest

from app.step27_retention_policy import run_policy

DSN = os.getenv("PART3_POSTGRES_DSN")
pytestmark = pytest.mark.skipif(not DSN, reason="Requires a disposable migrated PostgreSQL database")


@pytest.mark.asyncio
async def test_retention_plan_identity_and_replay(monkeypatch):
    assert urlparse(DSN).hostname == "127.0.0.1" and urlparse(DSN).path == "/part3_qa"
    monkeypatch.setenv("AUTH_SECRET", "local-retention-test-secret-12345")
    monkeypatch.setenv("RETENTION_BATCH_SIZE", "500")
    now = datetime.now(timezone.utc)
    owner = None
    con = await asyncpg.connect(DSN)
    rival = await asyncpg.connect(DSN)

    async def stage(count):
        await con.execute(
            """INSERT INTO activity_events(user_id,type,created_at)
               SELECT $1,'RETENTION_PART3_FIXTURE',$2 FROM generate_series(1,$3)""",
            owner, now - timedelta(days=900), count,
        )

    async def preview():
        async with con.transaction(isolation="repeatable_read", readonly=True):
            return await run_policy(con, True, owner, now=now)

    async def apply(token, actor=None, apply_time=now):
        async with con.transaction():
            return await run_policy(con, False, owner if actor is None else actor, now=apply_time, preview_token=token)

    def affected(result):
        return next(r["affected"] for r in result["results"] if r["rule"] == "learning_history")

    try:
        # Deleting the sole active owner is forbidden even in a migrated
        # fixture. Reuse only the owner created by this test on a repeat run.
        owner = await con.fetchval("""SELECT id FROM users WHERE name='Retention fixture'
            AND role='owner' AND account_status='active'""")
        if owner is None:
            owner = await con.fetchval("""INSERT INTO users(id,name,role,account_status)
                VALUES ($1,'Retention fixture','owner','active') RETURNING id""", uuid4())
        assert owner is not None
        for count in (0, 1, 499, 500, 501, 1200):
            await stage(count)
            plan = await preview()
            assert affected(plan) == count
            assert await con.fetchval("SELECT count(*) FROM activity_events WHERE user_id=$1", owner) == count
            assert affected(await apply(plan["previewToken"])) == count
            assert (await apply(plan["previewToken"]))["error"] == "retention_preview_used"

        await stage(2)
        token = (await preview())["previewToken"]
        await con.execute("""
            DELETE FROM activity_events WHERE id=(
              SELECT id FROM activity_events WHERE user_id=$1 ORDER BY id LIMIT 1)
            """, owner)
        await stage(1)
        assert (await apply(token))["error"] == "retention_preview_changed"
        token = (await preview())["previewToken"]
        assert (await apply(token, actor=uuid4()))["error"] == "retention_preview_changed"
        assert (await apply(token, apply_time=now+timedelta(minutes=11)))["error"] == "retention_preview_changed"
        tampered = token[:-1] + ("1" if token.endswith("0") else "0")
        assert (await apply(tampered))["error"] == "retention_preview_changed"

        monkeypatch.setenv("RETENTION_RAW_EVENT_MONTHS", "3")
        assert (await apply(token))["error"] == "retention_preview_changed"
        monkeypatch.delenv("RETENTION_RAW_EVENT_MONTHS")

        async with rival.transaction():
            await rival.execute("SELECT pg_advisory_xact_lock(hashtext('learners_area.retention'))")
            assert (await apply(token))["error"] == "retention_busy"

        async with rival.transaction():
            await rival.execute("LOCK TABLE activity_events IN ROW EXCLUSIVE MODE")
            with pytest.raises(asyncpg.LockNotAvailableError):
                await apply(token)

        assert await con.fetchval("SELECT count(*) FROM activity_events WHERE user_id=$1", owner) == 2
        assert affected(await apply(token)) == 2
    finally:
        await con.execute("DELETE FROM activity_events WHERE user_id=$1 AND type='RETENTION_PART3_FIXTURE'", owner)
        await con.close()
        await rival.close()
