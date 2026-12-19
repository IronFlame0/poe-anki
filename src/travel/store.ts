import { db, getSettings } from '../storage/local';
import { byId } from './phrases';
import * as log from '../log';

export async function readStates() {
  return (await db.cardState.toArray()).filter(s=>byId.has(s.cardId) && (s.reps || s.suspended));
}

export async function snapshot() {
  const [states,settings] = await Promise.all([readStates(),getSettings()]);
  return {states,settings};
}

export const rate = log.review;
export const known = log.suspend;
export const undo = log.undo;
