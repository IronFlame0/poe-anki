import { createEmptyCard, fsrs, type Card as FsrsCard, type Grade } from 'ts-fsrs';
import { db, getSettings } from './storage/local';
import type { CardState, ReviewEvent, StoredCard } from './types';

const f = fsrs();

const toState = (cardId: string, c: FsrsCard, extra: Partial<CardState>): CardState => ({
  cardId,
  state: c.state as number,
  due: c.due.toISOString(),
  stability: c.stability,
  difficulty: c.difficulty,
  scheduledDays: c.scheduled_days,
  learningSteps: c.learning_steps,
  reps: c.reps,
  lapses: c.lapses,
  lastReview: c.last_review?.toISOString(),
  suspended: false,
  ...extra,
});

/** Прогон событий одной карточки через FSRS. events — уже без отменённых. */
function replayCard(cardId: string, events: ReviewEvent[]): CardState {
  let card = createEmptyCard(new Date(0));
  let suspended = false;
  let firstReview: string | undefined;
  for (const e of events) {
    if (e.type === 'suspend') suspended = true;
    else if (e.type === 'unsuspend') suspended = false;
    else if (e.type === 'review' && e.rating) {
      const now = new Date(e.ts);
      if (card.reps === 0) card = createEmptyCard(now);
      card = f.next(card, now, e.rating as Grade).card;
      firstReview ??= e.ts;
    }
  }
  return toState(cardId, card, { suspended, firstReview });
}

/** События без отменённых (undo и то, на что он ссылается), по времени. */
function effective(events: ReviewEvent[]): ReviewEvent[] {
  const undone = new Set(events.filter(e => e.type === 'undo' && e.ref).map(e => e.ref!));
  return events
    .filter(e => e.type !== 'undo' && !undone.has(e.id))
    .sort((a, b) => a.ts.localeCompare(b.ts) || a.id.localeCompare(b.id));
}

/** Пересчитать кэш одной карточки. */
export async function rebuildCard(cardId: string): Promise<CardState> {
  const all = await db.events.where('cardId').equals(cardId).toArray();
  // undo лежит с тем же cardId, поэтому хватает событий этой карточки
  const st = replayCard(cardId, effective(all));
  if (all.length) await db.cardState.put(st);
  else await db.cardState.delete(cardId);
  return st;
}

/** Пересчитать кэш целиком (после импорта бэкапа и т.п.). */
export async function rebuildAll(): Promise<void> {
  const all = await db.events.toArray();
  const byCard = new Map<string, ReviewEvent[]>();
  for (const e of all) (byCard.get(e.cardId) ?? byCard.set(e.cardId, []).get(e.cardId)!).push(e);
  const states = [...byCard].map(([id, evs]) => replayCard(id, effective(evs)));
  await db.transaction('rw', db.cardState, async () => {
    await db.cardState.clear();
    await db.cardState.bulkPut(states);
  });
}

const startOfDay = (d = new Date()) => { const x = new Date(d); x.setHours(4, 0, 0, 0); if (d < x) x.setDate(x.getDate() - 1); return x; };

export interface Today {
  due: CardState[];
  newCards: StoredCard[];
  newLeft: number;
  newDoneToday: number;
  /** ближайшая карточка в обучении, если на сейчас ничего нет */
  nextLearningAt?: string;
}

/** Что показывать сейчас. День начинается в 4 утра, как в Anki. */
export async function today(now = new Date()): Promise<Today> {
  const { newPerDay } = await getSettings();
  const states = await db.cardState.toArray();
  const dayStart = startOfDay(now).toISOString();
  const nowIso = now.toISOString();
  const active = states.filter(s => !s.suspended && s.reps > 0);
  const due = active.filter(s => s.due <= nowIso).sort((a, b) => a.due.localeCompare(b.due));
  const newDoneToday = active.filter(s => s.firstReview && s.firstReview >= dayStart).length;
  const newLeft = Math.max(0, newPerDay - newDoneToday);

  // «не новые»: уже оценённые или приостановленные
  const known = new Set(states.filter(s => s.reps > 0 || s.suspended).map(s => s.cardId));
  const decks = await db.decks.orderBy('order').toArray();
  const newCards: StoredCard[] = [];
  for (const d of decks) {
    if (newCards.length >= newLeft) break;
    const cards = await db.cards.where('[deckId+ord]').between([d.id, -Infinity], [d.id, Infinity]).toArray();
    for (const c of cards) {
      if (newCards.length >= newLeft) break;
      if (!known.has(c.id)) newCards.push(c);
    }
  }
  const learning = active.filter(s => (s.state === 1 || s.state === 3) && s.due > nowIso).sort((a, b) => a.due.localeCompare(b.due));
  return { due, newCards, newLeft, newDoneToday, nextLearningAt: learning[0]?.due };
}

/** Следующая карточка: сперва к повторению, потом новые; если пусто — карточка в обучении в пределах 20 минут. */
export async function nextCard(now = new Date()): Promise<StoredCard | undefined> {
  const t = await today(now);
  const id = t.due[0]?.cardId;
  if (id) return db.cards.get(id);
  if (t.newCards[0]) return t.newCards[0];
  if (t.nextLearningAt && new Date(t.nextLearningAt).getTime() - now.getTime() < 20 * 60_000) {
    const s = (await db.cardState.where('due').equals(t.nextLearningAt).first());
    if (s) return db.cards.get(s.cardId);
  }
  return undefined;
}

/** Подписи интервалов на кнопках оценки. */
export async function previewIntervals(cardId: string, now = new Date()): Promise<Record<number, string>> {
  const st = await db.cardState.get(cardId);
  const card: FsrsCard = st && st.reps > 0
    ? { due: new Date(st.due), stability: st.stability, difficulty: st.difficulty, scheduled_days: st.scheduledDays,
        learning_steps: st.learningSteps, reps: st.reps, lapses: st.lapses, state: st.state as FsrsCard['state'],
        last_review: st.lastReview ? new Date(st.lastReview) : undefined }
    : createEmptyCard(now);
  const out: Record<number, string> = {};
  for (const g of [1, 2, 3, 4] as Grade[]) out[g] = fmtInterval(f.next(card, now, g).card.due.getTime() - now.getTime());
  return out;
}

export function fmtInterval(ms: number): string {
  const m = Math.round(ms / 60_000);
  if (m < 60) return `${Math.max(1, m)} мин`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} ч`;
  const d = Math.round(h / 24);
  if (d < 31) return `${d} дн`;
  const mo = Math.round(d / 30);
  return mo < 12 ? `${mo} мес` : `${(d / 365).toFixed(1)} г`;
}
