import {lessonFor,allowedAfterHint,type ContextIndex,type PoeExtras} from '../hints';
import { ActiveTime } from '../activeTime';
import { TipCard } from './Tip';
import { songContext } from '../catalog';
import { enabledSongs } from '../course';
import { useEffect, useRef, useState } from 'preact/hooks';
import { nextCard, previewIntervals, today } from '../scheduler';
import { Finished } from './Finished';
import * as log from '../log';
import { db } from '../storage/local';
import type { Rating, ReviewEvent, StoredCard } from '../types';
import { Voice } from './Voice';
import { Marked } from './text';
import { AnswerBar } from './AnswerBar';
import { stamp, turn } from './turn';

const ipa:Record<string,string> = {close:'/kləʊz/',use:'/juːz/',lead:'/liːd/',tear:'/tɪə/'};
export function SessionScreen({ onExit,navigate,practice,listening,onStart,notice }: { listening?:boolean; notice?:import('preact').ComponentChildren; practice?:StoredCard[]; onStart:(practice?:StoredCard[],listening?:boolean)=>void; onExit: () => void; navigate:(page:'settings'|'friends')=>void }) {
  const [card, setCard] = useState<StoredCard | null | undefined>(undefined);
  const [hinted,setHinted]=useState(false);
  const [extras,setExtras]=useState<PoeExtras>();
  const [examples,setExamples]=useState<ContextIndex>();
  useEffect(()=>{
    const load=async()=>{
      const merge=(data:{default:ContextIndex})=>setExamples(current=>({...current,...data.default}));
      await import('../early-context.json').then(merge).catch(error=>console.warn('Starter examples unavailable',error));
      await Promise.all([
        import('../context.json').then(merge).catch(error=>console.warn('Examples unavailable',error)),
        import('../poe-extra.json').then(data=>setExtras(data.default)).catch(error=>console.warn('Poe dictionary unavailable',error)),
      ]);
    };
    load();
    window.addEventListener('online',load);
    return ()=>window.removeEventListener('online',load);
  },[]);
  const context=card && songContext(card.id,enabledSongs());
  const definition=context?.translation ? context : card;
  const {pairs,definitions}=definition ? lessonFor(definition,examples,card??undefined,extras) : {pairs:[],definitions:[]};
  const forms=context?.forms && context.forms!==card?.word ? context.forms : card?.forms;
  const [shown, setShown] = useState(false);
  const hidden=listening && !shown;
  const [ivl, setIvl] = useState<Record<number, string>>({});
  const [left, setLeft] = useState({ fresh: 0, learning: 0, review: 0 });

  const [history, setHistory] = useState<ReviewEvent[]>([]);
  const timer=useRef(new ActiveTime());
  const measure=()=>timer.current.tick(performance.now(),!document.hidden);
  useEffect(()=>{
    const pause=()=>timer.current.tick(performance.now(),false);
    document.addEventListener('visibilitychange',measure);
    window.addEventListener('blur',pause);
    window.addEventListener('focus',measure);
    return ()=>{
      document.removeEventListener('visibilitychange',measure);
      window.removeEventListener('blur',pause);
      window.removeEventListener('focus',measure);
    };
  },[]);
  const busy = useRef(false);
  const page = useRef<HTMLElement>(null);
  const controls = useRef<HTMLDivElement>(null);

  const position = useRef(0);
  const show = async (c?: StoredCard, opts?: { justAnswered?: string }) => {
    const n = c ? { card: c } : await nextCard(opts);
    const t = await today();
    setLeft({ fresh: t.newCards.length, learning: t.dueLearning + t.learningAhead.length, review: t.dueReview });
    if (n.card) setIvl(await previewIntervals(n.card.id));
    if (c || opts) turn(page.current, !!c);
    readyAt.current=performance.now()+300;
    setHinted(false);
    setShown(false);
    timer.current.reset(performance.now(),!document.hidden);
    setCard(n.card ?? null);
  };
  useEffect(() => { if(practice) setCard(practice[0]); else show(); }, []);

  const act = async (cardId: string, fn: () => Promise<ReviewEvent>, rating?: Rating) => {
    if (busy.current) return;
    busy.current = true;
    try {
      const [ev] = await Promise.all([
        fn(), rating ? stamp(controls.current?.querySelector<HTMLElement>('.s' + rating + ' .wax')) : undefined,
      ]);
      setHistory(h => [...h, ev]);
      await show(undefined, { justAnswered: cardId });
    } finally { busy.current = false; }
  };

  const readyAt = useRef(0);
  const reveal = () => {
    if (shown || busy.current || performance.now()<readyAt.current) return;
    measure(); readyAt.current = performance.now() + 300; setShown(true); };
  const advance = () => {
    if (!practice || !shown || performance.now()<readyAt.current) return;
    turn(page.current,false);
    readyAt.current=performance.now()+300;
    setHinted(false);
    setShown(false);
    setCard(practice[++position.current] ?? null);
  };
  const grade = (r: Rating) => !practice && card && shown && allowedAfterHint(hinted,r) && performance.now() >= readyAt.current && act(card.id, () => log.review(card.id, r, measure(), hinted), r);
  const suspend = () => card && shown && allowedAfterHint(hinted,'known') && performance.now() >= readyAt.current && act(card.id, () => log.suspend(card.id));
  const undo = async () => {
    const last = history[history.length - 1];
    if (!last || busy.current) return;
    busy.current = true;
    try {
      await log.undo(last);
      setHistory(h => h.slice(0, -1));
      const c = await db.cards.get(last.cardId);
      await show(c);
    } finally { busy.current = false; }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === ' ' || e.key === 'Enter') && e.target instanceof HTMLElement && e.target.closest('.known, .speak, .hint')) return;
      if (busy.current || e.repeat || e.target instanceof HTMLInputElement) return;
      if (!card && (e.key === ' ' || e.key === 'Enter')) return;
      if ((e.metaKey || e.ctrlKey) && e.key === 'z') { e.preventDefault(); undo(); return; }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!shown) reveal(); else if(practice) advance(); else grade(3); }
      else if (['1', '2', '3', '4'].includes(e.key)) grade(Number(e.key) as Rating);
      else if (e.key === 'u' || e.key === 'г') undo();
      else if (e.key === 'Escape') onExit();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div class="session">
      <div class="session-bar">
        {card ? <button class="link" onClick={onExit}>Прерваться</button>
          : <button class="link" onClick={onExit}>← Назад</button>}
        {practice ? <span>{listening?'На слух':'Закрепление'} · {Math.min(position.current+1,practice.length)} / {practice.length}</span> : <><span class="counts" title="новые · в обучении · повторы">
          <b class="c-new">{left.fresh}</b> · <b class="c-learn">{left.learning}</b> · <b class="c-review">{left.review}</b>
        </span>
        <button class="link" disabled={!history.length} onClick={undo} title="Отменить (Ctrl/⌘+Z)">↶ Отменить</button></>}
      </div>

      {card === undefined && <p class="muted center">Загрузка…</p>}
      {card === null && (
        <section class="wrap center" ref={page}>
          {notice}
          {practice ? <h2>{listening?'Аудирование завершено':'Закрепление завершено'}</h2> : <><TipCard navigate={navigate} finished/>
          <Finished onStart={onStart}/></>}
          <div class="btns center-btns"><button class="primary" onClick={onExit}>К началу</button></div>
        </section>
      )}
      {card && (
        <article class="card" ref={page} key={card.id}>
          <div class="front">
            <h2 class="word">{hidden?'На слух':card.word}</h2>
            <p class="meta">
              {!hidden && definition?.pos && <span class="pos">{definition?.pos}</span>}
              {!hidden && card.ipa && <span class="ipa">{ipa[card.word] ?? card.ipa}</span>}
              <Voice word={card.word} auto={listening} />
            </p>
            {hidden && pairs.map(({en},i)=><p key={en}>Пример {i+1} <Voice word={en.replaceAll('**','')} label={`Произнести пример ${i+1}`} /></p>)}
            {!listening && pairs.length>0 && !shown && !hinted && <button class="hint" onClick={()=>{
              if(busy.current || performance.now()<readyAt.current) return;
              readyAt.current=performance.now()+300;
              setHinted(true);
            }}>Подсказка</button>}
            {(hinted || shown) && pairs.map(({en,ru,pos},i)=><div key={en}>
              <p class="example" lang="en">
                {pos && <span class="pos" lang="ru">{pos} </span>}
                <Marked text={en} /> <Voice word={en.replaceAll('**','')} label={`Произнести пример ${i+1}`} />
              </p>
              {shown && <p class="ex-tr" lang="ru">{ru}</p>}
            </div>)}
          </div>
          {shown && (
            <div class="back">
              <p class="ornament small">✠</p>
              {definitions.map(([pos,text])=>text && <p class="translation" key={pos}>
                {definitions.length>1 && <span class="pos">{pos} </span>}{text}
              </p>)}
              {card.synonyms?.length ? <p class="synonyms">{card.synonyms.join(', ')}</p> : null}
              {forms && <p class="muted">Формы · {forms}</p>}
              {card.poeNote && <p class="poe-note"><span>У По:</span> {card.poeNote}</p>}
            </div>
          )}
        </article>
      )}

      {card && (
        <AnswerBar shown={shown} reveal={reveal} grade={grade} suspend={suspend} ivl={ivl}
          controls={controls} hinted={hinted} practiceLength={practice?.length} position={position.current} advance={advance}/>
      )}
    </div>
  );
}
