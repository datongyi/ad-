/* Bump VERSION when changing shell or stimuli; install is all-or-nothing. */
const VERSION='ad-course-shell-20261230.1', ROOT=new URL('./',self.location.href);
const shell=['index.html','style.css','ux_enhancements.css','ux_enhancements.js','session.js','app.js','exchange.js','clinical.js','offline.js','media.js','patient.html','assets/stimuli.json','assets/v1_catalog.json','assets/demo.wav'];
const url=p=>new URL(p,ROOT).href;
self.addEventListener('install',ev=>ev.waitUntil((async()=>{
  const cache=await caches.open(VERSION);
  const meta=await fetch(url('assets/stimuli.json'),{cache:'reload'});if(!meta.ok)throw Error('素材清单不可用');
  const paths=await meta.json();if(!Array.isArray(paths)||paths.some(p=>!/^assets\/[A-Za-z0-9_-]+\.(png|jpg|webp)$/i.test(p)))throw Error('素材清单格式有误');
  await cache.addAll([...shell,...new Set(paths)].map(p=>new Request(url(p),{cache:'reload'})));
  await self.skipWaiting();
})()));
self.addEventListener('activate',ev=>ev.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith('ad-course-shell-')&&k!==VERSION)await caches.delete(k);await self.clients.claim();})()));
self.addEventListener('fetch',ev=>{if(ev.request.method!=='GET')return;
  const u=new URL(ev.request.url);if(u.origin!==ROOT.origin||u.pathname.startsWith('/api/'))return;
  if(u.pathname===ROOT.pathname)u.pathname+='index.html';u.search='';u.hash='';
  ev.respondWith(caches.open(VERSION).then(async cache=>(await cache.match(u.href))||fetch(ev.request)));
});
