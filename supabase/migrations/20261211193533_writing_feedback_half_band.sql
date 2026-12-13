-- Enforce IELTS half bands on new feedback while preserving historical rows.
DO $$
BEGIN
    ALTER TABLE public.writing_feedback
        ADD CONSTRAINT writing_feedback_half_bands CHECK (
            (overall_band BETWEEN 0 AND 9 AND overall_band * 2 = trunc(overall_band * 2))
            AND (task_response_band BETWEEN 0 AND 9 AND task_response_band * 2 = trunc(task_response_band * 2))
            AND (coherence_band BETWEEN 0 AND 9 AND coherence_band * 2 = trunc(coherence_band * 2))
            AND (lexical_band BETWEEN 0 AND 9 AND lexical_band * 2 = trunc(lexical_band * 2))
            AND (grammar_band BETWEEN 0 AND 9 AND grammar_band * 2 = trunc(grammar_band * 2))
        ) NOT VALID;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END;
$$;
