SET LOCAL lock_timeout = '3s';
ALTER TYPE public.role ADD VALUE IF NOT EXISTS 'branch_admin';

CREATE TABLE public.academy_branches (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
    slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(slug)<=64),
    created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.academy_branches ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.academy_branches FROM PUBLIC, anon, authenticated;

ALTER TABLE public.users ADD COLUMN academy_branch_id uuid REFERENCES public.academy_branches(id);
CREATE INDEX users_academy_branch_idx ON public.users(academy_branch_id, role)
    WHERE academy_branch_id IS NOT NULL;

ALTER TABLE public.finance_journal_entries
    ADD COLUMN academy_branch_id uuid REFERENCES public.academy_branches(id);
CREATE INDEX finance_journal_entries_branch_occurred_idx
    ON public.finance_journal_entries(academy_branch_id, occurred_at) WHERE academy_branch_id IS NOT NULL;

-- Historical entries keep the scope assigned at posting time. Centre-wide entries
-- and historical entries with unknown affiliation retain a NULL branch.
CREATE FUNCTION public.set_finance_journal_branch() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
    NEW.academy_branch_id := (
        SELECT u.academy_branch_id FROM public.users u
        WHERE u.id=NEW.student_user_id AND u.role='student'
    );
    RETURN NEW;
END;
$$;
CREATE TRIGGER finance_journal_branch_before_insert
    BEFORE INSERT ON public.finance_journal_entries
    FOR EACH ROW EXECUTE FUNCTION public.set_finance_journal_branch();
REVOKE EXECUTE ON FUNCTION public.set_finance_journal_branch() FROM PUBLIC, anon, authenticated;
