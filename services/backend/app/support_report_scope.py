"""Shared visibility predicate for the support report inbox and its actions."""

# Queries use r for problem_reports and bind the staff user ID and role first.
REPORT_SCOPE = """(
    $2::text IN ('owner', 'admin') OR ($2::text = 'teacher' AND (
        r.user_id = $1::uuid OR EXISTS (
            SELECT 1 FROM teacher_student_links link
            WHERE link.teacher_user_id = $1::uuid AND link.student_user_id = r.user_id
        )
    ))
)"""
