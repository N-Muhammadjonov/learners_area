"""Allowlisted static build and SPA documents; no repository-directory serving."""
from __future__ import annotations

import json
import logging
import mimetypes
import os
import re
import secrets
from pathlib import Path
from urllib.parse import quote
from urllib.parse import urlencode, parse_qsl
from fastapi import Request
from fastapi.responses import FileResponse, RedirectResponse, Response
from starlette.concurrency import run_in_threadpool
from . import main as core
from .security import add_security_headers, build_csp, verify_token
from .seo import robots_document, sitemap_document, public_document, private_document, canonical_home
from .seo_catalog import is_public_catalog_path, load_catalog, material_sitemap, render_catalog_page
from .runtime_config import environment

ROOT = Path(__file__).resolve().parents[3]
LOG = logging.getLogger(__name__)
PUBLIC_PAGES = frozenset(('/', '/login', '/register', '/reset-password', '/reset-password/confirm', '/auth/recovery', '/landing', '/study-plan/shared'))
PREFIXES = ('/api', '/_frontend', '/.git', '/.env', '/services', '/src', '/drizzle', '/node_modules')


def entry_destination(user: dict | None) -> str | None:
    """Restore a valid session instead of serving sign-in or marketing again."""
    if not user:
        return None
    if user['account_status'] != 'active':
        return '/pending'
    return '/app/progress' if user['role'] == 'guardian' else '/app'


def checked_asset(root, name):
    target = root / name
    resolved = target.resolve()
    if resolved.is_relative_to(root) and resolved.is_file() and not target.is_symlink():
        return resolved
    return None


class StaticFrontend:
    def __init__(self):
        self._cache = None

    def build(self):
        root = Path(os.getenv('FRONTEND_DIST', str(ROOT / 'frontend/vanilla/build'))).resolve()
        manifest = root / 'asset-manifest.json'
        try:
            stat = manifest.stat()
            key = (str(root), stat.st_mtime_ns, stat.st_size)
            if not self._cache or self._cache[0] != key:
                doc = json.loads(manifest.read_text())
                if doc.get('version') != 1 or not isinstance(doc.get('files'), dict) or not isinstance(doc.get('routes'), list):
                    return None
                self._cache = key, root, doc
            return self._cache[1:]
        except (OSError, ValueError, TypeError):
            return None

    async def __call__(self, scope, receive, send):
        req = Request(scope, receive)
        path = req.url.path
        response = None
        if req.method not in ('GET', 'HEAD'):
            response = core.j({'error': 'method_not_allowed'}, 405, {'Allow': 'GET, HEAD'})
        elif path in ('/robots.txt', '/sitemap.xml'):
            try:
                body = robots_document() if path == '/robots.txt' else sitemap_document()
                response = Response(body, media_type='text/plain' if path == '/robots.txt' else 'application/xml',
                                    headers={'Cache-Control': 'public, max-age=300'})
            except ValueError:
                response = core.j({'error': 'configuration_unavailable'}, 503, core.PRIVATE)
        elif path.startswith('/invite/'):
            from .referral_preview import preview_response
            response = await preview_response(path)
        elif path == '/ielts' or path.startswith('/ielts/'):
            if not is_public_catalog_path(path):
                response = core.j({'error': 'not_found'}, 404, core.PRIVATE)
            else:
                try:
                    home = canonical_home()
                    preview = environment() == 'preview'
                    built = await run_in_threadpool(self.build)
                    articles = built[1].get('seoArticles', []) if built else []
                    if path == '/ielts/sitemap.xml':
                        if preview:
                            body = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"/>\n'
                        else:
                            body = material_sitemap(home, await load_catalog(articles=articles))
                        response = Response(body, media_type='application/xml', headers={'Cache-Control': 'public, max-age=0, must-revalidate'})
                    else:
                        category = path.split('/')[2] if path != '/ielts' else None
                        entries = await load_catalog(category, articles=articles) if category else []
                        html = render_catalog_page(home, path, entries, preview=preview)
                        response = (Response(html, media_type='text/html', headers={
                            'Cache-Control': 'public, max-age=0, must-revalidate',
                            'Content-Security-Policy': build_csp(req, secrets.token_hex(16))})
                            if html is not None else core.j({'error': 'not_found'}, 404, core.PRIVATE))
                except Exception as exc:
                    LOG.warning('Public catalogue unavailable: %s', type(exc).__name__)
                    response = core.j({'error': 'configuration_unavailable'}, 503, core.PRIVATE)
        elif path in ('/health', '/healthz'):
            response = core.j({'ok': True, 'service': 'learners-area-fastapi'}, headers=core.PRIVATE)
        elif path == '/readyz':
            try:
                db = await core.pool()
                async with db.acquire() as con:
                    await con.fetchval('SELECT 1')
                    from .rate_limit import ready as rate_ready
                    await rate_ready(con)
                ready = await run_in_threadpool(self.build) is not None
                response = core.j({'ok': True, 'frontend': ready}, 200 if ready else 503, core.PRIVATE)
            except Exception as exc:
                response = core.db_failure(exc)
        elif any(path == p or path.startswith(p + '/') for p in PREFIXES):
            response = core.j({'error': 'not_found'}, 404)
        elif ('\\' in path or '%' in path or any(ord(c) < 32 for c in path)
              or any(part.startswith('.') for part in path.split('/') if part)):
            response = core.j({'error': 'not_found'}, 404)
        else:
            built = await run_in_threadpool(self.build)
            if not built:
                response = core.j({'error': 'frontend_build_missing'}, 503, core.PRIVATE)
            else:
                root, manifest = built
                redirect = None
                for rule in manifest.get('redirects',[]):
                    source,destination = rule['source'],rule['destination']
                    prefix = source.removesuffix('/:path*')
                    if path==source or source.endswith('/:path*') and path.startswith(prefix+'/'):
                        tail = path[len(prefix)+1:] if source.endswith('/:path*') else ''
                        redirect = destination.replace(':path*',tail)
                        break
                if (redirect or path)=='/app/reading':
                    policy_path = 'js/generated/reading-legacy-map.json'
                    policy_file = root / policy_path if policy_path in manifest['files'] else ROOT / 'frontend/vanilla' / policy_path
                    policy = json.loads(policy_file.read_text())
                    tab=req.query_params.get('tab')
                    has_filter=any(req.query_params.get(k) for k in policy['filters'])
                    destination=policy['aliases'].get(tab) or (
                        policy['filterDestination'] if tab!=policy['retiredTab'] and has_filter else policy['default'])
                    keep=[(k,v) for k,v in req.query_params.multi_items() if k!='tab']
                    redirect='/app/reading/'+destination+('?' + urlencode(keep) if keep else '')
                    response = RedirectResponse(redirect,307,headers=core.PRIVATE)
                elif redirect:
                    target_path,_,search=redirect.partition('?')
                    params=dict(parse_qsl(req.url.query));params.update(dict(parse_qsl(search)))
                    response=RedirectResponse(target_path+('?' + urlencode(params) if params else ''),307,headers=core.PRIVATE)
                name = path.lstrip('/')
                versioned = False
                if re.fullmatch(r'riwi-speech-assets/parts/[a-f0-9]{16}-\d{3}\.bin',name):
                    name='js/vendor/riwi-speech/'+name.removeprefix('riwi-speech-assets/');versioned=True
                if name.startswith('assets/'):
                    parts = name.split('/',2)
                    if len(parts)!=3 or parts[1]!=manifest.get('revision'):
                        response = core.j({'error':'asset_version_changed'},404,
                            {'Cache-Control':'no-store','X-Learners-Asset-Version':manifest.get('revision','')})
                    else:
                        name=parts[2];versioned=True
                if response is not None:
                    pass
                elif name in manifest['files'] and name != 'index.html':
                    # Reading assets contain learning material, not public SEO metadata.
                    protected_asset = (name.startswith(('modules/reading/article-assets/', 'modules/reading/passage-assets/'))
                                       or name == 'modules/reading/articles-data.js')
                    if protected_asset:
                        try:
                            viewer = await core.current_user(req, active=True)
                            if not viewer or viewer['role'] == 'guardian':
                                response = core.j({'error': 'unauthenticated'}, 401, core.PRIVATE)
                        except Exception as exc:
                            response = core.db_failure(exc)
                    target = await run_in_threadpool(checked_asset, root, name) if response is None else None
                    if target:
                        row=manifest['files'][name]
                        cache=('private, no-store' if protected_asset else
                               'public, max-age=31536000, immutable' if versioned else 'public, max-age=0, must-revalidate')
                        accepts={part.split(';',1)[0].strip():part for part in req.headers.get('accept-encoding','').lower().split(',')}
                        gzip_allowed='gzip' in accepts and not re.search(r'q\s*=\s*0(?:\.0*)?\s*(?:;|$)',accepts['gzip'])
                        compressed = None
                        if row.get('gzip') and gzip_allowed and 'range' not in req.headers:
                            compressed = await run_in_threadpool(checked_asset, root, row['gzip'])
                        etag='"'+(row.get('gzipSha256',row['sha256']+'-gzip') if compressed else row['sha256'])+'"'
                        headers={'Cache-Control':cache,'ETag':etag,'Vary':'Accept-Encoding','X-Learners-Asset-Version':manifest.get('revision','')}
                        media_type=mimetypes.guess_type(name)[0] or 'application/octet-stream'
                        range_hdr=req.headers.get('range','')
                        if name == 'js/vendor/riwi-speech/qa/index.html' or re.fullmatch(r'modules/reading/(?:article|passage)-assets/[a-z0-9-]+\.html', name):
                            # Trusted standalone pages use the same strict nonce
                            # policy as the app, without a cacheable per-request nonce.
                            nonce=secrets.token_hex(16)
                            html=re.sub(r'<script\b',f'<script nonce="{nonce}"',await run_in_threadpool(target.read_text))
                            response=Response(html,media_type='text/html',headers={
                                **core.PRIVATE,'Content-Security-Policy':build_csp(req,nonce)})
                        elif etag in [value.strip() for value in req.headers.get('if-none-match','').split(',')]:
                            response=Response(status_code=304,headers=headers)
                        elif compressed:
                            response=FileResponse(compressed,media_type=media_type,headers={**headers,'Content-Encoding':'gzip'})
                        else:
                            # Starlette streams bounded byte ranges in its file worker.
                            # Avoid read_bytes(): even a ten-byte request previously
                            # allocated/read the complete asset on the event loop.
                            # Its range handler also preserves If-Range semantics.
                            response=FileResponse(target,media_type=media_type,headers=headers)
                else:
                    matched = path in PUBLIC_PAGES or any(
                        re.fullmatch(pattern, path) for pattern in manifest['routes'])
                    if matched:
                        user = None
                        if path in ('/', '/login') and verify_token(req.cookies.get(core.SESSION_COOKIE)):
                            try:
                                user = await core.current_user(req)
                            except Exception as exc:
                                # Session recovery is optional on these public pages.
                                LOG.warning('Public entry session lookup unavailable: %s', type(exc).__name__)
                            destination = entry_destination(user)
                            if destination:
                                response = RedirectResponse(destination, 303, headers=core.PRIVATE)
                        if response is None and path not in PUBLIC_PAGES:
                            try:
                                user = await core.current_user(req)
                            except Exception as exc:
                                response = core.db_failure(exc)
                            if response is None:
                                if not user:
                                    response = RedirectResponse('/login?next=' + quote(path + ('?' + req.url.query if req.url.query else ''), safe=''), 303)
                                elif user['account_status'] != 'active' and path != '/pending':
                                    response = RedirectResponse('/pending', 303)
                                elif path == '/pending' and user['account_status'] == 'active':
                                    response = RedirectResponse('/app', 303)
                                elif user['role']=='guardian' and user['account_status']=='active' and path not in ('/app/progress','/app/leaderboard','/app/payments'):
                                    response = RedirectResponse('/app/progress',303)
                                elif path.startswith('/app/owner') and user['role'] != 'owner':
                                    response = RedirectResponse('/app', 303)
                                elif path.startswith('/app/admin') and not re.match(r'^/app/admin/(materials|video-lessons)(/|$)',path) and user['role'] not in ('admin','owner'):
                                    response = RedirectResponse('/app',303)
                                elif re.match(r'^/app/(management|teacher|admin)(/|$)', path) and user['role'] not in ('teacher', 'admin', 'owner'):
                                    response = RedirectResponse('/app', 303)
                        if response is None:
                            nonce = secrets.token_hex(16)
                            html = await run_in_threadpool((root / 'index.html').read_text)
                            try:
                                html = public_document(html) if path == '/' else private_document(html)
                                html = re.sub(r'<script\b', f'<script nonce="{nonce}"', html)
                                response = Response(html, media_type='text/html', headers={
                                    **core.PRIVATE, 'Content-Security-Policy': build_csp(req, nonce),
                                    **({'X-Robots-Tag': 'noindex, nofollow'} if path == '/study-plan/shared' else {})})
                            except ValueError:
                                response = core.j({'error': 'configuration_unavailable'}, 503, core.PRIVATE)
                if response is None:
                    response = core.j({'error': 'not_found'}, 404)
        add_security_headers(response, req)
        await response(scope, receive, send)
