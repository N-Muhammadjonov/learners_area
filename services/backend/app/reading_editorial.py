"""Reviewed question corrections used by current practice and newly started attempts."""

from .reading_answer_budget import exceeds_word_budget
from .reading_choices import bind_choice_slots
from .js_text import length as js_length
from .reading_review_layout import MI_REVIEW, SUPPLEMENT, is_source, supplement
from .reading_reviewed_spans import reviewed_window

EDITORIAL_POLICY = 'reading-editorial-v1'
SCORING_POLICY = 'reading-snapshot-v2'

# Stable question IDs and the original keys keep this edition scoped to the
# audited material. Existing attempts opt into their original scoring policy.
V1_CORRECTIONS = {
    '19941ac4-92b2-5db6-81a8-db50bd7cfdab': (
        'neem cakes', {
            'correct_answer': 'neem seeds',
            'accepted_answers': ['seeds'],
            'evidence_quote': 'they gathered seeds from the surrounding area to sell for NPM in other villages',
            'explanation': 'The women earned money by gathering and selling neem seeds. Neem cakes are mentioned as a crop treatment.',
        },
    ),
    'a3978cf0-f601-419a-a800-36e8f1bca25a': (
        'areas', {
            'explanation': 'Question 12 asks what remains unavailable. The passage describes areas of the Web that the archive could not save.',
        },
    ),
    '660a4036-0651-499a-b9d7-e22dfca37b4b': (
        'accessible', {
            'correct_answer': 'archivists',
            'accepted_answers': [],
            'explanation': 'Question 13 asks who cannot access some of those areas. The passage identifies archivists.',
        },
    ),
    '2b14ddea-3328-55b9-87ce-1ebf7588b3f4': (
        'bee-keeping', {
            'correct_answer': 'beekeeping',
            'accepted_answers': ['bee-keeping'],
            'explanation': 'The passage describes Walter Coates’s records as notes about beekeeping. Both spellings refer to the same activity.',
        },
    ),
    '5fea4dec-5c14-41a4-b850-711914e29d9e': (
        'behavior', {
            'correct_answer': 'behaviour',
            'accepted_answers': ['behavior'],
            'explanation': 'The researchers learn by observing how consumers behave in their homes. Behaviour and behavior are British and American spellings.',
        },
    ),
    '76a0d87f-d8d7-4f04-aa44-402c4aa90525': (
        'cartoons and serials', {
            'accepted_answers': ['serials and cartoons', 'cartoons serials', 'serials cartoons',
                                 'cartoons and serial', 'serial and cartoons', 'cartoons, serials', 'serials, cartoons'],
            'explanation': 'The passage identifies cartoons and serials as the two types generally made outside major studios.',
        },
    ),
}


YAWNING = '0efc32f5-26ca-5f43-8572-3e262b9201ea'
HISTORY = '61a991b2-afc9-4d13-8dc3-190fa8211881'
WORD_BANK = ('Complete the summary with one word from the list for each answer. '
             'Choose from archive, areas, accessible, functions, features, social, '
             'relevant, political, archivists, web and non-authorised.')
TWO_WORDS = {'max_words': 2, 'number_allowed': True, 'word_budget': 'words_and_number'}

CORRECTIONS = {
    **V1_CORRECTIONS,
    'a7bd84d3-4e29-486b-86f1-a0bdc225f4af': ('false', {
        'correct_answer': 'not_given', 'accepted_answers': ['not_given'],
        'evidence_quote': 'our ancestors stand accused of wiping out mega fauna',
        'explanation': 'The passage discusses extinctions caused by our ancestors. It gives no information about the last 100 years, so the claim is neither confirmed nor contradicted.',
    }),
    '65a1e7b3-869e-487c-a149-c7fc89662ed6': ('political', {
        'evidence_quote': 'a two-terabyte archive of sites related to the 2000 presidential election',
        'explanation': 'A presidential election is a political event. The word bank supplies the adjective for this category of records.',
    }),
    '660a4036-0651-499a-b9d7-e22dfca37b4b': ('accessible', {
        **V1_CORRECTIONS['660a4036-0651-499a-b9d7-e22dfca37b4b'][1],
        'evidence_quote': 'Some parts of ABCNEWS.com are forbidden to archivists.',
    }),
    'a12508fa-067c-4d71-a3b5-d4d24c2577b8': ('up to date', {
        'correct_answer': 'accessible', 'accepted_answers': [],
        'evidence_quote': 'transfer its data to new hard drives every three years so that the information contained is not lost',
        'explanation': 'Moving the archive to new drives preserves access to the original records. Copies of a historical page keep its original content.',
    }),
    '3edd12e8-62fc-59d6-8b3d-5327659558dc': ('B', {
        'evidence_quote': 'the mouth provides a sufficient airway',
        'explanation': 'Most people could still yawn with their nostrils closed. Air passing through the mouth was sufficient.',
    }),
    '180cc8a4-bb88-5d82-8cd2-468002c29d87': ('C', {
        'evidence_quote': 'gaping of the jaws is an essential component of the fixed action pattern of the yawn',
        'explanation': 'With teeth clenched, people felt stuck halfway through the yawn. Completing it required opening the jaws wide.',
    }),
    '4fdfda02-a336-5998-82d6-fb8d9f27c1f9': ('D', {
        'evidence_quote': 'This variant tests the adequacy of the nasal airway to sustain a yawn.',
        'explanation': 'The experiment asked whether the nose alone could sustain a yawn. The result was negative. The question asks for the purpose of the test.',
    }),
    '8da6f039-32d5-5777-8077-65b402d79033': ('weight position', {
        'correct_answer': 'weight, position',
        'accepted_answers': ['weight position', 'position weight', 'position, weight', 'weight,position', 'position,weight'],
        'answer_constraint': TWO_WORDS,
        'evidence_quote': 'the weight and position of the people in them',
        'explanation': 'The riders’ weight and where they sit both affect the spin. Enter the two nouns separated by a comma to keep within the two-word limit.',
    }),
    'ea4bc1c9-128a-5c6f-8da5-d4b3a671edf4': ('resonance frequency', {
        'answer_constraint': TWO_WORDS,
        'evidence_quote': 'at its resonance frequency it could speed up uncontrollably',
        'explanation': 'The passage names the frequency at which a revolving car could accelerate out of control.',
    }),
    'cd6ce25f-9607-5388-8e80-1e7f3dd1814b': ('three axes', {
        'answer_constraint': TWO_WORDS, 'accepted_answers': ['3 axes'],
        'evidence_quote': 'turned on all three axes simultaneously, they became so nauseous they almost blacked out',
        'explanation': 'The pilots felt sick when the machine rotated them around all three axes at once.',
    }),
    '48c88d77-cc0f-52f5-867f-b05d7cc71bd8': ('headaches', {
        'answer_constraint': TWO_WORDS,
        'evidence_quote': 'they also developed headaches and other problems about two days later',
        'explanation': 'The delay of about two days distinguishes these headaches from the nausea during the ride.',
    }),
    '5bc1f0d7-5bcf-5312-87a8-b25587b0baad': ('coriolis illusion', {
        'answer_constraint': TWO_WORDS,
        'evidence_quote': 'the Coriolis illusion comes into play. This is an agreeable tumbling feeling',
        'explanation': 'The passage calls the tumbling sensation agreeable and names the effect that causes it.',
    }),
}


def current_question(row, body: str | None = None, *, legacy=False):
    result = _reviewed_question(row, body, legacy=legacy)
    if legacy or not result.get('accepted_answers'):
        return result
    # Never advertise a variant in Review that the stated limit rejects.
    # Choice and matching labels are independent of text-completion limits.
    code = (result.get('type_code') or result.get('type') or '').lower()
    if code not in {'sc', 'sen', 'note', 'flow', 'diag', 'summary', 'table', 'saq',
                    'short_answer', 'sentence_completion', 'note_completion', 'flow_chart_completion',
                    'diagram_label_completion', 'summary_completion', 'table_completion'}:
        return result
    rules = result.get('answer_constraint') or {}
    limit = rules.get('max_words', rules.get('maxWords'))
    if type(limit) not in (int, float):
        if code in {'short_answer', 'saq'}:
            return result
        limit = 3
    variants = [v for v in result['accepted_answers'] if not exceeds_word_budget(v, limit, rules)]
    return result if variants == result['accepted_answers'] else {**dict(result), 'accepted_answers':variants}


def _reviewed_question(row, body, *, legacy):
    uid = str(row['id'])
    correction = (V1_CORRECTIONS if legacy else CORRECTIONS).get(uid)
    changes = correction[1] if correction and row['correct_answer']==correction[0] else {}
    first = None
    if not legacy and body:
        source = body.removesuffix(SUPPLEMENT)
        window = reviewed_window(row,source)
        if window:
            first, edits = window
            changes = {**changes, **edits}
        if uid in MI_REVIEW and is_source(source):
            old, new, variants, quote, note = MI_REVIEW[uid]
            if row['correct_answer'] == old:
                body = source + SUPPLEMENT
                changes = dict(correct_answer=new,accepted_answers=variants,evidence_quote=quote,explanation=note)
    if not changes:
        return row
    result = {**dict(row), **changes}
    if body is not None and (quote := changes.get('evidence_quote')):
        start = body.find(quote) if first is None else first
        if start >= 0:
            result['evidence_start_char'] = js_length(body[:start])
            result['evidence_end_char'] = js_length(body[:start + len(quote)])
        else:
            result['evidence_quote'] = None
            result['evidence_start_char'] = result['evidence_end_char'] = None
    return result


def project_section(passage, questions, groups, paragraphs, occurrences):
    # Project the revised text only after dictionary resolution against the raw
    # source. All offsets in a single edition then share the same coordinate space.
    passage, paragraphs = supplement(passage, paragraphs)
    pid = str(passage['id'])
    body = passage['body_text']
    if pid == YAWNING:
        import re
        boundaries = [m.end() for m in re.finditer(r'yawn(?=Subjects are asked|This variant tests)', body)]
        if boundaries:
            def separate(text):
                return re.sub(r'yawn(?=Subjects are asked|This variant tests)', 'yawn\n', text)

            def move(row, prefix=''):
                result = dict(row)
                for key in ('start_char','end_char'):
                    value = row.get(prefix+key)
                    if value is not None:
                        result[prefix+key] = value + sum(
                            idx < value or (idx == value and key == 'start_char') for idx in boundaries)
                return result

            body = separate(body)
            passage = {**dict(passage), 'body_text':body}
            paragraphs = [{**move(r),'text':separate(r['text'])} if r.get('text') else move(r)
                          for r in paragraphs]
            occurrences = [move(r) for r in occurrences]
            questions = [move(q,'evidence_') for q in questions]
    if pid == HISTORY:
        groups = [{**dict(g),'instructions_text':WORD_BANK}
                  if g.get('from_question_no') == 11 and g.get('to_question_no') == 14
                  and 'up to date' in (g.get('instructions_text') or '') else g for g in groups]
    return passage, bind_choice_slots([current_question(q,body) for q in questions]), groups, paragraphs, occurrences
