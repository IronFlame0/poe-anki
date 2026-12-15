import {build} from 'vite';
import {readFileSync} from 'node:fs';
await build({configFile:false,logLevel:'silent',publicDir:false,build:{
  ssr:'simulator/batch.ts',outDir:'node_modules/.cache/memoria-benchmark',emptyOutDir:false,
  rollupOptions:{output:{entryFileNames:'engine.mjs'}}
}});
const {Simulation,dateFor,profiles,installCourse,nextDay}=await import('../node_modules/.cache/memoria-benchmark/engine.mjs');
installCourse(JSON.parse(readFileSync('src/course.json')));
for(const reserve of [0,40]){
  console.log('reserve',reserve);
  console.log('scenario,speed,started,peakAnswers,peakDeferred,daysDeferred,peakUnique,meanAnswers,readyDay');
  for(const profile of [0,1,2,3,4]) for(const speed of [100,150,200,300]){
    const sim=new Simulation(15,speed,reserve,200);
    sim.now=new Date(2026,0,1,9);
    let peak=0,days=0,unique=0;
    for(let i=0;i<365;i++){
      if(i) sim.move(dateFor(nextDay(sim.now),9));
      sim.auto(profile);
      const load=sim.queue().load;
      unique=Math.max(unique,load.touched);
      if(load.deferred){days++;peak=Math.max(peak,load.deferred);}
      if(load.touched>200 || sim.stats.fresh>60) throw Error('limit exceeded');
    }
    const counts=sim.days.map(d=>d.fresh+d.repeats);
    console.log([profiles[profile],speed,sim.states.size,Math.max(...counts),peak,days,unique,Math.round(counts.reduce((a,b)=>a+b,0)/365),sim.readyDay].join(','));
  }
}
