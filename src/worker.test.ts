import {it, expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {createHash,webcrypto} from 'node:crypto';
import {runInNewContext} from 'node:vm';

const script=readFileSync('scripts/worker.js','utf8');
const hash=createHash('sha256').update('current').digest('hex');
async function install(replies:string[]){
  const handlers:Record<string,Function>={};
  const calls:string[]=[];
  let active=false;
  const cache=new Map<string,Response>();
  const env={
    self:{registration:{scope:'https://example.org/poe-anki/'},
      addEventListener:(name:string,fn:Function)=>handlers[name]=fn,
      skipWaiting:()=>{active=true;}},
    caches:{open:async()=>({put:(url:string,r:Response)=>cache.set(url,r)})},
    version:'test',files:['index.html','optional.woff2','cloud.js'],checksums:{'index.html':hash},
    URL,AbortController,crypto:webcrypto,clearTimeout,
    setTimeout:(fn:Function,ms:number)=>{if(ms<45000) fn();},
    fetch:async(url:string)=>{
      calls.push(url);
      const result=replies.shift();
      if(!result) throw Error('offline');
      return new Response(result,{status:result==='busy'?503:200});
    }
  };
  runInNewContext(script,env);
  let done:Promise<void>;
  handlers.install({waitUntil:(p:Promise<void>)=>{done=p;}});
  return {done:done!,calls,cache,active:()=>active};
}
it('retries a 503 and stale HTML without requiring fonts or cloud',async()=>{
  const run=await install(['busy','stale','current']);
  await run.done;
  expect(run.active()).toBe(true);
  expect(run.calls).toHaveLength(3);
  expect(new Set(run.calls).size).toBe(3);
  expect(await run.cache.get('https://example.org/poe-anki/index.html')?.text()).toBe('current');
});
it('preserves the previous worker if required files never match',async()=>{
  const run=await install(['old','old','old']);
  await expect(run.done).rejects.toThrow('Inconsistent app version');
  expect(run.active()).toBe(false);
});

it('opens Travel from a Travel reminder even if Poe is already open',async()=>{
  const handlers:Record<string,Function>={};
  const scope='https://example.org/poe-anki/';
  const clients={matchAll:async()=>[{url:scope,focus:()=>scope}],openWindow:(url:string)=>url};
  const caches={open:async()=>({match:async()=>new Response('?course=travel')})};
  runInNewContext(script,{self:{registration:{scope},clients,
    addEventListener:(name:string,fn:Function)=>handlers[name]=fn},version:'test',files:[],checksums:{},URL,caches});
  let result:Promise<string>;
  handlers.notificationclick({notification:{close(){}},waitUntil:(p:Promise<string>)=>{result=p;}});
  expect(await result!).toBe(scope+'?course=travel');
});
