import { useState } from 'preact/hooks';

export function download(name:string, value:string, type='text/plain') {
  const url = URL.createObjectURL(new Blob([value],{type:type+';charset=utf-8'}));
  Object.assign(document.createElement('a'), {href:url,download:name}).click();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}

export function calendar(time:string, now=new Date()) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw Error('Выбери время');
  const [hours,minutes]=time.split(':').map(Number);
  const date=new Date(now);
  date.setHours(hours,minutes,0,0);
  if (date<=now) date.setDate(date.getDate()+1);
  const two=(n:number)=>String(n).padStart(2,'0');
  const start=date.getFullYear()+two(date.getMonth()+1)+two(date.getDate())+'T'+time.replace(':','')+'00';
  const stamp=now.toISOString().replace(/[-:]/g,'').replace(/\.\d+Z/,'Z');
  return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Memoria//Study//RU','BEGIN:VEVENT',
    'UID:daily-'+crypto.randomUUID()+'@ironflame0.github.io','DTSTAMP:'+stamp,'DTSTART:'+start,
    'DURATION:PT10M','RRULE:FREQ=DAILY','TRANSP:TRANSPARENT','SUMMARY:Memoria · Повторить слова',
    'URL:https://ironflame0.github.io/poe-anki/','DESCRIPTION:https://ironflame0.github.io/poe-anki/',
    'BEGIN:VALARM','TRIGGER:PT0S','ACTION:DISPLAY','DESCRIPTION:Memoria · Повторить слова',
    'END:VALARM','END:VEVENT','END:VCALENDAR',''].join('\r\n');
}

export function Reminder() {
  const [time,setTime]=useState('19:30');
  const [message,setMessage]=useState('');
  return <details class="tool"><summary>Напоминание о занятии</summary>
    <label>Каждый день по местному времени <input type="time" value={time} onInput={e=>setTime(e.currentTarget.value)} /></label>
    <button disabled={!time} onClick={()=>{
      download('Memoria.ics',calendar(time),'text/calendar');
      setMessage('Открой Memoria.ics и подтверди добавление в календарь. Проверь, что у события включено уведомление.');
    }}>Добавить в календарь</button>
    <p role="status">{message}</p>
    <p class="muted">Время и удаление повтора настраиваются в календаре. Напоминание приходит и после завершённого занятия. Повторный импорт может создать дубликат.</p>
  </details>;
}
