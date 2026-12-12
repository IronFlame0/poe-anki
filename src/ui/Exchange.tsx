import { useEffect, useState } from 'preact/hooks';
import { getMeta } from '../storage/local';
import { snapshot, encode, decode, restore, shareLink, summary, parsePartner, peerKey, textLimit, type Archive, type Summary } from '../storage/transfer';
import { download } from './Reminder';

function storedPeer() {
  try {
    const data=JSON.parse(localStorage.getItem(peerKey) || 'null');
    if (data) return parsePartner(shareLink(data));
  } catch { return undefined; }
}

function Numbers({data,label}:{data:Summary;label:string}) {
  const [learning,learned]=data.counts.all || [0,0];
  return <p><b>{label}</b> · {learned} выучено · {learning} учится · {data.read.length}/67 прочитано</p>;
}

export function Exchange({refresh}:{refresh:()=>void}) {
  const [mine,setMine]=useState<Summary>();
  const [peer,setPeer]=useState(storedPeer);
  const [link,setLink]=useState('');
  const [code,setCode]=useState('');
  const [notice,setNotice]=useState('');
  const [result,setResult]=useState('');
  const [pending,setPending]=useState<Archive>();
  const [prefs,setPrefs]=useState(false);
  const [busy,setBusy]=useState(false);
  const [backup,setBackup]=useState(false);
  const update=()=>summary().then(setMine).catch(()=>setMine(undefined));
  useEffect(()=>{
    update();
    getMeta('beforeTransfer',null).then(a=>setBackup(!!a));
    const sync=()=>{ setPeer(storedPeer()); update(); };
    window.addEventListener('storage',sync);
    return ()=>window.removeEventListener('storage',sync);
  },[]);
  async function run(action:()=>Promise<void>) {
    setBusy(true); setResult('');
    try { await action(); }
    catch(e) { setResult('Не удалось выполнить перенос. '+(e instanceof Error ? e.message : 'Проверь файл или код.')); }
    finally { setBusy(false); }
  }
  async function send(file=false, previous=false) {
    const data=previous ? await getMeta<Archive|null>('beforeTransfer',null) : await snapshot();
    if (!data) throw Error('Нет сохранённой копии');
    const value=await encode(data);
    if (file || value.length>textLimit) {
      download(previous?'Memoria-before.txt':'Memoria.txt',value);
      setResult(file?'Файл подготовлен.':'История длинная. Сохрани файл Memoria.txt и открой его на другом устройстве.');
    } else {
      try { await navigator.clipboard.writeText(value); setResult('Код скопирован. Вставь его на своём втором устройстве.'); }
      catch { setCode(value); setResult('Выдели и скопируй код вручную.'); }
    }
  }
  async function inspect(value:string) {
    setPending(undefined); setPrefs(false);
    const archive=await decode(value);
    setPending(archive);
  }
  return <>
    <details class="tool"><summary>Сравнение с напарником</summary>
      {mine && peer && <Numbers data={mine} label="Я" />}
      {peer && <><Numbers data={peer} label="Напарник" />
        <p class="muted">{new Date(peer.time).toLocaleString('ru-RU')}</p>
        <button onClick={()=>{ localStorage.removeItem(peerKey); setPeer(undefined); setNotice(''); }}>Скрыть сравнение</button></>}
      <p class="muted">Ссылка содержит только сводку на момент отправки. Для обновления обменяйтесь ссылками заново.</p>
      <button onClick={async()=>{
        try {
          const data=await summary(); setMine(data);
          const value=shareLink(data);
          try { await navigator.clipboard.writeText(value); setNotice('Ссылка скопирована.'); }
          catch { prompt('Скопируй ссылку на сводку',value); }
        } catch { setNotice('Открой вкладку «Сегодня» и повтори.'); }
      }}>Скопировать ссылку на сводку</button>
      <label>Ссылка напарника<textarea rows={2} value={link} onInput={e=>setLink(e.currentTarget.value)} /></label>
      <button disabled={!link} onClick={()=>{
        try {
          const other=parsePartner(link);
          if (peer && other.time<=peer.time) return setNotice('Уже есть такая же или более свежая сводка.');
          localStorage.setItem(peerKey,JSON.stringify(other)); setPeer(other); setLink(''); setNotice('Сводка добавлена.');
        } catch { setNotice('Нужна ссылка на сводку из Memoria или челленджа.'); }
      }}>Сравнить</button>
      <p role="status">{notice}</p>
    </details>
    <details class="tool"><summary>Перенос на своё устройство</summary>
      <p>Код и файл содержат личную историю. Не отправляй их напарнику.</p>
      <div class="btns">
        <button disabled={busy} onClick={()=>run(()=>send())}>Скопировать код</button>
        <button disabled={busy} onClick={()=>run(()=>send(true))}>Скачать файл переноса</button>
      </div>
      <label>Код с другого устройства<textarea rows={3} value={code} onInput={e=>{setCode(e.currentTarget.value);setPending(undefined);}} /></label>
      <button disabled={!code || busy} onClick={()=>run(()=>inspect(code))}>Проверить код</button>
      <label>Или выбери файл переноса<input type="file" accept=".txt,text/plain" disabled={busy} onChange={e=>{
        const file=e.currentTarget.files?.[0]; e.currentTarget.value='';
        if (file) run(async()=>{
          setPending(undefined); setCode('');
          if (file.size>48*1024*1024) throw Error('Файл слишком большой');
          await inspect(await file.text());
        });
      }} /></label>
      {pending && <div>
        <p>{new Date(pending.time).toLocaleString('ru-RU')} · событий {pending.events.length} · книг {pending.read.length}</p>
        <p>Ответы и отметки о чтении объединятся. Перед переносом сохранится локальная копия.</p>
        <label><input type="checkbox" checked={prefs} onChange={e=>setPrefs(e.currentTarget.checked)} /> Заменить темп и выбор песен данными из копии</label>
        <button disabled={busy} onClick={()=>run(async()=>{
          const added=await restore(pending,prefs);
          setCode(''); setPending(undefined); setBackup(true); refresh(); await update();
          setResult('Перенос завершён. Новых событий — '+added+'.');
        })}>Объединить прогресс</button>
        <button disabled={busy} onClick={()=>setPending(undefined)}>Отмена</button>
      </div>}
      <p role="status">{busy?'Обработка…':result}</p>
      {backup && <button disabled={busy} onClick={()=>run(()=>send(true,true))}>Скачать копию до переноса</button>}
    </details>
  </>;
}
