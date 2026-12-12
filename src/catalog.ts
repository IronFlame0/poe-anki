import { db, getMeta, setMeta } from './storage/local';
import { importDeck, validateDeck } from './import';
import type { DeckFile } from './types';

import files from './songs.json';

export function songDecks(files: { id: string; title: string; cards: unknown[] }[]): DeckFile[] {
  const seen = new Set<string>();
  return files.map((raw, i) => {
    const slug = raw.id;
    if (typeof slug !== "string" || seen.has(slug) || !/^[a-z0-9-]+$/.test(slug)) throw new Error('Некорректное имя песни: ' + slug);
    seen.add(slug);
    const id = 'song:' + slug;
    const deck = validateDeck({ ...(raw as object), id, order: 1000 + i });
    if (!deck.cards.length || !deck.cards.every(c => c.translation && !c.id.includes(':')) || deck.title === id)
      throw new Error('Проверьте название и переводы: ' + slug);
    return { id, title: deck.title, order: deck.order, cards: deck.cards.map(c => ({ ...c, id: id + ':' + c.id })) };
  });
}

export const songs = songDecks(files);
export const bookIds = Array.from({length: 67}, (_, i) => i ? 'poe-' + (i+1) : 'tell-tale-heart-sample');
export const catalog = [...bookIds, ...songs.map(d => d.id)];

export async function ensureSongs(decks = songs) {
  const revision = JSON.stringify(decks);
  if (await getMeta('songs', '') === revision) return;
  await db.transaction('rw', db.cards, db.decks, db.meta, async () => {
    for (const deck of decks) await importDeck(deck, { replace: true });
    await setMeta('songs', revision);
    await setMeta('catalog', [...bookIds, ...decks.map(d => d.id)]);
  });
}
