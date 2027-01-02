// Raise ?v= in index.html and here when a file changes, so old and new files never mix.
// Network first, so a new version shows up at once. The saved copy is for offline use.
// The files in ocr/ and flash/ are large and never change, so once saved they stay, across versions too (rename BIG if one is replaced).
const C='film-lab-13',BIG='film-big-1';
const F=['400','500','600','700'].flatMap(w=>['thai','latin'].map(s=>`../web/fonts/anuphan-${s}-${w}-normal.woff2`)).concat(['400','500','700'].map(w=>`../web/fonts/inter-latin-${w}-normal.woff2`));
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(C).then(c=>c.addAll(['./','index.html','style.css?v=13','engine.js?v=13','reader.js?v=13', 'match.js?v=13', 'i18n.js?v=13','flash.js?v=13','app.js?v=13','sample.jpg','icon.png','manifest.webmanifest','../web/fonts.css',...F])))});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>/^film-lab-/.test(x)&&x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;
  const big=/\/(ocr|flash)\//.test(u.pathname);
  const net=()=>fetch(e.request,{cache:'no-cache'}).then(r=>{if(r.ok){const k=r.clone();e.waitUntil(caches.open(big?BIG:C).then(c=>c.put(e.request,k)))}return r});
  e.respondWith(big?caches.match(e.request).then(r=>r||net()):net().catch(()=>caches.match(e.request)));
});
