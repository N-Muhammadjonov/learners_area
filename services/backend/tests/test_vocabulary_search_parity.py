"""Compare PostgreSQL candidate filtering with the full Python ranking oracle."""
import os
from urllib.parse import urlsplit

import asyncpg
import pytest

from app import migration_phase2 as search


@pytest.mark.asyncio
async def test_filter_keeps_all_ranked_matches_and_only_the_owner():
    dsn = os.getenv('PART3_POSTGRES_DSN')
    if not dsn:
        if os.getenv('CI'):
            pytest.fail('Expected the isolated PostgreSQL fixture')
        pytest.skip('Requires the isolated PostgreSQL fixture')
    address = urlsplit(dsn)
    assert address.hostname == '127.0.0.1' and address.path in ('/part3_qa', '/coin_qa')
    con = await asyncpg.connect(dsn)
    try:
        await con.execute("""
          CREATE TEMP TABLE lexemes (id int PRIMARY KEY, term text, definition_en text, translation_uz text);
          CREATE TEMP TABLE user_vocabulary (id int, user_id int, lexeme_id int, mastery text,
                                             srs_stage int, next_review_at timestamptz);
          INSERT INTO lexemes SELECT n, 'term '||n, 'standard meaning', 'ma’no' FROM generate_series(1,1000) n;
          INSERT INTO user_vocabulary SELECT id,1,id,'new',0,NULL FROM lexemes;
        """)
        special = [
            ('BE', 'x', None), ('being', 'x', None), ('to-be', 'x', None),
            ('A/Bear', 'x', None), ('alphabet', 'be', None), ('robe', 'x', 'BE'),
            ('robe2', 'x', None), ('O‘ZBEK', 'so‘z', 'oʻzbek'), ('Ｂｅ', 'x', None),
            ('  to\t  be', 'x', None), ('100%_', 'x', None), ('café', 'Привет', None),
            ('İ', 'x', None), ('before', 'x', None), ('not mine', 'secret', None)
        ]
        for index, row in enumerate(special, start=1001):
            await con.execute('INSERT INTO lexemes VALUES ($1,$2,$3,$4)', index, *row)
            await con.execute("INSERT INTO user_vocabulary VALUES ($1,$2,$1,'new',0,NULL)",
                              index, 2 if row[0] == 'not mine' else 1)
        full = await con.fetch('''SELECT v.id,l.term,l.definition_en,l.translation_uz
            FROM user_vocabulary v JOIN lexemes l ON v.lexeme_id=l.id WHERE v.user_id=1''')

        for query in ['be', 'tErM', 'to  BE', "o'zbek", '100%_', 'привет', 'cafe\u0301', 'secret', 'i', '’']:
            normal = search._normalize_lexical(query)
            candidates = await search._search_candidates(con, 1, normal)
            ranked = [(search._search_rank(row, normal), row['term'], row['id']) for row in full]
            expected = sorted((item for item in ranked if item[0][0]),
                              key=lambda x: (-x[0][0], search._normalize_lexical(x[1]), x[1]))
            assert {item[2] for item in expected} <= {row['id'] for row in candidates}
            actual = search._ranked_hits(candidates, normal)
            assert [(score, match, row['id']) for score, _, match, row in actual] == [
                (*rank, identifier) for rank, _, identifier in expected[:12]]
            if query == 'be':
                assert len(candidates) < 20
    finally:
        await con.close()
