-- A claim is replaced when a learner checks a new answer. The former response can
-- finish at the provider, but only the current claim can update the attempt.
ALTER TABLE public.writing_translation_attempts
  ADD COLUMN answer_claim_token uuid,
  ADD COLUMN answer_claim_fingerprint text,
  ADD COLUMN answer_claim_expires_at timestamptz,
  ADD CONSTRAINT writing_translation_attempts_answer_claim_check CHECK (
    (answer_claim_token IS NULL AND answer_claim_fingerprint IS NULL AND answer_claim_expires_at IS NULL)
    OR (answer_claim_token IS NOT NULL AND answer_claim_fingerprint IS NOT NULL AND answer_claim_expires_at IS NOT NULL)
  );
