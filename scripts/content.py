"""Select contextual examples, then translate unique passages locally."""
from pathlib import Path
import json
import re


def examples(decks, texts, tokens):
    for n, deck in enumerate(decks, 1):
        text = texts[n]
        candidates = {}
        spans = [(m.start(), m.end()) for m in re.finditer(r'(?<=[.!?])(?:[”’"]*)\s+(?=[“"‘(A-Z])', text)]
        boundaries = [(0, 0), *spans, (len(text), len(text))]
        j = 0
        for lemma, match in tokens[n]:
            pos = match.start()
            while pos >= boundaries[j+1][1]:
                j += 1
            left, right = boundaries[j][1], boundaries[j+1][0]
            if right-left > 250:
                left = max(left, text.rfind('; ', left, pos)+2, text.rfind(': ', left, pos)+2)
                stop = re.search(r'[;:] ', text[pos:right])
                if stop:
                    right = pos+stop.start()
            if right-left > 360:
                splits = list(re.finditer(r', |—', text[left:right]))
                before = [left+m.end() for m in splits if left+m.end() < pos-50]
                after = [left+m.start() for m in splits if left+m.start() > pos+55]
                left = before[-1] if before else left
                right = after[0] if after else right
            raw = text[left:right]
            form = match[0].lower()
            score = (abs(len(raw)-83) + 120*(len(raw)<22) + 100*bool(re.search(r'[(*#]|[0-9]|\b(?:une|mais|est|les|des|dans|pour|avec|der|und|que|qui|non)\b',raw))
                     + 40*(not raw.endswith(('.', '?', '!'))) + 25*(raw.count('“') != raw.count('”')))
            for word in {lemma, form}:
                rank = score + 18*(word != form)
                if word in candidates and candidates[word][0] <= rank:
                    continue
                example = text[left:pos] + '**' + match[0] + '**' + text[match.end():right]
                if not example.endswith(('.', '?', '!')):
                    example += '…'
                if raw and raw[0].islower():
                    example = '…' + example
                candidates[word] = (rank, example)
        for card in deck['cards']:
            if card.get('exampleTranslation'):
                continue
            word = card['word'].lower()
            card['example'] = candidates[word][1]


def translate(decks, directory, cache):
    import ctranslate2
    import sentencepiece
    model = ctranslate2.Translator(str(directory/'model'), compute_type='int8', intra_threads=4)
    tokenizer = sentencepiece.SentencePieceProcessor(model_file=str(directory/'sentencepiece.model'))
    known = dict(json.loads(line) for line in cache.read_text().splitlines()) if cache.exists() else {}
    todo = {c['example'].replace('**','') for d in decks for c in d['cards'] if not c.get('exampleTranslation')}
    todo = sorted(todo-known.keys(), key=lambda s: (len(s),s))
    print('Examples to translate', len(todo), flush=True)
    with cache.open('a') as out:
        for start in range(0,len(todo),48):
            batch = todo[start:start+48]
            result = model.translate_batch(tokenizer.encode(batch,out_type=str),beam_size=2,
                    max_decoding_length=180, no_repeat_ngram_size=4)
            for en, output in zip(batch, result):
                ru = tokenizer.decode(output.hypotheses[0])
                out.write(json.dumps([en,ru],ensure_ascii=False)+'\n')
            out.flush()
            if start%480==0:
                print(start, flush=True)


def build_aliases(cards):
    """Merge attested inflections only. Do not strip endings from unknown words."""
    from lemminflect import getAllLemmas, getAllInflections
    aliases = {}
    protect = set('could should would may might must can shall will us his her it me as news premises means left right building morning evening nothing something everything clothing feeling being ceiling glass business'.split())
    corrections = dict(lies='lie', tied='tie', ties='tie', using='use', firing='fire', finest='fine',
                       finer='fine', dining='dine', whitest='white', whiter='white', baring='bare',
                       waging='wage', eyes='eye', spoken='speak', chose='choose', fallen='fall',
                       feet='foot', men='man', women='woman', children='child', teeth='tooth',
                       am='be', is_='be', are='be', was='be', were='be', had='have', has='have',
                       doing='do', done='do', went='go', gone='go', sang='sing', sung='sing')
    corrections['is'] = corrections.pop('is_')
    for w, c in cards.items():
        if w in protect:
            continue
        candidates = {s for group in getAllLemmas(w).values() for s in group}
        old = re.match(r'Форма ([a-z]+) —', c['translation'])
        choices = (candidates & cards.keys()) - {w}
        base = corrections.get(w)
        if not base and old and old[1] in choices:
            base = old[1]
        if not base and len(choices)==1 and (old or w not in candidates):
            base = next(iter(choices))
        if not base and old and w == old[1]+'s':
            base = old[1]
        if base in cards and base != w:
            aliases[w] = base
    for w in aliases:
        seen = {w}
        while aliases[w] in aliases:
            assert aliases[w] not in seen, w
            seen.add(aliases[w])
            aliases[w] = aliases[aliases[w]]
    possible = {}
    for w in cards.keys() - aliases.keys():
        for forms in getAllInflections(w).values():
            for form in forms:
                if form.isascii() and form.isalpha() and form not in cards:
                    possible.setdefault(form, set()).add(w)
    variants = {w:next(iter(options)) for w, options in sorted(possible.items()) if len(options)==1}
    return aliases, variants


def ipa_engine():
    import espeakng_loader as engine
    import ctypes as ct
    lib = engine.load_library()
    path = Path(engine.get_data_path())
    if not lib or not (path/'phondata').exists():
        raise RuntimeError('Missing eSpeak NG data')
    lib.espeak_Initialize.argtypes = [ct.c_int,ct.c_int,ct.c_char_p,ct.c_int]
    lib.espeak_SetVoiceByName.argtypes = [ct.c_char_p]
    if lib.espeak_Initialize(2,0,str(path.parent).encode(),0) <= 0 or all(lib.espeak_SetVoiceByName(v) != 0 for v in (b'en-gb', b'en')):
        raise RuntimeError('English voice unavailable')
    lib.espeak_TextToPhonemes.argtypes = [ct.POINTER(ct.c_char_p),ct.c_int,ct.c_int]
    lib.espeak_TextToPhonemes.restype = ct.c_char_p
    def transcribe(word):
        if not re.fullmatch('[a-z]+',word):
            raise ValueError(word)
        s = ct.c_char_p(word.encode())
        value = lib.espeak_TextToPhonemes(ct.byref(s),1,2)
        if not value:
            raise ValueError(word)
        return '/' + value.decode().strip() + '/'
    return transcribe


def enrich(decks, additions, texts, tokens, directory, cache, freedict):
    from nltk import pos_tag
    from nltk.stem.snowball import RussianStemmer
    from functools import lru_cache
    import collections
    stem = lru_cache(None)(RussianStemmer().stem)
    reviewed = {}
    for line in Path('scripts/reviewed.tsv').read_text().splitlines():
        w, pos, ru, en, ex, *source = line.split('\t')
        reviewed[w] = dict(pos=pos, translation=ru, example=en, exampleTranslation=ex,
                           source=source[0] if source else 'Учебный пример')
    senses = collections.defaultdict(list)
    for entry in freedict.read_text().split('<entry>')[1:]:
        key = re.search('<orth>([a-z]+)</orth>',entry)
        pos = re.search('<pos>([^<]+)</pos>',entry)
        if key and pos:
            for block in re.findall('<cit type="trans" xml:lang="ru">(.*?)</cit>',entry,re.S):
                words = re.findall('<quote>([^<>]+)</quote>', block.replace('́',''))
                if words:
                    senses[key[1]].append((pos[1],words))
    examples(decks,texts,tokens)
    translate(decks,directory,cache)
    translations = dict(json.loads(line) for line in cache.read_text().splitlines())
    cards = {c['word'].lower():c for d in decks for c in d['cards']+([] if d['order']!=1 else additions)}
    aliases, variants = build_aliases(cards)
    foreign = set('est furor sis dit encore premier mis lac cuju cujus san temp car plus quote grand convention pas ebb sun fore sky queer lot tote slate dismay gobble blessed somebody ebber queerest tout las belle dire flippant dent dents toutes conduit tic immaculate essays ell libre sect pied elles annal archbishop pigger sans version'.split())
    ignore = set('ly ty cuju cujus stat mu mi nu lat li ed san mus ebber whit fir dot slop wan hop hat soup fad sever scrap unit sol plum pus'.split())
    transcribe = ipa_engine()
    posmap = {'NN':'n','VB':'v','JJ':'adj','RB':'adv','PR':'pron','IN':'prep','DT':'det','CC':'conj','MD':'v','TO':'prep','WP':'pron','WR':'adv','CD':'num'}
    names = {'n':'сущ.', 'v':'гл.', 'adj':'прил.', 'adv':'нареч.', 'pron':'мест.', 'prep':'предл.',
             'det':'опред.', 'art':'арт.', 'conj':'союз', 'num':'числ.', 'noun':'сущ.', 'verb':'гл.',
             'adjective':'прил.', 'adverb':'нареч.', 'interj':'межд.', 'int':'межд.', 'pn':'имя собств.'}
    manual = {'i':'pron','you':'pron','see':'v','old':'adj','man':'n','room':'n','bed':'n','light':'n','hand':'n','day':'n','open':'v','time':'n','know':'v','very':'adv','slowly':'adv'}
    forms = collections.defaultdict(list)
    for w, base in aliases.items():
        forms[base].append(w)
    for d in decks+[dict(title='База',cards=additions)]:
        kept = []
        for c in d['cards']:
            w = c['word'].lower()
            if w in aliases:
                continue
            if w in reviewed:
                c.update(reviewed[w])
            elif c.get('exampleTranslation'):
                c['source']='Учебный пример'
                c['pos']=manual.get(w,c.get('pos',''))
                if '**' not in c['example']:
                    c['example']=re.sub(r'\b'+w+r'\b',r'**\g<0>**',c['example'],count=1,flags=re.I)
            else:
                ex = c['example']
                ru = translations[ex.replace('**','')]
                if (w in foreign or w in ignore or c['translation'].startswith('Форма ') or not re.search('[а-яА-Я]',ru)):
                    continue
                start, target, end = ex.split('**') if ex.count('**')==2 else ('','','')
                if not target or not target.strip('*').isalpha():
                    continue
                parts = re.findall('[A-Za-z]+',start)
                tagged = pos_tag(parts+[target.strip('*')]+re.findall('[A-Za-z]+',end))
                expected = posmap.get(tagged[len(parts)][1][:2])
                stems = {stem(x) for x in re.findall('[а-яё]+',ru.lower()) if len(x)>2}
                def score(sense):
                    pos, words = sense
                    return (pos==expected, any(stem(x.lower()) in stems for x in words))
                best = max(senses[w], key=score, default=None)
                if best:
                    pos, meanings = best
                    match = [m for m in meanings if stem(m.lower()) in stems]
                    if match or (len(senses[w])>1 and expected==pos):
                        c['translation'] = (match or meanings)[0]
                    c['pos']=pos
                else:
                    c['pos']=expected
                c['example']=start.replace('*','')+'**'+target.strip('*')+'**'+end.replace('*','')
                c['exampleTranslation']=ru
                c['source']=d['title']
                c['machine']=True
            c['pos']=names.get(c.get('pos'),c.get('pos') or 'слово')
            c['ipa']=c.get('ipa') or {'live':'/lɪv/','i':'/aɪ/','read':'/riːd/','wind':'/wɪnd/'}.get(w) or transcribe(w)
            if forms[w]:
                c['forms']=', '.join(sorted(forms[w]))
            kept.append(c)
        d['cards'][:]=kept
    active = {c['word'].lower() for d in decks for c in d['cards']} | {c['word'] for c in additions}
    redirects = {cards[w]['id']:cards[b]['id'] for w,b in aliases.items() if b in active}
    variants = {w:b for w,b in {**variants,**aliases}.items() if b in active}
    print('Active, redirects, variants',len(active),len(redirects),len(variants))
    return redirects, variants
