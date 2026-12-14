import { createEmptyCard, fsrs, type Card as FsrsCard, type Grade } from 'ts-fsrs';
import { canonical, aliases, enabledSongs, plan, type Tracks } from './course';
import { MAX_NEW, db, getMeta, getSettings, saveSettings } from './storage/local';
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
  cardId = canonical(cardId);
  const all = await db.events.where('cardId').anyOf([cardId, ...(aliases.get(cardId) ?? [])]).toArray();
  const st = replayCard(cardId, effective(all));
  if (all.length) await db.cardState.put(st);
  else await db.cardState.delete(cardId);
  return st;
}

/** Пересчитать кэш целиком (после импорта бэкапа и т.п.). */
export async function rebuildAll(): Promise<void> {
  const all = await db.events.toArray();
  const byCard = new Map<string, ReviewEvent[]>();
  for (const e of all) {
    const id = canonical(e.cardId);
    if (!byCard.has(id)) byCard.set(id, []);
    byCard.get(id)!.push(e);
  }
  const states = [...byCard].map(([id, evs]) => replayCard(id, effective(evs)));
  await db.transaction('rw', db.cardState, async () => {
    await db.cardState.clear();
    await db.cardState.bulkPut(states);
  });
}

const startOfDay = (d = new Date()) => { const x = new Date(d); x.setHours(4, 0, 0, 0); if (d < x) x.setDate(x.getDate() - 1); return x; };

function nextDay(now: Date) {
  const d = startOfDay(now);
  d.setDate(d.getDate() + 1);
  return d;
}

export async function pace(now = new Date()) {
  const s = await getSettings();
  return s.from && s.from > now.toISOString() ? s.previous ?? s.newPerDay : s.newPerDay;
}

export async function changePace(value: number, now = new Date()) {
  const previous = await pace(now);
  await saveSettings({ newPerDay: value, previous, from: nextDay(now).toISOString(), extra:(await getSettings()).extra });
  preferencesChanged();
}

function preferencesChanged() {
  if (typeof localStorage !== 'undefined') localStorage.setItem('poe:changed', String(Date.now()));
  if(typeof window!=='undefined') window.dispatchEvent(new Event('memoria-changed'));

}

async function activeStates(catalog: string[] | null) {
  const states = await db.cardState.toArray();
  const cards = await db.cards.bulkGet(states.map(s => s.cardId));
  return states.filter((_,i) => cards[i] && (!catalog || catalog.includes(cards[i]!.deckId)));
}

export async function tomorrowPlan(now = new Date()) {
  const start = nextDay(now);
  const t = await today(start);
  const states = await activeStates(await getMeta<string[] | null>('catalog', null));
  const reviews = states.filter(s => !s.suspended && s.reps && s.due < nextDay(start).toISOString())
    .sort((a,b) => a.due.localeCompare(b.due));
  return { fresh: t.newCards, repeat: (await db.cards.bulkGet(reviews.map(s => s.cardId))).filter((x): x is StoredCard => !!x), limit: t.limit };
}

export interface Today {
  /** к показу сейчас (due <= now): повторы и карточки в обучении */
  due: CardState[];
  source?: string;
  counts?: number[];
  percent?: number;
  limit: number;
  newCards: StoredCard[];
  newLeft: number;
  newDoneToday: number;
  /** карточки в обучении (learning/relearning), чей срок ещё не наступил, но сегодня; по возрастанию due */
  learningAhead: CardState[];
  /** сколько из due — в обучении, сколько — обычные повторы */
  dueLearning: number;
  dueReview: number;
}

/** Что показывать сейчас. День начинается в 4 утра, как в Anki. */
export async function today(now = new Date()): Promise<Today> {
  const newPerDay = await pace(now);
  // состояния карточек, которых больше нет в колодах (удалённый пример), в очередь не берём
  const catalog = await getMeta<string[] | null>('catalog', null);
  const states = await activeStates(catalog);
  const dayStart = startOfDay(now).toISOString();
  const nowIso = now.toISOString();
  const active = states.filter(s => !s.suspended && s.reps > 0);
  const isLearning = (s: CardState) => s.state === 1 || s.state === 3;
  const due = active.filter(s => s.due <= nowIso).sort((a, b) => a.due.localeCompare(b.due));
  const newDoneToday = active.filter(s => s.firstReview && s.firstReview >= dayStart).length;
  let newLeft = Math.max(0, newPerDay - newDoneToday);

  // «не новые»: уже оценённые или приостановленные
  const known = new Set(states.filter(s => s.reps > 0 || s.suspended).map(s => s.cardId));
  const tracks = await getMeta<Tracks | null>('tracks', null);
  const date = startOfDay(now);
  const serial = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
  const mix = tracks && plan(states, tracks, enabledSongs(), newDoneToday, newPerDay, serial);
  const newCards: StoredCard[] = [];
  if (mix) {
    for (const card of await db.cards.bulkGet(mix.ids)) {
      if (card) newCards.push(card);
    }
  } else {
    for (const d of await db.decks.orderBy('order').toArray()) {
      if (newCards.length >= newLeft) break;
      const cards = await db.cards.where('[deckId+ord]').between([d.id, -Infinity], [d.id, Infinity]).toArray();
      for (const c of cards) {
        if (newCards.length >= newLeft) break;
        if (!known.has(c.id)) newCards.push(c);
      }
    }
  }
  const extra = (await getSettings()).extra;
  const hasExtra = extra?.day === dayStart;
  if (hasExtra) {
    const remaining = [...new Set(extra.ids.map(canonical))].filter(id=>!known.has(id));
    const slots = Math.max(0, Math.min(MAX_NEW-newDoneToday, newPerDay+extra.ids.length-newDoneToday));
    const cards = await db.cards.bulkGet(remaining.slice(0,slots));
    newCards.splice(0,newCards.length,...cards.filter((c):c is StoredCard=>!!c));
    newLeft = newCards.length;
  }
  const dayEnd = nextDay(now).toISOString();
  const learningAhead = active.filter(s => isLearning(s) && s.due > nowIso && s.due < dayEnd).sort((a, b) => a.due.localeCompare(b.due));
  const dueLearning = due.filter(isLearning).length;
  return { source: mix?.current?.title, counts: hasExtra ? undefined : mix?.counts, percent: mix?.percent, limit: newPerDay, due, newCards, newLeft, newDoneToday, learningAhead, dueLearning, dueReview: due.length - dueLearning };
}

export function extraSize(limit:number, repeats:number) {
  return Math.max(0,Math.min(Math.floor(limit/3), MAX_NEW-limit, repeats<=20 ? 5 : repeats<=35 ? 3 : 0));
}

export async function secondRound(now=new Date()) {
  const [t,settings,plan] = await Promise.all([today(now),getSettings(),tomorrowPlan(now)]);
  const day = startOfDay(now).toISOString();
  const complete = !t.due.length && !t.learningAhead.length && t.newDoneToday===t.limit;
  const size = complete && settings.extra?.day!==day ? extraSize(t.limit,plan.repeat.length) : 0;
  const practice = (await activeStates(await getMeta<string[]|null>('catalog',null)))
    .filter(s=>!s.suspended && s.lastReview && s.lastReview>=day && s.lastReview<=now.toISOString())
    .sort((a,b)=>a.lastReview!.localeCompare(b.lastReview!));
  const cards = await db.cards.bulkGet(practice.map(s=>s.cardId));
  return {day,plan,extra:plan.fresh.slice(0,size),practice:cards.filter((c):c is StoredCard=>!!c)};
}

export async function startExtra(now=new Date()) {
  const {day,extra} = await secondRound(now);
  if (!extra.length) return false;
  const started = await db.transaction('rw',db.meta,async()=>{
    const settings = await getSettings();
    if (settings.extra?.day===day) return false;
    await saveSettings({...settings,extra:{day,ids:extra.map(c=>c.id)}});
    return true;
  });
  if (started) preferencesChanged();
  return started;
}

export interface Next { card?: StoredCard }

/**
 * Следующая карточка: сперва те, чей срок наступил, потом новые, потом — сразу, без ожидания —
 * карточки в обучении со сроком до конца дня (занимаемся раз в день, ждать минуты незачем).
 * Только что оценённая карточка подряд не повторяется, если есть другая; если осталась одна — показывается снова.
 * Ничего не вернулось — на сегодня всё.
 */
export async function nextCard(opts: { now?: Date; justAnswered?: string } = {}): Promise<Next> {
  const now = opts.now ?? new Date();
  const t = await today(now);
  const due = t.due.find(s => s.cardId !== opts.justAnswered) ?? t.due[0];
  const pickDue = due && (due.cardId !== opts.justAnswered || (!t.newCards[0] && !t.learningAhead.length));
  if (pickDue) return { card: await db.cards.get(due.cardId) };
  if (t.newCards[0]) return { card: t.newCards[0] };
  const ahead = t.learningAhead.find(s => s.cardId !== opts.justAnswered) ?? t.learningAhead[0] ?? (due && t.due[0]);
  if (ahead) return { card: await db.cards.get(ahead.cardId) };
  return {};
}

/** Сводка дня для экрана «Готово». */
export async function daySummary(now = new Date()) {
  const dayStart = startOfDay(now);
  const tomorrowEnd = nextDay(nextDay(now)).toISOString();
  const events = await db.events.where('ts').aboveOrEqual(dayStart.toISOString()).toArray();
  const undone = new Set(events.filter(e => e.type === 'undo' && e.ref).map(e => e.ref!));
  const reviews = events.filter(e => e.type === 'review' && !undone.has(e.id));
  const t = await today(now);
  const states = await activeStates(await getMeta<string[] | null>('catalog', null));
  const tomorrow = states.filter(s => !s.suspended && s.reps > 0 && s.due < tomorrowEnd && s.due >= nextDay(now).toISOString()).length;
  return { newCards: t.newDoneToday, reviews: reviews.length, again: reviews.filter(e => e.rating === 1).length, tomorrow };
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
