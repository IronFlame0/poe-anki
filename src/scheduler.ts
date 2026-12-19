import { changeKey } from './mode';
import { workload,validSpeed,target } from './load';
import { intervals, nextDay, pickNext, replayCard, reviewQueue, startOfDay, extraSize } from './review';
export { extraSize, fmtInterval } from './review';
import { canonical, aliases, enabledSongs, plan, type Tracks } from './course';
import { MAX_NEW, db, getMeta, getSettings, saveSettings } from './storage/local';
import type { CardState, ReviewEvent, StoredCard } from './types';

/** События без отменённых (undo и то, на что он ссылается), по времени. */
export function effective(events: ReviewEvent[]): ReviewEvent[] {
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

export async function pace(now = new Date()) {
  const s = await getSettings();
  return s.from && s.from > now.toISOString() ? s.previous ?? s.newPerDay : s.newPerDay;
}

export async function changePace(value: number, now = new Date()) {
  const previous = await pace(now);
  await saveSettings({ ...await getSettings(), newPerDay: value, previous, from: nextDay(now).toISOString() });
  preferencesChanged();
}

export async function setSpeed(speed?:number){
  if(speed!==undefined && !validSpeed(speed)) throw Error('Недопустимая скорость');
  await db.transaction('rw',db.meta,async()=>{
    const s=await getSettings();
    if(speed===undefined && s.speed===undefined) return;
    s.newPerDay=Math.min(MAX_NEW,target(speed??s.speed!));
    delete s.previous;
    delete s.from;
    if(speed===undefined) delete s.speed;
    else s.speed=speed;
    await saveSettings(s);
  });
  preferencesChanged();
}

function preferencesChanged() {
  if (typeof localStorage !== 'undefined') localStorage.setItem(changeKey, String(Date.now()));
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
  const reviews = [...t.due,...t.learningAhead];
  return { fresh: t.newCards, repeat: (await db.cards.bulkGet(reviews.map(s => s.cardId))).filter((x): x is StoredCard => !!x), limit: t.limit };
}

export interface Today {
  load?:ReturnType<typeof workload>;
  /** к показу в текущий учебный день: повторы и карточки в обучении */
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
export async function today(now = new Date(), previewSize?:number): Promise<Today> {
  const settings=await getSettings();
  // состояния карточек, которых больше нет в колодах (удалённый пример), в очередь не берём
  const catalog = await getMeta<string[] | null>('catalog', null);
  const states = await activeStates(catalog);
  const dayStart = startOfDay(now).toISOString();
  const load=settings.speed===undefined ? undefined : workload(states,now,settings.speed);
  const newPerDay=previewSize ?? load?.limit ?? await pace(now);
  const queue=load?.queue ?? reviewQueue(states,now);
  const {newDoneToday}=queue;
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
  const extra = settings.extra;
  const hasExtra = extra?.day === dayStart && !!extra.dynamic===!!load;
  if (hasExtra) {
    const remaining = [...new Set(extra.ids.map(canonical))].filter(id=>!known.has(id));
    const slots = Math.max(0,load ? (load.speed ? load.ceiling-newDoneToday : 0)
      : Math.min(MAX_NEW-newDoneToday, newPerDay+Math.min(5,extra.ids.length)-newDoneToday));
    const cards = await db.cards.bulkGet(remaining.slice(0,slots));
    newCards.splice(0,newCards.length,...cards.filter((c):c is StoredCard=>!!c));
    newLeft = newCards.length;
  }
  return { load, source: mix?.current?.title, counts: hasExtra ? undefined : mix?.counts, percent: mix?.percent, limit: newPerDay, newCards, newLeft, ...queue };
}


export async function secondRound(now=new Date()) {
  const [t,settings,plan] = await Promise.all([today(now),getSettings(),tomorrowPlan(now)]);
  const day = startOfDay(now).toISOString();
  const complete = !t.due.length && !t.learningAhead.length && t.newDoneToday===t.limit;
  const load=t.load;
  const available=complete && settings.extra?.day!==day;
  const size=available ? (load ? (load.speed ? load.ceiling-t.newDoneToday : 0) : extraSize(t.limit,plan.repeat.length)) : 0;
  const warning=!!load && load.speed>0 && load.ceiling<=t.newDoneToday && load.peak>=load.old && load.ceiling<60;
  // Use tomorrow's source order, even when today's available bonus exceeds the daily speed.
  const candidates=load && size>0 ? (await today(nextDay(now),size)).newCards : plan.fresh;
  const practice = (await activeStates(await getMeta<string[]|null>('catalog',null)))
    .filter(s=>!s.suspended && s.lastReview && s.lastReview>=day && s.lastReview<=now.toISOString())
    .sort((a,b)=>a.lastReview!.localeCompare(b.lastReview!));
  const cards = await db.cards.bulkGet(practice.map(s=>s.cardId));
  return {day,plan,load,warning,extra:candidates.slice(0,Math.max(0,size)),practice:cards.filter((c):c is StoredCard=>!!c)};
}

export async function startExtra(now=new Date()) {
  const {day,extra,load} = await secondRound(now);
  if (!extra.length) return false;
  const started = await db.transaction('rw',db.meta,async()=>{
    const settings = await getSettings();
    if (settings.extra?.day===day) return false;
    await saveSettings({...settings,extra:{day,...(load?{dynamic:true}:{}),ids:extra.map(c=>c.id)}});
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
  const id=pickNext(t.due,t.learningAhead,t.newCards[0]?.id,opts.justAnswered);
  return id ? { card: id===t.newCards[0]?.id ? t.newCards[0] : await db.cards.get(id) } : {};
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
  const activeMs=reviews.reduce((sum,e)=>sum+(typeof e.activeMs==='number' && Number.isFinite(e.activeMs) && e.activeMs>0 ? e.activeMs : 0),0);
  return { activeMs, newCards: t.newDoneToday, reviews: reviews.length, again: reviews.filter(e => e.rating === 1).length, tomorrow };
}

/** Подписи интервалов на кнопках оценки. */
export async function previewIntervals(cardId: string, now = new Date()): Promise<Record<number, string>> {
  const st = await db.cardState.get(cardId);
  return intervals(st,now);
}
