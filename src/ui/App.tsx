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

export function App() {
  const [screen, setScreen] = useState<Screen>(['code','error'].some(k=>new URLSearchParams(location.search).has(k)) ? 'settings' : location.hash==='#friends'?'friends':'today');
  const [session,start] = useState<{practice?:StoredCard[];id:number}>({id:0});
  function onStart(practice?:StoredCard[]) {
    start(old=>({practice,id:old.id+1}));
    setScreen('session');
  }
  const [update,setUpdate]=useState(false);
  useEffect(()=>{
    const worker=navigator.serviceWorker;
    if(!worker?.controller) return;
    const notify=()=>setUpdate(true);
    worker.addEventListener('controllerchange',notify);
    return ()=>worker.removeEventListener('controllerchange',notify);
  },[]);
  function navigate(id:Screen) {
    if(location.hash==='#friends'||id==='friends') history.replaceState(null,'',location.pathname+location.search+(id==='friends'?'#friends':''));
    setScreen(id);
  }
  if (screen === 'session') return <SessionScreen key={session.id} practice={session.practice} onStart={onStart} navigate={navigate} onExit={() => setScreen('today')} />;
  if (screen === 'route') return <div class="route-view">
    <nav><button class="link" onClick={()=>navigate('today')}>← Сегодня</button>
      <button class="link" onClick={()=>navigate('friends')}>Друзья</button></nav>
    <iframe title="Маршрут чтения" src="/share/challenge-poe/" />
  </div>;
  return (
    <div class="wrap">
      {(screen==='settings'||localStorage.getItem('memoria.auth')) && <Suspense fallback={null}><MergePrompt /></Suspense>}
      <header class="masthead">
        <img class="crest" alt="" src={import.meta.env.BASE_URL + 'raven.svg'}/>
        <div class="kicker">Эдгар По в оригинале</div>
        <h1>Memoria</h1>
        <nav class="tabs">
          {TABS.map(([id, label]) => (
            <button key={id} class={screen === id ? 'tab active' : 'tab'} onClick={() => navigate(id)}>{label}</button>
          ))}
        </nav>
      </header>
      {update && <button onClick={()=>location.reload()}>Обновить Memoria</button>}
      {screen === 'today' && <TodayScreen navigate={navigate} onStart={onStart} />}
      {screen === 'friends' && <Suspense fallback={<p>Загрузка…</p>}><FriendsScreen settings={()=>navigate('settings')}/></Suspense>}
      {screen === 'settings' && <Suspense fallback={<p>Загрузка настроек…</p>}><SettingsScreen /></Suspense>}

    </div>
  );
}
