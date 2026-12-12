import { useEffect, useState } from 'preact/hooks';
import { db, getMeta, setMeta } from '../storage/local';
import { exportAll, importFile, savePersonal, songPairs } from '../import';

import type { Deck } from '../types';

interface Row { deck: Deck; total: number; fresh: number; learning: number; learned: number; suspended: number }

/** «Выучено» = следующий интервал от 21 дня (спека, «Прогресс по книгам»). */
const LEARNED_DAYS = 21;

async function loadRows(): Promise<Row[]> {
  const decks = await db.decks.orderBy('order').toArray();
  const states = new Map((await db.cardState.toArray()).map(s => [s.cardId, s]));
  return Promise.all(decks.map(async deck => {
    const ids = (await db.cards.where('deckId').equals(deck.id).primaryKeys()) as string[];
    const r: Row = { deck, total: ids.length, fresh: 0, learning: 0, learned: 0, suspended: 0 };
    for (const id of ids) {
      const s = states.get(id);
      if (s?.suspended) r.suspended++;
      else if (!s || s.reps === 0) r.fresh++;
      else if (s.scheduledDays >= LEARNED_DAYS) r.learned++;
      else r.learning++;
    }
    return r;
  }));
}

function download(name: string, data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function DecksScreen() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [msg, setMsg] = useState('');
  const [title, setTitle] = useState('');
  const [lyrics, setLyrics] = useState('');
  const [pairs, setPairs] = useState('');
  const [focus, setFocus] = useState('');
  const [read, setRead] = useState<number[]>([]);
  const refresh = async () => {
    setRows(await loadRows());
    setFocus(await getMeta('focus', ''));
    try {
      const ids = JSON.parse(localStorage.getItem('challenge-poe:read') || '[]');
      setRead(Array.isArray(ids) ? ids : []);
    } catch { setRead([]); }
  };
  useEffect(() => {
    window.addEventListener('focus', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);
  useEffect(() => { refresh(); }, []);

  const run = async (fn: () => Promise<string>) => {
    try { setMsg(await fn()); } catch (e) { setMsg('Ошибка: ' + (e instanceof Error ? e.message : String(e))); }
    refresh();
  };

  const onFile = (e: Event) => {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) run(async () => importFile(await file.text()));
  };

  return (
    <section>
      <h2>Новые слова</h2>
      <select aria-label="Источник новых слов" value={focus} onChange={e => {
        const value = e.currentTarget.value;
        run(async () => { await setMeta('focus', value); return 'Источник изменён'; });
      }}>
        <option value="">Все колоды по порядку</option>
        {rows?.map(r => <option key={r.deck.id} value={r.deck.id}>{r.deck.title}</option>)}
      </select>
      <p class="muted">Дневной лимит общий. Повторы идут из всех колод.</p>
      <details>
        <summary>Добавить слова или песню</summary>
        <label>Название колоды<input value={title} onInput={e => setTitle(e.currentTarget.value)} /></label>
        <label>Текст песни (по желанию)<textarea rows={4} value={lyrics} onInput={e => setLyrics(e.currentTarget.value)} /></label>
        <button disabled={!lyrics.trim()} onClick={() => run(async () => {
          const lines = await songPairs(lyrics);
          setPairs(prev => prev ? prev + '\n' + lines : lines);
          setLyrics('');
          return 'Проверьте переводы по смыслу и заполните пустые строки или уберите их.';
        })}>Разобрать на слова</button>
        <p class="muted">Разбор идёт на устройстве. Проверьте значения, незнакомым словарю словам впишите перевод.</p>
        <label>По одной паре на строку<textarea rows={5} value={pairs} placeholder={'come back = вернись\nstay = останься'} onInput={e => setPairs(e.currentTarget.value)} /></label>
        <p class="muted">То же название дополнит колоду. Совпавшие слова обновятся с сохранением прогресса.</p>
        <button onClick={() => run(async () => {
          const id = await savePersonal(title, pairs);
          await setMeta('focus', id);
          setPairs('');
          return 'Сохранено. Новые слова из этой колоды появятся во вкладке «Сегодня».';
        })}>Сохранить и выбрать</button>
      </details>
      {msg && <p role="status">{msg}</p>}
      <h2>Колоды</h2>
      <a href="https://ironflame0.github.io/share/challenge-poe/" target="_blank" rel="noopener">Маршрут чтения По ↗</a>
      <p class="muted">67 произведений · 12 250 слов и словоформ + 35 вводных карточек. Отметки о прочтении доступны на общем домене в том же браузере.</p>
      {rows === null ? <p class="muted">Загрузка…</p> : rows.length === 0 ? <p class="muted">Пока пусто.</p> : (
        <ul class="decks">
          {rows.map(r => (
            <li key={r.deck.id}>
              <div class="deck-title">{r.deck.title}
                {read.includes(r.deck.id === 'tell-tale-heart-sample' ? 1 : Number(r.deck.id.match(/^poe-(\d+)$/)?.[1])) && ' · прочитано'}
              </div>
              <div class="bar" aria-hidden="true">
                <span class="b-learned" style={{ width: `${(100 * r.learned) / (r.total || 1)}%` }} />
                <span class="b-learning" style={{ width: `${(100 * r.learning) / (r.total || 1)}%` }} />
              </div>
              <div class="muted">
                всего {r.total} · не начато {r.fresh} · учится {r.learning} · выучено {r.learned}
                {r.suspended ? ` · скрыто ${r.suspended}` : ''}
              </div>
            </li>
          ))}
        </ul>
      )}

      <p class="muted"><a href={import.meta.env.BASE_URL + 'decks/sources.txt'}>Источники текстов и переводов · CC BY-SA 4.0</a></p>
      <h2>Импорт и экспорт</h2>
      <p class="muted">JSON колоды (формат — <code>docs/spec.md</code>) или файл бэкапа. Повторный импорт той же колоды обновляет тексты, прогресс сохраняется.</p>
      <div class="btns">
        <label class="button primary">Импортировать файл…<input type="file" accept=".json,application/json" hidden onChange={onFile} /></label>

        <button onClick={() => run(async () => { download(`poe-anki-${new Date().toISOString().slice(0, 10)}.json`, await exportAll()); return 'Бэкап скачан.'; })}>Скачать всё (бэкап)</button>
      </div>
      {msg && <p class="muted">{msg}</p>}
    </section>
  );
}
