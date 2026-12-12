-- Existing cycles are upgraded once by the authenticated sync operation.
-- Nullable so earlier applications continue to create readable plans.
ALTER TABLE public.study_plan_30_cycles
    ADD COLUMN IF NOT EXISTS repair_revision text;
