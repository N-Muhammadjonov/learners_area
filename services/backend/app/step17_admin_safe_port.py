"""Ports of owner transfer and read-only typing history from matching TypeScript endpoints.

Do not use as a 1:1 certification until real PostgreSQL differential tests.
"""
from __future__ import annotations
import json
from fastapi import APIRouter, Request
from . import main as core
from .account_authority import lock_owner_authority

router=APIRouter()

@router.post('/api/owner/transfer')
async def transfer_owner(req:Request):
    owner=await core.current_user(req,active=True)
    if not owner or owner['role']!='owner':return core.j({'error':'forbidden'},403)
    b=await core.payload(req)
    email=b.get('email') if isinstance(b,dict) else None
    password=b.get('password') if isinstance(b,dict) else None
    role=b.get('keepRole') if isinstance(b,dict) else None
    if not isinstance(email,str) or not core.is_email(email.strip()) or not isinstance(password,str) or not password or role not in ('admin','teacher','student'):
        return core.j({'error':'invalid_input'},400)
    email=email.strip().lower()
    database=await core.pool()
    # Password verification is intentionally outside the row locks and database lease.
    async with database.acquire() as conn:
        password_hash=await conn.fetchval('SELECT password_hash FROM users WHERE id=$1',owner['id'])
    if not password_hash:return core.j({'error':'no_password_on_account'},409)
    import bcrypt
    try:valid=await core.run_blocking(bcrypt.checkpw,password.encode(),password_hash.encode())
    except ValueError:valid=False
    if not valid:return core.j({'error':'invalid_credentials'},401)
    async with database.acquire() as conn, conn.transaction():
        await lock_owner_authority(conn)
        rows=await conn.fetch("""SELECT id,name,email,role,account_status,password_hash
            FROM users WHERE id=$1 OR email=$2 ORDER BY id FOR UPDATE""",owner['id'],email)
        actor=next((row for row in rows if row['id']==owner['id']),None)
        if (not actor or actor['role']!='owner' or actor['account_status']!='active'
                or actor['password_hash']!=password_hash):
            return core.j({'error':'forbidden'},403)
        target=next((row for row in rows if row['email']==email),None)
        if not target:return core.j({'error':'target_not_found'},404)
        if target['role']=='owner':return core.j({'error':'already_owner'},409)
        if target['account_status']!='active':return core.j({'error':'target_not_active'},409)
        owner_count=await conn.fetchval("SELECT count(*) FROM users WHERE role='owner' AND account_status='active'")
        if owner_count!=1:return core.j({'error':'owner_invariant'},409)
        await conn.execute('UPDATE users SET role=$2 WHERE id=$1',actor['id'],role)
        await conn.execute("UPDATE users SET role='owner' WHERE id=$1",target['id'])
        await conn.execute("""INSERT INTO ownership_transfers(from_user_id,to_user_id,previous_owner_role)
            VALUES ($1,$2,$3)""",actor['id'],target['id'],role)
        await conn.execute("""INSERT INTO audit_log(actor_user_id,action,target_type,target_id,metadata)
            VALUES($1,'ownership.transferred','user',$2,$3::jsonb)""",
            actor['id'],str(target['id']),json.dumps({'previousOwnerRole':role}))
        await conn.executemany("""INSERT INTO notifications(user_id,type,title,body,href)
            VALUES($1,'OWNERSHIP_TRANSFERRED','Ownership transferred',$2,'/app/owner')""",
            [(ident,'The centre is now owned by '+str(target['name'])+'.') for ident in (target['id'],actor['id'])])
    return core.j({'ok':True})

def install():core.app.include_router(router)
