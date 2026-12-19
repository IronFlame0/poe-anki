import Dexie from 'dexie';
import { replayCard } from '../review';
import type { Rating, ReviewEvent } from '../types';

const db = new Dexie('memoria-travel');
db.version(1).stores({ histories: 'id' });
const histories = db.table<{id:string, events: ReviewEvent[]}, string>('histories');

export async function readStates() {
  return (await histories.toArray()).map(row => replayCard(row.id, row.events));
}

export function rate(id: string, rating: Rating) {
  return db.transaction('rw', histories, async () => {
    const row = await histories.get(id) ?? {id, events: []};
    row.events.push({id: String(row.events.length), cardId:id, device:'local',
      type:'review', ts:new Date().toISOString(), rating});
    await histories.put(row);
    return replayCard(id, row.events);
  });
}
