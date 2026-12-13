import { useEffect,useRef,useState } from 'preact/hooks';
import { nextTip,tipKey,type Tip } from './tipRules';
import { progressStatus } from '../storage/progressStatus';
import { isInstalled } from './Install';

let shownThisLaunch=false;
const seen=(id:Tip)=>localStorage.getItem(tipKey(id))==='1';
const messages={
  login:'Войди через Google и сохрани прогресс, чтобы не потерять ответы.',
  sync:'Сначала сохрани прогресс в своём профиле. Проверь аккаунт и объедини историю перед переходом на другое устройство.',
  friends:'Добавь друга, чтобы сравнивать выученные слова и прочитанные книги.',
  phone:'Открой Memoria на телефоне. Наведи камеру на QR-код.',
  install:'Добавь Memoria на главный экран и открывай занятия как приложение.',
};

async function chooseTip(finished:boolean){
  const desktop=matchMedia('(hover: hover) and (pointer: fine)').matches &&
    !/Android|iPhone|iPad|iPod/i.test(navigator.userAgent) &&
    !(navigator.platform==='MacIntel' && navigator.maxTouchPoints>1);
  let uid:string|undefined;
  let hasFriends:boolean|undefined;
  if(localStorage.getItem('memoria.auth')){
    const {cloud}=await import('../storage/cloud');
    const session=await cloud.auth.getSession();
    if(session.error) return;
    uid=session.data.session?.user.id;
    if(finished && uid && !seen('friends') && navigator.onLine){
      const {data,error}=await cloud.from('memoria_friends').select('accepted').eq('accepted',true).limit(1);
      if(!error && data) hasFriends=data.length>0;
    }
  }
  const progress=await progressStatus(uid);
  return nextTip({loggedIn:!!uid,hasFriends,desktop,installed:isInstalled(),finished,progress},seen);
}

export function TipCard({navigate,finished}:{finished:boolean;navigate:(page:'settings'|'friends')=>void}){
  const [tip,setTip]=useState<Tip>();
  const [details,showDetails]=useState(false);
  const element=useRef<HTMLElement>(null);
  useEffect(()=>{
    let version=0;
    function update(){
      const current=++version;
      if(shownThisLaunch) return;
      chooseTip(finished).then(id=>{
        if(current===version && !shownThisLaunch) setTip(id);
      }).catch(()=>{if(current===version) setTip(undefined);});
    }
    const events=['library-ready','storage','memoria-changed'];
    update();
    for(const name of events) window.addEventListener(name,update);
    return ()=>{
      version++;
      for(const name of events) window.removeEventListener(name,update);
    };
  },[finished]);
  useEffect(()=>{
    if(!tip || !element.current) return;
    let visible=false;
    const mark=()=>{
      if(!visible || document.hidden || shownThisLaunch) return;
      if(seen(tip)) {setTip(undefined);return;}
      localStorage.setItem(tipKey(tip),'1');
      shownThisLaunch=true;
    };
    const observer=new IntersectionObserver(([entry])=>{
      visible=entry.isIntersecting;
      mark();
    });
    observer.observe(element.current);
    const hideDeviceTip=()=>{
      if(tip==='install'||tip==='phone') setTip(undefined);
    };
    const storage=(event:StorageEvent)=>{
      if(!event.key?.startsWith('memoria:tip:')) hideDeviceTip();
    };
    window.addEventListener('memoria-changed',hideDeviceTip);
    window.addEventListener('storage',storage);
    document.addEventListener('visibilitychange',mark);
    window.addEventListener('appinstalled',hideDeviceTip);
    return ()=>{
      observer.disconnect();
      window.removeEventListener('memoria-changed',hideDeviceTip);
      window.removeEventListener('storage',storage);
      document.removeEventListener('visibilitychange',mark);
      window.removeEventListener('appinstalled',hideDeviceTip);
    };
  },[tip]);
  if(!tip) return null;
  function dismiss(){
    shownThisLaunch=true;
    if(tip) localStorage.setItem(tipKey(tip),'1');
    setTip(undefined);
  }
  return <aside ref={element} class="tip" aria-label="Совет">
    <button class="link" aria-label="Закрыть совет" onClick={dismiss}>×</button>
    <p>{messages[tip]}</p>
    {(tip==='login'||tip==='sync'||tip==='friends')&&<button onClick={()=>{
      dismiss();navigate(tip==='friends'?'friends':'settings');
    }}>{tip==='login'?'Перейти к входу':tip==='sync'?'Открыть профиль':'Найти друзей'}</button>}
    {tip==='phone'&&<img width="148" height="148" alt="QR-код для открытия Memoria" src={import.meta.env.BASE_URL+'phone.svg'}/>}
    {tip==='install'&&(!details?<button onClick={()=>showDetails(true)}>Как установить</button>:
      <p>На iPhone открой в Safari «Поделиться» → «На экран Домой». В Chrome открой меню → «Установить приложение» или «Добавить на главный экран».</p>)}
  </aside>;
}
