import { useEffect, useState } from 'preact/hooks';
import { progress } from '../progress';
import { songs } from '../catalog';
import { enabledSongs, songKey } from '../course';

export function Songs({ reload }: { reload: () => void }) {
  const [active, setActive] = useState(enabledSongs);
  useEffect(() => {
    const update = () => setActive(enabledSongs());
    window.addEventListener('storage', update);
    window.addEventListener('library-ready',update);
    return () => {
      window.removeEventListener('storage', update);
      window.removeEventListener('library-ready',update);
    };
  }, []);
  if (!songs.length) return null;
  return <details class="music"><summary>Песни · подключено {songs.filter(s=>active.includes(s.id)).length}</summary>
    {songs.map(song => <label key={song.id}>
      <input type="checkbox" checked={active.includes(song.id)} onChange={e => {
        const ids = e.currentTarget.checked ? [...active, song.id] : active.filter(id => id !== song.id);
        localStorage.setItem(songKey, JSON.stringify(ids));
        localStorage.setItem('poe:changed', String(Date.now()));
        window.dispatchEvent(new Event('memoria-changed'));
        setActive(ids);
        reload();
        progress().then(counts => { if (counts) localStorage.setItem('poe:progress:3', JSON.stringify(counts)); });
      }} /> {song.title} · {song.cards.length}
    </label>)}
    <p class="muted">При отключении уже начатые слова остаются в повторениях.</p>
  </details>;
}
