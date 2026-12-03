-- Ranking participation belongs to the account and survives study plan changes.
ALTER TABLE public.study_leaderboard_participants
    DROP CONSTRAINT IF EXISTS study_leaderboard_participants_user_id_fkey,
    ADD CONSTRAINT study_leaderboard_participants_user_id_fkey
        FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
