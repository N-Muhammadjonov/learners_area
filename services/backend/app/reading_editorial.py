"""Reviewed question corrections used by current practice and newly started attempts."""

from .js_text import length as js_length

EDITORIAL_POLICY = 'reading-editorial-v1'
SCORING_POLICY = 'reading-snapshot-v2'

# Stable question IDs and the original keys keep this edition scoped to the
# audited material. Existing attempts opt into their original scoring policy.
CORRECTIONS = {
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


def current_question(row, body: str | None = None):
    correction = CORRECTIONS.get(str(row['id']))
    if not correction or row['correct_answer'] != correction[0]:
        return row
    changes = correction[1]
    result = {**dict(row), **changes}
    if body is not None and (quote := changes.get('evidence_quote')):
        start = body.find(quote)
        if start >= 0:
            result['evidence_start_char'] = js_length(body[:start])
            result['evidence_end_char'] = js_length(body[:start + len(quote)])
        else:
            result['evidence_quote'] = None
            result['evidence_start_char'] = result['evidence_end_char'] = None
    return result
