import Dexie, { type Table } from 'dexie';
import type { CardState, Deck, ReviewEvent, StoredCard } from '../types';

export interface Meta { key: string; value: unknown }

class LocalDb extends Dexie {
  decks!: Table<Deck, string>;
  cards!: Table<StoredCard, string>;
  events!: Table<ReviewEvent, string>;
  cardState!: Table<CardState, string>;
  meta!: Table<Meta, string>;

  constructor() {
    // Пока без входа: одна локальная база. С синком станет anki-<uid>.
    super('anki-local');
    this.version(1).stores({
      decks: 'id, order',
      cards: 'id, deckId, [deckId+ord], word',
      events: 'id, cardId, ts',
      cardState: 'cardId, state, due',
      meta: 'key',
    });
  }
}

export const db = new LocalDb();

export async function getMeta<T>(key: string, fallback: T): Promise<T> {
  const row = await db.meta.get(key);
  return row === undefined ? fallback : (row.value as T);
}
export const setMeta = (key: string, value: unknown) => db.meta.put({ key, value });

export interface Settings { newPerDay: number; previous?: number; from?: string }
export const DEFAULT_SETTINGS: Settings = { newPerDay: 15 };
export const getSettings = async (): Promise<Settings> => ({ ...DEFAULT_SETTINGS, ...(await getMeta('settings', {})) });
export const saveSettings = (s: Settings) => setMeta('settings', s);

/** deviceId уникален для пары «браузер + база». */
export async function deviceId(): Promise<string> {
  let id = await getMeta<string | null>('deviceId', null);
  if (!id) {
    const ua = navigator.userAgent;
    const kind = /iPhone/.test(ua) ? 'iphone' : /iPad/.test(ua) ? 'ipad' : /Android/.test(ua) ? 'android' : 'desktop';
    id = kind + '-' + crypto.randomUUID().slice(0, 6);
    await setMeta('deviceId', id);
  }
  return id;
}
