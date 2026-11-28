-- Permit partial answers and the independently verified typing exercise without marking Writing complete.
ALTER TABLE public.study_plan_30_tasks
    DROP CONSTRAINT IF EXISTS study_plan_30_tasks_check1,
    ADD CONSTRAINT study_plan_30_tasks_check1 CHECK (
        completed_at IS NOT NULL OR proof IS NULL OR (
            kind = 'writing' AND source_key = 'typing:300'
            AND jsonb_typeof(proof) = 'object'
            AND (proof - 'answers' - 'typingCompleted') = '{}'::jsonb
            AND (NOT (proof ? 'answers') OR jsonb_typeof(proof->'answers') = 'object')
            AND (NOT (proof ? 'typingCompleted') OR jsonb_typeof(proof->'typingCompleted') = 'boolean')
        )
    );
