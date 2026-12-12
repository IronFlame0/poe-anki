import { useEffect, useState } from 'preact/hooks';
import { progress } from '../progress';
import { songs } from '../catalog';
import { enabledSongs, songKey } from '../course';

export function Songs({ reload }: { reload: () => void }) {
  const [active, setActive] = useState(enabledSongs);
  useEffect(() => {
    const update = () => setActive(enabledSongs());
    window.addEventListener('storage', update);
    return () => window.removeEventListener('storage', update);
  }, []);
  if (!songs.length) return null;
  return <details class="music"><summary>Песни · подключено {active.length}</summary>
    {songs.map(song => <label key={song.id}>
      <input type="checkbox" checked={active.includes(song.id)} onChange={e => {
        const ids = e.currentTarget.checked ? [...active, song.id] : active.filter(id => id !== song.id);
        localStorage.setItem(songKey, JSON.stringify(ids));
        localStorage.setItem('poe:changed', String(Date.now()));
        setActive(ids);
        reload();
        progress().then(counts => { if (counts) localStorage.setItem('poe:progress:3', JSON.stringify(counts)); });
      }} /> {song.title}
    </label>)}
    <p class="muted">При отключении уже начатые слова остаются в повторениях.</p>
  </details>;
}
