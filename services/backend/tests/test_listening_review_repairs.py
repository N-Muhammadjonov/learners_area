import json
import re

from app.listening_exam_visuals import pinned_exam_parts
from app.listening_runtime import corrected_grade_material, review_excerpts, runtime
from app.mock_existing_sources import restore_linked_listening
from app.step17_listening_work_port import graded
from app.step17_listening_course_port import CATALOGUE


def course_data(number):
    package = runtime(number)
    html = package['files'][package['entryPath']]
    return json.JSONDecoder().raw_decode(html[re.search(r'\bconst DATA\s*=\s*', html).end():])[0]


def test_restored_question_audio_has_bounded_clips_and_source_transcript_quotes():
    for number in (8, 10, *range(14, 24)):
        source = f'listening-test-{number}'
        media = [m for m in CATALOGUE[source]['media'] if m['contentType'].startswith('audio/')]
        supplement = review_excerpts()[str(number)]
        assert set(supplement['recordings']) == {m['sha256'] for m in media}
        data = course_data(number)
        for q in data['questions'].values():
            text = data['transcript'][str(q['part'])]
            assert text.count(q['reviewExcerpt']) == 1
            start, end = q['reviewClip']
            part = data['part_audio_boundaries'][str(q['part'])]
            if len(media) > 1:
                assert 0 <= start < end <= media[q['part'] - 1]['durationSeconds']
            else:
                assert part['start'] <= start < end <= part['end']


def test_fixed_stems_and_matching_controls_are_present_in_the_native_paper():
    paper = pinned_exam_parts('listening-test-6')[1]['parts'][1]
    assert 'data-group="coasts" data-reusable="true"' in paper
    paper = pinned_exam_parts('listening-test-8')[1]['parts'][3]
    assert '<td>Cloves</td><td>reduce pain of' in paper
    assert course_data(8)['questions']['35']['prompt'].startswith('Cloves:')


def test_verified_test_17_keys_reach_server_grading_and_the_original_review():
    package = {'questions':[
        {'number':10, 'key':'garden', 'alternatives':['GARDEN']},
        {'number':21, 'key':'B'},
        {'number':22, 'key':'C'},
    ]}
    fixed, _ = corrected_grade_material('listening-test-17',package,[])
    assert all(q['correct'] for q in graded(fixed,{'10':'office','21':'A','22':'A'}))
    assert not any(q['correct'] for q in graded(fixed,{'10':'garden','21':'B','22':'C'}))
    assert package['questions'][0]['key']=='garden'
    course = course_data(17)
    assert [course['answers'][str(q)] for q in (10,21,22)]==['office','A','A']
    assert course['questions']['19']['reviewGroup']==[19,20]
    assert course_data(15)['questions']['38']['reviewSelectionCount']==2


def test_frozen_mock_sources_restore_stems_and_all_recording_parts():
    key = '/api/resources/listening/academic/test-01/full.mp3'
    missing = 'Choose TWO correct answers.'
    test_one = {'audioUrl':key,'questions':[{'id':'q25','order':25,'questionText':missing,'correctAnswer':'B'}],
                'groups':[{'questionIds':['q25'],'prompt':missing}]}
    restored = restore_linked_listening(test_one)
    assert restored['questions'][0]['questionText'].startswith('Which TWO books')
    assert restored['groups'][0]['prompt']==restored['questions'][0]['questionText']
    assert restored['questions'][0]['correctAnswer']=='B'
    assert test_one['groups'][0]['prompt']==missing
    clip = '/api/resources/listening/academic/test-08/part-1.mp3'
    test_eight = {'audioUrl':clip,'questions':[]}
    restored = restore_linked_listening(test_eight,version_id='fixture')
    assert [r['url'] for r in restored['recordingParts']]==[f'/api/mocks/media/fixture?part={i}' for i in range(1,5)]
    assert restored['audioUrl']==restored['recordingParts'][0]['url']
    assert test_eight['audioUrl']==clip


def test_mock_part_media_uses_the_exact_frozen_version_and_attempt_access(monkeypatch):
    import asyncio
    import uuid
    from contextlib import asynccontextmanager
    from types import SimpleNamespace

    from app import main, mock_authoring_port, mock_system_port, step20_media_port

    version_id, learner = uuid.uuid4(), uuid.uuid4()
    user = {'id':learner, 'role':'student'}
    payload = {'audioUrl':'/api/resources/listening/academic/test-08/part-1.mp3',
               'mockMaterialSlot':'listening','questions':[]}
    allowed = False

    class Connection:
        async def fetchrow(self, query, *params):
            assert params == (version_id,)
            return {'content_snapshot':payload, 'provenance':{'origin':'exam_mode'},
                    'created_by_user_id':uuid.uuid4()}

        async def fetchval(self, query, *params):
            assert params == (learner,str(version_id))
            assert "s.status='in_progress'" in query
            return allowed

        @asynccontextmanager
        async def acquire(self):
            yield self

    connection = Connection()

    async def pool():
        return connection

    async def auth(req):
        return user

    async def media(req, key, head, resource_authority):
        assert key == 'listening/academic/test-08/part-4.mp3'
        assert not head
        return await resource_authority(connection,user)

    monkeypatch.setattr(main,'pool',pool)
    monkeypatch.setattr(mock_system_port,'_auth_user',auth)
    monkeypatch.setattr(step20_media_port,'deliver',media)
    req = SimpleNamespace(method='GET')
    run = mock_authoring_port.get_mock_material_media
    assert asyncio.run(run(req,str(version_id),part=4))=='forbidden'
    allowed = True
    assert asyncio.run(run(req,str(version_id),part=4))=='allowed'
    assert asyncio.run(run(req,str(version_id),part=5)).status_code==404


def test_every_paper_has_usable_review_practice_retry_and_vocabulary():
    from app.listening_practice import retry_questions
    from app.step17_listening_course_port import SPEC, combine, read_work, course_status

    for number in range(1, 33):
        data = course_data(number)
        spec = SPEC[data['test_id']]
        work = read_work({}, spec)
        rows = data['questions']
        covered = []
        for kind, exercises in data['practice'].items():
            for exercise in exercises:
                members = exercise['questions']
                covered.extend(members)
                row = rows[str(members[0])]
                assert members == row.get('reviewGroup', [row['q']])
                values = [rows[str(n)].get('practiceKey', data['answers'][str(n)]) for n in members]
                assert len(set(values)) == len(values)
                work = combine(spec, work, kind, {exercise['unit']: ','.join(values)})
        assert sorted(covered) == list(range(1, 41)), number
        answers = {}
        for key, row in rows.items():
            part = str(row['part'])
            prompt = row.get('reviewPrompt') or row['prompt']
            assert prompt.strip() and 'choose two correct answers' not in prompt.lower()
            assert row['instruction'].startswith(('Write ', 'Choose '))
            assert row['evidence'].strip() and not re.match(r'^Part [1-4][,:]', row['evidence'])
            assert row['evidence'] in data['transcript'][part], (number, key)
            start, end = row['reviewClip']
            bounds = data['part_audio_boundaries'][part]
            if number != 8:
                assert bounds['start'] <= start < end <= bounds['end'], (number, key)
            assert 0 < end - start < 70
            answers[key] = row.get('practiceKey', data['answers'][key])
        questions = retry_questions(data)
        assert all(r['correct'] for r in graded({'questions':questions}, answers))
        for row in questions:
            if len(row['pair']) < 2:
                continue
            repeated = {str(n):row['key'] for n in row['pair']}
            assert sum(r['correct'] for r in graded({'questions':questions}, repeated)) == 1
        words = {v['headword']: v['definition'] for v in data['vocabulary']}
        assert len(words) == len(data['vocabulary']) >= 20
        assert all(words.values()) and set(words) == set(spec['activities']['vocab']['units'])
        work = combine(spec, work, 'vocab', words)
        status = course_status(spec, work)['activities']['vocab']
        assert status['complete'] and status['total'] == len(words)


def test_pinned_map_and_clips_include_the_answer():
    assert 'data:image/png;base64,' in pinned_exam_parts('listening-test-18')[1]['parts'][1]
    one = course_data(1)['questions']
    for key, spoken in [('5', 240.32), ('38', 1485.56)]:
        start, end = one[key]['reviewClip']
        assert start < spoken < end
    assert 'Research Methods in Forensic Linguistics' in one['26']['evidence']
    assert 'twice a month' in course_data(9)['questions']['5']['evidence']
    assert 'two years later' in course_data(19)['questions']['11']['evidence']
