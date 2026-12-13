"""Revision-specific offsets and teaching notes. No answer keys or source texts."""
from hashlib import sha256
import json

from . import reading_editorial
from .js_text import length as utf16_length

RANGES = {
    '0dd2c01a913cbcebd682a0d3816669aed7e8da64c4c62b53e1191e7eb2c588eb': (
        3544, 3751, 'Distinguish the reason to retain staff from the more general goal of bringing ideas into a business.'),
    'a08c4eade4e0f4d3787de92c829a9c93858949c559bee3a9aa2cc6cb22a9a468': (
        1, 450, 'Look for the service offered to people with personal problems, rather than the people who created it.'),
    '91ae1477d3802a6189a133634fe8041778c31f2177eeb89a474ea30feba8de68': (
        1618, 1894, 'The relevant figure measures spending on legal protection, rather than income earned from selling an invention.'),
    'c0862d81f4b6f686693fe1b29dca43c2d7b5ffce92ecfdd0513229d9a4c30bec': (
        2513, 2633, 'Eliminating one source of pollution still leaves an environmental issue that needs attention.'),
    '706d2750884459a4d3af7f9ad9d1b51049fd37b8f050ee83ba1452279c41dcfb': (
        2895, 3091, 'The researchers’ profession is given. The passage does not establish whether they took part in sport.'),
    '3cefd5a546b7a668ea6fd21696192d7d1441f366e7906c40404ea0cf06465c42': (
        5230, 5450, 'The recommendation concerns personal boundaries that can reduce resistance to workplace technology.'),
    '31569268b2c0915a7fb3fdf9971f2f212608cd19528818d76d1454c664a4be96': (
        1398, 1623, 'The reason for producing a local alternative is a gap in the official provision.'),
    '72a003c63cf723c53ae9c0c5ebe177b04a7b67f36d029101cbe868f4cc999664': (
        1845, 2030, 'Consider what large retailers must acquire before they can build a store.'),
    '7d60335e0d1e2a2069c90de0191d8cc10b83d4e539e3d0cbba6e04dccafc4892': (
        2031, 2221, 'Identify where the larger competitors are based, as distinct from where the smaller businesses close.'),
    '98b4458eafe83d18fa6930ea942e1caa80ebc6217ea6b20ea6ce3668738a1436': (
        3642, 4035, 'The description of the method expresses an opinion about its originality.'),
    '73488aa319de2883ff64138be60f0d5aaa22cbec02301a20fe92418fab51a735': (
        874, 1069, 'The question asks for the subject of the earliest paper, rather than where it was presented.'),
    '2f614e8d5dd9f2eb7f92b244623c98934d569aea61d5cac8eb5e173f8d629b36': (
        3210, 3512, 'Separate an operator supplying data from an organisation using the data for planning.'),
    '62f4aa735c740a75e16a94c967bd1f63f05f14887b7ac2ca8864b8a6fd523168': (
        2358, 2839, 'The change in scientific thinking involves social influences as well as formal procedures.'),
    'fd61d61b46eada248a5068328fa06835fbd0f316334073385b64e48e1767443e': (
        1699, 2098, 'Compare the response to information about other guests with both comparison groups.'),
    '1fd8eeffd50717d60adb2ed7413f830a73b65405018fcf5f949eb5117d19ccf0': (
        3398, 3538, 'The concern is how a display of professional qualifications might look to others.'),
    'c1f325f292d9f400816cb56f5614cbfa6d14534327cdcd25ea00cbb6991d9840': (
        4392, 4795, 'The author questions whether the findings transfer across national cultures.'),
    '715e36c88dd1fc2f3ac319a93451fd29ff9486eeaca6332815030a897918b050': (
        4563, 5030, 'The author contrasts two ways a customer might show appreciation and identifies which is more likely.'),
    'b812cbae5779faaa24b36a72140bf5e55984b081712e1d2e8ad56d8a9e85e37a': (
        5031, 5329, 'Compare the predicted responses of two generations. The direction of the comparison matters.'),
    '7dd80341392eeadc29f05a8750a50534834c34d116daecb5e9ce7c22598549fc': (
        892, 1101, 'The opening paragraph explains why an issue has become a business priority.'),
    '8bb6e65aa9b60bad1d7700f60e53685556073b72161607010b576ea1caa58d46': (
        5893, 6224, 'The relevant initiative addressed keeping staff informed as part of a wider programme.'),
    '8478abe93ee4c92aafd1690e23dce2dbd71bf1e6f352763523209ae87c1724a3': (
        425, 671, 'The examples refer to recurring stages of development rather than simply the names of species.'),
    '6810cc33eb5c96e00c5e55db42a5206845e41cb3f8b177ef249a46de4c36df53': (
        3827, 4359, 'The example illustrates why an observer must specify exactly what was recorded.'),
    '700f40584fc8805fdeff5f16a3f417611307926ee0ce35eb595e6f71b71ce3c9': (
        777, 1013, 'Identify the activity modified by the adjective in the second position of the contrast.'),
    'eeec61b630ad6d17fd9af95265165b96d94d7b1e9ca6e28d16bf2eda95e19ba2': (
        2454, 2594, 'The contrast concerns how nutrients are supplied, rather than the amount supplied.'),
    'b42bc631c72990ca5ac64dcd5840160f0aef5e5b3551fb5aa53081607ae27b61': (
        2175, 2415, 'Compare the capacity of a handheld device with a physical collection.'),
    'f1657689f4acb3c6fc1810889076a8e1ad27de56323f6a8fb0656315a2db955f': (
        4920, 5066, 'Look for a second food source mentioned alongside the adult animal.'),
    '9eaba4c385329a73b8b94056f678015ff1a6971f053c930e850aaf4c6122d3d2': (
        4920, 5066, 'This blank asks for the effect on the whole ecosystem, rather than the effect on one predator.'),
    'aca7cb02032eb7cd390067542fbd04ab99e55a1ed58fb2622c3a099b6f660a9a': (
        1901, 2051, 'The key distinction is when it first became possible to predict the later assessment.'),
    'df4d5b2f36155070f9f4788f77a04da891a0a8cc3729223fd0856cb8008ee3fc': (
        493, 689, 'The passage gives a mechanism by which food preparation removes a danger.'),
    'be0b0af2c4a1fbe590f93fce08bc0ff9326f6fd582252af966e2295f1a19db3d': (
        1, 357, 'The comparison is about early access to observations, rather than the size of each place.'),
    'e4007b9267014c9c446f0229a1a0e378ab79a51848492e5abe0b25df63089c17': (
        986, 1097, 'Distinguish an earlier suggestion for listening from the later quantitative experiment.'),
    '569d8cf84d9d30e6e2696a73b90157a6bd8352f27463d7858e186828e0ef6b83': (
        3641, 3953, 'The application described here involves combining measurements across a large area.'),
    '36140867625c2cc24aac7bb2a9afaa5463a817103a81a5a2c3a19b5de5717cee': (
        1, 381, 'Look at the explanation of how participants keep track of previous exchanges.'),
    '76127a791d05bdfa3e07980a5fa184a3f1eb22da7a00e6c08c70a7a6ec6708ef': (
        2047, 2416, 'The lack of a local source makes the location of the discovery significant.'),
    'ad49b41c232bae5d3465d9d281297f74b19f7a13e2689cb3412514a196ad1726': (
        403, 562, 'The writer links the need for a household skill to the cost of buying finished goods.'),
    '010b783cef4712baf04e7c6e935f023e6ca17362196edefd74db0bf2570e18c7': (
        4340, 4509, 'Care in choosing a product does not establish which particular quality drove the choice.'),
    '3035b6f3d8738398f7fb2e6d6d5f61fbe94f3c6e00861ebd1d8c3566504bd8d2': (
        2018, 2271, 'Two materials are named for the earlier structures. Identify the one missing from the notes.'),
    'f7fb157ffb4ffb2e41a4d627712a3444b8100a7d082926c0c27a4fbbc31c2414': (
        2018, 2271, 'The name belongs to the person responsible for producing the components, rather than the site.'),
    '98c226643faa7e57b41a94ae281844ac9c8ffa38f6ccf6e3473213be4c4780cb': (
        1925, 2137, 'Look for the people responsible for providing a variety of designs.'),
    '2f2b5ef1356e10790b276843cb9d33f1dfa9c7fc1c11fd8fbbd47c0a16b13466': (
        3173, 3368, 'The test separates reading an expression from identifying a person.'),
    'fe44a90800c9901438bece12835ddd32464e44ba1cefd5465cde76296d0d8214': (
        4026, 4262, 'The study singles out one side when discussing the consequences of impaired vision in infancy.'),
    '22bda6f56be1260d210c84e6042f91e30a08c0e2461d547dc433879afdbf49c3': (
        2916, 3165, 'The passage contrasts a direct cause with the indirect impact of new arrivals.'),
    '29621b87cb3372d71e809824bea9270897f3c4ae5d4d4d3d53bf8db5a36fb9b6': (
        3470, 3636, 'The effect was observed when several directions of rotation were combined simultaneously.'),
    '4ffbf72e18725867b7507ab8fce0c64dbd6fb34c7dba3f3429594c6ed1a53a7d': (
        1529, 1896, 'The benefit is the level of detail available to people who use the results.'),
    '18915e62f742e78432526b2752a73c1ec16ae536bd51eeb86534d6cedf702728': (
        3469, 3955, 'The initial comparison changes when the researchers take account of who provided the instruction.'),
}
EDITION = sha256(json.dumps(RANGES, sort_keys=True).encode()).hexdigest()


def evidence_window(row, body):
    if (not row.get('evidence_quote') or row.get('evidence_start_char') is not None
            or row.get('evidence_end_char') is not None or not row.get('question_text')):
        return None
    source = [str(row['id']), body, row['question_text'], row['correct_answer']]
    hit = RANGES.get(sha256(json.dumps(source, ensure_ascii=False).encode()).hexdigest())
    if hit:
        start, end, explanation = hit
        if 0 <= start < end <= len(body):
            return start, {'evidence_quote': body[start:end], 'explanation': explanation}
    return None


def _with_range(row, body):
    window = evidence_window(row, body)
    if not window:
        return row
    start, changes = window
    offset = utf16_length(body[:start])
    return {**dict(row), **changes, 'evidence_start_char': offset,
            'evidence_end_char': offset + utf16_length(changes['evidence_quote'])}


def current_question(row, body=None, *, legacy=False):
    question = reading_editorial.current_question(row, body, legacy=legacy)
    return question if legacy or not body else _with_range(question, body)


def project_section(passage, questions, groups, paragraphs, occurrences):
    passage, questions, groups, paragraphs, occurrences = reading_editorial.project_section(
        passage, questions, groups, paragraphs, occurrences)
    body = passage['body_text']
    return passage, [_with_range(q, body) for q in questions], groups, paragraphs, occurrences
