import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

// Keep literary excerpts in the source corpus only.
const route = JSON.parse(readFileSync('dist/decks/route.json', 'utf8'));
for (const deck of route) for (const card of deck.cards) {
  if (card.source !== 'Учебный пример') {
    delete card.example;
    delete card.exampleTranslation;
    delete card.machine;
    delete card.source;
  }
}
writeFileSync('dist/decks/route.json', JSON.stringify(route));
const files = ['index.html', 'manifest.webmanifest', 'raven.svg', 'decks/route.json',
  'icon-180.png', 'icon-192.png', 'icon-512.png',
  ...readdirSync('dist/assets').sort().filter(f => !f.endsWith('.woff')).map(f => 'assets/' + f)];
const worker = readFileSync('scripts/worker.js', 'utf8');
const hash = createHash('sha256').update(worker);
for (const file of files) hash.update(file).update(readFileSync('dist/' + file));
writeFileSync('dist/sw.js', 'const version = "' + hash.digest('hex') + '";\nconst files = ' + JSON.stringify(files) + ';\n' + worker);
