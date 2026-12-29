// Network first, so a new version shows up at once. The saved copy is for offline use.
const C='shot-on-1';
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(C).then(c=>c.addAll(['./','index.html','fonts.css','icon.png','manifest.webmanifest','fonts/anuphan-latin-400-normal.woff2','fonts/anuphan-latin-500-normal.woff2','fonts/anuphan-latin-600-normal.woff2','fonts/anuphan-latin-700-normal.woff2','fonts/anuphan-thai-400-normal.woff2','fonts/anuphan-thai-500-normal.woff2','fonts/anuphan-thai-600-normal.woff2','fonts/anuphan-thai-700-normal.woff2','fonts/inter-latin-400-normal.woff2','fonts/inter-latin-500-normal.woff2','fonts/inter-latin-700-normal.woff2'])))});
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;
  e.respondWith(fetch(e.request).then(r=>{if(r.ok){const k=r.clone();caches.open(C).then(c=>c.put(e.request,k))}return r}).catch(()=>caches.match(e.request)));
});
