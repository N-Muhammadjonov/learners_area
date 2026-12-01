ALTER TABLE public.writing_submissions
  ADD COLUMN evaluation_claim_token uuid,
  ADD COLUMN evaluation_claim_expires_at timestamptz,
  ADD COLUMN evaluation_error text,
  ADD CONSTRAINT writing_submissions_evaluation_claim_pair_check
      CHECK ((evaluation_claim_token IS NULL) = (evaluation_claim_expires_at IS NULL));

ALTER TABLE public.speaking_attempts ADD COLUMN evaluation_error text;
