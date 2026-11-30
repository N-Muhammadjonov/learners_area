-- Restrict the service role while preserving the Mock speaking capture integration.
SET LOCAL lock_timeout TO '5s';
SET LOCAL search_path TO pg_catalog, public;

REVOKE TRUNCATE, REFERENCES, TRIGGER, MAINTAIN
    ON ALL TABLES IN SCHEMA public FROM service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
    REVOKE TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLES FROM service_role;

DO $verify$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        CROSS JOIN unnest(ARRAY['TRUNCATE', 'REFERENCES', 'TRIGGER', 'MAINTAIN']) AS p(privilege)
        WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
          AND has_table_privilege('service_role', c.oid, p.privilege)
    ) THEN
        RAISE EXCEPTION 'unexpected_effective_service_role_table_privilege';
    END IF;

    IF NOT has_table_privilege('service_role', 'public.mock_speaking_question_captures', 'SELECT')
       OR NOT has_table_privilege('service_role', 'public.mock_speaking_question_captures', 'INSERT') THEN
        RAISE EXCEPTION 'missing_mock_speaking_capture_privilege';
    END IF;
END;
$verify$;
