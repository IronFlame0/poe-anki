import { useEffect, useState } from 'preact/hooks';
import { intervals } from '../review';
import type { CardState, Rating } from '../types';
import { byId, categories, kinds, levels, phrases } from './phrases';
import { Question } from './Exercise';
import { paces, travelPlan } from './plan';
import { rate, readStates } from './store';
import './travel.css';

const paceKey = 'memoria:travel:pace';
function savedPace() {
  const value = Number(localStorage.getItem(paceKey));
  return paces.includes(value) ? value : 8;
}

const grades = ['Ещё раз', 'Трудно', 'Помню', 'Легко'];
function speak(en: string, fail: () => void) {
  if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return fail();
  speechSynthesis.cancel();
  const line = new SpeechSynthesisUtterance(en);
  line.lang = 'en-US';
  line.rate = 0.85;
  line.onerror = e => {
    if (!['interrupted','canceled'].includes(e.error)) fail();
  };
  speechSynthesis.speak(line);
}

export function Travel() {
  const [pace, setPace] = useState(savedPace);
  const [level, setLevel] = useState('');
  const [kind, setKind] = useState('');
  const [states, setStates] = useState<CardState[]>();
  const [queue, setQueue] = useState<string[]>([]);
  const [total, setTotal] = useState(0);
  const [shown, reveal] = useState(false);
  const [limit, setLimit] = useState(40);
  const [book, openBook] = useState(false);
  const [query, search] = useState('');
  const [topic, filter] = useState('');
  const [busy, saving] = useState(false);
  const [error, report] = useState('');
  const [audioError, audio] = useState(false);
  const [now, clock] = useState(new Date());
  useEffect(() => {
    const refresh = () => {
      clock(new Date());
      setPace(savedPace());
      readStates().then(setStates).catch(() => report('Не удалось открыть прогресс. Перезагрузите страницу.'));
    };
    refresh();
    const timer = setInterval(() => clock(new Date()), 15000);
    window.addEventListener('focus', refresh);
    return () => { clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, []);
  const plan = travelPlan(states ?? [], now, pace);
  const card = byId.get(queue[0]);
  const state = states?.find(s => s.cardId === queue[0]);
  const reverse = (state?.reps ?? 0) % 2 === 1;
  const times = intervals(state, now);
  function listen(en: string) {
    audio(false);
    speak(en, () => audio(true));
  }
  async function answer(rating: Rating) {
    if (busy || !card) return;
    saving(true);
    report('');
    try {
      const updated = await rate(card.id, rating);
      setStates(prev => [...(prev ?? []).filter(s=>s.cardId !== updated.cardId), updated]);
      window.speechSynthesis?.cancel();
      reveal(false);
      setQueue(queue.slice(1));
      clock(new Date());
    } catch {
      report('Ошибка доступа к прогрессу. Перезагрузите страницу.');
    } finally { saving(false); }
  }
  useEffect(() => setLimit(40), [topic, level, kind, query, book]);
  const needle = query.trim().toLowerCase().replaceAll('ё','е');
  const started = new Set(states?.map(s=>s.cardId));
  const current = phrases.find(p=>!started.has(p.id))?.level;
  const results = book ? phrases.filter(p => (!topic || topic === p.topic) &&
    (!level || String(p.level) === level) && (!kind || kind === p.kind) &&
    [p.en,p.ru,p.prompt].join(' ').toLowerCase().replaceAll('ё','е').includes(needle)
  ).sort((a,b)=>categories.indexOf(a.topic)-categories.indexOf(b.topic)) : [];
  return <main class="travel">
    <header>Memoria · Travel</header>
    {error && <p role="alert">{error}</p>}
    {audioError && <p role="alert">Озвучка недоступна. Проверьте английский голос на устройстве.</p>}
    {book ? <>
      <button onClick={()=>openBook(false)}>← На главную</button>
      <h1>Разговорник</h1>
      <input type="search" aria-label="Поиск фразы" placeholder="Поиск по-русски или по-английски"
        value={query} onInput={e=>search(e.currentTarget.value)} />
      <select aria-label="Тема" value={topic} onChange={e=>filter(e.currentTarget.value)}>
        <option value="">Все темы</option>
        {categories.map(t=><option key={t}>{t}</option>)}
      </select>
      <div class="grades">
        <select aria-label="Уровень" value={level} onChange={e=>setLevel(e.currentTarget.value)}>
          <option value="">Все уровни</option>
          {levels.map((l,i)=><option key={i} value={i}>{l.name}</option>)}
        </select>
        <select aria-label="Тип задания" value={kind} onChange={e=>setKind(e.currentTarget.value)}>
          <option value="">Все задания</option>
          {Object.entries(kinds).map(([k,v])=><option value={k} key={k}>{v}</option>)}
        </select>
      </div>
      <small>Найдено карточек — {results.length}</small>
      {!results.length && <p>Ничего не нашлось. Попробуйте другое слово или выберите все темы.</p>}
      {results.slice(0,limit).map((p,i)=><div key={p.id}>
        {results[i-1]?.topic !== p.topic && <h2>{p.topic}</h2>}
        {p.prompt && <div lang="en">{p.prompt}</div>}
        <button class="phrase" onClick={()=>listen(p.en)}>
          <span><strong lang="en">{p.en}</strong><br/>{p.ru}</span><small>Слушать</small>
        </button>
      </div>)}
      {results.length > limit && <button onClick={()=>setLimit(limit+40)}>Показать ещё</button>}
    </> : card ? <>
      <button disabled={busy} onClick={()=>{window.speechSynthesis?.cancel();setQueue([]);setTotal(0);reveal(false);}}>← На главную</button>
      <section aria-live="polite">
        {total-queue.length+1} из {total} · {card.topic}
        <Question card={card} shown={shown} reverse={reverse && (card.kind==='word' || card.kind==='phrase')} listen={listen}/>
      </section>
      {shown ? <div class="grades">{grades.map((g,i)=>
        <button key={g} disabled={busy} onClick={()=>answer((i+1) as Rating)}>{g}<br/><small>{times[i+1]}</small></button>)}</div>
        : <button class="primary" onClick={()=>reveal(true)}>Показать ответ</button>}
    </> : <>
      <h1>Английский для отпуска</h1>
      <section>
        {total ? 'Занятие завершено' : 'Сегодня'}
        <h2>{plan.fresh} новых · {plan.repeats} на повторение</h2>
        {states && <p>Сегодня пройдено карточек — {plan.done}</p>}
        {plan.queue.length ? <button class="primary" disabled={!states || busy} onClick={()=>{
          setQueue(plan.queue); setTotal(plan.queue.length);
        }}>{states ? 'Начать занятие' : 'Загрузка…'}</button> :
          <p>{plan.next ? 'Ближайшее повторение в '+new Date(plan.next).toLocaleTimeString('ru',{hour:'2-digit',minute:'2-digit'}) : 'На сегодня всё. Возвращайтесь завтра!'}</p>}
      </section>
      <button onClick={()=>openBook(true)}>Разговорник · {phrases.length} карточек</button>
      {states && <>
        <label class="pace">Новых карточек в день
          <select value={pace} onChange={e=>{
            const value = Number(e.currentTarget.value);
            localStorage.setItem(paceKey,String(value));
            setPace(value);
          }}>
            {paces.map(n=><option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <h2>Начато {started.size} из {phrases.length}</h2>
        {levels.map((l,i)=>{
          const cards = phrases.filter(p=>p.level===i);
          const count = cards.filter(p=>started.has(p.id)).length;
          return <div class="level" key={i} aria-current={current===i?'step':undefined}>
            <span>{i+1}. {l.name}</span><span>{count} / {cards.length}</span>
            <progress aria-label={l.name} value={count} max={cards.length}/>
          </div>;
        })}
      </>}
      <small>Прогресс хранится только в этом браузере.</small>
    </>}
  </main>;
}
