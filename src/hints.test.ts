import {it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {hintFor,allowedAfterHint} from './hints';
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
