"""Current-edition repairs to incomplete passages and their computer-test layouts."""
from hashlib import sha256
from html import escape
from uuid import NAMESPACE_URL, uuid5

from .js_text import length
from .reading_reviewed_spans import WINDOW_EDITION

MI = 'eff317d4-3539-5aef-88e5-48c8e6a6521d'
MI_SOURCE = 'f64a669850bcadeb30741f1e2cddebafae4b846231585c89fd79a1e06d3222d4'
# Editorial additions. Append to preserve all existing dictionary coordinates.
MOTOR = ('Bodily-kinesthetic intelligence involves coordinating movement. Learners can practise '
         'precise movements by working with construction materials to build a model. '
         'Playing sports helps them coordinate larger movements.')
NATURE = ('Naturalist intelligence involves recognising patterns in the living world. '
          'Learners can explore a local habitat, then organise collections of items such as fallen leaves by shape.')
SUPPLEMENT = '\n\n' + MOTOR + '\n\n' + NATURE
MI_REVIEW = {
    'e3c24c1d-ebf4-55f9-8db2-75eb2328db5e': ('other people', 'construction materials', [], MOTOR,
         'Building a model develops physical coordination. Working with other people is an interpersonal skill.'),
    '20c90de5-4c42-5952-81d3-74b25b899d29': ('collections', 'collections', [], NATURE,
         'Sorting leaves by shape is an example of organising collections of natural objects.'),
    'fe57db9d-bb21-50d9-8694-f06e64f658e1': ('discussions', 'discussion', ['discussions'],
         'actively participating in discussion',
         'The linguistic activity is taking part in discussion. The passage uses the singular form.'),
}
GROUP_REPAIRS = {
    'f5d82552-bd16-5c36-84df-e071df54b605': (
        ('problems with peoples ', "problems with people’s "),),
    '06a1ab46-8964-5cfd-81bc-558c04416e38': (
        ('Which group of people is at the bottom of an early state but higher than the farmer?',
         'Which group ranks just above agricultural workers in an early state?'),),
    'c6a2aca7-0a1f-56b4-8cd1-1f364bd5159e': (
        ('<span class="fill-field"><span class="fqn">3</span>',
         'In 1976 the founders of <span class="fill-field"><span class="fqn">3</span>'),
        (' was bought from its original owners.', ' sold their share in the company.'),
        ('By the end of the decade ', 'In 1999, '),
        (' had become the biggest selling home entertainment product.', ' led sales of game hardware and software.')),
}
REVIEW_EDITION = sha256(repr((WINDOW_EDITION, MI_SOURCE, MI_REVIEW, GROUP_REPAIRS)).encode()).hexdigest()


def is_source(body):
    return bool(body) and sha256(body.encode()).hexdigest() == MI_SOURCE


def supplement(passage, paragraphs):
    body = passage['body_text']
    if str(passage['id']) != MI or not is_source(body):
        return passage, paragraphs
    lines = list(paragraphs)
    position = max((p['position'] for p in lines), default=0)
    for index, text in enumerate((MOTOR, NATURE), 1):
        body += '\n\n' + text
        lines.append({'id':str(uuid5(NAMESPACE_URL, MI+text)), 'passage_id':MI,
                      'position':position+index, 'text':text, 'label':None, 'is_footnote':False,
                      'start_char':length(body)-length(text), 'end_char':length(body)})
    return {**dict(passage), 'body_text':body}, lines


def current_layout(source, passage):
    if not source:
        return source
    result = dict(source)
    if str(passage['id']) == MI and passage['body_text'].endswith(SUPPLEMENT):
        html = source.get('passageHtml', '')
        old = '<h3>Bodily-kinesthetic intelligence:</h3>\n<p>Involves understanding how to communicate'
        html = html.replace(old, '<h3>Interpersonal intelligence:</h3>\n<p>Involves understanding how to communicate')
        result['passageHtml'] = html.removesuffix('</div>') + '<p>'+escape(MOTOR)+'</p><p>'+escape(NATURE)+'</p></div>'
    groups = source.get('groups', {})
    for key, changes in GROUP_REPAIRS.items():
        if key not in groups or any(groups[key].count(old)!=1 for old,_ in changes):
            continue
        updated = groups[key]
        for old,new in changes:
            updated = updated.replace(old, new)
        result['groups'] = {**result.get('groups', {}),key:updated}
    return result
