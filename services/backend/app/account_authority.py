"""Shared serialization for changes to website and bot owner authority."""


async def lock_owner_authority(conn):
    await conn.execute("SELECT pg_advisory_xact_lock(hashtext('learners-area-owner-authority'))")


async def lock_accounts(conn, actor_id, target_id):
    return {row['id']: row for row in await conn.fetch(
        'SELECT id,role,account_status FROM users WHERE id=ANY($1::uuid[]) ORDER BY id FOR UPDATE',
        [actor_id, target_id],
    )}
