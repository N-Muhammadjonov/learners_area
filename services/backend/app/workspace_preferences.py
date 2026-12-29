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
# Never expose a lexeme as a history row. Prefer the explicit game scope.
# For older events take a single owned folder or an unambiguous membership.
VOCAB_EVENTS = """
    SELECT e.created_at, e.payload,
           coalesce(e.payload->>'entryId',e.payload->>'id') AS entry,
           CASE WHEN e.type='VOCAB_REVIEWED' THEN e.payload->>'outcome'
                WHEN e.payload->>'verified'='true' THEN
                   CASE WHEN e.payload->>'correct'='true' THEN 'correct' ELSE 'incorrect' END
                ELSE 'practiced' END AS result
      FROM activity_events e
     WHERE e.user_id=$1 AND e.created_at >= $2 AND
       (e.type='VOCAB_GAME_PRACTICED' OR
         (e.type='VOCAB_REVIEWED' AND e.payload->>'source' IS DISTINCT FROM 'game'))
"""
VOCABULARY = f"""
    WITH events AS ({VOCAB_EVENTS}),
    owned AS (
        SELECT uv.id::text AS entry, uv.folder_id::text AS folder,
               coalesce(nullif(uv.topic_pack,''),m.slug) AS pack
          FROM user_vocabulary uv
          LEFT JOIN LATERAL (
              SELECT CASE WHEN count(*)=1 THEN min(pack_slug) END AS slug
                FROM user_vocabulary_pack_memberships WHERE vocabulary_id=uv.id
          ) m ON uv.folder_id IS NULL AND uv.topic_pack IS NULL
         WHERE uv.user_id=$1
    ), grouped AS (
        SELECT e.created_at,e.result,
               CASE WHEN e.payload->>'pack' IS NOT NULL THEN NULL
                    ELSE coalesce(e.payload->>'folder',o.folder) END AS folder,
               coalesce(e.payload->>'pack',o.pack) AS pack
          FROM events e LEFT JOIN owned o USING(entry)
    ), buckets AS (
        SELECT created_at,result,
               CASE WHEN folder IS NOT NULL THEN 'folder' WHEN pack IS NOT NULL THEN 'pack' ELSE 'other' END AS kind,
               coalesce(folder,pack,'') AS ref FROM grouped
    ), totals AS (
        SELECT kind,ref,max(created_at) AS created_at,count(*) AS count,
               count(*) FILTER (WHERE result='correct') AS correct,
               count(*) FILTER (WHERE result IN ('correct','incorrect')) AS graded
          FROM buckets GROUP BY kind,ref
    )
    SELECT t.*, CASE WHEN t.kind='folder' THEN f.name
                     WHEN t.kind='pack' THEN coalesce(p.label_en,t.ref) END AS title
      FROM totals t
      LEFT JOIN vocab_folders f ON t.kind='folder' AND f.id::text=t.ref AND f.user_id=$1
      LEFT JOIN vocabulary_topic_packs p ON t.kind='pack' AND p.slug=t.ref AND p.publication_state='published'
"""

# Numerator / denominator are deliberately skill-specific. Attempts with no
# evidence never contribute a zero grade, and vocab self-checks stay separate.
HISTORY_SUMMARY = f"""
    WITH grammar AS ({GRAMMAR}), vocab AS ({VOCAB_EVENTS}),
    assessed AS (
        SELECT DISTINCT ON (source_type,source_id) source_type,source_id,overall_estimate
          FROM evaluations
         WHERE user_id=$1 AND source_type IN ('writing_submission','speaking_attempt')
           AND overall_estimate BETWEEN 0 AND 9
         ORDER BY source_type, source_id, created_at DESC, id DESC
    )
    SELECT 'reading' AS skill,sum(score)::float8 AS earned,sum(total_questions) AS possible,count(*) AS samples
      FROM reading_attempts WHERE user_id=$1 AND status='completed' AND coalesce(submitted_at,started_at)>=$2
       AND total_questions>0 AND score BETWEEN 0 AND total_questions
    UNION ALL
    SELECT 'listening',sum(score),sum(total_questions),count(*)
      FROM listening_attempts WHERE user_id=$1 AND status='completed' AND coalesce(submitted_at,started_at)>=$2
       AND total_questions>0 AND score BETWEEN 0 AND total_questions
    UNION ALL
    SELECT 'writing',sum(e.overall_estimate),count(*)*9,count(*)
      FROM writing_submissions s JOIN assessed e ON e.source_type='writing_submission' AND e.source_id=s.id
     WHERE s.user_id=$1 AND s.submitted_at>=$2
    UNION ALL
    SELECT 'speaking',sum(e.overall_estimate),count(*)*9,count(*)
      FROM speaking_attempts a JOIN assessed e ON e.source_type='speaking_attempt' AND e.source_id=a.id
     WHERE a.user_id=$1 AND coalesce(a.submitted_at,a.started_at)>=$2
    UNION ALL
    SELECT 'grammar',count(*) FILTER (WHERE result IN ('completed','correct')),count(*),count(*)
      FROM grammar WHERE result IS NOT NULL
    UNION ALL
    SELECT 'vocabulary',count(*) FILTER (WHERE result='correct'),count(*),count(*)
      FROM vocab WHERE result IN ('correct','incorrect')
"""


def history_start(period):
    today = datetime.now(TASHKENT).replace(hour=0, minute=0, second=0, microsecond=0)
    return {'week': today - timedelta(days=today.weekday()),
            'month': today.replace(day=1), 'all': datetime(1970, 1, 1, tzinfo=TASHKENT)}.get(period)


@router.get('/api/learning/history-summary')
async def history_summary(req: Request, period: str = 'all'):
    user = await core.current_user(req, active=True)
    if not user:
        return core.auth_error()
    since = history_start(period)
    if since is None:
        return core.j({'error': 'invalid_input'}, 400, core.PRIVATE)
    db = await core.pool()
    async with db.acquire() as con:
        rows = await con.fetch(HISTORY_SUMMARY, user['id'], since)
    return core.j({'skills': {row['skill']: {
        'earned': row['earned'], 'possible': row['possible'], 'samples': row['samples']
    } for row in rows}}, headers=core.PRIVATE)


@router.get('/api/learning/history/{skill}')
async def learning_history(req: Request, skill: str, period: str = 'all', page: int = 1):
    user = await core.current_user(req, active=True)
    if not user:
        return core.auth_error()
    sql = {'grammar': GRAMMAR, 'vocabulary': VOCABULARY}.get(skill)
    since = history_start(period)
    if not sql or since is None or not 1 <= page <= 10000:
        return core.j({'error': 'invalid_input'}, 400, core.PRIVATE)
    db = await core.pool()
    order = 'created_at DESC,ref DESC' + (',kind' if skill == 'vocabulary' else '')
    async with db.acquire() as con:
        rows = await con.fetch(sql + ' ORDER BY ' + order + ' LIMIT $3 OFFSET $4',
                               user['id'], since, PAGE_SIZE + 1, (page - 1) * PAGE_SIZE)
    keys = ('result','stage','exercise','count') if skill == 'grammar' else ('kind','count','correct','graded')
    items = [{'date': row['created_at'].isoformat(), 'title': row['title'],
              **{k: row[k] for k in keys}} for row in rows[:PAGE_SIZE]]
    return core.j({'rows': items, 'more': len(rows) > PAGE_SIZE}, headers=core.PRIVATE)
