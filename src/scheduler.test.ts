import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db, saveSettings } from './storage/local';
import { importDeck } from './import';
import { fmtInterval, nextCard, previewIntervals, today } from './scheduler';
import * as log from './log';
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
    it(`${name} подряд: та же карточка не возвращается сразу`, async () => {
      await importDeck(sample);
      const shown: string[] = [];
      let last: string | undefined;
      for (let i = 0; i < 40; i++) {
        const { n, id } = await rateNext(r, last);
        if (!id) { expect(n.waitUntil).toBeTruthy(); break; }
        if (last) expect(id).not.toBe(last);
        shown.push(id);
        last = id;
      }
      // Hard: все 15 новых проходят по очереди. Again: через минуту карточка снова «к показу» и идёт раньше новых, как в Anki.
      if (r === 2) expect(new Set(shown.slice(0, 15)).size).toBe(15);
      else expect(new Set(shown).size).toBeGreaterThan(5);
      expect(shown[0]).toBe('tell-tale-heart:vex');
    });
  }

  it('единственная карточка после Hard ждёт срока, а не показывается снова', async () => {
    await importDeck({ id: 'one', title: 'One', cards: [sample.cards[0]] });
    const { id } = await rateNext(2);
    const n = await nextCard({ justAnswered: id });
    expect(n.card).toBeUndefined();
    const waitMs = new Date(n.waitUntil!).getTime() - Date.now();
    expect(waitMs).toBeGreaterThan(60_000);
    advance(waitMs + 1000);
    expect((await nextCard({ justAnswered: id })).card?.id).toBe(id);
  });

  it('лимит новых в день соблюдается, повторы идут сверх лимита', async () => {
    await saveSettings({ newPerDay: 3 });
    await importDeck(sample);
    let last: string | undefined;
    for (let i = 0; i < 3; i++) last = (await rateNext(3, last)).id;
    const t = await today();
    expect(t.newCards).toHaveLength(0);
    expect(t.newDoneToday).toBe(3);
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
