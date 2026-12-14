import type { StoredCard } from '../types';
import { useEffect, useState } from 'preact/hooks';
import { today, type Today } from '../scheduler';
import { openLibrary,complete } from '../storage/library';
import { enabledSongs } from '../course';
import { Finished } from './Finished';
import { plural } from './text';

import { TipCard } from './Tip';

export function TodayScreen({ onStart,navigate }: { onStart: (practice?:StoredCard[]) => void; navigate:(page:'friends'|'settings'|'route')=>void }) {
  const [t, setT] = useState<Today | null>(null);
  const [msg, setMsg] = useState('');
  const load = async () => {
    try {
      setMsg('');
      await openLibrary();
      setT(await today());
    } catch (e) { setMsg('Не удалось загрузить маршрут. ' + String(e)); }
  };
  useEffect(() => {
    load();
    window.addEventListener('online', load);
    window.addEventListener('library-ready', load);
    window.addEventListener('focus', load);
    window.addEventListener('storage', load);
    return () => {
      window.removeEventListener('online', load);
      window.removeEventListener('library-ready', load);
      window.removeEventListener('focus', load);
      window.removeEventListener('storage', load);
    };
  }, []);
  if (msg) return <section class="center"><p role="alert">{msg}</p><button onClick={load}>Повторить загрузку</button></section>;
  if (!t) return <p class="muted center">Подготовка словаря…</p>;
  const fresh = t.newCards.length;
  const repeat = t.due.length + t.learningAhead.length;
  const total = fresh + repeat;
  return <section class="center">
    {!complete() && <p class="muted">Первый урок доступен. Полный словарь загружается при подключении к сети.</p>}
    <TipCard navigate={navigate} finished={!total}/>
    {total ? <div class="folio">
      <div class="kicker">Текущая книга</div>
      <h2>{t.source ?? 'Маршрут пройден'}</h2>
      {t.source && <p class="muted">Знакомо {t.percent}% словоупотреблений из словаря</p>}
      <div class="stats">
        <div><span class="num">{repeat}</span><span class="label">повторить</span></div>
        <div><span class="num">{fresh}</span><span class="label">новых</span></div>
      </div>
      {fresh > 0 && <p>{t.counts?.map((n,i) => n ? ['База','Книга','Песни'][i] + ' ' + n : '').filter(Boolean).join(' · ')}</p>}
      <button class="primary big" onClick={()=>onStart()}>{t.newDoneToday ? 'Продолжить' : 'Начать'} · {plural(total,'карточка','карточки','карточек')}</button>
    </div> : <Finished onStart={onStart} crest={false} key={t.limit + ':' + JSON.stringify(enabledSongs())}/>}
    <p><button class="link" onClick={()=>navigate('route')}>Маршрут чтения →</button></p>
    <a class="muted" href={import.meta.env.BASE_URL + 'decks/sources.txt'}>Источники и лицензия словаря</a>
  </section>;
}
