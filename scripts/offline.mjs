import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

import { exampleFor, meaning } from '../src/examples.ts';
const course=JSON.parse(readFileSync('src/course.json','utf8'));
// Keep literary excerpts in the source corpus only.
const route = JSON.parse(readFileSync('dist/decks/route.json', 'utf8'));
for (const deck of route) for (const card of deck.cards) {
  const example=exampleFor(card);
  if (example) {
    card.example=example[0];
    card.exampleTranslation=example[1];
    card.source='Учебный пример';
    delete card.machine;
    const definition=meaning(card);
    card.pos=definition.pos;
    card.translation=definition.translation;
  }
  if (card.source !== 'Учебный пример') {
    delete card.example;
    delete card.exampleTranslation;
    delete card.machine;
    delete card.source;
  }
}
writeFileSync('dist/decks/route.json', JSON.stringify(route));
writeFileSync('dist/decks/course.json',JSON.stringify(course));
const first=course.books[0];
const words=first.words.slice(0,90);
const base=course.basics.slice(0,90);
const indexes=[...new Set([...base,...words.map(([i])=>i),...course.addition.map(c=>course.ids.indexOf(c.id))])];
const ids=indexes.map(i=>course.ids[i]);
const start={
  course:{ids,basics:base.map(i=>indexes.indexOf(i)),redirects:{},addition:course.addition,
    books:[{...first,words:words.map(([i,n])=>[indexes.indexOf(i),n])}]},
  cards:route.flatMap(d=>d.cards.flatMap((c,ord)=>ids.includes(c.id)?[{...c,deckId:d.id,ord}]:[])),
};
writeFileSync('dist/decks/start.json',JSON.stringify(start));
const hasSongs = JSON.parse(readFileSync('src/songs.json','utf8')).length>0;
const files = ['index.html', 'manifest.webmanifest', 'travel.webmanifest', 'raven.svg', 'phone.svg', 'decks/start.json',
  'icon-180.png', 'icon-192.png', 'icon-512.png',
  ...readdirSync('dist/assets').sort().filter(f => !f.endsWith('.woff') && (hasSongs || !f.startsWith('normalize-'))).map(f => 'assets/' + f)];
const worker = readFileSync('scripts/worker.js', 'utf8');
const hash = createHash('sha256').update(worker);
for (const file of files) hash.update(file).update(readFileSync('dist/' + file));
const version=hash.digest('hex');
const html=readFileSync('dist/index.html','utf8');
const page=html.replace('</head>',`<meta name="memoria-version" content="${version}"></head>`);
writeFileSync('dist/index.html',page);
// A distinct navigation path bypasses the old worker's cached index.
writeFileSync('dist/refresh.html',page);
const core=files.filter(file=>file==='index.html'||file==='decks/start.json'||
  (file.startsWith('assets/') && html.includes('/'+file)));
const checksums=Object.fromEntries(core.map(file=>[file,
  createHash('sha256').update(readFileSync('dist/'+file)).digest('hex')]));
writeFileSync('dist/sw.js', `const version = "${version}";
const files = ${JSON.stringify(files)};
const checksums = ${JSON.stringify(checksums)};
` + worker);
