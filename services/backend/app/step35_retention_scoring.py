"""Literal Python port of retention/normalize.ts, measurement.ts, evaluator.ts (deterministic v5)."""
from __future__ import annotations
import re,unicodedata
from functools import lru_cache

VERSION='retention-deterministic-v5'
STAGED_VERSION='retention-deterministic-v6'
PREVIOUS_CONTEXT_VERSION='retention-deterministic-v7'
CONTEXT_VERSION='retention-deterministic-v8'
FUNCTION=set('a an the of in on at to for with by from as that which was were is are be been being am do does did has have had it its this these those there their and or so than then into about over after before when while also very more most such'.split())
NEGATIVE=['isn:is','wasn:was','weren:were','doesn:does','don:do','didn:did','hasn:has','haven:have','hadn:had','can:can','couldn:could','wouldn:would','shouldn:should','won:will','ain:is']
NUMBER={**dict(zip('zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(),range(20))),**dict(zip('twenty thirty forty fifty sixty seventy eighty ninety'.split(),range(20,100,10)))}
SCALE={'hundred':100,'thousand':1000,'million':1000000,'billion':1000000000}
BOUNDARY={',',';'}
CLAUSE={'.',',',';','but','however','though','although','yet','whereas'}
NEGATION={'not','never','no','without','none','neither','nor'}
FILLER={'not','never','no','but','and','so','however','what','all',',','actually','really','at'}
DISCLAIMER=['happen','true','correct','accurate','real','fact']

def normalize(raw):
    s=re.sub(r'(?<=\d)[,\u00a0\u202f\u2009](?=\d)','',raw or '')
    s=unicodedata.normalize('NFKC',s).lower().translate(str.maketrans({'\u2018':"'",'\u2019':"'",'\u02bc':"'",'`':"'",'´':"'"}))
    for replacement in NEGATIVE:
        name,full=replacement.split(':',1)
        s=re.sub(r'\b'+name+r"['\u2019]?t\b",' '+full+' not ',s)
    s=re.sub(r'\bcannot\b',' can not ',s)
    s=re.sub(r'[,;]',lambda m:' '+m[0]+' ',s)
    s=re.sub(r"[^\w'\s,;]",' ',s,flags=re.UNICODE)
    return ' '.join(s.split())

def tokens(raw, *, preserve=()):
    parts=normalize(raw).split();out=[];i=0
    while i<len(parts):
        t=parts[i];val=NUMBER.get(t,SCALE.get(t))
        if val is None:out.append(t);i+=1;continue
        i+=1
        while i<len(parts) and parts[i] in SCALE:
            val*=SCALE[parts[i]];i+=1
        out.append(str(val))
    return [t for t in out if t not in FUNCTION or t in preserve]

def units(raw, tokenize=tokens):
    # Look behind/ahead preserve decimal points, split sentence punctuation.
    s=unicodedata.normalize('NFKC',raw or '')
    parts=re.split(r'(?:(?<!\d)\.|\.(?!\d)|[!?\n\r])+|;',s)
    return [tokenize(x) for x in parts if x.strip()]

def levenshtein(a,b,limit):
    if a==b:return 0
    if abs(len(a)-len(b))>limit:return limit+1
    prev=list(range(len(b)+1))
    for i,ca in enumerate(a,1):
        cur=[i]+[0]*len(b);minimum=i
        for j,cb in enumerate(b,1):
            cur[j]=min(prev[j]+1,cur[j-1]+1,prev[j-1]+(ca!=cb));minimum=min(minimum,cur[j])
        if minimum>limit:return limit+1
        prev=cur
    return prev[-1]

def fuzzy(expected,actual):
    if expected==actual:return True
    if min(len(expected),len(actual))<5 or not any(c.isalpha() for c in expected) or not any(c.isalpha() for c in actual):return False
    limit=2 if len(expected)>=9 else 1
    return levenshtein(expected,actual,limit)<=limit

# A small edit distance can invert a proposition. Keep older score versions
# reproducible while rejecting antonyms in approximate concept matches.
_DIRECTION = {"on", "before", "after", "over", "under", "above", "below", "most", "least", "more", "less"}
_PREFIX = ("un", "in", "im", "ir", "il", "dis", "non")
_DOUBLE_NEGATIVE = re.compile(r"^\s*it (?:is|was) not false that\s+", re.IGNORECASE)


def changes_polarity(left, right):
    if left in _DIRECTION or right in _DIRECTION:
        return True
    if (left.startswith("increas") and right.startswith("decreas") or
            left.startswith("decreas") and right.startswith("increas")):
        return True
    short, long = sorted((left, right), key=len)
    return long.endswith(short) and long[:-len(short)] in _PREFIX


def at(hay,needle,i,approx,guarded=False):
    diff=0
    for expected in needle:
        while i<len(hay) and hay[i] in BOUNDARY:i+=1
        if i>=len(hay):return False
        if hay[i]!=expected:
            if not approx or diff or not fuzzy(expected,hay[i]):return False
            if guarded and changes_polarity(expected,hay[i]):return False
            diff+=1
        i+=1
    return True

def find_all(hay,needle,approx=False,guarded=False):
    if not hay or not needle:return []
    starts=[i for i in range(len(hay)) if hay[i] not in BOUNDARY]
    exact=[i for i in starts if at(hay,needle,i,False)]
    if not approx:return exact
    return exact+[i for i in starts if i not in exact and at(hay,needle,i,True,guarded)]

def negated(unit,i):
    for x in range(i-1,max(-1,i-4),-1):
        t=unit[x]
        if t in CLAUSE:return False
        if t=='not' and x+1<len(unit) and unit[x+1]=='only':continue
        if t in NEGATION:return True
    return False

def phrase_match(unit,phrase, tokenize=tokens):return any(not negated(unit,i) for i in find_all(unit,tokenize(phrase)))
def group_match(group,unit,tokenize=tokens,*,guarded=False):
    approx=group['kind']=='concept' and not group.get('critical',False)
    return any(any(not negated(unit,i) for i in find_all(unit,tokenize(alt),approx,guarded)) for alt in group['anyOf'])

def critical_conflict(claim,unit,tokenize=tokens):
    allowed=set()
    for group in claim['groups']:
        if group['kind'] in ('number','date') or group.get('critical',False):
            allowed.update(t for alt in group['anyOf'] for t in tokenize(alt) if t.isdecimal())
    present=[t for t in unit if t.isdecimal()]
    return bool(allowed and present and not any(t in allowed for t in present))

def unit_score(claim,unit,tokenize=tokens,*,guarded=False):
    accepted=any(phrase_match(unit,p,tokenize) for p in claim.get('acceptedPhrases',[]))
    conflict=critical_conflict(claim,unit,tokenize)
    matched=[];total=0
    for g in claim['groups']:
        if (accepted and not g.get('critical',False) and not conflict) or group_match(g,unit,tokenize,guarded=guarded):
            matched.append(g['id']);total+=g['points']
    return min(total,claim['points']),matched

def relevant(claim,unit,tokenize=tokens):
    if any(phrase_match(unit,p,tokenize) for p in claim.get('acceptedPhrases',[])):return True
    matched=[g for g in claim['groups'] if group_match(g,unit,tokenize)]
    if not matched:return False
    if any(g['kind'] not in ('number','date') for g in matched):return True
    all_tokens={t for g in claim['groups'] for alt in g['anyOf'] for t in tokenize(alt)}
    return all(t in all_tokens or t.isdecimal() or t in FILLER or any(t.startswith(p) for p in DISCLAIMER) for t in unit)

def anaphoric(unit):return all(t in FILLER or any(t.startswith(p) for p in DISCLAIMER) for t in unit)
def disclaims(unit, *, strict=False):
    for i,t in enumerate(unit):
        if t not in ('not','never','no') or (i+1<len(unit) and unit[i+1]=='only'):continue
        if strict:
            suffix = unit[i+1:i+4]
            verdict = next((word for word in suffix if word not in ('actually','really','in','at','all')), None)
            if verdict in {'happen','happened','happening','true','correct','accurate','real','fact','facts'}:return True
        elif any(any(unit[x].startswith(p) for p in DISCLAIMER) for x in range(i+1,min(len(unit),i+4))):return True
    return False

_CLOCK = re.compile(r"\b([ap])\.\s*m\.(?=\s|$|[.,;])", re.I)
_WEAK = NEGATION | FILLER | {"on", "i", "you", "he", "she", "they", "we", "her", "his", "them", "our",
                             "my", "us", "him", "can", "could", "would", "should", "will", "only"}


def context_text(text):
    # Do not split the hour from its meridiem in a sentence or a rubric.
    return _CLOCK.sub(r"\1m", text)


def contextual_score(claim, unit, tokenize, anchors, *, guarded=False):
    # An unrelated number or lone verb is not evidence of a proposition.
    # Keep meaningful fragments such as "Sara missed" or "seven o'clock bus".
    overlap = anchors.intersection(unit)
    if len(overlap) < min(2, len(anchors)) or not any(t.isalpha() for t in overlap):
        return 0, []

    # A negator *within* a recognised paraphrase ("did not catch the 7
    # o'clock bus") belongs to the verb. It must not also negate the time.
    # Require every critical detail in that same span. Never borrow a number
    # from a different sentence to complete a paraphrase.
    for phrase in claim.get('acceptedPhrases', []):
        span = tokenize(phrase)
        if not any(not negated(unit, i) for i in find_all(unit, span)):
            continue
        if all(not group.get('critical') or
               any(find_all(span, tokenize(value)) for value in group['anyOf'])
               for group in claim['groups']):
            return claim['points'], [group['id'] for group in claim['groups']]
    return unit_score(claim, unit, tokenize, guarded=guarded)


def rejects_claim(claim, unit, tokenize, guarded):
    for phrase in claim.get('rejectPhrases', []):
        rejected = tokenize(phrase)
        for i in find_all(unit, rejected):
            if negated(unit, i):
                continue
            # A shorter rejection may be the prefix of a valid compound.
            # Only the longer match at this same position takes priority.
            if guarded and any(len(span) > len(rejected) and at(unit, span, i, False)
                               for span in map(tokenize, claim.get('acceptedPhrases', []))):
                continue
            return True
    return False


def claim_score(claim,evidence,sentences,tokenize=tokens,*,strict_disclaimers=False,contextual=False,guarded=False):
    denied=any(disclaims(s,strict=strict_disclaimers) and (relevant(claim,s,tokenize) or
        i>0 and anaphoric(s) and relevant(claim,sentences[i-1],tokenize)) for i,s in enumerate(sentences))
    # The introductory denial covers the entire proposition. A number
    # near its end must not earn points just because distant words fall
    # outside the local negation window. Keep other sentences independent.
    if guarded and not denied:
        for unit in sentences:
            if unit[:2] not in (['not','true'], ['not','correct'], ['not','accurate']):
                continue
            proposition = unit[2:]
            if (any(find_all(proposition, tokenize(p)) for p in claim.get('acceptedPhrases', []))
                    or any(g['kind']=='concept' and group_match(g, proposition, tokenize, guarded=True)
                           for g in claim['groups'])):
                denied = True
                break
    contradiction=denied or any(rejects_claim(claim, s, tokenize, guarded) for s in evidence)
    possible=claim['points'];best=(0,[])
    if not contradiction:
        if contextual:
            anchors = set(tokenize(claim['label']))
            anchors.update(t for group in claim['groups'] for alt in group['anyOf'] for t in tokenize(alt))
            if guarded:
                # A curated paraphrase may use terms absent from the short group labels.
                anchors.update(t for phrase in claim.get('acceptedPhrases', []) for t in tokenize(phrase))
            anchors.difference_update(_WEAK | BOUNDARY)
        for s in evidence:
            verdict = contextual_score(claim, s, tokenize, anchors, guarded=guarded) if contextual else unit_score(claim,s,tokenize)
            if verdict[0] == possible:
                best = verdict
                break
            if verdict[0]>best[0]:best=verdict
    score=best[0];matched=set(best[1])
    return {'claimId':claim['id'],'claimLabel':claim['label'],'possiblePoints':possible,'awardedPoints':score,
      'status':'contradicted' if contradiction else 'captured' if score>=possible else 'partial' if score else 'missed',
      'matchedGroupIds':[g['id'] for g in claim['groups'] if g['id'] in matched],
      'missingGroupIds':[g['id'] for g in claim['groups'] if g['id'] not in matched],
      'missingCriticalGroupIds':[g['id'] for g in claim['groups'] if g.get('critical',False) and g['id'] not in matched]}

class StructureError(ValueError):pass

def validate_structure(value):
    if not isinstance(value,dict) or set(value)!={'schemaVersion','maxScore','claims'} or value.get('schemaVersion')!=1 or type(value.get('maxScore')) is not int or value['maxScore']!=100:raise StructureError('invalid root')
    claims=value['claims']
    if not isinstance(claims,list) or not 1<=len(claims)<=40:raise StructureError('claims')
    claim_ids=set();points=0;normalized=[]
    for claim in claims:
        if not isinstance(claim,dict) or set(claim)-{'id','label','points','scope','groups','acceptedPhrases','rejectPhrases'}:raise StructureError('claim fields')
        cid=claim.get('id');label=claim.get('label');cp=claim.get('points');gs=claim.get('groups')
        if not isinstance(cid,str) or not re.fullmatch('[a-zA-Z0-9_-]{1,60}',cid.strip()) or cid.strip() in claim_ids:raise StructureError('claim id')
        claim_ids.add(cid.strip())
        if not isinstance(label,str) or not 3<=len(label.strip())<=300 or type(cp) is not int or not 1<=cp<=100 or claim.get('scope') not in ('sentence','answer') or not isinstance(gs,list) or not 1<=len(gs)<=20:raise StructureError('claim validation')
        n_groups=[];seen=set();gpoints=0
        for g in gs:
            if not isinstance(g,dict) or set(g)-{'id','points','kind','anyOf','critical'}:raise StructureError('group fields')
            gid=g.get('id');v=g.get('points');kind=g.get('kind');anyof=g.get('anyOf')
            if not isinstance(gid,str) or not re.fullmatch('[a-zA-Z0-9_-]{1,60}',gid.strip()) or gid.strip() in seen:raise StructureError('group id')
            seen.add(gid.strip())
            if type(v) is not int or not 1<=v<=100 or kind not in ('concept','entity','number','date') or not isinstance(anyof,list) or not 1<=len(anyof)<=30 or any(not isinstance(a,str) or not 1<=len(a.strip())<=180 for a in anyof) or ('critical' in g and type(g['critical']) is not bool):raise StructureError('group validation')
            n_groups.append({'id':gid.strip(),'points':v,'kind':kind,'anyOf':[a.strip() for a in anyof],'critical':g.get('critical',False)});gpoints+=v
        if gpoints!=cp:raise StructureError('group point total')
        phrases={}
        for key,maximum in [('acceptedPhrases',32),('rejectPhrases',20)]:
            p=claim.get(key,[])
            if not isinstance(p,list) or len(p)>maximum or any(not isinstance(x,str) or not 2<=len(x.strip())<=220 for x in p):raise StructureError('phrases')
            phrases[key]=[x.strip() for x in p]
        normalized.append({'id':cid.strip(),'label':label.strip(),'points':cp,'scope':claim['scope'],'groups':n_groups,**phrases});points+=cp
    if points!=100:raise StructureError('claim total')
    return {'schemaVersion':1,'maxScore':100,'claims':normalized}

_TENS_PATTERN = '|'.join(word for word, value in NUMBER.items() if 20 <= value <= 90)
_UNITS_PATTERN = '|'.join(word for word, value in NUMBER.items() if 1 <= value <= 9)
_COMPOUND_NUMBER = re.compile(rf'\b({_TENS_PATTERN})[-\u2010\u2011 ]({_UNITS_PATTERN})\b', re.I)
_TITLE_PERIOD = re.compile(r'\b(Mr|Mrs|Ms|Dr|Prof)\.(?=\s+\w)', re.I)


def staged_text(text):
    return _COMPOUND_NUMBER.sub(
        lambda match: str(NUMBER[match[1].lower()] + NUMBER[match[2].lower()]),
        _TITLE_PERIOD.sub(r'\1', text),
    )


def staged_rubric(structure):
    def phrase(text):
        # Commas are structural separators in the answer. They are not a
        # literal requirement of a phrase such as a three-item enumeration.
        return staged_text(re.sub(r'(?<=\d),(?=\d{3}\b)', '', text)).replace(',', ' ')

    for claim in structure['claims']:
        for group in claim['groups']:
            group['anyOf'] = [phrase(text) for text in group['anyOf']]
        for kind in ('acceptedPhrases','rejectPhrases'):
            claim[kind] = [phrase(text) for text in claim[kind]]
    return structure


def evaluate_recall(raw,structure,*,version=VERSION):
    s=validate_structure(structure)
    guarded = version == CONTEXT_VERSION
    contextual = guarded or version == PREVIOUS_CONTEXT_VERSION
    is_staged = contextual or version == STAGED_VERSION
    if is_staged:
        s=staged_rubric(s)
        raw=staged_text(raw)
        if contextual:
            raw = context_text(raw)
            if guarded:
                raw = _DOUBLE_NEGATIVE.sub('', raw)
            preserve = _DIRECTION if guarded else {'more', 'less'}
            tokenize = lambda text: tokens(context_text(text), preserve=preserve)
        else:
            tokenize=lambda text: tokens(text,preserve={'more','less'})
    elif version==VERSION:
        tokenize=tokens
    else:
        raise ValueError('unknown retention evaluator version')
    # Each evaluation reuses phrases from its rubric. Keep the cache local so
    # learner text cannot be retained across requests.
    tokenize=lru_cache(maxsize=2048)(tokenize)
    parts=[x.strip() for x in re.split(r',(?!\d)|[;\n]',raw) if x.strip()]
    rubric={' '.join(tokenize(term)) for claim in s['claims'] for g in claim['groups'] for term in g['anyOf']}
    isolated=len(parts)>=2 and all(' '.join(tokenize(part)) in rubric for part in parts)
    sentence=[tokenize(x) for x in parts] if isolated else units(raw,tokenize)
    whole=[item for i,unit in enumerate(sentence) for item in ((['.'] if i else [])+unit)]
    claims=[claim_score(c,sentence if c['scope']=='sentence' or isolated else [whole],sentence,tokenize,strict_disclaimers=is_staged,contextual=contextual,guarded=guarded) for c in s['claims']]
    score=sum(c['awardedPoints'] for c in claims)
    totals={status:sum(c['status']==status for c in claims) for status in ('captured','partial','missed','contradicted')}
    totals.update(matchedGroups=sum(len(c['matchedGroupIds']) for c in claims),totalGroups=sum(len(c['groups']) for c in s['claims']),mainIdeasRemembered=totals['captured'],mainIdeasPossible=len(claims))
    return score,{'schemaVersion':1,'evaluatorVersion':version,'maxScore':100,'score':score,'totals':totals,'claims':claims}
