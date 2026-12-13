"""Vocabulary batch saving, maintaining user locking, canonical senses and dedup.
Source: lib/services/vocabulary/engine.ts addVocabularyBatch / dedupe.ts.
"""
from __future__ import annotations
import hashlib,json,re,unicodedata


from .js_text import collapse,trim,slice as js_slice

def fold(s):return re.sub('[\u2018\u2019\u02bc\u02bb`´′]',"'",str(s))
def normalize_term(s):return trim(re.sub(r'^(a|an|the)\s+','',trim(collapse(fold(s.lower())))))
def normalize_pos(s):
    raw=re.sub(r'^\((.*)\)$',r'\1',trim(unicodedata.normalize('NFKC',s or '').lower())).removesuffix('.')
    aliases={'n':'noun','v':'verb','adj':'adjective','adv':'adverb','phr':'phrase','prep':'preposition','n.phrase':'noun phrase','v.phrase':'verb phrase'}
    return aliases.get(raw,collapse(raw))
def normalize_meaning(s):return trim(re.sub(r'\.$','',trim(collapse(unicodedata.normalize('NFKC',s or '').lower()))))
def legacy_sense_key(item):
    raw=trim((item.get('partOfSpeech') or '').lower());pos=None
    for pattern,value in [('n|noun','noun'),('v|verb','verb'),('adj|adjective','adjective'),('adv|adverb','adverb'),('phr|phrase|idiom|expression','phrase'),('prep|preposition','preposition')]:
        if re.match('^('+pattern+')',raw):pos=value;break
    if pos is None:pos=re.sub('[^a-z]+','',raw)[:20]
    meaning=re.split(r'[;,.(\n]',(item.get('definitionEn') or '').lower())[0]
    return js_slice('|'.join(part for part in [normalize_term(item['term']),pos,meaning] if part),0,200)
def sense_key(item):
    parts=[normalize_term(item['term']),normalize_pos(item.get('partOfSpeech')),normalize_meaning(item.get('definitionEn'))]
    return 'v2:'+hashlib.sha256(json.dumps(parts,ensure_ascii=False,separators=(',',':')).encode()).hexdigest()

def _can_file_existing(source_type, move_existing):
    return source_type in ('video', 'speaking', 'article') or (source_type == 'listening' and move_existing)


async def _save_many(con, user_id, entries, folder_id, topic_pack, source_type, source_id, move_existing):
    """Resolve and save an ordered batch under the caller's user lock."""
    canonical = [str(item['canonicalLexemeId']) for item in entries if item.get('canonicalLexemeId')]
    keyed = {sense_key(item): item for item in entries if not item.get('canonicalLexemeId')}
    records = await con.fetch("""SELECT id, term, part_of_speech, sense_key, lexical_unit_id, provenance
        FROM lexemes WHERE id=ANY(ARRAY(SELECT value::uuid FROM jsonb_array_elements_text($1::jsonb))) OR sense_key=ANY(ARRAY(SELECT value::text FROM jsonb_array_elements_text($2::jsonb)))""",
        json.dumps(canonical), json.dumps(list(keyed)))
    by_id = {str(row['id']): row for row in records}
    if any(key not in by_id for key in canonical):
        return None
    resolved = {row['sense_key']: row for row in records}
    missing = {key: item for key, item in keyed.items() if key not in resolved}
    if missing:
        # Some curated senses still have historical keys. Match the same three
        # fields as the single-word path, in one pass through the catalogue.
        legacy = await con.fetch("""SELECT DISTINCT ON (input.key) input.key, l.id, l.term,
            l.part_of_speech, l.sense_key, l.lexical_unit_id, l.provenance
            FROM jsonb_to_recordset($1::jsonb) AS input(key text,term text,pos text,meaning text)
            JOIN lexemes l ON lower(l.term)=input.term
             AND lower(coalesce(l.part_of_speech,''))=input.pos AND lower(l.definition_en)=input.meaning
            ORDER BY input.key,l.id""",
            json.dumps([dict(key=key, term=normalize_term(i['term']),pos=normalize_pos(i.get('partOfSpeech')),
                             meaning=i['definitionEn'].lower()) for key,i in missing.items()]))
        resolved.update((r['key'],r) for r in legacy)

    keys = [by_id[str(i['canonicalLexemeId'])]['sense_key'] if i.get('canonicalLexemeId')
            else sense_key(i) for i in entries]
    existing = await con.fetch("""SELECT id,lexeme_id,sense_key FROM user_vocabulary
        WHERE user_id=$1 AND (lexeme_id=ANY(ARRAY(SELECT value::uuid FROM jsonb_array_elements_text($2::jsonb))) OR sense_key=ANY(ARRAY(SELECT value::text FROM jsonb_array_elements_text($3::jsonb))))
        ORDER BY id""", user_id, json.dumps([str(r['id']) for r in resolved.values()]), json.dumps(keys))
    known = {r['lexeme_id']: str(r['id']) for r in existing}
    saved_keys = {r['sense_key']: str(r['id']) for r in existing}
    new = [dict(key=key, term=normalize_term(item['term']), pos=item.get('partOfSpeech'),
                meaning=item['definitionEn'], translation=item.get('translationUz'),
                example=item.get('exampleSentence'), collocations=item.get('collocations'),
                translations=[t.strip() for t in item.get('acceptedTranslations', [])
                              if isinstance(t, str) and t.strip()][:4],
                authored=bool(item.get('authored')))
           for key,item in missing.items() if key not in resolved and key not in saved_keys]
    if new:
        # Fixed write order also prevents different users saving reversed lists
        # from deadlocking on the same global keys.
        created = await con.fetch("""INSERT INTO lexemes(term,part_of_speech,definition_en,translation_uz,
            example_sentence,collocations,accepted_translations,sense_key,provenance,verification_status)
            SELECT term,pos,meaning,translation,example,collocations,translations,key,
              CASE WHEN authored THEN 'authored' ELSE 'user_provided' END,
              CASE WHEN authored THEN 'verified' ELSE 'unverified' END
            FROM jsonb_to_recordset($1::jsonb) AS i(term text,pos text,meaning text,translation text,
              example text,collocations text,translations jsonb,key text,authored boolean)
            ORDER BY key ON CONFLICT(sense_key) DO UPDATE SET sense_key=excluded.sense_key
            RETURNING id,term,part_of_speech,sense_key,lexical_unit_id,provenance""",json.dumps(new))
        resolved.update((r['sense_key'],r) for r in created)

    to_save = {}
    moves = set()
    for key,item in zip(keys,entries):
        row = resolved.get(key)
        entry = (known.get(row['id']) if row else None) or saved_keys.get(key)
        if entry:
            moves.add(entry)
            saved_keys[key] = entry
        else:
            to_save.setdefault(row['id'], (key, item))
    moved = 0
    if moves and folder_id and _can_file_existing(source_type, move_existing):
        changed = await con.fetch("""UPDATE user_vocabulary SET folder_id=$3
            WHERE user_id=$1 AND id=ANY(ARRAY(SELECT value::uuid FROM jsonb_array_elements_text($2::jsonb))) AND
              (folder_id IS NULL OR ($4 AND folder_id IS DISTINCT FROM $3)) RETURNING id""",
            user_id, json.dumps(sorted(moves)), folder_id, move_existing)
        moved = len(changed)
    units = []
    for lexeme_id, (key, item) in to_save.items():
        row = resolved[key]
        if not row['lexical_unit_id']:
            units.append(dict(id=str(lexeme_id), lemma=row['term'].strip()[:120],
                              norm=normalize_term(row['term'])[:120],pos=normalize_pos(row['part_of_speech'])[:30],
                              kind='phrase' if ' ' in row['term'] else 'word',
                              origin=row['provenance'] or 'user_provided'))
    if units:
        await con.execute("""WITH input AS (
            SELECT * FROM jsonb_to_recordset($1::jsonb) AS i(id uuid,lemma text,norm text,
                pos text,kind text,origin text)
          ), units AS (
            INSERT INTO lexical_units(lemma,lemma_norm,part_of_speech,lexical_type,provenance)
            SELECT DISTINCT ON (norm,pos,kind) lemma,norm,pos,kind,origin FROM input
            ORDER BY norm,pos,kind,id
            ON CONFLICT(language,lemma_norm,part_of_speech,lexical_type)
            DO UPDATE SET lemma=lexical_units.lemma
            RETURNING id,lemma,lemma_norm,part_of_speech,lexical_type
          ), forms AS (
            INSERT INTO lexical_unit_forms(lexical_unit_id,form,form_norm,form_type)
            SELECT id,lemma,lemma_norm,'lemma' FROM units ON CONFLICT DO NOTHING
          )
          UPDATE lexemes l SET lexical_unit_id=u.id FROM units u JOIN input i
          ON (i.norm,i.pos,i.kind)=(u.lemma_norm,u.part_of_speech,u.lexical_type)
          WHERE l.id=i.id AND l.lexical_unit_id IS NULL""",json.dumps(units))
    if to_save:
        new_rows = [dict(id=str(ident),key=key,snapshot=item.get('sourceSnapshot') or None)
                    for ident,(key,item) in to_save.items()]
        inserted = await con.fetch("""INSERT INTO user_vocabulary(user_id,lexeme_id,sense_key,
            folder_id,topic_pack,source_type,source_id,source_snapshot,mastery,next_review_at)
            SELECT $1,i.id,i.key,$2,$3,$4,$5,i.snapshot,'new',now()
            FROM jsonb_to_recordset($6::jsonb) AS i(id uuid,key text,snapshot jsonb)
            RETURNING id,lexeme_id""",user_id,folder_id,topic_pack,source_type,source_id,json.dumps(new_rows))
        known.update((r['lexeme_id'],str(r['id'])) for r in inserted)
    ids = [saved_keys[key] if key in saved_keys else known[resolved[key]['id']] for key in keys]
    return len(to_save),moved,ids


async def add_batch(con,user_id,items,*,topic_pack=None,source_type='manual',source_id=None,folder_id=None,move_existing=False):
    """Called inside a transaction. Returns original engine result shape."""
    await con.fetchrow('SELECT id FROM users WHERE id=$1 FOR UPDATE',user_id)
    if folder_id:
        if not await con.fetchval('SELECT id FROM vocab_folders WHERE id=$1 AND user_id=$2',folder_id,user_id):
            return {'ok':False,'error':'folder_not_found'}
    if not folder_id and source_type=='video':
        title=await con.fetchval("""SELECT title FROM video_lessons WHERE id=$1
          AND (publication_state='published' OR (publication_state='scheduled' AND publish_at<=NOW()))""",source_id)
        if not title:return {'ok':False,'error':'source_not_found'}
        folder_id=await con.fetchval('''INSERT INTO vocab_folders(user_id,name) VALUES($1,$2)
           ON CONFLICT(user_id,name) DO UPDATE SET name=excluded.name RETURNING id''',user_id,'TED : '+title)
    if not folder_id and source_type in ('reading','listening','retention'):
        name=source_type.capitalize()
        if source_type == 'reading':
            # Obtain the canonical passage title on the server. No client-side
            # folder name is trusted, and existing named folders are reused.
            title=await con.fetchval('SELECT title FROM reading_passages WHERE id=$1',source_id)
            if not title:
                title=await con.fetchval('''SELECT p.title FROM reading_attempts a
                    JOIN reading_passages p ON p.id=a.passage_id
                    WHERE a.id=$1 AND a.user_id=$2''',source_id,user_id)
            if not title:return {'ok':False,'error':'source_not_found'}
            name=title[:200]
        folder_id=await con.fetchval('''INSERT INTO vocab_folders(user_id,name) VALUES($1,$2)
           ON CONFLICT(user_id,name) DO UPDATE SET name=excluded.name RETURNING id''',user_id,name)
    collapsed={}
    for w in items:
        k=str(w.get('canonicalLexemeId') or sense_key(w))
        if k not in collapsed:collapsed[k]=w
    if len(collapsed) > 1:
        saved = await _save_many(con, user_id, list(collapsed.values()), folder_id,
                                 topic_pack, source_type, source_id, move_existing)
        if saved is None:
            return {'ok':False,'error':'lexeme_not_found'}
        count,moved,ids = saved
    else:
        existing=await con.fetch('SELECT id,lexeme_id,sense_key FROM user_vocabulary WHERE user_id=$1',user_id)
        known_senses={r['sense_key']:str(r['id']) for r in existing if r['sense_key']}
        known_lexemes={str(r['lexeme_id']):str(r['id']) for r in existing}
        count=0;moved=0;ids=[]
        for item in collapsed.values():
            key=sense_key(item)
            if item.get('canonicalLexemeId'):
                lexeme=await con.fetchrow('SELECT * FROM lexemes WHERE id=$1',item['canonicalLexemeId'])
                if lexeme is None:return {'ok':False,'error':'lexeme_not_found'}
                key=lexeme['sense_key']
            else:
                lexeme=await con.fetchrow('''SELECT * FROM lexemes WHERE sense_key=$1
                     OR (lower(term)=$2 AND lower(coalesce(part_of_speech,''))=$3 AND lower(definition_en)=$4)
                     ORDER BY CASE WHEN sense_key=$1 THEN 0 ELSE 1 END LIMIT 1''',
                     key,normalize_term(item['term']),normalize_pos(item.get('partOfSpeech')),item['definitionEn'].lower())
            existing_id=known_lexemes.get(str(lexeme['id'])) if lexeme else None
            existing_id=existing_id or known_senses.get(key)
            if existing_id:
                if _can_file_existing(source_type, move_existing) and folder_id:
                    predicate='folder_id IS DISTINCT FROM $3' if move_existing else 'folder_id IS NULL'
                    status=await con.execute(f'''UPDATE user_vocabulary SET folder_id=$3
                      WHERE user_id=$1 AND id=$2 AND {predicate}''',user_id,existing_id,folder_id)
                    if status=='UPDATE 1':moved+=1
                ids.append(existing_id)
                continue
            if lexeme is None:
                lexeme=await con.fetchrow('''INSERT INTO lexemes(term,part_of_speech,definition_en,translation_uz,example_sentence,
                   collocations,accepted_translations,sense_key,provenance,verification_status)
                   VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT(sense_key) DO UPDATE
                   SET sense_key=excluded.sense_key RETURNING *''',normalize_term(item['term']),item.get('partOfSpeech'),item['definitionEn'],
                   item.get('translationUz'),item.get('exampleSentence'),item.get('collocations'),
                   [a.strip() for a in item.get('acceptedTranslations',[]) if isinstance(a,str) and a.strip()][:4],key,
                   'authored' if item.get('authored') else 'user_provided','verified' if item.get('authored') else 'unverified')
            # The identity must be available before creating the user vocabulary item.
            if not lexeme['lexical_unit_id']:
                normalized=normalize_term(lexeme['term'])[:120]
                pos=normalize_pos(lexeme['part_of_speech'])[:30]
                typ='word' if ' ' not in lexeme['term'] else 'phrase'
                unit=await con.fetchval('''INSERT INTO lexical_units(lemma,lemma_norm,part_of_speech,lexical_type,provenance)
                  VALUES($1,$2,$3,$4,$5) ON CONFLICT(language,lemma_norm,part_of_speech,lexical_type)
                  DO UPDATE SET lemma=lexical_units.lemma RETURNING id''',lexeme['term'].strip()[:120],normalized,pos,typ,
                  lexeme['provenance'] or 'user_provided')
                await con.execute('UPDATE lexemes SET lexical_unit_id=$1 WHERE id=$2 AND lexical_unit_id IS NULL',unit,lexeme['id'])
                await con.execute('''INSERT INTO lexical_unit_forms(lexical_unit_id,form,form_norm,form_type)
                   VALUES($1,$2,$3,'lemma') ON CONFLICT DO NOTHING''',unit,lexeme['term'][:160],normalized[:160])
            inserted=await con.fetchrow('''INSERT INTO user_vocabulary(user_id,lexeme_id,sense_key,folder_id,topic_pack,source_type,source_id,
               source_snapshot,mastery,next_review_at)
               VALUES($1,$2,$3,$4,$5,$6,$7,$8,'new',NOW()) RETURNING id''',user_id,lexeme['id'],key,
               folder_id,topic_pack,source_type,source_id,json.dumps(item['sourceSnapshot']) if item.get('sourceSnapshot') else None)
            ids.append(str(inserted['id']));count+=1;known_senses[key]=str(inserted['id']);known_lexemes[str(lexeme['id'])]=str(inserted['id'])
    if count:
        await con.execute('UPDATE users SET last_meaningful_activity_at=GREATEST(last_meaningful_activity_at,NOW()) WHERE id=$1',user_id)
    await con.execute('''INSERT INTO activity_events(user_id,type,payload) VALUES($1,'VOCABULARY_ADDED',$2::jsonb)''',
       user_id,json.dumps({'added':count,'duplicates':len(items)-len(collapsed),'sourceType':source_type,'topicPack':topic_pack}))
    return {'ok':True,'added':count,'duplicates':len(items)-count,'ids':ids,'points':0,**({'moved':moved} if move_existing else {})}
