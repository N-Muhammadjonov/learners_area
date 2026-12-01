-- Preserve historical usages, including deployments with legacy orphan references.
-- All new and changed evaluation references must resolve to a real assessment.
ALTER TABLE public.vocabulary_usages
  ADD CONSTRAINT vocabulary_usages_evaluation_id_fkey
  FOREIGN KEY (evaluation_id) REFERENCES public.evaluations(id) ON DELETE SET NULL NOT VALID;
