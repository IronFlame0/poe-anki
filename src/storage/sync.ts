import { travel, changeKey } from '../mode';
import { isTravelEvent, eventStates, totals } from './courseTotals';
import { progress } from '../progress';
import { db,getMeta,setMeta,getSettings,saveSettings,type Settings } from './local';
import { enabledSongs,songKey } from '../course';
import { mergeEvents } from './events';
import { waitForLibrary } from './library';
import { cloud } from './cloud';
import type { ReviewEvent } from '../types';

const readKey='challenge-poe:read';
type Preferences={settings:Settings;read:number[];songs:string[]};
const changed=()=>Number(localStorage.getItem(changeKey)||0);
const status=(message:string)=>window.dispatchEvent(new CustomEvent('memoria-sync',{detail:message}));
let running:Promise<void>|undefined;
let timer=0;
export async function bindOwner(id:string,allow:boolean) {
  if(!id) throw Error('Сначала войди в профиль.');
  return db.transaction('rw',db.meta,async()=>{
    const owner=await getMeta('cloudOwner','');
    if(owner && owner!==id) throw Error('Локальная история связана с другим аккаунтом. Используй отдельный профиль браузера.');
    if(!owner && allow) await setMeta('cloudOwner',id);
    return !!owner || allow;
  });
}

export async function connectAccount(uid:string) {
  return db.transaction('rw',db.meta,db.events,db.cardState,async()=>{
    const owner=await getMeta('cloudOwner','');
    if(owner) return owner===uid?'connected':'conflict';
    if(!uid) throw Error('Нет аккаунта');
    if(await db.events.count() || await db.cardState.count() || changed() ||
       (!travel && (enabledSongs().length || JSON.parse(localStorage.getItem(readKey)||'[]').length)) ||
       await getMeta('settings',null)) return 'pending';
    await setMeta('cloudOwner',uid);
    return 'connected';
  });
}

export function validPreferences(p:Preferences) {
  const pace=(x:number)=>Number.isInteger(x)&&x>=0&&x<=200;
  return pace(p?.settings?.newPerDay) &&
    (p.settings.previous===undefined || pace(p.settings.previous)) &&
    (p.settings.from===undefined || (typeof p.settings.from==='string' && Number.isFinite(Date.parse(p.settings.from)))) &&
    Array.isArray(p.read) && p.read.every(n=>Number.isInteger(n)&&n>0&&n<=67) &&
    Array.isArray(p.songs) && p.songs.every(s=>typeof s==='string' && /^song:[a-z0-9-]+$/.test(s));
}

async function synchronize(id:string,allow:boolean) {
  const check=async()=>{
    const {data}=await cloud.auth.getSession();
    if(data.session?.user.id!==id) throw Error('Войди заново для синхронизации.');
  };
  await check();
  if(!await bindOwner(id,allow)) return;
  status('Синхронизация…');
  if (!travel) await waitForLibrary();
  await check();
  const local=(await db.events.toArray()).filter(e=>isTravelEvent(e)===travel);
  const incoming:ReviewEvent[]=[];
  for(let from=0;;from+=500){
    const {data,error}=await cloud.from('memoria_events').select('payload').eq('user_id',id)
      .order('event_id').range(from,from+499);
    if(error) throw error;
    incoming.push(...data.map(r=>r.payload));
    if(data.length<500) break;
  }
  await check();
  const own=incoming.filter(e=>isTravelEvent(e)===travel);
  await mergeEvents(own);
  const ids=new Set(own.map(e=>e.id));
  const pending=local.filter(e=>!ids.has(e.id));
  for(let i=0;i<pending.length;i+=300){
    const rows=pending.slice(i,i+300).map(e=>({user_id:id,event_id:e.id,payload:e}));
    const {error}=await cloud.from('memoria_events').upsert(rows,{onConflict:'user_id,event_id',ignoreDuplicates:true});
    if(error) throw error;
  }
  await check();
  const other = eventStates(incoming.filter(e=>isTravelEvent(e)!==travel));
  if (travel) {
    // Preserve the reading count. Travel never writes Poe preferences.
    const previous = await cloud.from('memoria_totals').select('books').eq('id',id).maybeSingle();
    if (previous.error) throw previous.error;
    await publish(totals(other.concat(await db.cardState.toArray())), previous.data?.books ?? 0);
  } else {
    const stamp=changed();
    const payload:Preferences={settings:await getSettings(),songs:enabledSongs(),read:JSON.parse(localStorage.getItem(readKey)||'[]')};
    if(!validPreferences(payload)) throw Error('Некорректные параметры обучения');
    const {error}=await cloud.rpc('memoria_save_preferences',{owner_id:id,changed_ms:stamp,preferences:payload});
    if(error) throw error;
    const remote=await cloud.from('memoria_preferences').select('changed,payload').eq('user_id',id).single();
    if(remote.error) throw remote.error;
    await check();
    const data=remote.data;
    if((data.changed>changed() || (data.changed===0 && changed()===0)) && validPreferences(data.payload)){
      await saveSettings(data.payload.settings);
      localStorage.setItem(songKey,JSON.stringify(data.payload.songs));
      localStorage.setItem(readKey,JSON.stringify(data.payload.read));
      localStorage.setItem(changeKey,String(data.changed));
    }
    const counts = await progress();
    if (counts) {
      const books=new Set(JSON.parse(localStorage.getItem(readKey)||'[]')).size;
      await publish(totals(other, counts.all), books);
    }
    if(validPreferences(data.payload)){
      await setMeta('confirmedProgress',{
        owner:id,events:ids.size+pending.length,changed:data.changed,
        read:data.payload.read,songs:data.payload.songs,
      });
    }
  }
  async function publish(counts:{learning:number;learned:number},books:number) {
    await check();
    const result=await cloud.from('memoria_totals').upsert({id,...counts,books,updated:new Date().toISOString()});
    if(result.error) throw Error('Ответы сохранены. Не удалось обновить сводку для друзей.');
  }
  const now=new Date().toLocaleString('ru-RU');
  await setMeta('lastSync',now);
  status('Синхронизировано · '+now);
  window.dispatchEvent(new Event('library-ready'));
}
export function sync(id:string,allow=false) {
  if(!running) running=synchronize(id,allow).catch(e=>{
    status(e instanceof Error && !e.message.includes('fetch') ? e.message : 'Синхронизация отложена. Локальные ответы сохранены.');
    throw e;
  }).finally(()=>{running=undefined;});
  return running;
}

function schedule(){
  clearTimeout(timer);
  timer=window.setTimeout(async()=>{
    if(!navigator.onLine) return;
    if(running) return schedule();
    const {data}=await cloud.auth.getSession();
    const uid=data.session?.user.id;
    if(uid && await connectAccount(uid)==='connected') sync(uid).catch(()=>undefined);
  },1500);
}
if(import.meta.env.MODE!=='test'){
  cloud.auth.onAuthStateChange((_event,session)=>{if(session) schedule();});
  for(const event of ['online','focus','memoria-changed']) window.addEventListener(event,schedule);
  window.addEventListener('storage',e=>{if(e.key===changeKey) schedule();});
}
