"""The public catalogue contains titles and access links, never protected learning payloads."""
import xml.etree.ElementTree as ET

import pytest
from fastapi.testclient import TestClient
from app import frontend_static, main as core
from app.asgi import application
from app.seo_catalog import Entry, CATEGORIES, render_catalog_page, material_sitemap, is_public_catalog_path

client = TestClient(application)
ITEM = Entry('reading', 'fixture-reading', 'The Science of Sleep',
             '/app/reading/general/00000000-0000-0000-0000-000000000123?passage=1')


@pytest.fixture(autouse=True)
def public_fixture(monkeypatch):
    for key in ('PUBLIC_BASE_URL','NEXT_PUBLIC_APP_URL','APP_ENV','VERCEL_ENV','RAILWAY_ENVIRONMENT_NAME'):
        monkeypatch.delenv(key, raising=False)

    async def catalogue(category=None, *, articles=()):
        return [ITEM] if category in (None, 'reading') else []

    monkeypatch.setattr(frontend_static, 'load_catalog', catalogue)


def test_anonymous_catalogue_is_rendered_without_javascript_or_session():
    for agent in ('Googlebot','bingbot','YandexBot','Mozilla/5.0 Safari/605.1.15'):
        response = client.get(ITEM.path, headers={'user-agent':agent,'host':'untrusted.example'})
        assert response.status_code == 200
        assert response.headers['x-robots-tag'] == 'index, follow'
        assert '<h1>The Science of Sleep' in response.text
        assert 'IELTS Reading Answers' in response.text
        assert 'https://learnersarea.uz'+ITEM.path in response.text
        assert 'untrusted.example' not in response.text
        assert 'Sign in required' in response.text
        assert ITEM.destination in response.text
        assert '<script' not in response.text
    assert not client.head(ITEM.path).content


def test_sitemap_and_category_links_contain_materials_but_no_private_urls():
    root = client.get('/ielts')
    assert root.status_code == 200
    for category in CATEGORIES:
        assert f'href="/ielts/{category}"' in root.text
    category = client.get('/ielts/reading')
    assert category.status_code == 200 and ITEM.path in category.text
    sitemap = client.get('/ielts/sitemap.xml')
    assert sitemap.status_code == 200
    locations = [e.text for e in ET.fromstring(sitemap.text).iter('{http://www.sitemaps.org/schemas/sitemap/0.9}loc')]
    assert 'https://learnersarea.uz'+ITEM.path in locations
    assert len(locations) == len(set(locations))
    assert all(url.startswith('https://learnersarea.uz/ielts') for url in locations)
    assert 'Sitemap: https://learnersarea.uz/ielts/sitemap.xml' in client.get('/robots.txt').text


def test_unknown_pages_are_not_indexable_and_preview_remains_closed(monkeypatch):
    for path in ('/ielts/nonexistent','/ielts/reading/unknown','/ielts/reading/x/y'):
        response = client.get(path)
        assert response.status_code == 404
        assert response.headers['x-robots-tag'].startswith('noindex')
    monkeypatch.setenv('APP_ENV','preview')
    response = client.get(ITEM.path)
    assert response.status_code == 200
    assert 'noindex' in response.headers['x-robots-tag'] and 'noindex' in response.text
    assert not list(ET.fromstring(client.get('/ielts/sitemap.xml').text))
    assert client.get('/robots.txt').text == 'User-agent: *\nDisallow: /\n'


def test_catalogue_renders_untrusted_title_as_text_and_has_stable_unique_paths():
    a = Entry('reading','a','<script>alert(1)</script>','/app/reading/general/one')
    b = Entry('reading','b',a.title,'/app/reading/general/two')
    assert a.path != b.path and is_public_catalog_path(a.path)
    html = render_catalog_page('https://learnersarea.uz/',a.path,[a,b])
    assert '<script>' not in html and '&lt;script&gt;' in html
    assert len(list(ET.fromstring(material_sitemap('https://learnersarea.uz/',[a,b])))) == len(CATEGORIES)+3


def test_catalogue_link_does_not_replace_existing_login_gate(monkeypatch):
    async def anonymous(*args,**kwargs):
        return None
    monkeypatch.setattr(core,'current_user',anonymous)
    response=client.get(ITEM.destination,follow_redirects=False)
    assert response.status_code == 303
    assert response.headers['location'].startswith('/login?next=')
    assert response.headers['x-robots-tag'].startswith('noindex')
