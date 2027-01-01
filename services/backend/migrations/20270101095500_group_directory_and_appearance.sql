-- Preserve existing memberships, links, messages and topic history.
ALTER TABLE public.live_groups
 ADD COLUMN IF NOT EXISTS discoverable boolean NOT NULL DEFAULT false,
 ADD COLUMN IF NOT EXISTS topic_mode boolean NOT NULL DEFAULT false,
 ADD COLUMN IF NOT EXISTS picture bytea CHECK (octet_length(picture) BETWEEN 1 AND 307200),
 ADD COLUMN IF NOT EXISTS picture_mime text CHECK (picture_mime IN ('image/jpeg','image/png')),
 ADD COLUMN IF NOT EXISTS picture_version integer NOT NULL DEFAULT 0;

UPDATE public.live_groups SET topic_mode=true WHERE cardinality(topics)>0;
CREATE INDEX IF NOT EXISTS live_groups_directory ON public.live_groups(updated DESC) WHERE discoverable;
