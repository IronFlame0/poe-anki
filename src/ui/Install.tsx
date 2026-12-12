import { useEffect, useState } from 'preact/hooks';

interface InstallEvent extends Event { prompt(): Promise<unknown> }
let invitation: InstallEvent | undefined;
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  invitation = event as InstallEvent;
});

export function Install() {
  const [ready, setReady] = useState(false);
  const [prompt, setPrompt] = useState(invitation);
  const [installed, setInstalled] = useState(matchMedia('(display-mode: standalone)').matches);
  useEffect(() => {
    let active = true;
    navigator.serviceWorker?.ready.then(() => { if (active) setReady(true); });
    const update = () => setPrompt(invitation);
    const done = () => { invitation = undefined; setInstalled(true); };
    window.addEventListener('beforeinstallprompt', update);
    window.addEventListener('appinstalled', done);
    return () => {
      active = false;
      window.removeEventListener('beforeinstallprompt', update);
      window.removeEventListener('appinstalled', done);
    };
  }, []);
  return <>
    <h2>{installed ? 'Приложение' : 'На главный экран'}</h2>
    {!installed && <>
      {prompt && <button onClick={async () => {
        invitation = undefined;
        setPrompt(undefined);
        await prompt.prompt();
      }}>Установить приложение</button>}
      <p>iPhone · В Safari нажми «Поделиться» → «На экран Домой» → «Добавить».</p>
      <p>Android · В меню Chrome выбери «Добавить на главный экран» → «Установить».</p>
      <p class="muted">Если уже занимаешься, синхронизируй прогресс с Яндекс Диском до установки и после первого запуска. У приложения может быть отдельное хранилище.</p>
    </>}
    <p class="muted">{ready ? 'Карточки доступны офлайн.' : 'Для первого запуска нужна сеть.'} Для синхронизации нужен интернет.</p>
  </>;
}
