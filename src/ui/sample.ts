import { importDeck } from '../import';

export async function loadSample(): Promise<string> {
  const r = await fetch(import.meta.env.BASE_URL + 'decks/tell-tale-heart.sample.json');
  if (!r.ok) throw new Error('Не удалось загрузить пример: HTTP ' + r.status);
  const res = await importDeck(await r.json());
  return `«${res.title}»: новых карточек ${res.added}, обновлено ${res.updated}.`;
}
