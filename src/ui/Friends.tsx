import { useEffect,useState } from 'preact/hooks';
import { scoreShare } from './scoreShare';
import { cloud } from '../storage/cloud';

type Person={id:string;nickname:string};
type Pair={sender:string;recipient:string;accepted:boolean};
type Total={id:string;learning:number;learned:number;updated:string};

function ScoreBar({mine,other,nickname}:{mine?:Total;other?:Total;nickname:string}) {
  const left = mine && mine.learning + mine.learned;
  const right = other && other.learning + other.learned;
  const share = scoreShare(left,right);
  function label(name:string, score?:Total) {
    return <>
      <span class="score-name" title={name}>{name}</span>
      <strong>{score ? score.learned+score.learning : '—'}</strong>
    </>;
  }
  function counts(score?:Total) {
    return score ? <span aria-label={score.learned+' выучено, '+score.learning+' в работе'}>{score.learned} + {score.learning}</span> : 'Нет данных';
  }
  return <>
    <span class="score-left">{label('Ты',mine)}</span>
    <span class="score-track" aria-hidden="true">
      {share !== null && mine && other && <>
        <span class="score-side score-mine" style={{width:share+'%'}}>
          <span style={{flexGrow:mine.learned}}/>
          <span class="in-study" style={{flexGrow:mine.learning}}/>
        </span>
        <span class="score-side score-other" style={{width:(100-share)+'%'}}>
          <span class="in-study" style={{flexGrow:other.learning}}/>
          <span style={{flexGrow:other.learned}}/>
        </span>
      </>}
    </span>
    <span class="score-right">{label(nickname,other)}</span>
    <small>{counts(mine)}</small><small>{counts(other)}</small>
  </>;
}

export function Friends({uid}:{uid:string}) {
  const [people,setPeople]=useState<Person[]>([]);
  const [pairs,setPairs]=useState<Pair[]>();
  const [selected,select]=useState('');
  const [scores,setScores]=useState<Total[]>([]);
  const [error,report]=useState('');
  const [busy,setBusy]=useState(true);
  useEffect(()=>{
    const update=()=>{if(!busy) run(load);};
    window.addEventListener('focus',update);
    window.addEventListener('library-ready',update);
    return ()=>{
      window.removeEventListener('focus',update);
      window.removeEventListener('library-ready',update);
    };
  },[busy]);
  async function run(action:()=>Promise<void>){
    setBusy(true);report('');
    try { await action(); }
    catch {setScores([]);report('Не удалось обновить данные. Проверь соединение и обнови список.');}
    finally {setBusy(false);}
  }
  async function load(){
    const {data,error}=await cloud.from('memoria_friends').select('sender,recipient,accepted');
    if(error) throw error;
    const profiles=await cloud.from('profiles').select('id,nickname').neq('id',uid).order('nickname');
    if(profiles.error) throw profiles.error;
    setPeople(profiles.data);
    setPairs(data);
    const ids=data.filter(pair=>pair.accepted).map(pair=>pair.sender===uid?pair.recipient:pair.sender);
    select(current=>ids.includes(current)?current:'');
    if (!ids.length) { setScores([]); return; }
    const totals=await cloud.from('memoria_totals').select('id,learning,learned,updated');
    if(totals.error) throw totals.error;
    setScores(totals.data);
  }
  useEffect(()=>{run(load)},[]);
  function change(id:string,pair?:Pair,accept=false){
    return run(async()=>{
      const table=cloud.from('memoria_friends');
      const response=pair
        ? await (accept?table.update({accepted:true}):table.delete())
          .eq('sender',pair.sender).eq('recipient',pair.recipient).eq('accepted',pair.accepted).select().single()
        : await table.insert({sender:uid,recipient:id});
      await load();
      if(response.error) throw response.error;
    });
  }
  return <FriendList {...{uid,people,pairs,scores,selected,select,busy,change,error}} refresh={()=>run(load)}/>;
}

export function FriendList({uid,people,pairs,scores,selected,select,busy,change,error,refresh}:{
  uid:string; people:Person[]; pairs?:Pair[]; scores:Total[]; selected:string; select:(id:string)=>void;
  busy:boolean; change:(id:string,pair?:Pair,accept?:boolean)=>void; error:string; refresh:()=>void;
}) {
  const [query,setQuery]=useState('');
  const [adding,setAdding]=useState(false);
  const byId=new Map(scores.map(score=>[score.id,score]));
  const links=new Map(pairs?.map(pair=>[pair.sender===uid?pair.recipient:pair.sender,pair]));
  const others=people.filter(p=>p.id!==uid).map(p=>({...p,pair:links.get(p.id)}));
  const friends=others.filter(p=>p.pair?.accepted).sort((a,b)=>
    (byId.get(b.id)?.learned??-1)-(byId.get(a.id)?.learned??-1) || a.nickname.localeCompare(b.nickname,'ru'));
  const candidates=others.filter(p=>!p.pair?.accepted);
  const incoming=candidates.filter(p=>p.pair?.recipient===uid).length;
  const mine=byId.get(uid);
  const search=friends.length>10;
  const visible=search ? friends.filter(p=>p.nickname.toLowerCase().includes(query.trim().toLowerCase())) : friends;
  return <div class="friends">
    {pairs && <div class="friend-actions">
      <span>Друзей · {friends.length}</span>
      <button aria-expanded={adding} onClick={()=>setAdding(!adding)}>
        {adding?'Скрыть участников':'Добавить друга'}{incoming?' · Заявки '+incoming:''}
      </button>
    </div>}
    {adding && <div class="directory">
      {!candidates.length && <p>Других участников пока нет.</p>}
      {candidates.map(({id,nickname,pair})=><div key={id} class="friend-row">
        <b>{nickname}</b>
        {pair?.recipient===uid&&<button disabled={busy} onClick={()=>change(id,pair,true)}>Принять заявку</button>}
        <button disabled={busy} onClick={()=>change(id,pair)}>{!pair?'Добавить в друзья':pair.sender===uid?'Отменить заявку':'Отклонить'}</button>
      </div>)}
    </div>}
    {search && <input type="search" aria-label="Поиск друзей" placeholder="Найти друга" value={query} onInput={e=>setQuery(e.currentTarget.value)}/>}
    {friends.length>0 && <p class="friend-key"><span>Выучено</span> + <span>В работе</span></p>}
    {search && !visible.length && <p>Друзей с таким именем нет.</p>}
    {visible.map(({id,nickname,pair})=>{
      const other=byId.get(id);
      return <div class="friend-item" key={id}>
        <button class="friend-summary" aria-expanded={selected===id} onClick={()=>select(selected===id?'':id)}>
          <ScoreBar mine={mine} other={other} nickname={nickname}/>
        </button>
        {selected===id&&<>
          {([['Ты',mine],[nickname,other]] as const).map(([name,score])=><div class="friend-detail">
            <b>{name}</b>
            {score ? <>
              <div>Выучено {score.learned} · в работе {score.learning}</div>
              <small>Синхронизация · {new Date(score.updated).toLocaleString('ru-RU')}</small>
            </> : <div>Ещё нет синхронизации</div>}
          </div>)}
          <button disabled={busy} class="link" onClick={()=>confirm('Убрать из друзей и закрыть взаимный доступ к сводкам?')&&change(id,pair)}>Убрать из друзей</button>
        </>}
      </div>;
    })}
    <p role="status">{busy?'Загрузка…':error}</p>
    <button disabled={busy} onClick={refresh}>Обновить список</button>
  </div>;
}
