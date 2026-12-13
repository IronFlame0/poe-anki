import {db,getMeta} from './local';
import {enabledSongs} from '../course';

type Confirmation={owner:string;events:number;changed:number;read:number[];songs:string[]};

export async function progressStatus(uid?:string) {
  const [events,cards,owner,confirmed,settings]=await Promise.all([
    db.events.count(),db.cardState.count(),getMeta('cloudOwner',''),
    getMeta<Confirmation|null>('confirmedProgress',null),getMeta('settings',null),
  ]);
  const changed=Number(localStorage.getItem('poe:changed')||0);
  const read=JSON.parse(localStorage.getItem('challenge-poe:read')||'[]');
  const songs=enabledSongs();
  if(!events && !cards && !changed && !read.length && !songs.length && !settings && !owner) return 'empty';
  if(!owner || owner!==uid) return 'unbound';
  // The event journal is append-only, including undo operations.
  if(confirmed?.owner===uid && confirmed.events===events && confirmed.changed===changed &&
    JSON.stringify(confirmed.read)===JSON.stringify(read) &&
    JSON.stringify(confirmed.songs)===JSON.stringify(songs)) return 'saved';
  return 'pending';
}
