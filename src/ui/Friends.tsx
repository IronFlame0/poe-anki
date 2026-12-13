import { useEffect,useState } from 'preact/hooks';
import { cloud } from '../storage/cloud';

type Person={id:string;nickname:string};
type Pair={sender:string;recipient:string;accepted:boolean};
type Total={id:string;learning:number;learned:number;books:number;updated:string};

export function Friends({uid,people,refresh}:{uid:string;people:Person[];refresh:()=>Promise<void>}) {
  const [pairs,setPairs]=useState<Pair[]>();
  const [selected,select]=useState('');
  const [scores,setScores]=useState<Total[]>([]);
  const [error,report]=useState('');
  const [busy,setBusy]=useState(true);
  async function run(action:()=>Promise<void>){
    setBusy(true);report('');select('');
    try { await action(); }
    catch {report('Не удалось обновить данные. Проверь соединение и обнови список.');}
    finally {setBusy(false);}
  }
  async function load(){
    const {data,error}=await cloud.from('memoria_friends').select('sender,recipient,accepted');
    if(error) throw error;
    setPairs(data);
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
  function compare(id:string){
    return run(async()=>{
      const {data,error}=await cloud.from('memoria_totals').select('*').in('id',[uid,id]);
      if(error) throw error;
      await load();
      setScores(data);select(id);
    });
  }
  const others=people.filter(p=>p.id!==uid).map(p=>({...p,pair:pairs?.find(f=>f.sender===p.id||f.recipient===p.id)}));
  const friends=others.filter(p=>p.pair?.accepted);
  const mine=scores.find(s=>s.id===uid);
  return <div class="friends">
    <h3>Друзья {pairs&&'· '+friends.length}</h3>
    <p class="muted">После принятия заявки вы оба увидите общие счётчики слов и книг. Нажми на имя друга для сравнения.</p>
    {friends.map(({id,nickname,pair})=>{
      const other=scores.find(s=>s.id===id);
      return <div key={id}>
        <button disabled={busy} aria-expanded={selected===id} onClick={()=>selected===id?select(''):compare(id)}>{nickname}</button>
        {selected===id&&<>
          <table>
            <caption>Последняя синхронизация</caption>
            <thead><tr><th>Прогресс</th><th>Ты</th><th>{nickname}</th></tr></thead>
            <tbody>
              <tr><th>Выучено</th><td>{mine?.learned??'—'}</td><td>{other?.learned??'—'}</td></tr>
              <tr><th>В работе</th><td>{mine?.learning??'—'}</td><td>{other?.learning??'—'}</td></tr>
              <tr><th>Прочитано</th><td>{mine?.books??'—'}</td><td>{other?.books??'—'}</td></tr>
            </tbody>
          </table>
          {[[mine,'Ты'],[other,nickname]].map(([score,name])=><p class="muted">{String(name)} · {typeof score==='object'?new Date(score.updated).toLocaleString('ru-RU'):'ещё нет синхронизации'}</p>)}
          <button onClick={()=>compare(id)}>Обновить</button>
          <button class="link" onClick={()=>confirm('Убрать из друзей и закрыть взаимный доступ к сводкам?')&&change(id,pair)}>Убрать из друзей</button>
        </>}
      </div>;
    })}
    {pairs&&(!others.length||friends.length<others.length)&&<><h3>Участники</h3>
      {!others.length&&<p>Других участников пока нет.</p>}
      {others.filter(p=>!p.pair?.accepted).map(({id,nickname,pair})=><div key={id} class="friend-row">
        <b>{nickname}</b>
        {pair?.recipient===uid&&<button disabled={busy} onClick={()=>change(id,pair,true)}>Принять заявку</button>}
        <button disabled={busy} onClick={()=>change(id,pair)}>{!pair?'Добавить в друзья':pair.sender===uid?'Отменить заявку':'Отклонить'}</button>
      </div>)}</>}
    <p role="status">{busy?'Загрузка…':error}</p>
    <button disabled={busy} onClick={()=>run(async()=>{await refresh();await load()})}>Обновить список</button>
  </div>;
}
