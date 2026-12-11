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


def question_stem(number: int, question: int, text: str) -> str:
    if number == 1 and text == 'Choose TWO correct answers.':
        return TEST_ONE_PART_THREE_STEMS.get(question if question % 2 else question - 1, text)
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

    def papers(parts):
        for number, stem in TEST_ONE_PART_THREE_STEMS.items():
            heading = f'<p><strong>Questions {number}-{number + 1}</strong></p>'
            parts['3'] = parts['3'].replace(heading, heading + f'<p>{escape(stem)}</p>', 1)

    return _patch_constant(_patch_constant(html, 'DATA', questions), 'PARTS', papers)


def _trim_test_25_clips(html: str) -> str:
    def clips(data):
        # These source timestamps are rounded to whole seconds. Keep each
        # final clip inside the corresponding measured Part recording.
        for part, question in ((3, 30), (4, 40)):
            row = data['questions'][str(question)]
            row['timeEnd'] = min(row['timeEnd'], data['part_audio_boundaries'][str(part)]['end'])
    return _patch_constant(html, 'DATA', clips)


@lru_cache(maxsize=8)
def runtime(number: int):
    key = f'test-{number:02d}'
    expected = manifest()['entries'][key]
    data = (ROOT / (key + '.json')).read_bytes()
    if len(data) != expected['bytes'] or hashlib.sha256(data).hexdigest() != expected['runtimeSha256']:
        raise ValueError('listening_runtime_checksum')
    payload = json.loads(data)
    patch = {1: _restore_test_one_stems, 25: _trim_test_25_clips}.get(number)
    if patch:
        entry = payload['entryPath']
        payload['files'][entry] = patch(payload['files'][entry])
    return payload
