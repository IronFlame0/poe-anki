import 'fake-indexeddb/auto';
import {afterEach,expect,it,vi} from 'vitest';
import {nextTip,type TipState} from './ui/tipRules';
import {progressStatus} from './storage/progressStatus';
import {db,setMeta} from './storage/local';

const guest:TipState={loggedIn:false,desktop:false,installed:false,finished:false,progress:'empty'};
const unseen=()=>false;

it('новичку предлагает только подходящее устройство и не повторяет совет',()=>{
  expect(nextTip(guest,unseen)).toBe('install');
  expect(nextTip({...guest,desktop:true},unseen)).toBe('phone');
  expect(nextTip({...guest,desktop:true},id=>id==='phone')).toBeUndefined();
  expect(nextTip(guest,id=>id==='install')).toBeUndefined();
  expect(nextTip({...guest,installed:true,desktop:true},unseen)).toBeUndefined();
  expect(nextTip({...guest,installed:true,finished:true},unseen)).toBe('login');
});

it('при наличии ответов вход приоритетнее любого устройства даже до окончания урока',()=>{
  for(const desktop of [false,true]) for(const installed of [false,true]){
    const state:TipState={...guest,desktop,installed,progress:'unbound'};
    expect(nextTip(state,unseen)).toBe('login');
    expect(nextTip(state,id=>id==='login')).toBeUndefined();
    expect(nextTip({...state,loggedIn:true},unseen)).toBe('sync');
    expect(nextTip({...state,loggedIn:true},id=>id==='sync')).toBeUndefined();
    expect(nextTip({...state,loggedIn:true,progress:'pending'},unseen)).toBeUndefined();
    expect(nextTip({...state,loggedIn:true,progress:'saved'},unseen)).toBe(installed?undefined:desktop?'phone':'install');
  }
});

it('друзей предлагает после занятия только если подтверждено их отсутствие',()=>{
  const state:TipState={...guest,loggedIn:true,installed:true,progress:'saved',hasFriends:false};
  expect(nextTip(state,unseen)).toBeUndefined();
  expect(nextTip({...state,finished:true},unseen)).toBe('friends');
  for(const hasFriends of [true,undefined]) expect(nextTip({...state,finished:true,hasFriends},unseen)).toBeUndefined();
  expect(nextTip({...state,finished:true},id=>id==='friends')).toBeUndefined();
});

afterEach(()=>{vi.unstubAllGlobals();});
it('проверяет владельца, подтверждённые ответы, отметки чтения и изменения после синхронизации',async()=>{
  const values=new Map<string,string>();
  vi.stubGlobal('localStorage',{getItem:(key:string)=>values.get(key)??null});
  await db.delete();await db.open();
  expect(await progressStatus()).toBe('empty');
  values.set('challenge-poe:read','[1]');
  expect(await progressStatus()).toBe('unbound');
  values.clear();
  const event={id:'first',type:'suspend' as const,device:'test',cardId:'a',ts:new Date().toISOString()};
  await db.events.add(event);
  expect(await progressStatus()).toBe('unbound');
  await setMeta('cloudOwner','reader');
  await setMeta('lastSync','вчера');
  expect(await progressStatus('reader')).toBe('pending');
  await setMeta('confirmedProgress',{owner:'reader',events:1,changed:0,read:[],songs:[]});
  expect(await progressStatus('reader')).toBe('saved');
  expect(await progressStatus('other')).toBe('unbound');
  values.set('challenge-poe:read','[1]');
  expect(await progressStatus('reader')).toBe('pending');
  values.clear();
  await db.events.add({...event,id:'second'});
  expect(await progressStatus('reader')).toBe('pending');
  db.close();
});
