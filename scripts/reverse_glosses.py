"""Supplement single translations using explicit reverse dictionary entries."""
import gzip
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

root = Path(sys.argv[1])
labels, _ = json.loads((root/'shortlist.json').read_text())
parts = {'noun':'сущ.', 'verb':'гл.', 'adj':'прил.', 'adv':'нареч.'}
reverse = defaultdict(set)
for entry in (root/'reverse.tei').read_text().split('<entry>')[1:]:
    term = re.search('<orth>([а-яё]+)</orth>',entry)
    pos = re.search('<pos>([^<]+)</pos>',entry)
    if not term or not pos:
        continue
    tag = {'n':'сущ.','v':'гл.','adv':'нареч.','adj':'прил.'}.get(pos[1])
    for text in re.findall('<quote>([a-z]+)</quote>', entry):
        reverse[text,tag].add(term[1])

extra = {}
with gzip.open(root/'ru.gz','rb') as dump:
    for line in dump:
        if b'"lang_code": "en"' not in line or b'"translations"' not in line:
            continue
        item = json.loads(line)
        term = item['word']
        pos = parts.get(item['pos'])
        if not pos or item['lang_code']!='ru' or not re.fullmatch('[а-яё]{3,24}',term):
            continue
        if len(item.get('senses',[]))!=1 or item['senses'][0].get('tags'):
            continue
        glosses = [g['word'] for g in item['translations'] if g.get('lang_code')=='en' and 'word' in g]
        if len(glosses)!=1:
            continue
        w = glosses[0]
        if w not in labels or pos not in labels[w] or len(labels[w])!=1 or ',' in labels[w][pos]:
            continue
        if term==labels[w][pos] or term not in reverse[w,pos]:
            continue
        extra.setdefault(w,[]).append(term)
(root/'reverse.json').write_text(json.dumps(extra,ensure_ascii=False))
print(len(extra))
