"""POST /api/vocabulary: verified source-bound and catalogue-first word saving.

The original has no installed external enrichment adapters; only editorial
lexemes in the database can enrich missing definitions.
"""
from __future__ import annotations
import json,re
from fastapi import APIRouter,Request
from . import main as core
from .step21_meaning_access import text_access
from .reading_passage_glossary import has_passage_glossary, passage_glosses
from .step21_vocab_batch import add_batch,normalize_term
from .step17_listening_start_port import test_detail

router=APIRouter()
PRIVATE={'Cache-Control':'private, no-store'}
SOURCED={'listening','reading','retention'}

def cleaned(body):
    if not isinstance(body,dict) or not isinstance(body.get('items'),list) or not 1<=len(body['items'])<=100:return None
    for attr in ('folderId','sourceId','occurrenceId','sessionSenseId'):
        if body.get(attr) is not None and not core.uuid_value(body[attr]):return None
    if body.get('sourceType') is not None and (not isinstance(body['sourceType'],str) or len(body['sourceType'])>40):return None
    folder_name=body.get('folderName')
    if folder_name is not None and (body.get('sourceType')!='article' or body.get('folderId') is not None or not isinstance(folder_name,str) or not 1<=len(folder_name.strip())<=200):return None
    if body.get('topicPack') is not None and (not isinstance(body['topicPack'],str) or len(body['topicPack'])>60):return None
    items=[]
    for row in body['items']:
        if not isinstance(row,dict) or not isinstance(row.get('term'),str) or not 1<=len(row['term'].strip())<=120:return None
        entry={'term':row['term'].strip()}
        for key,maxlen in (('definitionEn',500),('translationUz',500),('exampleSentence',500),('partOfSpeech',30)):
            value=row.get(key)
            if value is not None and (not isinstance(value,str) or len(value.strip())>maxlen or (key=='definitionEn' and not value.strip())):return None
            if value is not None:entry[key]=value.strip()
        if 'acceptedTranslations' in row:
            trans=row['acceptedTranslations']
            if not isinstance(trans,list) or len(trans)>4 or any(not isinstance(v,str) or not 1<=len(v.strip())<=120 for v in trans):return None
            entry['acceptedTranslations']=[v.strip() for v in trans]
        items.append(entry)
    return items

async def lookup_catalogue(con, term):
    # Source code excludes learner-provided senses and refuses ambiguity.
    rows=await con.fetch('''SELECT * FROM lexemes WHERE lower(translate(term,$2,$3))=$1
               AND (provenance IS NULL OR provenance<>'user_provided') ORDER BY term LIMIT 2''',normalize_term(term),"‘’ʼʻ","''''")
    return dict(rows[0]) if len(rows)==1 else None

def occurrence_item(lexeme: dict) -> dict:
    item = {'term': lexeme['term'], 'definitionEn': lexeme['definition_en'],
            'translationUz': lexeme.get('translation_uz'),
            'partOfSpeech': lexeme.get('part_of_speech')}
    if lexeme.get('id'):
        item['canonicalLexemeId'] = lexeme['id']
    return item


async def resolve_embedded_reading(con, source_id: str, occurrence_id: str) -> dict | None:
    if not has_passage_glossary(source_id):
        return None
    pid = core.uuid_value(source_id)
    passage = await con.fetchrow('SELECT body_text,title FROM reading_passages WHERE id=$1',pid)
    if not passage:
        return None
    body = passage['body_text']
    occurrence = next((row for row in passage_glosses(pid,body) or []
                       if row['id'] == occurrence_id), None)
    if not occurrence:
        return None
    # Reuse the canonical ID only when it already represents this exact sense.
    canonical = await con.fetchrow('''SELECT l.* FROM lexical_occurrences o JOIN lexemes l ON l.id=o.lexeme_id
        WHERE o.id=$1 AND o.passage_id=$2 AND o.source_type='reading' AND o.resolution_status='resolved'
          AND o.start_char=$3 AND o.end_char=$4 AND l.definition_en=$5 AND l.translation_uz=$6
          AND l.part_of_speech IS NOT DISTINCT FROM $7''',
        core.uuid_value(occurrence_id),pid,occurrence['start_char'],occurrence['end_char'],
        occurrence['definition_en'],occurrence['translation_uz'],occurrence['part_of_speech'])
    lexeme = dict(canonical) if canonical else {
        **occurrence, 'id':None, 'term':occurrence['surface_form'],
        'provenance':'authored', 'verification_status':'verified',
    }
    snapshot = {'occurrenceId':occurrence_id, 'lexemeId':str(lexeme['id']) if lexeme['id'] else None,
        'sourceTitle':passage['title'][:240], 'surfaceForm':occurrence['surface_form'],
        'sentenceText':body[max(0,occurrence['start_char']-160):occurrence['end_char']+160],
        'sourceType':'reading', 'attemptId':None, 'passageId':source_id}
    return {'status':'resolved', 'snapshot':snapshot, 'lexeme':lexeme}


async def resolve_occurrence(con,u,source,source_id,oid):
    # Do not trust an occurrence id alone: authorize the study source first.
    access=await text_access(con,u,source,core.uuid_value(source_id))
    if access!='allowed':return {'status':'locked' if access=='locked' else 'missing'}
    if source=='reading':
        embedded = await resolve_embedded_reading(con,source_id,oid)
        if embedded:
            return embedded
    row=await con.fetchrow('SELECT * FROM lexical_occurrences WHERE id=$1',core.uuid_value(oid))
    if not row:return {'status':'missing'}
    r=dict(row)
    if source=='listening' and str(r.get('listening_test_id'))!=source_id:return {'status':'missing'}
    if source=='reading':
        owned=await con.fetchrow('SELECT passage_id FROM reading_attempts WHERE id=$1 AND user_id=$2',core.uuid_value(source_id),u['id'])
        passages=[owned['passage_id']] if owned else [core.uuid_value(source_id)]
        if owned:
            extra=await con.fetch('SELECT passage_id FROM reading_assessment_passages WHERE attempt_id=$1',core.uuid_value(source_id))
            passages.extend(x['passage_id'] for x in extra)
        if r.get('passage_id') not in passages:return {'status':'missing'}
        passage=await con.fetchrow('SELECT body_text,title FROM reading_passages WHERE id=$1',r['passage_id'])
        content=passage['body_text'] if passage else ''
        start=r.get('start_char') or 0;end=r.get('end_char') or 0
        if not isinstance(content,str) or start<0 or end<=start or content[start:end].lower()!=str(r.get('surface_form','')).lower():return {'status':'missing'}
        sentence=r.get('sentence_text')
        if not sentence or sentence not in content or len(sentence)>600:sentence=content[max(0,start-160):end+160]
        snapshot={'occurrenceId':str(r['id']),'lexemeId':str(r['lexeme_id']) if r.get('lexeme_id') else None,
            'sourceTitle':passage['title'][:240],'surfaceForm':r['surface_form'],'sentenceText':sentence,
            'sourceType':'reading','attemptId':source_id if owned else None,'passageId':str(r['passage_id'])}
    elif source=='listening':
        if r.get('section_number') is None:return {'status':'missing'}
        pkg=await con.fetchrow('SELECT t.title,p.payload FROM listening_tests t JOIN listening_packages p ON p.test_id=t.id WHERE t.id=$1',core.uuid_value(source_id))
        if not pkg:return {'status':'missing'}
        # Avoid revealing a sense if transcript offsets cannot be independently validated.
        payload=pkg['payload'];payload=json.loads(payload) if isinstance(payload,str) else payload
        section=r['section_number']; key=r.get('segment_key') or 's'+str(section)
        study=payload.get('study',{}) if isinstance(payload,dict) else {}
        segments=study.get('segments',[]) if isinstance(study,dict) else []
        segment=next((x for x in segments if isinstance(x,dict) and x.get('key')==key and x.get('section')==section),None)
        if not segment and key=='s'+str(section) and isinstance(payload,dict):
            sections=payload.get('sections',[])
            if isinstance(sections,list) and 1<=section<=len(sections) and isinstance(sections[section-1],dict):
                segment={'text':sections[section-1].get('transcript','')}
        if not segment:return {'status':'missing'}
        text=segment.get('text','');start=r.get('start_char') or 0;end=r.get('end_char') or 0
        if not isinstance(text,str) or start<0 or end<=start or text[start:end].lower()!=str(r.get('surface_form','')).lower():return {'status':'missing'}
        sentence=text[max(0,start-160):end+160]
        snapshot={'occurrenceId':str(r['id']),'lexemeId':str(r['lexeme_id']) if r.get('lexeme_id') else None,
           'sourceTitle':pkg['title'][:240],'surfaceForm':r['surface_form'],'sentenceText':sentence,
           'sourceType':'listening','listeningTestId':source_id,'sectionNumber':section,
           'startMs':r.get('start_ms'),'endMs':r.get('end_ms')}
    else:
        attempt=await con.fetchrow('SELECT retention_text_version_id FROM retention_attempts WHERE id=$1 AND user_id=$2',core.uuid_value(source_id),u['id'])
        if not attempt or r.get('retention_text_version_id')!=attempt['retention_text_version_id']:return {'status':'missing'}
        snapshot={'occurrenceId':str(r['id']),'lexemeId':str(r['lexeme_id']) if r.get('lexeme_id') else None,
          'sourceTitle':'Retention','surfaceForm':r['surface_form'],'sentenceText':r.get('sentence_text') or '',
          'sourceType':'retention','retentionAttemptId':source_id}
    if not r.get('lexeme_id') or r.get('resolution_status')!='resolved':return {'status':'unresolved','snapshot':snapshot}
    lex=await con.fetchrow('SELECT * FROM lexemes WHERE id=$1',r['lexeme_id'])
    return {'status':'resolved','snapshot':snapshot,'lexeme':dict(lex)} if lex else {'status':'unresolved','snapshot':snapshot}

@router.post('/api/vocabulary')
async def create_vocabulary(req:Request):
    user=await core.current_user(req,active=True)
    if not user:return core.j({'error':'unauthenticated'},401,PRIVATE)
    body=await core.payload(req);items=cleaned(body)
    if items is None:return core.j({'error':'invalid_input'},400)
    source=body.get('sourceType') or 'manual';sid=body.get('sourceId')
    occurrence=body.get('occurrenceId');sense=body.get('sessionSenseId')
    if sense and (source!='listening' or not sid) or occurrence and (source not in SOURCED or not sid or len(items)!=1):
        return core.j({'error':'invalid_input'},400)
    db=await core.pool()
    async with db.acquire() as con:
        if source in SOURCED:
            if not sid:return core.j({'error':'invalid_input'},400,PRIVATE)
            access=await text_access(con,user,source,core.uuid_value(sid))
            if access!='allowed':return core.j({'error':'lexical_assistance_locked' if access=='locked' else 'source_not_found'},403 if access=='locked' else 404,PRIVATE)
        if sense:
            # The requested sense must be a MEMBER of this test's authored session,
            # never merely an existing dictionary UUID.
            pkg=await con.fetchrow('SELECT payload FROM listening_packages WHERE test_id=$1',core.uuid_value(sid))
            content=pkg['payload'] if pkg else {};content=json.loads(content) if isinstance(content,str) else content
            vocab=content.get('vocabulary',[]) if isinstance(content,dict) else []
            # Published packages store curated word/pos/def rows. Resolve the
            # same source-bound session as GET /authored?vocabulary=1; a bare
            # canonical UUID is never proof of membership in this test.
            from .step21_listening_authored_reads import vocabulary_session
            curated=[x for x in vocab if isinstance(x,dict) and
                     all(isinstance(x.get(k),str) for k in ('word','pos','def','uz'))]
            resolved=await vocabulary_session(con,sid,curated)
            exact=next((x for x in resolved if x.get('senseId')==sense),None)
            if exact:
                items=[{'term':exact['term'],'definitionEn':exact['definitionEn'],
                    'translationUz':exact.get('translationUz'),'partOfSpeech':exact.get('partOfSpeech'),
                    'exampleSentence':exact.get('example'),'canonicalLexemeId':core.uuid_value(sense)}]
            else:
                # Retain the existing explicit-sense package contract.
                legacy=next((x for x in vocab if isinstance(x,dict) and x.get('senseId')==sense),None)
                if legacy is None:return core.j({'error':'source_not_found'},404,PRIVATE)
                lex=await con.fetchrow('SELECT * FROM lexemes WHERE id=$1',core.uuid_value(sense))
                if not lex:return core.j({'error':'source_not_found'},404,PRIVATE)
                items=[{'term':lex['term'],'definitionEn':lex['definition_en'],
                    'translationUz':lex.get('translation_uz'),'partOfSpeech':lex.get('part_of_speech'),
                    'exampleSentence':lex.get('example_sentence'),'canonicalLexemeId':lex['id']}]
        if occurrence:
            resolved=await resolve_occurrence(con,user,source,sid,occurrence)
            if resolved['status']=='missing':return core.j({'error':'source_not_found'},404)
            if resolved['status']=='locked':return core.j({'error':'lexical_assistance_locked'},403)
            if resolved['status']=='unresolved':return core.j({'ok':False,'error':'needs_definition','needsDefinition':[resolved['snapshot']['surfaceForm']]},422)
            items=[{**occurrence_item(resolved['lexeme']), 'sourceSnapshot':resolved['snapshot']}]
        if source in SOURCED and any(not x.get('definitionEn') for x in items):
            return core.j({'ok':False,'error':'needs_definition','needsDefinition':[x['term'] for x in items if not x.get('definitionEn')]},422)
        unresolved=[]
        missing = {normalize_term(item['term']) for item in items if not item.get('definitionEn')}
        catalogue = {}
        if len(missing) > 1:
            rows = await con.fetch('''WITH candidates AS (
                SELECT l.*,lower(translate(term,$2,$3)) AS lookup_key
                FROM lexemes l WHERE lower(translate(term,$2,$3))=ANY($1::text[])
                AND (provenance IS NULL OR provenance<>'user_provided')
            ) SELECT * FROM (SELECT candidates.*,count(*) OVER (PARTITION BY lookup_key) AS n
                FROM candidates) ranked WHERE n=1''', sorted(missing), "‘’ʼʻ", "''''")
            catalogue = {row['lookup_key']:row for row in rows}
        elif missing:
            term = next(iter(missing))
            catalogue[term] = await lookup_catalogue(con, term)
        for item in items:
            if item.get('definitionEn'):continue
            lex=catalogue.get(normalize_term(item['term']))
            if lex is None:unresolved.append(item['term']);continue
            item['canonicalLexemeId']=lex['id'];item['definitionEn']=lex['definition_en']
            for k,db_k in [('translationUz','translation_uz'),('exampleSentence','example_sentence'),('partOfSpeech','part_of_speech')]:
                if item.get(k) is None:item[k]=lex[db_k]
        storable=[x for x in items if x.get('definitionEn')]
        if not storable:return core.j({'ok':False,'error':'needs_definition','needsDefinition':unresolved},422)
        async with con.transaction():
            folder_id=core.uuid_value(body.get('folderId'))
            if source=='listening' and not folder_id:
                # A saved transcript word belongs to this exact Listening Test
                # unless the learner explicitly selected an existing folder.
                title=await con.fetchval(
                    'SELECT title FROM listening_tests WHERE id=$1',
                    core.uuid_value(sid))
                if not isinstance(title,str) or not title.strip():
                    return core.j({'error':'source_not_found'},404,PRIVATE)
                await con.fetchrow('SELECT id FROM users WHERE id=$1 FOR UPDATE',user['id'])
                folder_id=await con.fetchval('''INSERT INTO vocab_folders(user_id,name)
                    VALUES($1,$2) ON CONFLICT(user_id,name)
                    DO UPDATE SET name=excluded.name RETURNING id''',
                    user['id'],title.strip()[:200])
            if source=='article' and body.get('folderName'):
                await con.fetchrow('SELECT id FROM users WHERE id=$1 FOR UPDATE',user['id'])
                folder_id=await con.fetchval('''INSERT INTO vocab_folders(user_id,name) VALUES($1,$2)
                    ON CONFLICT(user_id,name) DO UPDATE SET name=excluded.name RETURNING id''',user['id'],body['folderName'].strip())
            result=await add_batch(con,user['id'],storable,folder_id=folder_id,
                   topic_pack=body.get('topicPack'),source_type=source,source_id=core.uuid_value(sid),move_existing=(
                       source=='article' or source=='listening' and bool(body.get('folderId'))))
        if not result.get('ok'):return core.j({'error':result.get('error')},404) if not (sense or occurrence) else core.j(result,404)
    if sense or occurrence:return core.j(result,200)
    return core.j({**result,'needsDefinition':unresolved},200)

@router.patch('/api/vocabulary/{entry_id}')
async def edit_saved_vocabulary(req:Request,entry_id:str):
    """Edit one learner's vocabulary copy without modifying a shared dictionary sense."""
    user=await core.current_user(req,active=True)
    if not user:return core.j({'error':'unauthenticated'},401,PRIVATE)
    entry=core.uuid_value(entry_id)
    body=await core.payload(req)
    limits={'term':120,'definitionEn':500,'translationUz':500,'exampleSentence':500}
    if (not entry or not isinstance(body,dict) or not body or set(body)-set(limits) or
        any(not isinstance(value,str) or len(value.strip())>limits[key] or
            (key in ('term','definitionEn') and not value.strip()) for key,value in body.items())):
        return core.j({'error':'invalid_input'},400,PRIVATE)
    import hashlib
    db=await core.pool()
    async with db.acquire() as con:
        async with con.transaction():
            await con.fetchrow('SELECT id FROM users WHERE id=$1 FOR UPDATE',user['id'])
            row=await con.fetchrow('''SELECT uv.lexeme_id,l.term,l.definition_en,l.translation_uz,l.example_sentence,
                  l.part_of_speech FROM user_vocabulary uv JOIN lexemes l ON l.id=uv.lexeme_id
                  WHERE uv.id=$1 AND uv.user_id=$2 FOR UPDATE OF uv''',entry,user['id'])
            if not row:return core.j({'error':'not_found'},404,PRIVATE)
            term=body.get('term',row['term']).strip()
            definition=body.get('definitionEn',row['definition_en']).strip()
            translation=body.get('translationUz',row['translation_uz'] or '').strip() or None
            example=body.get('exampleSentence',row['example_sentence'] or '').strip() or None
            # Unique learner-specific sense. Shared lexemes and other users are unchanged.
            signature='edit:'+hashlib.sha256((str(user['id'])+':'+str(entry)+':'+term+':'+definition+':'+str(translation)+':'+str(example)).encode()).hexdigest()
            lex=await con.fetchrow('''INSERT INTO lexemes(term,part_of_speech,definition_en,translation_uz,
                   example_sentence,sense_key,provenance,verification_status)
                   VALUES($1,$2,$3,$4,$5,$6,'user_provided','unverified')
                   ON CONFLICT (sense_key) DO UPDATE SET sense_key=excluded.sense_key RETURNING id''',
                   term,row['part_of_speech'],definition,translation,example,signature)
            await con.execute('''UPDATE user_vocabulary SET lexeme_id=$3,sense_key=$4
                 WHERE id=$1 AND user_id=$2''',entry,user['id'],lex['id'],signature)
    return core.j({'ok':True,'id':str(entry)},headers=PRIVATE)


@router.post('/api/vocabulary/remove')
@router.delete('/api/vocabulary')
async def remove_saved_vocabulary(req:Request):
    """Remove only the authenticated learner's selected vocabulary entries."""
    user=await core.current_user(req,active=True)
    if not user:return core.j({'error':'unauthenticated'},401,PRIVATE)
    body=await core.payload(req)
    if (not isinstance(body,dict) or set(body)!={'ids'} or not isinstance(body['ids'],list)
        or not 1<=len(body['ids'])<=100
        or any(not isinstance(value,str) or not core.uuid_value(value) for value in body['ids'])):
        return core.j({'error':'invalid_input'},400,PRIVATE)
    ids=[core.uuid_value(value) for value in body['ids']]
    if len(set(ids))!=len(ids):return core.j({'error':'invalid_input'},400,PRIVATE)
    db=await core.pool()
    async with db.acquire() as con:
        async with con.transaction():
            await con.fetchrow('SELECT id FROM users WHERE id=$1 FOR UPDATE',user['id'])
            owned=await con.fetch('SELECT id FROM user_vocabulary WHERE user_id=$1 AND id=ANY($2::uuid[]) FOR UPDATE',user['id'],ids)
            if len(owned)!=len(ids):return core.j({'error':'vocabulary_not_found'},404,PRIVATE)
            removed=await con.fetch('DELETE FROM user_vocabulary WHERE user_id=$1 AND id=ANY($2::uuid[]) RETURNING id',user['id'],ids)
            if len(removed)!=len(ids):raise RuntimeError('vocabulary_delete_incomplete')
    return core.j({'ok':True,'deleted':len(removed),'deletedIds':[str(row['id']) for row in removed]},headers=PRIVATE)


def install(app):app.include_router(router)

