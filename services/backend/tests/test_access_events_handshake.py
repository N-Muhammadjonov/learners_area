"""Drive the SSE iterator, including the authorization gap around LISTEN."""
import asyncio
import time
from collections import Counter

import pytest
from starlette.requests import Request
from app import step17_access_events_port as endpoint
from app.access_events import LIVE_ACCESS_CHANGED, AccessChangeBus


@pytest.mark.parametrize(('query', 'notice'), [
    (b'contentEvents=1', b'event: live-access-changed\ndata: {}\n\n'),
    (b'', b'event: access-changed\ndata: {}\n\n'),
])
def test_idle_and_live_access_hint_do_not_requery_identity(monkeypatch, query, notice):
    async def scenario():
        class Queue(asyncio.Queue):
            async def get(self):
                if self.empty():
                    raise asyncio.TimeoutError
                return await super().get()

        queue=Queue();calls=[];unsubscribed=[]
        authority={'user':{'id':'11111111-1111-4111-8111-111111111111','account_status':'active'},'authVersion':3,'expiresAt':time.time()+500}
        async def current(req):calls.append('identity');return authority
        class Bus:
            async def subscribe(self,user,dsn,version):calls.append(('listen',user,version));return queue
            async def ready(self,dsn):return True
            async def unsubscribe(self,user,events):unsubscribed.append((user,events))
        monkeypatch.setenv('AUTH_EVENTS_DATABASE_URL','postgresql://fixture')
        monkeypatch.setattr(endpoint,'bus',Bus());monkeypatch.setattr(endpoint.core,'current_authority',current)
        monkeypatch.setattr(endpoint.core,'forget_authority',lambda req:calls.append('forget'))
        req=Request({'type':'http','method':'GET','path':'/api/auth/changes','headers':[], 'query_string':query})
        response=await endpoint.changes(req);stream=response.body_iterator
        assert await anext(stream)==b'retry: 5000\n\n'
        assert await anext(stream)==b'event: ready\ndata: {}\n\n'
        assert calls==['identity',('listen',str(authority['user']['id']),3),'forget','identity']
        assert await anext(stream)==b': keep-alive\n\n'
        queue.put_nowait(LIVE_ACCESS_CHANGED)
        assert await anext(stream)==notice
        assert calls.count('identity')==2
        await stream.aclose();assert len(unsubscribed)==1
    asyncio.run(scenario())


def test_account_signal_checks_only_target_sessions_and_closes_the_revoked_stream(monkeypatch):
    async def scenario():
        target = '11111111-1111-4111-8111-111111111111'
        other = '22222222-2222-4222-8222-222222222222'
        sessions = {
            'old': {'user': {'id': target, 'account_status': 'pending'},
                    'authVersion': 1, 'expiresAt': time.time() + 500},
            'recent': {'user': {'id': target, 'account_status': 'active'},
                       'authVersion': 2, 'expiresAt': time.time() + 500},
            'other': {'user': {'id': other, 'account_status': 'active'},
                      'authVersion': 1, 'expiresAt': time.time() + 500},
        }
        checks = Counter()

        async def current(req: Request):
            device = req.headers['x-fixture-device']
            checks[device] += 1
            return sessions.get(device)

        async def ready(_dsn: str) -> bool:
            return True

        bus = AccessChangeBus()
        monkeypatch.setenv('AUTH_EVENTS_DATABASE_URL', 'postgresql://fixture')
        monkeypatch.setattr(bus, 'ready', ready)
        monkeypatch.setattr(endpoint, 'bus', bus)
        monkeypatch.setattr(endpoint.core, 'current_authority', current)
        streams = {}
        try:
            for device in sessions:
                req = Request({'type': 'http', 'method': 'GET', 'path': '/api/auth/changes',
                               'query_string': b'contentEvents=1',
                               'headers': [(b'x-fixture-device', device.encode())]})
                stream = (await endpoint.changes(req)).body_iterator
                streams[device] = stream
                assert await anext(stream) == b'retry: 5000\n\n'
                assert await anext(stream) == b'event: ready\ndata: {}\n\n'

            del sessions['old']
            bus.notification(None, 0, 'la_access_changed', '{"userId":"' + target + '"}')
            assert all(queue.empty() for queue in bus.listeners[other])
            assert await anext(streams['old']) == b'event: session-revoked\ndata: {}\n\n'
            with pytest.raises(StopAsyncIteration):
                await anext(streams['old'])
            assert len(bus.listeners[target]) == 1

            bus.notify_live_access()
            live_hint = b'event: live-access-changed\ndata: {}\n\n'
            assert await anext(streams['recent']) == live_hint
            assert await anext(streams['other']) == live_hint
            assert checks == {'old': 3, 'recent': 3, 'other': 2}
        finally:
            for stream in streams.values():
                await stream.aclose()
        assert not bus.listeners

    asyncio.run(scenario())


def test_revocation_between_login_snapshot_and_listen_cannot_emit_ready(monkeypatch):
    async def scenario():
        checks=iter([{'user':{'id':'11111111-1111-4111-8111-111111111111','account_status':'active'},'authVersion':3,'expiresAt':time.time()+500},None]);closed=[]
        async def current(req):return next(checks)
        class Bus:
            async def subscribe(self,*args):return asyncio.Queue()
            async def ready(self,dsn):return True
            async def unsubscribe(self,*args):closed.append(True)
        monkeypatch.setenv('AUTH_EVENTS_DATABASE_URL','postgresql://fixture')
        monkeypatch.setattr(endpoint,'bus',Bus());monkeypatch.setattr(endpoint.core,'current_authority',current);monkeypatch.setattr(endpoint.core,'forget_authority',lambda req:None)
        response=await endpoint.changes(Request({'type':'http','method':'GET','path':'/api/auth/changes','headers':[], 'query_string':b''}))
        chunks=[chunk async for chunk in response.body_iterator]
        assert chunks==[b'retry: 5000\n\n',b'event: session-revoked\ndata: {}\n\n']
        assert closed==[True]
    asyncio.run(scenario())
