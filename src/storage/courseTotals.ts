import type { CardState, ReviewEvent } from '../types';
import { replayCard } from '../review';
import { effective } from '../scheduler';

export const isTravelEvent = (e: ReviewEvent) => e.cardId.startsWith('travel:');

export function eventStates(events: ReviewEvent[]) {
  const groups = new Map<string, ReviewEvent[]>();
  for (const e of events) {
    const group = groups.get(e.cardId) ?? [];
    group.push(e);
    groups.set(e.cardId, group);
  }
  return Array.from(groups, ([id, group])=>replayCard(id, effective(group)));
}

export function totals(states: CardState[], [learning, learned]:number[] = [0,0]) {
  for (const state of states) {
    if (state.suspended || (state.reps && state.scheduledDays >= 21)) learned++;
    else if (state.reps) learning++;
  }
  return {learning, learned};
}
