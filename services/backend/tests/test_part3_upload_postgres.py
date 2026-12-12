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
from app.security import SESSION_COOKIE
from app.step19_uploads_speaking_port import install as install_attachment
from app.step32_speaking_submit import router as submit_router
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
    install_attachment(app)
    app.include_router(submit_router)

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
        # A 1 MiB mono signed 16-bit fixture has 524288 samples at 16 kHz.
        # Neither the attachment nor the final request may invent a duration.
        endpoint = '/api/speaking/attempts/' + str(attempt)
        attachment = {'uploadId': str(request_ids[0]), 'durationMs': 599999}
        async with httpx.AsyncClient(transport=transport, base_url='http://fixture.test', cookies=cookies[teacher]) as client:
            assert (await client.patch(endpoint, json=attachment)).status_code == 404
        async with httpx.AsyncClient(transport=transport, base_url='http://fixture.test', cookies=cookies[student]) as client:
            from app import step19_uploads_speaking_port as attach
            from app.speaking_duration import DecoderUnavailable
            from unittest.mock import AsyncMock
            with monkeypatch.context() as unavailable:
                unavailable.setattr(attach, 'measure_recording', AsyncMock(side_effect=DecoderUnavailable()))
                assert (await client.patch(endpoint, json=attachment)).status_code == 503
            assert await pool.fetchval('SELECT status FROM upload_intents WHERE id=$1',request_ids[0])=='finalized'
            assert await pool.fetchval('SELECT recording_duration_ms FROM speaking_attempts WHERE id=$1',attempt) is None
            saved = await asyncio.gather(*(client.patch(endpoint,json=attachment) for _ in range(2)))
            assert all(r.status_code == 200 for r in saved), [r.text for r in saved]
            assert await pool.fetchval('SELECT recording_duration_ms FROM speaking_attempts WHERE id=$1',attempt)==32768
            final = await client.post(endpoint+'/submit?mode=practice',json={'durationMs':1})
            assert final.status_code == 200, final.text
            assert final.json()['attempt']['recordingDurationMs']==32768
            assert await pool.fetchval('SELECT recording_duration_ms FROM speaking_attempts WHERE id=$1',attempt)==32768
            assert (await client.patch(endpoint,json=attachment)).status_code==409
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
