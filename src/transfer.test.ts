import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import lessons from './lessons.json';
import { encode, decode, textLimit, type Archive } from './storage/transfer';
import { additions, basics } from './course';
import { exampleFor } from './examples';
import type { DeckFile } from './types';

afterEach(()=>vi.unstubAllGlobals());
const archive:Archive = {version:1,time:Date.now(),settings:{newPerDay:20},songs:['song:s'],read:[2],events:[
  {id:'a',type:'review',rating:2,ts:new Date().toISOString(),device:'desktop-000000',cardId:'core:he'},
  {id:'b',type:'undo',ref:'a',ts:new Date().toISOString(),device:'desktop-000000',cardId:'core:he'},
]};

it('перенос сохраняет отмену, темп, песни и прочитанное', async()=>{
  expect(await decode(await encode(archive))).toEqual(archive);
});
it('отклоняет повреждения и некорректные события до записи',async()=>{
  const value=await encode(archive);
  await expect(decode(value.slice(0,-8))).rejects.toThrow();
  await expect(decode(await encode({...archive,read:[69]}))).rejects.toThrow();
  await expect(decode(await encode({...archive,events:[{...archive.events[0],ts:'?'}]}))).rejects.toThrow();
});
it('большая история проходит через файловый формат без сокращений',async()=>{
  const data={...archive,events:Array.from({length:1000},()=>({...archive.events[0],id:crypto.randomUUID()}))};
  const code=await encode(data);
  expect(code.length).toBeGreaterThan(textLimit);
  expect(await decode(code)).toEqual(data);
});
it('перенос отклоняет старые ссылки сравнения',async()=>{
  await expect(decode('https://example.org/#progress=e30')).rejects.toThrow();
});
it('новые примеры содержат выделенное слово, значение, перевод и часть речи',()=>{
  expect(Object.keys(lessons)).toHaveLength(400);
  for(const [word,[meaning,en,ru,pos]] of Object.entries(lessons)){
    expect(en.match(/\*\*([^*]+)\*\*/)?.[1].toLowerCase()).toBe(word);
    expect(en).toMatch(/[.?!]$/);
    expect(ru).toMatch(/[.?!]$/);
    expect(meaning && pos).toBeTruthy();
  }
});
it('первые 500 слов имеют полные пары, а старые книжные отрывки скрыты',()=>{
  const decks:DeckFile[]=JSON.parse(readFileSync(new URL('../public/decks/route.json',import.meta.url),'utf8'));
  const cards=decks.flatMap(d=>d.cards).concat(additions);
  const ready=new Set(cards.filter(c=>exampleFor(c)?.every(Boolean)).map(c=>c.id));
  expect(basics.slice(0,500).filter(id=>!ready.has(id))).toEqual([]);
  expect(ready.size).toBe(550);
  expect(exampleFor({id:'test',word:'bird',example:'…bird…',exampleTranslation:'птица'})).toBeUndefined();
});

it('массовый импорт объединяет события и сохраняет состояния при повторе',async()=>{
  const { db }=await import('./storage/local');
  const { mergeEvents }=await import('./storage/events');
  const events=basics.slice(0,110).map(cardId=>({...archive.events[0],cardId,id:crypto.randomUUID()}));
  await mergeEvents(events);
  await mergeEvents(events);
  expect(await db.events.count()).toBe(110);
  expect(await db.cardState.count()).toBe(110);
  await db.close();
});

it('привязка прогресса не разрешает второй профиль и требует согласия',async()=>{
  vi.stubGlobal('location',{origin:'https://example.org'});
  const {bindOwner,validPreferences}=await import('./storage/sync');
  const {db}=await import('./storage/local');
  await db.open();
  const {connectAccount}=await import('./storage/sync');
  vi.stubGlobal('localStorage',{getItem:()=>null});
  if(!await db.events.count()) await db.events.add(archive.events[0]);
  expect(await connectAccount('first')).toBe('pending');
  expect(await bindOwner('first',false)).toBe(false);
  expect(await bindOwner('first',true)).toBe(true);
  expect(await bindOwner('first',false)).toBe(true);
  expect(await connectAccount('other')).toBe('conflict');
  await expect(bindOwner('other',true)).rejects.toThrow('другим аккаунтом');
  expect(validPreferences({settings:{newPerDay:15},songs:[],read:[1,67]})).toBe(true);
  expect(validPreferences({settings:{newPerDay:201},songs:[],read:[]})).toBe(false);
  db.close();
});

it('новое устройство автоматически подключает профиль, но не присваивает чужую историю',async()=>{
  vi.stubGlobal('location',{origin:'https://example.org'});
  vi.stubGlobal('localStorage',{getItem:()=>null});
  const {db}=await import('./storage/local');
  const {connectAccount}=await import('./storage/sync');
  await db.delete();await db.open();
  expect(await connectAccount('user')).toBe('connected');
  expect(await connectAccount('other')).toBe('conflict');
  db.close();
});
