"""Owner-managed branch membership and an isolated branch finance read model."""
from uuid import UUID

from fastapi import APIRouter, Request
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from . import main as core
from .db import row_to_dict

router = APIRouter()
BRANCH_API = '/api/staff/academy/branches'
PRIVATE = {'Cache-Control': 'private, no-store'}
SESSION_PATHS = {'/api/auth/logout', '/api/frontend/session', '/api/profile/me'}


def branch_path_allowed(path: str) -> bool:
    return path in SESSION_PATHS or path == BRANCH_API or path.startswith(BRANCH_API + '/')


class BranchCreate(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)

    name: str = Field(min_length=1, max_length=120)
    slug: str = Field(min_length=1, max_length=64, pattern=r'^[a-z0-9]+(-[a-z0-9]+)*$')


def error(code, status):
    return core.j({'error': code}, status, PRIVATE)


@router.get(BRANCH_API)
async def list_branches(req: Request):
    user = await core.current_user(req, active=True)
    if not user or user['role'] not in ('owner', 'branch_admin'):
        return error('forbidden', 403)
    db = await core.pool()
    async with db.acquire() as con:
        if user['role'] == 'owner':
            rows = await con.fetch('SELECT id,name,slug FROM academy_branches ORDER BY name,id')
        else:
            rows = await con.fetch("""SELECT b.id,b.name,b.slug FROM academy_branches b
                JOIN users u ON u.academy_branch_id=b.id
                WHERE u.id=$1 AND u.role='branch_admin' AND u.account_status='active'""", user['id'])
    return core.j({'branches': [row_to_dict(row) for row in rows]}, headers=PRIVATE)


@router.post(BRANCH_API)
async def create_branch(req: Request):
    user = await core.current_user(req, active=True)
    if not user or user['role'] != 'owner':
        return error('forbidden', 403)
    try:
        body = BranchCreate.model_validate(await core.payload(req))
    except ValidationError:
        return error('invalid_branch', 400)
    db = await core.pool()
    async with db.acquire() as con:
        row = await con.fetchrow("""INSERT INTO academy_branches(name,slug)
            SELECT $1,$2 FROM users WHERE id=$3 AND role='owner' AND account_status='active'
            ON CONFLICT (slug) DO NOTHING RETURNING id,name,slug""", body.name, body.slug, user['id'])
    if not row:
        return error('branch_create_conflict', 409)
    return core.j({'branch': row_to_dict(row)}, 201, PRIVATE)


@router.put(BRANCH_API + '/{branch_id}/members/{member_id}')
async def assign_branch(req: Request, branch_id: UUID, member_id: UUID):
    user = await core.current_user(req, active=True)
    if not user or user['role'] != 'owner' or user['id'] == member_id:
        return error('forbidden', 403)
    from .account_authority import lock_accounts
    from .prepaid_services import finance_lock
    db = await core.pool()
    async with db.acquire() as con, con.transaction():
        await finance_lock(con, member_id)
        accounts = await lock_accounts(con, user['id'], member_id)
        owner, member = accounts.get(user['id']), accounts.get(member_id)
        if not owner or owner['role'] != 'owner' or owner['account_status'] != 'active':
            return error('forbidden', 403)
        if not member or member['role'] not in ('student','admin','branch_admin'):
            return error('member_not_found', 404)
        if not await con.fetchval('SELECT 1 FROM academy_branches WHERE id=$1', branch_id):
            return error('branch_not_found', 404)
        current = await con.fetchval('SELECT academy_branch_id FROM users WHERE id=$1', member_id)
        if current == branch_id:
            return core.j({'ok': True}, headers=PRIVATE)
        if current:
            return error('branch_transfer_requires_review', 409)
        await con.execute("""UPDATE users SET academy_branch_id=$2,
            role=CASE WHEN role='admin' THEN 'branch_admin'::role ELSE role END,
            auth_version=auth_version+1 WHERE id=$1""", member_id, branch_id)
        await con.execute("""INSERT INTO audit_log(actor_user_id,action,target_type,target_id,metadata)
            VALUES($1,'academy.branch_assigned','user',$2,jsonb_build_object('branchId',$3::uuid))""",
            owner['id'], str(member_id), branch_id)
    return core.j({'ok': True}, headers=PRIVATE)


@router.get(BRANCH_API + '/{branch_id}/finance')
async def branch_finance(req: Request, branch_id: UUID):
    user = await core.current_user(req, active=True)
    if not user or user['role'] not in ('owner', 'branch_admin'):
        return error('forbidden', 403)
    db = await core.pool()
    async with db.acquire() as con:
        row = await con.fetchrow("""SELECT b.id,b.name,b.slug,
            (SELECT count(*) FROM users s WHERE s.academy_branch_id=b.id
                AND s.role='student' AND s.account_status='active') AS "activeStudents",
            (SELECT coalesce(sum(CASE WHEN l.direction='debit' THEN l.amount_minor ELSE -l.amount_minor END),0)::text
                FROM finance_journal_entries e
                JOIN finance_journal_lines l ON l.entry_id=e.id
                JOIN finance_accounts a ON a.id=l.account_id
                WHERE e.academy_branch_id=b.id AND a.code='accounts_receivable'
                  AND l.currency_code='UZS') AS "receivableMovementMinor"
            FROM academy_branches b JOIN users u ON u.id=$1 AND u.account_status='active'
            WHERE b.id=$2 AND (u.role='owner' OR (u.role='branch_admin' AND u.academy_branch_id=b.id))
        """, user['id'], branch_id)
    if not row:
        return error('branch_not_found', 404)
    return core.j({'branch': row_to_dict(row), 'currency': 'UZS'}, headers=PRIVATE)


def install():
    core.app.include_router(router)
