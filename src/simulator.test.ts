import { expect, it } from 'vitest';
import { Simulation, dateFor } from '../simulator/engine';
import { nextDay } from './review';

it('показывает утром те же повторы, что и накануне, включая пропуски',()=>{
  const sim=new Simulation(5);
  const [first,second]=sim.queue().ids;
  sim.answer(first,4);
  sim.answer(second,5);
  for(let i=0;i<12;i++){
    const forecast=sim.queue(nextDay(sim.now));
    sim.move(dateFor(nextDay(sim.now),9));
    expect(sim.queue().due).toEqual(forecast.due);
    expect(sim.queue().ids).not.toContain(second);
  }
  expect(sim.queue().due.map(s=>s.cardId)).toContain(first);
});
it('сценарии на 30 дней не теряют лимит и не меняют пользовательские данные',()=>{
  for(let profile=0;profile<5;profile++){
    const sim=new Simulation(5);
    for(let i=0;i<30;i++){
      if(i) sim.move(dateFor(nextDay(sim.now),9));
      sim.auto(profile);
      expect(sim.stats.fresh).toBe(profile===4?6:profile===3&&sim.day%4===0?0:5);
      if(profile!==3) expect(sim.queue().next).toBeUndefined();
    }
  }
});

it('keeps the forecast aligned across the 04:00 boundary at higher speeds',()=>{
  const sim=new Simulation(5,200);
  for(let i=0;i<14;i++){
    sim.auto(0);
    expect(sim.queue().next).toBeUndefined();
    const boundary=nextDay(sim.now);
    const forecast=sim.queue(boundary);
    sim.move(new Date(+boundary-60000));
    expect(sim.queue().next).toBeUndefined();
    sim.move(dateFor(boundary,9));
    expect(sim.queue().due).toEqual(forecast.due);
    expect(sim.queue().ids).toEqual(forecast.ids);
  }
});

it('rechecks the queue as books unlock at 300% in the scaled benchmark',()=>{
  const sim=new Simulation(15,300,120,600);
  sim.now=new Date(2026,0,1,9);
  for(let day=1;day<=87;day++){
    if(day>1) sim.move(dateFor(nextDay(sim.now),9));
    sim.auto(0);
    expect(sim.queue().next).toBeUndefined();
  }
},20000);
