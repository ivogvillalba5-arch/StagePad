/* Guarda la app completa para usarla sin internet.
   Al publicar cambios hay que subir el número de versión: así todos reciben los archivos nuevos juntos. */
const V="stagepad-v9";
const FILES=["./", "index.html", "app.js", "estilos.css", "manifest.webmanifest", "remanso-192.png", "remanso-512.png", "vendor/react.js", "vendor/react-dom.js", "vendor/htm.js", "fuentes/big-shoulders-display-700.woff2", "fuentes/big-shoulders-display-800.woff2", "fuentes/instrument-sans-400.woff2", "fuentes/instrument-sans-500.woff2", "fuentes/instrument-sans-600.woff2", "fuentes/martian-mono-400.woff2", "fuentes/martian-mono-500.woff2"];
self.addEventListener("install",e=>e.waitUntil(caches.open(V).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:"reload"})))).then(()=>self.skipWaiting())));
self.addEventListener("activate",e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith("stagepad-")&&x!==V).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener("fetch",e=>{
  if(e.request.method!=="GET"||new URL(e.request.url).origin!==location.origin)return;
  e.respondWith(caches.open(V).then(async c=>await c.match(e.request,{ignoreSearch:true})||fetch(e.request).then(r=>{if(r.ok)c.put(e.request,r.clone());return r}).catch(async()=>e.request.mode==="navigate"&&await c.match("index.html")||Response.error())));
});
