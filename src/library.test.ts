import 'fake-indexeddb/auto';
import { expect,it,vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { db,getMeta } from './storage/local';
import { complete,openLibrary,waitForLibrary } from './storage/library';
import { today } from './scheduler';
import { review } from './log';
import { books,basics,installCourse } from './course';

it('даёт начать до загрузки всех книг и сохраняет ответ после обновления',async()=>{
  const course=JSON.parse(readFileSync(new URL('./course.json',import.meta.url),'utf8'));
  const decks=JSON.parse(readFileSync(new URL('../public/decks/route.json',import.meta.url),'utf8'));
  const first=decks[0];
  const starter={course:{...course,books:course.books.slice(0,1)},cards:first.cards.map((c,ord)=>({...c,ord,deckId:first.id}))};
  const full=Promise.withResolvers<Response>();
  vi.stubGlobal('navigator',{onLine:true,userAgent:'test'});
  vi.stubGlobal('window',{dispatchEvent:()=>true});
  vi.stubGlobal('fetch',vi.fn(async(url:string)=>{
    if(url.endsWith('start.json')) return Response.json(starter);
    if(url.includes('memoria_songs')) return Response.json([{id:'demo',title:'Demo',cards:[{id:'1',word:'come closer',translation:'подойди ближе'}]}]);
    if(url.includes('memoria_course')) return Response.json([{payload:course}]);
    if(url.endsWith('memoria_library')) return full.promise;
    throw Error('Unexpected URL');
  }));
  try {
    await db.delete(); await db.open();
    await openLibrary();
    expect(complete()).toBe(false);
    const card=(await today()).newCards[0];
    expect(card.id).toBe(basics[0]);
    await review(card.id,3);
    full.resolve(Response.json({stamp:new Date().toISOString(),decks}));
    await waitForLibrary();
    expect(books.length).toBe(67);
    expect(await db.cards.count()).toBe(9522);
    expect(await getMeta('tracks',{})).toEqual({'song:demo':['song-word:come%20closer']});
    expect(await getMeta('libraryStamp','')).toBeTruthy();
    expect((await db.cardState.get(card.id))?.reps).toBe(1);
    expect((await today()).newCards.map(c=>c.id)).not.toContain(card.id);
  }finally{installCourse(course);vi.unstubAllGlobals();db.close();}
});
