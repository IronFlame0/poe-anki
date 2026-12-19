import { reviewQueue, startOfDay } from '../review';
import type { CardState } from '../types';
import { phrases } from './phrases';

export const paces = [5, 8, 10, 15];
export function travelPlan(states: CardState[], now = new Date(), pace = 8) {
  const known = new Map(states.map(s => [s.cardId, s]));
  const { due, learningAhead, newDoneToday } = reviewQueue(states, now);
  const fresh = phrases.filter(p => !known.has(p.id)).slice(0, Math.max(0, pace - newDoneToday));
  const queue = [...due.map(s => s.cardId), ...fresh.map(p => p.id)];
  const today = startOfDay(now).toISOString();
  return {
    queue, fresh: fresh.length, repeats: due.length,
    done: states.filter(s => s.lastReview && s.lastReview >= today).length,
    next: learningAhead[0]?.due,
  };
}
