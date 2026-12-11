"""Journal the verified Crime example repair with its original migration bytes."""
from __future__ import annotations

import hashlib
from pathlib import Path

import asyncpg

ROOT = Path(__file__).resolve().parents[3]
JOURNAL = 'supabase_migrations.schema_migrations'
VERSION = '20261206151500'
NAME = 'crime_natural_examples'
FILENAME = f'{VERSION}_{NAME}.sql'


def migration_files() -> list[tuple[str, str, str]]:
    source = (ROOT / 'supabase/migrations' / FILENAME).read_bytes()
    return [(FILENAME, hashlib.sha256(source).hexdigest(), source.decode('utf-8'))]


async def upgrade(conn: asyncpg.Connection, *, apply: bool = False) -> list[str]:
    filename, _, sql = migration_files()[0]
    async with conn.transaction(readonly=not apply):
        await conn.execute("SET LOCAL search_path TO pg_catalog,public")
        await conn.execute("SET LOCAL lock_timeout TO '5s'")
        if apply:
            await conn.execute('SELECT pg_advisory_xact_lock(357672,20261206)')
        saved = await conn.fetchrow(f'SELECT name,statements FROM {JOURNAL} WHERE version=$1', VERSION)
        if saved is not None:
            if saved['name'] != NAME or saved['statements'] != [sql]:
                raise ValueError('Crime example migration journal differs from the release source')
            return []
        if apply:
            await conn.execute(sql)
            await conn.execute(f'INSERT INTO {JOURNAL}(version,name,statements) VALUES($1,$2,$3)',
                               VERSION, NAME, [sql])
        return [filename]


async def verify_upgrade(conn: asyncpg.Connection) -> dict[str, int]:
    if await upgrade(conn):
        raise ValueError('Crime example migration is missing from the journal')
    # Use the exact match conditions from the migration for the postcondition.
    sql = migration_files()[0][2]
    corrections, _, update = sql.partition('UPDATE public.lexemes AS l SET example_sentence=c.new_example')
    from_clause, start, match = update.partition('FROM corrections AS c')
    if not start or from_clause.strip():
        raise ValueError('Unexpected Crime example migration shape')
    remaining = await conn.fetchval(corrections + 'SELECT count(*) FROM public.lexemes l, corrections c' + match)
    if remaining:
        raise ValueError('Matching historical Crime examples are still present')
    return {'remaining_old_crime_examples': remaining, 'crime_example_migrations': 1}
