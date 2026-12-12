"""Canonical practice evidence for the native Listening course."""
from functools import lru_cache
import unicodedata


def extend_script_units(specs):
    # Keep the q identifiers that are already in saved work. These are the
    # additional gaps in the restored transcript and the two reordered parts.
    missing = {8: [f'{part}:{part * 100 + n}' for part in range(1, 5)
                   for n in range(1, 11 if part == 4 else 9)],
               10: [f'{part}:{part * 100 + n}' for part in range(1, 5) for n in range(1, 9)],
               25: ['3:123', '3:124'], 31: ['3:124']}
    for number, extra in missing.items():
        script = specs[f'listening-test-{number}']['activities'].setdefault('script', {'units': []})
        script['priorUnits'] = list(script['units'])
        script['units'] = list(dict.fromkeys([*script['units'], *extra]))
        script['minimum'] = len(script['units'])
    return specs


def upgrade(work, spec):
    script = spec['activities'].get('script', {})
    if 'priorUnits' not in script or work.get('scriptEdition') == 2:
        return work
    # Never withdraw a previously completed script or relock later tests.
    prior = script['priorUnits']
    previous = work['units'].get('script', [])
    retained = bool(prior or work['exam']) and set(prior).issubset(previous)
    return {**work, 'scriptEdition': 2, 'legacyScriptComplete': retained}


def _text(value):
    return ' '.join(unicodedata.normalize('NFKC', value).lower().replace('.', '').replace(',', '').split())


def _set(value):
    tokens = [unicodedata.normalize('NFKC', item).strip().lower() for item in value.split(',')]
    return frozenset(tokens) if all(tokens) and len(tokens) == len(set(tokens)) else frozenset()


@lru_cache(maxsize=32)
def _material(number):
    from .listening_runtime import practice_data
    from .listening_practice import retry_questions
    data = practice_data(number)
    questions = {q['number']: q for q in retry_questions(data)}
    script = {f"{g['part']}:{g['q']}": _text(g['answer']) for g in data['script_completion']}
    units = {kind: {x['unit']: x['questions'] for x in items}
             for kind, items in data['practice'].items()}
    return questions, script, units


def verified_units(source, activity, answers):
    if activity == 'vocab':
        return {k for k, v in answers.items() if _text(k) and _text(k) == _text(v)}
    questions, script, units = _material(int(source.rsplit('-', 1)[1]))
    if activity == 'script':
        return {k for k, v in answers.items() if script.get(k) and script[k] == _text(v)}
    passed = set()
    for unit, answer in answers.items():
        ids = [int(unit)] if activity == 'review' else units[activity][unit]
        first = questions[ids[0]]
        if activity == 'multi' or ',' in first['key'] and first['pair'] == ids:
            expected = _set(','.join(questions[n]['key'] for n in ids))
            ok = expected and _set(answer) == expected
        elif activity == 'review' and len(first['pair']) > 1:
            # Require the entire group in one check. Two partial submissions
            # of the same choice cannot establish mastery of two slots.
            group = first['pair']
            expected = _set(','.join(questions[n]['key'] for n in group))
            ok = expected and _set(','.join(answers.get(str(n), '') for n in group)) == expected
        else:
            value = _text(answer)
            ok = value and any(value == _text(v) for v in (first['key'], *first['alternatives']))
        if ok:
            passed.add(unit)
    return passed


def record_proof(work, activity, passed):
    proofs = work.get('verifiedUnits', {})
    return {**work, 'verifiedUnits': {**proofs, activity: sorted(set(proofs.get(activity, ())) | passed)}}


def reward_status(status):
    # Expose only positive, available practice transitions to the ledger.
    # Official exam rewards are handled by the exam submission path.
    return {'activities': {key: {'complete': item.get('mastered', False)}
                           for key, item in status['activities'].items() if key != 'exam'}}
