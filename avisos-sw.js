/* v60 · Avisos de las tareas en el móvil. El servidor manda un toque sin contenido; aquí se pide el texto con la clave de este móvil y se enseña. Lo cargan sw.js y test/sw.js. */
(function () {
  'use strict';
  function ajustes() { return caches.open('avisos').then(function (c) { return c.match(new URL('avisos-ajustes', self.registration.scope).href); }).then(function (r) { return r ? r.json() : null; }).catch(function () { return null; }); }
  function textos(a) {
    if (!a || !a.url) return Promise.resolve([]);
    return fetch(a.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ action: 'pushPending', id: a.id, key: a.key }, a.env ? { env: a.env } : {})) }).then(function (r) { return r.json(); }).then(function (j) { return (j && j.ok && j.m) || []; }).catch(function () { return []; });
  }
  self.addEventListener('push', function (e) {
    e.waitUntil(ajustes().then(textos).then(function (L) {
      if (!L.length) L = [{ ti: 'Tareas del equipo', tx: 'Hay novedades. Toca para verlas.', p: '' }]; // sin cobertura para leer el texto; el navegador exige enseñar algo
      return Promise.all(L.map(function (x, i) { return self.registration.showNotification(x.ti, { body: x.tx || '', icon: 'assets/icon-192.png', tag: 'tk' + Date.now() + i, data: { p: x.p || '' } }); }));
    }));
  });
  self.addEventListener('notificationclick', function (e) {
    e.notification.close(); var panel = (e.notification.data || {}).p === 'panel.html', url = new URL((panel ? 'panel.html' : './') + '?tareas', self.registration.scope).href;
    e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (W) {
      var w = W.filter(function (c) { return c.url.indexOf(self.registration.scope) === 0 && /\/panel\.html/.test(c.url) === panel && (panel || !/\/admin|\/guia/.test(c.url)); })[0];
      if (!w) return self.clients.openWindow(url);
      w.postMessage('tareas'); return w.focus();
    }));
  });
})();
