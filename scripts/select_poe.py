"""Validate POS and rank two distinct examples for each course card."""
import json
import re
import sys
from pathlib import Path

import nltk

root = Path(sys.argv[1])
nltk.data.path.insert(0,str(root))
definitions, pools = json.loads((root/'shortlist.json').read_text())
tagger = nltk.tag.PerceptronTagger()
tags = {'NN':'сущ.', 'VB':'гл.', 'JJ':'прил.', 'RB':'нареч.'}
tokenize = re.compile("[A-Za-z]+(?:['-][A-Za-z]+)*")
tagged = {}
verified = {}
for w,pos,pool in pools:
    valid = []
    for score,en,ru,credit,i in pool:
        tokens = list(tokenize.finditer(en))
        if pos in tags.values() or len(definitions[w])>1:
            if en not in tagged:
                tagged[en] = tagger.tag([m[0] for m in tokens]+[en[-1]])
            tag = tagged[en][i][1]
            actual = tags.get(tag[:2],{'UH':'межд.', 'CC':'союз', 'PR':'мест.'}.get(tag[:2]))
            if tag=='IN':
                actual = 'союз' if 'союз' in definitions[w] else 'предл.'
            if tag in ('VBN','VBG') and pos=='прил.' and 'гл.' not in definitions[w]:
                actual = pos
            if pos=='прил.' and w.endswith(('ous','ful','less','ish','y')) and len(definitions[w])==1 and tag.startswith('NN'):
                actual = pos
            if pos=='нареч.' and w.endswith('ly') and len(definitions[w])==1:
                actual = pos
            if tag=='NNP' and score>=75:
                continue
            if actual!=pos and (pos in tags.values() or actual in definitions[w]):
                if score>=75 and actual in definitions[w]:
                    hit = tokens[i]
                    marked = en[:hit.start()]+'**'+hit[0]+'**'+en[hit.end():]
                    verified.setdefault(w,{}).setdefault(actual,[]).append([score,marked,ru,credit])
                continue
        hit = tokens[i]
        marked = en[:hit.start()]+'**'+hit[0]+'**'+en[hit.end():]
        valid.append([score,marked,ru,credit])
    if valid:
        verified.setdefault(w,{}).setdefault(pos,[]).extend(valid)
(root/'verified.json').write_text(json.dumps(verified,ensure_ascii=False))
