"""Public invitations show the original bot link, without any reward side effects."""
import asyncio
from io import BytesIO

import httpx
import segno

from app import referral_preview as preview
from app.frontend_static import StaticFrontend


def test_referral_documents(monkeypatch):
    monkeypatch.setenv('TELEGRAM_BOT_USERNAME', '@demo_bot')
    monkeypatch.setenv('PUBLIC_BASE_URL', 'https://learnersarea.uz')
    code = 'xY_9-' + '2' * 19
    calls = []

    async def exists(candidate):
        calls.append(candidate)
        return candidate == code

    monkeypatch.setattr(preview, 'active_invite', exists)

    async def exercise():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=StaticFrontend()),
                                     base_url='https://untrusted.example') as client:
            path = '/invite/' + code
            for invalid in ('/invite/bad', path + '/foo', path + 'x', path + '/qr.png/extra'):
                assert (await client.get(invalid)).status_code == 404
            assert not calls
            assert (await client.get('/invite/' + 'Z' * 24)).status_code == 404
            page = await client.get(path + '?url=https://untrusted.example')
            assert page.status_code == 200
            assert 'noindex' in page.headers['X-Robots-Tag']
            assert 'untrusted.example' not in page.text
            target = 'https://t.me/demo_bot?start=r_' + code
            assert f'href="{target}"' in page.text
            assert f'property="og:image" content="https://learnersarea.uz{path}/qr.png"' in page.text
            assert 'og:description' in page.text and 'og:title' in page.text
            image = await client.get(path + '/qr.png')
            assert image.headers['content-type'] == 'image/png'
            assert image.content.startswith(b'\x89PNG\r\n\x1a\n')
            reference = BytesIO()
            segno.make_qr(target, error="m").save(reference, kind="png", scale=14, border=4,
                                                 dark="#08172e", light="#ffffff")
            assert image.content == reference.getvalue()
            monkeypatch.delenv('TELEGRAM_BOT_USERNAME')
            assert (await client.get(path)).status_code == 503

    asyncio.run(exercise())
