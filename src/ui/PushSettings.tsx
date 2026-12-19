import { courseQuery } from '../mode';
import { useEffect, useState } from 'preact/hooks';
import { cloud } from '../storage/cloud';

export function PushSettings({uid}:{uid:string}) {
  const key='memoria.push.'+uid;
  const [time,setTime]=useState('19:30');
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const [saved,setSaved]=useState('');
  const supported='serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
  useEffect(()=>{
    const id=localStorage.getItem(key);
    if(!id) return;
    cloud.from('reminders').select('at_time,zone').eq('id',id).maybeSingle().then(({data,error})=>{
      if(error) setMessage('Не удалось проверить подписку.');
      if(data){
        setTime(data.at_time.slice(0,5));
        setSaved(data.at_time.slice(0,5)+' · '+data.zone);
      }
    });
  },[]);
  async function change(remove=false) {
    setBusy(true); setMessage('');
    try {
      const id=localStorage.getItem(key);
      if(remove && id){
        const {error}=await cloud.from('reminders').delete().eq('id',id);
        if(error) throw error;
        localStorage.removeItem(key); setSaved('');
        setMessage('Напоминание отключено.');
        return;
      }
      if(await Notification.requestPermission()!=='granted'){
        setMessage('Разреши уведомления в настройках браузера или телефона.');return;
      }
      const registration=await navigator.serviceWorker.getRegistration(import.meta.env.BASE_URL);
      if(!registration?.active) throw Error();
      const {data,error}=await cloud.rpc('memoria_public_key');
      if(error || !data) throw Error();
      const bytes=Uint8Array.from(atob(data.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
      const push=registration.pushManager;
      const sub=await push.getSubscription() || await push.subscribe({userVisibleOnly:true,applicationServerKey:bytes});
      const row={at_time:time,zone,subscription:sub.toJSON()};
      const result=await (id?cloud.from('reminders').update(row).eq('id',id):cloud.from('reminders').insert(row)).select('id').single();
      if(result.error) throw result.error;
      localStorage.setItem(key,result.data.id);
      const cache = await caches.open('memoria-reminders');
      await cache.put(new URL('destination', registration.scope).href, new Response(courseQuery));
      setSaved(time+' · '+zone);
    } catch { setMessage('Не удалось сохранить изменение. Проверь сеть и доступ к уведомлениям.'); }
    finally { setBusy(false); }
  }
  return <div class="tool">
    <h3>Напоминания на этом устройстве</h3>
    {saved && <p>Ежедневно · {saved}</p>}
    {supported ? <>
      <label>Время · {zone}<input type="time" value={time} onInput={e=>setTime(e.currentTarget.value)} /></label>
      <button disabled={busy||!time} onClick={()=>change()}>{saved?'Изменить время':'Включить уведомления'}</button>
      <p class="muted">Одно напоминание на оба курса. Откроется курс, в котором ты сохранила время. Подписка действует до отключения, в том числе после выхода из профиля.</p>
    </> : <p>На iPhone открой Memoria с экрана «Домой». В браузере нужна поддержка Web Push.</p>}
    {saved && <button disabled={busy} onClick={()=>change(true)}>Отключить</button>}
    <p role="status">{busy?'Сохранение…':message}</p>
  </div>;
}
