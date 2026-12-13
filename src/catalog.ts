import { db, getMeta, setMeta } from './storage/local';
import { importDeck, validateDeck } from './import';
import type { DeckFile } from './types';

import { additions, dictionary, type Tracks } from './course';
export type SongRow={id:string;title:string;cards:unknown[];thematic?:boolean};

export function songDecks(files: SongRow[]): DeckFile[] {
  const seen = new Set<string>();
  return files.filter(row=>!row.thematic).map((raw, i) => {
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

export let songs:DeckFile[]=[];
export async function installSongs(rows:SongRow[]){
  await ensureSongs(songDecks(rows));
}
export function songContext(id:string,active:string[]) {
  for(const track of songs){
    if(!active.includes(track.id)) continue;
    const found=track.cards.find(c=>(dictionary.get(c.word)??'song-word:'+encodeURIComponent(c.word))===id);
    if(found) return found;
  }
}
export const bookIds = Array.from({length: 67}, (_, i) => i ? 'poe-' + (i+1) : 'tell-tale-heart-sample');

export async function ensureSongs(decks?:DeckFile[]) {
  const current=decks??await getMeta<DeckFile[]>('songCache-v2',[]);
  await indexSongs(current);
  songs=current;
}
async function indexSongs(decks:DeckFile[]) {
  const revision = JSON.stringify([6, decks]);
  if (await getMeta('songs', '') === revision) return;
  const normalize = decks.length ? (await import('./normalize')).songWord : undefined;
  await db.transaction('rw', db.cards, db.decks, db.meta, async () => {
    await importDeck({ id: 'core', order: 0, title: 'Базовый английский', cards: additions }, { replace: true });
    const vocabulary: DeckFile = { id: 'song-vocabulary', title: 'Слова песен', order: 1000, cards: [] };
    const index = new Map(dictionary);
    const tracks: Tracks = {};
    for (const deck of decks) {
      const ids = new Set<string>();
      for (const card of deck.cards) {
        const word = normalize!(card.word);
        const id = index.get(word) ?? 'song-word:' + encodeURIComponent(word);
        ids.add(id);
        if (!index.has(word)) vocabulary.cards.push({ ...card, id });
        index.set(word, id);
      }
      tracks[deck.id] = [...ids];
    }
    if (vocabulary.cards.length) await importDeck(vocabulary);
    await setMeta('tracks', tracks);
    await setMeta('songs', revision);
    await setMeta('songCache-v2',decks);
    await setMeta('catalog', ['core', ...bookIds, vocabulary.id]);
  });
}
