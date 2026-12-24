"""Regressions for the final-submission path, independent of a network database."""
from unittest.mock import AsyncMock, MagicMock
from uuid import uuid4

import pytest

from app import coin_rewards as rewards


@pytest.mark.asyncio
async def test_academic_reward_is_one_event_per_three_passage_set(monkeypatch):
    post = AsyncMock(return_value=True)
    monkeypatch.setattr(rewards, 'award_coin', post)
    user, test, attempt = uuid4(), uuid4(), uuid4()
    answers = ['x'] * 40
    assert not await rewards.award_academic_test(None, user, test, attempt, 2, answers)
    assert not await rewards.award_academic_test(None, user, test, attempt, 3, answers[:-1])
    assert not await rewards.award_academic_test(None, user, test, attempt, 3, answers[:-1] + [' '])
    post.assert_not_awaited()
    assert await rewards.award_academic_test(None, user, test, attempt, 3, answers)
    post.assert_awaited_once_with(None, user, f'reading:academic:{test}', module='reading',
                                 activity_type='exam', coins=3, parent_content_id=str(test),
                                 exercise_id='academic', evidence_id=str(attempt))


@pytest.mark.asyncio
async def test_listening_final_exam_rewards_five_but_drills_stay_one(monkeypatch):
    con = MagicMock()
    con.fetchval = AsyncMock(return_value="inserted")
    con.execute = AsyncMock()
    monkeypatch.setattr(rewards, 'policy_effective', AsyncMock(return_value=object()))
    monkeypatch.setattr(rewards, 'completed_before_policy', AsyncMock(return_value=False))
    user, test, attempt = uuid4(), uuid4(), uuid4()
    await rewards.sync_listening_activities(con, user, 'source', test,
        {'activities': {'exam': {'complete': True}}}, '1')
    con.fetchval.assert_not_awaited()
    for activity, exercise, amount in [('exam', 'exam', 5), ('drill', 'map', 1)]:
        key = f'listening:source:{exercise}'
        assert await rewards.award_coin(con, user, key, module='listening', activity_type=activity,
                                        parent_content_id=str(test), exercise_id=exercise,
                                        evidence_id=str(attempt), strict=True)
        assert con.fetchval.await_args.args[1:4] == (user, key, amount)
