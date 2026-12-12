import { useEffect, useState } from 'preact/hooks';
import { today, type Today } from '../scheduler';
import { db, setMeta } from '../storage/local';
import { ensureSample } from './sample';
import { catalog, ensureSongs } from '../catalog';
import { Source } from './Decks';
import { plural } from './text';

export function TodayScreen({ onStart }: { onStart: () => void }) {
  const [t, setT] = useState<Today | null>(null);
  const [decks, setDecks] = useState<number | null>(null);
  const [msg, setMsg] = useState('');

  const load = async () => {
    try {
      await ensureSample();
      await ensureSongs();
      const url = new URL(location.href);
      const deck = url.searchParams.get('deck');
      if (deck && catalog.includes(deck)) {
        await setMeta('focus', deck);
        url.searchParams.delete('deck');
        history.replaceState(null, '', url);
      }
    }
    catch (e) { setMsg('Не удалось загрузить маршрут: ' + (e instanceof Error ? e.message : String(e))); }
    setT(await today()); setDecks(await db.decks.count());
  };
  useEffect(() => { load(); }, []);

  if (!t || decks === null) return <p class="muted center">Загрузка…</p>;

  if (decks === 0) return (
    <section class="center">
      <button onClick={load}>Повторить загрузку</button>
      {msg && <p class="muted">{msg}</p>}
    </section>
  );

  const newCount = t.newCards.length;
  const total = t.due.length + newCount + t.learningAhead.length;
  const nothing = total === 0;
  return (
    <section class="center">
      {msg && <p role="alert">{msg}</p>}
      <Source choose={async id => { await setMeta('focus', id); setT(await today()); }} />
      <div class="stats">
        <div><span class="num">{t.due.length}</span><span class="label">к повторению</span></div>
        <div><span class="num">{newCount}</span><span class="label">новых осталось</span></div>
      </div>
      <p class="muted">Сегодня выучено новых: {t.newDoneToday}. Лимит в день настраивается.</p>
      {nothing ? (
        <p class="lead">На сегодня всё.</p>
      ) : (
        <div class="btns center-btns">
          <button class="primary big" onClick={onStart}>{t.newDoneToday || t.learningAhead.length ? 'Продолжить' : 'Начать'} · {plural(total, 'карточка', 'карточки', 'карточек')}</button>
        </div>
      )}
      <p><a href="/share/challenge-poe/">Прогресс вдвоём и песни →</a></p>
      <a class="muted" href={import.meta.env.BASE_URL + 'decks/sources.txt'}>Источники и лицензия словаря</a>
    </section>
  );
}
