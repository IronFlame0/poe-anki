import { useEffect, useState } from 'preact/hooks';
import { catalog } from '../catalog';
import { db, getMeta } from '../storage/local';
import type { Deck } from '../types';

export function Source({ choose }: { choose: (id: string) => void }) {
  const [decks, setDecks] = useState<Deck[]>([]);
  const [focus, setFocus] = useState('');
  useEffect(() => {
    db.decks.bulkGet(catalog).then(rows => setDecks(rows.filter((d): d is Deck => !!d)));
    getMeta('focus', '').then(setFocus);
  }, []);
  return <label>Новые слова
    <select value={focus} onChange={e => {
      const id = e.currentTarget.value;
      setFocus(id);
      choose(id);
    }}>
      <option value="">Все по порядку</option>
      {decks.map(d => <option key={d.id} value={d.id}>{d.title}</option>)}
    </select>
  </label>;
}
