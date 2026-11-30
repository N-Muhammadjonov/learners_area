-- Keep weekly reporting while allowing students to start public mocks on demand.
ALTER TABLE public.mock_attempts ADD COLUMN IF NOT EXISTS weekly_slot varchar(32);
CREATE INDEX IF NOT EXISTS mock_attempts_user_weekly_slot_idx
    ON public.mock_attempts (user_id, weekly_slot) WHERE weekly_slot IS NOT NULL;
DROP INDEX IF EXISTS public.mock_attempts_user_weekly_slot_uq;
