import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db, saveSettings, setMeta } from './storage/local';
import { ensureSongs, songDecks } from './catalog';
import { importDeck } from './import';
import { daySummary, fmtInterval, nextCard, previewIntervals, today } from './scheduler';
import * as log from './log';
import { ensureSample, SAMPLE_VERSION } from './ui/sample';
import type { Rating } from './types';

const sample = JSON.parse(readFileSync(new URL('../public/decks/tell-tale-heart.sample.json', import.meta.url), 'utf8'));
const T0 = new Date('2026-12-10T10:00:00Z');
const advance = (ms: number) => vi.setSystemTime(new Date(Date.now() + ms));

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(T0);
  await db.delete();
  await db.open();
});
afterEach(() => vi.useRealTimers());

/** Сессия как в UI: берём следующую, оцениваем, передаём justAnswered. */
async function rateNext(r: Rating, justAnswered?: string) {
  const n = await nextCard({ justAnswered });
  if (!n.card) return { n };
  await log.review(n.card.id, r);
  advance(5_000);
  return { n, id: n.card.id };
}

describe('очередь сессии', () => {
  for (const [name, r] of [['Hard', 2], ['Again', 1]] as const) {
    it(`${name} подряд 30 раз: никогда одна и та же карточка два раза подряд, без ожидания`, async () => {
      await importDeck(sample);
      const shown: string[] = [];
      let last: string | undefined;
      for (let i = 0; i < 30; i++) {
        const { id } = await rateNext(r, last);
        expect(id).toBeTruthy(); // карточка есть всегда, экрана ожидания нет
        if (last) expect(id).not.toBe(last);
        shown.push(id!);
        last = id;
      }
      if (r === 2) {
        expect(new Set(shown.slice(0, 15)).size).toBe(15);
        expect(shown[0]).toBe(sample.cards[0].id);
      }
    });
  }

  it('сессия заканчивается, когда все сегодняшние ушли на дни', async () => {
    await importDeck(sample);
    let last: string | undefined;
    let steps = 0;
    for (; steps < 200; steps++) {
      const { n, id } = await rateNext(3, last);
      if (!id) { expect(n.card).toBeUndefined(); break; }
      last = id;
    }
    expect(steps).toBeLessThan(200);
    const t = await today();
    expect(t.learningAhead).toHaveLength(0);
    expect(t.newCards).toHaveLength(0);
    const states = await db.cardState.toArray();
    expect(states).toHaveLength(15);
    expect(states.every(s => s.state === 2)).toBe(true);
  });

  it('единственная карточка после Hard показывается снова сразу', async () => {
    await importDeck({ id: 'one', title: 'One', cards: [sample.cards[0]] });
    const { id } = await rateNext(2);
    expect((await nextCard({ justAnswered: id })).card?.id).toBe(id);
  });

  it('лимит новых в день соблюдается', async () => {
    await saveSettings({ newPerDay: 3 });
    await importDeck(sample);
    let last: string | undefined;
    for (let i = 0; i < 3; i++) last = (await rateNext(4, last)).id;
    const t = await today();
    expect(t.newCards).toHaveLength(0);
    expect(t.newDoneToday).toBe(3);
  });

  it('сводка дня считает новые, оценки и «Снова»', async () => {
    await importDeck(sample);
    const a = await rateNext(1);
    const b = await rateNext(3, a.id);
    await rateNext(3, b.id);
    const sum = await daySummary();
    expect(sum).toMatchObject({ newCards: 3, reviews: 3, again: 1 });
  });
});

describe('интервалы', () => {
  for (const r of [1, 2, 3, 4] as Rating[]) {
    it(`подпись на кнопке ${r} совпадает с применённым интервалом (новая и учебная карточка)`, async () => {
      await importDeck(sample);
      const id = sample.cards[0].id;
      for (const step of [0, 1]) {
        const preview = (await previewIntervals(id))[r];
        const before = Date.now();
        await log.review(id, r);
        const st = await db.cardState.get(id);
        expect(fmtInterval(new Date(st!.due).getTime() - before)).toBe(preview);
        if (step === 0) advance(10 * 60_000);
      }
    });
  }
});

describe('undo', () => {
  it('отмена возвращает карточку в состояние до оценки', async () => {
    await importDeck(sample);
    const id = sample.cards[0].id;
    await log.review(id, 3);
    advance(10 * 60_000);
    const before = await db.cardState.get(id);
    const ev = await log.review(id, 1);
    await log.undo(ev);
    expect(await db.cardState.get(id)).toEqual(before);
  });
});

const route = JSON.parse(readFileSync(new URL('../public/decks/route.json', import.meta.url), 'utf8'));
describe('маршрут', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify(route)));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('версия в файле совпадает с SAMPLE_VERSION', () => expect(sample.version).toBe(SAMPLE_VERSION));

  it('первый запуск кладёт пример, повторный ничего не задваивает', async () => {
    await Promise.all([ensureSample(), ensureSample()]);
    await ensureSample();
    expect(await db.decks.count()).toBe(67);
    expect(await db.cards.count()).toBe(12285);
    const plan = JSON.parse(readFileSync(new URL('../scripts/route.json', import.meta.url), 'utf8'));
    expect(route.map(d => [d.title, d.cards.length])).toEqual(plan.map(([n,title,,size]) => [title,size+(n===1?35:0)]));
    expect((await today()).newCards.slice(0, 4).map(c => c.word)).toEqual(['I', 'you', 'see', 'hear']);
  });

  it('старый пример заменяется, свои колоды и лог не трогаются', async () => {
    const legacy = { id: 'tell-tale-heart', title: 'The Tell-Tale Heart (пример)', order: 1,
      cards: [{ id: 'tell-tale-heart:vex', word: 'vex' }, { id: 'tell-tale-heart:sagacity', word: 'sagacity' }] };
    const mine = { id: 'my-deck', title: 'Моя', order: 2, cards: [{ id: 'my:cat', word: 'cat' }] };
    await importDeck(legacy);
    await importDeck(mine);
    await log.review('tell-tale-heart:vex', 1);
    await ensureSample();
    const ids = (await db.decks.toArray()).map(d => d.id).sort();
    expect(ids).toEqual(['my-deck', ...route.map(d => d.id)].sort());
    expect(await db.cards.where('deckId').equals('tell-tale-heart').count()).toBe(0);
    expect(await db.events.count()).toBe(1);
    // старая карточка с прогрессом не попадает в очередь
    advance(60 * 60_000);
    const t = await today();
    expect(t.due.map(s => s.cardId)).not.toContain('tell-tale-heart:vex');
    expect(t.learningAhead.map(s => s.cardId)).not.toContain('tell-tale-heart:vex');
    expect((await nextCard()).card?.id).toBe(sample.cards[0].id);
  });

  it('пример старой версии обновляется с удалением лишних карточек', async () => {
    await importDeck({ ...sample, version: 1, cards: [...sample.cards, { id: sample.id + ':extra', word: 'extra' }] });
    await ensureSample();
    expect(await db.cards.get(sample.id + ':extra')).toBeUndefined();
    expect((await db.decks.get(sample.id))?.version).toBe(SAMPLE_VERSION);
  });
});

async function installSong(translation: string) {
  const decks = songDecks([{ id: 'test', title: 'Song', cards: [{id:'stay', word:'stay', translation}] }]);
  await ensureSongs(decks);
  return decks[0].id;
}

it('обновляет общую песню без потери прогресса', async () => {
  const id = await installSong('стой');
  const first = (await nextCard()).card!;
  await log.review(first.id, 3);
  await installSong('останься');
  expect(await db.cards.where('deckId').equals(id).count()).toBe(1);
  expect((await db.cards.get(first.id))?.translation).toBe('останься');
  expect((await db.cardState.get(first.id))?.reps).toBe(1);
});

it('сбой посреди импорта откатывает весь маршрут', async () => {
  await importDeck({ ...sample, version: 3 });
  await importDeck({ id: 'poe-3', title: 'Своя', cards: [{ id: 'own', word: 'own' }] });
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify(route)));
  try {
    await expect(ensureSample()).rejects.toThrow('ID занят');
    expect((await db.decks.get(sample.id))?.version).toBe(3);
    expect(await db.decks.count()).toBe(2);
    expect(await db.cards.get('own')).toBeDefined();
  } finally { vi.unstubAllGlobals(); }
});

it('выбор песни ограничивает только новые слова', async () => {
  await importDeck(sample);
  await log.review(sample.cards[0].id, 1);
  advance(3600000);
  const id = await installSong('останься');
  await setMeta('focus', id);
  const t = await today();
  expect(t.newCards.map(c => c.word)).toEqual(['stay']);
  expect(t.due.map(s => s.cardId)).toContain(sample.cards[0].id);
});

it('сводка содержит только счётчики изучаемых и выученных карточек каталога', async () => {
  const { progress } = await import('./progress');
  await importDeck(sample);
  const song = await installSong('останься');
  const id = song + ':stay';
  const event = await log.review(id, 3);
  await log.review(sample.cards[0].id, 3);
  await db.cardState.update(sample.cards[0].id, {scheduledDays:21});
  expect(await progress()).toEqual({[sample.id]:[0,1], [song]:[1,0]});
  await log.undo(event);
  expect(await progress()).toEqual({[sample.id]:[0,1]});
  await log.suspend(sample.cards[0].id);
  expect(await progress()).toEqual({});
});

it('отклоняет дубли песен и карточки без перевода', () => {
  const song = {id:'demo', title:'Demo', cards:[{id:'a', word:'stay', translation:'останься'}]};
  expect(() => songDecks([song, song])).toThrow();
  expect(() => songDecks([{...song, cards:[{id:'b',word:'stay'}]}])).toThrow();
});
