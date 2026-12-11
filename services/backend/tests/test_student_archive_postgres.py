"""Export through the owner HTTP route against a populated disposable database."""
import hashlib
import io
import json
import zipfile

import pytest

from app.security import SESSION_COOKIE, issue_token
from test_academy_learning_journey import create_actor, journey


@pytest.mark.asyncio
async def test_student_archive_exports_over_ten_thousand_students_and_attempts(journey):
    conn, client = journey
    owner = await create_actor(conn, 'Archive owner', 'owner')
    await conn.execute("""
        INSERT INTO users(id,name,role,account_status)
        SELECT md5('archive-user-'||n)::uuid,'Student '||n,'student','active'
        FROM generate_series(1,10001) n;
        INSERT INTO reading_passages(id,title,body_text)
        VALUES(md5('archive-passage')::uuid,'Archive QA','Synthetic passage');
        INSERT INTO reading_attempts(id,user_id,passage_id)
        SELECT md5('archive-attempt-'||n)::uuid,md5('archive-user-'||n)::uuid,md5('archive-passage')::uuid
        FROM generate_series(1,10001) n
    """)
    headers = {'origin': 'https://journey.test', 'cookie': SESSION_COOKIE + '=' + issue_token(owner)}
    path = '/api/owner/student-export'
    response = await client.get(path, params={'format': 'zip'}, headers=headers)
    assert response.status_code == 200, response.text if response.status_code != 200 else ''
    with zipfile.ZipFile(io.BytesIO(response.content)) as archive:
        assert archive.testzip() is None
        manifest = json.loads(archive.read('manifest.json'))
        for name, item in manifest['files'].items():
            content = archive.read(name)
            assert item == {'bytes': len(content), 'sha256': hashlib.sha256(content).hexdigest()}
        records = json.loads(archive.read('students.json'))
    ids = {student['id'] for student in records['students']}
    assert len(ids) == 10_001
    assert {attempt['userId'] for attempt in records['results']['reading']} == ids
    assert len(records['results']['reading']) == 10_001
    assert await conn.fetchval("""
        SELECT (metadata->>'students')::int FROM audit_log
        WHERE target_type='student_archive' AND target_id=$1
    """, records['id']) == 10_001

    first = await client.get(path, params={'format': 'zip', 'pageSize': 2}, headers=headers)
    assert first.status_code == 200
    next_page, _ = first.headers['link'].split(';', 1)
    second = await client.get(next_page.strip('<>'), headers=headers)
    assert second.status_code == 200

    def student_ids(response):
        with zipfile.ZipFile(io.BytesIO(response.content)) as archive:
            return [row['id'] for row in json.loads(archive.read('students.json'))['students']]

    assert student_ids(first) + student_ids(second) == sorted(ids)[:4]
