-- Per-topic state belongs to the membership and disappears when it is removed.
-- The existing seen value stays as the lower bound for previously read messages.
ALTER TABLE public.live_group_members
 ADD COLUMN IF NOT EXISTS topic_seen jsonb NOT NULL DEFAULT '{}'::jsonb,
 ADD COLUMN IF NOT EXISTS typing_topic text NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS live_group_topic_page
 ON public.live_group_messages (gid, topic, id DESC);
