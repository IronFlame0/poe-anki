import 'fake-indexeddb/auto';
import { expect, it, vi } from 'vitest';
import { mergeEvents } from '../storage/events';
import { db } from '../storage/local';
import { connectAccount, sync } from '../storage/sync';
import { cloud } from '../storage/cloud';
import type { ReviewEvent } from '../types';

vi.mock('../mode',()=>({travel:true,changeKey:'travel:changed'}));
vi.mock('../storage/cloud',()=>({cloud:{
  auth:{getSession:async()=>({data:{session:{user:{id:'reader'}}}})},
  from:vi.fn(),
}}));

it('syncs only Travel history, includes both courses in totals and preserves book count',async()=>{
  vi.stubGlobal('window',new EventTarget());
  vi.stubGlobal('localStorage',{getItem:()=>null});
  const event:ReviewEvent={id:'remote',device:'phone',type:'suspend',cardId:'travel:Hello!',ts:new Date().toISOString()};
  const remote=[event,{...event,id:'book',cardId:'core:hello'}];
  await mergeEvents([{...event,id:'local',cardId:'travel:Thank you.'}]);
  const uploads=vi.fn(()=>({error:null}));
  const publish=vi.fn(()=>({error:null}));
  vi.mocked(cloud.from).mockImplementation((name:string)=>{
    const table = {
      select:()=>table, eq:()=>table, order:()=>table, maybeSingle:()=>({data:{books:4}}),
      range:()=>({data:remote.map(payload=>({payload}))}),
      upsert:name==='memoria_events'?uploads:publish,
    };
    return table as never;
  });
  expect(await connectAccount('reader')).toBe('pending');
  await sync('reader');
  expect(uploads).not.toHaveBeenCalled();
  await sync('reader',true);
  expect(await db.events.toCollection().primaryKeys()).toEqual(['local','remote']);
  expect(uploads).toHaveBeenCalledWith([expect.objectContaining({event_id:'local'})],expect.anything());
  expect(publish).toHaveBeenCalledWith(expect.objectContaining({books:4,learned:3,learning:0}));
  expect(await connectAccount('other')).toBe('conflict');
  vi.unstubAllGlobals();
});
