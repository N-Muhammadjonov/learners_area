-- A completed sequence is snapshotted under the cycle lock before a new one starts.
CREATE TABLE IF NOT EXISTS public.study_plan_30_archive (
    cycle_id uuid PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    archived_at timestamptz NOT NULL DEFAULT now(),
    cycle jsonb NOT NULL,
    tasks jsonb NOT NULL
);
ALTER TABLE public.study_plan_30_archive ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.study_plan_30_archive FROM PUBLIC;
DO $$
DECLARE audience text;
BEGIN
    FOREACH audience IN ARRAY ARRAY['anon','authenticated'] LOOP
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname=audience) THEN
            EXECUTE format('REVOKE ALL ON public.study_plan_30_archive FROM %I', audience);
        END IF;
    END LOOP;
END $$;
CREATE INDEX IF NOT EXISTS study_plan_30_archive_user ON public.study_plan_30_archive(user_id, archived_at DESC);

-- Per-day budgets allow past days to keep their original prices after regeneration.
ALTER TABLE public.study_plan_30_tasks ADD COLUMN IF NOT EXISTS day_budget smallint
    CHECK (day_budget BETWEEN 5 AND 600);
-- Opening or failing a new check must not erase a previously passed level.
ALTER TABLE public.study_plan_30_level_checks ADD COLUMN IF NOT EXISTS last_passed_level text
    CHECK (last_passed_level IN ('A0','A1','A2','B1','B2','C1','C2'));
