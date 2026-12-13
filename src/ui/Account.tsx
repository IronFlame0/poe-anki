import { Friends } from "./Friends";
import { useEffect, useState } from 'preact/hooks';
import type { User } from '@supabase/supabase-js';
import { cloud, redirect, googleEnabled } from '../storage/cloud';
import { sync } from '../storage/sync';
import { getMeta } from '../storage/local';
import { PushSettings } from './PushSettings';

type Person = { id:string; nickname:string };
export function useReader() {
  const [user,setUser] = useState<User|null>(null);
  useEffect(()=>{
    const {data}=cloud.auth.onAuthStateChange((_,s)=>setUser(s?.user??null));
    return ()=>data.subscription.unsubscribe();
  },[]);
  return user;
}

export function Account({refresh}:{refresh:()=>void}) {
  const user=useReader();
  const [message,setMessage]=useState('');
  const [syncInfo,setSyncInfo]=useState('');
  useEffect(()=>{
    const update=(e:Event)=>{ setSyncInfo((e as CustomEvent).detail); refresh(); };
    window.addEventListener('memoria-sync',update);
    getMeta('lastSync','').then(t=>{ if(t) setSyncInfo('Последняя синхронизация · '+t); });
    return ()=>window.removeEventListener('memoria-sync',update);
  },[]);
  const [people,setPeople]=useState<Person[]>([]);
  const [nickname,setNickname]=useState('');
  const [busy,setBusy]=useState(false);
  const [google,setGoogle]=useState(false);
  useEffect(()=>{ googleEnabled().then(setGoogle).catch(()=>setGoogle(false)); },[]);
  const [email,setEmail]=useState('');
  const [password,setPassword]=useState('');
  const [register,setRegister]=useState(false);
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
    const {data,error}=await cloud.from('profiles').select('id,nickname').order('nickname');
    if(error) throw error;
    setPeople(data);
    setNickname(data.find(p=>p.id===user?.id)?.nickname??'');
  }
  useEffect(()=>{
    setPeople([]); setNickname('');
    if(user) run(load);
  },[user?.id]);
  return <section class="tool">
    <h2>Профиль</h2>
    {!user ? <>
      <p class="muted">После регистрации твой псевдоним увидят все участники. Ответы остаются на устройстве.</p>
      {google && <button disabled={busy} onClick={()=>run(async()=>{
        const {error}=await cloud.auth.signInWithOAuth({provider:'google',options:{redirectTo:redirect}});
        if(error) setMessage('Google пока недоступен.');
      })}>Войти через Google</button>}
      <details><summary>Вход по почте</summary>
      <form onSubmit={e=>{
        e.preventDefault();
        run(async()=>{
          const {error,data}=register
            ? await cloud.auth.signUp({email:email.trim(),password,options:{emailRedirectTo:redirect}})
            : await cloud.auth.signInWithPassword({email:email.trim(),password});
          if(error) setMessage(register?'Регистрация не завершена. Проверь почту и пароль или попробуй позже.':'Проверь почту, пароль и подтверждение адреса.');
          else {
            setPassword('');
            if(!data.session) { setMessage('Проверь письмо с подтверждением и войди по почте.'); setRegister(false); }
          }
        });
      }}>
        <label>Почта<input required type="email" autoComplete="email" value={email} onInput={e=>setEmail(e.currentTarget.value)} /></label>
        <label>Пароль<input required type="password" minLength={register?8:1} autoComplete={register?'new-password':'current-password'} value={password} onInput={e=>setPassword(e.currentTarget.value)} /></label>
        <button disabled={busy}>{register?'Создать аккаунт':'Войти'}</button>
        <button type="button" class="link" onClick={()=>setRegister(!register)}>{register?'Уже есть аккаунт':'Регистрация'}</button>
      </form></details>
    </> : <>
      <p>{user.email}</p>
      <label>Псевдоним для всех участников<input maxLength={36} value={nickname} onInput={e=>setNickname(e.currentTarget.value)} /></label>
      <button disabled={busy||!nickname.trim()} onClick={()=>run(async()=>{
        const {error}=await cloud.from('profiles').update({nickname:nickname.trim()}).eq('id',user.id).select().single();
        if(error) throw error;
        await load();setMessage('Сохранено');
      })}>Сохранить имя</button>
      <Friends key={user.id} uid={user.id} people={people} refresh={load}/>
      <h3>Прогресс в Supabase</h3>
      <p class="muted">Первое объединение связывает локальные ответы с этим аккаунтом. Дальше изменения синхронизируются автоматически.</p>
      <button disabled={busy} onClick={()=>run(async()=>{
        if(!await getMeta('cloudOwner','') && !confirm('Объединить локальную историю с профилем '+user.email+' и включить автоматическую синхронизацию?')) return;
        await sync(user.id,true).catch(()=>undefined);
      })}>Синхронизировать прогресс</button>
      <p role="status">{syncInfo}</p>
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
