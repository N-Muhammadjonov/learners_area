"""Exact database day aggregates and the target's calendar shaping rules."""
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from .mock_scoring_engine import convert_raw_to_band

ATTEMPT_TABLES = {'reading': 'reading_attempts', 'listening': 'listening_attempts'}
RECENT_BAND_LIMIT = 12
TASHKENT = ZoneInfo('Asia/Tashkent')


def rounded(n, digits=0):
    return int(n * 10**digits + .5) / 10**digits if digits else int(n + .5)


def monday(day):
    return day - timedelta(days=day.weekday())


def weeks(today, count):
    start = monday(today)
    return [(start - timedelta(weeks=count-1-i)).isoformat() for i in range(count)]


def series(rows, today, band=False):
    buckets = {k: [0, 0, 0] for k in weeks(today, 8)}
    for row in rows:
        key = monday(datetime.fromisoformat(row['day_key']).date()).isoformat()
        if key in buckets:
            b = buckets[key]
            b[0] += float(row['band'] if band else row['score'])
            b[1] += row['count'] if band else row['total']
            b[2] += row['count']
    return [{'weekStart': k, 'count': b[2], 'value': rounded(b[0]/b[1] * (1 if band else 100), 1 if band else 0) if b[1] else None} for k,b in buckets.items()]


def attempt_band_ctes(skill: str) -> str:
    """Shared eligibility rules for My Progress and the module history card."""
    source = f'{ATTEMPT_TABLES[skill]} a'
    content_key = 'a.test_id'
    if skill == 'reading':
        source += ' LEFT JOIN reading_assessments assessment ON assessment.attempt_id=a.id'
        content_key = '(assessment.set_id IS NOT NULL), coalesce(assessment.set_id, a.passage_id)'
    # Practice tests use the existing score policy; mock sections already have an
    # authoritative band (which may use a different Reading track or policy).
    band_cases = ' '.join(
        f"WHEN {score} THEN {convert_raw_to_band(skill, score)['band']}"
        for score in range(41)
    )
    return f"""
        WITH practice_scored AS (
            SELECT DISTINCT ON ({content_key}) a.id, a.score, a.total_questions, a.submitted_at
            FROM {source}
            WHERE a.user_id=$1 AND a.status='completed' AND a.submitted_at IS NOT NULL
              AND a.total_questions>0 AND a.score BETWEEN 0 AND a.total_questions
            ORDER BY {content_key}, a.submitted_at, a.id
        ), mock_scored AS (
            SELECT DISTINCT ON (coalesce(m.mock_test_id, m.id))
                s.id, s.raw_score AS score, s.score_max AS total_questions,
                s.submitted_at, s.band::float8 AS band
            FROM mock_section_submissions s
            JOIN mock_attempts m ON m.id=s.attempt_id
            WHERE m.user_id=$1 AND s.skill='{skill}'
              AND s.status IN ('auto_graded', 'completed', 'published')
              AND s.submitted_at IS NOT NULL AND s.score_max=40
              AND s.raw_score BETWEEN 0 AND s.score_max AND s.band BETWEEN 0 AND 9
            ORDER BY coalesce(m.mock_test_id, m.id), s.submitted_at, s.id
        ), scored AS (
            SELECT id, score, total_questions, submitted_at,
                   CASE WHEN total_questions=40 THEN (CASE score {band_cases} END)::float8 END AS band
            FROM practice_scored
            UNION ALL
            SELECT id, score, total_questions, submitted_at, band FROM mock_scored
        ), full_tests AS (
            SELECT id, band, submitted_at FROM scored WHERE total_questions=40 AND band IS NOT NULL
        )
    """


async def attempt_band_summary(con, uid, skill: str, *, today: date) -> dict:
    week_starts = weeks(today, 8)
    first_week = datetime.combine(date.fromisoformat(week_starts[0]), time.min, TASHKENT)
    row = await con.fetchrow(attempt_band_ctes(skill) + """, recent AS (
            SELECT band, submitted_at, id FROM full_tests
            ORDER BY submitted_at DESC, id DESC LIMIT $2
        ), weekly AS (
            SELECT date_trunc('week', submitted_at AT TIME ZONE 'Asia/Tashkent')::date AS week_start,
                   round(avg(100.0 * score / total_questions))::int AS accuracy,
                   count(*)::int AS attempts
            FROM scored WHERE submitted_at >= $3 AND submitted_at < $4
            GROUP BY week_start
        ), weekly_bands AS (
            SELECT date_trunc('week', submitted_at AT TIME ZONE 'Asia/Tashkent')::date AS week_start,
                   band, count(*)::int AS attempts
            FROM full_tests WHERE submitted_at >= $3 AND submitted_at < $4
            GROUP BY week_start, band
        )
        SELECT count(*)::int AS completed,
            round(avg(100.0 * score / total_questions), 1)::float8 AS accuracy,
            ARRAY(SELECT ARRAY[band, count(*)::float8] FROM full_tests GROUP BY band) AS band_counts,
            (SELECT band FROM full_tests ORDER BY submitted_at, id LIMIT 1) AS first_band,
            ARRAY(SELECT band FROM recent ORDER BY submitted_at, id) AS recent_bands,
            ARRAY(SELECT submitted_at FROM recent ORDER BY submitted_at, id) AS recent_dates,
            ARRAY(SELECT week_start FROM weekly ORDER BY week_start) AS weekly_dates,
            ARRAY(SELECT accuracy FROM weekly ORDER BY week_start) AS weekly_accuracy,
            ARRAY(SELECT attempts FROM weekly ORDER BY week_start) AS weekly_attempts,
            ARRAY(SELECT week_start FROM weekly_bands ORDER BY week_start, band) AS band_weeks,
            ARRAY(SELECT ARRAY[band, attempts::float8] FROM weekly_bands ORDER BY week_start, band) AS band_week_counts
        FROM scored
    """, uid, RECENT_BAND_LIMIT, first_week, first_week + timedelta(weeks=len(week_starts)))
    weekly = {
        week_start.isoformat(): {'value': accuracy, 'count': attempts}
        for week_start, accuracy, attempts in zip(
            row['weekly_dates'], row['weekly_accuracy'], row['weekly_attempts'], strict=True)
    }
    band_count = sum(int(count) for _, count in row['band_counts'])
    band_sum = sum(band * count for band, count in row['band_counts'])
    weekly_bands = {start: [0.0, 0] for start in week_starts}
    for week_start, (band, count) in zip(row['band_weeks'], row['band_week_counts'], strict=True):
        bucket = weekly_bands[week_start.isoformat()]
        bucket[0] += band * count
        bucket[1] += int(count)
    return {
        'completed': row['completed'],
        'accuracy': row['accuracy'],
        'bandCount': band_count,
        'averageBand': rounded(band_sum / band_count, 2) if band_count else None,
        'bestBand': max((band for band, _ in row['band_counts']), default=None),
        'firstBand': row['first_band'],
        'weekly': [
            {'weekStart': start, **weekly.get(start, {'value': None, 'count': 0})}
            for start in week_starts
        ],
        'weeklyBand': [
            {'weekStart': start, 'value': rounded(total / count, 2) if count else None, 'count': count}
            for start, (total, count) in weekly_bands.items()
        ],
        'recent': [
            {'day': submitted_at.astimezone(TASHKENT).date().isoformat(), 'band': band}
            for band, submitted_at in zip(row['recent_bands'], row['recent_dates'], strict=True)
        ],
    }


async def general_reading_summary(con, uid):
    row = await con.fetchrow("""
        SELECT count(*)::int AS completed, round(avg(100.0 * score / total), 1)::float8 AS accuracy
        FROM general_reading_progress
        WHERE user_id=$1 AND checked_at IS NOT NULL AND total>0 AND score BETWEEN 0 AND total
    """, uid)
    return dict(row)


# Both My Progress and the individual history card use these sources.
# A teacher review takes priority over an automated grade for the same essay.
_REVIEW_SOURCES = {
    'writing': """
            SELECT 'writing' AS skill, w.id, e.overall_estimate AS band, e.created_at, 0 AS priority
            FROM writing_submissions w JOIN evaluations e ON e.source_id=w.id AND e.user_id=w.user_id
            WHERE w.user_id=$1 AND w.submitted_at >= $2 AND w.submitted_at < $3
              AND e.source_type='writing_submission' AND e.evaluation_type='writing'
            UNION ALL
            SELECT 'writing', w.id, f.overall_band, f.created_at, 1
            FROM writing_submissions w JOIN writing_feedback f ON f.submission_id=w.id
            WHERE w.user_id=$1 AND w.submitted_at >= $2 AND w.submitted_at < $3 AND f.teacher_id IS NOT NULL
    """,
    'speaking': """
            SELECT 'speaking' AS skill, s.id, e.overall_estimate AS band, e.created_at, 0 AS priority
            FROM speaking_attempts s JOIN evaluations e ON e.source_id=s.id AND e.user_id=s.user_id
            WHERE s.user_id=$1 AND s.status='reviewed' AND s.submitted_at >= $2 AND s.submitted_at < $3
              AND e.source_type='speaking_attempt' AND e.evaluation_type='speaking'
    """,
}


def graded_reviews_sql(skill=None):
    reviews = _REVIEW_SOURCES[skill] if skill else ' UNION ALL '.join(_REVIEW_SOURCES.values())
    return f"""
        WITH reviews AS ({reviews}
        ), graded AS (
            SELECT DISTINCT ON (skill,id) skill, id, band FROM reviews
            WHERE band BETWEEN 0 AND 9 ORDER BY skill, id, priority DESC, created_at DESC
        )
        SELECT skill, NULL::int AS raw, NULL::int AS total, band::float8 AS band FROM graded
    """


def practice_average(values):
    return rounded(sum(values)/len(values), 1) if values else None


async def history_band(con, uid, skill, start, end):
    """Average individual My Progress bands in the selected [start, end) period."""
    if skill in ATTEMPT_TABLES:
        # Select first attempts before filtering so retakes never become new scores.
        sql = attempt_band_ctes(skill) + """
            SELECT band FROM full_tests WHERE submitted_at >= $2 AND submitted_at < $3
        """
        digits = 2
    else:
        sql = graded_reviews_sql(skill)
        digits = 1
    row = await con.fetchrow(f"""
        SELECT count(*) AS samples, sum(band) AS total FROM ({sql}) eligible
    """, uid, start, end)
    count = row['samples']
    return {'value': rounded(row['total'] / count, digits) if count else None,
            'count': count, 'unit': 'band'}


async def weekly_practice(con, uid, today: date) -> dict:
    """Actual graded tasks: each score counts once in its Tashkent submission week. No mocks."""
    start = datetime.combine(monday(today), time.min, TASHKENT)
    rows = await con.fetch(graded_reviews_sql() + """
        UNION ALL
        SELECT 'reading', score, total_questions, NULL FROM reading_attempts
        WHERE user_id=$1 AND submitted_at >= $2 AND submitted_at < $3 AND status='completed'
          AND total_questions>0 AND score BETWEEN 0 AND total_questions
        UNION ALL
        SELECT 'reading', score, total, NULL FROM general_reading_progress
        WHERE user_id=$1 AND checked_at >= $2 AND checked_at < $3
          AND total>0 AND score BETWEEN 0 AND total
        UNION ALL
        SELECT 'listening', score, total_questions, NULL FROM listening_attempts
        WHERE user_id=$1 AND submitted_at >= $2 AND submitted_at < $3 AND status='completed'
          AND total_questions>0 AND score BETWEEN 0 AND total_questions
        UNION ALL
        SELECT 'listening', score, total, NULL FROM listening_activity_runs
        WHERE user_id=$1 AND created_at >= $2 AND created_at < $3 AND completed=true
          AND total>0 AND score BETWEEN 0 AND total
          AND (activity<>2 OR speed_rate IS NOT NULL)
    """, uid, start, start + timedelta(days=7))
    scores = {key: [] for key in ('reading', 'listening', 'writing', 'speaking')}
    for row in rows:
        skill, raw = row['skill'], row['raw']
        # Objective practice uses the actual per-task accuracy from its score
        # and denominator, including short exercises. It is not an IELTS band.
        result = 100.0 * raw / row['total'] if raw is not None else row['band']
        if result is not None:
            scores[skill].append(float(result))
    return {
        'weekStart': start.date().isoformat(),
        **{key: {'count': len(values), 'value': practice_average(values),
                 'unit': 'percent' if key in ('reading', 'listening') else 'band'}
           for key, values in scores.items()},
    }


async def trends(con, uid):
    from .browser_optional import OptionalReads
    reads=OptionalReads()
    async def fetch(name,sql,*args):
        return await reads.read(name,lambda:con.fetch(sql,*args))
    today = datetime.now(TASHKENT).date()
    graded = {}
    since = datetime.now(ZoneInfo('UTC')) - timedelta(days=85)
    attempt_bands = {}
    for skill in ATTEMPT_TABLES:
        graded[skill] = await fetch(skill,f'''SELECT to_char(submitted_at AT TIME ZONE 'Asia/Tashkent','YYYY-MM-DD') AS day_key,
          sum(score)::int score,sum(total_questions)::int total,count(*)::int count
          FROM {skill}_attempts WHERE user_id=$1 AND status='completed' AND submitted_at>=$2
          AND score IS NOT NULL AND total_questions>0 GROUP BY day_key''', uid, since)
        attempt_bands[skill] = await reads.read(skill+'-attempt-bands', lambda:attempt_band_summary(con, uid, skill, today=today))
    practice = await reads.read('weekly-practice', lambda: weekly_practice(con, uid, today))
    general_reading = await reads.read('general-reading-practice', lambda: general_reading_summary(con, uid))
    bands = {}
    for skill, source in (('writing','writing_submission'),('speaking','speaking_attempt')):
        bands[skill] = await fetch(skill,"""SELECT to_char(created_at AT TIME ZONE 'Asia/Tashkent','YYYY-MM-DD') AS day_key,
          sum(overall_estimate)::float8 band,count(*)::int count FROM evaluations
          WHERE user_id=$1 AND source_type=$2 AND overall_estimate IS NOT NULL AND created_at>=$3 GROUP BY day_key""", uid, source, since)
    submitted = await fetch('submitted',"SELECT to_char(submitted_at AT TIME ZONE 'Asia/Tashkent','YYYY-MM-DD') AS day_key,count(*)::int count FROM writing_submissions WHERE user_id=$1 AND submitted_at>=$2 GROUP BY day_key", uid, since)
    where = "user_id=$1 AND status IN ('completed','timed_out') AND score IS NOT NULL AND completed_at>=$2"
    retention_days = await fetch('retention-days',f"SELECT to_char(completed_at AT TIME ZONE 'Asia/Tashkent','YYYY-MM-DD') AS day_key,count(*)::int count FROM retention_attempts WHERE {where} GROUP BY day_key", uid, since)
    aggregates = await fetch('retention-aggregates',f'SELECT level,count(*)::int attempts,count(DISTINCT retention_text_id)::int texts,max(score)::int best FROM retention_attempts WHERE {where} GROUP BY level', uid, since)
    recent = await fetch('retention-recent',f'SELECT level,score FROM (SELECT level,score,row_number() OVER (PARTITION BY level ORDER BY completed_at DESC,id DESC) rn FROM retention_attempts WHERE {where}) x WHERE rn<=5 ORDER BY level,rn DESC', uid, since)
    retention = []
    for level in ('A2','B1','B2','C1','C2'):
        a = next((r for r in (aggregates or []) if r['level']==level), None)
        scores = [r['score'] for r in (recent or []) if r['level']==level]
        retention.append({'level':level,'attempts':a['attempts'] if a else 0,'textsCompleted':a['texts'] if a else 0,'best':a['best'] if a else None,'recent':scores,'average':rounded(sum(scores)/len(scores)) if scores else None,'change':scores[-1]-scores[0] if len(scores)>1 else None})
    counts = {}
    for rows in (*graded.values(), submitted, retention_days):
        for r in rows or []:
            counts[r['day_key']] = counts.get(r['day_key'],0)+r['count']
    heatmap = [[{'day': (datetime.fromisoformat(w).date()+timedelta(days=d)).isoformat(), 'count': counts.get((datetime.fromisoformat(w).date()+timedelta(days=d)).isoformat(),0)} for d in range(7)] for w in weeks(today,12)]
    return {'weeklyPractice': practice, 'attemptBands': attempt_bands, 'generalReadingPractice': general_reading, **{k:series(v,today) if v is not None else None for k,v in graded.items()}, **{k:series(v,today,True) if v is not None else None for k,v in bands.items()}, 'heatmap':heatmap if all(v is not None for v in (*graded.values(),submitted,retention_days)) else None, 'retention':retention if aggregates is not None and recent is not None else None}
