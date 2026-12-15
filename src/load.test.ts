import {describe, it, expect} from 'vitest';
import {workload,validSpeed,target} from './load';
import {nextDay,replayCard} from './review';

const now=new Date(2026,11,15,9);
const date=(offset:number)=>new Date(2026,11,15+offset,9).toISOString();
const cards=(n:number,offset=0)=>Array.from({length:n},(_,i)=>({
  ...replayCard(String(i),[]),reps:2,state:2,lastReview:date(-3),firstReview:date(-5),due:date(offset)
}));
describe('adaptive workload',()=>{
  it('converts speed to a new-word target',()=>{
    expect(workload([],now,100).limit).toBe(20);
    expect(workload([],now,200).limit).toBe(40);
    for(const speed of [0,25,100,200,300]){
      expect(validSpeed(speed)).toBe(true);
      expect(workload([],now,speed).limit).toBe(target(speed));
    }
    for(const invalid of [-25,16,325,NaN,'100']) expect(validSpeed(invalid)).toBe(false);
  });
  it.each([[0,50],[5,50],[25,50],[50,100],[95,190],[100,200],[150,250],[200,300],[250,350],[300,400]])('at %i percent limits the actual queue to %i cards',(speed,cap)=>{
    const w=workload(cards(425,-1),now,speed);
    expect(w.cap).toBe(cap);
    expect(w.queue.due).toHaveLength(cap);
    expect(w.deferred).toBe(425-cap);
    expect(w.limit).toBe(0);
    expect(w.reserve).toBe(cap/5);
  });
  it('accounts for current and scheduled peaks up to seven days ahead',()=>{
    for(const offset of [0,1,7]) expect(workload(cards(126,offset),now,100).limit).toBe(17);
    expect(workload(cards(126,8),now,200).limit).toBe(40);
    expect(workload(cards(160,1),now,100).limit).toBe(0);
  });
  it('does not refill completed slots, keeps learning and carries debt forward',()=>{
    const states=cards(225,-1);
    for(const s of states.slice(0,200)){s.lastReview=date(0);s.due=date(3);}
    states[0].state=1;
    states[0].due=new Date(+now+60000).toISOString();
    const w=workload(states,now,100);
    expect(w.deferred).toBe(25);
    expect(w.queue.learningAhead).toHaveLength(1);
    expect(w.week[0]).toBe(25);
    expect(w.limit).toBe(0);
    expect(workload(states,nextDay(now),100).queue.due).toHaveLength(26);
  });
});
