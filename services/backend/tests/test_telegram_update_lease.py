from asyncio import gather
from uuid import uuid4

import pytest

from test_academy_learning_journey import BOT_SECRET, journey


@pytest.mark.asyncio
async def test_expired_update_claim_is_recoverable_and_only_current_lease_can_complete(journey):
    conn, client = journey
    route = '/api/internal/telegram/updates'
    tokens = [str(uuid4()) for _ in range(3)]

    async def request(action, token):
        response = await client.post(route, headers={'Authorization':f'Bearer {BOT_SECRET}'},
                                     json={'updateId':987654321, 'action':action, 'leaseToken':token})
        assert response.status_code == 200, response.text
        return response.json()['state']

    results = await gather(*(request('claim', token) for token in tokens[:2]))
    assert sorted(results) == ['busy','claimed']
    original = tokens[results.index('claimed')]
    await conn.execute("""UPDATE telegram_processed_updates SET lease_expires_at=now()-interval '1 second'
        WHERE update_id='987654321'""")
    assert await request('claim',tokens[2]) == 'claimed'
    assert await request('complete',original) == 'busy'
    assert await request('complete',tokens[2]) == 'completed'
    assert await request('claim',tokens[0]) == 'completed'
