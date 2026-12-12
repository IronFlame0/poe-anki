"""Build the route from the five Gutenberg volumes and FreeDict."""
import json, re, sys, zipfile, collections, functools
from pathlib import Path

root = Path(sys.argv[1])
route = json.loads(Path('scripts/route.json').read_text())
# Zero-based Gutenberg line offsets, followed by the end of each volume.
sections = [
 [(18,1005),(11,3120),(64,4710),(10,5049),(15,6495),(20,8516),(21,9041),(4,9477),(0,9605)],
 [(9,72),(25,895),(14,1515),(22,2198),(29,2480),(23,2939),(2,3342),(6,3733),(17,4503),(5,4644),(3,4887),(26,5227),(45,5473),(41,5677),(7,6164),(27,6769),(54,7351),(55,7953),(8,8455),(1,9278),(46,9487),(28,9817),(0,10059)],
 [(13,79),(0,7017)],
 [(43,69),(61,428),(60,727),(59,1011),(36,1383),(47,2185),(57,3019),(42,3434),(35,3802),(40,4147),(63,4603),(58,5029),(65,5594),(16,5753),(48,6233),(39,6747),(62,7186),(53,7549),(12,7905),(30,8825),(38,9004),(19,9361),(31,9606),(0,9707)],
 [(52,125),(66,349),(24,529),(32,706),(44,1111),(37,1441),(34,1800),(67,2348),(49,2568),(33,3321),(51,4019),(56,4881),(50,5074),(0,9559)]
]
texts = {}
for volume, parts in enumerate(sections,2147):
    lines = (root/f'pg{volume}.txt').read_text().split('\n')
    for (n,start),(_,end) in zip(parts,parts[1:]):
        assert lines[start].strip(), (volume,start)
        texts[n] = ' '.join(' '.join(lines[start+1:end]).replace('_','').split())

lex = {}
for entry in Path(sys.argv[2]).read_text().split('<entry>')[1:]:
    word = re.search('<orth>([a-z]+)</orth>',entry)
    ru = re.findall('<quote>([^<>]+)</quote>',entry.replace('́',''))
    if word and ru and re.search('[а-я]',ru[0]):
        lex.setdefault(word[1], []).append(ru[0])
lex={k:', '.join(dict.fromkeys(v[:4])) for k,v in lex.items()}
exceptions = {}
with zipfile.ZipFile(sys.argv[3]) as z:
    for pos in ['noun','verb']:
        for line in z.read('wordnet/'+pos+'.exc').decode().splitlines():
            w,b,*_ = line.split()
            exceptions[w]=b
@functools.cache
def base(w):
    if w in exceptions and exceptions[w] in lex: return exceptions[w]
    if w in lex: return w
    for end,add in [('ies','y'),('ied','y'),('s',''),('es',''),('ed','e'),('ed',''),('ing',''),('ing','e'),('er',''),('est','')]:
        if w.endswith(end):
            b=w[:-len(end)]+add
            if b in lex: return b
            if len(b)>3 and b[-1]==b[-2] and b[:-1] in lex: return b[:-1]
    return w
tokens = {}
for n,t in texts.items():
    tokens[n]=[(base(m[0].lower()),m) for m in re.finditer(r"\b[A-Za-z]+\b",t)]
basic=json.loads(Path('public/decks/tell-tale-heart.sample.json').read_text())
extra = {c['word'].lower() for c in basic['cards']}
lex.update({'the':'определённый артикль','may':'мочь, возможно','will':'буду, будет, воля','would':'бы, бывало','could':'мог, мог бы','should':'следует, следовало бы','must':'должен','their':'их','about':'о, около','one':'один','some':'некоторые, немного','like':'как, похожий на, нравиться','well':'хорошо, колодец','right':'правый, верный','can':'мочь, уметь','there':'там, в обороте there is — есть','still':'всё ещё, неподвижный','such':'такой','shall':'буду, будем','might':'мог бы, мощь','only':'только, единственный','own':'свой, владеть','been':'был, была, было','being':'существо, бытие','even':'даже, ровный','every':'каждый','much':'много','did':'делал, вспомогательный глагол прошедшего времени'})
lex.update({'sound':'звук, звучать','think':'думать','take':'брать, взять','just':'просто, как раз, только что','opening':'отверстие, открытие','feel':'чувствовать, ощущать','grow':'расти, становиться','lie':'лежать, лгать','they':'они','them':'их, им','increase':'увеличиваться, рост','nothing':'ничего, ничто','over':'над, через, оконченный','light':'свет, лёгкий','tell':'рассказывать, говорить','go':'идти, ехать','look':'смотреть, взгляд','want':'хотеть','get':'получать, становиться','come':'приходить','give':'давать','make':'делать, создавать','little':'маленький, немного','back':'назад, спина','say':'сказать, говорить','first':'первый, сначала','good':'хороший','put':'класть, ставить'})
lex.update({'do':'делать, выполнять','head':'голова, глава','thin':'тонкий, худой','for':'для, в течение, потому что','out':'наружу, вне','all':'все, весь, всё','they':'они','that':'тот, что, который','this':'это, этот','and':'и','upon':'на','which':'который, какой','his':'его','with':'с, вместе с','than':'чем','but':'но, однако','not':'не','from':'из, от','into':'в, внутрь','him':'его, ему','its':'его, её (о предмете)','more':'больше, более','your':'твой, ваш','her':'её, ей','she':'она','our':'наш','where':'где, куда','any':'любой, какой-нибудь','other':'другой','then':'тогда, затем','been':'был, была, было','through':'через, сквозь','two':'два','way':'путь, способ','has':'имеет','had':'имел','did':'делал','was':'был, была, было','were':'были','are':'быть (форма настоящего времени)'})
choices={}
for n,ts in tokens.items():
    options={}
    freq=collections.Counter(w for w,m in ts)
    forms=collections.Counter(m[0] for w,m in ts)
    for w,m in ts:
        form=m[0]
        if w not in lex or not form.islower() or len(form)<3 or len(w)<2: continue
        for key in (w,form):
            if key in extra or key in options: continue
            options[key]=(w,m,freq[w] if key==w else forms[key])
    choices[n]=options

# Prefer the base word and frequent vocabulary. Keep distinct inflections as fallback.
owner={}
ranked={}
for n,_,_,size in route:
    def rank(key):
        w,m,f=choices[n][key]
        return (key!=w,-f,len(key),m.start())
    ranked[n]=sorted(choices[n],key=rank)
    for key in ranked[n]:
        if key not in owner:
            owner[key]=n
            size-=1
            if not size: break
    if size:
        for key in reversed(ranked[n]):
            previous=owner[key]
            if previous==n: continue
            replacement=next((k for k in ranked[previous] if k not in owner),None)
            if replacement:
                owner[replacement]=previous
                owner[key]=n
                size-=1
                if not size: break
        assert not size, (n,size)
print(len(owner),sum(k!=choices[n][k][0] for k,n in owner.items()))

decks=[]
for n,title,ru,size in route:
    deck = basic if n==1 else dict(id=f'poe-{n}',title=title,order=n,version=basic['version'],cards=[])
    for key in ranked[n]:
        if owner.get(key)!=n: continue
        w,m,f=choices[n][key]
        text=texts[n]
        left=text[max(0,m.start()-60):m.start()]
        right=text[m.end():m.end()+70]
        if m.start()>60: left='…'+left.partition(' ')[2]
        if m.end()+70<len(text): right=right.rpartition(' ')[0]+'…'
        card=dict(id=deck['id']+':'+key,word=key,translation=lex[w],freq=f,
                  example=left+'**'+m[0]+'**'+right)
        if key!=w: card['translation']='Форма '+w+' — '+lex[w]
        deck['cards'].append(card)
    assert len(deck['cards'])==size+(len(extra) if n==1 else 0)
    if n==1:
        cards=deck['cards']
        deck['cards']=cards[:21]+cards[35:85]+cards[21:35]+cards[85:]
    decks.append(deck)


# Preserve historical IDs while indexing occurrences across all sources.
short = dict(he='он', we='мы', it='это, оно', my='мой', a='неопределённый артикль',
             an='неопределённый артикль перед гласным звуком', am='есть (с I)',
             no='нет', up='вверх', to='к, частица инфинитива', **{'is':'есть, является','in':'в', 'if':'если', 'or':'или',
             'as':'как', 'on':'на', 'at':'у, в', 'of':'из, принадлежность', 'by':'у, рядом с', 'so':'так, поэтому'})
ids = {c['word'].lower(): c['id'] for deck in decks for c in deck['cards']}
addition = [dict(word=w, id='core:'+w, translation=t) for w,t in short.items() if w not in ids]
from content import enrich
redirects, variants = enrich(decks, addition, texts, tokens, Path(sys.argv[4]), Path(sys.argv[5]), Path(sys.argv[2]))
ids = {c['word'].lower(): c['id'] for deck in decks for c in deck['cards']}
ids.update({c['word']:c['id'] for c in addition})
index = {w:i for i,w in enumerate(ids)}
books = []
popularity = collections.Counter()
for n, title, *_ in route:
    matches = collections.Counter()
    for lemma, m in tokens[n]:
        word = m[0].lower()
        key = variants.get(word, word if word in ids else lemma)
        if key in ids:
            matches[key]+=1
    popularity.update(matches)
    # Keep the originally assigned words in a familiar order.
    preferred = [c['word'].lower() for c in decks[n-1]['cards']]
    order = dict.fromkeys(preferred + [w for w,_ in matches.most_common()])
    books.append(dict(title=title, words=[[index[w], matches[w]] for w in order if matches[w]], length=len(tokens[n])))
intro = 'i you he she we it my a an the be have do see hear old man eye heart door room bed night day hand open light floor time know very slowly go come eat drink work live water food house home mother father child friend good bad love want need help what when how who where why'.split()
base_words = list(dict.fromkeys(w for w in intro+[k for k,_ in popularity.most_common()] if w in ids))[:2000]
course = dict(redirects=redirects, ids=list(ids.values()), basics=[index[w] for w in base_words], books=books, addition=addition)
assert len(base_words)==2000 and all(d['cards'] for d in decks)
Path('public/decks/route.json').write_text(json.dumps(decks,ensure_ascii=False,separators=(',',':'))+'\n')
Path('src/variants.json').write_text(json.dumps(variants,ensure_ascii=False,separators=(',',':'))+'\n')
Path('src/course.json').write_text(json.dumps(course,ensure_ascii=False,separators=(',',':'))+'\n')
