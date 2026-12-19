import type { Rating } from '../types';
import { allowedAfterHint } from '../hints';
import './seals.css';

const ROMAN: Record<number, string> = { 1: 'I', 2: 'II', 3: 'III', 4: 'IV' };
const GRADES: [Rating, string][] = [[1, 'Снова'], [2, 'Трудно'], [3, 'Хорошо'], [4, 'Легко']];

export function AnswerBar({shown, reveal, grade, suspend, ivl, controls, hinted=false, busy=false,
  practiceLength, position=0, advance}: {
  shown:boolean; reveal:()=>void; grade:(r:Rating)=>void; suspend:()=>void;
  ivl:Record<number,string>; controls:import('preact').RefObject<HTMLDivElement | null>;
  hinted?:boolean; busy?:boolean; practiceLength?:number; position?:number; advance?:()=>void;
}) {
  return (
    <div class="answer-bar">
      {!shown ? (
        <button class="reveal-line" onClick={reveal}>
          <span class="rubric-label ink-line">Показать ответ</span>
          <kbd>пробел</kbd>
        </button>
      ) : practiceLength ? (
        <button class="reveal-line" onClick={advance}>{position+1===practiceLength?'Завершить':'Следующее слово'}</button>
      ) : (
        <><div class="known-row"><button class="known" disabled={busy || !allowedAfterHint(hinted,'known')} onClick={suspend}>Знаю — больше не повторять</button></div>
        <div class="seals" ref={controls}>
          {GRADES.map(([r, label]) => (
            <button key={r} disabled={busy || !allowedAfterHint(hinted,r)} class={'seal s' + r} onClick={() => grade(r)} aria-label={`${label}, ${ivl[r] ?? ''}`} title={`Клавиша ${r}`}>
              <span class="wax"><b>{ROMAN[r]}</b></span>
              <span class="rubric-label ink-line">{label}</span>
              <span class="s-ivl">{ivl[r]}</span>
            </button>
          ))}
        </div>
        </>
      )}
      <svg width="0" height="0" style="position:absolute" aria-hidden="true">
        <filter id="wax-rough"><feTurbulence type="fractalNoise" baseFrequency=".09" numOctaves={2} seed={7} /><feDisplacementMap in="SourceGraphic" scale={4} /></filter>
      </svg>
    </div>
  );
}
