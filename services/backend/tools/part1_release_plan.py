"""Apply and verify the audited schema changes in the guarded release."""
from __future__ import annotations

import hashlib
from pathlib import Path

import asyncpg

from tools import payments_release_plan

ROOT = Path(__file__).resolve().parents[3]
JOURNAL = 'la_part1_migrations.applied'
MIGRATIONS = (
    '20261130024500_preserve_assessment_history_and_index_writing.sql',
    '20261130025000_finance_audit_append_only.sql',
    '20261130032500_branch_receivable_openings.sql',
    '20261130033000_telegram_update_leases.sql',
    '20261211092500_activity_events_user_history_index.sql',
)
ASSESSMENT_FOREIGN_KEYS = (
    'writing_translation_answers_sentence_id_fkey',
    'grammar_attempts_exercise_id_grammar_exercises_id_fk',
    'listening_answers_question_id_listening_questions_id_fk',
    'listening_mcq_sessions_question_id_listening_questions_id_fk',
    'lesson_block_responses_block_id_lesson_blocks_id_fk',
)


def migration_files() -> list[tuple[str, str, str]]:
    result = []
    for name in MIGRATIONS:
        source = (ROOT/'supabase/migrations'/name).read_bytes()
        result.append((name, hashlib.sha256(source).hexdigest(), source.decode()))
    return result


async def upgrade(conn: asyncpg.Connection, *, apply: bool = False) -> list[str]:
    if await payments_release_plan.upgrade(conn, apply=False):
        raise ValueError('Payment and prepaid schema prerequisites must already be installed')
    migrations = migration_files()
    async with conn.transaction(readonly=not apply):
        await conn.execute("SET LOCAL search_path TO pg_catalog,public")
        await conn.execute("SET LOCAL lock_timeout TO '5s'")
        if apply:
            await conn.execute('SELECT pg_advisory_xact_lock(357672,20261130)')
        journal = await conn.fetchval('SELECT to_regclass($1) IS NOT NULL', JOURNAL)
        saved = await conn.fetch(f'SELECT name,sha256 FROM {JOURNAL} ORDER BY name') if journal else []
        if [tuple(row) for row in saved] != [(name, digest) for name, digest, _ in migrations[:len(saved)]]:
            raise ValueError('Audit migration journal differs from the release source')
        pending = migrations[len(saved):]
        if apply and pending:
            await conn.execute('CREATE SCHEMA IF NOT EXISTS la_part1_migrations')
            await conn.execute('REVOKE ALL ON SCHEMA la_part1_migrations FROM PUBLIC,anon,authenticated,service_role')
            await conn.execute(f'CREATE TABLE IF NOT EXISTS {JOURNAL}(name text PRIMARY KEY,sha256 text NOT NULL)')
            for name, digest, sql in pending:
                await conn.execute(sql)
                await conn.execute(f'INSERT INTO {JOURNAL}(name,sha256) VALUES($1,$2)', name, digest)
        return [name for name, _, _ in pending]


async def opening_count(conn: asyncpg.Connection) -> int:
    return await conn.fetchval("""SELECT count(*) FROM public.finance_audit_events
        WHERE action='branch_receivable_opened' AND subject_type='academy_branch_opening'""")


async def verify_upgrade(conn: asyncpg.Connection) -> dict:
    result = await payments_release_plan.verify_upgrade(conn)
    if await upgrade(conn, apply=False):
        raise ValueError('Audit migration journal is incomplete')
    foreign_keys = await conn.fetchval("""SELECT count(*) FROM pg_constraint
        WHERE connamespace='public'::regnamespace AND conname=ANY($1::text[])
          AND contype='f' AND confdeltype='r' AND convalidated""", ASSESSMENT_FOREIGN_KEYS)
    triggers = await conn.fetchval("""SELECT count(*) FROM pg_trigger
        WHERE NOT tgisinternal AND tgenabled IN ('O','A') AND tgname IN (
            'finance_audit_events_append_only','finance_audit_events_prevent_truncate',
            'academy_branch_receivable_opening')
          AND tgrelid IN ('public.finance_audit_events'::regclass,'public.users'::regclass)""")
    leases = await conn.fetchval("""SELECT EXISTS(SELECT 1 FROM pg_constraint
        WHERE conrelid='public.telegram_processed_updates'::regclass
          AND conname='telegram_processed_updates_lease_state' AND convalidated)""")
    indexes = await conn.fetchval("""SELECT count(*) FROM pg_index
        WHERE indisvalid AND indrelid IN ('public.writing_submissions'::regclass,'public.writing_feedback'::regclass)
          AND indexrelid IN (to_regclass('public.writing_submissions_user_latest_idx'),
                             to_regclass('public.writing_feedback_submission_latest_idx'))""")
    activity_index = await conn.fetchval("""SELECT EXISTS (
        SELECT 1 FROM pg_index i
        JOIN pg_class c ON c.oid=i.indexrelid
        JOIN pg_am a ON a.oid=c.relam
        WHERE i.indexrelid=to_regclass('public.activity_events_user_created_perf')
          AND i.indrelid='public.activity_events'::regclass AND a.amname='btree'
          AND i.indisvalid AND i.indisready AND i.indislive AND NOT i.indisunique AND i.indpred IS NULL
          AND i.indnatts=2 AND i.indnkeyatts=2
          AND pg_get_indexdef(i.indexrelid,1,false)='user_id' AND i.indoption[0]=0
          AND pg_get_indexdef(i.indexrelid,2,false)='created_at' AND i.indoption[1]=3
    )""")
    if foreign_keys != len(ASSESSMENT_FOREIGN_KEYS) or triggers != 3 or not leases or indexes != 2 or not activity_index:
        raise ValueError('Audit schema verification failed')
    return {**result, 'part1_migrations': len(MIGRATIONS), 'protected_assessment_keys': foreign_keys,
            'audit_triggers': triggers, 'telegram_leases': leases, 'writing_indexes': indexes,
            'activity_history_index': activity_index, 'branch_openings': await opening_count(conn)}
