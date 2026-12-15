import type { CardState } from './types';
import { nextDay, reviewQueue, startOfDay } from './review';

export const DAILY_CAP=200;
export const MAX_SPEED=300;
export const SPEED_STEP=25;
export const target=(speed:number)=>speed/5;
export const validSpeed=(value:unknown):value is number=>typeof value==='number' &&
  Number.isInteger(value) && value>=0 && value<=MAX_SPEED && value%SPEED_STEP===0;

// Keep spare capacity for items that will be scheduled by intervening reviews.
export const RESERVE=40;
export function allowance(old:number,peak:number,reserve=RESERVE) {
  return Math.max(0,Math.min(target(MAX_SPEED),DAILY_CAP-old,
    Math.floor((DAILY_CAP-reserve-Math.max(old,peak))/2)));
}

export function workload(states:CardState[],now:Date,speed:number,reserve=RESERVE) {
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
    if(seen.size>=DAILY_CAP){ deferred++;return false; }
    seen.add(s.cardId);
    return true;
  };
  const due=q.due.filter(include);
  const learningAhead=q.learningAhead.filter(include);
  const dueLearning=due.filter(s=>s.state===1 || s.state===3).length;
  week[0]+=deferred;
  const old=seen.size-q.newDoneToday;
  const peak=Math.max(...week);
  const ceiling=allowance(old,peak,reserve);
  const limit=Math.min(target(speed),ceiling);
  return {speed,old,peak,week,deferred,touched,ceiling,limit,
    queue:{due,learningAhead,dueLearning,dueReview:due.length-dueLearning,newDoneToday:q.newDoneToday}};
}
