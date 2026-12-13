import { useEffect, useState } from 'preact/hooks';
import { getMeta } from '../storage/local';
import { snapshot, encode, decode, restore, textLimit, type Archive } from '../storage/transfer';
import { download } from './Reminder';

export function Exchange({refresh}:{refresh:()=>void}) {
  const [code,setCode]=useState('');
  const [result,setResult]=useState('');
  const [pending,setPending]=useState<Archive>();
  const [prefs,setPrefs]=useState(false);
  const [busy,setBusy]=useState(false);
  const [backup,setBackup]=useState(false);
  useEffect(()=>{ getMeta('beforeTransfer',null).then(a=>setBackup(!!a)); },[]);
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
    <details class="tool"><summary>Перенос на своё устройство</summary>
      <p>Код и файл содержат личную историю. Не передавай их другим людям.</p>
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
          setCode(''); setPending(undefined); setBackup(true); refresh();
          setResult('Перенос завершён. Новых событий — '+added+'.');
        })}>Объединить прогресс</button>
        <button disabled={busy} onClick={()=>setPending(undefined)}>Отмена</button>
      </div>}
      <p role="status">{busy?'Обработка…':result}</p>
      {backup && <button disabled={busy} onClick={()=>run(()=>send(true,true))}>Скачать копию до переноса</button>}
    </details>
  </>;
}
