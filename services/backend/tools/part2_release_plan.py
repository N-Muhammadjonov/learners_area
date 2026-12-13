"""Apply Part 2 as one transaction and record the exact Supabase migration versions."""
from __future__ import annotations

import hashlib
from pathlib import Path

import asyncpg

ROOT = Path(__file__).resolve().parents[3]
JOURNAL = 'supabase_migrations.schema_migrations'
MIGRATIONS = (
    '20261201080000_writing_prompt_snapshots.sql',
    '20261201080100_mock_grading_current_and_export_retries.sql',
    '20261201080300_translation_answer_claim.sql',
    '20261201080301_vocabulary_usage_evaluation_reference.sql',
    '20261201080302_learning_evaluation_recovery.sql',
    '20261211193533_writing_feedback_half_band.sql',
    '20261212050000_study_plan_repair_revision.sql',
)


def migration_files() -> list[tuple[str, str, str]]:
    result = []
    for name in MIGRATIONS:
        source = (ROOT / 'supabase/migrations' / name).read_bytes()
        result.append((name, hashlib.sha256(source).hexdigest(), source.decode()))
    return result


async def upgrade(conn: asyncpg.Connection, *, apply: bool = False) -> list[str]:
    migrations = migration_files()
    identities = [tuple(Path(filename).stem.split('_', 1)) for filename, _, _ in migrations]
    async with conn.transaction(readonly=not apply):
        await conn.execute("SET LOCAL search_path TO pg_catalog,public")
        await conn.execute("SET LOCAL lock_timeout TO '5s'")
        if apply:
            await conn.execute('SELECT pg_advisory_xact_lock(357672,20261201)')
        saved = await conn.fetch(f'SELECT version,name FROM {JOURNAL} WHERE version=ANY($1::text[]) ORDER BY version',
                                 [version for version, _ in identities])
        if [tuple(row) for row in saved] != identities[:len(saved)]:
            raise ValueError('Part 2 migration history is out of order or has different names')
        pending = migrations[len(saved):]
        if apply:
            for (filename, _, sql), (version, name) in zip(pending, identities[len(saved):], strict=True):
                await conn.execute(sql)
                await conn.execute(f'INSERT INTO {JOURNAL}(version,name,statements) VALUES($1,$2,$3)',
                                   version, name, [sql])
        return [filename for filename, _, _ in pending]


async def verify_upgrade(conn: asyncpg.Connection) -> dict[str, int]:
    if await upgrade(conn):
        raise ValueError('Part 2 migration history is incomplete')
    columns = await conn.fetchval("""SELECT count(*) FROM information_schema.columns
        WHERE table_schema='public' AND (table_name,column_name) IN (
          ('writing_submissions','prompt_snapshot'), ('writing_submissions','practice_draft_key'),
          ('mock_grading_revisions','is_current'), ('mock_grading_batches','export_request_id'),
          ('mock_grading_batches','export_request_fingerprint'),
          ('writing_translation_attempts','answer_claim_token'),
          ('writing_translation_attempts','answer_claim_fingerprint'),
          ('writing_translation_attempts','answer_claim_expires_at'),
          ('writing_submissions','evaluation_claim_token'),
          ('writing_submissions','evaluation_claim_expires_at'),
          ('writing_submissions','evaluation_error'), ('speaking_attempts','evaluation_error')
        )""")
    indexes = await conn.fetchval("""SELECT count(*) FROM pg_index WHERE indisvalid AND indexrelid IN (
        to_regclass('public.writing_submissions_open_practice_revision_uq'),
        to_regclass('public.mock_grading_revisions_current_uq'),
        to_regclass('public.mock_grading_batches_export_request_idx'))""")
    foreign_key = await conn.fetchval("""SELECT EXISTS(SELECT 1 FROM pg_constraint
        WHERE conrelid='public.vocabulary_usages'::regclass AND conname='vocabulary_usages_evaluation_id_fkey'
          AND contype='f' AND confrelid='public.evaluations'::regclass AND confdeltype='n')""")
    stage_two = await conn.fetchval("""SELECT EXISTS (
        SELECT 1 FROM information_schema.columns WHERE table_schema='public'
        AND table_name='study_plan_30_cycles' AND column_name='repair_revision'
        AND data_type='text' AND is_nullable='YES'
    ) AND EXISTS (
        SELECT 1 FROM pg_constraint WHERE conrelid='public.writing_feedback'::regclass
        AND conname='writing_feedback_half_bands' AND contype='c'
    )""")
    if columns != 12 or indexes != 3 or not foreign_key or not stage_two:
        raise ValueError('Part 2 schema verification failed')
    return {'part2_migrations': len(MIGRATIONS), 'part2_columns': columns, 'part2_indexes': indexes}
