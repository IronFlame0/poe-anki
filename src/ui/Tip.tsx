import { useEffect,useRef,useState } from 'preact/hooks';
import { nextTip,tipKey,type Tip } from './tipRules';
import { isInstalled } from './Install';

let shownThisLaunch=false;
const seen=(id:Tip)=>localStorage.getItem(tipKey(id))==='1';
const messages={
  login:'Войди через Google, чтобы продолжить занятия на другом устройстве.',
  friends:'Добавь друга, чтобы сравнивать выученные слова и прочитанные книги.',
  phone:'Попробуй заниматься с телефона. Открой Memoria на нём и войди в тот же аккаунт Google.',
  install:'Добавь Memoria на главный экран и открывай занятия как приложение.',
};

async function chooseTip(){
  const desktop=matchMedia('(hover: hover) and (pointer: fine)').matches &&
    !/Android|iPhone|iPad|iPod/i.test(navigator.userAgent) &&
    !(navigator.platform==='MacIntel' && navigator.maxTouchPoints>1);
  let loggedIn=false;
  let hasFriends:boolean|undefined;
  if(localStorage.getItem('memoria.auth')){
    const {cloud}=await import('../storage/cloud');
    const session=await cloud.auth.getSession();
    if(session.error) return;
    loggedIn=!!session.data.session;
    if(loggedIn && !seen('friends') && navigator.onLine){
      const {data,error}=await cloud.from('memoria_friends').select('accepted').eq('accepted',true).limit(1);
      if(!error && data) hasFriends=data.length>0;
    }
  }
  return nextTip({loggedIn,hasFriends,desktop,installed:isInstalled()},seen);
}

export function TipCard({navigate}:{navigate:(page:'settings'|'friends')=>void}){
  const [tip,setTip]=useState<Tip>();
  const [details,showDetails]=useState(false);
  const element=useRef<HTMLElement>(null);
  useEffect(()=>{
    let active=true;
    if(!shownThisLaunch) chooseTip().then(id=>{
      if(active && id && !shownThisLaunch) setTip(id);
    }).catch(()=>undefined);
    return ()=>{active=false;};
  },[]);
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
    const installed=()=>{if(tip==='install') setTip(undefined);};
    document.addEventListener('visibilitychange',mark);
    window.addEventListener('appinstalled',installed);
    return ()=>{
      observer.disconnect();
      document.removeEventListener('visibilitychange',mark);
      window.removeEventListener('appinstalled',installed);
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
    {(tip==='login'||tip==='friends')&&<button onClick={()=>{
      dismiss();navigate(tip==='login'?'settings':'friends');
    }}>{tip==='login'?'Перейти к входу':'Найти друзей'}</button>}
    {tip==='phone'&&<p class="muted">ironflame0.github.io/poe-anki/</p>}
    {tip==='install'&&(!details?<button onClick={()=>showDetails(true)}>Как установить</button>:
      <p>На iPhone открой в Safari «Поделиться» → «На экран Домой». В Chrome открой меню → «Установить приложение» или «Добавить на главный экран».</p>)}
  </aside>;
}
