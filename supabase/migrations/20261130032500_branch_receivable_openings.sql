-- Historical journal entries and already closed periods keep their posting scope.
CREATE UNIQUE INDEX finance_branch_receivable_opening_student_idx
    ON public.finance_audit_events (subject_id)
    WHERE action='branch_receivable_opened' AND subject_type='academy_branch_opening';
CREATE INDEX finance_branch_receivable_opening_branch_idx
    ON public.finance_audit_events ((detail->>'branchId'))
    WHERE action='branch_receivable_opened' AND subject_type='academy_branch_opening';
CREATE INDEX finance_journal_unassigned_student_idx
    ON public.finance_journal_entries (student_user_id)
    WHERE academy_branch_id IS NULL AND student_user_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.set_finance_journal_branch() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
    SELECT u.academy_branch_id INTO NEW.academy_branch_id
    FROM public.users u WHERE u.id=NEW.student_user_id AND u.role='student'
    FOR SHARE;
    PERFORM public.guard_academy_branch_finance_close(NEW.academy_branch_id,'period',
        coalesce(NEW.period_key,to_char(NEW.occurred_at AT TIME ZONE 'Asia/Tashkent','YYYY-MM')));
    RETURN NEW;
END
$$;

CREATE FUNCTION public.capture_branch_receivable_opening() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
    INSERT INTO public.finance_audit_events(action,subject_type,subject_id,amount_minor,detail)
    SELECT 'branch_receivable_opened','academy_branch_opening',NEW.id,
        coalesce(sum(CASE l.direction WHEN 'debit' THEN l.amount_minor ELSE -l.amount_minor END),0),
        jsonb_build_object('branchId',NEW.academy_branch_id,'source','assignment')
    FROM public.finance_journal_entries e
    JOIN public.finance_journal_lines l ON l.entry_id=e.id AND l.currency_code='UZS'
    JOIN public.finance_accounts a ON a.id=l.account_id AND a.code='accounts_receivable'
    WHERE e.student_user_id=NEW.id AND e.academy_branch_id IS NULL
    ON CONFLICT (subject_id) WHERE action='branch_receivable_opened'
        AND subject_type='academy_branch_opening' DO NOTHING;
    RETURN NEW;
END
$$;
CREATE TRIGGER academy_branch_receivable_opening
    AFTER UPDATE OF academy_branch_id ON public.users
    FOR EACH ROW WHEN (OLD.academy_branch_id IS NULL AND NEW.academy_branch_id IS NOT NULL AND NEW.role='student')
    EXECUTE FUNCTION public.capture_branch_receivable_opening();
REVOKE EXECUTE ON FUNCTION public.capture_branch_receivable_opening() FROM PUBLIC, anon, authenticated, service_role;

-- Recover openings for currently assigned students using only unassigned postings.
INSERT INTO public.finance_audit_events(action,subject_type,subject_id,amount_minor,detail)
SELECT 'branch_receivable_opened','academy_branch_opening',u.id,history.amount_minor,
    jsonb_build_object('branchId',u.academy_branch_id,'source','opening_at_migration')
FROM public.users u
CROSS JOIN LATERAL (
    SELECT coalesce(sum(CASE l.direction WHEN 'debit' THEN l.amount_minor ELSE -l.amount_minor END),0) amount_minor
    FROM public.finance_journal_entries e
    JOIN public.finance_journal_lines l ON l.entry_id=e.id AND l.currency_code='UZS'
    JOIN public.finance_accounts a ON a.id=l.account_id AND a.code='accounts_receivable'
    WHERE e.student_user_id=u.id AND e.academy_branch_id IS NULL
) history
WHERE u.role='student' AND u.academy_branch_id IS NOT NULL
ON CONFLICT (subject_id) WHERE action='branch_receivable_opened'
    AND subject_type='academy_branch_opening' DO NOTHING;
