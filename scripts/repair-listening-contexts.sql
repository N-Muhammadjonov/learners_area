-- Optional content repair for the reviewed Test 21, 27 and 32 editions.
-- Run as one transaction against the imported corpus. A changed or incomplete
-- edition aborts the entire patch. No saved vocabulary or prior results change.
DO $fix$
DECLARE
  item record;
  current_row public.lexical_occurrences%ROWTYPE;
  new_key constant text := 'v2:9a69ba10a9d3a8843f200da7a574519d3b42600e2f435882755274f88b636276';
  new_sense uuid;
  new_unit uuid;
BEGIN
  FOR item IN
    SELECT * FROM (VALUES
      ('1ca0a915-2e98-4d05-8acb-214f32d65b5c'::uuid, 'b3ed5eab-7c06-495b-9659-07232483e431'::uuid, 4,
       'phenomenal expansion', 1802, 1822, 'ea86223756edfe458696971d341321e4',
       '92244a11-2f3e-455f-b8db-47e183004164'::uuid, '9cc1b857-1bbf-4f6d-a10b-3617ff68ecba'::uuid,
       '3afbd2e5-ab28-4393-b80b-c53e88b4d24e'::uuid, 'v2:3348c07a724ec95a0aca915435519d221730e9569fb7445321857d484b96310a'),
      ('4968a7af-5eb9-4c6b-adb3-28d3de39d4c1'::uuid, 'b3ed5eab-7c06-495b-9659-07232483e431'::uuid, 4,
       'distorted understanding', 2779, 2802, 'b61d7522e9e29108c1d2e5727ea044d8',
       'acafead5-139c-450b-a49a-5d3b5bf4898c'::uuid, 'f2a45962-0a8b-4108-a3cd-8896e34c094e'::uuid,
       '032bf9d8-e6f8-4605-8f14-251e9fc10002'::uuid, 'v2:7659fc82d6df02ae933c95e9cade74ec3126364279bb05792866cb67458a0a6b'),
      ('ed6a5acd-ea46-4bd2-a564-b2c6d7be5ab4'::uuid, '7f56012f-1967-416b-9a21-03b69883318f'::uuid, 3,
       'technical side of things', 3222, 3246, 'ebcd0476ed571a789e19f1018fdb6b9e',
       '34a68043-a76c-4297-9825-877e26e518f4'::uuid, '977fea19-6ec7-45eb-aea6-726bd7c1023f'::uuid,
       '9584f0ba-c254-4547-9e03-399519d1b76a'::uuid, 'v2:5cdb962882ab500cbf6523de4e220a982f12152af49fdff89d12586800ab3d78'),
      ('de47c960-49b6-4c7f-b846-e40ece80d989'::uuid, 'a5f6a0f9-de6f-4872-a6a1-3d0fe6a41f1e'::uuid, 2,
       'switched off', 1771, 1783, 'eed0cf45b78010245f238ce8e01e9c4e',
       '4ca56648-bc1d-4cd3-a4eb-dc6d193cc0df'::uuid, 'c173f33e-ac09-4b37-a967-bd11f06f21e1'::uuid,
       'd22dd92b-d319-46e2-b3f1-a6a8b0c963d7'::uuid, 'v2:ba5bbf5927d71963921b2f0e03bc3ae7bd1d5c5a4293d448829dfe1a9e96b0a5')
    ) AS expected(oid, test_id, section_no, surface, first_char, last_char,
                  context_digest, old_unit, old_sense, sense_unit, old_key)
    ORDER BY oid
  LOOP
    SELECT * INTO STRICT current_row FROM public.lexical_occurrences
    WHERE id=item.oid AND listening_test_id=item.test_id AND source_type='listening'
      AND section_number=item.section_no AND segment_key='s'||item.section_no
      AND resolution_status='resolved' AND surface_form=item.surface
      AND start_char=item.first_char AND end_char=item.last_char
      AND md5(sentence_text)=item.context_digest
    FOR UPDATE;

    PERFORM 1 FROM public.lexemes WHERE id=item.old_sense AND term=item.surface
      AND lexical_unit_id=item.sense_unit AND sense_key=item.old_key FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Reviewed sense changed for %',item.oid; END IF;
    new_sense := item.old_sense;
    new_unit := item.sense_unit;
    IF item.surface='switched off' THEN
      new_unit := item.old_unit;
      PERFORM 1 FROM public.lexical_units WHERE id=new_unit AND lemma='switch off'
        AND language='en' AND lexical_type='phrasal_verb' FOR SHARE;
      IF NOT FOUND THEN RAISE EXCEPTION 'Reviewed lemma changed'; END IF;
      INSERT INTO public.lexemes(term,part_of_speech,definition_en,translation_uz,
                                  example_sentence,sense_key,lexical_unit_id,provenance)
      VALUES('switch off','phrasal verb','In this instruction, a device must be turned off.',
             'o‘chirilishi kerak','Mobile phones must be switched off at night.',
             new_key,new_unit,'authored')
      ON CONFLICT (sense_key) DO NOTHING;
      SELECT id INTO STRICT new_sense FROM public.lexemes WHERE sense_key=new_key
        AND term='switch off' AND part_of_speech='phrasal verb' AND lexical_unit_id=new_unit
        AND definition_en='In this instruction, a device must be turned off.'
        AND translation_uz='o‘chirilishi kerak' FOR SHARE;
    END IF;
    IF current_row.lexeme_id=new_sense AND current_row.lexical_unit_id=new_unit THEN
      CONTINUE;
    END IF;
    IF current_row.lexeme_id IS DISTINCT FROM item.old_sense OR
       current_row.lexical_unit_id IS DISTINCT FROM item.old_unit THEN
      RAISE EXCEPTION 'Unreviewed binding for %',item.oid;
    END IF;
    UPDATE public.lexical_occurrences
      SET lexeme_id=new_sense, lexical_unit_id=new_unit, resolution_source='context_editorial'
      WHERE id=item.oid;
  END LOOP;
END
$fix$;
