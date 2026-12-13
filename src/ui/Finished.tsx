import { MAX_NEW } from '../storage/local';
import { plural } from './text';
import { useEffect, useState } from 'preact/hooks';
import { changePace, daySummary, tomorrowPlan } from '../scheduler';
import type { StoredCard } from '../types';

function Words({ title, cards }: { title: string; cards: StoredCard[] }) {
  if (!cards.length) return null;
  return <details open={title === 'Новые слова'} class="preview">
    <summary>{title} · {cards.length}</summary>
    {cards.map(c => <div key={c.id}><b>{c.word}</b> — {c.translation}</div>)}
  </details>;
}

export function Finished({ crest = true }: { crest?: boolean }) {
  const [plan, setPlan] = useState<Awaited<ReturnType<typeof tomorrowPlan>>>();
  const [summary, setSummary] = useState<Awaited<ReturnType<typeof daySummary>>>();
  const [busy, setBusy] = useState(false);
  useEffect(() => { tomorrowPlan().then(setPlan); daySummary().then(setSummary); }, []);
  if (!plan || !summary) return <p>Подготовка сводки…</p>;
  const adjust = async (delta: number) => {
    setBusy(true);
    try {
      await changePace(plan.limit + delta);
      setPlan(await tomorrowPlan());
    } finally { setBusy(false); }
  };
  return <div class="finished">
    {crest && <img class="crest" alt="" src={import.meta.env.BASE_URL + 'raven.svg'}/>}
    <h2>На сегодня всё</h2>
    <p>Новых слов · {summary.newCards}　Повторных оценок · {Math.max(0, summary.reviews - summary.newCards)}</p>
    <div class="tempo">
      <button disabled={busy || !plan.limit} aria-label="Уменьшить темп" onClick={() => adjust(-1)}>−</button>
      <span>С завтрашнего дня<br/><b>{plan.limit ? plural(plan.limit, 'новое слово', 'новых слова', 'новых слов') : 'Только повторения'}</b></span>
      <button disabled={busy || plan.limit >= MAX_NEW} aria-label="Увеличить темп" onClick={() => adjust(1)}>+</button>
    </div>
    <h2>Завтра</h2>
    <Words title="Новые слова" cards={plan.fresh}/>
    <Words title="Повторения" cards={plan.repeat}/>
    {!plan.fresh.length && !plan.repeat.length && <p>Карточек не запланировано.</p>}
  </div>;
}
