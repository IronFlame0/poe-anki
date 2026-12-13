import { enabledSongs, songKey } from '../course';
import { db, getSettings, saveSettings, setMeta, type Settings } from './local';
import { mergeEvents, validEvent } from './events';
import { progress } from '../progress';
import type { ReviewEvent } from '../types';

export const peerKey = 'challenge-poe:peer:3';
const readKey = 'challenge-poe:read';
const limit = 32 * 1024 * 1024;
export const textLimit = 12000;
export interface Archive {
  version: 1; time: number; events: ReviewEvent[]; settings: Settings;
  read: number[]; songs: string[];
}
export type Summary = {version:3; time:number; read:number[]; counts:Record<string,number[]>};
const read = ():number[] => JSON.parse(localStorage.getItem(readKey) || '[]');
const validRead = (x:number[]) => Array.isArray(x) && x.length<=67 && x.every(n=>Number.isInteger(n)&&n>=1&&n<=67);
const timeOK = (n:number) => Number.isSafeInteger(n) && n>0 && n<=Date.now()+86400000;
const countOK = (n:number) => Number.isInteger(n) && n>=0 && n<=200;
export const snapshot = async ():Promise<Archive> => ({
  version:1,time:Date.now(),events:await db.events.toArray(),settings:await getSettings(),read:read(),songs:enabledSongs(),
});
const invalid = () => Error('Повреждённый или неподходящий код переноса.');
const checksum = async (data:Uint8Array<ArrayBuffer>) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),x=>x.toString(16).padStart(2,'0')).join('');
export async function encode(data:Archive) {
  const raw = new Blob([JSON.stringify(data)]);
  if (raw.size>limit) throw Error('Слишком большая история. Используй синхронизацию профиля.');
  const stream = raw.stream().pipeThrough(new CompressionStream('gzip'));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  let payload = '';
  for (let i=0;i<bytes.length;i+=24576) payload+=btoa(String.fromCharCode(...bytes.subarray(i,i+24576)));
  return 'MEM1.' + await checksum(bytes) + '.' + payload;
}
export async function decode(input:string):Promise<Archive> {
  if (input.length>limit*1.5) throw invalid();
  const parts = input.replace(/\s/g,'').split('.');
  if (parts.length!==3 || parts[0]!=='MEM1') throw invalid();
  const bytes = Uint8Array.from(atob(parts[2]),c=>c.charCodeAt(0));
  if (await checksum(bytes)!==parts[1]) throw invalid();
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  const decoder = new TextDecoder('utf-8',{fatal:true});
  let size=0, json='';
  while (true) {
    const {value,done} = await reader.read();
    if (done) break;
    size+=value.byteLength;
    if (size>limit) { await reader.cancel(); throw invalid(); }
    json+=decoder.decode(value,{stream:true});
  }
  const a:Archive = JSON.parse(json+decoder.decode());
  if (a?.version!==1 || !timeOK(a.time) || !validRead(a.read) ||
      !countOK(a.settings?.newPerDay) || (a.settings.previous!==undefined && !countOK(a.settings.previous)) ||
      (a.settings.from!==undefined && (typeof a.settings.from!=='string' || !Number.isFinite(Date.parse(a.settings.from)))) ||
      !Array.isArray(a.songs) || !a.songs.every(s=>typeof s==='string' && /^song:[a-z0-9-]+$/.test(s)) ||
      !Array.isArray(a.events) || !a.events.every(e=>validEvent(e) && e.id && e.cardId && e.device && timeOK(Date.parse(e.ts)))) throw invalid();
  return a;
}
export async function restore(a:Archive, includePreferences:boolean) {
  const before = await snapshot();
  const books = [...new Set([...before.read,...a.read])];
  const songs = includePreferences ? a.songs : before.songs;
  await db.transaction('rw', db.events, db.cardState, db.meta, async () => {
    await setMeta('beforeTransfer',before);
    await mergeEvents(a.events);
    if (includePreferences) await saveSettings(a.settings);
  });
  localStorage.setItem(readKey,JSON.stringify(books));
  localStorage.setItem(songKey,JSON.stringify(songs));
  if (includePreferences || books.length !== before.read.length) localStorage.setItem('poe:changed',String(Date.now()));
  window.dispatchEvent(new Event('memoria-changed'));
  return (await db.events.count()) - before.events.length;
}
export async function summary(): Promise<Summary> {
  const counts = await progress();
  if (!counts) throw Error('Сначала открой вкладку «Сегодня».');
  return {version:3,time:Date.now(),counts,read:read()};
}
export function shareLink(data:Summary) {
  return location.origin+'/share/challenge-poe/#progress='+btoa(JSON.stringify(data))
    .replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
}
export function parsePartner(url:string):Summary {
  const hash = new URL(url.trim()).hash;
  if (!hash.startsWith('#progress=') || hash.length>100000) throw invalid();
  const s:Summary=JSON.parse(atob(hash.slice(10).replaceAll('-','+').replaceAll('_','/')));
  if (s?.version!==3 || !timeOK(s.time) || !validRead(s.read) || !s.counts || typeof s.counts!=='object' || Array.isArray(s.counts) ||
    !Object.entries(s.counts).every(([key,v])=>/^(all|base|eta|b[0-9]+|song:[a-z0-9-]+)$/.test(key) &&
      Array.isArray(v)&&v.length===3&&v.every(n=>Number.isInteger(n)&&n>=0&&n<100000))) throw invalid();
  return s;
}
