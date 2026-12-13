"""Private, account-scoped completion markers for reading articles."""
from __future__ import annotations

import ast
from functools import lru_cache
from hashlib import sha256
import json
from pathlib import Path
import re
from typing import TYPE_CHECKING
from uuid import NAMESPACE_URL, UUID, uuid5

from asyncpg import PostgresError
from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

if TYPE_CHECKING:
    from .frontend_static import StaticFrontend

router = APIRouter()
frontend: StaticFrontend | None = None
EVENT_TYPE = 'READING_ARTICLE_COMPLETIONS'
PRIVATE = {'Cache-Control': 'private, no-store'}
ARTICLE_PATH = re.compile(r'^modules/reading/article-assets/([a-z0-9-]+)\.html$')


def article_ids() -> set[str] | None:
    global frontend
    if frontend is None:
        from .frontend_static import StaticFrontend
        frontend = StaticFrontend()
    build = frontend.build()
    if not build:
        return None
    return {match.group(1) for path in build[1]['files'] if (match := ARTICLE_PATH.fullmatch(path))}


def normalized_answer(value: str) -> str:
    return ' '.join(value.strip().lower().split()).rstrip('.!?')


def embedded_answers(document: str, constant: str) -> dict | None:
    match = re.search(rf"\bconst\s+{constant}\s*=\s*Object\.freeze\(\s*(\{{.*?\}})\s*\)", document, re.S)
    if not match:
        return None
    literal = re.sub(r'([{,]\s*)(q\d+)(?=\s*:)', r'\1"\2"', match[1])
    parsed = ast.literal_eval(literal)
    return parsed if isinstance(parsed, dict) else None


@lru_cache(maxsize=64)
def authored_keys(asset: Path, revision: str | None) -> tuple[tuple[str, ...], ...] | None:
    try:
        document = asset.read_text(encoding='utf-8')
        solutions = embedded_answers(document, 'solution')
        alternatives = embedded_answers(document, 'acceptableAnswers') or {}
        if not solutions:
            return None
        numbers = tuple(f'q{number}' for number in range(1, len(solutions) + 1))
        if set(numbers) != set(solutions) or not set(alternatives) <= set(numbers):
            return None
        keys = []
        for number in numbers:
            accepted = alternatives.get(number, [solutions[number]])
            if not isinstance(accepted, (list, tuple)) or not accepted:
                return None
            normalized = tuple(normalized_answer(answer) for answer in accepted)
            if not all(normalized):
                return None
            keys.append(normalized)
        return tuple(keys)
    except (OSError, SyntaxError, TypeError, ValueError, AttributeError):
        return None


def article_answer_key(article_id: str) -> tuple[tuple[str, ...], ...] | None:
    build = frontend.build() if frontend else None
    if not build or not re.fullmatch(r'[a-z0-9-]+', article_id):
        return None
    root, manifest = build
    asset = f'modules/reading/article-assets/{article_id}.html'
    if asset not in manifest['files']:
        return None
    return authored_keys(root / asset, manifest.get('revision'))


def progress_id(user_id: UUID | str) -> UUID:
    return uuid5(NAMESPACE_URL, f'learners-area:reading-article-completions:{user_id}')


@router.get('/api/reading/articles/progress')
async def get_progress(req: Request) -> JSONResponse:
    from . import main as core
    user = await core.current_user(req, active=True)
    if not user:
        return core.j({'error': 'unauthenticated'}, 401, PRIVATE)
    allowed = article_ids()
    if allowed is None:
        return core.j({'error': 'frontend_build_missing'}, 503, PRIVATE)
    db = await core.pool()
    async with db.acquire() as con:
        payload = await con.fetchval('SELECT payload FROM activity_events WHERE id=$1 AND user_id=$2 AND type=$3', progress_id(user['id']), user['id'], EVENT_TYPE)
    if isinstance(payload, str):
        payload = json.loads(payload)
    payload = payload if isinstance(payload, dict) else {}
    return core.j({'completed': sorted(key for key, value in payload.items() if key in allowed and value is True)}, headers=PRIVATE)


@router.post('/api/reading/articles/{article_id}/complete')
async def complete_article(req: Request, article_id: str) -> JSONResponse:
    from . import main as core
    user = await core.current_user(req, active=True)
    if not user:
        return core.j({'error': 'unauthenticated'}, 401, PRIVATE)
    allowed = article_ids()
    if allowed is None:
        return core.j({'error': 'frontend_build_missing'}, 503, PRIVATE)
    if article_id not in allowed:
        return core.j({'error': 'not_found'}, 404, PRIVATE)
    body = await core.payload(req)
    answers = body.get('answers') if isinstance(body, dict) else None
    completion_key = body.get('completionId') if isinstance(body, dict) else None
    completion_id = core.uuid_value(completion_key) if completion_key is not None else None
    if completion_key is not None and completion_id is None:
        return core.j({'error': 'invalid_input'}, 400, PRIVATE)
    from .coin_rewards import article_question_count, award_answers
    expected = article_question_count(article_id)
    keys = article_answer_key(article_id)
    if not keys or len(keys) != expected:
        return core.j({'error': 'article_questions_unavailable'}, 503, PRIVATE)
    if (not isinstance(answers, list) or len(answers) != expected or
            any(not isinstance(item, str) or len(item) > 500 or not normalized_answer(item) for item in answers)):
        return core.j({'error': 'incomplete'}, 400, PRIVATE)
    normalized = [normalized_answer(answer) for answer in answers]
    score = sum(answer in key for answer, key in zip(normalized, keys))
    proof_id = uuid5(NAMESPACE_URL, f'learners-area:article-attempt:{user["id"]}:{article_id}:{completion_id}') if completion_id else None
    digest = sha256(json.dumps(normalized, ensure_ascii=False).encode()).hexdigest() if proof_id else None
    db = await core.pool()
    try:
        async with db.acquire() as con:
            async with con.transaction():
                proof = await con.fetchval("""INSERT INTO activity_events(id,user_id,type,payload)
                    VALUES(COALESCE($1::uuid,gen_random_uuid()),$2,'READING_ARTICLE_PLAN_COMPLETED',
                           jsonb_build_object('articleId',$3::text,'answerCount',$4::int,'score',$5::int,
                                              'submissionDigest',$6::text))
                    ON CONFLICT(id) DO NOTHING
                    RETURNING id""", proof_id, user['id'], article_id, expected, score, digest)
                if proof is None:
                    existing = await con.fetchrow("""SELECT (payload->>'score')::int AS score,
                        (payload->>'answerCount')::int AS total
                        FROM activity_events WHERE id=$1 AND user_id=$2
                          AND type='READING_ARTICLE_PLAN_COMPLETED'
                          AND payload->>'submissionDigest'=$3""", proof_id, user['id'], digest)
                    if existing is None:
                        return core.j({'error': 'completion_conflict'}, 409, PRIVATE)
                    return core.j({'ok': True, 'awarded': False, 'score': existing['score'],
                                   'total': existing['total']}, headers=PRIVATE)

                await con.execute('''INSERT INTO activity_events(id,user_id,type,payload)
                    VALUES($1,$2,$3,jsonb_build_object($4::text,true))
                    ON CONFLICT(id) DO UPDATE SET payload=coalesce(activity_events.payload,'{}'::jsonb) || excluded.payload
                    WHERE activity_events.user_id=excluded.user_id AND activity_events.type=excluded.type''',
                    progress_id(user['id']), user['id'], EVENT_TYPE, article_id)
                awarded = await award_answers(con, user['id'], f"article:{article_id}", answers,
                                              module='articles', activity_type='exercise',
                                              parent_content_id=article_id, exercise_id=article_id,
                                              evidence_id=str(proof), strict=True)
    except PostgresError:
        return core.j({'error': 'article_progress_unavailable'}, 503, PRIVATE)
    return core.j({'ok': True, 'awarded': bool(awarded), 'score': score, 'total': expected}, headers=PRIVATE)


def install(app) -> None:
    app.include_router(router)
