import { TipCard } from './Tip';
import { songContext } from '../catalog';
import { enabledSongs } from '../course';
import { lazy, Suspense } from 'preact/compat';
const Report = lazy(async()=>({default:(await import('./Account')).Report}));
import { useEffect, useRef, useState } from 'preact/hooks';
import { nextCard, previewIntervals, today } from '../scheduler';
import { Finished } from './Finished';
import * as log from '../log';
import { db } from '../storage/local';
import type { Rating, ReviewEvent, StoredCard } from '../types';
import { Voice } from './Voice';
import { Marked } from './text';
import './seals.css';
import { stamp, turn } from './turn';

const ipa:Record<string,string> = {close:'/kləʊz/',use:'/juːz/',lead:'/liːd/',tear:'/tɪə/'};
const ROMAN: Record<number, string> = { 1: 'I', 2: 'II', 3: 'III', 4: 'IV' };
const GRADES: [Rating, string][] = [[1, 'Снова'], [2, 'Трудно'], [3, 'Хорошо'], [4, 'Легко']];

export function SessionScreen({ onExit,navigate }: { onExit: () => void; navigate:(page:'settings'|'friends')=>void }) {
  const [card, setCard] = useState<StoredCard | null | undefined>(undefined);
  const example = card?.exampleTranslation && card.example ? [card.example,card.exampleTranslation] : undefined;
  const context=card && songContext(card.id,enabledSongs());
  const definition=context?.translation ? context : card;
  const forms=context?.forms && context.forms!==card?.word ? context.forms : card?.forms;
  const [report,setReport]=useState(false);
  const [hint, setHint] = useState(false);
  const [shown, setShown] = useState(false);
  const [ivl, setIvl] = useState<Record<number, string>>({});
  const [left, setLeft] = useState({ fresh: 0, learning: 0, review: 0 });

  const [history, setHistory] = useState<ReviewEvent[]>([]);
  const busy = useRef(false);
  const page = useRef<HTMLElement>(null);
  const controls = useRef<HTMLDivElement>(null);

  const show = async (c?: StoredCard, opts?: { justAnswered?: string }) => {
    const n = c ? { card: c } : await nextCard(opts);
    const t = await today();
    setLeft({ fresh: t.newCards.length, learning: t.dueLearning + t.learningAhead.length, review: t.dueReview });
    if (n.card) setIvl(await previewIntervals(n.card.id));
    if (c || opts) turn(page.current, !!c);
    setHint(false);
    setReport(false);
    setShown(false);
    setCard(n.card ?? null);
  };
  useEffect(() => { show(); }, []);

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

  const grade = (r: Rating) => card && shown && act(card.id, () => log.review(card.id, r), r);
  const suspend = () => card && act(card.id, () => log.suspend(card.id));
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
      if ((e.key === ' ' || e.key === 'Enter') && e.target instanceof HTMLElement && e.target.closest('.example-hint, .known, .speak')) return;
      if (e.target instanceof HTMLElement && e.target.closest('.report')) return;
      if (busy.current || e.repeat || e.target instanceof HTMLInputElement) return;
      if (!card && (e.key === ' ' || e.key === 'Enter')) return;
      if ((e.metaKey || e.ctrlKey) && e.key === 'z') { e.preventDefault(); undo(); return; }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!shown) setShown(true); else grade(3); }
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
        <span class="counts" title="новые · в обучении · повторы">
          <b class="c-new">{left.fresh}</b> · <b class="c-learn">{left.learning}</b> · <b class="c-review">{left.review}</b>
        </span>
        <button class="link" disabled={!history.length} onClick={undo} title="Отменить (Ctrl/⌘+Z)">↶ Отменить</button>
      </div>

      {card === undefined && <p class="muted center">Загрузка…</p>}
      {card === null && (
        <section class="wrap center" ref={page}>
          <TipCard navigate={navigate} finished/>
          <Finished />
          <div class="btns center-btns"><button class="primary" onClick={onExit}>К началу</button></div>
        </section>
      )}
      {card && (
        <article class="card" ref={page} key={card.id}>
          <div class="front">
            <h2 class="word">{card.word}</h2>
            <p class="meta">
              {definition?.pos && <span class="pos">{definition?.pos}</span>}
              {card.ipa && <span class="ipa">{ipa[card.word] ?? card.ipa}</span>}
              <Voice word={card.word} />
            </p>
            {example?.[0] && <p class="example"><Marked text={example?.[0]} /></p>}
            {example?.[1] && (shown || hint
              ? <p class="ex-tr" lang="ru">{example?.[1]}</p>
              : <button type="button" class="link example-hint" onClick={() => setHint(true)}>Перевести пример</button>)}
          </div>
          {shown && (
            <div class="back">
              <p class="ornament small">✠</p>
              {definition?.translation && <p class="translation">{definition?.translation}</p>}
              {card.synonyms?.length ? <p class="synonyms">{card.synonyms.join(', ')}</p> : null}
              {forms && <p class="muted">Формы · {forms}</p>}
              {report ? <Suspense fallback={<p>Загрузка…</p>}><Report cardId={card.id} word={card.word} /></Suspense>
                : <button class="link report" onClick={()=>setReport(true)}>Сообщить об ошибке</button>}
              {card.poeNote && <p class="poe-note"><span>У По:</span> {card.poeNote}</p>}
            </div>
          )}
        </article>
      )}

      {card && (
        <div class="answer-bar">
          {!shown ? (
            <button class="reveal-line" onClick={() => setShown(true)}>
              <span class="rubric-label ink-line">Показать ответ</span>
              <kbd>пробел</kbd>
            </button>
          ) : (
            <><div class="seals" ref={controls}>
              {GRADES.map(([r, label]) => (
                <button key={r} class={'seal s' + r} onClick={() => grade(r)} aria-label={`${label}, ${ivl[r] ?? ''}`} title={`Клавиша ${r}`}>
                  <span class="wax"><b>{ROMAN[r]}</b></span>
                  <span class="rubric-label ink-line">{label}</span>
                  <span class="s-ivl">{ivl[r]}</span>
                </button>
              ))}
            </div>
            <button class="known" onClick={suspend}>Знаю — не показывать</button></>
          )}
          <svg width="0" height="0" style="position:absolute" aria-hidden="true">
            <filter id="wax-rough"><feTurbulence type="fractalNoise" baseFrequency=".09" numOctaves={2} seed={7} /><feDisplacementMap in="SourceGraphic" scale={4} /></filter>
          </svg>
        </div>
      )}
    </div>
  );
}
