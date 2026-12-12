"""Question metadata shared by the gated Listening review and practice activities."""
import json
import re
from functools import lru_cache
from pathlib import Path

# The paper's word restrictions change inside a Part. Each key is the first
# question governed by a new restriction. Choices have a separate instruction.
LIMITS = {
    1: {1:'3n', 11:'2n', 31:'1'}, 2: {1:'1n', 21:'3n'}, 3: {1:'1n', 31:'1'},
    4: {1:'1n', 31:'2'}, 5: {1:'1n', 31:'1'}, 6: {1:'1n', 16:'2', 31:'1'},
    7: {1:'2n', 31:'1'}, 8: {1:'1n', 31:'1', 35:'2'},
    9: {1:'3n', 5:'3', 21:'3or', 31:'2'}, 10: {1:'2n', 31:'1'},
    11: {1:'1n', 31:'1'}, 12: {1:'1n', 31:'1'}, 13: {1:'1n', 31:'1'},
    14: {1:'3n', 28:'1'}, 15: {1:'3n', 16:'1', 18:'2', 31:'1'},
    16: {1:'3n', 16:'3', 31:'1'}, 17: {1:'1n', 31:'1'}, 18: {1:'2n', 31:'1'},
    19: {1:'2n', 8:'2', 11:'2n', 18:'1n', 31:'1'},
    20: {1:'2n', 11:'3n', 30:'2', 38:'2n'}, 21: {1:'3n', 11:'2n', 31:'1'},
    22: {1:'1n', 31:'1'}, 23: {1:'1n', 31:'1'}, 24: {1:'1n', 31:'1'},
    25: {1:'1', 31:'3', 38:'2n'}, 26: {1:'1', 6:'1n', 31:'1'},
    27: {1:'1n', 11:'3n', 31:'1'}, 28: {1:'1n', 31:'2'}, 29: {1:'1n', 31:'1'},
    30: {1:'1n', 31:'1'}, 31: {1:'1n', 31:'1'}, 32: {1:'2n', 31:'2'},
}
RULES = {
    '1':'ONE WORD ONLY', '2':'NO MORE THAN TWO WORDS', '3':'NO MORE THAN THREE WORDS',
    '1n':'ONE WORD AND/OR A NUMBER', '2n':'NO MORE THAN TWO WORDS AND/OR A NUMBER',
    '3n':'NO MORE THAN THREE WORDS AND/OR A NUMBER', '3or':'NO MORE THAN THREE WORDS OR A NUMBER',
}
MAPS = {1:(18,20), 9:(16,20), 11:(11,14), 12:(16,20), 18:(11,15), 21:(18,20),
        22:(16,20), 24:(15,20), 29:(15,20), 30:(15,20), 31:(16,20), 32:(17,20)}
GROUP_STEMS = {
    (5,17): 'Which TWO factors does Arthur consider important when starting a business?',
    (5,19): 'Which TWO kinds of support were important for Arthur?',
    (7,18): 'Which THREE pieces of training advice does the speaker give?',
    (9,25): 'Which THREE things do Marco and Jenna have to do now for the project?',
    (10,13): 'Which TWO conditions are best for seeing fish?',
    (19,5): 'Which THREE facilities have recently opened in Leeds city centre?',
    (20,27): 'Which THREE courses are compulsory?',
}


@lru_cache(maxsize=1)
def courses():
    return json.loads(Path(__file__).with_name('original_listening_course.json').read_text())


def groups(number, rows):
    pairs = set()
    for row in rows.values():
        q, pair = row['q'], row.get('pair')
        members = row.get('reviewGroup') or row.get('multi_group')
        if members:
            pairs.add(tuple(sorted(members)))
        elif number == 4 and 11 <= q <= 14:
            pairs.add((11, 12) if q < 13 else (13, 14))
        elif pair:
            pairs.add(tuple(sorted((q, pair))) if pair <= 40 else tuple(sorted(
                item['q'] for item in rows.values() if item.get('pair') == pair)))
        elif row.get('reviewSelectionCount'):
            pairs.add((q,))
    return sorted(pairs)


@lru_cache(maxsize=1)
def vocabulary_glosses():
    path = Path(__file__).resolve().parents[1] / 'assets/listening/practice-words.json'
    return json.loads(path.read_text())


def bind_practice(number, data, timings):
    glossary = vocabulary_glosses().get(str(number), {})
    for item in data['vocabulary']:
        word = item.get('headword') or item['word']
        item.update(headword=word, definition=item.get('definition') or item.get('def'),
                    uzbek=item.get('uzbek') or item.get('uz'), type=item.get('type') or item.get('pos'))
        if word in glossary:
            definition, meaning = glossary[word]
            item.update(definition=definition, **{'def':definition}, uzbek=meaning, uz=meaning)
            # Prefer the actual sentence over a generic Part name.
            for part in data['transcript'].values():
                pos = part.casefold().find(word.casefold())
                if pos >= 0:
                    before = re.split(r'[.!?]\s+|\n', part[:pos])[-1]
                    after = re.split(r'(?<=[.!?])\s+|\n', part[pos+len(word):])[0]
                    item['context'] = (before + part[pos:pos+len(word)] + after).strip()
                    break
    if number == 25:
        # The pinned file includes 35 seconds of trailing silence. The restored
        # transcript ending now finishes at 25:38, before the final pause.
        data['part_audio_boundaries']['4']['end'] = 1540.0
    if number == 9:
        # The recording resumes with this line after the 30-second pause.
        data['transcript']['1'] = data['transcript']['1'].replace(
            'Rachel: Yes. Oh, you must join.',
            'Rachel: Yes. Tom: OK. It says in the leaflet that they get together twice a month. '
            'Is that right? Yes. Oh, you must join.', 1)
    rows = data['questions']
    actions = courses()[data['test_id']]['activities']
    sets = groups(number, rows)
    for group in sets:
        first = rows[str(group[0])]
        prompt = GROUP_STEMS.get((number, group[0]), first.get('reviewPrompt') or first['prompt'])
        for n in group:
            row = rows[str(n)]
            row.update(reviewGroup=list(group), reviewPrompt=prompt)
            if number in (4, 5):
                row['practiceKey'] = data['alternatives'][str(n)][group.index(n)]
    for key, row in rows.items():
        n = row['q']
        if key in timings:
            item = timings[key]
            row['reviewClip'] = item['clip']
            if item.get('text'):
                row.update(reviewExcerpt=item['text'], reviewExcerptKind='evidence', evidence=item['text'])
        if row.get('reviewExcerpt'):
            # The original renderer reads evidence, whereas transcript navigation
            # and practice use reviewExcerpt. Keep them on the same passage.
            row['evidence'] = row['reviewExcerpt']
        if number == 19 and n == 11:
            row['why'] = 'Permission was granted in 1855. The college opened two years later, in 1857.'
        if number in MAPS and MAPS[number][0] <= n <= MAPS[number][1]:
            row['mapQuestion'] = True
        if row.get('reviewOptions') or row.get('options'):
            total = row.get('reviewSelectionCount') or len(row.get('reviewGroup', [])) or 1
            row['instruction'] = {1:'Choose ONE answer.', 2:'Choose TWO different answers.',
                                  3:'Choose THREE different answers.'}[total]
        else:
            limits = LIMITS[number]
            row['instruction'] = 'Write ' + RULES[limits[max(k for k in limits if k <= n)]] + '.'
            if number == 14 and n == 3:
                row['instruction'] = 'Write both days, from the first day through the last.'
    data['practice'] = {
        kind: [dict(unit=unit, questions=list(sets[index]) if kind == 'multi' else
                    [int(re.search(r'\|Q(\d+)', unit)[1])]) for index, unit in enumerate(action['units'])]
        for kind, action in actions.items() if kind in ('matching', 'mcq', 'map', 'multi', 'completion')
    }


def retry_questions(data):
    questions = []
    for number, row in data['questions'].items():
        questions.append({
            'kind':'retry', 'number':row['q'], 'key':row.get('practiceKey') or data['answers'][number],
            'alternatives':data['alternatives'].get(number, []),
            'pair':row.get('reviewGroup', []),
            'evidence':{'why':row.get('reviewExcerpt') or row['evidence'] or row['why']},
        })
    return questions
