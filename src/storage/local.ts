import {validSpeed} from '../load';
import { MAX_NEW } from '../review';
export { MAX_NEW };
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

export interface Settings { speed?:number; newPerDay: number; previous?: number; from?: string; extra?: { day:string; dynamic?:boolean; ids:string[] } }
export const DEFAULT_SETTINGS: Settings = { newPerDay: 15 };

export const clampPace = (value: number) => Number.isFinite(value)
  ? Math.min(MAX_NEW, Math.max(0, Math.round(value))) : DEFAULT_SETTINGS.newPerDay;

function normalizeSettings(s: Settings): Settings {
  const result = { ...s, newPerDay: clampPace(s.newPerDay) };
  if (s.previous !== undefined) result.previous = clampPace(s.previous);
  if (!validSpeed(result.speed)) delete result.speed;
  const extra = s.extra;
  if (extra && (typeof extra.day !== 'string' || !Array.isArray(extra.ids) ||
    extra.ids.length > 60 || !extra.ids.every(id=>typeof id==='string'))) delete result.extra;
  return result;
}

export const getSettings = async () => normalizeSettings(await getMeta('settings', DEFAULT_SETTINGS));
export const saveSettings = (s: Settings) => setMeta('settings', normalizeSettings(s));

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
