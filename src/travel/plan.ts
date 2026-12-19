import { workload } from '../load';
import { pickNext, reviewQueue, startOfDay } from '../review';
import { DEFAULT_SETTINGS, type Settings } from '../storage/local';
import type { CardState } from '../types';
import { phrases } from './phrases';

export function travelPlan(states: CardState[], now = new Date(), settings:Settings = DEFAULT_SETTINGS, last?:string) {
  const known = new Set(states.filter(s=>s.reps || s.suspended).map(s=>s.cardId));
  const load = settings.speed === undefined ? undefined : workload(states,now,settings.speed);
  const {due,learningAhead,newDoneToday} = load?.queue ?? reviewQueue(states,now);
  const limit = load?.limit ?? (settings.from && settings.from > now.toISOString()
    ? settings.previous ?? settings.newPerDay : settings.newPerDay);
  const fresh = phrases.filter(p => !known.has(p.id)).slice(0, Math.max(0, limit - newDoneToday));
  const today = startOfDay(now).toISOString();
  return {
    load, next:pickNext(due,learningAhead,fresh[0]?.id,last),
    queue:[...due.map(s=>s.cardId), ...fresh.map(p=>p.id), ...learningAhead.map(s=>s.cardId)],
    fresh:fresh.length, repeats:due.length + learningAhead.length,
    done:states.filter(s=>s.lastReview && s.lastReview>=today).length,
  };
}
