import { useEffect, useRef, useState } from 'preact/hooks';
import { nextCard, previewIntervals, today } from '../scheduler';
import * as log from '../log';
import { db } from '../storage/local';
import type { Rating, ReviewEvent, StoredCard } from '../types';
import { Marked, speak } from './text';

const GRADES: [Rating, string][] = [[1, 'Again'], [2, 'Hard'], [3, 'Good'], [4, 'Easy']];

export function SessionScreen({ onExit }: { onExit: () => void }) {
  const [card, setCard] = useState<StoredCard | null | undefined>(undefined);
  const [shown, setShown] = useState(false);
  const [ivl, setIvl] = useState<Record<number, string>>({});
  const [left, setLeft] = useState({ due: 0, fresh: 0 });
  const [history, setHistory] = useState<ReviewEvent[]>([]);
  const busy = useRef(false);

  const show = async (c?: StoredCard) => {
    const next = c ?? (await nextCard());
    const t = await today();
    setLeft({ due: t.due.length, fresh: t.newCards.length });
    setShown(false);
    setCard(next ?? null);
    if (next) setIvl(await previewIntervals(next.id));
  };
  useEffect(() => { show(); }, []);

  const act = async (fn: () => Promise<ReviewEvent | void>, then?: StoredCard) => {
    if (busy.current) return;
    busy.current = true;
    try {
      const ev = await fn();
      if (ev) setHistory(h => [...h, ev]);
      await show(then);
    } finally { busy.current = false; }
  };

  const grade = (r: Rating) => card && shown && act(() => log.review(card.id, r));
  const suspend = () => card && act(() => log.suspend(card.id));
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
      if (e.target instanceof HTMLInputElement) return;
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
        <button class="link" onClick={onExit}>← Назад</button>
        <span class="counts"><b class="c-due">{left.due}</b> · <b class="c-new">{left.fresh}</b></span>
        <button class="link" disabled={!history.length} onClick={undo} title="Отменить (Ctrl/⌘+Z)">↶ Отменить</button>
      </div>

      {card === undefined && <p class="muted center">Загрузка…</p>}
      {card === null && (
        <div class="wrap center">
          <p class="ornament">✠</p>
          <p class="lead">На сейчас карточек нет. Возвращайтесь позже.</p>
          <div class="btns center-btns"><button class="primary" onClick={onExit}>К началу</button></div>
        </div>
      )}
      {card && (
        <article class="card" key={card.id}>
          <div class="front">
            <h2 class="word">{card.word}</h2>
            <p class="meta">
              {card.pos && <span class="pos">{card.pos}</span>}
              {card.ipa && <span class="ipa">{card.ipa}</span>}
              <button class="speak" aria-label="Произнести" onClick={() => speak(card.word)}>🔊</button>
            </p>
            {card.example && <p class="example"><Marked text={card.example} /></p>}
          </div>
          {shown && (
            <div class="back">
              <p class="ornament small">✠</p>
              {card.translation && <p class="translation">{card.translation}</p>}
              {card.synonyms?.length ? <p class="synonyms">{card.synonyms.join(', ')}</p> : null}
              {card.exampleTranslation && <p class="ex-tr">{card.exampleTranslation}</p>}
              {card.poeNote && <p class="poe-note"><span>У По:</span> {card.poeNote}</p>}
            </div>
          )}
          <p class="center"><button class="link quiet" onClick={suspend}>Знаю — не показывать</button></p>
        </article>
      )}

      {card && (
        <div class="answer-bar">
          {!shown ? (
            <button class="primary reveal" onClick={() => setShown(true)}>Показать ответ <kbd>пробел</kbd></button>
          ) : (
            <div class="grades">
              {GRADES.map(([r, label]) => (
                <button key={r} class={'grade g' + r} onClick={() => grade(r)}>
                  <span class="g-label">{label}</span>
                  <span class="g-ivl">{ivl[r]}</span>
                  <kbd>{r}</kbd>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
