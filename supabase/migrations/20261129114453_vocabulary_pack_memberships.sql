SET LOCAL lock_timeout = '3s';
-- One learner-owned sense keeps one SRS history, even across multiple packs.
CREATE TABLE IF NOT EXISTS public.user_vocabulary_pack_memberships (
    vocabulary_id uuid NOT NULL REFERENCES public.user_vocabulary(id) ON DELETE CASCADE,
    pack_slug varchar(60) NOT NULL,
    folder_id uuid REFERENCES public.vocab_folders(id) ON DELETE SET NULL,
    PRIMARY KEY (vocabulary_id, pack_slug)
);

ALTER TABLE public.user_vocabulary_pack_memberships ENABLE ROW LEVEL SECURITY;

INSERT INTO public.user_vocabulary_pack_memberships(vocabulary_id, pack_slug, folder_id)
SELECT id, topic_pack, folder_id FROM public.user_vocabulary WHERE topic_pack IS NOT NULL
ON CONFLICT (vocabulary_id, pack_slug) DO NOTHING;
