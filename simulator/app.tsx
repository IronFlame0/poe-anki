import {speedForWords,target} from '../src/load';
import {MAX_NEW} from '../src/review';
import { Speedometer } from '../src/ui/Speedometer';
import { render } from 'preact';
import { useState } from 'preact/hooks';
import dataUrl from '../src/course.json?url';
import { installCourse,type Course } from '../src/course';
import { intervals,nextDay,startOfDay } from '../src/review';
import { Simulation,profiles,grades,word,dateFor } from './engine';
import './style.css';

const response=await fetch(dataUrl);
if(!response.ok) throw new Error('Словарь недоступен');
installCourse(await response.json() as Course);
const clock=(d:Date)=>d.toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'});
const date=(d:Date)=>d.toLocaleDateString('ru-RU',{day:'numeric',month:'short'});
function App(){
  const [s,reset]=useState(()=>new Simulation());
  const [profile,choose]=useState(0);
  const [duration,span]=useState(7);
  const [running,run]=useState(false);
  const [error,fail]=useState('');
  const [filter,search]=useState('');
  const [,draw]=useState(0);
  const refresh=()=>draw(n=>n+1);
  const q=s.queue(), tomorrow=s.queue(nextDay(s.now)), bonus=s.bonus();
  const repeat=q.due.length+q.learningAhead.length;
  const upcoming=[...tomorrow.due,...tomorrow.learningAhead].map(x=>x.cardId);
  const ids=[...new Set([...q.due.map(x=>x.cardId),...q.ids,...q.learningAhead.map(x=>x.cardId),...[...s.history.keys()].reverse()])];
  const rows=ids.filter(id=>word(id)?.includes(filter.toLowerCase()));
  const values=s.days.map(d=>d.fresh+d.repeats);
  const peak=Math.max(...values);
  const known=[...s.states.values()].filter(c=>c.suspended||c.scheduledDays>=21).length;
  const progress=s.readiness();
  function move(to:Date){s.move(to);refresh();}
  function skip(minutes:number){move(new Date(+s.now+minutes*60000));}
  async function simulate(n:number){
    run(true);fail('');
    try{
      for(let i=0;i<n;i++){
        if(i) s.move(dateFor(nextDay(s.now),9));
        s.auto(profile);
        if(i%7===0){refresh();await new Promise(resolve=>setTimeout(resolve,0));}
      }
    }catch(e){fail(String(e));}
    finally{run(false);refresh();}
  }
  function answer(id:string,g:number){s.answer(id,g);refresh();}
  const boundary=nextDay(s.now);
  return <>
    <header><div><small>MEMORIA　 /　 ЛОКАЛЬНО</small><h1>Симулятор занятий</h1></div>
    <button disabled={running} onClick={()=>{reset(new Simulation(s.limit,s.speed));search('');fail('');}}>Начать заново</button></header>
    <p>База и книги По · без синхронизации. При обновлении страницы тестовая история сбросится.</p>
    {error && <p role="alert">{error}</p>}
    <fieldset disabled={running}>
    <button onClick={()=>{reset(Simulation.boundaryExample());search('');fail('');}}>Новый пример · повторение в 11:37</button>
    <section>
      <div class="line"><h2>День {s.day} · {date(s.now)} · {clock(s.now)}</h2>
      <label class="pace-switch"><input type="checkbox" checked={s.speed!==undefined} onChange={e=>{
        if(s.speed!==undefined) s.limit=Math.min(MAX_NEW,target(s.speed));
        s.speed=e.currentTarget.checked?speedForWords(s.limit):undefined;s.extra=undefined;refresh();
      }}/>Спидометр · эксперимент</label>
      {s.speed===undefined&&<label>Новых в день <select value={s.limit} onChange={e=>{s.limit=+e.currentTarget.value;refresh();}}>
        {Array.from({length:31},(_,i)=><option value={i}>{i}</option>)}</select></label>}</div>
      {q.load&&<>
        <Speedometer speed={q.load.speed} change={v=>{s.speed=v;refresh();}}/>
        <p>Лимит · {q.load.cap}　Старых сегодня · {q.load.old}　Предел новых с запасом · {q.load.ceiling}　Отложено · {q.load.deferred}</p>
        <p>Повторы на 7 дней с завтра · {q.load.week.join(' / ')}</p>
      </>}
      <div class="line">
        <button onClick={()=>skip(10)}>+10 минут</button><button onClick={()=>skip(60)}>+1 час</button>
        <button disabled={+s.now>=+boundary-60000} onClick={()=>move(new Date(+boundary-60000))}>До 03:59</button>
        <button onClick={()=>move(boundary)}>До 04:00</button>
        <button class="gold" onClick={()=>move(dateFor(boundary,9))}>Следующий день · 09:00</button>
      </div>
    </section>
    <div class="metrics">
      {[[q.ids.length,'новых осталось'],[repeat,'повторить'],[q.dueLearning+q.learningAhead.length,'из них в обучении'],[upcoming.length,'повторов завтра']].map(([n,label])=><div><b>{n}</b>{label}</div>)}
    </div>
    <section>
      <h2>Очередь сегодня</h2>
      <p>Каждая оценка занимает 5 секунд. Дневные повторы доступны с 04:00, в скобках — исходное время FSRS.</p>
      {q.next && <p>Следующее по плану — <strong>{word(q.next)}</strong></p>}
      {!q.next && <div class="line"><strong>На сегодня всё</strong>{bonus.length>0&&<button onClick={()=>{s.extra=bonus;refresh();}}>Ещё · {bonus.length}</button>}</div>}
      <input type="search" placeholder="Найти слово" aria-label="Найти слово" value={filter} onInput={e=>search(e.currentTarget.value)}/>
      {rows.slice(0,80).map(id=>{
        const state=s.states.get(id),last=s.history.get(id)?.at(-1);
        const available=q.ids.includes(id)||q.due.some(c=>c.cardId===id)||q.learningAhead.some(c=>c.cardId===id);
        const times=available?intervals(state,s.now):{};
        const due=state && new Date(state.due);
        const when=due && state?.state===2?startOfDay(due):due;
        return <article key={id}>
          <div class="line"><strong>{word(id)}</strong>
            <span>{last ? grades[(last.rating??5)-1]:'Новое'}{state?.suspended?' · исключено':when && ' · '+date(when)+' в '+clock(when)+(state?.state===2 && due ? ' (FSRS '+clock(due)+')':'')}</span>
          </div>
          {available&&<div class="grades">{grades.map((label,i)=><button onClick={()=>answer(id,i+1)}>{label}<small>{times[i+1]}</small></button>)}</div>}
        </article>;
      })}
      {rows.length>80&&<p>Первые 80 из {rows.length}. Для остальных используй поиск.</p>}
      <details open><summary>Завтра · {upcoming.length} повторений и {tomorrow.ids.length} новых</summary>
        <p>Повторы с учётом незакрытых сегодня — {upcoming.map(word).join(', ')||'нет'}</p>
        <p>Новые — {tomorrow.ids.map(word).join(', ')||'нет'}</p>
      </details>
    </section>
    <section><h2>Автоматический прогон</h2>
      <div class="line">
        <select aria-label="Сценарий" value={profile} onChange={e=>choose(+e.currentTarget.value)}>{profiles.map((p,i)=><option value={i}>{p}</option>)}</select>
        <button onClick={()=>simulate(1)}>Завершить день</button>
        <select aria-label="Длительность" value={duration} onChange={e=>span(+e.currentTarget.value)}>{[7,30,90,365].map(n=><option value={n}>{n} дн.</option>)}</select>
        <button class="gold" onClick={()=>simulate(duration)}>{running?'Расчёт…':'Запустить'}</button>
      </div>
      <p>Прогон включает текущий день. Нерегулярный читатель пропускает каждый четвёртый день. Энтузиаст берёт дополнительную порцию.</p>
      <div class="chart">{s.days.map((d,i)=><div title={'День '+(i+1)+' · новых '+d.fresh+' · повторов '+d.repeats}>
        <i style={{height:100*d.repeats/(peak||1)+'%'}}/><b style={{height:100*d.fresh/(peak||1)+'%'}}/>
      </div>)}</div>
      <p><strong>Новые · {s.days.reduce((a,d)=>a+d.fresh,0)}</strong>　<em>Повторные оценки · {s.days.reduce((a,d)=>a+d.repeats,0)}</em></p>
      <p>Всего оценок · {values.reduce((a,b)=>a+b,0)}　Пик за день · {peak}　Выучено · {known}</p>
      <p>The Tell-Tale Heart · знакомо {progress}% · {s.readyDay?'готовность достигнута на день '+s.readyDay:'цель 98% ещё не достигнута'}</p>
    </section></fieldset>
  </>;
}
render(<App/>,document.querySelector('main')!);
