import {allowance,workload} from '../src/load';
import { books, coverage, familiar, plan } from '../src/course';
import { nextDay, startOfDay, extraSize, reviewQueue, pickNext, replayCard } from '../src/review';
import type { CardState, ReviewEvent, Rating } from '../src/types';

export const profiles=['Обычный','Отличник','Забывчивый','Нерегулярный','Энтузиаст'];
export const grades=['Снова','Трудно','Хорошо','Легко','Знаю'];
export const word=(id:string)=>id.split(':').at(-1);
export function dateFor(d:Date,h:number,m=0){
  const result=new Date(d);
  result.setHours(h,m,0,0);
  return result;
}
export class Simulation {
  now=dateFor(new Date(),9);

  states=new Map<string,CardState>();
  history=new Map<string,ReviewEvent[]>();
  days=[{fresh:0,repeats:0}];
  extra?:string[];
  last?:string;
  readyDay?:number;
  seed=42;
  constructor(public limit=5,public speed?:number,public reserve?:number,public cap?:number){}
  static boundaryExample(){
    const s=new Simulation(5);
    s.now=dateFor(s.now,11,37);
    const id=s.queue().ids[0];
    s.answer(id,4);
    const due=new Date(s.states.get(id)!.due);
    s.move(new Date(+startOfDay(due)-60000));
    return s;
  }
  get day(){return this.days.length;}
  get stats(){return this.days[this.day-1];}
  move(to:Date){
    if(to<this.now) throw Error('Время можно двигать только вперёд.');
    for(let d=nextDay(this.now);d<=to;d=nextDay(d)){
      this.days.push({fresh:0,repeats:0});
      this.extra=undefined;
      this.last=undefined;
    }
    this.now=to;
  }
  queue(time=this.now){
    const states=[...this.states.values()];
    const load=this.speed===undefined?undefined:workload(states,time,this.speed,this.reserve,this.cap);
    const q=load?.queue??reviewQueue(states,time);
    const d=startOfDay(time);
    const serial=Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/86400000;
    const ids=this.extra && +d===+startOfDay(this.now)
      ? this.extra.filter(id=>!this.states.has(id)).slice(0,load?Math.max(0,load.ceiling-q.newDoneToday):undefined)
      : plan(states,{},[],q.newDoneToday,load?.limit??this.limit,serial).ids;
    const next=pickNext(q.due,q.learningAhead,ids[0],this.last);
    return {...q,ids,next,load};
  }
  bonus(){
    const q=this.queue();
    if(this.extra || q.next || q.newDoneToday!==(q.load?.limit??this.limit)) return [];
    if(q.load){
      if(!this.speed) return [];
      const d=nextDay(this.now);
      return plan([...this.states.values()],{},[],0,q.load.ceiling-q.newDoneToday,Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/86400000).ids;
    }
    const t=this.queue(nextDay(this.now));
    return t.ids.slice(0,extraSize(this.limit,t.due.length+t.learningAhead.length));
  }
  answer(id:string,r:number){
    const events=this.history.get(id)??[];
    const e:ReviewEvent={id:String(events.length),cardId:id,ts:this.now.toISOString(),device:'simulation',
      type:r===5?'suspend':'review',rating:r===5?undefined:r as Rating};
    if(r!==5) this.stats[events.length?'repeats':'fresh']++;
    events.push(e);
    this.history.set(id,events);
    this.states.set(id,replayCard(id,events));
    this.last=id;
    this.move(new Date(+this.now+5000));
  }
  readiness(){
    const value=coverage(books[0].words,familiar([...this.states.values()]))/10;
    if(value>=98) this.readyDay??=this.day;
    return value;
  }
  auto(profile:number){
    if(profile===3 && this.day%4===0 && !this.stats.fresh && !this.stats.repeats) return;
    const day=this.day;
    // Only already scheduled cards and today's answers can enter the repeat queue.
    const q=this.queue();
    const active=new Set([...q.due,...q.learningAhead].map(s=>s.cardId));
    let fresh=q.ids;
    const week=q.load?.week.slice();
    const boundaries=[nextDay(this.now)];
    while(boundaries.length<8) boundaries.push(nextDay(boundaries[boundaries.length-1]));
    const dates=boundaries.map(d=>d.toISOString());
    for(let i=0;i<5000 && this.day===day;i++){
      const {due,learningAhead}=reviewQueue([...active].map(id=>this.states.get(id)!),this.now);
      if(q.load && week && this.stats.fresh>=allowance(q.load.old,Math.max(...week),q.load.reserve,q.load.cap)) fresh=[];
      const id=pickNext(due,learningAhead,fresh[0],this.last);
      if(!id){
        // A completed book may unlock new cards during the same session.
        if(!this.extra && this.stats.fresh<(q.load?.limit??this.limit)){
          const unlocked=this.queue().ids;
          if(unlocked.length){fresh=unlocked;continue;}
        }
        if(profile===4 && !this.extra){
          const more=this.bonus();
          if(more.length){this.extra=more;fresh=[...more];continue;}
        }
        this.readiness();
        return;
      }
      if(id===fresh[0]) fresh.shift();
      this.seed=(Math.imul(this.seed,1664525)+1013904223)>>>0;
      const x=this.seed/4294967296;
      const [again,hard,good]=profile===1?[.02,.06,.3]:profile===2?[.24,.49,.93]:[.08,.22,.82];
      this.answer(id,x<again?1:x<hard?2:x<good?3:4);
      const dueAt=this.states.get(id)!.due;
      if(week && dueAt>=dates[0] && dueAt<dates[7]) week[dates.findIndex(d=>d>dueAt)-1]++;
      if(this.states.get(id)!.state===2) active.delete(id);
      else active.add(id);
    }
    if(this.day===day) throw Error('Слишком много ответов за день. Расчёт остановлен.');
  }
}
