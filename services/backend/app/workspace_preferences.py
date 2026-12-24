"""Workspace decoration and the signed-in learner's review history."""
from datetime import datetime, timedelta, timezone
from uuid import UUID

from fastapi import APIRouter, Request

from . import main as core

router = APIRouter()
SEASONS = ('off', 'winter', 'spring', 'summer', 'autumn')
SEASON_KEY = UUID('08a03c52-7514-45d6-b3be-319a51dbcbdc')
TASHKENT = timezone(timedelta(hours=5))
PAGE_SIZE = 50


@router.get('/api/workspace/season')
async def season(req: Request):
    if not await core.current_user(req, active=True):
        return core.auth_error()
    db = await core.pool()
    async with db.acquire() as con:
        value = await con.fetchval(
            """SELECT payload->>'season' FROM activity_events
               WHERE id=$1 AND type='WORKSPACE_SEASON'""", SEASON_KEY)
    return core.j({'season': value if value in SEASONS else 'off'}, headers=core.PRIVATE)


@router.put('/api/workspace/season')
async def change_season(req: Request):
    user = await core.current_user(req, active=True)
    if not user:
        return core.auth_error()
    if user['role'] != 'owner':
        return core.j({'error': 'forbidden'}, 403, core.PRIVATE)
    data = await core.payload(req)
    if not isinstance(data, dict) or set(data) != {'season'} or data['season'] not in SEASONS:
        return core.j({'error': 'invalid_input'}, 400, core.PRIVATE)
    # A single, stable record for the whole site. Concurrent updates cannot
    # create duplicate rows or mix settings between simultaneous sessions.
    db = await core.pool()
    async with db.acquire() as con:
        await con.execute(
            """INSERT INTO activity_events(id,user_id,type,payload)
               VALUES ($1,$2,'WORKSPACE_SEASON',jsonb_build_object('season',$3::text))
               ON CONFLICT(id) DO UPDATE SET user_id=excluded.user_id,
                 payload=excluded.payload,created_at=now()
               WHERE activity_events.type='WORKSPACE_SEASON'""",
            SEASON_KEY, user['id'], data['season'])
    return core.j(data, headers=core.PRIVATE)


GRAMMAR = """
    SELECT created_at, event_key AS ref, unit_id AS title, stage, exercise,
           answer_count AS count, 'completed' AS result
      FROM grammar_book_evidence WHERE user_id=$1 AND created_at >= $2
    UNION ALL
    SELECT created_at,id::text,payload->>'activity',NULL,NULL,NULL,payload->>'verdict'
      FROM activity_events
     WHERE user_id=$1 AND type='GRAMMAR_PRACTICE_SUBMITTED' AND created_at >= $2
"""
VOCABULARY = """
    SELECT e.created_at,e.id::text AS ref,coalesce(l.term,e.payload->>'kind') AS title,
           CASE WHEN e.type='VOCAB_REVIEWED' THEN e.payload->>'outcome'
                WHEN e.payload->>'verified'='true' THEN
                   CASE WHEN e.payload->>'correct'='true' THEN 'correct' ELSE 'incorrect' END
                ELSE 'practiced' END AS result
      FROM activity_events e
      LEFT JOIN user_vocabulary uv ON uv.user_id=e.user_id
        AND uv.id::text=coalesce(e.payload->>'entryId',e.payload->>'id')
      LEFT JOIN lexemes l ON l.id=uv.lexeme_id
     WHERE e.user_id=$1 AND e.created_at >= $2 AND
       (e.type='VOCAB_GAME_PRACTICED' OR
         (e.type='VOCAB_REVIEWED' AND e.payload->>'source' IS DISTINCT FROM 'game'))
"""


@router.get('/api/learning/history/{skill}')
async def learning_history(req: Request, skill: str, period: str = 'all', page: int = 1):
    user = await core.current_user(req, active=True)
    if not user:
        return core.auth_error()
    sql = {'grammar': GRAMMAR, 'vocabulary': VOCABULARY}.get(skill)
    if not sql or period not in ('all', 'week', 'month') or not 1 <= page <= 10000:
        return core.j({'error': 'invalid_input'}, 400, core.PRIVATE)
    today = datetime.now(TASHKENT).replace(hour=0, minute=0, second=0, microsecond=0)
    since = {'week': today - timedelta(days=today.weekday()),
             'month': today.replace(day=1), 'all': datetime(1970, 1, 1, tzinfo=TASHKENT)}[period]
    db = await core.pool()
    async with db.acquire() as con:
        rows = await con.fetch(sql + ' ORDER BY created_at DESC,ref DESC LIMIT $3 OFFSET $4',
                               user['id'], since, PAGE_SIZE + 1, (page - 1) * PAGE_SIZE)
    items = [{'date': row['created_at'].isoformat(), 'title': row['title'], 'result': row['result'],
              **({k: row[k] for k in ('stage', 'exercise', 'count')} if skill == 'grammar' else {})}
             for row in rows[:PAGE_SIZE]]
    return core.j({'rows': items, 'more': len(rows) > PAGE_SIZE}, headers=core.PRIVATE)
