ALTER TABLE public.telegram_processed_updates
    ADD COLUMN completed_at timestamptz,
    ADD COLUMN lease_token uuid,
    ADD COLUMN lease_expires_at timestamptz;
UPDATE public.telegram_processed_updates SET completed_at=received_at;
ALTER TABLE public.telegram_processed_updates
    ALTER COLUMN completed_at SET DEFAULT now(),
    ADD CONSTRAINT telegram_processed_updates_lease_state CHECK (
        (completed_at IS NOT NULL AND lease_token IS NULL AND lease_expires_at IS NULL)
        OR (completed_at IS NULL AND lease_token IS NOT NULL AND lease_expires_at IS NOT NULL)
    );
