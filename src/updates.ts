export function watchUpdates(sw:ServiceWorkerContainer, version:string, notify:()=>void) {
  let registration:ServiceWorkerRegistration|undefined;
  let stopped=false, checking=false;
  const compare=()=>{
    const worker=registration?.active;
    if(worker?.state==='activated'){
      worker.postMessage('memoria:version');
      if(navigator.onLine) worker.postMessage('memoria:warm');
    }
    else if(worker?.state==='activating') worker.addEventListener('statechange',compare,{once:true});
  };
  const message=(e:MessageEvent)=>{
    if(e.source===registration?.active && e.data?.type==='memoria:version' &&
       typeof e.data.version==='string' && e.data.version!==version) notify();
  };
  const installing=()=>{
    const worker=registration?.installing;
    if(!worker) return;
    const changed=()=>{
      if(worker.state==='activated' || worker.state==='redundant'){
        worker.removeEventListener('statechange',changed);
        if(!stopped) compare();
      }
    };
    worker.addEventListener('statechange',changed);
  };
  const check=async()=>{
    if(!registration || document.hidden || stopped) return;
    compare();
    if(checking || registration.installing || !navigator.onLine) return;
    checking=true;
    try { await registration.update(); }
    catch(error){ console.warn('Update check failed',error); }
    finally { checking=false; }
  };
  sw.addEventListener('message',message);
  sw.addEventListener('controllerchange',compare);
  document.addEventListener('visibilitychange',check);
  window.addEventListener('pageshow',check);
  window.addEventListener('online',check);
  sw.register(import.meta.env.BASE_URL+'sw.js',{updateViaCache:'none'}).then(reg=>{
    if(stopped) return;
    registration=reg;
    reg.addEventListener('updatefound',installing);
    installing();
    check();
  }).catch(error=>console.error('Offline setup failed',error));
  return ()=>{
    stopped=true;
    registration?.removeEventListener('updatefound',installing);
    sw.removeEventListener('message',message);
    sw.removeEventListener('controllerchange',compare);
    document.removeEventListener('visibilitychange',check);
    window.removeEventListener('pageshow',check);
    window.removeEventListener('online',check);
  };
}
