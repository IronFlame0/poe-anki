"""Cache direct translations and source identifiers, without generating text."""
import bz2
import re
import sys
import zipfile
from pathlib import Path

root = Path(sys.argv[1])


def tatoeba():
    def sentences(lang):
        with bz2.open(root / (lang+'.bz2'), 'rt', encoding='utf8') as rows:
            for line in rows:
                number, _, text, author, *_ = line.split('\t')
                if len(text) <= 210:
                    yield int(number), (text, author)

    links = {}
    with bz2.open(root / 'links.bz2', 'rt') as rows:
        for row in rows:
            a, b = map(int, row.split())
            links.setdefault(a, []).append(b)
    russian = dict(sentences('rus'))
    for a, (en, author) in sentences('eng'):
        for b in links.get(a, []):
            if b in russian:
                ru, translator = russian[b]
                yield en, ru, f'Tatoeba #{a} ({author}) #{b} ({translator})'


def opus(name):
    with zipfile.ZipFile(root / (name+'.zip')) as archive:
        def lines(ext):
            with archive.open(next(f for f in archive.namelist() if f.endswith('.'+ext))) as rows:
                for row in rows:
                    if name!='books' and not row.strip():
                        continue
                    yield row.decode().strip()

        def credits():
            if name == 'books':
                for row in lines('ids'):
                    yield 'OPUS Books '+row.replace('\t',' ')
            else:
                for row in lines('xml'):
                    if row.startswith('<linkGrp '):
                        docs = re.findall(r'(?:from|to)Doc="([^"]+)"',row)
                    if row.startswith('<link '):
                        en, ru = (d.split('/')[1].removesuffix('_.xml.gz') for d in docs)
                        yield f'Global Voices https://globalvoices.org/{en.replace("_","/")}/ https://ru.globalvoices.org/{ru.replace("_","/")}/'

        yield from zip(lines('en'), lines('ru'), credits(), strict=True)


def bible():
    def verses(version):
        with zipfile.ZipFile(root/(version+'.zip')) as z:
            for line in z.read(version+'_vpl.txt').decode('utf8').splitlines():
                book, number, verse = line.split(' ',2)
                if book!='PSA':
                    yield book+' '+number, verse

    ru = dict(verses('russyn'))
    for version in ['engwebp','eng-kjv']:
        for key,en in verses(version):
            if key in ru:
                yield en,ru[key],f'eBible {version} / russyn {key}'


if __name__ == '__main__':
    for name in sys.argv[2:]:
        with (root / (name+'.tsv')).open('w') as out:
            for en, ru, credit in (tatoeba() if name=='tatoeba' else bible() if name=='bible' else opus(name)):
                if len(en)<=175 and len(ru)<=210 and '\t' not in en+ru:
                    print(en, ru, credit, sep='\t', file=out)
