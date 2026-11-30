SET LOCAL lock_timeout = '3s';
-- Roll out after the application transfer handlers use demote-then-promote.
CREATE UNIQUE INDEX users_single_active_owner_idx
    ON public.users ((true)) WHERE role='owner' AND account_status='active';

CREATE FUNCTION public.users_preserve_active_owner() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.users WHERE role='owner' AND account_status='active'
    ) THEN
        RAISE EXCEPTION 'active_owner_required' USING ERRCODE='check_violation';
    END IF;
    RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER users_keep_active_owner
    AFTER UPDATE OR DELETE ON public.users DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW WHEN (OLD.role='owner' AND OLD.account_status='active')
    EXECUTE FUNCTION public.users_preserve_active_owner();
REVOKE EXECUTE ON FUNCTION public.users_preserve_active_owner() FROM PUBLIC, anon, authenticated;
