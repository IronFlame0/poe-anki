const prefix = 'poe-anki-shell-';
const nameOfCache = prefix + version;
const scope = self.registration.scope;
const urls = new Set(files.map(file => new URL(file, scope).href));

const entry = new URL('index.html', scope).href;
const core = new Map(Object.entries(checksums).map(([file, hash]) => [new URL(file, scope).href, hash]));

async function storeCore(cache, url, expected) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45000);
    try {
      const src = attempt ? url + '?release=' + version + '&retry=' + attempt : url;
      const response = await fetch(src, {cache: 'no-store', signal: controller.signal});
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const bytes = await response.clone().arrayBuffer();
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
      const hash = Array.from(digest, b => b.toString(16).padStart(2, '0')).join('');
      if (hash !== expected) throw new Error('Inconsistent app version');
      await cache.put(url, response);
      return;
    } catch (error) {
      if (attempt === 2) throw error;
      await new Promise(resolve => setTimeout(resolve, 1000 * (attempt + 1)));
    } finally { clearTimeout(timer); }
  }
}

self.addEventListener('install', event => {
  event.waitUntil(caches.open(nameOfCache).then(async cache => {
    await Promise.all(Array.from(core, ([url, hash]) => storeCore(cache, url, hash)));
    await self.skipWaiting();
  }));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    await self.clients.claim();
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(prefix) && key !== nameOfCache)
      .map(key => caches.delete(key)));
  })());
});

async function cached(request, key) {
  const cache = await caches.open(nameOfCache);
  const hit = await cache.match(key);
  if (hit) return hit;
  if (core.has(key)) {
    await storeCore(cache, key, core.get(key));
    return cache.match(key);
  }
  const response = await fetch(request);
  if (response.ok) {
    try { await cache.put(key, response.clone()); }
    catch (error) { console.warn('Optional cache failed', error); }
  }
  return response;
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const path = url.origin + url.pathname;
  const key = request.mode === 'navigate' && (path === scope || path === entry) ? entry : url.href;
  if (urls.has(key)) event.respondWith(cached(request, key));
});

// Run after activation so optional files cannot block an update.
let warming;
function warm() {
  if (!warming) warming = caches.open(nameOfCache).then(async cache => {
    const pending = [...urls].filter(url => !core.has(url) && url.endsWith('.js'));
    for (const url of pending) {
      try { if (!await cache.match(url)) await cache.add(url); }
      catch (error) { console.warn('Offline module unavailable', error); }
    }
  }).finally(() => { warming = undefined; });
  return warming;
}

self.addEventListener('push', event => {
  event.waitUntil(self.registration.showNotification('Memoria', {
    body:'Время повторить слова.', icon:new URL('icon-192.png',scope).href, tag:'memoria-daily',
  }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const cache = await caches.open('memoria-reminders');
    const entry = await cache.match(new URL('destination', scope).href);
    const travel = entry && await entry.text() === '?course=travel';
    const list = await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const open = list.find(client => client.url.startsWith(scope) &&
      (new URL(client.url).searchParams.get('course') === 'travel') === !!travel);
    return open ? open.focus() : self.clients.openWindow(scope + (travel ? '?course=travel' : ''));
  })());
});

self.addEventListener('message', event => {
  if (event.data === 'memoria:warm') event.waitUntil(warm());
  if (event.data === 'memoria:version') event.source?.postMessage({type:'memoria:version',version});
});
