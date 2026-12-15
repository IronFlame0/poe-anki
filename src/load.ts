import type { CardState } from './types';
import { nextDay, reviewQueue, startOfDay } from './review';

// Memoria's workload guard is independent of Anki's new-card default.
export const dailyCap=(speed:number)=>Math.max(50,Math.min(speed*2,100+speed,400));
export const BASE_NEW=20;
export const MAX_SPEED=300;
export const SPEED_STEP=25;
export const target=(speed:number)=>speed*BASE_NEW/100;
export const speedForWords=(words:number)=>words*100/BASE_NEW;
export const validSpeed=(value:unknown):value is number=>typeof value==='number' &&
  Number.isInteger(value) && value>=0 && value<=MAX_SPEED && Number.isInteger(target(value));

// Keep spare capacity for items that will be scheduled by intervening reviews.
export function allowance(old:number,peak:number,reserve:number,cap:number) {
  return Math.max(0,Math.min(target(MAX_SPEED),cap-old,
    Math.floor((cap-reserve-Math.max(old,peak))/2)));
}

export function workload(states:CardState[],now:Date,speed:number,reserveOverride?:number,cap=dailyCap(speed)) {
  const reserve=reserveOverride??cap/5;
  const q=reviewQueue(states,now);
  const day=startOfDay(now).toISOString();
  const end=now.toISOString();
  const bounds=[nextDay(now)];
  while(bounds.length<8) bounds.push(nextDay(bounds[bounds.length-1]));
  const dates=bounds.map(d=>d.toISOString());
  const week=Array<number>(7).fill(0);
  const seen=new Set<string>();
  for(const s of states){
    if(!s.reps || s.suspended) continue;
    if(s.lastReview && s.lastReview>=day && s.lastReview<=end) seen.add(s.cardId);
    if(s.due>=dates[0] && s.due<dates[7]){
      const index=dates.findIndex(d=>s.due<d)-1;
      week[index]++;
    }
  }
  const touched=seen.size;
  let deferred=0;
  const include=(s:CardState)=>{
    if(seen.has(s.cardId)) return true;
    if(seen.size>=cap){ deferred++;return false; }
    seen.add(s.cardId);
    return true;
  };
  const due=q.due.filter(include);
  const learningAhead=q.learningAhead.filter(include);
  const dueLearning=due.filter(s=>s.state===1 || s.state===3).length;
  week[0]+=deferred;
  const old=seen.size-q.newDoneToday;
  const peak=Math.max(...week);
  const ceiling=speed===0?0:allowance(old,peak,reserve,cap);
  const limit=Math.min(target(speed),ceiling);
  return {speed,cap,reserve,old,peak,week,deferred,touched,ceiling,limit,
    queue:{due,learningAhead,dueLearning,dueReview:due.length-dueLearning,newDoneToday:q.newDoneToday}};
}
