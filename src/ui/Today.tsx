import { useEffect, useState } from 'preact/hooks';
import { today, type Today } from '../scheduler';
import { db, getMeta, setMeta } from '../storage/local';
import { loadSample } from './sample';
import { plural } from './text';

export function TodayScreen({ onStart, onDecks }: { onStart: () => void; onDecks: () => void }) {
  const [t, setT] = useState<Today | null>(null);
  const [decks, setDecks] = useState<number | null>(null);
  const [msg, setMsg] = useState('');

  const load = async () => {
    // Первый запуск: сразу кладём колоду-пример, чтобы можно было начинать без лишних шагов.
    if ((await db.decks.count()) === 0 && !(await getMeta('sampleSeeded', false))) {
      try { await loadSample(); await setMeta('sampleSeeded', true); }
      catch (e) { setMsg('Не удалось загрузить колоду-пример: ' + (e instanceof Error ? e.message : String(e))); }
    }
    setT(await today()); setDecks(await db.decks.count());
  };
  useEffect(() => { load(); }, []);

  if (!t || decks === null) return <p class="muted center">Загрузка…</p>;

  if (decks === 0) return (
    <section class="center">
      <p class="lead">Колод пока нет. Загрузите пример — двадцать слов из «The Tell-Tale Heart» — или импортируйте свой JSON.</p>
      <div class="btns center-btns">
        <button class="primary" onClick={async () => { try { setMsg(await loadSample()); load(); } catch (e) { setMsg(String(e)); } }}>Загрузить пример</button>
        <button onClick={onDecks}>Импорт колоды</button>
      </div>
      {msg && <p class="muted">{msg}</p>}
    </section>
  );

  const newCount = t.newCards.length;
  const nothing = t.due.length === 0 && newCount === 0;
  return (
    <section class="center">
      <div class="stats">
        <div><span class="num">{t.due.length}</span><span class="label">к повторению</span></div>
        <div><span class="num">{newCount}</span><span class="label">новых осталось</span></div>
      </div>
      <p class="muted">Сегодня выучено новых: {t.newDoneToday}. Лимит в день настраивается.</p>
      {nothing ? (
        <p class="lead">
          На сегодня всё.
          {t.learningAhead[0] && <> В обучении ещё {t.learningAhead.length}, следующая — в {new Date(t.learningAhead[0].due).toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' })}.</>}
        </p>
      ) : (
        <div class="btns center-btns">
          <button class="primary big" onClick={onStart}>Начать · {plural(t.due.length + newCount, 'карточка', 'карточки', 'карточек')}</button>
        </div>
      )}
    </section>
  );
}
