SET LOCAL lock_timeout = '5s';

ALTER TABLE public.mock_grading_revisions
    ADD COLUMN is_current boolean NOT NULL DEFAULT false;

-- Keep the same head that staff saw in the queue before this migration.
-- Older branches, including published results and their attribution, remain intact.
WITH heads AS (
    SELECT DISTINCT ON (attempt_id, section) id
    FROM public.mock_grading_revisions
    WHERE status <> 'superseded'
    ORDER BY attempt_id, section, created_at DESC, id DESC
)
UPDATE public.mock_grading_revisions r
SET is_current = true
FROM heads
WHERE r.id = heads.id;

ALTER TABLE public.mock_grading_revisions ALTER COLUMN is_current SET DEFAULT true;
CREATE UNIQUE INDEX mock_grading_revisions_current_uq
    ON public.mock_grading_revisions (attempt_id, section)
    WHERE is_current AND status <> 'superseded';

ALTER TABLE public.mock_grading_batches
    ADD COLUMN export_request_id uuid,
    ADD COLUMN export_request_fingerprint varchar(64),
    DROP CONSTRAINT mock_grading_batches_status_chk,
    ADD CONSTRAINT mock_grading_batches_status_chk CHECK (status IN (
        'awaiting_export', 'exported', 'imported_draft', 'needs_review',
        'approved', 'partially_published', 'published', 'retryable_failure'
    ));

CREATE INDEX mock_grading_batches_export_request_idx
    ON public.mock_grading_batches (created_by, export_request_id)
    WHERE export_request_id IS NOT NULL;
