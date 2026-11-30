SET LOCAL lock_timeout = '3s';
-- Preserve historical requests and retire older duplicates before adding the invariant.
WITH ranked AS (
  SELECT id, row_number() OVER(PARTITION BY user_id ORDER BY created_at DESC,id DESC) AS position
  FROM public.access_requests WHERE status='pending'
)
UPDATE public.access_requests r
SET status='rejected',decided_at=now(),decision_note='Superseded by a newer pending request'
FROM ranked WHERE r.id=ranked.id AND ranked.position>1;

CREATE UNIQUE INDEX IF NOT EXISTS access_requests_one_pending_per_user_idx
  ON public.access_requests(user_id) WHERE status='pending';
