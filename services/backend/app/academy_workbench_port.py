"""Authenticated read-only operational entry points; no AI/finance command execution."""
from uuid import UUID
from fastapi import APIRouter,Depends,Query,Request
from fastapi.responses import Response
from . import main as core
from . import academy_workbench as views
from . import finance_balance_packets as packets
from .academy_availability import require_academy
from .finance_report_snapshot import read_report
from .tuition_port import actor,PRIVATE
from .rate_limit import RULES,async_counter,too_many

router=APIRouter(dependencies=[Depends(require_academy)])
RULES.setdefault('finance_balance_packets',(6,60))


@router.get('/api/staff/finance/balance-packets.zip')
async def finance_balance_packet(req: Request,studentIds: str=Query(...,max_length=740)):
    user,denied=await actor(req,('owner','admin'))
    if denied:return denied
    try:students=packets.parse_students(studentIds)
    except ValueError:return core.j({'error':'invalid_account_selection'},422,PRIVATE)
    delay=await async_counter('finance_balance_packets','u:'+str(user['id']),consume=True)
    if delay:return too_many(delay)
    pool=await core.pool()
    try:
        async with pool.acquire() as conn,conn.transaction(isolation='repeatable_read',readonly=True):
            rows=await packets.read_accounts(conn,students)
    except LookupError:return core.j({'error':'student_not_found'},404,PRIVATE)
    content,filename=packets.build_packet(rows)
    return Response(content,media_type='application/zip',headers={**PRIVATE,
        'Content-Disposition':f'attachment; filename="{filename}"','X-Content-Type-Options':'nosniff'})


@router.get('/api/staff/finance/debtors')
async def finance_debtor_list(req: Request,q: str=Query('',max_length=120),branch: str=Query('',max_length=120),
                              groupId: UUID | None=None,overdueOnly: bool=False,offset: int=Query(0,ge=0,le=100000),limit: int=Query(20,ge=1,le=50)):
    async with core.authenticated_read(req) as connection:
        user, denied = await actor(req, ('owner', 'admin'))
        if denied:
            return denied
        conn = await connection()
        search, branch_name = q.strip(), branch.strip()

        async def read(observed):
            data = await views.debtors(conn, q=search, branch=branch_name, overdue_only=overdueOnly,
                                       group_id=groupId, owner=user['role']=='owner',
                                       offset=offset, limit=limit, observed=observed)
            groups = await conn.fetch("""SELECT id,name,branch,status FROM academy_groups
                WHERE status IN ('active','paused') ORDER BY branch,name,id""")
            data['groups'] = [dict(id=str(g['id']),name=g['name'],branch=g['branch'],status=g['status'])
                              for g in groups]
            return data

        async with conn.transaction(isolation='repeatable_read', readonly=True):
            filters = search, branch_name, groupId, overdueOnly, offset, limit, user['role']
            result = await read_report(conn, ('debtors', user['id'], filters), read,
                                       timestamp_field='observedAt')
    return core.j(result,headers=PRIVATE)


@router.get('/api/staff/academy/today')
async def academy_today(req: Request,classesOffset: int=Query(0,ge=0,le=100000),
                        followupsOffset: int=Query(0,ge=0,le=100000),
                        attendanceOffset: int=Query(0,ge=0,le=100000)):
    async with core.authenticated_read(req) as connection:
        user, denied = await actor(req, ('owner', 'admin', 'teacher'))
        if denied:
            return denied
        conn = await connection()
        async with conn.transaction(readonly=True):
            result = await views.today(conn, actor_id=user['id'], role=user['role'],
                                       classes_offset=classesOffset, followups_offset=followupsOffset,
                                       attendance_offset=attendanceOffset)
    return core.j(result,headers=PRIVATE)


def install(app) -> None:
    app.include_router(router)
