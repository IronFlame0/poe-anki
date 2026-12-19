import { MAX_NEW } from '../storage/local';
import { plural } from './text';
import { useEffect, useState } from 'preact/hooks';
import { changePace, daySummary, secondRound, startExtra } from '../scheduler';
import type { StoredCard } from '../types';

function Words({ title, cards }: { title: string; cards: StoredCard[] }) {
  if (!cards.length) return null;
  return <details open={title === 'Новые слова'} class="preview">
    <summary>{title} · {cards.length}</summary>
    {cards.map(c => <div key={c.id}><b>{c.word}</b> — {c.translation}</div>)}
  </details>;
}

export function Finished({ crest = true,onStart }: { crest?: boolean; onStart:(practice?:StoredCard[],listening?:boolean)=>void }) {
  const [round, setRound] = useState<Awaited<ReturnType<typeof secondRound>>>();
  const [summary, setSummary] = useState<Awaited<ReturnType<typeof daySummary>>>();
  const [busy, setBusy] = useState(false);
  const [error,setError]=useState('');
  useEffect(() => {
    let active=true;
    const load=()=>Promise.all([secondRound(),daySummary()]).then(([r,s])=>{
      if(active){setRound(r);setSummary(s);}
    }).catch(()=>{if(active)setError('Не удалось загрузить сводку.');});
    load();
    window.addEventListener('library-ready',load);
    return ()=>{active=false;window.removeEventListener('library-ready',load);};
  }, []);
  const plan=round?.plan;
  if (!plan || !round || !summary) return <p>{error || "Подготовка сводки…"}</p>;
  const adjust = async (delta: number) => {
    setBusy(true);
    try {
      await changePace(plan.limit + delta);
      setRound(await secondRound());
    } catch { setError('Не удалось обновить темп.');
    } finally { setBusy(false); }
  };
  return <div class="finished">
    {crest && <img class="crest" alt="" src={import.meta.env.BASE_URL + 'raven.svg'}/>}
    <h2>На сегодня всё</h2>
    <p>Новых слов · {summary.newCards}　Повторных оценок · {Math.max(0, summary.reviews - summary.newCards)}</p>
    {summary.activeMs>0 && <p class="muted">На ответы · {Math.floor(summary.activeMs/60000)} мин {Math.floor(summary.activeMs/1000)%60} с</p>}
    {round.practice.length>0 && <div class="second-round">
      <button class="primary" disabled={busy} onClick={()=>onStart(round.practice)}>Повторить изученное сегодня</button>
      <button disabled={busy} onClick={()=>onStart(round.practice,true)}>На слух</button>
      <p class="muted">Без оценок и изменения интервалов</p>
    </div>}
    {round.extra.length>0 && <div class="second-round">
      {round.load&&<p>Сегодня можно изучить ещё {plural(round.extra.length,'слово','слова','слов')} по прогнозу нагрузки на неделю.</p>}
      <button disabled={busy} onClick={async()=>{
        setBusy(true);
        try {
          if (await startExtra()) onStart();
          else setRound(await secondRound());
        } catch { setError('Не удалось начать занятие. Попробуй снова.'); }
        finally { setBusy(false); }
      }}>{round.load?'Продолжить обучение':'Ещё '+plural(round.extra.length,'слово','слова','слов')}</button>
      <p class="muted">Один раз сегодня · дневной темп сохранится</p>
    </div>}
    {error && <p role="alert">{error}</p>}
    {round.load ? <>
      <p class="muted">Скорость · {round.load.speed}%</p>
      {round.load.deferred>0&&<p>Осталось повторений на следующий день · {round.load.deferred}</p>}
      {round.warning&&<p>{round.load.week[0]===round.load.peak?'На завтра уже запланировано много повторений.':'На ближайшие дни уже запланировано много повторений.'}</p>}
    </> : <div class="tempo">
      <button disabled={busy || !plan.limit} aria-label="Уменьшить темп" onClick={() => adjust(-1)}>−</button>
      <span>С завтрашнего дня<br/><b>{plan.limit ? plural(plan.limit, 'новое слово', 'новых слова', 'новых слов') : 'Только повторения'}</b></span>
      <button disabled={busy || plan.limit >= MAX_NEW} aria-label="Увеличить темп" onClick={() => adjust(1)}>+</button>
    </div>}
    <h2>Завтра</h2>
    <Words title="Новые слова" cards={plan.fresh}/>
    <Words title="Повторения" cards={plan.repeat}/>
    {!plan.fresh.length && !plan.repeat.length && <p>Карточек не запланировано.</p>}
  </div>;
}
