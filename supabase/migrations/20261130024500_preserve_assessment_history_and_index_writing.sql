ALTER TABLE public.writing_translation_answers
    DROP CONSTRAINT writing_translation_answers_sentence_id_fkey,
    ADD CONSTRAINT writing_translation_answers_sentence_id_fkey
        FOREIGN KEY (sentence_id) REFERENCES public.writing_translation_sentences(id) ON DELETE RESTRICT;

ALTER TABLE public.grammar_attempts
    DROP CONSTRAINT grammar_attempts_exercise_id_grammar_exercises_id_fk,
    ADD CONSTRAINT grammar_attempts_exercise_id_grammar_exercises_id_fk
        FOREIGN KEY (exercise_id) REFERENCES public.grammar_exercises(id) ON DELETE RESTRICT;

ALTER TABLE public.listening_answers
    DROP CONSTRAINT listening_answers_question_id_listening_questions_id_fk,
    ADD CONSTRAINT listening_answers_question_id_listening_questions_id_fk
        FOREIGN KEY (question_id) REFERENCES public.listening_questions(id) ON DELETE RESTRICT;

ALTER TABLE public.listening_mcq_sessions
    DROP CONSTRAINT listening_mcq_sessions_question_id_listening_questions_id_fk,
    ADD CONSTRAINT listening_mcq_sessions_question_id_listening_questions_id_fk
        FOREIGN KEY (question_id) REFERENCES public.listening_questions(id) ON DELETE RESTRICT;

ALTER TABLE public.lesson_block_responses
    DROP CONSTRAINT lesson_block_responses_block_id_lesson_blocks_id_fk,
    ADD CONSTRAINT lesson_block_responses_block_id_lesson_blocks_id_fk
        FOREIGN KEY (block_id) REFERENCES public.lesson_blocks(id) ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS writing_submissions_user_latest_idx
    ON public.writing_submissions (user_id, updated_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS writing_feedback_submission_latest_idx
    ON public.writing_feedback (submission_id, created_at DESC, id DESC);
