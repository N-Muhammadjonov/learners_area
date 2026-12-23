from datetime import date, datetime, timezone
from uuid import uuid4

import pytest

from app.browser_trends import RECENT_BAND_LIMIT, attempt_band_summary, general_reading_summary


class AttemptConnection:
    def __init__(self, row, owner, skill):
        self.row = row
        self.owner = owner
        self.skill = skill

    async def fetchrow(self, sql, user_id, limit, first_week, next_week):
        assert f'FROM {self.skill}_attempts' in sql
        assert 'user_id=$1' in sql and "status='completed'" in sql
        assert 'total_questions=40' in sql
        assert 'DISTINCT ON' in sql and 'a.submitted_at, a.id' in sql
        assert 'JOIN mock_attempts m ON m.id=s.attempt_id' in sql
        assert 'm.user_id=$1' in sql and f"s.skill='{self.skill}'" in sql
        assert 's.band::float8 AS band' in sql and 'UNION ALL' in sql
        assert ('a.passage_id' if self.skill == 'reading' else 'a.test_id') in sql
        assert first_week.isoformat() == '2026-10-05T00:00:00+05:00'
        assert next_week.isoformat() == '2026-11-30T00:00:00+05:00'
        assert user_id == self.owner
        assert limit == RECENT_BAND_LIMIT
        return self.row


@pytest.mark.asyncio
@pytest.mark.parametrize(('skill', 'average'), [('reading', 7.06), ('listening', 7.41)])
async def test_band_average_uses_all_completed_full_scores_not_only_chart_points(skill, average):
    user_id = uuid4()
    submitted = datetime(2026, 11, 25, 21, tzinfo=timezone.utc)
    today = date(2026, 11, 26)
    mid_band = 7 if skill == 'reading' else 7.5
    row = {
        'completed': 22, 'accuracy': 78.4, 'band_counts': [[mid_band, 12], [9, 4], [0, 1]],
        'first_band': 0, 'recent_bands': [mid_band] * 8 + [9] * 4, 'recent_dates': [submitted] * 12,
        'weekly_dates': [date(2026, 11, 23)], 'weekly_accuracy': [80], 'weekly_attempts': [2],
        'band_weeks': [date(2026, 11, 23)] * 2, 'band_week_counts': [[0, 1], [mid_band, 1]],
    }
    result = await attempt_band_summary(AttemptConnection(row, user_id, skill), user_id, skill, today=today)
    weekly = result.pop('weekly')
    assert len(weekly) == 8
    assert weekly[0] == {'weekStart': '2026-10-05', 'value': None, 'count': 0}
    assert weekly[-1] == {'weekStart': '2026-11-23', 'value': 80, 'count': 2}
    band_weeks = result.pop('weeklyBand')
    assert band_weeks[0] == {'weekStart': '2026-10-05', 'value': None, 'count': 0}
    assert band_weeks[-1] == {'weekStart': '2026-11-23', 'value': 3.5 if skill == 'reading' else 3.75, 'count': 2}
    assert result == {
        'completed': 22, 'accuracy': 78.4, 'bandCount': 17,
        'averageBand': average, 'bestBand': 9, 'firstBand': 0,
        'recent': ([{'day': '2026-11-26', 'band': 7 if skill == 'reading' else 7.5}] * 8
                   + [{'day': '2026-11-26', 'band': 9}] * 4),
    }


@pytest.mark.asyncio
@pytest.mark.parametrize(('completed', 'accuracy'), [(0, None), (3, 0)])
async def test_empty_or_short_attempts_never_get_a_band(completed, accuracy):
    user_id = uuid4()
    row = {
        'completed': completed, 'accuracy': accuracy, 'band_counts': [],
        'first_band': None, 'recent_bands': [], 'recent_dates': [],
        'weekly_dates': [], 'weekly_accuracy': [], 'weekly_attempts': [],
        'band_weeks': [], 'band_week_counts': [],
    }
    result = await attempt_band_summary(
        AttemptConnection(row, user_id, 'reading'), user_id, 'reading', today=date(2026, 11, 26))
    assert all(point['count'] == 0 and point['value'] is None for point in result.pop('weekly'))
    assert all(point['count'] == 0 and point['value'] is None for point in result.pop('weeklyBand'))
    assert result == {
        'completed': completed, 'accuracy': accuracy, 'bandCount': 0,
        'averageBand': None, 'bestBand': None, 'firstBand': None, 'recent': [],
    }


@pytest.mark.asyncio
async def test_only_the_first_scored_attempt_per_passage_or_test_counts():
    import os

    import asyncpg

    try:
        connection = await asyncpg.connect('postgresql://coin_qa:coin_qa_local@127.0.0.1:55439/coin_qa')
    except OSError:
        if os.getenv('CI'):
            raise
        pytest.skip('Disposable PostgreSQL is unavailable')
    try:
        await connection.execute("""
            CREATE TEMP TABLE reading_attempts (
                id integer PRIMARY KEY, user_id integer, passage_id integer, status text,
                score integer, total_questions integer, submitted_at timestamptz
            );
            CREATE TEMP TABLE reading_assessments (attempt_id integer PRIMARY KEY, set_id integer);
            CREATE TEMP TABLE listening_attempts (
                id integer PRIMARY KEY, user_id integer, test_id integer, status text,
                score integer, total_questions integer, submitted_at timestamptz
            );
            CREATE TEMP TABLE mock_attempts (id integer PRIMARY KEY, user_id integer, mock_test_id integer);
            CREATE TEMP TABLE mock_section_submissions (
                id integer PRIMARY KEY, attempt_id integer, skill text, status text,
                raw_score integer, score_max integer, band float8, submitted_at timestamptz
            );
            CREATE TEMP TABLE general_reading_progress (
                user_id integer, passage_id integer, score integer, total integer, checked_at timestamptz
            );
            INSERT INTO general_reading_progress VALUES
                (1, 1, 8, 10, now()), (1, 2, 9, 10, now()), (1, 3, NULL, NULL, NULL),
                (2, 4, 0, 10, now());
            INSERT INTO reading_attempts VALUES
                (1, 1, 1, 'completed', 1, 10, '2026-09-01T10:00Z'),
                (2, 2, 1, 'completed', 10, 10, '2026-08-01T10:00Z');
            INSERT INTO reading_attempts
                SELECT n + 2, 1, 1, 'completed', 10, 10, '2026-11-24T10:00Z' FROM generate_series(1,9) n;
        """)
        today = date(2026, 11, 25)
        first = await attempt_band_summary(connection, 1, 'reading', today=today)
        assert first['completed'] == 1 and first['accuracy'] == 10
        assert first['weekly'][-1] == {'weekStart': '2026-11-23', 'count': 0, 'value': None}

        await connection.execute("""
            INSERT INTO reading_attempts
                SELECT n + 20, 1, n, 'completed', n, 10, '2026-11-24T10:00Z' FROM generate_series(2,10) n;
        """)
        passages = await attempt_band_summary(connection, 1, 'reading', today=today)
        assert passages['completed'] == 10 and passages['accuracy'] == 55
        assert passages['weekly'][-1] == {'weekStart': '2026-11-23', 'count': 9, 'value': 60}

        await connection.execute("""
            INSERT INTO reading_attempts VALUES
                (31, 1, 1, 'completed', 30, 40, '2026-11-24T10:00Z'),
                (32, 1, 1, 'completed', 40, 40, '2026-11-25T10:00Z'),
                (33, 1, 1, 'completed', 34, 40, '2026-11-25T10:00Z');
            INSERT INTO reading_assessments VALUES (31, 1), (32, 1), (33, 2);
            INSERT INTO listening_attempts VALUES
                (1, 1, 1, 'completed', 30, 40, '2026-11-23T10:00Z'),
                (2, 1, 1, 'completed', 40, 40, '2026-11-25T10:00Z'),
                (3, 1, 2, 'completed', 32, 40, '2026-11-24T10:00Z'),
                (4, 1, 2, 'in_progress', 40, 40, '2026-11-21T10:00Z');
        """)
        reading = await attempt_band_summary(connection, 1, 'reading', today=today)
        listening = await attempt_band_summary(connection, 1, 'listening', today=today)
        assert reading['completed'] == 12 and reading['bandCount'] == 2
        assert [point['band'] for point in reading['recent']] == [7, 7.5]
        assert listening['completed'] == 2 and listening['accuracy'] == 77.5
        assert listening['averageBand'] == 7.25
        assert listening['weekly'][-1] == {'weekStart': '2026-11-23', 'count': 2, 'value': 78}
        assert listening['weeklyBand'][-1] == {'weekStart': '2026-11-23', 'count': 2, 'value': 7.25}
        assert reading['weeklyBand'][-1] == {'weekStart': '2026-11-23', 'count': 2, 'value': 7.25}
        assert await general_reading_summary(connection, 1) == {'completed': 2, 'accuracy': 85}

        # The same mock counts only once per skill, even across repeated attempts.
        # Use the persisted mock band, not an Academic conversion of its raw score.
        await connection.execute("""
            INSERT INTO mock_attempts VALUES (1, 1, 101), (2, 1, 101), (3, 2, 101), (4, 1, 102), (5, 3, 103);
            INSERT INTO mock_section_submissions VALUES
                (101, 1, 'reading', 'auto_graded', 26, 40, 6, '2026-11-25T10:00Z'),
                (102, 1, 'listening', 'auto_graded', 29, 40, 6.5, '2026-11-25T09:00Z'),
                (103, 2, 'reading', 'auto_graded', 40, 40, 9, '2026-11-25T12:00Z'),
                (104, 2, 'listening', 'auto_graded', 40, 40, 9, '2026-11-25T11:00Z'),
                (105, 3, 'reading', 'auto_graded', 40, 40, 9, '2026-11-25T10:00Z'),
                (106, 4, 'reading', 'in_progress', 40, 40, 9, NULL),
                (107, 5, 'reading', 'auto_graded', 30, 40, 6, '2026-11-25T10:00Z'),
                (108, 5, 'listening', 'auto_graded', 29, 40, 6.5, '2026-11-25T09:00Z');
        """)
        reading = await attempt_band_summary(connection, 1, 'reading', today=today)
        listening = await attempt_band_summary(connection, 1, 'listening', today=today)
        assert reading['completed'] == 13 and reading['bandCount'] == 3
        assert reading['weeklyBand'][-1] == {'weekStart': '2026-11-23', 'count': 3, 'value': 6.83}
        assert listening['completed'] == 3 and listening['bandCount'] == 3
        assert listening['weeklyBand'][-1] == {'weekStart': '2026-11-23', 'count': 3, 'value': 7}
        for skill, band, accuracy in [('reading', 6, 75), ('listening', 6.5, 72.5)]:
            mock_only = await attempt_band_summary(connection, 3, skill, today=today)
            assert mock_only['completed'] == 1 and mock_only['bandCount'] == 1
            assert mock_only['accuracy'] == accuracy
            assert mock_only['averageBand'] == band
            assert mock_only['recent'][-1]['band'] == band
            assert mock_only['weeklyBand'][-1] == {'weekStart': '2026-11-23', 'count': 1, 'value': band}
    finally:
        await connection.close()


@pytest.mark.asyncio
async def test_weekly_practice_uses_tashkent_submission_week_without_mock_scores():
    from app.browser_trends import weekly_practice

    owner = uuid4()

    class Week:
        async def fetch(self, sql, uid, start, end):
            assert uid == owner
            assert start.isoformat() == '2026-12-28T00:00:00+05:00'
            assert end.isoformat() == '2027-01-04T00:00:00+05:00'
            assert 'mock_' not in sql
            assert 'DISTINCT ON (skill,id)' in sql
            assert 'total_questions=40' not in sql
            assert 'general_reading_progress' in sql
            assert 'listening_activity_runs' in sql
            assert 'activity<>2 OR speed_rate IS NOT NULL' in sql
            return [
                {'skill': 'reading', 'raw': 0, 'total': 10, 'band': None},
                {'skill': 'reading', 'raw': 8, 'total': 10, 'band': None},
                {'skill': 'reading', 'raw': 30, 'total': 40, 'band': None},
                {'skill': 'listening', 'raw': 3, 'total': 5, 'band': None},
                {'skill': 'writing', 'raw': None, 'total': None, 'band': 6.0},
                {'skill': 'writing', 'raw': None, 'total': None, 'band': 7.5},
                {'skill': 'speaking', 'raw': None, 'total': None, 'band': 0.0},
            ]

    week = await weekly_practice(Week(), owner, date(2027, 1, 3))
    assert week['weekStart'] == '2026-12-28'
    assert week['reading'] == {'count': 3, 'value': 51.7, 'unit': 'percent'}
    assert week['listening'] == {'count': 1, 'value': 60.0, 'unit': 'percent'}
    assert week['writing'] == {'count': 2, 'value': 6.8, 'unit':'band'}
    assert week['speaking'] == {'count': 1, 'value': 0.0, 'unit':'band'}


@pytest.mark.asyncio
async def test_weekly_practice_includes_real_short_objective_scores_and_resets_on_monday():
    """Exercise the actual query on the same isolated PostgreSQL CI fixture."""
    import os
    import asyncpg
    from app.browser_trends import weekly_practice
    try:
        con = await asyncpg.connect('postgresql://coin_qa:coin_qa_local@127.0.0.1:55439/coin_qa')
    except OSError:
        if os.getenv('CI'):
            raise
        pytest.skip('Disposable PostgreSQL is unavailable')
    try:
        await con.execute("""
            CREATE TEMP TABLE reading_attempts(id int,user_id int,status text,score int,total_questions int,submitted_at timestamptz);
            CREATE TEMP TABLE listening_attempts(id int,user_id int,status text,score int,total_questions int,submitted_at timestamptz);
            CREATE TEMP TABLE general_reading_progress(user_id int,score int,total int,checked_at timestamptz);
            CREATE TEMP TABLE listening_activity_runs(user_id int,activity int,speed_rate real,completed bool,score int,total int,created_at timestamptz);
            CREATE TEMP TABLE writing_submissions(id int,user_id int,submitted_at timestamptz);
            CREATE TEMP TABLE evaluations(source_id int,user_id int,overall_estimate float8,created_at timestamptz,source_type text,evaluation_type text);
            CREATE TEMP TABLE writing_feedback(submission_id int,teacher_id int,overall_band float8,created_at timestamptz);
            CREATE TEMP TABLE speaking_attempts(id int,user_id int,status text,submitted_at timestamptz);
            -- 2026-12-27 19:00 UTC is Monday midnight in Tashkent; previous week rows do not leak.
            INSERT INTO reading_attempts VALUES
                (1,1,'completed',10,10,'2026-12-27T18:59:59Z'),
                (2,1,'completed',0,10,'2026-12-27T19:00:00Z'),
                (3,1,'completed',30,40,'2026-12-28T08:00:00Z'),
                (4,1,'in_progress',10,10,'2026-12-28T08:00:00Z'),
                (5,1,'completed',11,10,'2026-12-28T08:00:00Z'),
                (6,2,'completed',10,10,'2026-12-28T08:00:00Z');
            INSERT INTO general_reading_progress VALUES
                (1,8,10,'2026-12-29T08:00:00Z'),
                (1,8,10,'2026-12-27T18:59:59Z'),
                (1,null,10,'2026-12-29T08:00:00Z');
            INSERT INTO listening_attempts VALUES
                (1,1,'completed',2,5,'2026-12-28T08:00:00Z');
            INSERT INTO listening_activity_runs VALUES
                (1,3,null,true,3,5,'2026-12-29T08:00:00Z'),
                (1,2,null,true,10,10,'2026-12-29T08:00:00Z'),
                (1,2,1.25,true,7,10,'2026-12-29T08:00:00Z'),
                (1,3,null,false,5,5,'2026-12-29T08:00:00Z');
            INSERT INTO writing_submissions VALUES(1,1,'2026-12-28T08:00:00Z');
            INSERT INTO evaluations VALUES
                (1,1,6.0,'2026-12-28T09:00:00Z','writing_submission','writing'),
                (1,1,6.5,'2026-12-29T09:00:00Z','writing_submission','writing');
            INSERT INTO writing_feedback VALUES(1,2,7.0,'2026-12-29T09:00:00Z');
            INSERT INTO speaking_attempts VALUES(1,1,'reviewed','2026-12-28T08:00:00Z');
            INSERT INTO evaluations VALUES(1,1,0,'2026-12-29T09:00:00Z','speaking_attempt','speaking');
        """)
        current = await weekly_practice(con, 1, date(2026,12,30))
        assert current == {
            'weekStart':'2026-12-28',
            'reading': {'count':3,'value':51.7,'unit':'percent'},
            'listening': {'count':3,'value':56.7,'unit':'percent'},
            'writing': {'count':1,'value':7.0,'unit':'band'},
            'speaking': {'count':1,'value':0.0,'unit':'band'},
        }
        previous = await weekly_practice(con, 1, date(2026,12,27))
        assert previous['reading'] == {'count':2,'value':90.0,'unit':'percent'}
        next_week = await weekly_practice(con, 1, date(2027,1,4))
        assert next_week['weekStart'] == '2027-01-04'
        assert all(next_week[skill]['value'] is None and next_week[skill]['count']==0
                   for skill in ('reading','listening','writing','speaking'))
    finally:
        await con.close()
