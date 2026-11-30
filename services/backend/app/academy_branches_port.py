"""Owner-managed branch membership and an isolated branch finance read model."""
from datetime import date
import re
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
            movement.total::text AS "receivableMovementMinor",
            opening.total::text AS "openingReceivableMinor",
            (opening.total+movement.total)::text AS "receivableBalanceMinor"
            FROM academy_branches b JOIN users u ON u.id=$1 AND u.account_status='active'
            CROSS JOIN LATERAL (
                SELECT coalesce(sum(CASE WHEN l.direction='debit' THEN l.amount_minor ELSE -l.amount_minor END),0) total
                FROM finance_journal_entries e
                JOIN finance_journal_lines l ON l.entry_id=e.id
                JOIN finance_accounts a ON a.id=l.account_id
                WHERE e.academy_branch_id=b.id AND a.code='accounts_receivable'
                  AND l.currency_code='UZS'
            ) movement
            CROSS JOIN LATERAL (
                SELECT coalesce(sum(amount_minor),0) total FROM finance_audit_events
                WHERE action='branch_receivable_opened' AND subject_type='academy_branch_opening'
                  AND detail->>'branchId'=b.id::text AND currency_code='UZS'
            ) opening
            WHERE b.id=$2 AND (u.role='owner' OR (u.role='branch_admin' AND u.academy_branch_id=b.id))
        """, user['id'], branch_id)
    if not row:
        return error('branch_not_found', 404)
    return core.j({'branch': row_to_dict(row), 'currency': 'UZS'}, headers=PRIVATE)


class BranchClose(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)

    kind: str
    scopeKey: str
    openingMinor: int | None = Field(default=None, ge=0, le=2**53-1, strict=True)
    countedMinor: int | None = Field(default=None, ge=0, le=2**53-1, strict=True)
    reason: str | None = Field(default=None, max_length=300)


@router.post(BRANCH_API + '/{branch_id}/finance/closes')
async def close_branch_finance(req: Request, branch_id: UUID):
    user=await core.current_user(req,active=True)
    if not user or user['role'] not in ('owner','branch_admin'):
        return error('forbidden',403)
    try:
        body=BranchClose.model_validate(await core.payload(req))
        cash=body.kind=='cash_day'
        if cash and re.fullmatch(r'[0-9]{4}-[0-9]{2}-[0-9]{2}',body.scopeKey):
            day=date.fromisoformat(body.scopeKey)
            if body.countedMinor is None:raise ValueError()
        elif body.kind=='period' and re.fullmatch(r'[0-9]{4}-[0-9]{2}',body.scopeKey):
            day=date.fromisoformat(body.scopeKey+'-01')
            if body.countedMinor is not None or body.openingMinor is not None:raise ValueError()
        else:
            raise ValueError()
    except (ValidationError,ValueError):
        return error('invalid_branch_close',400)
    from .tuition_port import _write_gate
    from .tuition_ledger import audit_event
    limited=await _write_gate(req,user)
    if limited:return limited
    db=await core.pool()
    async with db.acquire() as con, con.transaction():
        allowed=await con.fetchval("""SELECT b.id FROM academy_branches b JOIN users u ON u.id=$1
            WHERE b.id=$2 AND u.account_status='active' AND
            (u.role='owner' OR (u.role='branch_admin' AND u.academy_branch_id=b.id)) FOR SHARE OF u""",
            user['id'],branch_id)
        if not allowed:return error('branch_not_found',404)
        await con.execute('SELECT pg_advisory_xact_lock(academy_branch_finance_lock_id($1,$2,$3))',
                          branch_id,body.kind,body.scopeKey)
        existing=await con.fetchrow("""SELECT id,opening_minor,expected_minor,counted_minor,reason,closed_at
             FROM academy_branch_finance_closes WHERE branch_id=$1 AND kind=$2 AND scope_key=$3""",
             branch_id,body.kind,body.scopeKey)
        opening=(body.openingMinor or 0) if cash else None
        if existing:
            if (existing['opening_minor'],existing['counted_minor'],existing['reason'])!=(opening,body.countedMinor,body.reason):
                return error('branch_scope_already_closed',409)
            return core.j({'ok':True,'close':row_to_dict(existing),'idempotent':True},headers=PRIVATE)
        expected=None
        if cash:
            movement=await con.fetchval("""SELECT coalesce(sum(CASE l.direction WHEN 'debit' THEN l.amount_minor
                ELSE -l.amount_minor END),0) FROM finance_journal_entries e
                JOIN finance_journal_lines l ON l.entry_id=e.id
                JOIN finance_accounts a ON a.id=l.account_id AND a.code='cash_on_hand'
                WHERE e.academy_branch_id=$1 AND l.currency_code='UZS'
                AND e.occurred_at>=($2::date::timestamp AT TIME ZONE 'Asia/Tashkent')
                AND e.occurred_at<(($2::date+1)::timestamp AT TIME ZONE 'Asia/Tashkent')""",branch_id,day)
            expected=opening+int(movement)
            if abs(expected)>2**53-1:return error('invalid_branch_cash_total',422)
            if expected!=body.countedMinor and not body.reason:return error('branch_cash_variance_reason_required',422)
        row=await con.fetchrow("""INSERT INTO academy_branch_finance_closes
            (branch_id,kind,scope_key,opening_minor,expected_minor,counted_minor,closed_by,reason)
            VALUES($1,$2,$3,$4,$5,$6,$7,$8)
            RETURNING id,opening_minor,expected_minor,counted_minor,reason,closed_at""",
            branch_id,body.kind,body.scopeKey,opening,expected,body.countedMinor,user['id'],body.reason)
        await audit_event(con,actor_user_id=user['id'],action='branch_finance_closed',
                          subject_type='academy_branch_close',subject_id=row['id'],
                          period=day.isoformat()[:7],amount_minor=expected,reason=body.reason,
                          detail={'branchId':str(branch_id),'kind':body.kind,'scopeKey':body.scopeKey})
    return core.j({'ok':True,'close':row_to_dict(row)},201,PRIVATE)


def install():
    core.app.include_router(router)
