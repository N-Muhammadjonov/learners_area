-- Historical submissions keep their existing data and version link. A NULL
-- snapshot represents a legacy attempt, never an inference from current content.
ALTER TABLE public.writing_submissions
  ADD COLUMN prompt_snapshot jsonb,
  ADD COLUMN practice_draft_key text,
  ADD CONSTRAINT writing_submissions_prompt_snapshot_v1_check CHECK (
    prompt_snapshot IS NULL OR
    (jsonb_typeof(prompt_snapshot) = 'object' AND prompt_snapshot->'schema' = '1'::jsonb) IS TRUE
  ),
  ADD CONSTRAINT writing_submissions_practice_draft_snapshot_check CHECK (
    practice_draft_key IS NULL OR (prompt_snapshot IS NOT NULL AND practice_draft_key ~ '^[0-9a-f]{64}$')
  );

-- Only lifecycle-owned, frozen ordinary drafts claim a slot. Exam drafts and
-- all pre-existing attempts retain their independent identities.
CREATE UNIQUE INDEX writing_submissions_open_practice_revision_uq
  ON public.writing_submissions (user_id,prompt_id,practice_draft_key)
  WHERE status='draft' AND practice_draft_key IS NOT NULL;
