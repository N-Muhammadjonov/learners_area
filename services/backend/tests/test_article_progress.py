import asyncio
import json
from unittest.mock import AsyncMock
from pathlib import Path
from uuid import UUID

from starlette.requests import Request

from app import main as core
from app import article_progress_port as progress
from test_migration_phase2 import FakePool

USER = UUID(int=1)
OTHER = UUID(int=2)
async def receive():
    return {'type':'http.request','body':b'{"answers":["fixture answer"]}','more_body':False}

REQUEST = Request({'type': 'http', 'method': 'POST', 'path': '/', 'headers': []}, receive)


class Connection:
    def __init__(self):
        self.calls = []
        self.value = None

    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        return False

    def transaction(self):
        return self

    async def fetchval(self, sql, *args):
        self.calls.append((sql, args))
        return self.value

    async def execute(self, sql, *args):
        self.calls.append((sql, args))


def test_completion_is_account_scoped_validated_and_idempotently_merged(monkeypatch):
    con = Connection()
    monkeypatch.setattr(core, 'current_user', AsyncMock(return_value={'id': USER}))
    monkeypatch.setattr(core, 'pool', AsyncMock(return_value=FakePool(con)))
    monkeypatch.setattr(progress, 'article_ids', lambda: {'plastic-bags', 'dreams'})
    from app import coin_rewards
    monkeypatch.setattr(coin_rewards, 'article_question_count', lambda _: 1)
    monkeypatch.setattr(progress, 'article_answer_key', lambda _: (('fixture answer',),))
    monkeypatch.setattr(coin_rewards, 'award_answers', AsyncMock(return_value=False))
    con.value = UUID(int=3)
    result = asyncio.run(progress.complete_article(REQUEST, 'dreams'))
    assert result.status_code == 200
    assert json.loads(result.body)['score'] == 1
    # The existing idempotent per-account progress is unchanged.
    # A separate, dated evidence event is required for an owner-only
    # study-plan article task. Never conflate the two audit records.
    assert len(con.calls) == 2
    sql, args = con.calls[1]
    assert 'ON CONFLICT(id) DO UPDATE' in sql
    assert 'activity_events.user_id=excluded.user_id' in sql
    assert args == (progress.progress_id(USER), USER, progress.EVENT_TYPE, 'dreams')
    evidence_sql, evidence_args = con.calls[0]
    assert "'READING_ARTICLE_PLAN_COMPLETED'" in evidence_sql
    assert evidence_args == (None, USER, 'dreams', 1, 1, None)
    assert progress.progress_id(USER) != progress.progress_id(OTHER)
    assert asyncio.run(progress.complete_article(REQUEST, 'unknown')).status_code == 404
    assert len(con.calls) == 2
    con.value = json.dumps({'dreams': True, 'unknown': True, 'plastic-bags': False})
    response = asyncio.run(progress.get_progress(REQUEST))
    assert json.loads(response.body) == {'completed': ['dreams']}
    assert con.calls[-1][1] == (progress.progress_id(USER), USER, progress.EVENT_TYPE)
    assert response.headers['cache-control'] == 'private, no-store'


def test_progress_requires_an_active_user(monkeypatch):
    monkeypatch.setattr(core, 'current_user', AsyncMock(return_value=None))
    pool = AsyncMock(side_effect=AssertionError('anonymous database access'))
    monkeypatch.setattr(core, 'pool', pool)
    assert asyncio.run(progress.get_progress(REQUEST)).status_code == 401
    assert asyncio.run(progress.complete_article(REQUEST, 'dreams')).status_code == 401
    pool.assert_not_awaited()



def test_every_article_asset_has_a_parseable_canonical_answer_key():
    from app.coin_rewards import article_question_count

    assets = Path(__file__).resolve().parents[3] / 'frontend/vanilla/modules/reading/article-assets'
    paths = sorted(assets.glob('*.html'))
    assert len(paths) == 31
    for asset in paths:
        key = progress.authored_keys(asset, 'source')
        assert key is not None, asset.name
        assert len(key) == article_question_count(asset.stem), asset.name
