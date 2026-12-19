import type { DeckCard, Rating } from './types';
import songPairs from './song-context.json' with {type:'json'};
import manual from './manual-context.json' with {type:'json'};

export type ContextIndex=Record<string,string[][]>;
const byMeaning:Record<string,string[]>=songPairs;
const custom:Record<string,string[]>=manual;
const fixes=new Map([
  ['chuckle','тихо смеяться, хихикать'],['chirp','чириканье'],['hinge','петля, шарнир']
]);

export function hintFor(card:DeckCard,index?:ContextIndex){
  const word=card.word.toLowerCase();
  if(Object.hasOwn(custom,word)) return custom[word];
  if(card.example && card.exampleTranslation && !card.machine && !/…|\.\.\./.test(card.example+card.exampleTranslation))
    return [card.example,card.exampleTranslation];
  const pair=byMeaning[word+'|'+card.translation];
  if(pair) return pair;
  if(index && Object.hasOwn(index,word))
    return index[word].find(row=>row[0]===card.translation)?.slice(1);
}
export const correctedMeaning=(card:DeckCard)=>fixes.get(card.word.toLowerCase())??card.translation;
export const allowedAfterHint=(hinted:boolean,grade:Rating|'known')=>
  !hinted || (grade!==4 && grade!=='known');
