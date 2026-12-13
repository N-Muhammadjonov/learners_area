-- Bound learner history lookups and foreign-key checks by user_id.
CREATE INDEX IF NOT EXISTS activity_events_user_created_perf
    ON public.activity_events (user_id, created_at DESC);
