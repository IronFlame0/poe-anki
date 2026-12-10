import { importDeck } from '../import';
import { db, getMeta, setMeta } from '../storage/local';

/** Должна совпадать с version в public/decks/tell-tale-heart.sample.json. */
export const SAMPLE_VERSION = 3;
const SAMPLE_URL = () => import.meta.env.BASE_URL + 'decks/tell-tale-heart.sample.json';
/** Так назывался первый пример (без поля version). */
const LEGACY_SAMPLE_ID = 'tell-tale-heart';

export async function loadSample(): Promise<string> {
  const r = await fetch(SAMPLE_URL(), { cache: 'no-cache' });
  if (!r.ok) throw new Error('Не удалось загрузить пример: HTTP ' + r.status);
  const res = await importDeck(await r.json(), { replace: true });
  return `«${res.title}»: новых карточек ${res.added}, обновлено ${res.updated}.`;
}

/**
 * При запуске: первый раз — положить пример; если пример устарел — заменить его карточки целиком.
 * Свои импортированные колоды не трогаются. Повторный вызов (две вкладки) ничего не задваивает: всё пишется по id.
 */
export async function ensureSample(): Promise<void> {
  const decks = await db.decks.toArray();
  // Первый пример: id tell-tale-heart, без version, «(пример)» в названии.
  const legacy = decks.find(d => d.id === LEGACY_SAMPLE_ID && !d.version && /пример/.test(d.title));
  if (legacy) {
    await db.transaction('rw', db.decks, db.cards, async () => {
      await db.cards.where('deckId').equals(legacy.id).delete();
      await db.decks.delete(legacy.id);
    });
  }
  const sample = decks.find(d => d.sample);
  const firstRun = decks.length === 0 && !(await getMeta('sampleSeeded', false));
  if (firstRun || legacy || (sample && (sample.version ?? 0) < SAMPLE_VERSION)) {
    await loadSample();
    await setMeta('sampleSeeded', true);
  }
}
