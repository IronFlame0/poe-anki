import {readFileSync} from 'node:fs';
import {lessonFor} from '../src/hints.ts';
const read=path=>JSON.parse(readFileSync(path,'utf8'));
const course=read('src/course.json');
const cards=new Map([...read('dist/decks/route.json').flatMap(d=>d.cards),...course.addition].map(c=>[c.id,c]));
const index={...read('src/early-context.json'),...read('src/context.json')};
const extras=read('src/poe-extra.json');
const gaps=[];
let untranslated=0,single=0;
const counts=[0,0,0];
let different=0,expanded=0;
for(const id of new Set(course.ids)){
  const card=cards.get(id);
  const {pairs,definitions}=lessonFor(card,index,undefined,extras);
  const translations=new Set(definitions.flatMap(([,label])=>label.split(/[,;] */)).filter(t=>/[а-яё]/i.test(t)));
  if(!translations.size) untranslated++;
  if(translations.size===1) single++;
  if(pairs.length<2 || translations.size<2) gaps.push([id,card.word,translations.size,pairs.length]);
  counts[pairs.length]++;
  if(new Set(pairs.map(p=>p.pos)).size===2) different++;
  if(definitions.length>1 || definitions[0][1]!==card.translation) expanded++;
  if(process.argv.includes('--inspect') && definitions.length>1)
    console.log(card.word,pairs.map(p=>p.pos+' '+p.en).join(' / '));
}
if(process.argv.includes('--gaps')) console.log(['ID','Слово','Вариантов перевода','Примеров'].join('\t')+'\n'+gaps.sort((a,b)=>a[3]-b[3]||a[2]-b[2]||a[1].localeCompare(b[1],'en')).map(row=>row.join('\t')).join('\n'));
else console.log({untranslated,single,counts,missing:2*counts[0]+counts[1],different,expanded});
