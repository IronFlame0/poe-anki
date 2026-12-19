// Only store additions to the base deck. Song-specific senses keep their own hints.
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {lessonFor} from '../src/hints.ts';
const read=file=>JSON.parse(readFileSync(file,'utf8'));
const root=process.argv[2];
const [dictionary]=read(root+'/shortlist.json');
const verified=read(root+'/verified.json');
const authors=existsSync(root+'/authors.json')?read(root+'/authors.json'):{};
const reverse=read(root+'/reverse.json');
const parts={pronoun:'мест.',preposition:'предл.',numeral:'числ.',interjection:'межд.',determiner:'опред.',postposition:'послелог',conjunction:'союз',suffix:'суффикс'};
const course=read('src/course.json');
const cards=new Map([...read('dist/decks/route.json').flatMap(d=>d.cards),...course.addition].map(c=>[c.id,c]));
const context={...read('src/early-context.json'),...read('src/context.json')};
const manual=read('src/poe-meanings.json');
const result={}, credits=[], counts={};
const clean=s=>s.toLowerCase().replace(/[^a-zа-яё]+/g,' ').trim();
for(const id of new Set(course.ids)){
  const card=cards.get(id), word=card.word.toLowerCase();
  const base=lessonFor(card,context);
  const primary=base.definitions[0][0];
  const labels=Object.hasOwn(manual,word)?Object.fromEntries(base.definitions):dictionary[word];
  if(!labels[primary]?.startsWith(base.definitions[0][1])) labels[primary]=base.definitions[0][1];
  if(Object.hasOwn(reverse,word) && word.length>3 && word!=='headboard') labels[primary]+=', '+reverse[word].join(', ');
  const part=p=>Object.hasOwn(parts,p)?parts[p]:p;
  const normalized=new Map();
  for(const [pos,label] of Object.entries(labels)){
    if((word==='alas' && pos==='сущ.') || (word==='because' && pos==='нареч.')) continue;
    const terms=label.split(', ').filter(t=>!(word==='see' && t==='справляться'));
    if(word==='man' && pos==='гл.') continue;
    normalized.set(part(pos),[...new Set([...(normalized.get(part(pos))??[]),...terms])]);
  }
  const definitions=Array.from(normalized,([pos,terms])=>[pos,terms.join(', ')]);
  const candidates=[];
  for(const [pos,pool] of Object.entries(Object.hasOwn(verified,word)?verified[word]:{})){
    if(!Object.hasOwn(labels,pos)) continue;
    for(const [score,en,ru,source] of pool){
      let credit=source.replaceAll('\\N','anonymous');
      if(source.startsWith('Global Voices')){
        const [, ,a,b]=source.split(' ');
        if(!authors[a] || !authors[b]) continue;
        credit=`Global Voices · ${authors[a]} ${a} · ${authors[b]} ${b}`;
      }
      if(source.startsWith('eBible') && !/[.?!]$/.test(ru)) continue;
      if(!normalized.has(part(pos))) continue;
      if(word==='because' && /because\*\* of/i.test(en)) continue;
      candidates.push({en,ru,pos:word==='aye'?'межд.':part(pos),score,credit});
    }
  }
  candidates.sort((a,b)=>a.score-b.score);
  const pairs=base.pairs.slice();
  const distinct=p=>pairs.every(q=>clean(p.en)!==clean(q.en) && clean(p.ru)!==clean(q.ru));
  if(!pairs.length){
    const first=candidates.find(p=>p.pos===definitions[0][0] && p.score<75)??candidates[0];
    if(first) pairs.push(first);
  }
  if(pairs.length){
    const tokens=new Set(clean(pairs[0].en).split(' '));
    const similarity=p=>{
      const other=new Set(clean(p.en).split(' '));
      const overlap=[...other].filter(t=>tokens.has(t)).length;
      return overlap/(tokens.size+other.size-overlap);
    };
    candidates.sort((a,b)=>a.score-b.score+36*(similarity(a)-similarity(b)));
  }
  const alternate=candidates.find(p=>p.pos!==pairs[0]?.pos && p.score<75 && distinct(p));
  if(alternate && pairs.length===2 && pairs[0].pos===pairs[1].pos) pairs.pop();
  if(pairs.length===1){
    const second=alternate??candidates.find(distinct);
    if(second) pairs.push(second);
  }
  const additions=pairs.filter(p=>p.credit);
  if(!additions.length && JSON.stringify(definitions)===JSON.stringify(base.definitions)) continue;
  result[id]={translation:card.translation,definitions,examples:additions.map(p=>[p.en,p.ru,p.pos])};
  for(const p of additions){
    const key=p.credit.split(/[ /]/)[0];
    counts[key]=(counts[key]??0)+1;
    credits.push([id,p.pos,p.score>=75?'direct':'matched',p.credit].join('\t'));
  }
}
writeFileSync('src/poe-extra.json',JSON.stringify(result)+'\n');
writeFileSync('public/decks/poe-credits.tsv','card\tpos\tselection\tsource\n'+credits.join('\n')+'\n');
console.log(counts);
