import {readFileSync} from 'node:fs';
import {Worker,isMainThread,workerData} from 'node:worker_threads';
import {once} from 'node:events';

if(isMainThread){
  const {build}=await import('vite');
  await build({configFile:false,logLevel:'silent',publicDir:false,build:{
    ssr:'simulator/batch.ts',outDir:'node_modules/.cache/memoria-scale',emptyOutDir:false,
    rollupOptions:{output:{entryFileNames:'engine.mjs'}}
  }});
  console.log('profile,speed,cap,started,meanAnswers,peakAnswers,peakUnique,peakUnfinished,daysUnfinished,longestRun,daysOver240,remaining');
  const tasks=[];
  for(const speed of [300,200,150,100,50,25]){
    for(const profile of [2,3,5,0,4,1]){
      for(const cap of new Set([2*speed,200])) tasks.push({speed,profile,cap});
    }
  }
  await Promise.all(Array.from({length:5},async()=>{
    while(tasks.length){
      const w=new Worker(new URL(import.meta.url),{workerData:tasks.shift()});
      const [code]=await once(w,'exit');
      if(code) throw Error('Simulation failed');
    }
  }));
}else{
  const {Simulation,dateFor,profiles,installCourse,nextDay}=await import('../node_modules/.cache/memoria-scale/engine.mjs');
  installCourse(JSON.parse(readFileSync('src/course.json')));
  const {speed,profile,cap}=workerData;
  const sim=new Simulation(15,speed,cap/5,cap);
  sim.now=new Date(2026,0,1,9);
  let peak=0,days=0,unique=0,run=0,longest=0,remaining=0;
  const counts=[];
  for(let day=1;day<=365;day++){
    if(day>1) sim.move(dateFor(nextDay(sim.now),9));
    if(profile===5 && day>=181 && day<=187 || profile===3 && day%4===0) continue;
    sim.auto(profile===5?0:profile);
    const q=sim.queue();
    remaining=q.load.deferred+q.due.length+q.learningAhead.length;
    if(q.next||q.load.touched>cap||sim.stats.fresh>60) throw Error(JSON.stringify({profile,speed,cap,day,next:q.next,touched:q.load.touched,stats:sim.stats,left:q.ids.length,due:q.due.length}));
    unique=Math.max(unique,q.load.touched);
    if(remaining){days++;peak=Math.max(peak,remaining);longest=Math.max(longest,++run);}
    else run=0;
    counts.push(sim.stats.fresh+sim.stats.repeats);
  }
  console.log([profiles[profile]??'Неделя',speed,cap,sim.states.size,Math.round(counts.reduce((a,b)=>a+b,0)/counts.length),Math.max(...counts),unique,peak,days,longest,counts.filter(n=>n>240).length,remaining].join(','));
}
