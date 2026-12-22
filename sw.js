// 오프라인 저장: 앱 파일과 Chronos 모형(22 MB)을 처음 열 때 저장하고, 이후에는 네트워크 없이도 작동합니다.
const V='pf-v2';
const SHELL=['./','index.html','ml.js','manifest.webmanifest','vendor/tf.min.js','ort/ort.wasm.min.js','ort/ort-wasm-simd-threaded.mjs','ort/ort-wasm-simd-threaded.wasm','ercot_2025.csv','chronos/chronos_bolt_mini_int8.onnx','icons/icon-192.png','icons/icon-512.png','icons/icon.svg','outlook/','outlook/index.html','outlook/engine.js','outlook/models.js','outlook/data.js','outlook/holidays.js'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==V).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const r=e.request;if(r.method!=='GET')return;
  const u=new URL(r.url),page=r.mode==='navigate';
  if(u.origin!==location.origin&&!/fonts\.(googleapis|gstatic)\.com$/.test(u.hostname))return;
  e.respondWith(page
    // 페이지는 새 버전을 먼저 확인하고, 오프라인이면 저장본을 씁니다.
    ?fetch(r).then(res=>{const c=res.clone();caches.open(V).then(x=>x.put(r,c));return res}).catch(()=>caches.match(r).then(hit=>hit||caches.match(u.pathname.includes('/outlook/')?'outlook/index.html':'index.html')))
    // 나머지는 저장본 우선, 없으면 내려받아 저장합니다.
    :caches.match(r).then(hit=>hit||fetch(r).then(res=>{if(res.ok||res.type==='opaque'){const c=res.clone();caches.open(V).then(x=>x.put(r,c))}return res})));
});
