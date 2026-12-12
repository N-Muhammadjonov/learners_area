"""Immutable browser assets compiled from the pinned main Listening adapters.

No Node process is needed to serve a course. The files contain browser HTML/JS,
not server-side application code. Their checksums prevent silent asset drift.
"""
import hashlib
import json
import re
from html import escape
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / 'assets' / 'listening'


@lru_cache(maxsize=1)
def manifest():
    return json.loads((ROOT / 'manifest.json').read_text())


TEST_ONE_PART_THREE_STEMS = {
    25: "Which TWO books do Jen and Rob still need to borrow from the library?",
    27: "Which TWO aspects of the project are both students worried about?",
    29: "Which TWO sections of the report will Rob write on his own?",
}


# Verified against the original Test 17 recording, with option letters kept
# in the same order as the exam paper.
TEST_SEVENTEEN_KEYS = {
    10: ('garden', 'office'),
    21: ('B', 'A'),
    22: ('C', 'A'),
}


def corrected_answer(source_id, number, key):
    change = TEST_SEVENTEEN_KEYS.get(number) if source_id == 'listening-test-17' else None
    return change[1] if change and isinstance(key, str) and key.strip().casefold() == change[0].casefold() else key


def corrected_grade_material(source_id, package, questions):
    if source_id != 'listening-test-17':
        return package, questions
    if isinstance(package, dict) and isinstance(package.get('questions'), list):
        rows = []
        for row in package['questions']:
            key = corrected_answer(source_id, row.get('number'), row.get('key'))
            if key != row.get('key'):
                row = {**row, 'key':key, 'alternatives':[]}
            rows.append(row)
        package = {**package, 'questions':rows}
    questions = [{**row, 'correct_answer':corrected_answer(source_id,row['order'],row['correct_answer'])}
                 for row in questions]
    return package, questions


def question_stem(number: int, question: int, text: str) -> str:
    if number == 1 and text == 'Choose TWO correct answers.':
        return TEST_ONE_PART_THREE_STEMS.get(question if question % 2 else question - 1, text)
    if number == 8 and question == 35 and text == 'Nutmeg: reduce the pain of ___':
        return 'Cloves: reduce the pain of ___'
    return text


def _patch_constant(html, name, update):
    start = re.search(r'\bconst ' + name + r'\s*=\s*', html).end()
    payload, length = json.JSONDecoder().raw_decode(html[start:])
    update(payload)
    # Match the source compiler's script-safe JSON encoding.
    encoded = json.dumps(payload, ensure_ascii=False, separators=(',', ':')).replace('<', r'\u003c')
    return html[:start] + encoded + html[start + length:]


def _restore_test_one_stems(html: str) -> str:
    def questions(data):
        for number in TEST_ONE_PART_THREE_STEMS:
            for question in (number, number + 1):
                row = data['questions'][str(question)]
                row['prompt'] = question_stem(1, question, row['prompt'])
        feedback_fields = ('evidence', 'why', 'trap', 'paraphrase', 'mistakeType',
                           'timeStart', 'timeEnd', 'timeCenter')
        for first, second in (('25', '26'), ('27', '28')):
            a, b = data['questions'][first], data['questions'][second]
            for field in feedback_fields:
                a[field], b[field] = b[field], a[field]

    def papers(parts):
        for number, stem in TEST_ONE_PART_THREE_STEMS.items():
            heading = f'<p><strong>Questions {number}-{number + 1}</strong></p>'
            parts['3'] = parts['3'].replace(heading, heading + f'<p>{escape(stem)}</p>', 1)

    return _patch_constant(_patch_constant(html, 'DATA', questions), 'PARTS', papers)


def _allow_test_six_repeated_matching(html: str) -> str:
    def papers(parts):
        parts['2'] = parts['2'].replace('data-group="coasts"', 'data-group="coasts" data-reusable="true"')

    return _patch_constant(html, 'PARTS', papers)


def _restore_test_eight_material(html: str) -> str:
    def questions(data):
        row = data['questions']['35']
        row['prompt'] = question_stem(8, 35, row['prompt'])

    def papers(parts):
        parts['4'] = parts['4'].replace(
            '<td>Nutmeg</td><td>treat colds; reduce pain of ',
            '<td>Nutmeg</td><td>treat colds</td><td></td></tr>'
            '<tr class="q-block" data-q="35"><td>Cloves</td><td>reduce pain of ',
            1,
        )

    html = _patch_constant(_patch_constant(html, 'DATA', questions), 'PARTS', papers)
    return html.replace(
        'function playWindow(start,end,button){if(!EVIDENCE_TIMING_VERIFIED)',
        'function playWindow(start,end,button,verifiedReviewClip=false){'
        'if(!EVIDENCE_TIMING_VERIFIED&&!verifiedReviewClip)', 1,
    )


def _restore_review_options(html, number):
    def options(*labels):
        return [{'code':chr(65 + i), 'text':label} for i, label in enumerate(labels)]

    def questions(data):
        rows = data['questions']
        if number == 15:
            rows['38'].update(
                reviewSelectionCount=2,
                reviewOptions=options(
                    'Lack of fossil evidence', 'Modern species are too complex',
                    'Evolution is a one-way process', 'DNA analysis shows irreversible changes',
                    'The environment continuously changes', 'Early theories were based on assumptions',
                ),
            )
            for question in (28, 29, 30):
                rows[str(question)].update(
                    reviewGroup=[28, 29, 30],
                    reviewPrompt='Which THREE topics do Jim and Jane plan to study?',
                )
        elif number == 21:
            for first, prompt in TEST_ONE_PART_THREE_STEMS.items():
                for question in (first, first + 1):
                    rows[str(question)].update(reviewGroup=[first, first + 1],reviewPrompt=prompt)
        else:
            for question in TEST_SEVENTEEN_KEYS:
                q = str(question)
                key = corrected_answer('listening-test-17', question, data['answers'][q])
                data['answers'][q] = rows[q]['answer'] = key
                data['alternatives'][q] = [key]
                rows[q]['why'] = {
                    10: 'Anna says an office would be useful when her husband works from home.',
                    21: 'Mona says her presentation is about the history of design from the 1800s.',
                    22: "Mona is worried about her teacher's reaction if she covers only one area.",
                }[question]
            groups = (
                ([17, 18], 'Which TWO points about lifting are most often forgotten?',
                 options('keep your head up', "don't bend your back", "don't lean to one side",
                         'use handles', 'stand with feet apart')),
                ([19, 20], 'Which TWO things should staff do when moving papers?',
                 options('wear a face mask', 'open windows', 'wear gloves',
                         'take frequent breaks', 'drink plenty of water')),
            )
            for members, prompt, choices in groups:
                for question in members:
                    rows[str(question)].update(
                        reviewPrompt=prompt, reviewGroup=members, reviewOptions=choices,
                    )

    return _patch_constant(html, 'DATA', questions)


def _trim_test_25_clips(html: str) -> str:
    def clips(data):
        # These source timestamps are rounded to whole seconds. Keep each
        # final clip inside the corresponding measured Part recording.
        for part, question in ((3, 30), (4, 40)):
            row = data['questions'][str(question)]
            row['timeEnd'] = min(row['timeEnd'], data['part_audio_boundaries'][str(part)]['end'])
    return _patch_constant(html, 'DATA', clips)


@lru_cache(maxsize=1)
def review_excerpts():
    return json.loads((ROOT / 'review-excerpts.json').read_text())


def _add_review_excerpts(html, rows):
    def excerpts(data):
        for question, row in rows.items():
            target = data['questions'][question]
            target['reviewExcerpt'] = row['text']
            target['reviewExcerptKind'] = row['kind']
            if row['kind'] == 'evidence':
                target['evidence'] = row['text']
            if 'clip' in row:
                target['reviewClip'] = row['clip']

    return _patch_constant(html, 'DATA', excerpts)


@lru_cache(maxsize=1)
def practice_clips():
    return json.loads((ROOT / 'practice-clips.json').read_text())


@lru_cache(maxsize=32)
def practice_data(number):
    payload = runtime(number)
    html = payload['files'][payload['entryPath']]
    start = re.search(r'\bconst DATA\s*=\s*', html).end()
    return json.JSONDecoder().raw_decode(html[start:])[0]


@lru_cache(maxsize=8)
def runtime(number: int):
    key = f'test-{number:02d}'
    expected = manifest()['entries'][key]
    data = (ROOT / (key + '.json')).read_bytes()
    if len(data) != expected['bytes'] or hashlib.sha256(data).hexdigest() != expected['runtimeSha256']:
        raise ValueError('listening_runtime_checksum')
    payload = json.loads(data)
    patch = {1: _restore_test_one_stems, 6: _allow_test_six_repeated_matching, 8: _restore_test_eight_material, 25: _trim_test_25_clips}.get(number)
    entry = payload['entryPath']
    html = payload['files'][entry]
    if patch:
        html = patch(html)
    if number in (15, 17, 21):
        html = _restore_review_options(html, number)
    rows = review_excerpts().get(str(number))
    if rows:
        html = _add_review_excerpts(html, rows['questions'])
    from .listening_practice import bind_practice
    html = _patch_constant(html, 'DATA', lambda data: bind_practice(
        number, data, practice_clips().get(str(number), {})))
    if number in (8, 10):
        html = html.replace(";$('.activity').forEach", ";$$('.activity').forEach")
        html = html.replace(";$('[data-vopt]').forEach", ";$$('[data-vopt]').forEach")
    html = html.replace('const items=[...DATA.vocabulary].sort(()=>.5-Math.random()).slice(0,10)',
                        'const items=[...DATA.vocabulary].sort(()=>.5-Math.random())')
    if '"reviewGroup"' in html:
        feedback = (ROOT / 'grouped-retry.js').read_text()
        html = html.replace('</body>', f'<script>{feedback}</script></body>', 1)
    payload['files'][entry] = html
    return payload
