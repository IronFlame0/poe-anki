import { createEmptyCard, fsrs, type Card as FsrsCard, type Grade } from 'ts-fsrs';
import type { CardState, ReviewEvent } from './types';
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
export function replayCard(cardId: string, events: ReviewEvent[]): CardState {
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

export const startOfDay = (d = new Date()) => { const x = new Date(d); x.setHours(4, 0, 0, 0); if (d < x) x.setDate(x.getDate() - 1); return x; };

export function nextDay(now: Date) {
  const d = startOfDay(now);
  d.setDate(d.getDate() + 1);
  return d;
}

export const MAX_NEW = 30;
export function extraSize(limit:number, repeats:number) {
  return Math.max(0,Math.min(Math.floor(limit/3), MAX_NEW-limit, repeats<=20 ? 5 : repeats<=35 ? 3 : 0));
}

export function intervals(st:CardState|undefined,now:Date) {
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

export function reviewQueue(states:CardState[],now:Date) {
  const dayStart=startOfDay(now).toISOString();
  const dayEnd=nextDay(now).toISOString();
  const nowIso = now.toISOString();
  const active = states.filter(s => !s.suspended && s.reps > 0);
  const isLearning = (s: CardState) => s.state === 1 || s.state === 3;
  const due = active.filter(s => s.due <= nowIso || (s.state === 2 && s.due < dayEnd)).sort((a, b) => a.due.localeCompare(b.due));
  const newDoneToday = active.filter(s => s.firstReview && s.firstReview >= dayStart && s.firstReview <= nowIso).length;
  const learningAhead = active.filter(s => isLearning(s) && s.due > nowIso && s.due < dayEnd).sort((a, b) => a.due.localeCompare(b.due));
  const dueLearning = due.filter(isLearning).length;
  return {due,learningAhead,dueLearning,dueReview:due.length-dueLearning,newDoneToday};
}

export function pickNext(due:CardState[],learningAhead:CardState[],fresh?:string,last?:string) {
  const first=due.find(s=>s.cardId!==last) ?? due[0];
  if(first && first.cardId!==last) return first.cardId;
  return fresh ?? (learningAhead.find(s=>s.cardId!==last) ?? learningAhead[0] ?? first)?.cardId;
}
