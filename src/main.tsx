import { openLibrary,complete } from './storage/library';
import { liveQuery } from 'dexie';
import { progress } from './progress';
import { render } from 'preact';
import { App } from './ui/App';
// Шрифты кладём в сборку, а не тянем с Google Fonts: не зависят от сети и заработают офлайн (PWA).
import '@fontsource/cormorant-sc/500.css';
import '@fontsource/cormorant-sc/700.css';
import '@fontsource/eb-garamond/400.css';
import '@fontsource/eb-garamond/400-italic.css';
import '@fontsource/eb-garamond/500.css';
import '@fontsource/eb-garamond/600.css';
import './ui/styles.css';

render(<App />, document.getElementById('app')!);


window.addEventListener('storage', e => {
  if (complete() && e.key === 'poe:songs:1') progress().then(counts => {
    if (counts) localStorage.setItem('poe:progress:3', JSON.stringify(counts));
  });
});

if(localStorage.getItem('memoria.auth')) import('./storage/sync').catch(()=>console.warn('Sync offline'));
openLibrary().catch(()=>undefined);
liveQuery(async()=>{ const counts=await progress(); return complete()?counts:null; }).subscribe({
  next: counts => {
    if (counts) {
      try { localStorage.setItem('poe:progress:3', JSON.stringify(counts)); }
      catch { console.warn('Cannot save the challenge summary'); }
    }
  },
  error: error => console.error('Cannot update the challenge summary', error),
});

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js', { updateViaCache: 'none' })
    .catch(error => console.error('Offline setup failed', error));
}
