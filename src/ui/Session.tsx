import { useEffect, useRef, useState } from 'preact/hooks';
import { nextCard, previewIntervals, today } from '../scheduler';
import * as log from '../log';
import { db } from '../storage/local';
import type { Rating, ReviewEvent, StoredCard } from '../types';
import { Marked, speak } from './text';

function untilText(iso: string): string {
  const m = Math.ceil((new Date(iso).getTime() - Date.now()) / 60_000);
  if (m <= 0) return 'уже сейчас';
  if (m < 60) return `через ${m} мин`;
  return 'в ' + new Date(iso).toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' });
}

const GRADES: [Rating, string][] = [[1, 'Снова'], [2, 'Трудно'], [3, 'Хорошо'], [4, 'Легко']];

export function SessionScreen({ onExit }: { onExit: () => void }) {
  const [card, setCard] = useState<StoredCard | null | undefined>(undefined);
  const [shown, setShown] = useState(false);
  const [ivl, setIvl] = useState<Record<number, string>>({});
  const [left, setLeft] = useState({ fresh: 0, learning: 0, review: 0 });
  const [wait, setWait] = useState<string | undefined>();
  const [history, setHistory] = useState<ReviewEvent[]>([]);
  const busy = useRef(false);

  const show = async (c?: StoredCard, opts?: { justAnswered?: string; force?: boolean }) => {
    const n = c ? { card: c, waitUntil: undefined } : await nextCard(opts);
    const t = await today();
    setLeft({ fresh: t.newCards.length, learning: t.dueLearning + t.learningAhead.length, review: t.dueReview });
    if (n.card) setIvl(await previewIntervals(n.card.id));
    setShown(false);
    setWait(n.waitUntil);
    setCard(n.card ?? null);
  };
  useEffect(() => { show(); }, []);

  // Ждём карточку в обучении: как только срок наступит — показываем.
  useEffect(() => {
    if (card !== null || !wait) return;
    const id = setInterval(() => { if (Date.now() >= new Date(wait).getTime()) show(); }, 5000);
    return () => clearInterval(id);
  }, [card, wait]);

  const act = async (cardId: string, fn: () => Promise<ReviewEvent>) => {
    if (busy.current) return;
    busy.current = true;
    try {
      const ev = await fn();
      setHistory(h => [...h, ev]);
      await show(undefined, { justAnswered: cardId });
    } finally { busy.current = false; }
  };

  const grade = (r: Rating) => card && shown && act(card.id, () => log.review(card.id, r));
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
        <span class="counts" title="новые · в обучении · повторы">
          <b class="c-new">{left.fresh}</b> · <b class="c-learn">{left.learning}</b> · <b class="c-review">{left.review}</b>
        </span>
        <button class="link" disabled={!history.length} onClick={undo} title="Отменить (Ctrl/⌘+Z)">↶ Отменить</button>
      </div>

      {card === undefined && <p class="muted center">Загрузка…</p>}
      {card === null && (
        <div class="wrap center">
          <p class="ornament">✠</p>
          {wait ? (
            <>
              <p class="lead">
                Новые на сегодня закончились. Карточки в обучении вернутся, когда подойдёт срок:
                следующая — {untilText(wait)}. Страница покажет её сама.
              </p>
              <div class="btns center-btns">
                <button onClick={() => show(undefined, { force: true })}>Показать сейчас</button>
                <button class="primary" onClick={onExit}>К началу</button>
              </div>
            </>
          ) : (
            <>
              <p class="lead">На сегодня всё.</p>
              <div class="btns center-btns"><button class="primary" onClick={onExit}>К началу</button></div>
            </>
          )}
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
            <div class="strip">
              <button class="reveal" onClick={() => setShown(true)}>
                <span class="g-label">Показать ответ</span>
                <span class="g-ivl">коснитесь или нажмите пробел</span>
              </button>
            </div>
          ) : (
            <div class="strip grades">
              {GRADES.map(([r, label]) => (
                <button key={r} class={'g' + r} onClick={() => grade(r)}>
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
