import { db, deviceId } from './storage/local';
import { rebuildCard } from './scheduler';
import type { Rating, ReviewEvent } from './types';

async function append(e: Omit<ReviewEvent, 'id' | 'ts' | 'device'>): Promise<ReviewEvent> {
  const ev: ReviewEvent = { id: crypto.randomUUID(), ts: new Date().toISOString(), device: await deviceId(), ...e };
  await db.events.add(ev);
  await rebuildCard(ev.cardId);
  if(typeof window!=='undefined') window.dispatchEvent(new Event('memoria-changed'));
  return ev;
}

export const review = (cardId: string, rating: Rating, activeMs?:number, hintUsed=false) =>
  append({ cardId, type: 'review', rating, activeMs, hintUsed });
export const suspend = (cardId: string) => append({ cardId, type: 'suspend' });
export const unsuspend = (cardId: string) => append({ cardId, type: 'unsuspend' });
export const undo = (target: ReviewEvent) => append({ cardId: target.cardId, type: 'undo', ref: target.id });
