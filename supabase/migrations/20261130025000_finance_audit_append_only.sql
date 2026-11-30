CREATE FUNCTION public.finance_audit_append_only_guard() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $guard$
BEGIN
    -- Keep the event if the account FK detaches an erased actor.
    IF TG_OP = 'UPDATE' AND pg_trigger_depth() > 1
       AND OLD.actor_user_id IS NOT NULL AND NEW.actor_user_id IS NULL
       AND (to_jsonb(OLD) - 'actor_user_id') = (to_jsonb(NEW) - 'actor_user_id') THEN
        RETURN NEW;
    END IF;
    RAISE EXCEPTION 'finance_audit_is_append_only' USING ERRCODE = '55000';
END;
$guard$;
REVOKE EXECUTE ON FUNCTION public.finance_audit_append_only_guard() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER finance_audit_events_append_only
    BEFORE UPDATE OR DELETE ON public.finance_audit_events
    FOR EACH ROW EXECUTE FUNCTION public.finance_audit_append_only_guard();

CREATE TRIGGER finance_audit_events_prevent_truncate
    BEFORE TRUNCATE ON public.finance_audit_events
    FOR EACH STATEMENT EXECUTE FUNCTION public.finance_audit_append_only_guard();
