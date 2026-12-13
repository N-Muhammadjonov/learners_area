"""Exercise the native audit table and revision locking with the actual HTTP handlers."""
import asyncio

import pytest

from app.security import issue_token, SESSION_COOKIE
from test_academy_learning_journey import create_actor, journey, request


BASE = '/api/admin/retention/texts'
BANK = {'schemaVersion': 1, 'maxScore': 100, 'claims': [{
    'id': 'reading', 'label': 'The library opened at noon.', 'scope': 'sentence', 'points': 100,
    'groups': [{'id': 'time', 'kind': 'concept', 'points': 100, 'anyOf': ['opened at noon']}],
}]}
TEXT = 'The library opened at noon. ' + 'Visitors arrived in pairs to browse the local history collection. ' * 10
PAYLOAD = {'level': 'A2', 'bodyText': TEXT.strip(), 'scoringStructure': BANK}


@pytest.mark.asyncio
async def test_retention_create_edit_archive_restore_and_remove_record_the_right_target(journey):
    db, cl = journey
    owner = await create_actor(db, 'Director', 'owner')
    admin = await create_actor(db, 'Editor', 'admin')
    student = await create_actor(db, 'Reader', 'student')
    await request(cl, student, 'POST', BASE, 403, json=PAYLOAD)
    initial = await request(cl, owner, 'POST', BASE, json=PAYLOAD)
    tid = initial['textId']
    path = BASE + '/' + tid
    # Only a disposable learner and locally authored material are used here.
    attempt = await request(cl, student, 'POST', '/api/retention/attempts', json={'level': 'A2'})
    attempt_path = '/api/retention/attempts/' + attempt['attemptId']
    change = {'bodyText': TEXT.replace('Visitors', 'Readers').strip(), 'scoringStructure': BANK,
              'expectedCurrentVersionId': initial['versionId']}
    await request(cl, student, 'POST', path + '/versions', 403, json=change)
    headers = {'origin': 'https://journey.test', 'cookie': SESSION_COOKIE + '=' + issue_token(admin)}
    results = await asyncio.gather(*(
        cl.post(path + '/versions', headers=headers, json=change) for _ in range(2)
    ))
    assert sorted(r.status_code for r in results) == [200, 409]
    assert await db.fetchval('SELECT count(*) FROM retention_text_versions WHERE retention_text_id=$1', tid) == 2
    assert await db.fetchval('SELECT body_text FROM retention_text_versions WHERE id=$1',
                             initial['versionId']) == PAYLOAD['bodyText']
    for active in (False, False, True):
        await request(cl, admin, 'PATCH', path, json={'active': active})
    remove = {'expectedLabel': initial['internalLabel']}
    await request(cl, admin, 'DELETE', path, 403, json=remove)
    await request(cl, owner, 'DELETE', path, 409, json={'expectedLabel': 'A2-9999'})
    await request(cl, owner, 'DELETE', path, 409, json=remove)
    assert await db.fetchval('SELECT retention_text_version_id::text FROM retention_attempts WHERE id=$1',
                             attempt['attemptId']) == initial['versionId']
    await request(cl, student, 'POST', attempt_path + '/finish-reading')
    result = await request(cl, student, 'POST', attempt_path + '/submit',
                           json={'recallText': 'The library opened at noon.'})
    assert result['score'] == 100
    removed = await request(cl, owner, 'DELETE', path, json=remove)
    assert removed['deleted'] and removed['preservedAttempts'] == 1
    history = await request(cl, student, 'GET', attempt_path)
    assert history['score'] == 100 and history['label'] == initial['internalLabel']
    assert history['evaluatorVersion'] == result['evaluatorVersion']
    rows = await db.fetch("""SELECT action,metadata FROM audit_log WHERE target_type='retention_text'
                            AND target_id=$1 ORDER BY action""", tid)
    assert [r['action'] for r in rows] == ['retention_text.' + a for a in
        ('archived', 'created', 'permanently_deleted', 'restored', 'version_created')]
    assert all(r['metadata']['label'] == initial['internalLabel'] for r in rows)


@pytest.mark.asyncio
async def test_rubric_edits_keep_dictionary_links_without_reusing_wrong_text_offsets(journey):
    db, cl = journey
    owner = await create_actor(db, 'Director', 'owner')
    student = await create_actor(db, 'Reader', 'student')
    initial = await request(cl, owner, 'POST', BASE, json=PAYLOAD)
    previous = initial['versionId']
    path = BASE + '/' + initial['textId'] + '/versions'
    unit = await db.fetchval("""INSERT INTO lexical_units(lemma,lemma_norm,part_of_speech)
                              VALUES('library','library','noun') RETURNING id""")
    sense = await db.fetchval("""INSERT INTO lexemes(term,sense_key,definition_en,lexical_unit_id)
                               VALUES('library','reading-room','A collection of books',$1) RETURNING id""", unit)
    old_link = await db.fetchval("""INSERT INTO lexical_occurrences(source_type,retention_text_version_id,
        surface_form,start_char,end_char,lexical_unit_id,lexeme_id,resolution_status,
        resolution_source,occurrence_type,sentence_text,is_target_vocabulary)
        VALUES('retention',$1,'library',4,11,$2,$3,'resolved','context_editorial','vocabulary',
        'The library opened at noon.',true) RETURNING id""", previous, unit, sense)
    bank = {**BANK, 'claims': [{**BANK['claims'][0], 'acceptedPhrases': ['The library opened at noon.']}]}
    update = {'bodyText': PAYLOAD['bodyText'], 'scoringStructure': bank, 'expectedCurrentVersionId': previous}
    revised = await request(cl, owner, 'POST', path, json=update)
    await request(cl, owner, 'POST', path, 409, json=update)
    links = await db.fetch("""SELECT id, retention_text_version_id, to_jsonb(o)-'id'-'retention_text_version_id' AS content
                             FROM lexical_occurrences o WHERE source_type='retention'""")
    assert len(links) == 2
    assert links[0]['content'] == links[1]['content']
    fresh = next(row for row in links if str(row['retention_text_version_id']) == revised['versionId'])
    assert fresh['id'] != old_link
    started = await request(cl, student, 'POST', '/api/retention/attempts', json={'level': 'A2'})
    attempt = '/api/retention/attempts/' + started['attemptId']
    reading = await request(cl, student, 'GET', attempt)
    assert [o['id'] for o in reading['occurrences']] == [str(fresh['id'])]
    changed = await request(cl, owner, 'POST', path, json={
        **update, 'bodyText': PAYLOAD['bodyText'].replace('library', 'office'),
        'expectedCurrentVersionId': revised['versionId']})
    assert not await db.fetchval('SELECT 1 FROM lexical_occurrences WHERE retention_text_version_id=$1',
                                 changed['versionId'])
    assert (await request(cl, student, 'GET', attempt))['occurrences'] == reading['occurrences']
