import { useEffect, useState } from 'preact/hooks';
import { db } from '../storage/local';
import { exportAll, importFile } from '../import';
import { loadSample } from './sample';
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
  const refresh = async () => setRows(await loadRows());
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
      <h2>Колоды</h2>
      {rows === null ? <p class="muted">Загрузка…</p> : rows.length === 0 ? <p class="muted">Пока пусто.</p> : (
        <ul class="decks">
          {rows.map(r => (
            <li key={r.deck.id}>
              <div class="deck-title">{r.deck.title}</div>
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

      <h2>Импорт и экспорт</h2>
      <p class="muted">JSON колоды (формат — <code>docs/spec.md</code>) или файл бэкапа. Повторный импорт той же колоды обновляет тексты, прогресс сохраняется.</p>
      <div class="btns">
        <label class="button primary">Импортировать файл…<input type="file" accept=".json,application/json" hidden onChange={onFile} /></label>
        <button onClick={() => run(loadSample)}>Загрузить пример</button>
        <button onClick={() => run(async () => { download(`poe-anki-${new Date().toISOString().slice(0, 10)}.json`, await exportAll()); return 'Бэкап скачан.'; })}>Скачать всё (бэкап)</button>
      </div>
      {msg && <p class="muted">{msg}</p>}
    </section>
  );
}
