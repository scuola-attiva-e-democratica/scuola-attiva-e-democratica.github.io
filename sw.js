// Copia offline delle pagine principali: il sito si apre anche senza rete.
const C='sad-20261221183949';
const FILES=['./','index.html','logo.webp','logo-s.webp','kensington-2025-26-n2.webp','icon-192.png','manifest.webmanifest'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
// Prima la rete, sempre ricontrollata (no-cache): ogni aggiornamento arriva subito. La copia salvata solo se offline.
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;
  e.respondWith(fetch(e.request,{cache:'no-cache'}).then(r=>{const cp=r.clone();if(r.ok&&new URL(e.request.url).origin===location.origin)caches.open(C).then(c=>c.put(e.request,cp));return r}).catch(()=>caches.match(e.request).then(r=>r||caches.match('index.html'))))});

// Notifiche: mostra l'avviso arrivato da Firebase e apre la votazione quando lo si tocca.
self.addEventListener('push',e=>{let d={};try{d=e.data.json()}catch(x){d={notification:{title:'Scuola Attiva e Democratica',body:e.data&&e.data.text()}}}
  const n=d.notification||{},url=(d.data&&d.data.url)||(d.fcmOptions&&d.fcmOptions.link)||'./';
  e.waitUntil(self.registration.showNotification(n.title||'Scuola Attiva e Democratica',{body:n.body||'',icon:'icon-192.png',badge:'icon-192.png',data:{url},tag:url}))});
self.addEventListener('notificationclick',e=>{e.notification.close();const url=new URL(e.notification.data&&e.notification.data.url||'./',self.location.href).href;
  e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(ws=>{for(const w of ws){if('navigate' in w)return w.navigate(url).then(x=>x&&x.focus())}return clients.openWindow(url)}))});
