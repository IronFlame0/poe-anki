const prefix = 'poe-anki-shell-';
const nameOfCache = prefix + version;
const scope = self.registration.scope;
const urls = new Set(files.map(file => new URL(file, scope).href));

self.addEventListener('install', event => {
  event.waitUntil(caches.open(nameOfCache).then(async cache => {
    await cache.addAll([...urls].map(url => new Request(url, { cache: url.includes('/assets/') ? 'default' : 'no-cache' })));
    const html = await cache.match(new URL('index.html',scope).href);
    if (!html || !(await html.text()).includes('name="memoria-version" content="' + version + '"')) {
      throw new Error('Inconsistent app version');
    }
    await self.skipWaiting();
  }));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith(prefix) && key !== nameOfCache)
    .map(key => caches.delete(key)))));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const entry = new URL('index.html', scope).href;
  const path = url.origin + url.pathname;
  const key = request.mode === 'navigate' && (path === scope || path === entry) ? entry : url.href;
  if (!urls.has(key)) return;
  event.respondWith(caches.open(nameOfCache).then(cache => cache.match(key))
    .then(response => response || fetch(request)));
});

self.addEventListener('push', event => {
  event.waitUntil(self.registration.showNotification('Memoria', {
    body:'Время повторить слова.', icon:new URL('icon-192.png',scope).href, tag:'memoria-daily',
  }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(list => {
    const open = list.find(client => client.url.startsWith(scope));
    return open ? open.focus() : self.clients.openWindow(scope);
  }));
});

self.addEventListener('message', event => {
  if (event.data === 'memoria:version') event.source?.postMessage({type:'memoria:version',version});
});
