import { Exchange } from './Exchange';
import { Reminder } from './Reminder';
import { useEffect, useState } from 'preact/hooks';
import { db, deviceId, getSettings, type Settings } from '../storage/local';

import { changePace } from '../scheduler';
import { Install } from './Install';
import { Disk } from './Disk';
import { exportAll } from '../import';

async function backup() {
  const url = URL.createObjectURL(new Blob([JSON.stringify(await exportAll())], {type:'application/json'}));
  Object.assign(document.createElement('a'), {href:url, download:'poe-anki-backup.json'}).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function SettingsScreen() {
  const [s, setS] = useState<Settings | null>(null);
  const [dev, setDev] = useState('');
  const [saved, setSaved] = useState(false);
  useEffect(() => { getSettings().then(setS); deviceId().then(setDev); }, []);
  if (!s) return <p class="muted">Загрузка…</p>;

  const save = async (next: Settings) => { setS(next); await changePace(next.newPerDay); setSaved(true); setTimeout(() => setSaved(false), 1200); };

  const wipe = async () => {
    if (!confirm('Стереть все колоды и весь прогресс в этом браузере? Если не скачан бэкап, вернуть будет нельзя.')) return;
    await db.delete();
    localStorage.removeItem('poe:progress:3');
    location.reload();
  };

  return (
    <section>
      <h2>Настройки</h2>
      <label>Новых карточек в день с завтрашнего дня
        <input type="number" min={0} max={200} value={s.newPerDay}
          onChange={e => save({ ...s, newPerDay: Math.max(0, Math.min(200, Number((e.currentTarget as HTMLInputElement).value) || 0)) })} />
      </label>
      <p class="muted">{saved ? 'Сохранено.' : 'Повторы идут без лимита.'}</p>

      <Reminder />
      <Exchange refresh={() => getSettings().then(setS)} />
      <Install />
      <h2>Горячие клавиши</h2>
      <p class="muted">Пробел — показать ответ (и «Good», если ответ открыт) · 1–4 — оценка · Ctrl/⌘+Z или U — отменить · Esc — выйти.</p>

      <Disk refresh={() => getSettings().then(setS)} />
      <h2>Устройство</h2>
      <p class="muted">Идентификатор: <code>{dev}</code>. Всё хранится в IndexedDB этого браузера. Safari может стереть данные сайта, который долго не открывали, — время от времени скачивайте бэкап.</p>
      <div class="btns"><button onClick={backup}>Скачать бэкап</button><button onClick={wipe}>Стереть локальные данные…</button></div>
    </section>
  );
}
