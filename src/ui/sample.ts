import { importDeck, validateDeck } from '../import';
import { db, getMeta, setMeta } from '../storage/local';

import { additions, dictionary } from '../course';
import { rebuildAll } from '../scheduler';

export const SAMPLE_VERSION = 5;
const FIRST = 'tell-tale-heart-sample';

export async function loadSample(): Promise<string> {
  const r = await fetch(import.meta.env.BASE_URL + 'decks/route.json', { cache: 'no-cache' });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return installDecks(await r.json());
}

export async function installDecks(raw: unknown, refresh=false) {
  if (!Array.isArray(raw) || raw.length !== 67) throw new Error('Неполный маршрут');
  const decks = raw.map(validateDeck);
  const words = new Set<string>();
  for (const [i, d] of decks.entries()) {
    if (d.id !== (i ? 'poe-' + (i + 1) : FIRST) || d.version !== SAMPLE_VERSION || !d.cards.length)
      throw new Error('Проверьте версию маршрута');
    for (const c of d.cards) {
      if (!c.translation || dictionary.get(c.word.toLowerCase()) !== c.id || additions.some(a => a.id === c.id) || words.has(c.word.toLowerCase())) throw new Error('Ошибка в словаре: ' + c.word);
      words.add(c.word.toLowerCase());
    }
  }
  if (words.size !== dictionary.size - additions.length) throw new Error('Неполный словарь');
  await db.transaction('rw', db.decks, db.cards, db.events, db.cardState, db.meta, async () => {
    if (!refresh && await getMeta('routeVersion', 0) === SAMPLE_VERSION && (await db.decks.get(FIRST))?.version === SAMPLE_VERSION) return;
    for (const d of decks) {
      const prev = await db.decks.get(d.id);
      if (prev && !(prev.sample || (prev.title === d.title && (prev.version === 4 || prev.version === d.version))))
        throw new Error('ID занят собственной колодой: ' + d.id);
      await importDeck(d, { replace: true });
    }
    const legacy = await db.decks.get('tell-tale-heart');
    if (legacy && !legacy.version && legacy.title === 'The Tell-Tale Heart (пример)') {
      await db.cards.where('deckId').equals(legacy.id).delete();
      await db.decks.delete(legacy.id);
    }
    await rebuildAll();
    await setMeta('routeVersion', SAMPLE_VERSION);
  });
  return 'Маршрут загружен';
}

export async function ensureSample(): Promise<void> {
  if (await getMeta('routeVersion', 0) !== SAMPLE_VERSION || (await db.decks.get(FIRST))?.version !== SAMPLE_VERSION)
    await loadSample();
}
