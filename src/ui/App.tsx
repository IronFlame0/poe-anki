import { watchUpdates } from '../updates';
import type { StoredCard } from '../types';
import { useEffect, useState } from 'preact/hooks';
import { TodayScreen } from './Today';
import { SessionScreen } from './Session';
import { lazy, Suspense } from 'preact/compat';
const FriendsScreen = lazy(async()=>({default:(await import('./Account')).FriendsScreen}));
const SettingsScreen = lazy(async()=>({default:(await import('./Settings')).SettingsScreen}));

const MergePrompt = lazy(async()=>({default:(await import('./Account')).MergePrompt}));

export type Screen = 'route' | 'today' | 'session' | 'settings' | 'friends';

const TABS: [Screen, string][] = [['today', 'Сегодня'], ['friends','Друзья'], ['settings', 'Настройки']];

import { Travel } from '../travel/Travel';

export function App({travel = false}: {travel?: boolean}) {
  const [screen, setScreen] = useState<Screen>(['code','error'].some(k=>new URLSearchParams(location.search).has(k)) ? 'settings' : location.hash==='#friends'?'friends':'today');
  const [session,start] = useState<{practice?:StoredCard[];listening?:boolean;id:number}>({id:0});
  function onStart(practice?:StoredCard[],listening?:boolean) {
    start(old=>({practice,listening,id:old.id+1}));
    setScreen('session');
  }
  const [update,setUpdate]=useState(false);
  useEffect(()=>{
    const version=document.querySelector<HTMLMetaElement>('meta[name="memoria-version"]')?.content;
    if(import.meta.env.PROD && navigator.serviceWorker && version)
      return watchUpdates(navigator.serviceWorker,version,()=>setUpdate(true));
  },[]);
  const notice=update ? <aside class="update-notice" aria-live="polite">
    Ваша версия устарела
    <button class="primary" onClick={()=>location.reload()}>Обновить</button>
  </aside> : null;

  function navigate(id:Screen) {
    if(location.hash==='#friends'||id==='friends') history.replaceState(null,'',location.pathname+location.search+(id==='friends'?'#friends':''));
    setScreen(id);
  }
  if (!travel && screen === 'session') return <SessionScreen notice={notice} key={session.id} practice={session.practice} listening={session.listening} onStart={onStart} navigate={navigate} onExit={() => setScreen('today')} />;
  if (screen === 'route') return <div class="route-view">
    {notice}<nav><button class="link" onClick={()=>navigate('today')}>← Сегодня</button>
      <button class="link" onClick={()=>navigate('friends')}>Друзья</button></nav>
    <iframe title="Маршрут чтения" src="/share/challenge-poe/" />
  </div>;
  return (
    <div class={screen==='session'?'session':'wrap'}>
      {(screen==='settings'||localStorage.getItem('memoria.auth')) && <Suspense fallback={null}><MergePrompt /></Suspense>}
      {(!travel || screen!=='session') && <header class="masthead">
        <img class="crest" alt="" src={import.meta.env.BASE_URL + 'raven.svg'}/>
        <div class="kicker">{travel?'Английский для отпуска':'Эдгар По в оригинале'}</div>
        <h1>{travel?'Memoria Travel':'Memoria'}</h1>
        <nav class="tabs">
          {TABS.map(([id, label]) => (
            <button key={id} class={screen === id ? 'tab active' : 'tab'} onClick={() => navigate(id)}>{label}</button>
          ))}
        </nav>
      </header>}
      {notice}
      {travel && (screen==='today' || screen==='session') && <Travel session={screen==='session'} navigate={navigate} />}
      {!travel && screen === 'today' && <TodayScreen navigate={navigate} onStart={onStart} />}
      {screen === 'friends' && <Suspense fallback={<p>Загрузка…</p>}><FriendsScreen settings={()=>navigate('settings')}/></Suspense>}
      {screen === 'settings' && <Suspense fallback={<p>Загрузка настроек…</p>}><SettingsScreen /></Suspense>}

    </div>
  );
}
