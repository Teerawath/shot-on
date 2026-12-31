// Raise ?v= in index.html and here when a file changes, so old and new files never mix.
// Network first, so a new version shows up at once. The saved copy is for offline use.
// The OCR files in ocr/ are large and never change, so once saved they are served from the copy.
const C='film-lab-12';
const F=['400','500','600','700'].flatMap(w=>['thai','latin'].map(s=>`../web/fonts/anuphan-${s}-${w}-normal.woff2`)).concat(['400','500','700'].map(w=>`../web/fonts/inter-latin-${w}-normal.woff2`));
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(C).then(c=>c.addAll(['./','index.html','style.css?v=12','engine.js?v=12','reader.js?v=12', 'match.js?v=12', 'i18n.js?v=12','app.js?v=12','sample.jpg','icon.png','manifest.webmanifest','../web/fonts.css',...F])))});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>/^film-lab-/.test(x)&&x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;
  const net=()=>fetch(e.request,{cache:'no-cache'}).then(r=>{if(r.ok){const k=r.clone();e.waitUntil(caches.open(C).then(c=>c.put(e.request,k)))}return r});
  e.respondWith(u.pathname.includes('/ocr/')?caches.match(e.request).then(r=>r||net()):net().catch(()=>caches.match(e.request)));
});
