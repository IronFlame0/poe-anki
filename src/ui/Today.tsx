import { useEffect, useState } from 'preact/hooks';
import { today, type Today } from '../scheduler';
import { db } from '../storage/local';
import { ensureSample, loadSample } from './sample';
import { plural } from './text';

export function TodayScreen({ onStart, onDecks }: { onStart: () => void; onDecks: () => void }) {
  const [t, setT] = useState<Today | null>(null);
  const [decks, setDecks] = useState<number | null>(null);
  const [msg, setMsg] = useState('');

  const load = async () => {
    try { await ensureSample(); }
    catch (e) { setMsg('Не удалось загрузить маршрут: ' + (e instanceof Error ? e.message : String(e))); }
    setT(await today()); setDecks(await db.decks.count());
  };
  useEffect(() => { load(); }, []);

  if (!t || decks === null) return <p class="muted center">Загрузка…</p>;

  if (decks === 0) return (
    <section class="center">
      <p class="lead">Колод пока нет. Загрузите маршрут — или импортируйте свой JSON.</p>
      <div class="btns center-btns">
        <button class="primary" onClick={async () => { try { setMsg(await loadSample()); load(); } catch (e) { setMsg(String(e)); } }}>Загрузить маршрут</button>
        <button onClick={onDecks}>Импорт колоды</button>
      </div>
      {msg && <p class="muted">{msg}</p>}
    </section>
  );

  const newCount = t.newCards.length;
  const total = t.due.length + newCount + t.learningAhead.length;
  const nothing = total === 0;
  return (
    <section class="center">
      {msg && <p role="alert">{msg}</p>}
      <button class="tab" onClick={onDecks}>Новые слова · {t.source ?? 'все колоды по порядку'}</button>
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
    </section>
  );
}
