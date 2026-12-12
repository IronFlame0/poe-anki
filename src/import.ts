import { db } from './storage/local';
import { rebuildAll } from './scheduler';
import type { Deck, DeckCard, DeckFile, ReviewEvent, StoredCard } from './types';

export class ImportError extends Error {}

const str = (v: unknown, field: string, i: number, required = false): string | undefined => {
  if (v === undefined || v === null || (typeof v === 'string' && !v.trim())) {
    if (required) throw new ImportError(`Карточка #${i + 1}: нет поля ${field}`);
    return undefined;
  }
  if (typeof v !== 'string') throw new ImportError(`Карточка #${i + 1}: поле ${field} должно быть строкой`);
  return v.trim() || undefined;
};

export function validateDeck(raw: unknown): DeckFile {
  if (!raw || typeof raw !== 'object') throw new ImportError('Файл не похож на колоду: ожидается JSON-объект');
  const o = raw as Record<string, unknown>;
  if (typeof o.id !== 'string' || !o.id.trim()) throw new ImportError('У колоды нет поля id');
  if (!Array.isArray(o.cards)) throw new ImportError('У колоды нет массива cards');
  const seen = new Set<string>();
  const cards: DeckCard[] = o.cards.map((c: any, i: number) => {
    if (!c || typeof c !== 'object') throw new ImportError(`Карточка #${i + 1}: не объект`);
    const id = str(c.id, 'id', i, true)!;
    if (seen.has(id)) throw new ImportError(`Повторяется id карточки: ${id}`);
    seen.add(id);
    const syn = c.synonyms;
    if (syn !== undefined && !(Array.isArray(syn) && syn.every((s: unknown) => typeof s === 'string')))
      throw new ImportError(`Карточка #${i + 1}: synonyms должно быть массивом строк`);
    if (c.freq !== undefined && typeof c.freq !== 'number') throw new ImportError(`Карточка #${i + 1}: freq должно быть числом`);
    return {
      id,
      word: str(c.word, 'word', i, true)!,
      pos: str(c.pos, 'pos', i), ipa: str(c.ipa, 'ipa', i), example: str(c.example, 'example', i),
      translation: str(c.translation, 'translation', i), synonyms: syn?.length ? syn : undefined,
      exampleTranslation: str(c.exampleTranslation, 'exampleTranslation', i), poeNote: str(c.poeNote, 'poeNote', i),
      freq: c.freq, updatedAt: str(c.updatedAt, 'updatedAt', i),
    };
  });
  return {
    id: o.id.trim(),
    title: typeof o.title === 'string' && o.title.trim() ? o.title.trim() : o.id.trim(),
    order: typeof o.order === 'number' ? o.order : undefined,
    sample: o.sample === true || undefined,
    version: typeof o.version === 'number' ? o.version : undefined,
    cards,
  };
}

export interface ImportResult { title: string; added: number; updated: number }

/**
 * Импорт колоды. Повторный импорт обновляет тексты по id; прогресс в логе событий не трогается.
 * replace: карточки колоды, которых нет в файле, удаляются (их события остаются в логе, в очередь они не попадут).
 */
export async function importDeck(raw: unknown, opts: { replace?: boolean } = {}): Promise<ImportResult> {
  const deck = validateDeck(raw);
  return db.transaction('rw', db.decks, db.cards, async () => {
    const prev = await db.decks.get(deck.id);
    const order = deck.order ?? prev?.order ?? ((await db.decks.orderBy('order').last())?.order ?? 0) + 1;
    const d: Deck = { id: deck.id, title: deck.title, order, importedAt: new Date().toISOString(), sample: deck.sample, version: deck.version };
    await db.decks.put(d);
    const existing = new Set((await db.cards.where('deckId').equals(deck.id).primaryKeys()) as string[]);
    const stored: StoredCard[] = deck.cards.map((c, ord) => ({ ...c, deckId: deck.id, ord }));
    const owners = await db.cards.bulkGet(stored.map(c => c.id));
    if (owners.some(c => c && c.deckId !== deck.id)) throw new ImportError('ID карточки уже занят другой колодой');
    await db.cards.bulkPut(stored);
    if (opts.replace) {
      const keep = new Set(stored.map(c => c.id));
      await db.cards.bulkDelete([...existing].filter(id => !keep.has(id)));
    }
    const updated = stored.filter(c => existing.has(c.id)).length;
    return { title: d.title, added: stored.length - updated, updated };
  });
}

/** Полная выгрузка: колоды, карточки и лог. Это и бэкап, и будущий формат файлов на Диске. */
export async function exportAll() {
  return {
    kind: 'poe-anki-backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    decks: await Promise.all((await db.decks.orderBy('order').toArray()).map(async d => ({
      id: d.id, title: d.title, order: d.order, sample: d.sample, version: d.version,
      cards: (await db.cards.where('[deckId+ord]').between([d.id, -Infinity], [d.id, Infinity]).toArray())
        .map(({ deckId, ord, ...c }) => c),
    }))),
    events: await db.events.orderBy('ts').toArray(),
  };
}

/** Восстановление из бэкапа: колоды импортируются, события сливаются по id (дубли отбрасываются). */
export async function importBackup(raw: any): Promise<{ decks: number; events: number }> {
  if (!Array.isArray(raw.decks) || !Array.isArray(raw.events)) throw new ImportError('Бэкап повреждён');
  for (const d of raw.decks) await importDeck(d);
  const events = (raw.events as ReviewEvent[]).filter(e => e && typeof e.id === 'string' && typeof e.cardId === 'string' && typeof e.ts === 'string');
  await db.events.bulkPut(events);
  await rebuildAll();
  return { decks: raw.decks.length, events: events.length };
}

/** Файл может быть колодой или бэкапом. */
export async function importFile(text: string): Promise<string> {
  let raw: any;
  try { raw = JSON.parse(text); } catch { throw new ImportError('Это не JSON'); }
  if (raw?.kind === 'poe-anki-backup') {
    const r = await importBackup(raw);
    return `Бэкап восстановлен: колод ${r.decks}, событий ${r.events}.`;
  }
  const r = await importDeck(raw);
  return `«${r.title}»: новых карточек ${r.added}, обновлено ${r.updated}.`;
}

export function personalDeck(title: string, text: string): DeckFile {
  title = title.trim();
  if (!title) throw new ImportError('Введите название колоды');
  const id = 'personal:' + encodeURIComponent(title.toLowerCase());
  const pairs = new Map<string, DeckCard>();
  text.split(/\r?\n/).forEach((line, i) => {
    if (!line.trim()) return;
    const [word, translation] = line.split(/(?:\t|=|—|\s+-\s+)(.*)/).map(s => s.trim());
    if (!word || !translation) throw new ImportError(`Строка ${i + 1}: нужно слово = перевод`);
    const key = word.toLowerCase().replace(/\s+/g, ' ');
    if (pairs.has(key) && pairs.get(key)?.translation !== translation)
      throw new ImportError(`Строка ${i + 1}: два перевода для «${word}». Объедините их через запятую`);
    pairs.set(key, { id: id + ':' + encodeURIComponent(key), word, translation });
  });
  if (!pairs.size) throw new ImportError('Добавьте хотя бы одну пару');
  return { id, title, cards: [...pairs.values()] };
}

export async function savePersonal(title: string, text: string) {
  const deck = personalDeck(title, text);
  return db.transaction('rw', db.decks, db.cards, async () => {
    const previous = await db.cards.where('[deckId+ord]').between([deck.id, -Infinity], [deck.id, Infinity]).toArray();
    const merged = new Map<string, DeckCard>(previous.map(c => [c.id, c]));
    for (const c of deck.cards) merged.set(c.id, c);
    await importDeck({ ...deck, cards: [...merged.values()] });
    return deck.id;
  });
}

export async function songPairs(lyrics: string) {
  const words = [...new Set(lyrics.toLowerCase().replaceAll('’', "'").match(/[a-z]+(?:'[a-z]+)*/g))];
  if (!words.length) throw new ImportError('Вставьте текст песни на английском');
  const dictionary = new Map(Object.entries({
    a: 'неопределённый артикль', an: 'неопределённый артикль', i: 'я', my: 'мой', me: 'меня, мне',
    is: 'есть, является', am: 'есть (с I)', are: 'есть, являются', we: 'мы', us: 'нас, нам',
    to: 'к, частица инфинитива', at: 'у, в', of: 'из, принадлежность', in: 'в', on: 'на',
    it: 'это, оно', he: 'он', as: 'как', if: 'если', or: 'или', so: 'так, поэтому',
    "i'm": 'я (I am)', "don't": 'не (do not)', "can't": 'не могу', "you're": 'ты, вы (you are)',
  }));
  for (const c of await db.cards.where('word').anyOf(words).toArray()) {
    if (c.translation && !c.deckId.startsWith('personal:')) dictionary.set(c.word, c.translation);
  }
  return words.map(w => w + ' = ' + (dictionary.get(w) ?? '')).join('\n');
}
