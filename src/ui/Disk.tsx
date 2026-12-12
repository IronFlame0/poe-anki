import { useState } from 'preact/hooks';
import { connected, disconnect, login, syncDisk } from '../storage/yandex';

export function Disk({ refresh }: { refresh: () => void }) {
  const [client, setClient] = useState(() => localStorage.getItem('poe.disk.client') || localStorage.getItem('spike.clientId') || import.meta.env.VITE_YANDEX_CLIENT_ID || '');
  const [message, setMessage] = useState(location.search.includes('disk=error') ? 'Вход отменён или не удался.' : '');
  const [busy,setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      if (!connected()) return login(client.trim());
      setMessage(await syncDisk());
    } catch (e) {
      setMessage(e instanceof TypeError ? 'Браузер не смог обменяться файлами с Диском. Синхронизация не подтверждена.' : String(e));
    } finally { refresh(); setBusy(false); }
  };
  return <section>
    <h2>Яндекс Диск</h2>
    <p class="muted">Вход действует в этой вкладке. Для переноса результатов нажмите «Синхронизировать» сначала на одном устройстве, затем на другом. Отправляются журнал ответов, темп, выбор песен и отметки о чтении.</p>
    {!connected() && <details open={!client}><summary>Параметры приложения</summary>
      <label>Client ID<input value={client} onInput={e => setClient(e.currentTarget.value)} /></label>
    </details>}
    <div class="btns"><button disabled={busy} onClick={run}>{busy ? 'Обмен…' : connected() ? 'Синхронизировать' : 'Войти через Яндекс'}</button>
      {connected() && <button disabled={busy} onClick={() => { disconnect(); setMessage('Вход завершён. Локальная история сохранена.'); }}>Выйти</button>}
    </div>
    <p role="status">{message}</p>
  </section>;
}
