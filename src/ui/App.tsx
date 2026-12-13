import { useState } from 'preact/hooks';
import { TodayScreen } from './Today';
import { SessionScreen } from './Session';
import { lazy, Suspense } from 'preact/compat';
const SettingsScreen = lazy(async()=>({default:(await import('./Settings')).SettingsScreen}));

export type Screen = 'today' | 'session' | 'settings';

const TABS: [Screen, string][] = [['today', 'Сегодня'], ['settings', 'Настройки']];

export function App() {
  const [screen, setScreen] = useState<Screen>(['code','error'].some(k=>new URLSearchParams(location.search).has(k)) ? 'settings' : 'today');
  if (screen === 'session') return <SessionScreen onExit={() => setScreen('today')} />;
  return (
    <div class="wrap">
      <header class="masthead">
        <img class="crest" alt="" src={import.meta.env.BASE_URL + 'raven.svg'}/>
        <div class="kicker">Эдгар По в оригинале</div>
        <h1>Memoria</h1>
        <nav class="tabs">
          {TABS.map(([id, label]) => (
            <button key={id} class={screen === id ? 'tab active' : 'tab'} onClick={() => setScreen(id)}>{label}</button>
          ))}
        </nav>
      </header>
      {screen === 'today' && <TodayScreen onStart={() => setScreen('session')} />}
      {screen === 'settings' && <Suspense fallback={<p>Загрузка настроек…</p>}><SettingsScreen /></Suspense>}
      <footer class="muted foot">Ваш прогресс хранится в этом браузере.</footer>
    </div>
  );
}
