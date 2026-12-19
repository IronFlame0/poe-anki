import meanings from './poe-meanings.json' with {type:'json'};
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

const expanded:Record<string,Record<string,string>>=meanings;

export type PoeExtras=Record<string,{translation:string;definitions:string[][];examples:string[][]}>;

export function lessonFor(card:DeckCard,index?:ContextIndex,base?:DeckCard,extras?:PoeExtras){
  const word=card.word.toLowerCase();
  const imported=index && Object.hasOwn(index,word) ? index[word] : [];
  // Russian stems alone can match the wrong English part of speech.
  const rows=imported.filter(([label,en])=>{
    if(word==='walk' && label.startsWith('ходить')) return !/a \*\*walk/i.test(en);
    if(word==='sleep' && label==='сон') return !en.includes('time to **sleep**');
    if(word==='record' && label==='записывать') return !en.includes('a careful **record**');
    if(word==='close' && label.startsWith('близкий')) return !en.includes('live pretty **close**');
    if(word==='kind') return !en.includes('**kind** of my point');
    return true;
  });
  const meaning=correctedMeaning(card) ?? '';
  const senses=Object.hasOwn(expanded,word) ? Object.entries(expanded[word]) : [];
  const primary=word==='fine' && meaning==='хорошо' && card.pos==='прил.'
    ? senses.find(([pos])=>pos===card.pos)
    : senses.find(([,text])=>meaning && meaning.split(', ').every(t=>text.split(', ').includes(t)));
  const definitions=primary ? [primary,...senses.filter(s=>s!==primary)] : [[card.pos??'',meaning]];
  const pairs:{en:string;ru:string;pos:string}[]=[];
  const add=(pair:string[]|undefined,pos:string)=>{
    if(!pair?.[0] || !pair[1] || pairs.length===2) return;
    const clean=(s:string)=>s.toLowerCase().replace(/[^a-zа-яё]+/g,' ');
    if(!pairs.some(p=>clean(p.en)===clean(pair[0]) || clean(p.ru)===clean(pair[1])))
      pairs.push({en:pair[0],ru:pair[1],pos});
  };
  const [pos,text]=definitions[0];
  add(hintFor(card) ?? (base?.translation===card.translation && base ? hintFor(base) : undefined),pos);
  const matching=rows.filter(r=>r[0]===card.translation || r[0]===text);
  if(!pairs.length) add(matching[0]?.slice(1),pos);
  const alternatives=definitions.slice(1).sort(([a],[b])=>
    Number(b==='прил.' || b==='сущ.')-Number(a==='прил.' || a==='сущ.'));
  for(const [other,label] of alternatives){
    for(const row of rows) if(row[0]===label) add(row.slice(1),other);
    if(pairs.length===2) break;
  }
  for(const row of matching) add(row.slice(1),pos);
  const entry=extras && Object.hasOwn(extras,card.id) ? extras[card.id] : undefined;
  if(entry && entry.translation===card.translation){
    for(const [en,ru,part] of entry.examples){
      if(pairs.length===2 && pairs[0].pos===pairs[1].pos && part!==pairs[0].pos) pairs.pop();
      add([en,ru],part);
    }
    return {pairs,definitions:entry.definitions};
  }
  return {pairs,definitions};
}
