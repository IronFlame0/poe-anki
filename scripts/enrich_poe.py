"""Select dictionary translations and attributed, already bilingual examples."""
import collections
import functools
import json
import re
import sys
from pathlib import Path

from nltk.stem.snowball import RussianStemmer

root = Path(sys.argv[1])
stem = functools.lru_cache(maxsize=250000)(RussianStemmer().stem)


def read(name):
    return json.loads(Path(name).read_text())


course = read('src/course.json')
cards = {c['word'].lower():c for d in read('dist/decks/route.json')+[course] for c in d.get('cards',d.get('addition'))}
manual = read('src/poe-meanings.json')
variants = read('src/variants.json')
posmap = {'noun':'сущ.', 'n':'сущ.', 'verb':'гл.', 'v':'гл.', 'adj':'прил.', 'adv':'нареч.'}
posmap.update({'intj':'межд.', 'interjection':'межд.', 'conj':'союз','conjunction':'союз',
               'prep':'предл.', 'preposition':'предл.', 'pron':'мест.', 'pronoun':'мест.'})
tags = {'NN':'сущ.', 'VB':'гл.', 'JJ':'прил.', 'RB':'нареч.'}
terms = collections.defaultdict(collections.Counter)
wiki_pairs = []
bad = re.compile(r"\b(fuck\w*|shit\w*|bitch\w*|asshole\w*|cunt\w*|dick|sex|rape|slut|porn\w*|suicide|бля\w*|ху[йяе]\w*|пизд\w*|еба\w*|сука|дерьм\w*)\b",re.I)


def collect(w, pos, text, weight):
    for term in re.split(r'[,;|]',text.replace('́','')):
        term = term.strip()
        if not re.fullmatch('[а-яё-]{2,22}(?: [а-яё-]{2,16})?',term) or term.startswith(('то же','вариант ','форма ','тип ','вид ','множественное ')) or bad.search(term):
            continue
        if pos!='гл.' and ' ' not in term and term.endswith(('ться','чься','ить','ать','ять')):
            continue
        if pos=='сущ.' and term in ('когда','почему','где','кто','как','что','или','тот'):
            continue
        if pos=='гл.' and not term.endswith(('ть','ться','ти','чь','чься','тись')):
            continue
        if pos=='прил.' and not term.endswith(('ый','ой','ий')):
            continue
        terms[w,pos][term] += weight


for entry in (root/'dict.tei').read_text().split('<entry>')[1:]:
    word = re.search('<orth>([a-z]+)</orth>',entry)
    tag = re.search('<pos>([^<]+)</pos>',entry)
    if word and word[1] in cards and tag and tag[1] in posmap:
        for block in re.findall('<cit type="trans" xml:lang="ru">(.*?)</cit>',entry,re.S):
            for text in re.findall('<quote>([^<>]+)</quote>',block):
                collect(word[1],posmap[tag[1]],text,1)

# Only accept unambiguous reverse glosses for the same part of speech.
for entry in (root/'reverse.tei').read_text().split('<entry>')[1:]:
    word = re.search('<orth>([а-яё]+)</orth>',entry)
    tag = re.search('<pos>([^<]+)</pos>',entry)
    if not word or not tag or tag[1] not in posmap:
        continue
    for block in re.findall('<cit type="trans" xml:lang="en">(.*?)</cit>',entry,re.S):
        glosses = re.findall('<quote>([^<>]+)</quote>',block)
        if len(glosses)==1 and glosses[0] in cards:
            w = glosses[0]
            pos = posmap[tag[1]]
            if pos==cards[w]['pos'] and (w,pos) in terms:
                collect(w,pos,word[1],0.25)

for line in (root/'english.jsonl').open():
    item = json.loads(line)
    w, pos = item['word'], posmap.get(item['pos'])
    if not pos or w not in cards:
        continue
    for rank,sense in enumerate(item['senses']):
        if sense.get('form_of') or set(sense.get('tags',[])) & {'vulgar','offensive','obsolete','slang'}:
            continue
        for gloss in sense.get('glosses',[]):
            if not re.match(r'(устар|редк|сленг|вульг|груб|прост|диал|обсц|бран)\.', gloss):
                collect(w,pos,gloss,5 if rank==0 else 3 if rank<3 else 1)
        for ex in sense.get('examples',[]):
            if ex.get('translation') and ex.get('text'):
                wiki_pairs.append((ex['text'],ex['translation'],'ru.wiktionary.org/wiki/'+w,w,pos))

# Keep human-selected definitions first. Limit dictionary noise from rare homonyms.
definitions = {}
matches = collections.defaultdict(dict)
for w,c in cards.items():
    initial = dict(manual.get(w, {c['pos']:c['translation']}))
    if w not in manual and len(w)>2:
        for pos in dict.fromkeys(posmap.values()):
            counts = terms.get((w,pos))
            if not counts or (pos not in initial and max(counts.values())<5):
                continue
            values = initial.get(pos,'').split(', ') if pos in initial else []
            for term,weight in counts.most_common():
                if weight<=1 and len(values)>=2:
                    break
                if len(values)>=4:
                    break
                if term.replace('ё','е') not in {s.replace('ё','е') for s in values}:
                    values.append(term)
            if values:
                initial[pos] = ', '.join(values)
    definitions[w] = initial
    for pos,label in initial.items():
        for t in re.split('[,;] *',label):
            if re.fullmatch('[а-яё]{3,}',t):
                matches[w].setdefault(stem(t),[]).append(pos)

# Keep a bounded shortlist before running the part-of-speech tagger.
pools = collections.defaultdict(list)
tokenize = re.compile("[A-Za-z]+(?:['-][A-Za-z]+)*")
russian = re.compile('[а-яё]+')
english_line = re.compile("[A-Z][a-zA-Z ,;:'!?—-]+[.?!]")
ru_line = re.compile("[А-ЯЁ][а-яА-ЯёЁ ,;:«»!?—–-]+[.?!]")
forms = {w:w for w in cards}
forms.update({v:w for v,w in variants.items() if w in cards and v not in cards})
fallback = collections.defaultdict(list)


def consider(en,ru,credit,penalty,article=None,article_pos=None):
    en = en.strip('«»“”"— ').replace('’',"'")
    ru = ru.strip('«»“”"— ')
    if not english_line.fullmatch(en) or not ru_line.fullmatch(ru) or len(ru)>210:
        return
    tokens = tokenize.findall(en)
    if not 2<=len(tokens)<=26 or bad.search(en+' '+ru):
        return
    words = [x.lower() for x in tokens]
    roots = {stem(t) for t in russian.findall(ru.lower())}
    for i,form in enumerate(words):
        w = forms.get(form)
        if not w or words.count(form)>1 or (i and tokens[i][0].isupper() and form!='i'):
            continue
        hits = matches[w].keys() & roots
        # Direct bilingual pairs can translate idiomatically without a shared Russian stem.
        if not hits and ((article==w and article_pos in definitions[w]) or
                         ((credit.startswith('Tatoeba') or credit.startswith('OPUS Books')) and len(words)<=18)):
            pos = article_pos if article==w else next(iter(definitions[w]))
            pool = fallback[w,pos]
            score = 100 + 4*(w!=form) + penalty + abs(len(words)-6)*2 + len(en)/12 + 9*('Tom' in en or 'Mary' in en) - 25*(article==w)
            if (len(pool)<8 or score<pool[-1][0]) and not any(en==r[1] or ru==r[2] for r in pool):
                pool.append((score,en,ru,credit,i))
                pool.sort()
                del pool[8:]
        for root in sorted(hits):
            for pos in matches[w][root]:
                score = abs(7-len(words))*2 + len(en)/12 + penalty + 3*(w!=form) + 9*('Tom' in en or 'Mary' in en)
                pool = pools[w,pos]
                if len(pool)>=12 and score>=pool[-1][0]:
                    continue
                if any(en==x[1] or ru==x[2] for x in pool):
                    continue
                pool.append((score,en,ru,credit,i))
                pool.sort()
                del pool[12:]


for pair in wiki_pairs:
    consider(*pair[:3],2,*pair[3:])
for name,penalty in [('books',3),('bible',14),('global',8),('tatoeba',0)]:
    with (root/(name+'.tsv')).open() as rows:
        for line in rows:
            consider(*line.rstrip('\n').split('\t'),penalty)
    print(name,len(pools),flush=True)
for key,pool in fallback.items():
    if len(pools[key])<10:
        pools[key].extend(pool)
(root/'shortlist.json').write_text(json.dumps([definitions,[[w,pos,p] for (w,pos),p in pools.items()]],ensure_ascii=False))
