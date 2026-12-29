/* Pruebas: sin caché, para ver siempre la última versión. */
importScripts('avisos-sw.js?v=60');
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });
