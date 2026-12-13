import type { CardState, DeckCard } from './types';

type Entry = [string, number];
interface Source { id: string; title: string; words: Entry[] }
export interface Course {
  redirects: Record<string,string>; ids: string[]; basics: number[]; addition: DeckCard[];
  books: { title: string; words: [number, number][]; length: number }[];
}
const redirects = new Map<string,string>();
export const canonical = (id:string) => redirects.get(id) ?? id;
export const aliases = new Map<string,string[]>();
export const additions:DeckCard[] = [];
export const dictionary = new Map<string,string>();
export const basics:string[] = [];
export const books:Source[] = [];
export function installCourse(data:Course) {
  const entries:Source[] = data.books.map((book,i)=>({
    id:'b'+(i+1),title:book.title,
    words:book.words.map(([index,count])=>[data.ids[index],count]),
  }));
  redirects.clear(); aliases.clear(); dictionary.clear();
  for(const [old,id] of Object.entries(data.redirects)) {
    redirects.set(old,id);
    aliases.set(id,[...(aliases.get(id)??[]),old]);
  }
  additions.splice(0,additions.length,...data.addition);
  for(const id of data.ids) dictionary.set(id.split(':')[1],id);
  basics.splice(0,basics.length,...data.basics.map(i=>data.ids[i]));
  books.splice(0,books.length,...entries);
}
if (import.meta.env.MODE==='test') installCourse(JSON.parse((await import('./course.json?raw')).default));

export type Tracks = Record<string, string[]>;
export const songKey = 'poe:songs:1';
export function enabledSongs(): string[] {
  try {
    const ids = JSON.parse(localStorage.getItem(songKey) ?? '[]');
    return Array.isArray(ids) ? ids.filter(s => typeof s === 'string') : [];
  } catch { return []; }
}

export function familiar(states: CardState[]) {
  return new Set(states.filter(s => s.suspended || (s.reps && s.state === 2)).map(s => s.cardId));
}

export function coverage(words: Entry[], known: Set<string>) {
  let matched = 0, total = 0;
  for (const [id, weight] of words) {
    if (known.has(id)) matched += weight;
    total += weight;
  }
  return total ? Math.floor(1000 * matched / total) : 0;
}

export function currentBook(known: Set<string>) {
  return books.find(book => coverage(book.words, known) < 980);
}

const withSongs = [2,0,1,1,0,2,1,0,1,1,2,0,1,0,1];
const pattern = [0,1,1,0,2,1,0,1,1,2,0,1,0,1,2];

export function plan(states: CardState[], tracks: Tracks, enabled: string[], offset: number, limit: number, day = 0) {
  const known = familiar(states);
  const excluded = new Set(states.filter(s => s.reps || s.suspended).map(s => s.cardId));
  const current = currentBook(known);
  const music = [...new Set(enabled)].reverse().map(id => tracks[id]).filter(Array.isArray);
  const songWords: string[] = [];
  for (let i=0; music.some(list => i < list.length); i++)
    for (const list of music) if (list[i]) songWords.push(list[i]);
  const reading = current?.words.map(([id]) => id) ?? [];
  const reserved = new Set(songWords);
  const other = (id: string) => !reserved.has(id);
  const pools = [basics.filter(other), reading.filter(other), [...reserved]];
  const sequence = songWords.some(id => !excluded.has(id)) ? withSongs : pattern;
  const cursor = [0,0,0];
  const counts = [0,0,0];
  const ids: string[] = [];
  for (let i=offset; i<limit; i++) {
    const rotation = limit < 5 ? day * limit : 0;
    const slot = sequence[(rotation + i) % sequence.length];
    const before = ids.length;
    for (const source of [slot,1,0,2]) {
      const pool = pools[source];
      while (cursor[source] < pool.length && excluded.has(pool[cursor[source]])) cursor[source]++;
      if (cursor[source] === pool.length) continue;
      const id = pool[cursor[source]++];
      ids.push(id);
      excluded.add(id);
      counts[source]++;
      break;
    }
    if (before === ids.length) break;
  }
  return { ids, counts, current, percent: current ? coverage(current.words, known) / 10 : 100 };
}
