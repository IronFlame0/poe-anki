import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db, saveSettings } from './storage/local';
import { ensureSongs, songDecks } from './catalog';
import { importDeck } from './import';
import { basics, books, currentBook, dictionary, plan } from './course';
import { changePace, tomorrowPlan, daySummary, fmtInterval, nextCard, previewIntervals, today } from './scheduler';
import * as log from './log';
import { ensureSample, SAMPLE_VERSION } from './ui/sample';
import type { Rating } from './types';

const sample = JSON.parse(readFileSync(new URL('../public/decks/tell-tale-heart.sample.json', import.meta.url), 'utf8'));
const T0 = new Date('2026-12-10T10:00:00Z');
const advance = (ms: number) => vi.setSystemTime(new Date(Date.now() + ms));

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(T0);
  await db.delete();
  await db.open();
});
afterEach(() => vi.useRealTimers());

/** Сессия как в UI: берём следующую, оцениваем, передаём justAnswered. */
async function rateNext(r: Rating, justAnswered?: string) {
  const n = await nextCard({ justAnswered });
  if (!n.card) return { n };
  await log.review(n.card.id, r);
  advance(5_000);
  return { n, id: n.card.id };
}

describe('очередь сессии', () => {
  for (const [name, r] of [['Hard', 2], ['Again', 1]] as const) {
    it(`${name} подряд 30 раз: никогда одна и та же карточка два раза подряд, без ожидания`, async () => {
      await importDeck(sample);
      const shown: string[] = [];
      let last: string | undefined;
      for (let i = 0; i < 30; i++) {
        const { id } = await rateNext(r, last);
        expect(id).toBeTruthy(); // карточка есть всегда, экрана ожидания нет
        if (last) expect(id).not.toBe(last);
        shown.push(id!);
        last = id;
      }
      if (r === 2) {
        expect(new Set(shown.slice(0, 15)).size).toBe(15);
        expect(shown[0]).toBe(sample.cards[0].id);
      }
    });
  }

  it('сессия заканчивается, когда все сегодняшние ушли на дни', async () => {
    await importDeck(sample);
    let last: string | undefined;
    let steps = 0;
    for (; steps < 200; steps++) {
      const { n, id } = await rateNext(3, last);
      if (!id) { expect(n.card).toBeUndefined(); break; }
      last = id;
    }
    expect(steps).toBeLessThan(200);
    const t = await today();
    expect(t.learningAhead).toHaveLength(0);
    expect(t.newCards).toHaveLength(0);
    const states = await db.cardState.toArray();
    expect(states).toHaveLength(15);
    expect(states.every(s => s.state === 2)).toBe(true);
  });

  it('единственная карточка после Hard показывается снова сразу', async () => {
    await importDeck({ id: 'one', title: 'One', cards: [sample.cards[0]] });
    const { id } = await rateNext(2);
    expect((await nextCard({ justAnswered: id })).card?.id).toBe(id);
  });

  it('лимит новых в день соблюдается', async () => {
    await saveSettings({ newPerDay: 3 });
    await importDeck(sample);
    let last: string | undefined;
    for (let i = 0; i < 3; i++) last = (await rateNext(4, last)).id;
    const t = await today();
    expect(t.newCards).toHaveLength(0);
    expect(t.newDoneToday).toBe(3);
  });

  it('сводка дня считает новые, оценки и «Снова»', async () => {
    await importDeck(sample);
    const a = await rateNext(1);
    const b = await rateNext(3, a.id);
    await rateNext(3, b.id);
    const sum = await daySummary();
    expect(sum).toMatchObject({ newCards: 3, reviews: 3, again: 1 });
  });
});

describe('интервалы', () => {
  for (const r of [1, 2, 3, 4] as Rating[]) {
    it(`подпись на кнопке ${r} совпадает с применённым интервалом (новая и учебная карточка)`, async () => {
      await importDeck(sample);
      const id = sample.cards[0].id;
      for (const step of [0, 1]) {
        const preview = (await previewIntervals(id))[r];
        const before = Date.now();
        await log.review(id, r);
        const st = await db.cardState.get(id);
        expect(fmtInterval(new Date(st!.due).getTime() - before)).toBe(preview);
        if (step === 0) advance(10 * 60_000);
      }
    });
  }
});

describe('undo', () => {
  it('отмена возвращает карточку в состояние до оценки', async () => {
    await importDeck(sample);
    const id = sample.cards[0].id;
    await log.review(id, 3);
    advance(10 * 60_000);
    const before = await db.cardState.get(id);
    const ev = await log.review(id, 1);
    await log.undo(ev);
    expect(await db.cardState.get(id)).toEqual(before);
  });
});

const route = JSON.parse(readFileSync(new URL('../public/decks/route.json', import.meta.url), 'utf8'));
describe('маршрут', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify(route)));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('версия в файле совпадает с SAMPLE_VERSION', () => expect(sample.version).toBe(SAMPLE_VERSION));

  it('первый запуск кладёт пример, повторный ничего не задваивает', async () => {
    await Promise.all([ensureSample(), ensureSample()]);
    await ensureSample();
    expect(await db.decks.count()).toBe(67);
    expect(await db.cards.count()).toBe(9503);
    const plan = JSON.parse(readFileSync(new URL('../scripts/route.json', import.meta.url), 'utf8'));
    expect(route.map(d => d.title)).toEqual(plan.map(([,title]) => title));
    expect((await today()).newCards.slice(0, 4).map(c => c.word)).toEqual(['I', 'you', 'see', 'hear']);
  });

  it('старый пример заменяется, свои колоды и лог не трогаются', async () => {
    const legacy = { id: 'tell-tale-heart', title: 'The Tell-Tale Heart (пример)', order: 1,
      cards: [{ id: 'tell-tale-heart:vex', word: 'vex' }, { id: 'tell-tale-heart:sagacity', word: 'sagacity' }] };
    const mine = { id: 'my-deck', title: 'Моя', order: 2, cards: [{ id: 'my:cat', word: 'cat' }] };
    await importDeck(legacy);
    await importDeck(mine);
    await log.review('tell-tale-heart:vex', 1);
    await ensureSample();
    const ids = (await db.decks.toArray()).map(d => d.id).sort();
    expect(ids).toEqual(['my-deck', ...route.map(d => d.id)].sort());
    expect(await db.cards.where('deckId').equals('tell-tale-heart').count()).toBe(0);
    expect(await db.events.count()).toBe(1);
    // старая карточка с прогрессом не попадает в очередь
    advance(60 * 60_000);
    const t = await today();
    expect(t.due.map(s => s.cardId)).not.toContain('tell-tale-heart:vex');
    expect(t.learningAhead.map(s => s.cardId)).not.toContain('tell-tale-heart:vex');
    expect((await nextCard()).card?.id).toBe(sample.cards[0].id);
  });

  it('пример старой версии обновляется с удалением лишних карточек', async () => {
    await importDeck({ ...sample, version: 1, cards: [...sample.cards, { id: sample.id + ':extra', word: 'extra' }] });
    await ensureSample();
    expect(await db.cards.get(sample.id + ':extra')).toBeUndefined();
    expect((await db.decks.get(sample.id))?.version).toBe(SAMPLE_VERSION);
  });
});

async function installSong(translation: string) {
  const decks = songDecks([{ id: 'test', title: 'Song', cards: [
    {id:'come', word:'come closer', translation}, {id:'heart', word:'Heart', translation:'сердце'}
  ] }]);
  await ensureSongs(decks);
  return decks[0].id;
}

it('обновляет только новые фразы песни, сохраняя ID и прогресс', async () => {
  await importDeck(sample);
  await installSong('подойди');
  const id = 'song-word:come%20closer';
  await log.review(id, 3);
  await installSong('подойди ближе');
  expect(await db.cards.where('deckId').equals('song-vocabulary').count()).toBe(1);
  expect((await db.cards.get(id))?.translation).toBe('подойди ближе');
  expect((await db.cardState.get(id))?.reps).toBe(1);
});

it('сбой посреди импорта откатывает весь маршрут', async () => {
  await importDeck({ ...sample, version: 3 });
  await importDeck({ id: 'poe-3', title: 'Своя', cards: [{ id: 'own', word: 'own' }] });
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify(route)));
  try {
    await expect(ensureSample()).rejects.toThrow('ID занят');
    expect((await db.decks.get(sample.id))?.version).toBe(3);
    expect(await db.decks.count()).toBe(2);
    expect(await db.cards.get('own')).toBeDefined();
  } finally { vi.unstubAllGlobals(); }
});

it('общая очередь распределяет места и не дублирует слова', () => {
  const tracks = {song:['phrase1','phrase2','phrase3',dictionary.get('heart')!]};
  expect(plan([],tracks,[],0,15).counts).toEqual([5,10,0]);
  const mix = plan([],tracks,['song'],0,15);
  expect(mix.counts).toEqual([5,7,3]);
  expect(new Set(mix.ids).size).toBe(15);
  expect(basics).toHaveLength(2000);
  expect(books).toHaveLength(67);
  expect(currentBook(new Set(books[0].words.map(([id]) => id)))?.id).toBe('b2');
});

it('подключённая песня дополняет книгу и сохраняет все повторы', async () => {
  await importDeck(sample);
  await log.review(sample.cards[0].id, 1);
  advance(3600000);
  const id = await installSong('подойди');
  vi.stubGlobal('localStorage',{getItem:()=>JSON.stringify([id])});
  try {
    const t = await today();
    expect(t.newCards.map(c => c.word)).toContain('come closer');
    expect(t.newCards.map(c => c.word)).toContain('see');
    expect(t.due.map(s => s.cardId)).toContain(sample.cards[0].id);
  } finally { vi.unstubAllGlobals(); }
});

it('один ответ учитывается в базе, песне и всех книгах с этим словом', async () => {
  const { progress } = await import('./progress');
  await importDeck(sample);
  const song = await installSong('ближе');
  const id = dictionary.get('heart')!;
  const event = await log.review(id, 3);
  const result = (await progress())!;
  for (const key of ['base','all','b1',song]) expect(result[key].slice(0,2)).toEqual([1,0]);
  expect(Object.keys(result).filter(k => /^b[0-9]/.test(k)).length).toBeGreaterThan(1);
  await log.undo(event);
  expect((await progress())![song]).toBeUndefined();
  await log.suspend(id);
  expect((await progress())![song][1]).toBe(1);
});

it('темп меняется в 04:00, просмотр завтрашнего дня не добавляет оценок', async () => {
  await importDeck(sample);
  await saveSettings({newPerDay:1});
  await rateNext(4);
  await changePace(3);
  await changePace(5);
  expect((await today()).newCards).toHaveLength(0);
  const preview = await tomorrowPlan();
  expect(preview.fresh).toHaveLength(5);
  expect(await db.events.count()).toBe(1);
  const next = new Date();
  next.setDate(next.getDate()+1);
  next.setHours(4,0,0,0);
  expect((await today(new Date(+next-1))).limit).toBe(1);
  expect((await today(next)).newCards).toEqual(preview.fresh);
});

it('объединение журналов идемпотентно и не принимает битые данные', async () => {
  const { mergeEvents } = await import('./storage/events');
  const ev = {id:'event', cardId:'a', device:'device', ts:T0.toISOString(), type:'review', rating:3} as const;
  await mergeEvents([ev,ev]);
  await mergeEvents([ev]);
  expect((await db.cardState.get('a'))?.reps).toBe(1);
  await expect(mergeEvents([{...ev,id:'other',ts:'bad'}])).rejects.toThrow();
  expect(await db.events.count()).toBe(1);
});

it('отклоняет дубли песен и карточки без перевода', () => {
  const song = {id:'demo', title:'Demo', cards:[{id:'a', word:'stay', translation:'останься'}]};
  expect(() => songDecks([song, song])).toThrow();
  expect(() => songDecks([{...song, cards:[{id:'b',word:'stay'}]}])).toThrow();
});

it('на маленьком лимите чередует все источники в течение нескольких дней', () => {
  const seen = new Set<number>();
  for (let d=0; d<15; d++) {
    const counts = plan([], {song:['phrase']}, ['song'], 0, 1, d).counts;
    seen.add(counts.indexOf(1));
  }
  expect(seen.size).toBe(3);
});



it('проверяет содержание и уникальность всех карточек маршрута', async () => {
  const { additions, aliases } = await import('./course');
  const cards = route.flatMap(d => d.cards).concat(additions);
  expect(cards.length).toBe(9521);
  expect(cards.filter(c => !c.ipa || !c.translation || !c.pos || !c.source ||
    !c.exampleTranslation || !/\*\*[^*]+\*\*/.test(c.example) || dictionary.get(c.word.toLowerCase()) !== c.id)).toEqual([]);
  expect(new Set(cards.map(c => c.id)).size).toBe(dictionary.size);
  expect([...aliases.keys()].every(id => cards.some(c => c.id === id))).toBe(true);
  expect(books.every(b => b.words.length && new Set(b.words.map(([id]) => id)).size === b.words.length)).toBe(true);
});

it('две песни делят слова, формы и фразы даже после смены порядка', async () => {
  const { getMeta } = await import('./storage/local');
  const tracks = songDecks([['Heart!', 'hearts', 'come closer'], ['SPOKEN', 'speak', 'Come   closer…']]
    .map((words, i) => ({id:'t'+i,title:'Track '+i,cards:words.map((word,j) => ({id:String(j),word,translation:'тест'}))})));
  await ensureSongs(tracks);
  const index = await getMeta('tracks', {});
  const heart = dictionary.get('heart')!, speak = dictionary.get('speak')!, phrase = 'song-word:come%20closer';
  expect(index).toEqual({'song:t0':[heart,phrase], 'song:t1':[speak,phrase]});
  const mix = plan([], index, ['song:t0','song:t1'], 0, 15);
  expect([mix.ids[0],mix.ids[5],mix.ids[10]]).toEqual([speak,heart,phrase]);
  expect(new Set(mix.ids).size).toBe(15);
  await log.review(phrase,3);
  const {progress}=await import('./progress');
  const totals=(await progress())!;
  expect(totals.all).toEqual([1,0,9522]);
  expect(totals['song:t0'][0]).toBe(1);
  expect(totals['song:t1'][0]).toBe(1);
  await ensureSongs(tracks.reverse());
  expect(await getMeta('tracks', {})).toEqual(index);
  expect(await db.cards.where('deckId').equals('song-vocabulary').count()).toBe(1);
  expect(plan(await db.cardState.toArray(),index,['song:t1'],0,15).ids).not.toContain(phrase);
  expect(plan([],index,[],0,15).ids).not.toContain(phrase);
});

it('объединяет прогресс v4 и новые ответы, сохраняя отмену и журнал', async () => {
  const { mergeEvents } = await import('./storage/events');
  const old = 'poe-6:spoken', id = dictionary.get('speak')!;
  const prior = await log.review(old,3);
  await importDeck({...route[5],version:4,cards:[{id:old,word:'spoken'}]});
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify(route)));
  try { await ensureSample(); } finally { vi.unstubAllGlobals(); }
  expect(await db.cards.get(old)).toBeUndefined();
  expect((await db.cardState.get(id))?.reps).toBe(1);
  advance(86400000);
  const next = await log.review(id,3);
  expect((await db.cardState.get(id))?.reps).toBe(2);
  await log.undo(next);
  expect((await db.cardState.get(id))?.reps).toBe(1);
  const remote = {...prior, id:crypto.randomUUID(),ts:new Date().toISOString()};
  await mergeEvents([remote,remote]);
  expect((await db.cardState.get(id))?.reps).toBe(2);
  expect(await db.cardState.get(old)).toBeUndefined();
  expect((await db.events.get(prior.id))?.cardId).toBe(old);
});

it('общий каталог сохраняет пересечения песен с книгами и уникальные слова при повторном открытии',async()=>{
  const {default:rows}=await import('./songs.json');
  const {getMeta}=await import('./storage/local');
  const {progress}=await import('./progress');
  const {installSongs}=await import('./catalog');
  await installSongs(rows);
  await ensureSongs();
  const tracks=await getMeta<Record<string,string[]>>('tracks',{});
  expect(Object.keys(tracks)).toHaveLength(rows.length);
  for(const row of rows) expect(tracks['song:'+row.id]).toHaveLength(row.cards.length);
  const ids=new Set(Object.values(tracks).flat());
  const extras=[...ids].filter(id=>id.startsWith('song-word:'));
  expect(extras.length).toBeGreaterThan(0);
  expect((await progress())!.all[2]).toBe(dictionary.size+extras.length);
  const shared=dictionary.get('blood')!;
  await log.review(shared,3);
  await log.review(extras[0],3);
  const totals=(await progress())!;
  expect(totals.all[0]).toBe(2);
  expect(totals.songs).toEqual([2,0,ids.size]);
  for(const id of ['sense-of-purpose','blood-bitch','riboflavin'])
    expect(totals['song:'+id][0]).toBe(tracks['song:'+id].includes(extras[0])?2:1);
});

it('проверяет формы песен и не подставляет тематические колоды',async()=>{
  const {default:rows}=await import('./songs.json');
  const {installSongs,songContext}=await import('./catalog');
  const audit=JSON.parse(readFileSync(new URL('../docs/song-coverage.json',import.meta.url),'utf8'));
  expect(rows.map(row=>row.id)).toEqual(audit.filter((r:{source?:string})=>r.source).map((r:{id:string})=>r.id));
  expect(songDecks([{...rows[0],thematic:true}])).toEqual([]);
  for(const row of rows){
    expect(row.cards.every(c=>c.forms && c.translation)).toBe(true);
    expect(row.cards.some(c=>/^(whore|piss|bitch|damn)$/i.test(c.word))).toBe(false);
  }
  await installSongs(rows);
  const id=dictionary.get('lie')!;
  expect(songContext(id,[])).toBeUndefined();
  expect(songContext(id,['song:may-girl'])?.translation).toContain('лгать');
  expect(songContext(id,['song:may-girl'])?.forms).toContain('lied');
});

it('Paris Skyes и Forward покрывают формы из присланных текстов без повторов и служебных пометок',async()=>{
  const {default:rows}=await import('./songs.json');
  const {installSongs}=await import('./catalog');
  const {getMeta}=await import('./storage/local');
  expect(rows).toHaveLength(15);
  expect(rows.some(r=>['oil','train-to-tallinn'].includes(r.id))).toBe(false);
  const forms=[
  "across all an and beauty by captured dance deception door down dreaming empty end england eternally face feel feelings felt flaw fragile gist hand hang hard hole i immortal in is it's lost mind my now ocean of once paris pleasure rain realize reflection rush saw skies so that the thought time to under understand until upon waiting wall was white worthless you your",
  "a after all alone and back beat but can can't care condemned cry defeat down easiest ever for forward get give go gone grab have in it it's just knees left let lifetime love more never no nothing of on once only perfect said she tears the thing think thought to trying us walk way what what's win works you you'll your"
];
  await installSongs(rows);
  const tracks=await getMeta<Record<string,string[]>>('tracks',{});
  for(const [i,id] of ['paris-skyes-2021','forward'].entries()){
    const cards=rows.find(s=>s.id===id)!.cards;
    expect([...new Set(cards.flatMap(c=>c.forms.split(', ')))].sort().join(' ')).toBe(forms[i]);
    expect(tracks['song:'+id]).toContain(dictionary.get('think'));
    expect(tracks['song:'+id]).toHaveLength(cards.length);
  }
});

it('ограничивает старые и новые настройки темпа, сохраняя режим повторений', async () => {
  const { setMeta, getSettings } = await import('./storage/local');
  await setMeta('settings', {newPerDay:200, previous:80});
  expect(await getSettings()).toEqual({newPerDay:30, previous:30});
  for (const [input, limit] of [[31,30],[29,29],[1,1],[-1,0]]) {
    await changePace(input);
    expect((await getSettings()).newPerDay).toBe(limit);
  }
});

describe('второй заход', () => {
  it('ограничивает новые слова с учётом повторений и дневного лимита',async()=>{
    const {extraSize}=await import('./scheduler');
    expect([0,20,21,35,36,50,51].map(n=>extraSize(15,n))).toEqual([5,5,3,3,0,0,0]);
    expect([0,2,3,8,15,29,30].map(n=>extraSize(n,0))).toEqual([0,0,1,2,5,1,0]);
  });

  it('фиксирует одну порцию из очереди на завтра и не меняет темп',async()=>{
    const {secondRound,startExtra}=await import('./scheduler');
    await importDeck(sample);
    await saveSettings({newPerDay:6});
    expect(await startExtra()).toBe(false);
    for(let i=0;i<6;i++) await rateNext(4);
    const plan=await tomorrowPlan();
    const ids=plan.fresh.slice(0,2).map(c=>c.id);
    expect(ids).toHaveLength(2);
    expect((await secondRound()).extra.map(c=>c.id)).toEqual(ids);
    expect((await Promise.all([startExtra(),startExtra()])).filter(Boolean)).toHaveLength(1);
    expect((await today()).newCards.map(c=>c.id)).toEqual(ids);
    await log.suspend(ids[0]);
    await changePace(7);
    db.close(); await db.open();
    expect((await today()).newCards.map(c=>c.id)).toEqual(ids.slice(1));
    await rateNext(4);
    expect(await startExtra()).toBe(false);
    expect((await today()).limit).toBe(6);
    expect((await today()).newCards).toHaveLength(0);
    expect((await tomorrowPlan()).limit).toBe(7);
    advance(86400000);
    expect((await today()).newCards).toHaveLength(7);
  });

  it('закрепление не меняет историю и не включает отменённые ответы и «Знаю»',async()=>{
    const {secondRound}=await import('./scheduler');
    await importDeck(sample);
    const [a,b,c]=sample.cards;
    await log.review(a.id,3);
    await log.review(a.id,4);
    await log.suspend(b.id);
    await log.undo(await log.review(c.id,3));
    const states=await db.cardState.toArray();
    const events=await db.events.toArray();
    expect((await secondRound()).practice.map(c=>c.id)).toEqual([a.id]);
    expect(await db.events.toArray()).toEqual(events);
    expect(await db.cardState.toArray()).toEqual(states);
    advance(86400000);
    expect((await secondRound()).practice).toHaveLength(0);
  });
});

describe('граница учебного дня для повторений',()=>{
  it('дневное повторение из прогноза доступно в 04:00, не появляется впервые в 11:37',async()=>{
    await importDeck(sample);
    const id=sample.cards[0].id;
    vi.setSystemTime(new Date(2026,11,10,11,37));
    await log.review(id,4);
    const state=(await db.cardState.get(id))!;
    const morning=new Date(state.due);
    morning.setHours(4,0,0,0);
    const before=new Date(+morning-1);
    const planned=(await tomorrowPlan(before)).repeat.map(c=>c.id);
    expect(planned).toEqual([id]);
    expect((await today(before)).dueReview).toBe(0);
    expect((await today(morning)).due.map(s=>s.cardId)).toEqual(planned);
    expect((await today(new Date(+morning+5*3600000))).dueReview).toBe(1);
    vi.setSystemTime(morning);
    await log.review(id,3);
    expect((await today(new Date(state.due))).dueReview).toBe(0);
  });

  it('шаг в минутах через 04:00 остаётся в обучении до точного срока',async()=>{
    await importDeck(sample);
    vi.setSystemTime(new Date(2026,11,10,3,55));
    await log.review(sample.cards[0].id,3);
    expect((await today()).learningAhead).toHaveLength(0);
    advance(5*60000);
    expect((await today()).learningAhead).toHaveLength(1);
    expect((await today()).dueLearning).toBe(0);
    advance(5*60000);
    expect((await today()).dueLearning).toBe(1);
    expect((await today()).learningAhead).toHaveLength(0);
  });
});

it('время учитывает только действующие оценки, старые записи остаются совместимыми',async()=>{
  await importDeck(sample);
  const id=sample.cards[0].id;
  await log.review(id,3);
  await log.review(id,2,2500);
  const ev=await log.review(id,4,7300);
  expect((await daySummary()).activeMs).toBe(9800);
  await log.undo(ev);
  expect((await daySummary()).activeMs).toBe(2500);
});

it('experimental speed supports one larger round and keeps pause when disabled',async()=>{
  const {setSpeed,startExtra,secondRound}=await import('./scheduler');
  await importDeck(sample);
  await setSpeed(25);
  expect((await today()).limit).toBe(5);
  for(let i=0;i<5;i++) await rateNext(4);
  expect((await secondRound()).extra.length).toBeGreaterThan(5);
  expect(await startExtra()).toBe(true);
  expect((await today()).newCards.length).toBeGreaterThan(5);
  expect(await startExtra()).toBe(false);
  await setSpeed(0);
  expect((await today()).newCards).toHaveLength(0);
  await setSpeed();
  expect((await today()).limit).toBe(0);
  expect((await today()).load).toBeUndefined();
});

it('preserves each selected daily word count across modes, capped at 30 in standard mode',async()=>{
  const {setSpeed,pace}=await import('./scheduler');
  const {speedForWords}=await import('./load');
  const {getSettings}=await import('./storage/local');
  for(let words=0;words<=60;words++){
    if(words<=30) await changePace(words);
    await setSpeed(speedForWords(words));
    expect((await today()).limit).toBe(words);
    await setSpeed();
    const expected=Math.min(30,words);
    expect(await pace()).toBe(expected);
    expect(await pace(new Date(+T0+86400000))).toBe(expected);
    expect((await getSettings()).speed).toBeUndefined();
    await setSpeed(speedForWords((await getSettings()).newPerDay));
    expect((await today()).limit).toBe(expected);
    await setSpeed();
  }
});

it('stores hint use per review without changing FSRS intervals',async()=>{
  const {validEvent}=await import('./storage/events');
  const a=await log.review('test-a',3,1200,true);
  const b=await log.review('test-b',3,1200);
  expect((await db.events.get(a.id))?.hintUsed).toBe(true);
  expect((await db.events.get(b.id))?.hintUsed).toBe(false);
  expect(validEvent({...a,hintUsed:undefined})).toBe(true);
  expect((await db.cardState.get(a.cardId))?.due).toEqual((await db.cardState.get(b.cardId))?.due);
});
