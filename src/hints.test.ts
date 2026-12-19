import {it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {lessonFor,hintFor,allowedAfterHint} from './hints';
import {exampleFor,meaning} from './examples';
import type {DeckCard,DeckFile} from './types';
import index from './context.json';
import early from './early-context.json';
import songs from './songs.json';

it('covers the first book and every song entry with bilingual pairs',()=>{
  const [book]:DeckFile[]=JSON.parse(readFileSync('public/decks/route.json','utf8'));
  const prepared=book.cards.map(c=>{
    const pair=exampleFor(c);
    return pair ? {...c,...meaning(c),machine:false,example:pair[0],exampleTranslation:pair[1]} : {...c,example:undefined};
  });
  for(const card of [...prepared,...songs.flatMap(d=>d.cards)] as DeckCard[]){
    const pair=hintFor(card,early);
    expect(pair?.[0],card.word).toBeTruthy();
    expect(pair?.[1],card.word).toMatch(/[а-яё]/i);
  }
});
it('matches imported examples to the translation and marks the target',()=>{
  for(const [word,rows] of Object.entries({...index,...early})){
    for(const [,en,ru] of rows){
      expect(en.split('**')[1]?.toLowerCase()).toBe(word);
      expect(ru).toMatch(/[а-яё]/i);
    }
  }
  expect(hintFor({id:'x',word:'watch',translation:'следить'},early)).toBeUndefined();
  expect(hintFor({id:'x',word:'watch',translation:'часы'},early)?.[1]).toContain('часы');
});
it('limits only the hinted presentation',()=>{
  for(const grade of [1,2,3,4,'known'] as const){
    expect(allowedAfterHint(true,grade)).toBe(grade!==4&&grade!=='known');
    expect(allowedAfterHint(false,grade)).toBe(true);
  }
});

it('selects two different parts of speech when available',()=>{
  const lesson=lessonFor({id:'poe-2:grave',word:'grave',translation:'могила',pos:'сущ.'},{...index,...early});
  expect(lesson.pairs.map(p=>p.pos)).toEqual(['сущ.','прил.']);
  expect(lesson.definitions[1][1]).toContain('серьёзный');
});
it('does not repeat an example or borrow an unrelated meaning',()=>{
  const card={id:'x',word:'test',translation:'тест',example:'A **test**.',exampleTranslation:'Тест.'};
  const rows=[['тест','A test.','Проверка.'],['проверять','They test it.','Они проверяют.']];
  expect(lessonFor(card,{test:rows}).pairs).toHaveLength(1);
});

it('keeps dictionary supplements scoped to the matching course translation',()=>{
  const card={id:'poe-2:grave',word:'grave',translation:'могила',pos:'сущ.'};
  const extras=JSON.parse(readFileSync('src/poe-extra.json','utf8'));
  const course=JSON.parse(readFileSync('src/course.json','utf8'));
  const decks:DeckFile[]=JSON.parse(readFileSync('public/decks/route.json','utf8'));
  const cards=new Map<string,DeckCard>([...decks.flatMap(d=>d.cards),...course.addition].map(c=>[c.id,c]));
  const context={...early,...index};
  let total=0;
  for(const id of course.ids){
    const c=cards.get(id)!;
    const example=exampleFor(c);
    const ready=example ? {...c,...meaning(c),machine:false,example:example[0],exampleTranslation:example[1]} : {...c,example:undefined};
    const original=lessonFor(ready,context);
    const lesson=lessonFor(ready,context,undefined,extras);
    if(lesson.pairs.length<original.pairs.length || lesson.pairs.length>2) throw Error(id);
    if(extras[id] && extras[id].translation!==ready.translation) throw Error(id+' stale supplement');
    for(const [en,ru,pos] of extras[id]?.examples??[]){
      if(!/\*\*[^*]+\*\*/.test(en) || !/[а-яё]/i.test(ru) || !lesson.definitions.some(([p])=>p===pos)) throw Error(id);
      total++;
    }
  }
  expect(total).toBeGreaterThan(5000);
  const changed={...card,translation:'другое значение'};
  expect(lessonFor(changed,context,undefined,extras)).toEqual(lessonFor(changed,context));
});
