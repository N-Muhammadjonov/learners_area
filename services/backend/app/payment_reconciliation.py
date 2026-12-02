"""Bounded canonical Uzum status recovery; no browser or callback is trusted as proof."""
from __future__ import annotations

import os
from uuid import UUID

from . import self_service_payments as payments
from .payment_providers import apply_uzum_status, fetch_uzum_status
from .tuition_ledger import LedgerError


async def reconcile_batch(pool, *, limit: int = 25) -> dict:
    if not payments.enabled() or os.getenv('PAYMENT_RECONCILIATION_ENABLED')!='1':
        return {'enabled':False,'checked':0,'settled':0,'failed':0}
    config=payments.provider_config('uzum')
    if not config['available']:
        return {'enabled':True,'checked':0,'settled':0,'failed':0,'providerAvailable':False}
    async with pool.acquire() as conn:
        await conn.execute("""WITH stale AS (
                SELECT id FROM tuition_payment_intents WHERE provider='uzum'
                AND provider_environment=$1 AND checkout_state='registering'
                AND updated_at<now()-interval '30 seconds'
                ORDER BY updated_at LIMIT 25 FOR UPDATE SKIP LOCKED
            ) UPDATE tuition_payment_intents AS i SET checkout_state='unknown',updated_at=now()
            FROM stale WHERE i.id=stale.id""", config['environment'])
    checked: list[UUID]=[]
    result={'enabled':True,'checked':0,'settled':0,'failed':0}
    check_paid=os.getenv('UZUM_REFUND_RECONCILIATION_ENABLED')=='1'
    for _ in range(max(1,min(25,limit))):
        async with pool.acquire() as conn:
            row=await conn.fetchrow("""WITH due AS (
              SELECT id FROM tuition_payment_intents
                WHERE provider='uzum' AND (status IN ('created','pending') OR ($3 AND status='paid'
                  AND EXISTS(SELECT 1 FROM tuition_refunds r WHERE r.payment_id=tuition_payment_intents.payment_id
                    AND r.method='provider' AND r.status='approved')))
                  AND provider_environment=$2
                  AND provider_transaction_id IS NOT NULL AND verification_attempts<$4
                  AND next_check_at<=now() AND NOT(id=ANY($1::uuid[]))
                ORDER BY next_check_at,id LIMIT 1 FOR UPDATE SKIP LOCKED
            ) UPDATE tuition_payment_intents i
              SET verification_attempts=i.verification_attempts+1,
                  next_check_at=now()+least(3600,10*power(2,i.verification_attempts+1))*interval '1 second'
              FROM due WHERE i.id=due.id RETURNING i.*""",checked,config['environment'],check_paid,
              payments.UZUM_RECONCILIATION_ATTEMPTS)
        if not row:break
        checked.append(row['id'])
        result['checked']+=1
        error=None
        try:
            proof=await fetch_uzum_status(row,config)
            async with pool.acquire() as conn,conn.transaction():
                current=await payments.intent_row(conn,row['id'],lock=True)
                if (current and (current['status'] not in payments.TERMINAL or check_paid and current['status']=='paid')
                        and current['verification_attempts']==row['verification_attempts']):
                    updated=await apply_uzum_status(conn,current,config,proof,
                                                   candidate_vendor=row['provider_transaction_id'])
                    if current['status']!='paid' and updated['status']=='paid':result['settled']+=1
        except LedgerError as exc:
            error=exc.code[:50]
            result['failed']+=1
        async with pool.acquire() as conn:
            await conn.execute('''UPDATE tuition_payment_intents SET verification_error_code=$3
                WHERE id=$1 AND verification_attempts=$2''',row['id'],row['verification_attempts'],error)
    return result


async def main() -> None:
    """Operator-invoked single batch; scheduling is an explicit deployment decision."""
    import json
    from .db import pool,close_pool
    try:
        print(json.dumps(await reconcile_batch(await pool()),sort_keys=True))
    finally:
        await close_pool()


if __name__=='__main__':
    import asyncio
    asyncio.run(main())
