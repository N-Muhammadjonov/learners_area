-- Align the Travel card with the literal river/boat sense of "drift along".
-- Preserve vocabulary IDs, review history, scores, memberships and personal edits.
DO $correction$
DECLARE
  old_id uuid;
  unit_id uuid;
  corrected_key constant text := 'v2:772e40998f0c235a7ab434cf510b0c850f9ebc6e4145a04b1a4f1738088fc2c9';
BEGIN
  SELECT id INTO old_id FROM public.lexemes
  WHERE sense_key='v2:68d648eebeeedba7268ee37b39027a3d9a31e4a7b89b4064a95ea92ecfb33114'
    AND term='drift along' AND part_of_speech='phrasal verb'
    AND definition_en='To move or spend time without a fixed plan or much effort.'
    AND translation_uz='asta oqim bilan siljimoq'
    AND example_sentence='On the cruise, we could simply drift along and relax.'
    AND provenance='authored'
  FOR UPDATE;
  IF old_id IS NULL THEN RETURN; END IF;

  IF EXISTS(SELECT 1 FROM public.lexemes WHERE sense_key=corrected_key AND id<>old_id) THEN
    RAISE EXCEPTION 'The corrected drift along sense already exists; reconcile identities before applying this correction';
  END IF;

  INSERT INTO public.lexical_units(lemma,lemma_norm,part_of_speech,lexical_type,provenance)
  VALUES('drift along','drift along','verb phrase','phrase','authored')
  ON CONFLICT(language,lemma_norm,part_of_speech,lexical_type)
  DO UPDATE SET lemma=lexical_units.lemma RETURNING id INTO unit_id;

  INSERT INTO public.lexical_unit_forms(lexical_unit_id,form,form_norm,form_type)
  VALUES(unit_id,'drift along','drift along','lemma') ON CONFLICT DO NOTHING;

  UPDATE public.lexemes SET
    part_of_speech='verb phrase',
    definition_en='To move slowly with the flow of water, without actively steering or paddling.',
    translation_uz='suv oqimi bo‘ylab asta suzib bormoq',
    example_sentence='We stopped paddling and let the canoe drift along the river.',
    collocations='drift along the river; let the boat drift along; drift with the current',
    sense_key=corrected_key,lexical_unit_id=unit_id
  WHERE id=old_id;

  UPDATE public.user_vocabulary SET sense_key=corrected_key WHERE lexeme_id=old_id;
END
$correction$;
