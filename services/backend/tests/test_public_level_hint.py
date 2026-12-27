from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock
from uuid import UUID
import asyncio
import json

from starlette.requests import Request
from app.study_plan_level import read_bank, score_public_hint
from app import main as core
from app import study_plan_level_port as port

NOW = datetime(2026, 11, 14, tzinfo=timezone.utc)


def payload():
    bank = read_bank()
    groups = [('A1', ['grammar', 'vocabulary']), ('A2', ['reading', 'listening', 'use']),
              ('B1', ['grammar', 'vocabulary', 'reading']), ('B2', ['listening', 'use', 'grammar']),
              ('C1', ['vocabulary', 'reading', 'listening']), ('C2', ['use', 'grammar', 'vocabulary'])]
    ids = [f'{level}-{skill}-1' for level, skills in groups for skill in skills]
    return {'version': 1, 'source': 'public-level-check', 'created_at': NOW.isoformat(),
            'raw_answers': [{'id': key, 'answer': bank[key]['answer']} for key in ids]}


def test_reported_level_and_scores_are_untrusted():
    data = payload()
    data.update(level='A1', correct_answers=0)
    assert score_public_hint(data, now=NOW) == {'level': 'C2', 'correct': 17}
    for row in data['raw_answers']:
        row['answer'] = -1
    data.update(level='C2', correct_answers=17)
    assert score_public_hint(data, now=NOW) == {'level': 'A1', 'correct': 0}


def test_invalid_versions_answers_duplicates_and_expiry():
    assert score_public_hint([], now=NOW) is None
    for update in [{'version': True}, {'version': 2}, {'created_at': 'broken'},
                   {'created_at': (NOW-timedelta(days=1)).isoformat()},
                   {'created_at': (NOW+timedelta(minutes=2)).isoformat()},
                   {'created_at': NOW.replace(tzinfo=None).isoformat()}, {'raw_answers': [{}]*17}]:
        assert score_public_hint({**payload(), **update}, now=NOW) is None
    data = payload()
    data['raw_answers'][0]['answer'] = True
    assert score_public_hint(data, now=NOW) is None
    data = payload()
    data['raw_answers'][0] = data['raw_answers'][1]
    assert score_public_hint(data, now=NOW) is None


def test_import_is_once_and_cannot_overwrite_existing_level(monkeypatch):
    class Connection:
        claimed = False
        writes = []
        async def __aenter__(self): return self
        async def __aexit__(self, *_): return False
        def transaction(self): return self
        async def fetchval(self, query, *args):
            self.writes.append(query)
            if 'activity_events' in query:
                if self.claimed: return None
                self.claimed = True
                return args[0]
            assert "coalesce(onboarding_profiles.current_level,'')=''" in query
            assert 'submitted_at IS NOT NULL' in query
            return None  # Existing in-app/manual level wins.
    con = Connection()
    class Pool:
        def acquire(self): return con
    monkeypatch.setattr(port.core, 'pool', AsyncMock(return_value=Pool()))
    monkeypatch.setattr(port, 'plan_participant', AsyncMock(return_value=({'id': UUID(int=1)}, None)))
    data = payload()
    data['created_at'] = datetime.now(timezone.utc).isoformat()
    def request(raw):
        async def receive(): return {'type': 'http.request', 'body': raw, 'more_body': False}
        return Request({'type': 'http', 'method': 'POST', 'path': '/',
                        'headers': [(b'content-type', b'application/json')]}, receive)
    for _ in range(2):
        result = asyncio.run(port.import_public_level(request(json.dumps(data).encode())))
        assert json.loads(result.body) == {'state': 'ignored'}
    assert sum('onboarding_profiles' in query for query in con.writes) == 1
    for raw in [b'{', b'x'*4097]:
        assert asyncio.run(port.import_public_level(request(raw))).status_code == 400


def test_guest_retake_accepts_every_bank_position_but_rejects_unknown_ids():
    bank = read_bank()
    for position in range(1, 6):
        data = payload()
        for row in data['raw_answers']:
            row['id'] = row['id'][:-1] + str(position)
            row['answer'] = bank[row['id']]['answer']
        assert score_public_hint(data, now=NOW) == {'level': 'C2', 'correct': 17}
    data['raw_answers'][0]['id'] = 'A1-grammar-6'
    assert score_public_hint(data, now=NOW) is None


def test_guest_attempt_returns_only_the_current_questions_and_hides_scripts():
    from app.study_plan_level import guest_placement
    bank = read_bank()
    for shift in range(5):
        for index in range(1, 6):
            rows = payload()['raw_answers']
            for row in rows:
                level, skill, _ = row['id'].split('-')
                group = ['grammar', 'vocabulary', 'reading', 'listening', 'use']
                skill = group[(group.index(skill) + shift) % 5]
                row['id'] = f'{level}-{skill}-{index}'
                row['answer'] = bank[row['id']]['answer']
            ids = [row['id'] for row in rows]
            questions = guest_placement({'ids': ids}, bank)['questions']
            assert [q['id'] for q in questions] == ids
            for q in questions:
                item = bank[q['id']]
                assert not {'answer', 'explanation', 'why'} & q.keys()
                if item['skill'] == 'reading':
                    assert q['passage'] == item['passage']
                if item['skill'] == 'listening':
                    if item.get('sourceDay'):
                        assert q['audio'] == item['audio']
                    else:
                        assert 'audio' not in q and item['audio'] not in json.dumps(q)
                        assert q['clip'] in {'0', '1', '2', q['id']}
            review = guest_placement({'raw_answers': rows}, bank)['review']
            assert all(r['correct'] and r['answer'] == bank[r['id']]['answer'] for r in review)
            rows[0]['answer'] = -1
            incomplete = guest_placement({'raw_answers': rows}, bank)['review']
            assert not any('answer' in r or 'why' in r for r in incomplete)
            assert guest_placement({'ids': ids + ids}, bank) is None
            assert guest_placement({'ids': ids, 'raw_answers': rows}, bank) is None
