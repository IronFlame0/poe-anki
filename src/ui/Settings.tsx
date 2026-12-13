import { Account } from './Account';
import { Exchange } from './Exchange';
import { useEffect, useState } from 'preact/hooks';
import { getSettings, MAX_NEW, type Settings } from '../storage/local';

import { changePace } from '../scheduler';
import { Install } from './Install';
export function SettingsScreen() {
  const [s, setS] = useState<Settings | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  useEffect(() => { getSettings().then(setS); }, []);
  if (!s) return <p class="muted">Загрузка…</p>;

  const adjust = async (delta: number) => {
    const next = s.newPerDay + delta;
    setBusy(true);
    try {
      await changePace(next);
      setS({ ...s, newPerDay:next });
      setStatus('');
    } catch { setStatus('Не удалось сохранить темп. Попробуй ещё раз.'); }
    finally { setBusy(false); }
  };

  return (
    <section>
      <h2>Настройки</h2>
      <section class="pace-panel" aria-labelledby="pace-title">
        <h3 id="pace-title">Новых слов в день</h3>
        <div class="tempo">
          <button aria-label="Уменьшить темп" disabled={busy || !s.newPerDay} onClick={()=>adjust(-1)}>−</button>
          <output aria-label="Новых слов в день">{s.newPerDay}</output>
          <button aria-label="Увеличить темп" disabled={busy || s.newPerDay >= MAX_NEW} onClick={()=>adjust(1)}>+</button>
        </div>
        <p class="muted">{s.newPerDay ? 'Со следующего дня · максимум '+MAX_NEW : 'С завтрашнего дня только повторения'}</p>
        {status && <p role="status">{status}</p>}
      </section>

      <Account refresh={()=>getSettings().then(setS)}/>
      <Exchange refresh={() => getSettings().then(setS)} />
      <Install />
      <h2>Горячие клавиши</h2>
      <p class="muted">Пробел — показать ответ (и «Good», если ответ открыт) · 1–4 — оценка · Ctrl/⌘+Z или U — отменить · Esc — выйти.</p>

    </section>
  );
}
