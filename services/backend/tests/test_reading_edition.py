from app.reading_editorial import HISTORY, YAWNING, current_question, project_section
from app.step21_reading_port import correct


def exercise(ident, key, typ='SC'):
    return {'id':ident,'correct_answer':key,'accepted_answers':[key],
            'type_code':typ,'answer_constraint':{},'options':[]}


def test_no_evidence_for_modern_period_does_not_mean_false():
    original = exercise('a7bd84d3-4e29-486b-86f1-a0bdc225f4af','false','TFNG')
    assert correct(current_question(original,legacy=True),'FALSE')
    assert correct(current_question(original),'NOT GIVEN')
    assert not correct(current_question(original),'FALSE')
    assert not correct(current_question(original),'TRUE')
    changed = {**original,'correct_answer':'true'}
    assert current_question(changed) is changed


def test_historians_and_access_are_distinct_word_bank_choices():
    questions = [exercise('660a4036-0651-499a-b9d7-e22dfca37b4b','accessible'),
                 exercise('a12508fa-067c-4d71-a3b5-d4d24c2577b8','up to date')]
    groups = [{'from_question_no':11,'to_question_no':14,'instructions_text':'areas, accessible, up to date'}]
    _, revised, bank, _, _ = project_section({'id':HISTORY,'body_text':''},questions,groups,[],[])
    assert 'archivists' in bank[0]['instructions_text'] and 'accessible' in bank[0]['instructions_text']
    for i,answer in enumerate(('archivists','accessible')):
        assert correct(revised[i],answer)
        assert not correct(revised[1-i],answer)
    assert not correct(revised[1],'up to date')
    assert correct(current_question(questions[1],legacy=True),'up to date')


def test_fairground_two_words_both_required():
    original = exercise('8da6f039-32d5-5777-8077-65b402d79033','weight position','sentence_completion')
    current = current_question(original)
    assert current['answer_constraint']['max_words']==2
    for value in ['weight, position','position, weight','weight position','position weight']:
        assert correct(current,value)
    for value in ['position','weight','weight weight','weight of passengers','position of riders']:
        assert not correct(current,value)


def test_yawn_separator_preserves_lexical_ranges_and_evidence():
    raw = 'i) The closed nose yawnSubjects are asked. the mouth provides a sufficient airway.'
    start = raw.index('Subjects')
    gloss = {'id':'gloss','start_char':start,'end_char':start+8,'surface_form':'Subjects'}
    heading = {'id':'end','start_char':start-4,'end_char':start,'surface_form':'yawn'}
    q=exercise('3edd12e8-62fc-59d6-8b3d-5327659558dc','B','MCQ')
    passage,questions,_,paragraphs,glosses=project_section({'id':YAWNING,'body_text':raw},
        [q],[],[{'text':raw,'start_char':0,'end_char':len(raw)}],[gloss,heading])
    text=passage['body_text']
    assert 'yawn\nSubjects' in text
    assert paragraphs[0]['text']==text and paragraphs[0]['end_char']==len(text)
    for g in glosses:
        assert text[g['start_char']:g['end_char']]==g['surface_form']
    question=questions[0]
    assert text[question['evidence_start_char']:question['evidence_end_char']]==question['evidence_quote']
    assert gloss['start_char']==start and heading['end_char']==start
