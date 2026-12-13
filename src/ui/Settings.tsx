import { Account } from './Account';
import { Exchange } from './Exchange';
import { useEffect, useState } from 'preact/hooks';
import { getSettings, type Settings } from '../storage/local';

import { changePace } from '../scheduler';
import { Install } from './Install';
export function SettingsScreen() {
  const [s, setS] = useState<Settings | null>(null);
  const [saved, setSaved] = useState(false);
  useEffect(() => { getSettings().then(setS); }, []);
  if (!s) return <p class="muted">Загрузка…</p>;

  const save = async (next: Settings) => { setS(next); await changePace(next.newPerDay); setSaved(true); setTimeout(() => setSaved(false), 1200); };

  return (
    <section>
      <h2>Настройки</h2>
      <label>Новых карточек в день с завтрашнего дня
        <input type="number" min={0} max={200} value={s.newPerDay}
          onChange={e => save({ ...s, newPerDay: Math.max(0, Math.min(200, Number((e.currentTarget as HTMLInputElement).value) || 0)) })} />
      </label>
      <p class="muted">{saved ? 'Сохранено.' : 'Повторы идут без лимита.'}</p>

      <Account refresh={()=>getSettings().then(setS)}/>
      <Exchange refresh={() => getSettings().then(setS)} />
      <Install />
      <h2>Горячие клавиши</h2>
      <p class="muted">Пробел — показать ответ (и «Good», если ответ открыт) · 1–4 — оценка · Ctrl/⌘+Z или U — отменить · Esc — выйти.</p>

    </section>
  );
}
