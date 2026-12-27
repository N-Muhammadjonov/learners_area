"""Paged centre-wide registers. Student balances remain independent of the date filter."""
from calendar import monthrange
from datetime import datetime, time, timezone

from . import tuition_ledger as ledger

EXPENSE_ACCOUNTS = {
    'salary': 'salary_expense', 'rent': 'rent_expense', 'marketing': 'marketing_expense',
    'utilities': 'utilities_expense', 'other': 'other_expense', 'fees': 'payment_fees_expense',
}


async def pages(conn, *, view, start, end, category, offset, limit):
    if view == 'expenses':
        return await expenses(conn, start, end, category, offset, limit)
    if view == 'payments':
        source = """SELECT p.id,p.student_user_id,p.amount_minor,p.method,p.status,p.receipt_no,
                coalesce(CASE WHEN p.method='provider' THEN p.confirmed_at END,p.occurred_at) AS stamp
              FROM tuition_payments p"""
        date_filter = "(stamp AT TIME ZONE 'Asia/Tashkent')::date"
    else:
        source = """SELECT c.id,c.student_user_id,c.net_amount_minor AS amount_minor,c.status,
                c.period_key,c.due_date,c.created_at AS stamp,c.is_reversal,c.reversal_reason
              FROM tuition_charges c"""
        date_filter = "due_date"
    # The query fragments above are fixed. Page before joining users and memberships.
    rows = await conn.fetch(f"""
        WITH docs AS MATERIALIZED (SELECT * FROM ({source}) d WHERE {date_filter} BETWEEN $1 AND $2)
        SELECT d.*,u.name,totals.n,
          ARRAY(SELECT g.name FROM academy_group_memberships m JOIN academy_groups g ON g.id=m.group_id
                 WHERE m.student_user_id=d.student_user_id AND m.status IN ('active','paused')
                   AND m.starts_on<=(now() AT TIME ZONE 'Asia/Tashkent')::date
                   AND m.ends_on IS NULL ORDER BY g.name) AS groups
        FROM (SELECT count(*) AS n FROM docs) totals
        LEFT JOIN LATERAL (SELECT * FROM docs ORDER BY stamp DESC,id LIMIT $3 OFFSET $4) d ON true
        LEFT JOIN users u ON u.id=d.student_user_id
        ORDER BY d.stamp DESC,d.id""", start, end, limit, offset)
    items = []
    for r in rows:
        if not r['id']:
            continue
        item = dict(id=str(r['id']), studentId=str(r['student_user_id']), name=r['name'],
                    groups=r['groups'], amountMinor=r['amount_minor'], status=r['status'],
                    date=ledger.business_date(r['stamp']).isoformat())
        if view == 'payments':
            item.update(method=r['method'], receipt=r['receipt_no'])
        else:
            item.update(period=r['period_key'], dueDate=r['due_date'].isoformat(),
                        reversal=r['is_reversal'], note=r['reversal_reason'])
        items.append(item)
    if view == 'charges' and items:
        notes = await conn.fetch("""SELECT subject_id,reason FROM finance_audit_events
            WHERE subject_type='tuition_charge' AND action='charge_created'
            AND subject_id=ANY($1::uuid[]) AND reason IS NOT NULL""",
            [r['id'] for r in rows if r['id']])
        lookup = {str(n['subject_id']): n['reason'] for n in notes}
        for item in items:
            item['note'] = item['note'] or lookup.get(item['id'])
    return dict(items=items, total=rows[0]['n'])


async def expenses(conn, start, end, category, offset, limit):
    # Include automated salary accruals, adjustments and provider fees exactly once.
    rows = await conn.fetch("""
        WITH costs AS MATERIALIZED (
          SELECT l.id,e.memo,e.occurred_at,e.source_type,
             CASE WHEN l.direction='debit' THEN l.amount_minor ELSE -l.amount_minor END AS amount,
             a.code FROM finance_journal_lines l JOIN finance_accounts a ON a.id=l.account_id
             JOIN finance_journal_entries e ON e.id=l.entry_id
          WHERE a.kind='expense' AND (e.occurred_at AT TIME ZONE 'Asia/Tashkent')::date BETWEEN $1 AND $2
        ), selected AS (SELECT * FROM costs WHERE $3::text IS NULL OR code=$3)
        SELECT s.*,t.n,t.totals FROM (
          SELECT (SELECT count(*) FROM selected) AS n,
                 ARRAY(SELECT code||':'||sum(amount) FROM costs GROUP BY code) AS totals
        ) t LEFT JOIN LATERAL (SELECT * FROM selected ORDER BY occurred_at DESC,id LIMIT $4 OFFSET $5) s ON true
        ORDER BY s.occurred_at DESC,s.id""", start, end, EXPENSE_ACCOUNTS.get(category), limit, offset)
    names = {v:k for k,v in EXPENSE_ACCOUNTS.items()}
    totals = dict.fromkeys(EXPENSE_ACCOUNTS, 0)
    for pair in rows[0]['totals']:
        code, amount = pair.rsplit(':', 1)
        totals[names.get(code, code)] = int(amount)
    return dict(total=rows[0]['n'], categories=totals, expenseMinor=sum(totals.values()),
                items=[dict(id=str(r['id']), note=r['memo'], category=names.get(r['code'], r['code']),
                            amountMinor=r['amount'], date=ledger.business_date(r['occurred_at']).isoformat(),
                            source=r['source_type']) for r in rows if r['id']])


async def trends(conn, end):
    rows = await conn.fetch("""
        WITH months AS (
            SELECT generate_series(date_trunc('month',$1::date::timestamp)-interval '5 months',
                date_trunc('month',$1::date::timestamp),interval '1 month') AS month
        ), receipts AS (
          SELECT method,amount_minor,(CASE WHEN method='provider' THEN confirmed_at ELSE occurred_at END
                  AT TIME ZONE 'Asia/Tashkent')::date AS day
          FROM tuition_payments WHERE status=ANY($2::varchar[])
        )
        SELECT to_char(m.month,'YYYY-MM') AS month,
               sum(r.amount_minor) FILTER(WHERE method='cash') AS cash,
               sum(r.amount_minor) FILTER(WHERE method='bank') AS bank,
               sum(r.amount_minor) FILTER(WHERE method='provider') AS provider
          FROM months m LEFT JOIN receipts r ON r.day>=m.month AND r.day<m.month+interval '1 month'
              AND r.day<=$1 GROUP BY m.month ORDER BY m.month""", end, list(ledger.SETTLED_PAYMENT_STATES))
    return {'items':[dict(month=r['month'], **{k:int(r[k] or 0) for k in ledger.CASH_METHODS}) for r in rows]}


async def add_expense(conn, actor, body):
    day = body.businessDate
    now = datetime.now(timezone.utc)
    today = ledger.business_date(now)
    ledger._require(day <= today, 'future_expense', 422)
    period = ledger.period_key(day)
    await ledger._assert_day_open(conn, day)
    await ledger._assert_period_open(conn, period)
    account = EXPENSE_ACCOUNTS[body.category]
    # The initial chart contains salaries and provider fees only. Provision a new
    # operating account atomically on its first use, retaining any existing mapping.
    await conn.execute("""INSERT INTO finance_accounts(code,name,kind,normal_side)
        VALUES($1,$2,'expense','debit') ON CONFLICT(code) DO NOTHING""",
        account, body.category.title()+' expense')
    ledger._require(await conn.fetchval("""SELECT 1 FROM finance_accounts WHERE code=$1
        AND kind='expense' AND normal_side='debit' AND currency_code='UZS' AND is_active""", account),
        'account_not_configured', 409)
    transaction = await ledger._post_journal(conn, actor_user_id=actor, source_type='operating_expense',
        source_id=body.commandId, memo=body.note, period=period,
        occurred_at=now if day == today else datetime.combine(day,time(12),ledger.BUSINESS_TIMEZONE),
        lines=[(account,'debit',body.amountMinor),(ledger.CASH_METHODS[body.method],'credit',body.amountMinor)])
    await ledger.audit_event(conn, actor_user_id=actor, action='expense_recorded',
        subject_type='operating_expense', subject_id=body.commandId, period=period,
        amount_minor=body.amountMinor, reason=body.note,
        detail={'transactionId':str(transaction),'method':body.method,'category':body.category,'day':str(day)})
    return {'transactionId':str(transaction)}


async def bulk_charges(conn, actor, body):
    day = body.dueDate
    period = ledger.period_key(day)
    await ledger._assert_period_open(conn, period)
    # Group membership alone never sets a price. Match the contract's course,
    # and never invoice a prepaid service plan as monthly tuition.
    contracts = await conn.fetch("""
        SELECT c.id FROM tuition_contracts c JOIN users u ON u.id=c.student_user_id
        WHERE c.status='active' AND u.role='student' AND u.account_status='active'
          AND (to_jsonb(c)->>'service_policy_id') IS NULL
          AND c.starts_on<=$1 AND (c.ends_on IS NULL OR c.ends_on>=$2)
          AND date_trunc('month',c.starts_on::timestamp)+make_interval(months=>c.term_months)>$2
          AND ($3::uuid IS NULL OR EXISTS (
            SELECT 1 FROM academy_group_memberships m JOIN academy_groups g ON m.group_id=g.id
            WHERE g.id=$3 AND g.status='active' AND m.status='active' AND m.student_user_id=u.id
              AND m.course_id=c.course_id AND m.starts_on<=$1 AND (m.ends_on IS NULL OR m.ends_on>=$2)
              AND g.starts_on<=$1 AND (g.ends_on IS NULL OR g.ends_on>=$2)))
        ORDER BY c.id FOR UPDATE OF c""",
        day.replace(day=monthrange(day.year,day.month)[1]), day.replace(day=1), body.groupId)
    # Lock before reading discounts so a concurrent approval commits before
    # this statement's snapshot. Drafting and its audit are one set operation.
    created = await conn.fetchval("""
        WITH drafted AS (
          INSERT INTO tuition_charges
             (contract_id,student_user_id,period_key,currency_code,gross_amount_minor,
              discount_amount_minor,net_amount_minor,due_date,created_by)
          SELECT c.id,c.student_user_id,$2,c.currency_code,c.monthly_amount_minor,
                 coalesce(d.amount_minor,0),c.monthly_amount_minor-coalesce(d.amount_minor,0),
                 greatest(c.starts_on,least($3::date,c.ends_on)),$4
          FROM tuition_contracts c
          LEFT JOIN tuition_contract_discounts d ON d.contract_id=c.id AND d.period_key=$2
          WHERE c.id=ANY($1::uuid[])
            AND NOT EXISTS (SELECT 1 FROM tuition_charges ch WHERE ch.contract_id=c.id
                AND ch.period_key=$2 AND NOT ch.is_reversal AND ch.status NOT IN ('reversed','credited'))
          RETURNING *
        ), audited AS (
          INSERT INTO finance_audit_events
            (actor_user_id,action,subject_type,subject_id,period_key,amount_minor,reason,detail)
          SELECT $4,'charge_created','tuition_charge',id,period_key,net_amount_minor,$5,
                 jsonb_build_object('grossMinor',gross_amount_minor,'discountMinor',discount_amount_minor,
                                    'contractId',contract_id,'dueDate',due_date,'batch', $6::uuid)
          FROM drafted RETURNING id
        ) SELECT count(*) FROM audited""",
        [c['id'] for c in contracts], period, day, actor, body.note, body.commandId)
    return dict(created=created, skipped=len(contracts)-created)
