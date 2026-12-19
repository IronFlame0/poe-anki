"""Select short bilingual Tatoeba examples from ManyThings rus-eng.zip after npm run build."""
import functools
import json
import re
import sys
import zipfile
from pathlib import Path

from nltk.stem.snowball import RussianStemmer

stem = functools.lru_cache(maxsize=200000)(RussianStemmer().stem)
read = lambda path: json.loads(Path(path).read_text())
cards = [c for d in read('dist/decks/route.json') for c in d['cards']]
cards += read('src/course.json')['addition']
cards += [c for song in read('src/songs.json') for c in song['cards']]
senses = read("src/poe-meanings.json")
targets = {}
for card in cards:
    word = card['word'].lower()
    translation = card.get('translation', '')
    for label in [translation, *senses.get(word, {}).values()]:
        terms = {s.strip().lower() for s in re.split('[,;]', label)}
        stems = {stem(t) for t in terms if re.fullmatch('[а-яё]{3,}', t)}
        if stems:
            targets.setdefault(word, {})[label] = stems

choices = {}
blocked = re.compile(r"\b(fuck\w*|shit\w*|bitch\w*|asshole\w*|cunt\w*|dick|sex|rape|slut|porn\w*|suicide|бля\w*|ху[йяе]\w*|пизд\w*|еба\w*|сука|дерьм\w*)\b", re.I)
with zipfile.ZipFile(sys.argv[1]).open('rus.txt') as rows:
    for row in rows:
        en, ru, credit = row.decode().strip().split('\t')
        if len(en)>100 or len(ru)>115 or not re.fullmatch(r"[A-Z][a-zA-Z ,'-]+[.?!]", en):
            continue
        if not re.fullmatch(r"[А-ЯЁ][а-яА-ЯёЁ ,—-]+[.?!]", ru):
            continue
        words = re.findall("[a-z'-]+", en.lower())
        if not 3<=len(words)<=14:
            continue
        hits = targets.keys() & set(words)
        if not hits or blocked.search(en+' '+ru):
            continue
        roots = {stem(x) for x in re.findall('[а-яё]+',ru.lower())}
        for word in hits:
            if words.count(word)!=1:
                continue
            for meaning, stems in targets[word].items():
                if not roots & stems:
                    continue
                key = word, meaning
                score = abs(6-len(words))*5 + len(en)/10 + 12*('Tom' in en or 'Mary' in en)
                pool = choices.setdefault(key, [])
                tokens = set(words) - {word}
                if any(ru == item[2] or tokens == item[4] for item in pool):
                    continue
                marked = re.sub(r"(?i)(?<![a-z'-])"+re.escape(word)+r"(?![a-z'-])", r'**\g<0>**', en)
                pool.append((score, marked, ru, credit, tokens))
                pool.sort(key=lambda item: item[0])
                del pool[20:]
output = {}
credits = []
for (word, meaning), pool in sorted(choices.items()):
    first = pool[0][4]
    pool[1:] = sorted(pool[1:], key=lambda item: item[0] + 45*len(item[4] & first)/len(item[4] | first))
    for _, en, ru, credit, _ in pool[:2]:
        output.setdefault(word, []).append([meaning,en,ru])
        credits.append(f'{word} — {meaning} | {credit}')
early_words = {c['word'].lower() for c in read('dist/decks/route.json')[0]['cards']}
early_words.update(c['word'].lower() for song in read('src/songs.json') for c in song['cards'])
early = {w:output.pop(w) for w in sorted(early_words) if w in output}
Path('src/early-context.json').write_text(json.dumps(early,ensure_ascii=False,separators=(',',':'))+'\n')
Path('src/context.json').write_text(json.dumps(output,ensure_ascii=False,separators=(',',':'))+'\n')
Path('public/decks/example-credits.txt').write_text('Tatoeba via https://www.manythings.org/anki/ (2026-02-13)\nhttps://creativecommons.org/licenses/by/2.0/fr/\nTarget words highlighted. Sentence IDs and authors follow.\n'+'\n'.join(credits)+'\n')
print(len(output)+len(early),len(credits))
