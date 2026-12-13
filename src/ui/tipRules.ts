export type Tip = 'login'|'sync'|'friends'|'phone'|'install';
export const tipKey=(id:Tip)=>'memoria:tip:'+id;

export interface TipState {
  loggedIn:boolean;
  hasFriends?:boolean;
  desktop:boolean;
  installed:boolean;
  finished:boolean;
  progress:'empty'|'unbound'|'pending'|'saved';
}

export function nextTip(state:TipState,seen:(id:Tip)=>boolean):Tip|undefined {
  const available=(id:Tip)=>seen(id)?undefined:id;
  if(state.progress!=='empty'){
    if(!state.loggedIn) return available('login');
    if(state.progress==='unbound') return available('sync');
    if(state.progress==='pending') return;
  }
  if(!state.installed){
    const device=available(state.desktop?'phone':'install');
    if(device) return device;
  }
  if(!state.finished) return;
  if(!state.loggedIn) return available('login');
  if(state.hasFriends===false) return available('friends');
}
