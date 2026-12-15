import { target } from './load';
import { db, getMeta, getSettings } from './storage/local';
import { books, basics, coverage, currentBook, enabledSongs, familiar, dictionary, type Tracks } from './course';

export async function progress() {
  const tracks = await getMeta<Tracks | null>('tracks', null);
  if (!tracks) return null;
  const states = await db.cardState.toArray();
  const known = familiar(states);
  const seen = new Map(states.map(s => [s.cardId, s]));
  const counts: Record<string, number[]> = {};
  function add(key: string, ids: string[], percent = 0) {
    let learning = 0, learned = 0;
    for (const id of ids) {
      const state = seen.get(id);
      if (state?.suspended || (state?.reps && state.scheduledDays >= 21)) learned++;
      else if (state?.reps) learning++;
    }
    if (key==='all' || key==='songs' || learning || learned) counts[key] = [learning, learned, percent];
  }
  add('base', basics);
  const music = new Set(Object.values(tracks).flat());
  add('songs', [...music], music.size);
  const all=new Set(dictionary.values());
  for(const id of music) all.add(id);
  for(const state of states) if(state.cardId.startsWith('song-word:')) all.add(state.cardId);
  add('all', [...all], all.size);
  const book = currentBook(known);
  if (book) {
    let missing = book.words.reduce((n,[,w]) => n + w, 0) * 0.98;
    for (const [id, w] of book.words) if (known.has(id)) missing -= w;
    let remaining = 0;
    for (const [id,w] of book.words) {
      if (missing <= 0) break;
      if (!known.has(id)) { missing -= w; remaining++; }
    }
    const settings=await getSettings();
    const newPerDay=settings.speed===undefined?settings.newPerDay:target(settings.speed);
    const fresh = (id: string) => !known.has(id) && !seen.get(id)?.reps;
    const hasSongs = enabledSongs().some(id => tracks[id]?.some(fresh));
    const rate = newPerDay * (15 - (basics.some(fresh) ? 5 : 0) - (hasSongs ? 3 : 0)) / 15;
    counts.eta = [rate ? Math.ceil(remaining/rate) : 0, newPerDay, 0];
  }
  for (const book of books) add(book.id, book.words.map(([id]) => id), coverage(book.words, known));
  for (const [id, ids] of Object.entries(tracks)) add(id, ids);
  return counts;
}
