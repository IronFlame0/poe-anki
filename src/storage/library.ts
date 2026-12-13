import { installCourse, books, dictionary, type Course } from '../course';
import { ensureSongs,installSongs,songs,type SongRow } from '../catalog';
import { db, getMeta, setMeta } from './local';
import { installDecks, SAMPLE_VERSION } from '../ui/sample';
import type { DeckFile, StoredCard } from '../types';
import { url, key } from './endpoint';
import { validateDeck } from '../import';

type Bundle = {stamp:string; decks:DeckFile[]};
type Starter = {course:Course;cards:StoredCard[]};
const local = import.meta.env.BASE_URL+'decks/';
let opening:Promise<void>|undefined;
let updating:Promise<void>|undefined;
let lastAttempt=0;
export const complete=()=>books.length===67;

async function read<T>(path:string,remote=true):Promise<T> {
  const res=await fetch(remote ? url+'/rest/v1/'+path : local+path,{
    headers:remote?{apikey:key}:{}, signal:AbortSignal.timeout(remote?25000:60000),
  });
  if(!res.ok) throw Error('Словарь · HTTP '+res.status);
  return res.json();
}
export function checkCourse(course:Course) {
  if(course?.books.length!==67 || course.ids.length!==9521 || new Set(course.ids).size!==9521 ||
    course.basics.length!==2000 || course.books.some(b=>!b.words.length || b.words.some(([i,n])=>!course.ids[i] || n<=0)))
    throw Error('Неполный индекс курса');
  return course;
}
async function full() {
  const index=read<{payload:Course}[]>('memoria_course?select=payload&version=eq.5')
    .then(rows=>checkCourse(rows[0].payload)).catch(()=>read<Course>('course.json',false).then(checkCourse));
  const cards=read<Bundle>('rpc/memoria_library').catch(async()=>({
    stamp:'',decks:await read<DeckFile[]>('route.json',false),
  }));
  const [course,bundle]=await Promise.all([index,cards]);
  const core=bundle.decks.find(d=>d.id==='core');
  if(core) course.addition=validateDeck(core).cards;
  installCourse(course);
  await installDecks(bundle.decks.filter(d=>d.id!=='core'),true);
  await setMeta('songs','');
  await ensureSongs();
  await db.transaction('rw',db.meta,async()=>{
    await setMeta('course-v5',course);
    await setMeta('libraryStamp',bundle.stamp);
  });
}
async function refresh() {
  const stamp=await getMeta('libraryStamp','');
  if(!stamp || !await getMeta('course-v5',null)) return full();
  const patch=await read<Bundle>('rpc/memoria_library?since_time='+encodeURIComponent(stamp));
  const cards=patch.decks.flatMap(d=>validateDeck(d).cards);
  await db.transaction('rw',db.cards,db.meta,async()=>{
    if(cards.length){
      const stored=await db.cards.bulkGet(cards.map(c=>c.id));
      await db.cards.bulkPut(cards.map((c,i)=>{
        const before=stored[i];
        if(!before || dictionary.get(c.word.toLowerCase())!==c.id || !c.translation) throw Error('Неверное обновление словаря');
        return {...c,deckId:before.deckId,ord:before.ord};
      }));
    }
    await setMeta('libraryStamp',patch.stamp);
  });
}
async function refreshMusic(){
  if(import.meta.env.MODE==='development') return installSongs((await import('../songs.json')).default);
  if(import.meta.env.MODE!=='test' && ['localhost','127.0.0.1','[::1]'].includes(location.hostname))
    return installSongs(await read<SongRow[]>('music.json',false));
  try {
    const rows=await read<SongRow[]>('memoria_songs?select=id,title,cards&thematic=eq.false&order=position,id');
    await installSongs(rows);
  } catch(error) {
    console.warn('Song catalog refresh deferred',error);
    if(!songs.length) await installSongs(await read<SongRow[]>('music.json',false));
  }
}
function background() {
  if(updating || Date.now()-lastAttempt<60000 || !navigator.onLine) return;
  lastAttempt=Date.now();
  updating=refresh().catch(error=>{
    if(!complete()) throw error;
    console.warn('Dictionary refresh deferred',error);
  }).then(refreshMusic).then(()=>{window.dispatchEvent(new Event('library-ready'));})
    .catch(e=>console.warn('Dictionary refresh deferred',e)).finally(()=>{updating=undefined;});
}
async function open() {
  const cache=await getMeta<Course|null>('course-v5',null);
  if(cache && await getMeta('routeVersion',0)===SAMPLE_VERSION && await db.decks.get('tell-tale-heart-sample')){
    installCourse(checkCourse(cache));
    await ensureSongs();
    return;
  }
  const starter=await getMeta<Course|null>('starter-v5',null);
  if(starter) {
    installCourse(starter);
    await ensureSongs();
    return;
  }
  if(!await db.decks.count() && !await db.events.count()){
    try {
      const start=await read<Starter>('start.json',false);
      installCourse(start.course);
      await db.transaction('rw',db.cards,db.meta,async()=>{
        await db.cards.bulkPut(start.cards);
        await setMeta('starter-v5',start.course);
      });
      await ensureSongs();
      return;
    } catch(e) { console.warn('Starter unavailable',e); }
  }
  await full();
  await refreshMusic().catch(error=>console.warn('Songs unavailable',error));
  lastAttempt=Date.now();
}

export function openLibrary(){
  if(!opening) opening=open().catch(e=>{opening=undefined;throw e;});
  return opening.then(background);
}
export async function waitForLibrary(){
  await openLibrary();
  await updating;
  if(!complete() || !await getMeta('course-v5',null)) throw Error('Подожди завершения загрузки словаря и повтори.');
}
