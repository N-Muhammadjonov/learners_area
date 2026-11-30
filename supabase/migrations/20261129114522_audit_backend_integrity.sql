SET LOCAL lock_timeout = '3s';
-- Missing lookups on established API and reconciliation paths.
CREATE INDEX IF NOT EXISTS reading_questions_passage_order_idx ON public.reading_questions(passage_id, "order", id);
CREATE INDEX IF NOT EXISTS reading_answers_attempt_lookup_idx ON public.reading_answers(attempt_id);
CREATE INDEX IF NOT EXISTS listening_answers_attempt_lookup_idx ON public.listening_answers(attempt_id);
CREATE INDEX IF NOT EXISTS enrollments_user_course_lookup_idx ON public.enrollments(user_id, course_id);
CREATE INDEX IF NOT EXISTS finance_journal_lines_entry_lookup_idx ON public.finance_journal_lines(entry_id);
CREATE INDEX IF NOT EXISTS finance_journal_entries_occurred_lookup_idx ON public.finance_journal_entries(occurred_at);
ALTER TABLE public.live_partner_blocks ADD CONSTRAINT live_partner_blocks_pkey
    PRIMARY KEY USING INDEX live_partner_blocks_pair_idx;

-- The HTTP application uses its own server-side database identity.
REVOKE TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
    REVOKE TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLES FROM anon, authenticated;

-- Private Telegram chat IDs equal the corresponding Telegram user ID.
ALTER TABLE public.telegram_contacts ADD CONSTRAINT telegram_contacts_private_destination
    CHECK (chat_id=telegram_user_id AND telegram_user_id ~ '^[1-9][0-9]{0,19}$');

-- Validate journal history before tightening the contract for future postings.
ALTER TABLE public.finance_journal_entries ADD CONSTRAINT finance_journal_entry_identity
    UNIQUE (id, transaction_id);
ALTER TABLE public.finance_journal_lines ADD CONSTRAINT finance_journal_line_entry_identity
    FOREIGN KEY (entry_id, transaction_id)
    REFERENCES public.finance_journal_entries(id, transaction_id) NOT VALID;
ALTER TABLE public.finance_journal_lines ADD CONSTRAINT finance_journal_currency_uzs
    CHECK (currency_code='UZS') NOT VALID;
ALTER TABLE public.finance_journal_lines VALIDATE CONSTRAINT finance_journal_line_entry_identity;
ALTER TABLE public.finance_journal_lines VALIDATE CONSTRAINT finance_journal_currency_uzs;

CREATE FUNCTION public.finance_journal_allow_complete_entry() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.finance_journal_lines WHERE entry_id=NEW.id) THEN
        RAISE EXCEPTION 'empty_journal_entry' USING ERRCODE='check_violation';
    END IF;
    RETURN NULL;
END;
$$;
CREATE CONSTRAINT TRIGGER finance_journal_entry_has_lines
    AFTER INSERT ON public.finance_journal_entries DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION public.finance_journal_allow_complete_entry();
REVOKE EXECUTE ON FUNCTION public.finance_journal_allow_complete_entry() FROM PUBLIC, anon, authenticated;
