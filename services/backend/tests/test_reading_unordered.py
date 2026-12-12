from itertools import permutations
from uuid import uuid4

import pytest

from app.mock_existing_sources import source_snapshot
from app.mock_scoring_engine import build_objective_review, grade_mock_section
from app.reading_choices import bind_choice_slots
from app.step21_reading_port import align_source_choices, correct
from app.step21_vocab_batch import _can_file_existing


def slots(keys='AD', pid='p'):
    return [dict(id=str(uuid4()), group_id='g', passage_id=pid, question_no=i,
                 question_text='', type_code='MCQ', type='multiple_choice',
                 options=['A — Alpha','B — Beta','C — Charlie','D — Delta','E — Echo'],
                 answer_constraint={'selection_count':len(keys)}, explanation=None,
                 correct_answer=k, accepted_answers=list(keys)) for i, k in enumerate(keys, 1)]


def points(rows, values):
    submitted = {r['id']:v for r,v in zip(rows, values)}
    aligned = align_source_choices(rows, submitted)
    return sum(correct(q, aligned.get(q['id'], '')) for q in rows)


@pytest.mark.parametrize('keys', ['AD','ACE'])
def test_permutations_do_not_change_score_or_frozen_sources(keys):
    original = slots(keys)
    rows = bind_choice_slots(original)
    assert points(original, keys[::-1]) < len(keys)
    for ordered in permutations(keys):
        assert points(rows, ordered) == len(keys)
        assert points(rows, [rows[0]['options'][ord(letter)-65] for letter in ordered]) == len(keys)
    assert points(rows, ['A','A — Alpha','a']) == 1
    assert points(rows, ['B', keys[0]]) == 1
    assert points(rows, ['', keys[0]]) == 1
    assert points(rows, []) == 0
    assert all('source_multi_group' not in q['answer_constraint'] for q in original)


@pytest.mark.parametrize('patch', [dict(correct_answer='A'),dict(group_id=None),
    dict(accepted_answers=['D']),dict(question_no=5),dict(type_code='SC'),
    dict(options=['A','B','C']),dict(answer_constraint={'selection_count':3}),
    dict(answer_constraint={'selection_count':2, 'source_multi_group':'original'})])
def test_ambiguous_or_explicit_slots_untouched(patch):
    rows = slots()
    rows[1].update(patch)
    assert bind_choice_slots(rows) == rows


def test_no_cross_passage_credit():
    rows = bind_choice_slots(slots() + slots(pid='other'))
    assert points(rows,['D','D','A','A']) == 2


@pytest.mark.asyncio
async def test_new_mock_includes_shared_stem_and_aligned_keys(monkeypatch):
    pairs = slots()
    rows = pairs + [dict(id=str(uuid4()), question_no=i, passage_id='q' if i<=21 else 'r',
                group_id=None, accepted_answers=[], answer_constraint={}, question_text='Pick a letter',
                type_code='MCQ', type='multiple_choice', options=['A — Tea','B — Milk'],
                correct_answer='B', explanation=None) for i in range(3, 41)]
    passages = [dict(id=p, title=p, body_text='A text.') for p in 'pqr']
    async def eligible(*args):
        return ([dict(passage_id=p, passage_no=i) for i,p in enumerate('pqr', 1)], rows)
    monkeypatch.setattr('app.mock_existing_sources.eligible',eligible)
    class Content:
        async def fetchrow(self,*args):
            return {'title':'Academic Reading'}
        async def fetch(self,sql,*args):
            if 'FROM reading_passages' in sql:
                return passages
            if 'FROM reading_questions' in sql:
                return rows
            assert 'FROM reading_question_groups' in sql
            return [dict(id='g', passage_id='p', display_title='Questions 1–2',
                         instructions_text='Choose TWO letters for the two names.',
                         shared_choices=pairs[0]['options'])]
    frozen = await source_snapshot(Content(), 'reading', uuid4())
    assert frozen['groups'][0]['selectionCount'] == 2
    assert 'the two names' in frozen['groups'][0]['instructions']
    answers = {r['id']:r['correct_answer'] for r in rows}
    answers.update({pairs[0]['id']:'D',pairs[1]['id']:'A'})
    assert grade_mock_section('reading',frozen['questions'],answers)['rawScore'] == 40
    review = build_objective_review(frozen, answers, 'reading')
    assert [r['studentAnswer'] for r in review[:2]] == ['A', 'D']
    assert answers[pairs[0]['id']] == 'D'
    answers[pairs[0]['id']] = 'A'
    assert grade_mock_section('reading',frozen['questions'],answers)['rawScore'] == 39


def test_existing_listening_folder_is_only_changed_on_explicit_move():
    assert _can_file_existing('listening', True)
    assert not _can_file_existing('listening', False)
    assert _can_file_existing('video',False)
    assert not _can_file_existing('reading',True)


def test_review_does_not_advertise_answers_outside_word_limit():
    from app.reading_editorial import current_question
    row = dict(id='flow', type_code='FLOW', correct_answer='sheet of paper',
               accepted_answers=['sheet of paper','a sheet of paper'], answer_constraint={})
    assert current_question(row)['accepted_answers'] == ['sheet of paper']
    assert current_question(row,legacy=True) is row and len(row['accepted_answers']) == 2
    assert not correct(row,'a sheet of paper')
    row.update(type_code='SAQ')
    assert current_question(row) is row
    row.update(answer_constraint={'max_words':3})
    assert current_question(row)['accepted_answers'] == ['sheet of paper']


def test_missing_range_repair_is_source_bound_and_not_exposed_during_exam(monkeypatch):
    import json
    from hashlib import sha256
    from app.reading_evidence_windows import RANGES, current_question
    from app.mock_scoring_engine import sanitize_section_payload_for_exam

    body = '🌳 One tree. Two bridges.'
    row = dict(id='example',correct_answer='two',type_code='SC',question_text='How many bridges?',
               evidence_quote='…o bridges.',evidence_start_char=None,evidence_end_char=None)
    source=[row['id'],body,row['question_text'],row['correct_answer']]
    digest=sha256(json.dumps(source,ensure_ascii=False).encode()).hexdigest()
    start=body.index('Two')
    monkeypatch.setitem(RANGES,digest,(start, len(body), 'Count the bridges, not the trees.'))
    result=current_question(row,body)
    assert result['evidence_quote']=='Two bridges.'
    assert result['evidence_start_char']==start+1 and result['evidence_end_char']==len(body)+1
    assert current_question(row,body+'!') is row
    assert current_question(row,body,legacy=True) is row
    for change in (dict(correct_answer='one'),dict(id='unrelated'),dict(question_text='What?'),
                   dict(evidence_start_char=1),dict(evidence_end_char=8)):
        revised={**row,**change}
        assert current_question(revised,body) is revised
    preview=sanitize_section_payload_for_exam({'questions':[
        {'id':row['id'],'evidenceQuote':result['evidence_quote'],'explanation':result['explanation']}]})
    assert preview=={'questions':[{'id':'example'}]}
