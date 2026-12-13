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
