import asyncio
import logging
from unittest.mock import AsyncMock
from uuid import UUID

import pytest
from starlette.requests import Request
from app import main as core
from app import security, browser_video, step18_telegram_auth_port as telegram


def request(headers=(), scheme='http'):
    return Request({'type': 'http', 'method': 'GET', 'path': '/', 'scheme': scheme,
                    'server': ('local.example', 80), 'query_string': b'',
                    'headers': [(b'host', b'local.example'), *headers]})


@pytest.mark.parametrize('trusted,expected', [(False, 'http://local.example'), (True, 'https://proxy.example')])
def test_both_origin_consumers_share_explicit_proxy_trust(monkeypatch, trusted, expected):
    monkeypatch.setenv('TRUST_PROXY_HEADERS', 'true' if trusted else 'false')
    req = request([(b'x-forwarded-proto', b'https'), (b'x-forwarded-host', b'proxy.example')])
    redirect = asyncio.run(telegram.telegram_callback(req))
    assert redirect.headers['location'] == expected + '/login?error=telegram_intent_required'
    con = AsyncMock()
    con.fetch.return_value = []
    con.fetchrow.return_value = None
    view = asyncio.run(browser_video.studio(con, {'id': UUID(int=1)}, {'id': UUID(int=2), 'provider': 'youtube'}, req))
    assert view['embedOrigin'] == expected


@pytest.mark.parametrize('scheme,transport_headers', [
    ('http', [(b'x-forwarded-proto', b'https')]),
    ('https', []),
])
def test_https_cookie_policy_preserves_secure_without_trusting_forwarded_origin(monkeypatch, scheme, transport_headers):
    monkeypatch.setenv('TRUST_PROXY_HEADERS', 'false')
    first_party = request(transport_headers, scheme=scheme)
    iframe = request([*transport_headers, (b'sec-fetch-dest', b'iframe')], scheme=scheme)
    assert security.request_origin(first_party) == f'{scheme}://local.example'
    assert security.cookie_attrs(first_party) == ('Lax', True, False)
    assert security.cookie_attrs(iframe) == ('None', True, True)


def test_startup_warnings_once_without_changing_hard_minimum(monkeypatch, caplog):
    monkeypatch.setenv('APP_ENV', 'production')
    monkeypatch.delenv('VERCEL_ENV', raising=False)
    monkeypatch.delenv('RAILWAY_ENVIRONMENT_NAME', raising=False)
    log = logging.getLogger('uvicorn.error')
    monkeypatch.setattr(log, 'propagate', False)
    monkeypatch.setattr(log, 'handlers', [caplog.handler])
    monkeypatch.setattr(log, 'disabled', False)
    caplog.set_level(logging.WARNING, logger=log.name)
    monkeypatch.delenv('CLOUDFLARE_ORIGIN_SECRET', raising=False)
    monkeypatch.setenv('AUTH_SECRET', 'x'*16)
    monkeypatch.setattr(security, '_startup_warnings', set())
    security.warn_deployment_settings()
    security.warn_deployment_settings()
    assert sum('shorter than 32' in message for message in caplog.messages) == 1
    assert sum('unverified peer IP' in message for message in caplog.messages) == 1
    assert security.secret() == b'x'*16
    assert 'x'*16 not in caplog.text
    monkeypatch.setenv('AUTH_SECRET', 'x'*15)
    with pytest.raises(RuntimeError):
        security.secret()


def test_verified_origin_and_long_secret_need_no_warning(monkeypatch, caplog):
    monkeypatch.setenv('APP_ENV', 'production')
    monkeypatch.delenv('VERCEL_ENV', raising=False)
    monkeypatch.delenv('RAILWAY_ENVIRONMENT_NAME', raising=False)
    log = logging.getLogger('uvicorn.error')
    monkeypatch.setattr(log, 'propagate', False)
    monkeypatch.setattr(log, 'handlers', [caplog.handler])
    monkeypatch.setattr(log, 'disabled', False)
    caplog.set_level(logging.WARNING, logger=log.name)
    monkeypatch.setenv('AUTH_SECRET', 'x'*32)
    monkeypatch.setenv('CLOUDFLARE_ORIGIN_SECRET', 'y'*32)
    monkeypatch.setattr(security, '_startup_warnings', set())
    security.warn_deployment_settings()
    assert not caplog.messages
