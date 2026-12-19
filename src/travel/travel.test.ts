import 'fake-indexeddb/auto';
import { expect, it, vi, afterEach } from 'vitest';
import { byId, kinds, levels, original, phrases } from './phrases';
import { travelPlan } from './plan';
import Dexie from 'dexie';
import { LocalDb } from '../storage/local';
import { eventStates, totals } from '../storage/courseTotals';
import { rate, readStates, known, undo } from './store';
import { nextDay, replayCard } from '../review';

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it('has 1000 distinct bilingual exercises with complete prompts', () => {
  expect(phrases).toHaveLength(1000);
  expect(byId.size).toBe(1000);
  expect(new Set(phrases.map(p=>p.en.toLowerCase().replace(/[^a-z]/g,''))).size).toBe(1000);
  expect(Object.keys(kinds).map(k=>phrases.filter(p=>p.kind===k).length)).toEqual([250,350,150,150,100]);
  for (const p of phrases) {
    expect(p.en && p.ru && p.topic && !p.en.includes('…') && !p.ru.includes('…')).toBe(true);
    if (p.kind==='pattern') expect(p.frame?.includes('…') && !!p.note).toBe(true);
    if (p.kind==='word') expect(p.example?.length).toBe(2);
    if (p.kind==='reply') expect(byId.get('travel:'+p.prompt)?.kind).toBe('audio');
  }
});

it('cycles through topics within every level and mixes short sessions', () => {
  expect(levels.map((_,i)=>phrases.filter(p=>p.level===i).length)).toEqual([100,250,300,350]);
  for (let i=0; i<levels.length; i++) {
    const block = phrases.filter(p=>p.level===i);
    expect(new Set(block.map(p=>p.topic)).size).toBeGreaterThanOrEqual(25);
    for (let j=0; j+5<=block.length; j+=5) {
      const batch = block.slice(j,j+5);
      expect(new Set(batch.map(p=>p.topic)).size).toBeGreaterThanOrEqual(3);
      expect(new Set(batch.map(p=>p.kind)).size).toBeGreaterThanOrEqual(2);
    }
  }
});

it('keeps all legacy IDs and never reissues started phrases as new', () => {
  const now = new Date(2026, 11, 19, 12);
  expect(original).toHaveLength(100);
  const states = original.map(p=>{
    expect(byId.get('travel:'+p.en)?.ru).toBe(p.ru);
    return replayCard(p.id,[{id:'0',cardId:p.id,device:'local',type:'review',rating:1,ts:'2026-12-14T12:00:00Z'}]);
  });
  const plan = travelPlan(states, now);
  expect(plan.repeats).toBe(100);
  expect(new Set(plan.queue).size).toBe(115);
  expect(plan.queue.slice(0,100).sort()).toEqual(original.map(p=>p.id).sort());
});

it('migrates overlapping legacy IDs and retains explicit pace and dates',async()=>{
  vi.stubGlobal('localStorage',{getItem:()=> '10'});
  const legacy=new Dexie('memoria-travel');
  legacy.version(1).stores({histories:'id'});
  for(const {id} of original.slice(0,2)) {
    await legacy.table('histories').put({id,events:[{id:'0',cardId:id,type:'review',rating:3,
      ts:'2026-12-18T10:00:00.000Z',device:'local'}]});
  }
  legacy.close();
  const migrated = new LocalDb(true);
  expect(await migrated.events.count()).toBe(2);
  expect((await migrated.cardState.toArray()).map(s=>s.firstReview)).toEqual(Array(2).fill('2026-12-18T10:00:00.000Z'));
  expect((await migrated.meta.get('settings'))?.value).toEqual({newPerDay:10});
  migrated.close();
});

it('persists ratings, suspension and undo with the same pace rules as Poe', async () => {
  vi.useFakeTimers({toFake:['Date']});
  const now = new Date(2026,11,19,12);
  vi.setSystemTime(now);
  const {queue} = travelPlan(await readStates());
  expect(queue).toHaveLength(15);
  const event = await known(queue[0]);
  expect(travelPlan(await readStates()).queue).not.toContain(queue[0]);
  const cancel = await undo(event);
  expect(totals(eventStates([event]))).toEqual({learning:0,learned:1});
  expect(totals(eventStates([cancel,event]))).toEqual({learning:0,learned:0});
  expect(travelPlan(await readStates()).next).toBe(queue[0]);
  for (const id of queue.slice(0,8)) await rate(id, 1);
  const states = await readStates();
  expect(travelPlan(states)).toMatchObject({done:8, fresh:7, repeats:8});
  expect(travelPlan(states,now,{newPerDay:10}).fresh).toBe(2);
  expect(travelPlan(states,now,{newPerDay:30,previous:15,from:nextDay(now).toISOString()}).fresh).toBe(7);
  expect(travelPlan(states,now,{newPerDay:30,speed:0})).toMatchObject({fresh:0,repeats:8});
  expect(travelPlan(states,now,{newPerDay:30,speed:300}).fresh).toBe(52);
  expect(travelPlan(states,nextDay(now)).fresh).toBe(15);
});
