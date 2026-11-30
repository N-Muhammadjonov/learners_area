from uuid import uuid4

import asyncpg
import pytest

from app.content_history import LearnerHistoryConflict, save_grammar_exercises
from app.course_lesson_access import can_read_course_lesson
from app.step25_content_version import version_hashes


def test_grammar_answer_and_listening_audio_are_part_of_semantic_hash():
    def semantic(module, kind, content):
        return version_hashes(module, kind, content)['semantic_hash']

    assert semantic('grammar', 'topic', {'exercises': [{'correctOption': 'A'}]}) != semantic(
        'grammar', 'topic', {'exercises': [{'correctOption': 'B'}]})
    assert semantic('listening', 'full_test', {'audioUrl': '/first'}) != semantic(
        'listening', 'full_test', {'audioUrl': '/second'})


@pytest.mark.asyncio
async def test_existing_grammar_attempt_keeps_its_original_exercise():
    try:
        conn = await asyncpg.connect('postgresql://coin_qa:coin_qa_local@127.0.0.1:55439/coin_qa')
    except OSError:
        pytest.skip('Disposable PostgreSQL is unavailable')
    try:
        await conn.execute('''CREATE TEMP TABLE grammar_exercises(
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(), topic_id uuid, "order" integer,
          prompt_text text, options jsonb, correct_option text, explanation text);
          CREATE TEMP TABLE grammar_attempts(exercise_id uuid REFERENCES grammar_exercises(id) ON DELETE CASCADE);''')
        topic = uuid4()
        exercises = [{'promptText': 'Choose a greeting.', 'options': ['Hello', 'Thanks'],
                      'correctOption': 'Hello', 'explanation': 'Hello is a greeting.'}]
        async with conn.transaction():
            await save_grammar_exercises(conn, topic, exercises)
        exercise = await conn.fetchval('SELECT id FROM grammar_exercises')
        await conn.execute('INSERT INTO grammar_attempts VALUES ($1)', exercise)
        async with conn.transaction():
            await save_grammar_exercises(conn, topic, exercises)
        edited = [{**exercises[0], 'correctOption': 'Thanks'}]
        with pytest.raises(LearnerHistoryConflict):
            async with conn.transaction():
                await save_grammar_exercises(conn, topic, edited)
        assert await conn.fetchval('SELECT exercise_id FROM grammar_attempts') == exercise
        assert await conn.fetchval('SELECT correct_option FROM grammar_exercises WHERE id=$1', exercise) == 'Hello'
    finally:
        await conn.close()


@pytest.mark.asyncio
async def test_published_lesson_access_uses_enrollment_and_current_state():
    try:
        conn = await asyncpg.connect('postgresql://coin_qa:coin_qa_local@127.0.0.1:55439/coin_qa')
    except OSError:
        pytest.skip('Disposable PostgreSQL is unavailable')
    try:
        await conn.execute('''CREATE TEMP TABLE units(id uuid, module_id uuid);
          CREATE TEMP TABLE course_modules(id uuid, course_id uuid);
          CREATE TEMP TABLE enrollments(user_id uuid, course_id uuid);
          CREATE TEMP TABLE lesson_progress(lesson_id uuid, user_id uuid, state text);
          CREATE TEMP TABLE lessons(id uuid, unit_id uuid, default_state text, publication_state text,
                                    publish_at timestamptz, created_by_user_id uuid);''')
        course, module, unit, lesson, author, student = (uuid4() for _ in range(6))
        await conn.execute('INSERT INTO course_modules VALUES ($1,$2)', module, course)
        await conn.execute('INSERT INTO units VALUES ($1,$2)', unit, module)
        await conn.execute("INSERT INTO lessons VALUES ($1,$2,'locked','published',NULL,$3)", lesson, unit, author)
        await conn.execute('INSERT INTO enrollments VALUES ($1,$2)', student, course)
        assert await can_read_course_lesson(conn, {'id': author, 'role': 'teacher'}, lesson)
        await conn.execute("INSERT INTO lesson_progress VALUES ($1,$2,'assigned')", lesson, student)
        assert await can_read_course_lesson(conn, {'id': student, 'role': 'student'}, lesson)
        await conn.execute("UPDATE lesson_progress SET state='in_progress'")
        assert await can_read_course_lesson(conn, {'id': student, 'role': 'student'}, lesson)
    finally:
        await conn.close()
