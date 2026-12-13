"""Retry the shared upload endpoints using local storage and migrated PostgreSQL."""
import asyncio
from io import BytesIO
import os
from urllib.parse import urlparse
from uuid import uuid4
import wave

import asyncpg
from fastapi import FastAPI
import httpx
import pytest

from app import main as core
from app import step22_upload_port as upload_port
from app.security import SESSION_COOKIE
from app.step20_upload_finalize_port import install as install_finalize
from app.step22_upload_port import install as install_upload

DSN = os.getenv('PART3_POSTGRES_DSN')
pytestmark = pytest.mark.skipif(not DSN, reason='Requires a disposable migrated PostgreSQL database')


@pytest.mark.asyncio
async def test_upload_retries_keep_one_intent_and_one_object(monkeypatch, tmp_path):
    assert urlparse(DSN).hostname == '127.0.0.1' and urlparse(DSN).path == '/part3_qa'
    monkeypatch.setenv('AUTH_SECRET', 'local-upload-test-secret-123456789')
    monkeypatch.setenv('RATE_LIMIT_BACKEND', 'memory')
    monkeypatch.setenv('STORAGE_PROVIDER', 'local')
    monkeypatch.setenv('STORAGE_LOCAL_DIR', str(tmp_path))
    pool = await asyncpg.create_pool(DSN, min_size=1, max_size=4)
    student, teacher, attempt = uuid4(), uuid4(), uuid4()
    request_ids = []
    app = FastAPI()
    install_upload(app)
    install_finalize(app)

    async def local_pool():
        return pool

    monkeypatch.setattr(core, 'pool', local_pool)
    buffer = BytesIO()
    with wave.open(buffer, 'wb') as audio:
        audio.setnchannels(1)
        audio.setsampwidth(2)
        audio.setframerate(16000)
        audio.writeframes(bytes(1024 * 1024))
    content = buffer.getvalue()
    transport = httpx.ASGITransport(app=app)
    try:
        await pool.execute("""INSERT INTO users(id,name,role,account_status,locale) VALUES
            ($1,'Upload student','student','active','en'),($2,'Upload teacher','teacher','active','en')""", student, teacher)
        await pool.execute("INSERT INTO speaking_attempts(id,user_id,part) VALUES($1,$2,'part1')", attempt, student)
        cookies = {}
        for actor in (student, teacher):
            user = dict(await pool.fetchrow('SELECT * FROM users WHERE id=$1', actor))
            cookies[actor] = {SESSION_COOKIE: core.issue_token(user)}
        base = {'filename':'fixture.wav','contentType':'audio/wav','size':len(content)}
        scopes = [
            (student, {'purpose':'speaking_recording','speakingAttemptId':str(attempt)}),
            (teacher, {'purpose':'material_block','blockKind':'audio'}),
            (teacher, {'purpose':'material_primary'}),
        ]
        for actor, scope in scopes:
            identity = uuid4()
            request_ids.append(identity)
            body = {**base, **scope, 'requestId':str(identity)}
            async with httpx.AsyncClient(transport=transport, base_url='http://fixture.test', cookies=cookies[actor]) as client:
                issued, retried = await asyncio.gather(*[
                    client.post('/api/uploads/intent', json=body) for _ in range(2)
                ])
                assert issued.status_code == retried.status_code == 200, (issued.text, retried.text)
                assert issued.json() == retried.json()
                key = issued.json()['objectKey']
                payload = {'uploadId':str(identity)}
                before = await client.post('/api/uploads/finalize', json=payload)
                assert before.status_code == 409
                mismatch = await client.post('/api/uploads/intent', json={**body,'size':len(content)-1})
                assert mismatch.status_code == 409
                files = {'file':('fixture.wav',content,'audio/wav')}
                received = await client.post('/api/uploads', data=payload, files=files)
                assert received.status_code == 200, received.text
                duplicate = await client.post('/api/uploads', data=payload, files=files)
                assert duplicate.status_code == 409
                finalized, replay = await asyncio.gather(*[
                    client.post('/api/uploads/finalize', json=payload) for _ in range(2)
                ])
                assert finalized.status_code == replay.status_code == 200
                assert finalized.json() == replay.json()
                assert (tmp_path / key).read_bytes() == content
                assert (await client.post('/api/uploads/intent', json=body)).json()['finalized'] is True
        assert await pool.fetchval('SELECT count(*) FROM upload_intents WHERE id=ANY($1::uuid[])', request_ids) == 3
        assert sum(path.is_file() for path in tmp_path.rglob('*')) == 3
        async with httpx.AsyncClient(transport=transport, base_url='http://fixture.test', cookies=cookies[teacher]) as client:
            forbidden = await client.post('/api/uploads/finalize', json={'uploadId':str(request_ids[0])})
            assert forbidden.status_code == 404
            expired_id = uuid4()
            request_ids.append(expired_id)
            body = {**base,'purpose':'material_primary','requestId':str(expired_id)}
            assert (await client.post('/api/uploads/intent', json=body)).status_code == 200
            await pool.execute("UPDATE upload_intents SET expires_at=now()-interval '1 minute' WHERE id=$1", expired_id)
            assert (await client.post('/api/uploads/intent', json=body)).status_code == 410
            assert (await client.post('/api/uploads/finalize', json={'uploadId':str(expired_id)})).status_code == 410
    finally:
        await pool.execute('DELETE FROM upload_intents WHERE id=ANY($1::uuid[])', request_ids)
        await pool.execute('DELETE FROM speaking_attempts WHERE id=$1', attempt)
        await pool.execute('DELETE FROM users WHERE id=ANY($1::uuid[])', [student, teacher])
        await pool.close()


@pytest.mark.asyncio
async def test_direct_upload_signing_runs_after_intent_commit(monkeypatch):
    assert urlparse(DSN).hostname == '127.0.0.1' and urlparse(DSN).path == '/part3_qa'
    monkeypatch.setenv('AUTH_SECRET', 'local-upload-test-secret-123456789')
    monkeypatch.setenv('RATE_LIMIT_BACKEND', 'memory')
    monkeypatch.setenv('STORAGE_PROVIDER', 's3')
    pool = await asyncpg.create_pool(DSN, min_size=1, max_size=1)
    teacher, intent = uuid4(), uuid4()
    app = FastAPI()
    install_upload(app)

    async def local_pool():
        return pool

    issued_keys = []

    class Signer:
        def generate_presigned_url(self, operation, *, Params, ExpiresIn):
            assert operation == 'put_object' and ExpiresIn == 300
            assert Params == {'Bucket': 'fixture', 'Key': issued_keys[-1],
                              'ContentType': 'audio/wav', 'ContentLength': 1024, 'IfNoneMatch': '*'}
            return 'https://fixture.invalid/upload'

    async def sign_after_commit(operation):
        assert pool.get_idle_size() == 1
        row = await pool.fetchrow('SELECT object_key,status,direct_to_storage FROM upload_intents WHERE id=$1', intent)
        assert row and row['status'] == 'pending' and row['direct_to_storage']
        issued_keys.append(row['object_key'])
        return operation()

    monkeypatch.setattr(core, 'pool', local_pool)
    monkeypatch.setattr(upload_port, 'run_io', sign_after_commit)
    monkeypatch.setattr(upload_port, '_client', lambda: (Signer(), 'fixture'))

    try:
        user = await pool.fetchrow("""INSERT INTO users(id,name,role,account_status,locale)
            VALUES($1,'Direct upload teacher','teacher','active','en') RETURNING *""", teacher)
        payload = {'purpose': 'material_primary', 'filename': 'fixture.wav', 'contentType': 'audio/wav',
                   'size': 1024, 'requestId': str(intent)}
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url='http://fixture.test',
                                     cookies={SESSION_COOKIE: core.issue_token(dict(user))}) as client:
            first = await client.post('/api/uploads/intent', json=payload)
            retry = await client.post('/api/uploads/intent', json=payload)
        assert first.status_code == retry.status_code == 200
        assert first.json() == retry.json()
        assert first.json()['mode'] == 'direct'
        assert issued_keys == [first.json()['objectKey']] * 2
    finally:
        await pool.execute('DELETE FROM upload_intents WHERE id=$1', intent)
        await pool.execute('DELETE FROM users WHERE id=$1', teacher)
        await pool.close()
