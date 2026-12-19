import { courseQuery, travel } from '../mode';
import { Friends } from "./Friends";
import { useEffect, useRef, useState } from 'preact/hooks';
import type { User } from '@supabase/supabase-js';
import { cloud, redirect } from '../storage/cloud';
import { sync,connectAccount } from '../storage/sync';
import { getMeta } from '../storage/local';
import { PushSettings } from './PushSettings';


export function useReader() {
  const [user,setUser] = useState<User|null>(null);
  useEffect(()=>{
    const {data}=cloud.auth.onAuthStateChange((_,s)=>setUser(s?.user??null));
    return ()=>data.subscription.unsubscribe();
  },[]);
  return user;
}

export function FriendsScreen({settings}:{settings:()=>void}) {
  const user=useReader();
  const [owner,setOwner]=useState('');
  useEffect(()=>{
    const update=()=>getMeta('cloudOwner','').then(setOwner);
    update();
    window.addEventListener('memoria-sync',update);
    return ()=>window.removeEventListener('memoria-sync',update);
  },[user?.id]);
  return <section class="tool">
    <h2>Друзья</h2>
    {!user ? <><p>Войди в профиль, чтобы добавлять друзей и сравнивать прогресс.</p><button onClick={settings}>Перейти к входу</button></> :
      <>
        {owner!==user.id&&<p>Чтобы друзья увидели твой результат, <button class="link" onClick={settings}>включи синхронизацию в профиле</button>.</p>}
        <p class="muted">Общий результат по обоим курсам.</p>
        <Friends key={user.id} uid={user.id}/>
      </>}
  </section>;
}

export function Account({refresh}:{refresh:()=>void}) {
  const user=useReader();
  const [message,setMessage]=useState('');
  const [syncInfo,setSyncInfo]=useState('');
  useEffect(()=>{
    const update=(e:Event)=>{ if(user) connectAccount(user.id).then(setConnection); setSyncInfo((e as CustomEvent).detail); refresh(); };
    window.addEventListener('memoria-sync',update);
    return ()=>window.removeEventListener('memoria-sync',update);
  },[user?.id]);
  const [nickname,setNickname]=useState('');
  const [busy,setBusy]=useState(false);
  const [connection,setConnection]=useState<'connected'|'pending'|'conflict'>();
  async function run(action:()=>Promise<void>) {
    setMessage(''); setBusy(true);
    try { await action(); }
    catch { setMessage('Сервис недоступен. Проверь соединение и повтори.'); }
    finally { setBusy(false); }
  }
  useEffect(()=>{
    const url=new URL(location.href);
    const code=url.searchParams.get('code');
    if(!code && !url.searchParams.has('error')) return;
    history.replaceState(null,'',url.pathname+courseQuery);
    sessionStorage.removeItem('memoria.login.course');
    run(async()=>{
      if(!code || (await cloud.auth.exchangeCodeForSession(code)).error)
        setMessage('Не удалось завершить вход. Открой Memoria в том же браузере и попробуй снова.');
    });
  },[]);
  async function load() {
    const {data,error}=await cloud.from('profiles').select('nickname').eq('id',user!.id).single();
    if(error) throw error;
    setNickname(data.nickname);
  }
  useEffect(()=>{
    setNickname('');
    setConnection(undefined);
    setSyncInfo('');
    let active=true;
    if(user) run(async()=>{
      const state=await connectAccount(user.id);
      if(!active) return;
      setConnection(state);
      if(state==='connected') {
        const last=await getMeta('lastSync','');
        if(active && last) setSyncInfo(old=>old||'Последняя синхронизация · '+last);
      }
      await load();
    });
    return ()=>{active=false;};
  },[user?.id]);
  return <section class="tool">
    <h2>Профиль</h2>
    {!user ? <>
      <p class="muted">Войди через Google, чтобы синхронизировать прогресс между устройствами. Участники видят твой псевдоним.</p>
      <button disabled={busy} onClick={()=>run(async()=>{
        sessionStorage.setItem('memoria.login.course',travel?'travel':'poe');
        const {error}=await cloud.auth.signInWithOAuth({provider:'google',options:{redirectTo:redirect}});
        if(error) setMessage('Google пока недоступен.');
      })}>Войти через Google</button>
    </> : <>
      <p>{user.email}</p>
      <label>Псевдоним для всех участников<input maxLength={36} value={nickname} onInput={e=>setNickname(e.currentTarget.value)} /></label>
      <button disabled={busy||!nickname.trim()} onClick={()=>run(async()=>{
        const {error}=await cloud.from('profiles').update({nickname:nickname.trim()}).eq('id',user.id).select('nickname').single();
        if(error) throw error;
        await load();setMessage('Сохранено');
      })}>Сохранить имя</button>
      <h3>Синхронизация</h3>
      {connection==='conflict' && <p>История связана с другим аккаунтом. Открой отдельный профиль браузера.</p>}
      {connection==='pending' && <p>На устройстве есть данные. Объедини их с профилем, чтобы включить автоматическую синхронизацию.</p>}
      {connection==='connected' && <p>Прогресс синхронизируется с аккаунтом. Без сети ответы сохраняются до подключения.</p>}
      {connection && connection!=='conflict' && <>
        <button disabled={busy} onClick={()=>run(async()=>{
          if(connection==='pending'){
            window.dispatchEvent(new Event('memoria-merge'));
          } else await sync(user.id).catch(()=>undefined);
        })}>{connection==='pending'?'Объединить прогресс':'Синхронизировать сейчас'}</button>
        <p role="status">{syncInfo}</p>
      </>}
      <PushSettings key={user.id} uid={user.id}/>
      <p class="muted">Выход не удаляет локальные ответы. Для другого человека используй отдельный профиль браузера.</p>
      <button disabled={busy} onClick={()=>run(async()=>{
        const {error}=await cloud.auth.signOut({scope:'local'});
        if(error) throw error;
      })}>Выйти</button>
    </>}
    <p role="status">{busy?'Загрузка…':message}</p>
  </section>;
}

const prompted = new Set<string>();

export function MergePrompt() {
  const user = useReader();
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  useEffect(()=>{
    if (!user) return;
    const node = dialog.current!;
    let active = true;
    const show = async () => {
      const state = await connectAccount(user.id);
      if (!active || state !== 'pending' || node.open) return;
      prompted.add(user.id);
      setError('');
      node.showModal();
    };
    if (!prompted.has(user.id)) show();
    window.addEventListener('memoria-merge',show);
    return ()=>{
      active = false;
      window.removeEventListener('memoria-merge',show);
      node.close();
    };
  },[user?.id]);
  if (!user) return null;
  async function merge() {
    setBusy(true);
    try {
      await sync(user!.id,true);
      dialog.current?.close();
    } catch {
      setError('Не удалось завершить синхронизацию. Данные остались на устройстве. Повтори попытку в настройках.');
    } finally { setBusy(false); }
  }
  return <dialog ref={dialog} class="merge" aria-labelledby="merge-title">
    <h2 id="merge-title">Сохранить прогресс в профиле?</h2>
    <p>На этом устройстве есть данные, которые ещё не связаны с профилем <strong>{user.email}</strong>.</p>
    <p>Объедини историю ответов, чтобы продолжить занятия на других устройствах. Дальше прогресс будет сохраняться автоматически.</p>
    {error ? <p role="alert">{error}</p> :
      <button class="primary" disabled={busy} onClick={merge}>{busy?'Синхронизация…':'Объединить прогресс'}</button>}
    <button onClick={()=>dialog.current?.close()}>{error||busy?'Закрыть':'Позже'}</button>
  </dialog>;
}
