import asyncio
import importlib.util
import json
import re
from pathlib import Path

import httpx
from app.frontend_static import StaticFrontend
from app import main as core


def builder():
    path=Path(__file__).resolve().parents[3]/'scripts/build_native_assets.py'
    spec=importlib.util.spec_from_file_location('asset_builder',path)
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
    return module


def fixture(tmp_path):
    files={'index.html':'<!doctype html><html><head><link rel="stylesheet" href="/css/global.css"></head><body><script type="module" src="/js/main.js"></script></body></html>',
        'js/main.js':"import {value} from './child.js'; console.log(value);",
        'js/child.js':'/*! retained license */\nexport const value = '+json.dumps('abc'*2000)+';',
        'js/generated/view-registry.js':'export default [];',
        'js/vendor/riwi-speech/qa/index.html':'<!doctype html><script type="module" src="probe.js"></script>',
        **{f'modules/reading/article-assets/{slug}.html':'<!doctype html><script>window.articleReady=true</script>' for slug in ('plastic-bags','advertising','remote-work-wars','unemployment','food-market-growth','dreams','science-education','gen-z-success')},
        'css/global.css':'/* removable */\n.a { color: green; margin: 0; }\n'*50,
        'css/fonts.css':'body { font-family: sans-serif; }',
        'routes.json':json.dumps({'version':1,'routes':['/app/test'],'redirects':[]})}
    for name,content in files.items():
        path=tmp_path/name;path.parent.mkdir(parents=True,exist_ok=True);path.write_text(content)
    result=builder().build(tmp_path)
    return result,json.loads((tmp_path/'build/asset-manifest.json').read_text())


def test_build_is_versioned_deterministic_minified_and_python_only(tmp_path):
    first,manifest=fixture(tmp_path)
    second=builder().build(tmp_path)
    assert first==second
    assert first['nodeRequired'] is False
    assert first['transferBytes']<first['inputBytes']
    html=(tmp_path/'build/index.html').read_text()
    assert '/assets/'+first['revision']+'/js/main.js' in html
    assert 'name="la-build"' in html
    assert '/*! retained license */' in (tmp_path/'build/js/child.js').read_text()
    assert manifest['files']['js/child.js']['gzipBytes']<manifest['files']['js/child.js']['bytes']
    (tmp_path/'js/child.js').write_text('export const value=2;')
    assert builder().build(tmp_path)['revision']!=first['revision']


def test_static_headers_gzip_etag_range_and_stale_deployment(tmp_path,monkeypatch):
    info,manifest=fixture(tmp_path);monkeypatch.setenv('FRONTEND_DIST',str(tmp_path/'build'))
    async def run():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=StaticFrontend()),base_url='https://fixture.invalid') as client:
            url='/assets/'+info['revision']+'/js/child.js'
            response=await client.get(url,headers={'accept-encoding':'gzip'})
            assert response.status_code==200
            assert response.headers['content-encoding']=='gzip'
            assert 'immutable' in response.headers['cache-control']
            assert response.headers['vary']=='Accept-Encoding'
            assert response.content==(tmp_path/'build/js/child.js').read_bytes()
            repeated=await client.get(url,headers={'accept-encoding':'gzip','if-none-match':response.headers['etag']})
            assert repeated.status_code==304 and not repeated.content
            plain=await client.get(url,headers={'accept-encoding':'gzip;q=0'})
            assert 'content-encoding' not in plain.headers
            ranged=await client.get(url,headers={'Range':'bytes=0-9','accept-encoding':'gzip'})
            assert ranged.status_code==206
            assert ranged.content==plain.content[:10]
            assert 'content-encoding' not in ranged.headers
            assert not (await client.head(url)).content
            legacy=await client.get('/js/child.js')
            assert 'immutable' not in legacy.headers['cache-control']
            old=await client.get('/assets/00000000000000000000/js/child.js')
            assert old.status_code==404 and old.headers['cache-control']=='no-store'
            assert old.headers['x-learners-asset-version']==info['revision']
            document=await client.get('/')
            assert document.headers['cache-control']=='private, no-store'
            assert 'Content-Security-Policy' in document.headers
            assert 'nonce=' in document.text
            probe=await client.get('/js/vendor/riwi-speech/qa/index.html')
            nonce=re.search(r'nonce="([a-f0-9]+)"',probe.text)[1]
            assert "'nonce-"+nonce+"'" in probe.headers['content-security-policy']
            assert "'strict-dynamic'" in probe.headers['content-security-policy']
            assert probe.headers['cache-control']=='private, no-store'
            async def anonymous(*args, **kwargs): return None
            monkeypatch.setattr(core, 'current_user', anonymous)
            for path in ('/modules/reading/article-assets/plastic-bags.html', '/assets/'+info['revision']+'/modules/reading/article-assets/plastic-bags.html'):
                denied=await client.get(path)
                assert denied.status_code==401 and denied.headers['cache-control']=='private, no-store'
            async def active(*args, **kwargs): return {'role':'student','account_status':'active'}
            monkeypatch.setattr(core, 'current_user', active)
            for slug in ('plastic-bags','advertising','remote-work-wars','unemployment','food-market-growth','dreams','science-education','gen-z-success'):
                article=await client.get(f'/modules/reading/article-assets/{slug}.html')
                article_nonce=re.search(r'nonce="([a-f0-9]+)"',article.text)[1]
                assert "'nonce-"+article_nonce+"'" in article.headers['content-security-policy']
                assert article.headers['cache-control']=='private, no-store'
            assert (await client.get('/assets/'+info['revision']+'/.gzip/js/child.js.gz')).status_code==404
    asyncio.run(run())


def test_reading_legacy_redirect_preserves_query_and_uses_active_products(tmp_path,monkeypatch):
    fixture(tmp_path)
    monkeypatch.setenv('FRONTEND_DIST',str(tmp_path/'build'))

    async def run():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=StaticFrontend()),
                                     base_url='https://fixture.invalid') as client:
            for query, expected in [
                ('','/app/reading/academic'),
                ('?tab=general','/app/reading/academic'),
                ('?tab=types&page=2&type=matching','/app/reading/general?page=2&type=matching'),
                ('?tab=practice&source=legacy','/app/reading/academic?source=legacy'),
                ('?q=sea&topic=travel&status=new&page=2','/app/reading/general?q=sea&topic=travel&status=new&page=2'),
            ]:
                response=await client.get('/app/reading'+query)
                assert response.status_code==307
                assert response.headers['location']==expected
                assert response.headers['cache-control']=='private, no-store'
    asyncio.run(run())


def test_old_chunk_fails_after_build_replacement_and_stable_head_reports_new_revision(tmp_path,monkeypatch):
    first,_=fixture(tmp_path)
    monkeypatch.setenv('FRONTEND_DIST',str(tmp_path/'build'))

    async def run():
        origin=StaticFrontend()
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=origin),
                                     base_url='https://fixture.invalid') as client:
            old_url='/assets/'+first['revision']+'/js/child.js'
            assert first['revision'] in (await client.get('/')).text
            (tmp_path/'js/child.js').write_text('export const value=2;')
            second=builder().build(tmp_path)
            assert second['revision']!=first['revision']
            failed=await client.get(old_url)
            assert failed.status_code==404
            assert failed.headers['cache-control']=='no-store'
            latest=await client.head('/js/main.js',headers={'cache-control':'no-cache'})
            assert latest.headers['x-learners-asset-version']==second['revision']
            assert latest.status_code==200 and not latest.content
            assert (await client.get('/assets/'+second['revision']+'/js/child.js')).status_code==200
    asyncio.run(run())


def test_action_surfaces_still_target_descendants_after_minification():
    from rcssmin import cssmin

    root = Path(__file__).resolve().parents[3]
    source = (root / 'frontend/vanilla/modules/shared/actions.css').read_text()
    built = cssmin(source, keep_bang_comments=True)
    # Losing this space turns "inside the landing" into "is the landing".
    for host in ('[data-native-landing]', '[data-ui-system]', '.la-auth-card'):
        selectors = re.findall(re.escape(host) + r'\s+\*?:is\(', source)
        assert selectors, host
        assert len(re.findall(re.escape(host) + r'\s+\*?:is\(', built)) == len(selectors), host
