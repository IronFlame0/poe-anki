export type Tip = 'login'|'friends'|'phone'|'install';
export const tipKey=(id:Tip)=>'memoria:tip:'+id;

export function nextTip(state:{
  loggedIn:boolean;
  hasFriends?:boolean;
  desktop:boolean;
  installed:boolean;
},seen:(id:Tip)=>boolean):Tip|undefined {
  if(!state.installed && !seen('install')) return 'install';
  if(!state.loggedIn && !seen('login')) return 'login';
  if(state.loggedIn && state.hasFriends===false && !seen('friends')) return 'friends';
  if(state.desktop && !seen('phone')) return 'phone';
}
