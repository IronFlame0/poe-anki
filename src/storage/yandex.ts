import { db, deviceId, getMeta, setMeta, getSettings, type Settings } from './local';
import { rebuildAll, rebuildCard } from '../scheduler';
import type { ReviewEvent } from '../types';
import { songKey } from '../course';

const api = 'https://cloud-api.yandex.net/v1/disk';
const tokenKey = 'poe.disk.session';
const stateKey = 'poe.disk.state';
const readKey = 'challenge-poe:read';
const namePattern = /^poe-v1-(desktop|android|iphone|ipad)-[a-f0-9]{6}\.json$/;
export const connected = () => !!sessionStorage.getItem(tokenKey);
export const disconnect = () => sessionStorage.removeItem(tokenKey);

export function login(clientId: string) {
  if (!/^[A-Za-z0-9_-]{10,100}$/.test(clientId)) throw Error('Проверьте Client ID приложения');
  localStorage.setItem('poe.disk.client', clientId);
  const state = crypto.randomUUID();
  sessionStorage.setItem(stateKey, state);
  const params = new URLSearchParams({ response_type:'token', client_id:clientId, state,
    redirect_uri:new URL(import.meta.env.BASE_URL + 'spike/', location.origin).href });
  location.assign('https://oauth.yandex.ru/authorize?' + params);
}

type Snapshot = {
  version: 1; uid: string; device: string; events: ReviewEvent[];
  settings: Settings; changed: number; songs: string[]; read: number[];
};

export function validEvent(e: ReviewEvent) {
  return e && typeof e.id === 'string' && typeof e.cardId === 'string' && typeof e.device === 'string' &&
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

async function request(url: string, options: RequestInit = {}) {
  const res = await fetch(url, { ...options, signal: AbortSignal.timeout(30000), cache:'no-store' });
  if (!res.ok) {
    if (res.status === 401) disconnect();
    throw Error('Яндекс Диск · HTTP ' + res.status);
  }
  return res;
}

async function metadata(path: string) {
  const token = sessionStorage.getItem(tokenKey);
  if (!token) throw Error('Войдите в Яндекс');
  return (await request(api + path, { headers: { Authorization: 'OAuth ' + token } })).json();
}

async function link(action: 'download' | 'upload', file: string) {
  const path = encodeURIComponent('app:/' + file);
  const info = await metadata('/resources/' + action + '?path=' + path + (action === 'upload' ? '&overwrite=true' : ''));
  const url = new URL(info.href);
  if (url.protocol !== 'https:' || !/\.yandex\.(net|ru|com)$/.test(url.hostname)) throw Error('Некорректная ссылка Диска');
  return url.href;
}

export async function syncDisk() {
  const uid = String((await metadata('/')).user?.uid ?? '');
  if (!/^\d+$/.test(uid)) throw Error('Не удалось определить аккаунт');
  const owner = await getMeta('diskOwner', '');
  if (owner && owner !== uid) {
    disconnect();
    throw Error('Этот браузер уже связан с другим аккаунтом. Для второго человека используйте отдельный профиль браузера.');
  }
  if (!owner && !confirm('Связать историю этого браузера с выбранным Яндекс Диском и объединить результаты?')) {
    disconnect();
    return 'Привязка отменена';
  }
  await setMeta('diskOwner',uid);
  const device = await deviceId();
  const file = 'poe-v1-' + device + '.json';
  const events: ReviewEvent[] = [];
  const changed = Number(localStorage.getItem('poe:changed') || 0);
  let newest: Snapshot | undefined;
  let offset = 0;
  while (true) {
    const { _embedded: page } = await metadata('/resources?path=app%3A%2F&limit=100&offset=' + offset);
    if (!Array.isArray(page?.items)) throw Error('Не удалось получить файлы Диска');
    for (const entry of page.items) {
      if (!namePattern.test(entry.name)) continue;
      const snap: Snapshot = await (await request(await link('download', entry.name))).json();
      if (snap.version !== 1 || snap.uid !== uid || !Array.isArray(snap.events) || !snap.events.every(validEvent) ||
          !Number.isSafeInteger(snap.changed) || !Array.isArray(snap.read) || !snap.read.every(n => Number.isInteger(n) && n>0 && n<=67) ||
          !Array.isArray(snap.songs) || !snap.songs.every(s => /^song:[a-z0-9-]+$/.test(s)) ||
          !Number.isInteger(snap.settings?.newPerDay) || snap.settings.newPerDay<0 || snap.settings.newPerDay>200)
        throw Error('Некорректный файл прогресса');
      events.push(...snap.events);
      if (snap.changed > (newest?.changed ?? changed)) newest = snap;
    }
    offset += page.items.length;
    if (!page.items.length || offset >= page.total) break;
  }
  await mergeEvents(events);
  if (newest && newest.changed > Number(localStorage.getItem('poe:changed') || 0)) {
    await setMeta('settings', newest.settings);
    localStorage.setItem(songKey,JSON.stringify(newest.songs));
    localStorage.setItem(readKey,JSON.stringify(newest.read));
    localStorage.setItem('poe:changed',String(newest.changed));
  }
  const body: Snapshot = { version:1, uid, device, events:await db.events.toArray(), settings:await getSettings(),
    changed:Number(localStorage.getItem('poe:changed') || 0),
    songs:JSON.parse(localStorage.getItem(songKey) || '[]'), read:JSON.parse(localStorage.getItem(readKey) || '[]') };
  await request(await link('upload', file), { method:'PUT', body:JSON.stringify(body) });
  const copy = await (await request(await link('download', file))).json();
  if (JSON.stringify(copy) !== JSON.stringify(body)) throw Error('Диск не подтвердил запись. Повторите синхронизацию.');
  return 'Синхронизировано · ' + new Date().toLocaleTimeString('ru-RU');
}
