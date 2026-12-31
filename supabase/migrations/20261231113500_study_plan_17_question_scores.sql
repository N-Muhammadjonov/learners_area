-- The placement test has 15 core items and two additional scored questions.
-- Keep previous results and allow the full range in the same atomic change.
ALTER TABLE public.study_plan_30_level_checks
    DROP CONSTRAINT study_plan_30_level_checks_correct_check,
    ADD CONSTRAINT study_plan_30_level_checks_correct_check CHECK (correct BETWEEN 0 AND 17);
