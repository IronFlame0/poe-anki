import { useEffect, useRef, useState } from 'preact/hooks';
import { intervals } from '../review';
import type { ReviewEvent, Rating } from '../types';
import { byId, categories, kinds, levels, phrases } from './phrases';
import { Question } from './Exercise';
import { travelPlan } from './plan';
import { Speedometer } from '../ui/Speedometer';
import { AnswerBar } from '../ui/AnswerBar';
import { plural } from '../ui/text';
import { stamp } from '../ui/turn';
import { rate, known, undo, snapshot } from './store';
import './travel.css';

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

export function Travel({session,navigate}:{session:boolean; navigate:(screen:'today'|'session'|'settings')=>void}) {
  const [data,setData] = useState<Awaited<ReturnType<typeof snapshot>>>();
  const [level, setLevel] = useState('');
  const [kind, setKind] = useState('');
  const [id, select] = useState<string>();
  const [history, remember] = useState<ReviewEvent[]>([]);
  const controls = useRef<HTMLDivElement>(null);
  const states = data?.states;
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
      snapshot().then(setData).catch(() => report('Не удалось открыть прогресс. Перезагрузите страницу.'));
    };
    refresh();
    const timer = setInterval(() => clock(new Date()), 15000);
    window.addEventListener('focus', refresh);
    window.addEventListener('library-ready', refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('library-ready', refresh);
    };
  }, []);
  const plan = travelPlan(states ?? [], now, data?.settings);
  const card = id ? byId.get(id) : undefined;
  const state = states?.find(s => s.cardId === id);
  const reverse = (state?.reps ?? 0) % 2 === 1;
  const times = intervals(state, now);
  function listen(en: string) {
    audio(false);
    speak(en, () => audio(true));
  }
  function exit() {
    if (busy) return;
    window.speechSynthesis?.cancel();
    reveal(false);
    select(undefined);
    navigate('today');
  }
  async function answer(action:Rating|'known'|'undo') {
    const previous = history.at(-1);
    if (busy || (action==='undo' ? !previous : !card || !shown)) return;
    saving(true);
    report('');
    try {
      const [event] = await Promise.all([
        action==='undo' ? undo(previous!) : action==='known' ? known(card!.id) : rate(card!.id,action),
        typeof action==='number' ? stamp(controls.current?.querySelector('.s'+action+' .wax')) : undefined,
      ]);
      const updated = await snapshot();
      const time = new Date();
      window.speechSynthesis?.cancel();
      setData(updated);
      clock(time);
      reveal(false);
      remember(action==='undo' ? history.slice(0,-1) : [...history,event]);
      select(action==='undo' ? previous!.cardId : travelPlan(updated.states,time,updated.settings,id).next);
      window.scrollTo(0,0);
    } catch {
      report('Ошибка доступа к прогрессу. Перезагрузите страницу.');
    } finally { saving(false); }
  }
  useEffect(()=>{
    if (!session) return;
    const onKey = (e:KeyboardEvent)=>{
      if (busy || e.repeat || e.altKey) return;
      if (e.key==='Escape') return exit();
      if ((e.ctrlKey || e.metaKey) && e.key==='z') { e.preventDefault(); answer('undo'); return; }
      if (e.ctrlKey || e.metaKey) return;
      if (e.key==='u' || e.key==='г') answer('undo');
      if (!card) return;
      if (['1','2','3','4'].includes(e.key)) answer(Number(e.key) as Rating);
      if ((e.key===' ' || e.key==='Enter') && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        if (shown) answer(3); else reveal(true);
      }
    };
    window.addEventListener('keydown',onKey);
    return ()=>window.removeEventListener('keydown',onKey);
  });
  useEffect(() => setLimit(40), [topic, level, kind, query, book]);
  const needle = query.trim().toLowerCase().replaceAll('ё','е');
  const started = new Set(states?.map(s=>s.cardId));
  const current = phrases.find(p=>!started.has(p.id))?.level;
  const results = book ? phrases.filter(p => (!topic || topic === p.topic) &&
    (!level || String(p.level) === level) && (!kind || kind === p.kind) &&
    [p.en,p.ru,p.prompt].join(' ').toLowerCase().replaceAll('ё','е').includes(needle)
  ).sort((a,b)=>categories.indexOf(a.topic)-categories.indexOf(b.topic)) : [];
  const messages = <>
    {error && <p role="alert">{error}</p>}
    {audioError && <p role="alert">Озвучка недоступна. Проверьте английский голос на устройстве.</p>}
  </>;
  if (session) return <>
    <div class="session-bar">
      <button class="link" disabled={busy} onClick={exit}>{card?'Прерваться':'← Назад'}</button>
      <span class="counts">Новых {plan.fresh} · Повторить {plan.repeats}</span>
      <button class="link" disabled={busy || !history.length} onClick={()=>answer('undo')}>↶ Отменить</button>
    </div>
    {messages}
    {card ? <>
      <main class="travel travel-session">
        <section aria-live="polite">
          {card.topic}
          <Question card={card} shown={shown} reverse={reverse && (card.kind==='word' || card.kind==='phrase')} listen={listen}/>
        </section>
      </main>
      <AnswerBar shown={shown} reveal={()=>reveal(true)} grade={answer} suspend={()=>answer('known')}
        ivl={times} controls={controls} busy={busy}/>
    </> : <section class="center"><h2>Занятие завершено</h2><button class="primary" onClick={exit}>К началу</button></section>}
  </>;
  if (book) return <main class="travel">
      {messages}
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
  </main>;
  if (!data) return error ? messages : <p class="muted">Загрузка…</p>;
  const total=plan.queue.length;
  return <section class="center">
    {messages}
    <div class="folio">
      <div class="kicker">Текущий уровень</div>
      <h2>{current===undefined?'Курс пройден':levels[current].name}</h2>
      {plan.load && <Speedometer speed={plan.load.speed}/>}
      <div class="stats">
        <div><span class="num">{plan.repeats}</span><span class="label">повторить</span></div>
        <div><span class="num">{plan.fresh}</span><span class="label">новых</span></div>
      </div>
      {total ? <button class="primary big" onClick={()=>{
        remember([]); select(plan.next); navigate('session'); window.scrollTo(0,0);
      }}>{plan.done?'Продолжить':'Начать'} · {plural(total,'карточка','карточки','карточек')}</button> :
        <p>На сегодня всё. Возвращайтесь завтра!</p>}
    </div>
    <p><button class="link" onClick={()=>openBook(true)}>Разговорник · {phrases.length} карточек →</button></p>
    <button class="link" onClick={()=>navigate('settings')}>Темп и спидометр →</button>
    <div class="travel">
        <h2>Начато {started.size} из {phrases.length}</h2>
        {levels.map((l,i)=>{
          const cards = phrases.filter(p=>p.level===i);
          const count = cards.filter(p=>started.has(p.id)).length;
          return <div class="level" key={i} aria-current={current===i?'step':undefined}>
            <span>{i+1}. {l.name}</span><span>{count} / {cards.length}</span>
            <progress aria-label={l.name} value={count} max={cards.length}/>
          </div>;
        })}
    </div>
  </section>;
}
