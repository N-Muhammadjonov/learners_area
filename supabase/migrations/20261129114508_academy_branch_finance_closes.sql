SET LOCAL lock_timeout = '3s';
-- Keep branch closing separate from the existing centre-wide reporting controls.
CREATE TABLE public.academy_branch_finance_closes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    branch_id uuid NOT NULL REFERENCES public.academy_branches(id) ON DELETE RESTRICT,
    kind text NOT NULL CHECK (kind IN ('cash_day','period')),
    scope_key text NOT NULL,
    opening_minor bigint,
    expected_minor bigint,
    counted_minor bigint,
    closed_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
    closed_at timestamptz NOT NULL DEFAULT now(),
    reason text,
    UNIQUE (branch_id,kind,scope_key),
    CHECK ((kind='cash_day' AND scope_key ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
            AND opening_minor IS NOT NULL AND opening_minor>=0
            AND expected_minor IS NOT NULL AND counted_minor IS NOT NULL AND counted_minor>=0)
        OR (kind='period' AND scope_key ~ '^[0-9]{4}-[0-9]{2}$'
            AND opening_minor IS NULL AND expected_minor IS NULL AND counted_minor IS NULL))
);
ALTER TABLE public.academy_branch_finance_closes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.academy_branch_finance_closes FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.academy_branch_finance_lock_id(branch uuid, kind text, scope_key text) RETURNS bigint
LANGUAGE sql IMMUTABLE STRICT SET search_path=pg_catalog AS $$
    SELECT hashtextextended('academy-branch-finance:'||branch::text||':'||kind||':'||scope_key,0);
$$;

CREATE FUNCTION public.guard_academy_branch_finance_close(branch uuid, entry_kind text, entry_scope text) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
    IF branch IS NULL OR entry_scope IS NULL THEN RETURN; END IF;
    PERFORM pg_advisory_xact_lock_shared(public.academy_branch_finance_lock_id(branch,entry_kind,entry_scope));
    IF EXISTS (SELECT 1 FROM public.academy_branch_finance_closes
        WHERE branch_id=branch AND kind=entry_kind AND scope_key=entry_scope) THEN
        RAISE EXCEPTION 'branch_finance_closed' USING ERRCODE='check_violation', CONSTRAINT='academy_branch_finance_closed';
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_finance_journal_branch() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
    NEW.academy_branch_id := (
        SELECT u.academy_branch_id FROM public.users u
        WHERE u.id=NEW.student_user_id AND u.role='student'
    );
    PERFORM public.guard_academy_branch_finance_close(NEW.academy_branch_id,'period',
        coalesce(NEW.period_key,to_char(NEW.occurred_at AT TIME ZONE 'Asia/Tashkent','YYYY-MM')));
    RETURN NEW;
END;
$$;

CREATE FUNCTION public.guard_academy_branch_cash_line() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE
    branch uuid;
    day_key text;
BEGIN
    IF EXISTS (SELECT 1 FROM public.finance_accounts WHERE id=NEW.account_id AND code='cash_on_hand') THEN
        SELECT e.academy_branch_id,to_char(e.occurred_at AT TIME ZONE 'Asia/Tashkent','YYYY-MM-DD')
        INTO branch,day_key FROM public.finance_journal_entries e WHERE e.id=NEW.entry_id;
        PERFORM public.guard_academy_branch_finance_close(branch,'cash_day',day_key);
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER finance_journal_branch_cash_before_insert BEFORE INSERT ON public.finance_journal_lines
    FOR EACH ROW EXECUTE FUNCTION public.guard_academy_branch_cash_line();
REVOKE EXECUTE ON FUNCTION public.guard_academy_branch_finance_close(uuid,text,text),
    public.guard_academy_branch_cash_line(),public.academy_branch_finance_lock_id(uuid,text,text)
    FROM PUBLIC, anon, authenticated;
