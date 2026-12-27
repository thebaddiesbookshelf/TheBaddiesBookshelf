const CACHE='tbb-pocket-offline-v1';
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.add(new URL('offline.html',self.registration.scope).href)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{if(e.request.mode!=='navigate'||new URL(e.request.url).origin!==self.location.origin)return;e.respondWith(fetch(e.request).catch(()=>caches.open(CACHE).then(c=>c.match(new URL('offline.html',self.registration.scope).href))));});
self.addEventListener('push',e=>{let data={};try{data=e.data?.json()||{}}catch{};e.waitUntil(self.registration.showNotification('The Baddies Bookshelf',{body:typeof data.body==='string'?data.body.slice(0,200):'You have a new TBB update.',icon:new URL('assets/pwa/icon-192.png',self.registration.scope).href,tag:typeof data.tag==='string'&&/^tbb-[0-9]+$/.test(data.tag)?data.tag:undefined,data:{url:'member.html'}}));});
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(self.clients.openWindow(new URL('member.html',self.registration.scope).href));});
