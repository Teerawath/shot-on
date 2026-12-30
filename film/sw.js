// Network first, so a new version shows up at once. The saved copy is for offline use.
// The OCR files in ocr/ are large and never change, so once saved they are served from the copy.
const C='film-lab-1';
const F=['400','500','600','700'].flatMap(w=>['thai','latin'].map(s=>`../web/fonts/anuphan-${s}-${w}-normal.woff2`)).concat(['400','500','700'].map(w=>`../web/fonts/inter-latin-${w}-normal.woff2`));
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(C).then(c=>c.addAll(['./','index.html','style.css','engine.js','reader.js','app.js','sample.jpg','icon.png','manifest.webmanifest','../web/fonts.css',...F])))});
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;
  const net=()=>fetch(e.request).then(r=>{if(r.ok){const k=r.clone();e.waitUntil(caches.open(C).then(c=>c.put(e.request,k)))}return r});
  e.respondWith(u.pathname.includes('/ocr/')?caches.match(e.request).then(r=>r||net()):net().catch(()=>caches.match(e.request)));
});
