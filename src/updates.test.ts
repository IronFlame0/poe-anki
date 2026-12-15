import {it,expect,vi,afterEach} from 'vitest';
import {watchUpdates} from './updates';

afterEach(()=>vi.unstubAllGlobals());
async function setup(version='A'){
  const doc=Object.assign(new EventTarget(),{hidden:false});
  vi.stubGlobal('document',doc);
  vi.stubGlobal('window',new EventTarget());
  vi.stubGlobal('navigator',{onLine:true});
  const worker=(v:string)=>({state:'activated',postMessage:(message:string)=>{
    if(message!=='memoria:version') return;
    sw.dispatchEvent(Object.assign(new Event('message'),{source:reg.active,data:{type:'memoria:version',version:v}}));
  }});
  const reg=Object.assign(new EventTarget(),{active:worker(version),update:vi.fn()});
  const sw=Object.assign(new EventTarget(),{register:async()=>reg});
  const notify=vi.fn();
  const stop=watchUpdates(sw as unknown as ServiceWorkerContainer,'A',notify);
  await Promise.resolve();
  await Promise.resolve();
  return {doc,reg,sw,worker,notify,stop};
}
it('detects activation before listener registration',async()=>{
  const {notify,stop}=await setup('B');
  expect(notify).toHaveBeenCalled();
  stop();
});
it('checks on foreground and ignores first install and background',async()=>{
  const {doc,reg,worker,notify,stop}=await setup();
  expect(notify).not.toHaveBeenCalled();
  doc.hidden=true;
  reg.active=worker('B');
  doc.dispatchEvent(new Event('visibilitychange'));
  expect(reg.update).toHaveBeenCalledTimes(1);
  expect(notify).not.toHaveBeenCalled();
  doc.hidden=false;
  doc.dispatchEvent(new Event('visibilitychange'));
  expect(reg.update).toHaveBeenCalledTimes(2);
  expect(notify).toHaveBeenCalledTimes(1);
  stop();
  window.dispatchEvent(new Event('pageshow'));
  expect(notify).toHaveBeenCalledTimes(1);
});
