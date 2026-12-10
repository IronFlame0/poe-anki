import { useState } from 'preact/hooks';
import { TodayScreen } from './Today';
import { SessionScreen } from './Session';
import { DecksScreen } from './Decks';
import { SettingsScreen } from './Settings';

export type Screen = 'today' | 'session' | 'decks' | 'settings';

const TABS: [Screen, string][] = [['today', 'Сегодня'], ['decks', 'Колоды'], ['settings', 'Настройки']];

export function App() {
  const [screen, setScreen] = useState<Screen>('today');
  if (screen === 'session') return <SessionScreen onExit={() => setScreen('today')} />;
  return (
    <div class="wrap">
      <header class="masthead">
        <div class="kicker">Эдгар По в оригинале</div>
        <h1>Слова</h1>
        <p class="ornament">✠ ✠ ✠</p>
        <nav class="tabs">
          {TABS.map(([id, label]) => (
            <button key={id} class={screen === id ? 'tab active' : 'tab'} onClick={() => setScreen(id)}>{label}</button>
          ))}
        </nav>
      </header>
      {screen === 'today' && <TodayScreen onStart={() => setScreen('session')} onDecks={() => setScreen('decks')} />}
      {screen === 'decks' && <DecksScreen />}
      {screen === 'settings' && <SettingsScreen />}
      <footer class="muted foot">Данные хранятся только в этом браузере. Синхронизация с Диском — позже.</footer>
    </div>
  );
}
