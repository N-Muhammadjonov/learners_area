"""Shared access policy for published course lesson content."""

OPEN_STATES_SQL = "('available','assigned','in_progress')"
REVIEW_STATES_SQL = "('available','assigned','in_progress','completed')"


def published_lesson_access(lesson: str, user_id: str, role: str, *,
                            review: bool = False, check_state: bool = True) -> str:
    """Return a SQL predicate using only internal aliases and parameter references."""
    progress_join = f"""LEFT JOIN lesson_progress lesson_state ON lesson_state.lesson_id={lesson}.id
              AND lesson_state.user_id={user_id}::uuid""" if check_state else ""
    states = REVIEW_STATES_SQL if review else OPEN_STATES_SQL
    state_check = f"AND COALESCE(lesson_state.state,{lesson}.default_state) IN {states}" if check_state else ""
    return f"""(
        ({lesson}.publication_state='published' OR
         ({lesson}.publication_state='scheduled' AND {lesson}.publish_at<=NOW()))
        AND (
          {role}::text IN ('owner','admin')
          OR ({role}::text='teacher' AND {lesson}.created_by_user_id={user_id}::uuid)
          OR ({role}::text='student' AND EXISTS (
            SELECT 1 FROM units lesson_unit
            JOIN course_modules lesson_module ON lesson_module.id=lesson_unit.module_id
            JOIN enrollments lesson_enrollment ON lesson_enrollment.course_id=lesson_module.course_id
              AND lesson_enrollment.user_id={user_id}::uuid
            {progress_join}
            WHERE lesson_unit.id={lesson}.unit_id
              {state_check}
          ))
        ))"""


async def can_read_course_lesson(conn, user, lesson_id, *, review: bool = False) -> bool:
    return bool(await conn.fetchval(f"""SELECT EXISTS(
        SELECT 1 FROM lessons lesson WHERE lesson.id=$1
          AND {published_lesson_access('lesson', '$2', '$3', review=review)}
    )""", lesson_id, user['id'], user['role']))
