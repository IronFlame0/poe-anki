import { db } from './local';
import { rebuildAll, rebuildCard } from '../scheduler';
import type { ReviewEvent } from '../types';

export function validEvent(e: ReviewEvent) {
  return e && typeof e.id === 'string' && typeof e.cardId === 'string' && typeof e.device === 'string' &&
    (e.hintUsed===undefined || typeof e.hintUsed==='boolean') &&
    typeof e.ts === 'string' && Number.isFinite(Date.parse(e.ts)) &&
    ((e.type === 'review' && [1,2,3,4].includes(e.rating!)) || (e.type === 'undo' && typeof e.ref === 'string') ||
    e.type === 'suspend' || e.type === 'unsuspend');
}

export async function mergeEvents(events: ReviewEvent[]) {
  if (!Array.isArray(events) || !events.every(validEvent)) throw Error('Повреждён журнал повторений');
  await db.transaction('rw', db.events, db.cardState, async () => {
    const unique = [...new Map(events.map(e => [e.id, e])).values()];
    const existing = await db.events.bulkGet(unique.map(e => e.id));
    const added = unique.filter((_,i) => !existing[i]);
    await db.events.bulkAdd(added);
    const changed = new Set(added.map(e => e.cardId));
    if (changed.size > 100) await rebuildAll();
    else for (const id of changed) await rebuildCard(id);
  });
}
