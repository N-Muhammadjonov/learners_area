from app.step22_listening_submit import matches


def test_revision_answers_and_fullwidth_letters_grade_consistently():
    question = {'type_code': 'multiple_choice', 'correct_answer': 'B', 'options': ['First', 'Second']}
    assert matches(question, 'Ｂ')
    assert matches(question, ' Second ')
    assert not matches(question, 'First')
    question = {'type_code': 'form_completion', 'correct_answer': '21 October',
                'accepted_answers': ['October 21'], 'options': []}
    assert matches(question, 'October ２１')
    assert not matches(question, 'October 12')


def test_combined_key_accepts_reordering_and_requires_every_distinct_choice():
    question = {'type_code': 'mcq_choose_two', 'correct_answer': 'B,E', 'options': []}
    assert matches(question, 'Ｅ; Ｂ')
    for answer in ('B', 'B,B', 'B,E,E', 'B,,E', 'B,F'):
        assert not matches(question, answer)
