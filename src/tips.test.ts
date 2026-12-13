import {expect,it} from 'vitest';
import {nextTip,type Tip} from './ui/tipRules';

it('советы не повторяются, учитывают вход и тип устройства',()=>{
  const shown=new Set<Tip>();
  const seen=(id:Tip)=>shown.has(id);
  const state={loggedIn:false,desktop:true,installed:false,hasFriends:false};
  expect(nextTip(state,seen)).toBe('install');
  shown.add('install');
  expect(nextTip(state,seen)).toBe('login');
  shown.add('login');
  expect(nextTip(state,seen)).toBe('phone');
  shown.add('phone');
  expect(nextTip(state,seen)).toBeUndefined();
  state.loggedIn=true;
  expect(nextTip(state,seen)).toBe('friends');
  shown.add('friends');
  expect(nextTip(state,seen)).toBeUndefined();
});
it('не советует добавлять друзей при ошибке сети, установку в PWA и телефон на телефоне',()=>{
  const state={loggedIn:true,desktop:false,installed:true};
  for(const hasFriends of [true,undefined]) expect(nextTip({...state,hasFriends},()=>false)).toBeUndefined();
  expect(nextTip({...state,installed:false},()=>false)).toBe('install');
});

it('в установленном приложении первым идёт вход, старые отметки сохраняются',()=>{
  const state={loggedIn:false,desktop:false,installed:true};
  expect(nextTip(state,()=>false)).toBe('login');
  expect(nextTip({...state,installed:false},id=>id==='login')).toBe('install');
  expect(nextTip(state,id=>id==='login')).toBeUndefined();
});
