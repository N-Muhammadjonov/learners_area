"""Learners Area FastAPI backend with complete HTTP route inventory."""
from __future__ import annotations

import json
import logging
import os
import re
import uuid
import asyncio
from datetime import datetime, timezone
from typing import Any
from urllib.parse import urlsplit
from contextlib import AsyncExitStack, asynccontextmanager

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import JSONResponse, Response
from starlette.datastructures import MutableHeaders
from starlette.requests import ClientDisconnect
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from .db import db_failure, pool, row_to_dict, close_pool
from .runtime_config import environment as runtime_environment
from .auth_validation import validate as validate_auth
from .access_paths import branch_path_allowed, guardian_path_allowed
from .request_lifecycle import control, run_blocking, WorkBusy, unavailable
from .rate_limit import client_key, async_counter as counter, too_many, async_reset as reset, reserve, release
from .security import (SESSION_COOKIE, SESSION_TTL, apply_security_headers,
                       check_origin, clear_session_cookie, issue_token, normalize_origin,
                       verify_token, write_cookie)

LOG = logging.getLogger(__name__)

router = APIRouter()

PRIVATE = {'Cache-Control': 'private, no-store'}
SESSION_COLS = '''id,name,email,role,account_status,locale,onboarding_completed_at,status_reason,auth_version'''


def j(data: dict, status: int = 200, headers: dict | None = None) -> JSONResponse:
    return JSONResponse(data, status_code=status, headers=headers)


def uuid_value(value: str):
    try: return uuid.UUID(str(value))
    except (ValueError, TypeError): return None


async def payload(req: Request):
    try: return await req.json()
    except (ValueError, UnicodeDecodeError, ClientDisconnect): return None


def is_email(value):
    return isinstance(value, str) and len(value) <= 320 and re.match(r'^[^\s@]+@[^\s@]+\.[^\s@]+$', value)


def auth_policy() -> dict:
    verified = False
    base = os.environ.get('PUBLIC_BASE_URL', '')
    normalized = normalize_origin(base)
    if normalized and normalized.startswith('https://') and normalized == os.environ.get('TELEGRAM_AUTH_E2E_VERIFIED_ORIGIN'):
        verified = True
    telegram_only = bool(os.environ.get('PUBLIC_AUTH_MODE') == 'telegram-only' and verified and
                         os.environ.get('TELEGRAM_BOT_TOKEN', '').strip() and os.environ.get('TELEGRAM_BOT_USERNAME', '').strip())
    return {'telegramOnly': telegram_only, 'passwordEnabled': not telegram_only, 'googleEnabled': not telegram_only}


def auth_disabled():
    return j({'error': 'authentication_method_disabled'}, 403, {'Cache-Control': 'no-store'})


async def _load_authority(req: Request):
    token = verify_token(req.cookies.get(SESSION_COOKIE))
    if not token: return None
    identifier = uuid_value(token['sub'])
    if identifier is None: return None
    query = """SELECT id, name, email, role, account_status, locale,
                       onboarding_completed_at, status_reason, auth_version
                FROM users
                WHERE id = $1 AND auth_version = $2
                  AND NOT EXISTS (SELECT 1 FROM auth_session_revocations r
                    WHERE r.token_hash = $3 AND r.user_id = $1 AND r.expires_at > NOW())
                LIMIT 1"""
    params = identifier, token['authVersion'], token['sessionKey']
    shared_connection = getattr(req, 'scope', {}).get('state', {}).get('_la_read_connection')
    if shared_connection is None:
        conn_pool = await pool()
        async with conn_pool.acquire() as conn:
            row = await conn.fetchrow(query, *params)
    else:
        conn = await shared_connection()
        row = await conn.fetchrow(query, *params)
    if not row: return None
    user = dict(row)
    if user['role'] == 'guardian':
        # Parent Connect: a guardian may reach ONLY the guardian allow-list. Enforced here, once, for every
        # route that resolves the session, so no student/staff endpoint can ever serve a guardian.
        if req.url.path.startswith('/api/') and not guardian_path_allowed(req.url.path):
            raise HTTPException(403, 'forbidden')
    if user['role'] == 'branch_admin' and req.url.path.startswith('/api/'):
        if not branch_path_allowed(req.url.path):
            raise HTTPException(403, 'forbidden')
    return {'user': user, 'expiresAt': token['expiresAt'], 'sessionKey': token['sessionKey'], 'authVersion': token['authVersion']}


def forget_authority(req: Request):
    """Long-lived event handshakes can explicitly request a fresh snapshot."""
    state = req.scope.setdefault('state', {})
    state.pop('_la_authority', None)


async def current_authority(req: Request):
    """Deduplicate identity reads inside ONE HTTP request; never across requests."""
    scope = getattr(req, 'scope', None)
    if not isinstance(scope, dict):
        return await _load_authority(req)
    state = scope.setdefault('state', {})
    cookie = req.cookies.get(SESSION_COOKIE)
    cached = state.get('_la_authority')
    if cached is None or cached[0] != cookie:
        cached = (cookie, asyncio.create_task(_load_authority(req)))
        state['_la_authority'] = cached
    return await cached[1]


@asynccontextmanager
async def authenticated_read(req: Request):
    """Lend one connection to authorization and a bounded SQL-only read."""
    state = req.scope.setdefault('state', {})
    async with AsyncExitStack() as resources:
        conn = None

        async def connection():
            nonlocal conn
            if conn is None:
                conn = await resources.enter_async_context((await pool()).acquire())
            return conn

        state['_la_read_connection'] = connection
        try:
            yield connection
        finally:
            del state['_la_read_connection']


async def current_user(req: Request, active=False):
    authority = await current_authority(req)
    if not authority: return None
    user = authority['user']
    if active and user['account_status'] != 'active': return None
    return user


def auth_error():
    return j({'error': 'unauthenticated'}, 401)


class SecureTransport:
    """Enforce API origins and headers without wrapping streaming responses."""

    def __init__(self, app: ASGIApp):
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope['type'] != 'http':
            await self.app(scope, receive, send)
            return

        request = Request(scope)
        started = False

        async def send_secured(message: Message) -> None:
            nonlocal started
            if message['type'] == 'http.response.start':
                apply_security_headers(MutableHeaders(scope=message), request)
                started = True
            await send(message)

        if scope['path'].startswith('/api/'):
            allowed, reason = check_origin(request)
            if not allowed:
                response = j({'error': 'invalid_origin', 'reason': reason}, 403)
                await response(scope, receive, send_secured)
                return

        try:
            await self.app(scope, receive, send_secured)
        except Exception as exc:
            if started:
                raise
            from .db import is_database_unavailable
            if isinstance(exc, WorkBusy):
                response = unavailable()
            elif isinstance(exc, (OSError, TimeoutError)) or is_database_unavailable(exc):
                response = db_failure(exc)
            else:
                LOG.exception('Unhandled API exception')
                response = j({'error': 'internal_server_error'}, 500)
            await response(scope, receive, send_secured)


@router.get('/api/version')
async def version():
    commit = next((v.strip() for name in ('APP_COMMIT_SHA', 'VERCEL_GIT_COMMIT_SHA', 'RAILWAY_GIT_COMMIT_SHA')
                   if (v := os.getenv(name, '').strip())), None)
    region = next((v.strip() for name in ('APP_REGION', 'VERCEL_REGION') if (v := os.getenv(name, '').strip())), None)
    environment = runtime_environment()
    if environment == 'test': environment = 'development'
    return j({'commit': commit, 'shortCommit': commit[:7] if commit else None,
              'region': region, 'environment': environment}, headers={'Cache-Control': 'no-store'})


@router.post('/api/locale')
async def locale(req: Request):
    body = await payload(req)
    value = body.get('locale') if isinstance(body, dict) else None
    if value not in ('en', 'uz'):
        return j({'error': 'invalid_locale'}, 400)
    response = j({'ok': True})
    write_cookie(response, req, 'la_locale', value, 365 * 86400)
    return response


@router.post('/api/theme')
async def theme(req: Request):
    body = await payload(req)
    value = body.get('theme') if isinstance(body, dict) else None
    if value not in ('day', 'night'):
        return j({'error': 'invalid_theme'}, 400)
    response = j({'ok': True, 'theme': value})
    write_cookie(response, req, 'la_theme', value, 365 * 86400)
    return response


async def _authenticate(req: Request, recovery_only: bool = False):
    if not recovery_only and not auth_policy()['passwordEnabled']:
        return auth_disabled()
    body, error = validate_auth(await payload(req), 'login')
    if error: return j({'error': error}, 400)
    email = body['email']
    password = body['password']
    k = email
    ip = client_key(req)
    # Reserve before password hashing so concurrent replicas cannot all pass a
    # read-only pre-check. Successful logins release their own IP reservation.
    ip_slot = await reserve('login_ip', ip)
    if ip_slot.retry_after:return too_many(ip_slot.retry_after)
    try:
        account_slot = await reserve('login_account', k)
    except Exception:
        await asyncio.gather(release(ip_slot), return_exceptions=True)
        raise
    if account_slot.retry_after:
        await release(ip_slot)
        return too_many(account_slot.retry_after)
    try:
        conn_pool = await pool()
        async with conn_pool.acquire() as conn:
            user = await conn.fetchrow('''
              SELECT id, email, password_hash, role, name, locale,
                     onboarding_completed_at, account_status, auth_version
              FROM users WHERE email=$1 LIMIT 1''', email)
        # Same bcrypt decoy hash as the source: nonexistent email performs bcrypt.
        import bcrypt
        decoy = '$2a$12$NpanVw6DUsaA2WX2Obipc.94Av8DHYf.iT6gFPkLre9PfSqKIuYLe'
        stored = user['password_hash'] if user else None
        try:
            valid = await run_blocking(bcrypt.checkpw, password.encode('utf-8'), (stored or decoy).encode()) if len(password) <= 10000 else False
        except ValueError:
            valid = False
    except Exception:
        # A server/storage failure must not use up the learner's failed-login
        # allowance. Release only our slots and retain the original error.
        await asyncio.gather(release(ip_slot), release(account_slot), return_exceptions=True)
        raise
    valid = bool(valid and stored)
    if not valid or not user or (recovery_only and not (user['account_status'] == 'active' and user['role'] in ('admin', 'owner'))):
        return j({'error': 'invalid_credentials'}, 401)
    await reset('login_account', k, window=account_slot.window)
    await release(ip_slot)
    token = issue_token(dict(user))
    response = j({'ok': True, 'onboarded': bool(user['onboarding_completed_at']),
                  'accountStatus': user['account_status']}, headers={'Cache-Control': 'no-store'})
    clear_session_cookie(response, req)
    write_cookie(response, req, SESSION_COOKIE, token, SESSION_TTL, http_only=True)
    return response


@router.post('/api/auth/login')
async def login(req: Request):
    return await _authenticate(req)


@router.post('/api/auth/recovery/login')
async def recovery_login(req: Request):
    return await _authenticate(req, recovery_only=True)


async def create_access_request(user_id, message=None):
    """The access-request side effects: audit + owner/admin notification."""
    conn_pool = await pool()
    async with conn_pool.acquire() as conn, conn.transaction():
        applicant=await conn.fetchrow('SELECT account_status FROM users WHERE id=$1 FOR UPDATE',user_id)
        if not applicant or applicant['account_status'] not in ('pending','rejected'):
            return None,False,applicant['account_status'] if applicant else None
        existing=await conn.fetchval("""SELECT id FROM access_requests WHERE user_id=$1
            AND status='pending' ORDER BY created_at DESC,id DESC LIMIT 1""",user_id)
        if existing:
            return existing,True,applicant['account_status']
        row = await conn.fetchrow("""INSERT INTO access_requests(user_id,message,status)
                                      VALUES($1,$2,'pending') RETURNING id""", user_id, message)
        await conn.execute("""UPDATE users SET account_status='pending',status_updated_at=NOW(),status_reason=NULL
                              WHERE id=$1""", user_id)
        await conn.execute("""INSERT INTO audit_log(actor_user_id,action,target_type,target_id)
                              VALUES($1,'access.requested','access_request',$2)""", user_id, str(row['id']))
        await conn.execute("""INSERT INTO notifications(user_id,type,title,body,href,payload)
            SELECT id,'ACCESS_REQUESTED','New access request',
                   'An applicant is waiting for approval.','/app/admin/admissions',
                   jsonb_build_object('requestId',$1::text)
            FROM users WHERE role IN ('admin','owner') AND account_status='active'""", str(row['id']))
        return row['id'],False,'pending'


@router.post('/api/auth/register')
async def register(req: Request):
    if not auth_policy()['passwordEnabled']:
        return auth_disabled()
    delay = await counter('register', client_key(req), consume=True)
    if delay: return too_many(delay)
    body, error = validate_auth(await payload(req), 'register')
    if error: return j({'error': error}, 400)
    name, email, password, gender = (body[key] for key in ('name', 'email', 'password', 'gender'))
    conn_pool = await pool()
    async with conn_pool.acquire() as conn:
        existing = await conn.fetchval('SELECT 1 FROM users WHERE email=$1', email)
        if existing: return j({'error': 'email_taken'}, 409)
    import bcrypt
    pw_hash = (await run_blocking(bcrypt.hashpw, password.encode(), bcrypt.gensalt(rounds=12))).decode()
    async with conn_pool.acquire() as conn:
        locale = req.cookies.get('la_locale')
        locale = locale if locale in ('uz', 'en') else 'uz'
        try:
            user = await conn.fetchrow('''INSERT INTO users(name,gender,email,password_hash,role,locale)
                                          VALUES($1,$2,$3,$4,'student',$5)
                                          RETURNING id,role,name,locale,account_status,auth_version,onboarding_completed_at''',
                                       name, gender, email, pw_hash, locale)
        except Exception as exc:
            if getattr(exc, 'sqlstate', '') == '23505': return j({'error': 'email_taken'}, 409)
            raise
    if not user: return j({'error': 'Could not create account'}, 500)
    # Registration remains valid even if queue insertion cannot complete.
    try:
        await create_access_request(user['id'])
    except Exception:
        LOG.exception('Could not enqueue access request')
    token = issue_token(dict(user))
    response = j({'ok': True, 'onboarded': False, 'accountStatus': user['account_status']})
    clear_session_cookie(response, req)
    write_cookie(response, req, SESSION_COOKIE, token, SESSION_TTL, http_only=True)
    return response


@router.post('/api/auth/logout')
async def logout(req: Request):
    session = verify_token(req.cookies.get(SESSION_COOKIE))
    if session:
        try:
            conn_pool = await pool()
            async with conn_pool.acquire() as conn:
                async with conn.transaction():
                    await conn.execute('''INSERT INTO auth_session_revocations(token_hash,user_id,expires_at)
                      VALUES($1,$2,to_timestamp($3)) ON CONFLICT DO NOTHING''',
                                       session['sessionKey'], uuid.UUID(session['sub']), session['expiresAt'])
                    await conn.execute('''DELETE FROM auth_session_revocations WHERE token_hash IN
                      (SELECT token_hash FROM auth_session_revocations WHERE expires_at <= NOW()
                       ORDER BY expires_at LIMIT 100)''')
                    await conn.fetchval("SELECT pg_notify('la_access_changed',$1)", json.dumps({'userId': session['sub']}))
        except Exception:
            return j({'error': 'logout_unavailable'}, 503, PRIVATE)
    response = j({'ok': True}, headers=PRIVATE)
    clear_session_cookie(response, req)
    return response


@router.get('/api/auth/state')
async def auth_state(req: Request):
    authority = await current_authority(req)
    if not authority: return j({'error': 'unauthenticated'}, 401, PRIVATE)
    user = authority['user']
    return j({'ok': True, 'role': user['role'], 'accountStatus': user['account_status'],
              'expiresAt': authority['expiresAt']}, headers=PRIVATE)


@router.patch('/api/profile')
async def profile_patch(req: Request):
    user = await current_user(req, active=True)
    if not user: return auth_error()
    body = await payload(req)
    if (not isinstance(body, dict) or set(body) != {'name'} or not isinstance(body.get('name'), str)
        or not (2 <= len(body['name'].strip()) <= 200)):
        return j({'error': 'invalid_input'}, 400)
    name = body['name'].strip()
    conn_pool = await pool()
    async with conn_pool.acquire() as conn:
        updated = await conn.fetchval('UPDATE users SET name=$1 WHERE id=$2 RETURNING name', name, user['id'])
    if updated is None: return j({'error': 'not_found'}, 404)
    return j({'ok': True, 'name': updated})


@router.post('/api/admission/request')
async def admission_request(req: Request):
    delay = await counter('admission_request', client_key(req), consume=True)
    if delay: return too_many(delay)
    user = await current_user(req)
    if not user: return auth_error()
    body = await payload(req)
    message = body.get('message') if isinstance(body, dict) else None
    message = message.strip() if isinstance(message, str) and len(message.strip()) <= 1000 else None
    ident,already,status=await create_access_request(user['id'],message)
    if not ident:return j({'error':'not_eligible','status':status},409)
    return j({'ok':True,'requestId':str(ident),**({'alreadyOpen':True} if already else {})})


def notification_destination(row):
    """Resolve historical events too. The inbox itself is never a Continue target."""
    payload = row['payload'] if isinstance(row['payload'], dict) else {}
    if row['type'] == 'SUPPORT_REPORT_RECEIVED':
        report = uuid_value(payload.get('reportId'))
        return '/app/support' + (f'#report-{report}' if report else '#support-inbox')
    if row['type'] == 'ACCESS_REQUESTED':
        request = uuid_value(payload.get('requestId'))
        if request:
            return f'/app/admin/admissions#request-{request}'
        return '/app/admin/people' if row['href'] == '/app/admin/people' else '/app/admin/admissions'
    return row['href']


@router.get('/api/notifications')
async def get_notifications(req: Request):
    user = await current_user(req)
    if not user: return auth_error()
    conn_pool = await pool()
    async with conn_pool.acquire() as conn:
        if user.get('role')=='student' and user.get('account_status')=='active':
            from .notification_events import notify_assignment_deadlines
            await notify_assignment_deadlines(conn,student_id=user['id'])
        elif user.get('role') in ('owner', 'admin') and user.get('account_status') == 'active':
            from .notification_events import reconcile_staff_notifications
            await reconcile_staff_notifications(conn,user_id=user['id'],role=user['role'])
        unread = await conn.fetchval('SELECT COUNT(*)::int FROM notifications WHERE user_id=$1 AND read_at IS NULL', user['id'])
        if req.query_params.get('count') == '1':
            rows = []
        else:
            rows = await conn.fetch('''SELECT id,user_id,type,title,body,href,payload,read_at,created_at
                                       FROM notifications WHERE user_id=$1 AND (NOT $2::boolean OR read_at IS NULL)
                                       ORDER BY created_at DESC, id DESC LIMIT 30''',
                                    user['id'], req.query_params.get('unread') == '1')
    notifications = []
    for row in rows:
        d = row_to_dict(row)
        notifications.append({'id': d['id'], 'userId': d['user_id'], 'type': d['type'],
            'title': d['title'], 'body': d['body'], 'href': notification_destination(d), 'payload': d['payload'],
            'readAt': d['read_at'], 'createdAt': d['created_at']})
    return j({'ok': True, 'notifications': notifications, 'unread': unread or 0}, headers=PRIVATE)


@router.post('/api/notifications')
async def post_notifications(req: Request):
    user = await current_user(req)
    if not user: return auth_error()
    body = await payload(req)
    if not isinstance(body, dict): return j({'error': 'invalid_input'}, 400)
    ids = None
    if set(body) == {'all'} and body['all'] is True:
        pass
    elif set(body) == {'ids'} and isinstance(body['ids'], list) and len(body['ids']) <= 100 and all(uuid_value(x) for x in body['ids']):
        ids = [uuid.UUID(x) for x in body['ids']]
    else:
        return j({'error': 'invalid_input'}, 400)
    conn_pool = await pool()
    async with conn_pool.acquire() as conn:
        if ids is None:
            await conn.execute('''UPDATE notifications SET read_at=NOW() WHERE user_id=$1 AND read_at IS NULL''', user['id'])
        elif ids:
            await conn.execute('''UPDATE notifications SET read_at=NOW()
                                  WHERE user_id=$1 AND read_at IS NULL AND id=ANY($2::uuid[])''', user['id'], ids)
        unread = await conn.fetchval('SELECT COUNT(*)::int FROM notifications WHERE user_id=$1 AND read_at IS NULL', user['id'])
    return j({'ok': True, 'unread': unread}, headers=PRIVATE)


@router.post('/api/presence')
async def presence(req: Request):
    user = await current_user(req, active=True)
    if not user: return auth_error()
    submitted = await payload(req)
    location = submitted.get('path') if isinstance(submitted, dict) else None
    # Never store arbitrary user-controlled URLs or query strings in presence.
    location = (location if isinstance(location, str) and len(location) <= 180
                and location.startswith('/app/') and '?' not in location
                and '#' not in location else '/app')
    conn_pool = await pool()
    async with conn_pool.acquire() as conn:
        delay = await counter('presence', 'presence:' + str(user['id']), consume=True, connection=conn)
        if delay: return too_many(delay)
        await conn.execute('''
          INSERT INTO activity_events(id,user_id,type,payload,created_at)
          SELECT md5('site-presence:'||$1::text)::uuid,$1::uuid,'SITE_PRESENCE',
            jsonb_build_object('since',NOW(),'visitStartedAt',NOW(),'visitSeconds',0,'totalSeconds',0,'path',$2::text),NOW()
          WHERE NOT EXISTS(SELECT 1 FROM activity_events fresh
            WHERE fresh.id=md5('site-presence:'||$1::text)::uuid AND fresh.created_at>NOW()-interval '15 seconds')
          ON CONFLICT(id) DO UPDATE SET created_at=NOW(),payload=jsonb_build_object(
            'since',activity_events.payload->>'since',
            'visitStartedAt',CASE WHEN NOW()-activity_events.created_at>interval '90 seconds' THEN NOW()::text
                ELSE activity_events.payload->>'visitStartedAt' END,
            'visitSeconds',CASE WHEN NOW()-activity_events.created_at>interval '90 seconds' THEN 0
                ELSE COALESCE((activity_events.payload->>'visitSeconds')::int,0)+
                   LEAST(45,GREATEST(0,FLOOR(EXTRACT(epoch FROM NOW()-activity_events.created_at))::int)) END,
            'totalSeconds',COALESCE((activity_events.payload->>'totalSeconds')::bigint,0)+
                CASE WHEN NOW()-activity_events.created_at>interval '90 seconds' THEN 0
                  ELSE LEAST(45,GREATEST(0,FLOOR(EXTRACT(epoch FROM NOW()-activity_events.created_at))::int)) END,
            'path',$2::text)
          WHERE activity_events.user_id=$1::uuid AND activity_events.type='SITE_PRESENCE'
            AND activity_events.created_at<=NOW()-interval '15 seconds' ''', str(user['id']), location)
        # Store only one sample per user per 5-minute window. Historical
        # concurrency is never fabricated from the overwritten presence row.
        await conn.execute("""INSERT INTO site_presence_samples(user_id,bucket_start,last_seen_at)
          VALUES($1::uuid, date_trunc('hour',now()) +
            floor(extract(minute FROM now())/5)::int * interval '5 minutes',now())
          ON CONFLICT(user_id,bucket_start) DO NOTHING""",
            str(user['id']))
    return Response(status_code=204, headers=PRIVATE)

def _profile_avatar(content: bytes) -> bytes | None:
    import pyvips

    # Avatar data must not persist in libvips' process-wide operation cache.
    pyvips.cache_set_max(0)
    try:
        if content.startswith(b'\x89PNG\r\n\x1a\n'):
            original = pyvips.Image.pngload_buffer(content, access='sequential', fail_on='error')
        elif content.startswith(b'\xff\xd8\xff'):
            original = pyvips.Image.jpegload_buffer(content, access='sequential', fail_on='error')
        else:
            return None
        if original.width * original.height > 1024 * 1024:
            return None
        thumbnail = original.thumbnail_image(96, height=96, size='down', fail_on='error')
        result = thumbnail.webpsave_buffer(Q=78, keep=0)
    except (pyvips.Error, OSError, ValueError):
        return None
    return result if len(result) < len(content) else None


@router.get('/api/profile/photo/{id}')
async def get_profile_photo(req: Request, id: str):
    import base64
    user = await current_user(req, active=True)
    if not user: return Response(status_code=401)
    if not re.fullmatch(r'[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}', id):
        return Response(status_code=404)
    try:
        conn_pool = await pool()
        async with conn_pool.acquire() as conn:
            ready = await conn.fetchval("SELECT to_regclass('public.user_profile_photos')")
            if not ready: return Response(status_code=404)
            photo = await conn.fetchrow('''SELECT p.image_base64, p.content_type
                FROM user_profile_photos p INNER JOIN users u ON u.id=p.user_id
                WHERE u.id=$1 AND u.account_status='active' LIMIT 1''', uuid.UUID(id))
        if not photo: return Response(status_code=404)
        content = base64.b64decode(photo['image_base64'])
        if req.query_params.get('variant') == 'avatar':
            try:
                avatar = await run_blocking(_profile_avatar, content)
            except WorkBusy:
                avatar = None
            if avatar is not None:
                return Response(content=avatar, media_type='image/webp', headers=PRIVATE)
        return Response(content=content, media_type=photo['content_type'], headers=PRIVATE)
    except Exception:
        return Response(status_code=503)


@router.post('/api/profile/photo')
async def post_profile_photo(req: Request):
    import base64
    user = await current_user(req, active=True)
    if not user: return auth_error()
    from .rate_limit import RULES
    RULES.setdefault('profile_photo', (12, 60))
    delay = await counter('profile_photo', str(user['id']), consume=True)
    if delay: return too_many(delay)
    content_length = req.headers.get('content-length', '')
    if content_length and content_length.isdigit() and int(content_length) > 320000:
        return j({'error': 'file_too_large'}, 413)
    try:
        form = await req.form()
        upload = form.get('photo')
        if not upload or not getattr(upload, 'filename', None): return j({'error': 'invalid_image'}, 400)
        media_type = getattr(upload, 'content_type', None)
        data = await upload.read(307201)
        if (media_type not in ('image/png', 'image/jpeg') or not data or len(data) > 307200 or
            not (data.startswith(b'\x89PNG') if media_type == 'image/png' else data.startswith(b'\xff\xd8'))):
            return j({'error': 'invalid_image'}, 400)
    except Exception:
        return j({'error': 'invalid_image'}, 400)
    try:
        conn_pool = await pool()
        async with conn_pool.acquire() as conn:
            if not await conn.fetchval("SELECT to_regclass('public.user_profile_photos')"):
                return j({'error': 'schema_unavailable'}, 503)
            await conn.execute('''INSERT INTO user_profile_photos(user_id,image_base64,content_type,updated_at)
                VALUES($1,$2,$3,NOW()) ON CONFLICT(user_id)
                DO UPDATE SET image_base64=excluded.image_base64,content_type=excluded.content_type,
                    updated_at=excluded.updated_at''', user['id'], base64.b64encode(data).decode('ascii'), media_type)
        return j({'ok': True})
    except Exception:
        return j({'error': 'save_failed'}, 503)


@router.delete('/api/profile/photo')
async def delete_profile_photo(req: Request):
    user = await current_user(req, active=True)
    if not user: return auth_error()
    try:
        conn_pool = await pool()
        async with conn_pool.acquire() as conn:
            await conn.execute('DELETE FROM user_profile_photos WHERE user_id=$1', user['id'])
        return j({'ok': True})
    except Exception:
        return j({'error': 'save_failed'}, 503)


def __getattr__(name: str):
    # Keep the historical app and lifespan imports available.
    if name in ('app', 'lifespan'):
        from . import api
        return getattr(api, name)
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")
