import { db } from './storage/local';
import type { CardState } from './types';

export function summarize(states: CardState[], ids: string[]) {
  const counts = new Map(ids.map(id => [id, [0, 0]]));
  for (const state of states) {
    if (state.suspended || !state.reps) continue;
    const deck = state.cardId.slice(0, state.cardId.lastIndexOf(':'));
    const pair = counts.get(deck);
    if (pair) pair[state.scheduledDays >= 21 ? 1 : 0]++;
  }
  return Object.fromEntries([...counts].filter(([,pair]) => pair[0] + pair[1]));
}

export async function progress() {
  const catalog = await db.meta.get('catalog');
  if (!catalog) return null;
  const states = await db.cardState.toArray();
  const cards = await db.cards.bulkGet(states.map(s => s.cardId));
  return summarize(states.filter((_,i) => cards[i]), catalog.value as string[]);
}
