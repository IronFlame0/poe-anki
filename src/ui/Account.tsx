import { Friends } from "./Friends";
import { useEffect, useState } from 'preact/hooks';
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
        <Friends key={user.id} uid={user.id}/>
      </>}
  </section>;
}

export function Account({refresh}:{refresh:()=>void}) {
  const user=useReader();
  const [message,setMessage]=useState('');
  const [syncInfo,setSyncInfo]=useState('');
  useEffect(()=>{
    const update=(e:Event)=>{ setSyncInfo((e as CustomEvent).detail); refresh(); };
    window.addEventListener('memoria-sync',update);
    return ()=>window.removeEventListener('memoria-sync',update);
  },[]);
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
    history.replaceState(null,'',url.pathname);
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
        const {error}=await cloud.auth.signInWithOAuth({provider:'google',options:{redirectTo:redirect}});
        if(error) setMessage('Google пока недоступен.');
      })}>Войти через Google</button>
    </> : <>
      <p>{user.email}</p>
      <label>Псевдоним для всех участников<input maxLength={36} value={nickname} onInput={e=>setNickname(e.currentTarget.value)} /></label>
      <button disabled={busy||!nickname.trim()} onClick={()=>run(async()=>{
        const {error}=await cloud.from('profiles').update({nickname:nickname.trim()}).eq('id',user.id).select().single();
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
            if(!confirm('Объединить данные этого устройства с профилем '+user.email+'?')) return;
            await sync(user.id,true).catch(()=>undefined);
            setConnection(await connectAccount(user.id));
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

export function Report({cardId,word}:{cardId:string;word:string}) {
  const user=useReader();
  const [note,setNote]=useState('');
  const [reason,setReason]=useState('Перевод');
  const [status,setStatus]=useState('');
  return <details open class="tool report">
    <summary>Сообщить об ошибке</summary>
    {user ? <>
      <select aria-label="Причина" value={reason} onChange={e=>setReason(e.currentTarget.value)}>
        {['Перевод','Пример','Произношение','Дубликат','Другое'].map(r=><option key={r}>{r}</option>)}
      </select>
      <textarea aria-label="Комментарий" maxLength={500} placeholder="Что поправить?" value={note} onInput={e=>setNote(e.currentTarget.value)}/>
      <p class="muted">Разработчик получит слово, причину, комментарий и ID аккаунта.</p>
      <button disabled={status==='Отправка…'||status==='Отправлено'} onClick={async()=>{
        setStatus('Отправка…');
        try {
          const {error}=await cloud.from('card_reports').insert({card_id:cardId,word,reason,note:note.trim()});
          if(error) throw error;
          setStatus('Отправлено');
        } catch { setStatus('Не удалось отправить. Повтори позже.'); }
      }}>Отправить</button>
      <p role="status">{status}</p>
    </> : <p>Для отправки войди в профиль в настройках.</p>}
  </details>;
}
