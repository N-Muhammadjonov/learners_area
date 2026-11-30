"""Small bot-only endpoints. Backend service auth is mandatory before database access."""
from __future__ import annotations
import re
from fastapi import APIRouter,Request
from . import main as core
from .internal_bot_ready_port import verify_bot
router=APIRouter()
_ID=re.compile(r'^[0-9]{1,32}$')
_PHONE=re.compile(r'^\+?[0-9]{7,18}$')
_TELEGRAM_ID=re.compile(r'^[0-9]{1,20}$')

@router.post('/api/internal/telegram/updates')
async def webhook_update(req:Request):
    denied=verify_bot(req)
    if denied is not None:return denied
    b=await core.payload(req)
    if not isinstance(b,dict):b={}
    val=b.get('updateId')
    # JavaScript String(number) loses trailing .0, and accepts numeric types not bools.
    update_id=str(val) if isinstance(val,str) else (str(val) if type(val) is int else str(val).removesuffix('.0') if type(val) is float else '')
    if not _ID.fullmatch(update_id):return core.j({'error':'invalid_input'},400)
    db=await core.pool()
    action=b.get('action')
    if action is None:
        # A rolling deployment still accepts the previous worker's contract.
        async with db.acquire() as conn:
            row=await conn.fetchrow('''INSERT INTO telegram_processed_updates(update_id) VALUES($1)
                 ON CONFLICT DO NOTHING RETURNING update_id''',update_id)
        return core.j({'fresh':bool(row)})
    lease=core.uuid_value(b.get('leaseToken'))
    if action not in ('claim','complete') or not lease:
        return core.j({'error':'invalid_input'},400)
    async with db.acquire() as conn:
        if action=='complete':
            completed=await conn.fetchval('''UPDATE telegram_processed_updates SET completed_at=now(),
                lease_token=NULL,lease_expires_at=NULL WHERE update_id=$1 AND lease_token=$2
                AND completed_at IS NULL RETURNING completed_at''',update_id,lease)
            if completed is None:
                completed=await conn.fetchval('SELECT completed_at FROM telegram_processed_updates WHERE update_id=$1',update_id)
            return core.j({'state':'completed' if completed else 'busy'})
        claimed=await conn.fetchval('''INSERT INTO telegram_processed_updates
                (update_id,completed_at,lease_token,lease_expires_at)
            VALUES($1,NULL,$2,now()+interval '2 minutes')
            ON CONFLICT(update_id) DO UPDATE SET lease_token=EXCLUDED.lease_token,
                lease_expires_at=EXCLUDED.lease_expires_at
            WHERE telegram_processed_updates.completed_at IS NULL
              AND (telegram_processed_updates.lease_expires_at<=now()
                   OR telegram_processed_updates.lease_token=EXCLUDED.lease_token)
            RETURNING lease_token''',update_id,lease)
        if claimed:
            return core.j({'state':'claimed'})
        completed=await conn.fetchval('SELECT completed_at FROM telegram_processed_updates WHERE update_id=$1',update_id)
        return core.j({'state':'completed' if completed else 'busy'})

@router.post('/api/internal/telegram/contacts/phone')
async def bot_contact_phone(req:Request):
    denied=verify_bot(req)
    if denied is not None:return denied
    b=await core.payload(req)
    if not isinstance(b,dict):b={}
    tid=b.get('telegramUserId')
    if not isinstance(tid,str) or not _TELEGRAM_ID.fullmatch(tid) or b.get('contactUserId')!=tid:
        return core.j({'error':'contact_owner_mismatch'},403)
    raw=b.get('phoneNumber','')
    raw=raw.strip() if isinstance(raw,str) else ''
    cleaned=re.sub(r'[\s()\-]','',raw)
    if not _PHONE.fullmatch(cleaned):return core.j({'error':'invalid_phone'},400)
    phone=cleaned if cleaned.startswith('+') else '+'+cleaned
    db=await core.pool()
    async with db.acquire() as conn:
        updated=await conn.fetchrow('''UPDATE telegram_contacts SET phone_number=$2,
          phone_verified_at=NOW(),updated_at=NOW() WHERE telegram_user_id=$1 RETURNING telegram_user_id''',tid,phone)
    if not updated:return core.j({'error':'start_required'},409)
    return core.j({'ok':True})

def install():core.app.include_router(router)
