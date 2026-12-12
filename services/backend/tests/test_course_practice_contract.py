"""Synthetic-only checks for participation, proof, grouped slots and ledger transitions."""
import asyncio
import json

import pytest

from app import coin_rewards
from app import listening_course_proof as proof
from app.step17_listening_course_port import COURSE_KEY, combine, course_status, read_work
from test_academy_learning_journey import create_actor, journey, request


@pytest.fixture
def synthetic(monkeypatch):
    # Isolate this test completely from educational content.
    rows = {1: {'key': 'north', 'pair': [1, 2], 'alternatives': []},
            2: {'key': 'south', 'pair': [1, 2], 'alternatives': []},
            3: {'key': 'east', 'pair': [], 'alternatives': ['eastward']}}
    script = {f'{p}:{p * 100 + i}': f'fixture {p} {i}' for p in range(1, 5) for i in range(1, 9)}
    bank = {'multi': {'arrows': [1, 2]}, 'completion': {'direction': [3]}}
    monkeypatch.setattr(proof, '_material', lambda number: (rows, script, bank))
    return script


def test_practice_group_distinctness_and_no_partial_proofs(synthetic):
    check = proof.verified_units
    assert not check('fixture-1', 'review', {'1': 'north'})
    assert not check('fixture-1', 'review', {'2': 'north'})
    assert not check('fixture-1', 'review', {'1': 'north', '2': 'NORTH'})
    assert not check('fixture-1', 'multi', {'arrows': 'north,north'})
    assert check('fixture-1', 'multi', {'arrows': 'south,NORTH'}) == {'arrows'}
    assert check('fixture-1', 'completion', {'direction': 'Ｅastward.'}) == {'direction'}
    assert not check('fixture-1', 'completion', {'direction': 'west'})
    assert check('fixture-1', 'vocab', {'north': 'south', 'east': 'east'}) == {'east'}


@pytest.mark.parametrize('n,expected', [(8, 34), (10, 32), (25, 32), (31, 32)])
def test_legacy_participation_is_not_fresh_mastery(n, expected):
    specs = {f'listening-test-{i}': {'version': 'demo', 'activities': {}} for i in (8, 10, 25, 31)}
    old = [f'old{i}' for i in range({8: 0, 10: 0, 25: 30, 31: 31}[n])]
    spec = specs[f'listening-test-{n}']
    if n != 8:
        spec['activities']['script'] = {'units': old, 'minimum': len(old)}
    proof.extend_script_units(specs)
    legacy = {'version': 'demo', 'exam': True, 'retry': [], 'units': {'script': old}}
    work = read_work({COURSE_KEY: json.dumps(legacy)}, spec)
    status = course_status(spec, work)['activities']['script']
    assert status['complete'] and not status['mastered'] and status['total'] == expected
    fresh = {**read_work({}, spec), 'exam': True}
    assert not course_status(spec, fresh)['activities']['script']['complete']
    submitted = combine(spec, fresh, 'script', dict.fromkeys(spec['activities']['script']['units'], 'wrong'))
    assert course_status(spec, submitted)['activities']['script']['complete']
    assert not proof.reward_status(course_status(spec, submitted))['activities']['script']['complete']


@pytest.mark.asyncio
async def test_synthetic_progress_recovery_and_parallel_delivery(journey, monkeypatch, synthetic):
    con, client = journey
    owner = await create_actor(con, 'Instructor', 'owner')
    student = await create_actor(con, 'Learner', 'student')
    peer = await create_actor(con, 'Peer', 'student')
    tid = await con.fetchval("""INSERT INTO listening_tests
        (title,audio_type,audio_url,created_by_user_id,publication_state)
        VALUES('Synthetic demonstration','audio','/api/resources/listening/example.mp3',$1,'published')
        RETURNING id""", owner['id'])
    await con.execute("""INSERT INTO listening_packages(test_id,source_id,payload,audio_object_key,source_hash)
        VALUES($1,'listening-test-10','{}','listening/fixture.mp3',repeat('a',64))""", tid)
    path = f'/api/listening/full/{tid}/progress'

    async def send(values, expected=200):
        return await request(client, student, 'POST', path, expected,
                             json={'activity': 'script', 'answers': values})

    async def count():
        return await con.fetchval("SELECT count(*) FROM coin_ledger WHERE user_id=$1 AND module='listening'",
                                  student['id'])

    await send({'unknown': 'invalid'}, 400)
    wrong = await send(dict.fromkeys(synthetic, 'irrelevant input'))
    assert wrong['activities']['script']['complete']
    assert not wrong['activities']['script']['mastered'] and await count() == 0
    assert (await request(client, peer, 'GET', path))['activities']['script']['done'] == 0

    async def offline(*args, **kwargs):
        assert kwargs['strict']
        raise RuntimeError('exercise rollback')

    with monkeypatch.context() as patch:
        patch.setattr(coin_rewards, 'award_coin', offline)
        await send(synthetic, 503)
    assert (await request(client, student, 'GET', path))['activities']['script']['correct'] == 0
    assert await count() == 0
    results = await asyncio.gather(send(synthetic), send(synthetic), send(synthetic))
    assert all(x['activities']['script']['mastered'] for x in results)
    assert await count() == 1
    assert (await request(client, peer, 'GET', path))['activities']['script']['correct'] == 0
