/* Service worker: deja la app disponible sin cobertura (carga la web desde el móvil y se actualiza en segundo plano). */
importScripts('avisos-sw.js?v=60'); // avisos de las tareas
var CACHE = 'gx-v47';
// Al publicar: subir CACHE y poner aquí el mismo ?v= que llevan los enlaces de index.html.
var ASSETS = ['./', 'index.html', 'styles.css?v=60', 'app.js?v=60', 'scan.js', 'config.js', 'carreras.js?v=60', 'carreras.css?v=60', 'tareas.js?v=60', 'manifest.webmanifest',
  'assets/logo-blanco.svg', 'assets/icon-180.png', 'assets/icon-192.png', 'assets/icon-512.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(ASSETS.map(function (u) { return new Request(u, { cache: 'reload' }); })); /* sin la copia de 10 min que guarda el navegador: si no, una versión nueva podía instalarse con archivos viejos */ }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== CACHE && k !== 'avisos'; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // las llamadas al servidor de Google no se cachean
  if (/\/guia[^\/]*\.html$/.test(u.pathname)) return; // las guías pesan: no ocupan sitio en el móvil
  // Administración y página de pruebas: primero la red (así una versión nueva se ve en la primera carga); la caché solo si no hay cobertura o tarda más de 4 s.
  // Los archivos con ?v= cambian de dirección en cada versión: si están guardados, valen tal cual.
  var netFirst = /\/test\//.test(u.pathname) || (/\/(admin|panel)\./.test(u.pathname) && !u.searchParams.has('v'));
  e.respondWith(caches.match(e.request).then(function (hit) {
    var net = fetch(u.searchParams.has('v') ? e.request : new Request(u.href, { cache: 'no-cache', credentials: 'same-origin' })).then(function (r) { if (r && r.redirected && e.request.mode === 'navigate') return Response.redirect(r.url, 302); /* /test -> /test/ */ if (r && r.ok) { var cp = r.clone(); e.waitUntil(caches.open(CACHE).then(function (c) { return c.put(e.request, cp); })); } return r; });
    var alt = function () { return caches.match(e.request, { ignoreSearch: true }).then(function (h) { return h || Response.error(); }); };
    if (hit && !netFirst) { net.catch(function () {}); return hit; }
    if (!hit || !netFirst) return net.catch(alt);
    return Promise.race([net, new Promise(function (ok) { setTimeout(function () { ok(hit); }, 4000); })]).catch(function () { return hit; });
  }));
});
