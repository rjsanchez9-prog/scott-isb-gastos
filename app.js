/* Gastos SCOTT-ISB 2027 · landing móvil. Sin dependencias.
   La clave se valida en el servidor (Apps Script): aquí no hay contraseñas ni listas de personas en el código.
   Sin cobertura: el gasto se guarda en el móvil (IndexedDB) y se envía solo cuando vuelve la señal. */
(function () {
  'use strict';
  var CFG = window.CONFIG || {};
  var MOCK = /[?&]mock=1/.test(location.search) || CFG.backendUrl === 'MOCK';
  var MAX_FILES = 4, MAX_PDF_MB = 7, BLUR_THRESHOLD = 200, TIMEOUT_MS = 60000, AI_DEBOUNCE = 900;
  var $ = function (id) { return document.getElementById(id); };
  var PW_DAYS = 30, RETRY_MIN = [1, 2, 5, 15, 60], MAX_TRIES = 6, AI_MAX_SIDE = 1600; // la clave caduca a los 30 días; la cola reintenta con espera creciente
  var state = { team: null, password: '', pins: {}, salary: false, config: null, files: [], force: false, clientId: '', offline: false, flushing: false, again: false, eventManual: false, ivaAuto: false, clubAuto: false, clubPrev: '', pinWarned: false, pwWarned: false,
    review: false, supAuto: false, uploading: false, sending: '', sendTxt: '', submitting: false, doneId: '', qOpen: false, updateShown: false }; // review: resumen tras la lectura · supAuto: concepto sugerido por el proveedor · sending: gasto de la cola en envío · qOpen: panel de la cola abierto
  var ai = { seq: 0, timer: null, touched: {}, tag: {}, doubt: {}, view: 'none', data: null, filling: false, firstKey: '', read: false }; // lectura automática del papel

  /* ---------- utilidades ---------- */
  function toast(msg) { var t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast._t); toast._t = setTimeout(function () { t.hidden = true; }, 4000); }
  function busy(on, text) { $('busy').hidden = !on; if (text) $('busyText').textContent = text; if (!on) { $('busyProg').hidden = true; $('progFill').style.width = '0%'; $('progFill').className = ''; } }
  function busyProgress(loaded, total, saving) { // barra de subida real; al 100 % pasa a «Guardando en Drive…» con animación indeterminada
    var p = $('busyProg'), f = $('progFill'), t = $('progText'), done = saving || (total > 0 && loaded >= total);
    p.hidden = false;
    if (done) { f.style.width = '100%'; f.className = 'indet'; t.textContent = 'Guardando en Drive…'; $('busyText').textContent = 'Subida completa'; return; }
    var pc = total > 0 ? Math.min(99, Math.floor(loaded / total * 100)) : 0;
    f.className = ''; f.style.width = pc + '%'; t.textContent = 'Subiendo ' + fmtBytes(total) + ' · ' + pc + ' %';
  }
  function show(view) {
    ['loginView', 'formView', 'doneView', 'mineView', 'matView', 'carView', 'docsView'].forEach(function (v) { $(v).hidden = v !== view; });
    $('logout').hidden = view === 'loginView'; $('tabs').hidden = view === 'loginView'; $('guideLink').hidden = view !== 'loginView' && view !== 'docsView' && view !== 'mineView';
    if (view === 'loginView') { $('queueChip').hidden = true; $('queueBanner').hidden = true; state.qOpen = false; }
    $('tabUpload').classList.toggle('active', view !== 'mineView' && view !== 'docsView' && view !== 'matView' && view !== 'carView'); $('tabCar').classList.toggle('active', view === 'carView'); $('tabMat').classList.toggle('active', view === 'matView'); $('tabMine').classList.toggle('active', view === 'mineView'); $('tabDocs').classList.toggle('active', view === 'docsView');
    var rider = !!(state.team && state.team.role === 'corredor'); $('tabDocs').hidden = $('tabCar').hidden = !state.team; $('tabMat').hidden = !(state.team && state.team.rider); $('tabUpload').hidden = rider; $('tabMine').hidden = rider;
    window.scrollTo(0, 0);
  }
  function todayISO() { return new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10); }
  function fmt(n) { return Number(n).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
  function parseAmount(v) {
    v = String(v == null ? '' : v).trim().replace(/[\s€]/g, '');
    if (!v) return NaN;
    var c = v.lastIndexOf(','), d = v.lastIndexOf('.'), dots = (v.match(/\./g) || []).length;
    if (c > -1 && d > -1) v = c > d ? v.replace(/\./g, '').replace(',', '.') : v.replace(/,/g, ''); // el último separador es el decimal
    else if (dots > 1) v = /^[1-9]\d{0,2}(\.\d{3})+$/.test(v) ? v.replace(/\./g, '') : 'x'; // 1.234.567 -> miles
    else if (d > -1 && /^[1-9]\d{0,2}\.\d{3}$/.test(v)) v = v.replace('.', ''); // 1.500 -> mil quinientos (punto + 3 cifras, sin coma = miles)
    else v = v.replace(',', '.'); // 12,5 -> 12.5 · 12.5 se queda igual · 0.500 -> 0,5
    return /^(\d+\.?\d*|\.\d+)$/.test(v) ? Number(v) : NaN;
  }
  function uuid() { return (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) { var r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }); }
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function ssGet(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }
  function ssSet(k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} }
  // La clave se guarda como {pw, exp}: en localStorage («mantener sesión», caduca a los 30 días) o en sessionStorage. Un valor antiguo sin caducidad se descarta.
  function readPw(store) { var raw = null; try { raw = store.getItem('gx.pw'); } catch (e) {} if (!raw) return null; var o = null; try { o = JSON.parse(raw); } catch (e) {} return (o && typeof o === 'object' && o.pw) ? o : null; }
  function savedPassword() {
    var o = null;
    try {
      o = readPw(localStorage);
      if (o && !(o.exp > Date.now())) { localStorage.removeItem('gx.pw'); o = null; } // caducada (o guardada por una versión anterior): se pide de nuevo
      else if (!o) { localStorage.removeItem('gx.pw'); o = readPw(sessionStorage); if (!o) sessionStorage.removeItem('gx.pw'); }
    } catch (e) {}
    return o ? o.pw : '';
  }
  function savePassword(pw, remember) {
    try {
      var old = remember ? readPw(localStorage) : null, exp = (old && old.pw === pw && old.exp > Date.now()) ? old.exp : Date.now() + PW_DAYS * 86400000; // la caducidad no se alarga al reabrir la app
      (remember ? localStorage : sessionStorage).setItem('gx.pw', JSON.stringify({ pw: pw, exp: remember ? exp : 0 }));
    } catch (e) {}
  }
  function clearSession() { // borra credenciales y preferencias de la persona; la cola de gastos pendientes se conserva
    state.mpin = ''; state.pins = {}; state.team = null;
    try { ['gx.pw', 'gx.ts', 'gx.payer', 'gx.cfg', 'gx.pins', 'gx.mpin', 'gx.person', 'gx.events', cacheKey('gx.docs'), cacheKey('gx.mine'), cacheKey('gx.mat'), cacheKey('gx.matd'), cacheKey('gx.carr'), cacheKey('gx.carl'), cacheKey('gx.rank')].forEach(function (k) { localStorage.removeItem(k); sessionStorage.removeItem(k); }); } catch (e) {}
  }
  // v52: última respuesta de «Documentos» y «Mis gastos» de la persona que ha entrado; se enseña al momento y el servidor la renueva por detrás. Se borra al salir.
  function cacheKey(k) { return k + (MOCK ? '.demo' : CFG.env ? '.' + CFG.env : ''); }
  function cacheGet(k) { try { var o = JSON.parse(lsGet(cacheKey(k)) || 'null'); return o && state.team && o.by === state.team.name && o.r && o.r.ok ? o.r : null; } catch (e) { return null; } }
  function cacheSet(k, r) { if (state.team && r && r.ok && lsGet('gx.ts')) lsSet(cacheKey(k), JSON.stringify({ by: state.team.name, r: r })); } // solo con «mantener la sesión en este móvil»
  function loadPins() { state.mpin = ssGet('gx.mpin') || ''; try { state.pins = JSON.parse(ssGet('gx.pins') || '{}') || {}; } catch (e) { state.pins = {}; } }
  function savePins() { ssSet('gx.pins', JSON.stringify(state.pins)); }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); } // también comillas: sirve para texto y para atributos
  function dmy(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso == null ? '' : iso)); return m ? m[3] + '/' + m[2] + '/' + m[1] : String(iso == null ? '' : iso); } // 2026-11-05 -> 05/11/2026 (si no es ISO se deja tal cual)
  function isoKey(s) { var m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(String(s == null ? '' : s)); return m ? m[3] + '-' + m[2] + '-' + m[1] : String(s == null ? '' : s).slice(0, 10); } // clave ordenable de una fecha dd/mm/aaaa o ISO
  function fmtBytes(n) { n = Number(n) || 0; return n < 1048576 ? Math.max(1, Math.round(n / 1024)) + ' KB' : (n / 1048576).toFixed(1).replace('.', ',') + ' MB'; }
  function trunc(s, n) { s = String(s == null ? '' : s); return s.length > n ? s.slice(0, n - 1).replace(/\s+$/, '') + '…' : s; }

  /* ---------- iconos SVG (trazo currentColor, sin emojis) ---------- */
  var ICONS = {
    camera: '<path d="M3 8a2 2 0 0 1 2-2h2l1.5-2h7L17 6h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><circle cx="12" cy="13" r="3.5"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="M21 16l-5-5-9 9"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    doc: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/>',
    ticket: '<path d="M6 3h12v18l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5L6 21z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
    invoice: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/><path d="M10 13h5M10 17h5"/>',
    queue: '<path d="M4 6h16M4 12h8M4 18h6"/><circle cx="17" cy="16" r="4"/><path d="M17 14v2l1.5 1"/>',
    refresh: '<path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 4v5h-5"/>',
    fuel: '<path d="M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16"/><path d="M3 21h12"/><path d="M7 8h4"/><path d="M14 10h2a2 2 0 0 1 2 2v5a1.5 1.5 0 0 0 3 0V9l-2.5-2.5"/>',
    food: '<path d="M6 3v18M4 3v5a2 2 0 0 0 4 0V3"/><path d="M18 3c-2.2 2-3.5 5-3.5 8H18v10"/>',
    bed: '<path d="M3 18V7"/><path d="M3 12h18v6"/><path d="M3 16h18"/><path d="M6 12V9h6v3"/>',
    car: '<path d="M5 16l1.5-5.5A2 2 0 0 1 8.4 9h7.2a2 2 0 0 1 1.9 1.5L19 16"/><path d="M3 16h18v3H3z"/><circle cx="7" cy="19" r="1.5"/><circle cx="17" cy="19" r="1.5"/>',
    tools: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9z"/>',
    other: '<circle cx="6" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="18" cy="12" r="1.3" fill="currentColor"/>',
    cart: '<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.7 12h11.6L21 7H6"/>',
    parking: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M9 17V7h4a3 3 0 0 1 0 6H9"/>',
    plane: '<path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    wallet: '<path d="M4 7a2 2 0 0 1 2-2h12v4"/><rect x="3" y="7" width="18" height="13" rx="2"/><circle cx="16.5" cy="13.5" r="1.3" fill="currentColor"/>',
    card: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h4"/>',
    warn: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18.5v.5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 17l.7 1.8 1.8.7-1.8.7L19 22l-.7-1.8-1.8-.7 1.8-.7z"/>',
    chevron: '<path d="M6 9l6 6 6-6"/>'
  };
  function icon(name, size) { // SVG inline decorativo: siempre con texto al lado
    var s = size || 22;
    return '<svg class="ic" viewBox="0 0 24 24" width="' + s + '" height="' + s + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + (ICONS[name] || ICONS.other) + '</svg>';
  }
  function setStatus(el, name, text) { el.innerHTML = (name ? icon(name, 14) + ' ' : '') + esc(text); } // texto de estado con icono delante (el texto siempre escapado)

  /* ---------- cola local (IndexedDB, con respaldo en memoria) ---------- */
  var memQ = [];
  function idb() { return new Promise(function (res, rej) { if (!window.indexedDB) return rej(new Error('sin IndexedDB')); var r = indexedDB.open('gx-queue', 1); r.onupgradeneeded = function () { r.result.createObjectStore('q', { keyPath: 'clientId' }); }; r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; r.onblocked = function () { rej(new Error('IndexedDB ocupada')); }; }); }
  function qOp(mode, fn) { return idb().then(function (db) { return new Promise(function (res, rej) { var tx = db.transaction('q', mode), r = fn(tx.objectStore('q')); tx.oncomplete = function () { res(r && r.result); }; tx.onerror = function () { rej(tx.error); }; tx.onabort = function () { rej(tx.error || new Error('IndexedDB: guardado interrumpido')); }; }); }); } // onabort: con el móvil lleno solo llega este aviso
  function memDel(id) { memQ = memQ.filter(function (x) { return x.clientId !== id; }); }
  function qPut(item) { return qOp('readwrite', function (s) { return s.put(item); }).then(function () { memDel(item.clientId); }).catch(function () { memQ = memQ.filter(function (x) { return x.clientId !== item.clientId; }); memQ.push(item); }); }
  function qSaved(id) { return qOp('readonly', function (s) { return s.get(id); }).then(function (r) { return !!r; }).catch(function () { return false; }); } // ¿está de verdad en el disco del móvil?
  function qDel(id) { return qOp('readwrite', function (s) { return s.delete(id); }).catch(function () {}).then(function () { memDel(id); }); }
  function qAll() { return qOp('readonly', function (s) { return s.getAll(); }).then(function (r) { return (r || []).concat(memQ); }).catch(function () { return memQ.slice(); }).then(function (l) { return l.filter(function (i) { return (i.env || '') === (CFG.env || ''); }); }); } // los gastos de la página de pruebas y los reales nunca se mezclan

  // Cola visible: chip «N en cola» en la cabecera (ámbar; rojo si hay errores) y panel con cada gasto, su estado y botones por gasto.
  function queueStatus(i, now) {
    if (state.sending === i.clientId) return { t: state.sendTxt || 'Enviando…', c: 'send' };
    if (otherOwner(i)) return { t: 'Lo guardó ' + i.by + ': se enviará cuando entre con su cuenta', c: '' };
    if (i.failedMsg) return { t: 'Error: ' + i.failedMsg, c: 'err' };
    if (i.nextTry > now) return { t: (i.srvFail ? 'El servidor no ha respondido bien' : 'Esperando cobertura') + ' · próximo intento en ' + Math.max(1, Math.ceil((i.nextTry - now) / 60000)) + ' min', c: '' };
    return { t: navigator.onLine ? 'Pendiente de enviar' : 'Esperando cobertura', c: '' };
  }
  /** Gasto guardado por otra persona con su cuenta en este mismo móvil: no se envía con la sesión de quien esté ahora (quedaría a nombre equivocado). */
  function otherOwner(i) { return !!(i.by && state.team && i.by !== state.team.name); }
  function renderQueue() {
    qAll().then(function (items) {
      var b = $('queueBanner'), chip = $('queueChip');
      if (!items.length || $('loginView').hidden === false) { b.hidden = true; chip.hidden = true; chip.setAttribute('aria-expanded', 'false'); state.qOpen = false; $('queueList').innerHTML = ''; return; }
      var failed = items.filter(function (i) { return i.failedMsg; }), now = Date.now(), next = 0;
      var wait = items.length - failed.length;
      items.forEach(function (i) { if (!i.failedMsg && i.nextTry > now && (!next || i.nextTry < next)) next = i.nextTry; });
      chip.hidden = false; chip.className = 'qchip' + (failed.length ? ' err' : ''); chip.innerHTML = icon('queue', 18) + '<span>' + items.length + ' en cola</span>';
      chip.setAttribute('aria-label', items.length + ' gasto' + (items.length > 1 ? 's' : '') + ' en cola' + (failed.length ? ', ' + failed.length + ' con error' : '') + '. Ver la lista');
      chip.setAttribute('aria-expanded', state.qOpen ? 'true' : 'false');
      var txt = '';
      if (wait) txt += wait + ' gasto' + (wait > 1 ? 's' : '') + ' guardado' + (wait > 1 ? 's' : '') + ' en el móvil, pendiente' + (wait > 1 ? 's' : '') + ' de enviar: se envían solos.' + (next ? ' Próximo intento en ' + Math.max(1, Math.ceil((next - now) / 60000)) + ' min.' : '');
      if (failed.length) txt += (txt ? ' ' : '') + failed.length + ' con error: revisa el motivo y pulsa Reintentar o Descartar.';
      $('queueText').textContent = txt;
      items.sort(function (a, b2) { return (a.savedAt || 0) - (b2.savedAt || 0); });
      $('queueList').innerHTML = items.map(function (i) {
        var d = i.data || {}, inf = i.info || {}, st = queueStatus(i, now), title = d.supplier || d.concept || 'Gasto', sub = (d.supplier ? d.concept + ' · ' : '') + (inf.label || '') + (d.date ? ' · ' + dmy(d.date) : '');
        return '<li data-id="' + esc(i.clientId) + '"><div class="qi"><b>' + esc(title) + '</b><span class="muted">' + esc(sub) + '</span></div><span class="qa">' + fmt(d.amount || 0) + ' €</span>'
          + '<span class="qs ' + st.c + '">' + (st.c === 'err' ? icon('warn', 14) + ' ' : st.c === 'send' ? '<span class="aispin"></span>' : icon('clock', 14) + ' ') + esc(st.t) + '</span>'
          + '<div class="qbtns"><button type="button" data-act="retry">' + icon('refresh', 16) + 'Reintentar</button>' + (i.dupe ? '<button type="button" data-act="force">Enviar igualmente</button>' : '') + '<button type="button" data-act="discard" class="qdel">' + icon('close', 16) + 'Descartar</button></div></li>';
      }).join('');
      $('queueRetry').hidden = items.length < 2;
      b.hidden = !state.qOpen;
    });
  }
  function discardQueued(id) { // borra el gasto de la cola local (con sus archivos, que viajan dentro del propio registro)
    return qAll().then(function (items) { return Promise.all(items.filter(function (i) { return i.clientId === id; }).map(function (i) { return qDel(i.clientId); })); }).then(renderQueue);
  }
  function forceQueued(id) { // «Enviar igualmente» un posible duplicado
    return qAll().then(function (items) { return Promise.all(items.filter(function (i) { return i.dupe && (!id || i.clientId === id); }).map(function (i) { i.failedMsg = ''; i.tries = 0; i.nextTry = 0; i.forceSend = true; return qPut(i); })); }).then(function () { if (navigator.onLine) flushQueue(); else renderQueue(); });
  }

  /* ---------- API (real o simulada) ---------- */
  function api(body, onProgress) { // onProgress(cargado, total, guardando): si se pide, la subida va por XHR para ver el progreso real; si XHR falla (CORS) o no existe, se usa fetch
    if (CFG.env) body = Object.assign({}, body, { env: CFG.env }); // entorno de pruebas: solo existe si config.js lo define
    if (state.team && !/^team(Login|CodeRequest|SetPin|Logout)$/.test(body.action)) { // v45: con sesión personal no viajan ni la clave del equipo ni el PIN
      body = Object.assign({}, body, { teamSession: state.team.t }); delete body.password; delete body.pin; delete body.person;
      if (body.action === 'submit' && body.data) body.data = Object.assign({}, body.data, { payer: payerOf(body.data.person) });
      if (LEE[body.action]) return leer(body.action, 0);
      if (/^(submit|docUpload|docSign)$/.test(body.action)) { cambio(); var fin = function (r) { cambio(); return r; }; return conSesion(body, onProgress).then(fin, function (e) { cambio(); throw e; }); }
      return conSesion(body, onProgress);
    }
    return apiRaw(body, onProgress);
  }
  function conSesion(body, onProgress) {
    var tk = state.team.t;
    return apiRaw(body, onProgress).then(function (r) { if (r && r.sessionError && state.team && state.team.t === tk) teamLost(r.error); return r; }); // una respuesta tardía de otra sesión no echa a quien está dentro
  }
  /* v53: lo que se lee al abrir (listas, documentos y gastos) viaja en una sola petición; dos lecturas iguales a la vez son una; y si se guarda algo mientras una lectura viaja, se vuelve a pedir. */
  var LEE = { teamMe: 1, docsMine: 1, mine: 1, material: 1 }, cola = [], vuelo = {}, cambios = 0, sinLote = false;
  function cambio() { cambios++; vuelo = {}; }
  function leer(a, vez) {
    var tk = state.team.t, clave = tk + a; if (vuelo[clave]) return vuelo[clave];
    var n = cambios, listo = function () { if (vuelo[clave] === p) delete vuelo[clave]; }, p = new Promise(function (ok, mal) { cola.push({ a: a, tk: tk, ok: ok, mal: mal }); if (cola.length === 1) Promise.resolve().then(enviarCola); }).then(function (r) {
      listo(); return n !== cambios && vez < 2 && state.team && state.team.t === tk ? leer(a, vez + 1) : r;
    }, function (e) { listo(); throw e; });
    vuelo[clave] = p; return p;
  }
  function enviarCola() {
    var q = cola, env = CFG.env ? { env: CFG.env } : {}; cola = [];
    q = q.filter(function (x) { if (state.team && state.team.t === x.tk) return true; x.mal(netError('Sesión cerrada')); return false; }); if (!q.length) return;
    var una = function (x) { conSesion(Object.assign({ action: x.a, teamSession: x.tk }, env)).then(x.ok, x.mal); };
    if (q.length === 1 || sinLote) return q.forEach(una);
    conSesion(Object.assign({ action: 'teamBatch', teamSession: q[0].tk, items: q.map(function (x) { return x.a; }) }, env)).then(function (r) {
      if (r && r.ok && Array.isArray(r.batch) && r.batch.length === q.length) return q.forEach(function (x, i) { x.ok(r.batch[i]); });
      if (r && r.sessionError) return q.forEach(function (x) { x.ok(r); });
      sinLote = true; q.forEach(una); // servidor anterior: de una en una, como siempre
    }, function (e) { q.forEach(function (x) { x.mal(e); }); });
  }
  function apiRaw(body, onProgress) {
    if (MOCK) return demo.then(function (d) { return d.mockApi(body, onProgress); });
    if (!CFG.backendUrl || /PEGAR/.test(CFG.backendUrl)) return Promise.reject(netError('La plataforma aún no está conectada al servidor.'));
    if (onProgress && window.XMLHttpRequest && ('upload' in XMLHttpRequest.prototype)) {
      return xhrApi(body, onProgress).catch(function (e) { if (e && e.cors) return fetchApi(body); throw e; });
    }
    return fetchApi(body);
  }
  function xhrApi(body, onProgress) {
    return new Promise(function (res, rej) {
      var x = new XMLHttpRequest(), timer = null, finished = false;
      function arm() { clearTimeout(timer); timer = setTimeout(function () { if (finished) return; finished = true; try { x.abort(); } catch (e) {} rej(netError('Tiempo agotado')); }, TIMEOUT_MS); } // 60 s sin actividad (cada avance de la subida reinicia la cuenta)
      x.open('POST', CFG.backendUrl, true); // las redirecciones de Apps Script las sigue XHR de forma nativa
      try { x.setRequestHeader('Content-Type', 'text/plain;charset=UTF-8'); } catch (e) {} // text/plain evita el preflight CORS
      x.upload.onprogress = function (e) { arm(); if (e.lengthComputable) onProgress(e.loaded, e.total, false); };
      x.upload.onload = function () { arm(); onProgress(1, 1, true); }; // todo subido: el servidor está guardando
      x.onload = function () {
        if (finished) return; finished = true; clearTimeout(timer);
        var ct = ''; try { ct = x.getResponseHeader('content-type') || ''; } catch (e) {}
        if (x.status < 200 || x.status >= 300 || !/json/i.test(ct)) return rej(serverError(x.status));
        var j = null; try { j = JSON.parse(x.responseText); } catch (e) { return rej(serverError(x.status)); }
        res(j);
      };
      x.onerror = function () { if (finished) return; finished = true; clearTimeout(timer); var e = netError('Sin conexión'); e.cors = navigator.onLine !== false; rej(e); }; // estado 0: sin red o bloqueo CORS; con cobertura se reintenta por fetch
      x.onabort = function () { if (finished) return; finished = true; clearTimeout(timer); rej(netError('Tiempo agotado')); };
      arm();
      try { x.send(JSON.stringify(body)); } catch (e) { if (!finished) { finished = true; clearTimeout(timer); var er = netError('Sin conexión'); er.cors = true; rej(er); } }
    });
  }
  function fetchApi(body) {
    var ctl = ('AbortController' in window) ? new AbortController() : null, timer = ctl ? setTimeout(function () { ctl.abort(); }, TIMEOUT_MS) : null;
    // text/plain evita el preflight CORS con Apps Script
    return fetch(CFG.backendUrl, { method: 'POST', body: JSON.stringify(body), redirect: 'follow', signal: ctl ? ctl.signal : undefined })
      .then(function (r) {
        if (timer) clearTimeout(timer);
        var ct = ''; try { ct = (r.headers && r.headers.get('content-type')) || ''; } catch (e) {}
        if (!r.ok || !/json/i.test(ct)) throw serverError(r.status); // Apps Script siempre contesta JSON: HTML o un código de error es un fallo de Google, no falta de cobertura
        return r.json().catch(function () { throw serverError(r.status); });
      })
      .catch(function (e) { if (timer) clearTimeout(timer); if (e && e.server) throw e; throw netError(e && e.name === 'AbortError' ? 'Tiempo agotado' : 'Sin conexión'); });
  }
  function netError(m) { var e = new Error(m); e.network = true; e.server = false; return e; }
  function serverError(status) { var e = new Error('El servidor ha respondido con un error (código ' + (status || '?') + '): inténtalo en unos minutos'); e.network = false; e.server = true; e.status = status; return e; }

  /* ---------- acceso ---------- */
  function startSession(pw, cfg, offline) {
    state.password = pw; state.config = cfg; state.offline = !!offline; state.pinWarned = false; state.pwWarned = false; loadPins(); carBadge(0); if (state.team) carTasks(); if (state.team && /[?&]tareas/.test(location.search)) { try { history.replaceState(null, '', location.pathname); } catch (e) {} setTimeout(carTar, 0); }
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {} // evita que el móvil borre la cola de pendientes
    if (state.team && state.team.role === 'corredor') { show('docsView'); openDocs(); return; } // los corredores sin gastos entran en «Documentos»; también tienen «Material»
    initForm(); show('formView'); draftRestore(); renderQueue(); flushQueue(); if (state.team) docsBadge();
  }
  function doLogin(pw, remember, silent) {
    busy(true, 'Comprobando…');
    return api({ action: 'login', password: pw }).then(function (res) {
      busy(false);
      if (!res || !res.ok) { if (!silent) { $('loginError').textContent = (res && res.error) || 'Clave incorrecta'; $('loginError').hidden = false; } else { if (/Clave incorrecta/.test((res && res.error) || '')) draftClear(true); clearSession(); } /* la clave cambió: el borrador no pasa a quien entre con la nueva */ return false; }
      savePassword(pw, remember);
      lsSet('gx.cfg', JSON.stringify(res.config));
      startSession(pw, res.config, false); return true;
    }).catch(function (e) {
      busy(false);
      var cfg = null; try { cfg = JSON.parse(lsGet('gx.cfg') || 'null'); } catch (er) {}
      if (silent && cfg) { startSession(pw, cfg, true); toast(e && e.server ? e.message : 'Sin cobertura: puedes registrar gastos, se enviarán después.'); return true; }
      if (!silent) { $('loginError').textContent = e.message === 'Sin conexión' ? 'No se pudo conectar. Revisa la cobertura.' : (e.message || 'Error'); $('loginError').hidden = false; }
      return false;
    });
  }
  /** Cierra la sesión en este móvil. Primero las credenciales y lo guardado; la limpieza de pantalla va después y nunca puede impedirlo. keep: el gasto a medias se queda en el borrador (sesión caducada). */
  function leave(keep) {
    try { if (keep) draftSave(); else draftClear(true); } catch (e) {}
    draft.on = false; clearSession(); state.password = ''; state.docs = null; matReset(); $('matBody').innerHTML = ''; if (car) car.reset(); mine.res = null; mine.seq = (mine.seq || 0) + 1; cambio(); sinLote = false; if ($('todoCard')) { $('todoCard').hidden = true; $('todoCard').innerHTML = ''; } $('queueBanner').hidden = true;
    try { formWipe(); } catch (e) {}
    show('loginView');
  }
  function sessionLost(msg) { // la clave del equipo ha cambiado: fuera de la sesión y motivo en la pantalla de acceso (la cola de pendientes se conserva)
    leave(false); $('password').value = ''; // con la clave compartida no se sabe quién entrará después: el borrador no se guarda
    $('loginError').textContent = msg; $('loginError').hidden = false;
  }

  /* ---------- v45: acceso personal (correo + PIN) ---------- */
  function readTs() { var o = null; try { o = JSON.parse(lsGet('gx.ts') || ssGet('gx.ts') || 'null'); } catch (e) {} return (o && o.t && o.exp > Date.now()) ? o : null; }
  function payerOf(person) { if (!state.team) return ''; if (person === state.team.name) return 'yo'; var c = (state.config && state.config.persons) || []; var p = c.filter(function (x) { return x.name === person; })[0]; return p && p.supplier ? 'proveedor' : 'tarjeta'; }
  function startTeam(res, remember) {
    var exp = Date.now() + (remember ? 30 : 0.5) * 86400000, o = { t: res.session || state.team.t, name: res.me.name, role: res.me.role || 'staff', rider: !!res.me.rider, salary: !!res.me.salary, exp: (state.team && !res.session) ? state.team.exp : exp };
    state.team = o; try { (remember || lsGet('gx.ts') ? localStorage : sessionStorage).setItem('gx.ts', JSON.stringify(o)); } catch (e) {}
    if (res.config) lsSet('gx.cfg', JSON.stringify(res.config));
    startSession('', res.config || JSON.parse(lsGet('gx.cfg') || 'null'), !res.config);
  }
  /** Comprueba la sesión guardada sin hacer esperar. Caducada -> api() ya vuelve al acceso (teamLost). Si han cambiado las listas o el papel de la persona, se aplican (con un gasto a medias, la próxima vez que se abra). */
  function checkTeam(token) {
    api({ action: 'teamMe' }).then(function (r) {
      if (!state.team || state.team.t !== token || !r || !r.ok) return; // un fallo pasajero del servidor no echa a nadie
      var o = state.team, role = r.me.role || 'staff', changed = o.name !== r.me.name || o.role !== role, cfgNew = r.config && JSON.stringify(r.config) !== JSON.stringify(state.config);
      o.name = r.me.name; o.role = role; o.rider = !!r.me.rider; o.salary = !!r.me.salary; $('tabMat').hidden = !o.rider; if (!o.rider && !$('matView').hidden) changed = true;
      try { (lsGet('gx.ts') ? localStorage : sessionStorage).setItem('gx.ts', JSON.stringify(o)); } catch (e) {}
      if (r.config) lsSet('gx.cfg', JSON.stringify(r.config));
      if (changed) startSession('', r.config || state.config, false);
      else if (cfgNew && role !== 'corredor' && !formDirty() && !state.submitting && $('doneView').hidden && $('mineView').hidden) { state.config = r.config; initForm(); }
    }).catch(function (e) { if (e && e.network) { state.offline = true; toast('Sin cobertura: puedes registrar gastos, se enviarán después.'); } });
  }
  function teamLost(msg) {
    var em = $('teamEmail').value || lsGet('gx.email') || '';
    leave(true); $('teamEmail').value = em; // lo que estuviera a medias queda en el borrador y vuelve al entrar de nuevo
    $('loginError').textContent = msg || 'Tu sesión ha caducado. Vuelve a entrar con tu correo y tu PIN.'; $('loginError').hidden = false;
  }
  function loginErr(m) { $('loginError').textContent = m; $('loginError').hidden = !m; }
  function teamLogin() {
    var em = $('teamEmail').value.trim(), pin = $('teamPin').value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) return loginErr('Escribe tu correo.');
    if (!/^\d{6}$/.test(pin)) return loginErr('El PIN tiene 6 cifras.');
    loginErr(''); busy(true, 'Comprobando…'); lsSet('gx.email', em);
    api({ action: 'teamLogin', email: em, pin: pin }).then(function (res) {
      busy(false);
      if (!res || !res.ok) { loginErr((res && res.error) || 'Correo o PIN incorrectos.'); if (res && res.noPin) $('resetBtn').focus(); return; }
      $('teamPin').value = ''; startTeam(res, $('remember').checked); toast('Hola, ' + res.me.name.split(' ')[0]);
    }).catch(function (e) { busy(false); loginErr(e && e.server ? e.message : 'No se pudo conectar. Revisa la cobertura.'); });
  }
  function resetMode(on) { $('resetBox').hidden = !on; $('teamPinRow').hidden = on; $('teamLoginBtn').textContent = on ? 'Guardar mi PIN y entrar' : 'Entrar'; $('resetBtn').textContent = on ? 'Volver' : 'Crear o cambiar mi PIN'; state.resetting = on; loginErr(''); }
  function resetRequest() {
    if (state.resetting) { resetMode(false); return; }
    var em = $('teamEmail').value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) { loginErr('Escribe primero tu correo y vuelve a pulsar «Crear o cambiar mi PIN».'); $('teamEmail').focus(); return; }
    busy(true, 'Enviando el código…'); lsSet('gx.email', em);
    api({ action: 'teamCodeRequest', email: em }).then(function (res) {
      busy(false);
      if (!res || !res.ok) { loginErr((res && res.error) || 'No se pudo enviar el código.'); return; }
      resetMode(true); $('resetInfo').textContent = res.message + ' Si no lo ves, mira en «Spam» o «Promociones». Si tu correo no está dado de alta, pídeselo a administración.'; $('resetCode').focus();
    }).catch(function (e) { busy(false); loginErr(e && e.server ? e.message : 'No se pudo conectar. Revisa la cobertura.'); });
  }
  function resetSave() {
    var em = $('teamEmail').value.trim(), code = $('resetCode').value.replace(/\D/g, ''), p1 = $('resetPin').value.trim(), p2 = $('resetPin2').value.trim();
    if (code.length !== 6) return loginErr('Escribe el código de 6 cifras que te ha llegado al correo.');
    if (!/^\d{6}$/.test(p1)) return loginErr('El PIN nuevo tiene que tener 6 cifras.');
    if (p1 !== p2) return loginErr('Los dos PIN no coinciden.');
    loginErr(''); busy(true, 'Guardando tu PIN…');
    api({ action: 'teamSetPin', email: em, code: code, pin: p1, remember: $('remember').checked }).then(function (res) {
      busy(false);
      if (!res || !res.ok) { loginErr((res && res.error) || 'No se pudo guardar el PIN.'); return; }
      ['resetCode', 'resetPin', 'resetPin2'].forEach(function (i) { $(i).value = ''; }); resetMode(false);
      startTeam(res, $('remember').checked); toast('PIN guardado. Hola, ' + res.me.name.split(' ')[0]);
    }).catch(function (e) { busy(false); loginErr(e && e.server ? e.message : 'No se pudo conectar. Revisa la cobertura.'); });
  }
  /* «¿Quién lo ha pagado?»: con sesión personal la persona no se elige; el servidor pone el nombre */
  var PAYERS = [['yo', 'wallet', 'Lo he pagado yo', 'Te lo devolvemos en la liquidación'], ['tarjeta', 'card', 'Tarjeta del club', 'No entra en tu liquidación'], ['proveedor', 'invoice', 'Transferencia del club', 'Factura de proveedor (agencia…)']];
  function applyTeamMode() {
    var on = !!state.team;
    $('payerBox').hidden = !on; $('personLabel').hidden = on; $('person').hidden = on; $('mineAsk').hidden = on;
    if (!on) return;
    var c = state.config, sel = $('person'), card = c.persons.filter(function (x) { return !x.reimbursable && !x.supplier; })[0], sup = c.persons.filter(function (x) { return x.supplier; })[0];
    sel.innerHTML = ''; sel.appendChild(opt(state.team.name, state.team.name, { reimb: '1', sup: '0', nopin: '1' }));
    if (card) sel.appendChild(opt(card.name, card.name, { reimb: '0', sup: '0', nopin: '1' }));
    if (sup) sel.appendChild(opt(sup.name, sup.name, { reimb: '1', sup: '1', nopin: '1' }));
    var names = { yo: state.team.name, tarjeta: card && card.name, proveedor: sup && sup.name }, box = $('payerTiles'); box.innerHTML = '';
    PAYERS.forEach(function (p) {
      if (!names[p[0]]) return;
      var b = document.createElement('button'); b.type = 'button'; b.className = 'dtile'; b.setAttribute('role', 'radio'); b.dataset.v = names[p[0]];
      b.innerHTML = icon(p[1], 26) + '<span><b>' + esc(p[2]) + '</b><small>' + esc(p[3]) + '</small></span>';
      b.addEventListener('click', function () { sel.value = b.dataset.v; lsSet('gx.payer', p[0]); onPersonChange(); });
      box.appendChild(b);
    });
    $('whoAmI').textContent = 'Has entrado como ' + state.team.name + '.'; $('heroWho').textContent = 'Hola, ' + state.team.name.split(' ')[0];
    var last = lsGet('gx.payer'); sel.value = names[last] || state.team.name; onPersonChange();
  }
  function markPayer() { var v = $('person').value; Array.prototype.forEach.call($('payerTiles').querySelectorAll('.dtile'), function (b) { var on = b.dataset.v === v; b.classList.toggle('on', on); b.setAttribute('aria-checked', on ? 'true' : 'false'); }); }

  /* ---------- formulario ---------- */
  function opt(v, t, extra) { var o = document.createElement('option'); o.value = v; o.textContent = t; if (extra) Object.keys(extra).forEach(function (k) { o.dataset[k] = extra[k]; }); return o; }
  function initForm() {
    var c = state.config, p = $('person'), e = $('event'), k = $('concept'), mp = $('minePerson');
    p.innerHTML = ''; e.innerHTML = ''; k.innerHTML = ''; mp.innerHTML = ''; state.eventManual = false;
    p.appendChild(opt('', 'Selecciona tu nombre…')); mp.appendChild(opt('', 'Selecciona tu nombre…'));
    var fw = $('forWhom'); fw.innerHTML = ''; fw.appendChild(opt('', 'Nadie en concreto'));
    c.persons.forEach(function (x) { p.appendChild(opt(x.name, x.name, { reimb: x.reimbursable ? '1' : '0', sup: x.supplier ? '1' : '0', nopin: x.noPin ? '1' : '0' })); mp.appendChild(opt(x.name, x.name, { nopin: x.noPin ? '1' : '0' })); if (x.reimbursable && !x.supplier) fw.appendChild(opt(x.name, x.name)); });
    e.appendChild(opt('', 'Selecciona el evento…'));
    var groups = {};
    c.events.forEach(function (x) { var q = x.project ? 'P' : (x.quarter || 0); (groups[q] = groups[q] || []).push(x); });
    Object.keys(groups).sort(function (a, b) { return a === 'P' ? -1 : b === 'P' ? 1 : (a < b ? -1 : 1); }).forEach(function (q) {
      var g = document.createElement('optgroup'); g.label = q === 'P' ? 'Proyecto de todo el año' : (q === '0' ? 'Sin evento' : 'Trimestre ' + q);
      groups[q].forEach(function (x) { g.appendChild(opt(x.id, x.label)); }); e.appendChild(g);
    });
    k.appendChild(opt('', 'Tipo de gasto…'));
    c.concepts.forEach(function (x) { k.appendChild(opt(x, x)); });
    buildConceptTiles(); buildDocTiles(); buildIvaChips();
    var lp = lsGet('gx.person'); if (lp) { p.value = lp; mp.value = lp; }
    $('date').value = ''; $('date').max = todayISO(); $('date').min = '2026-11-01';
    $('minePin').value = ''; mine.res = null; mine.person = ''; $('mineBody').innerHTML = '';
    aiReset(); onPersonChange(); onMinePersonChange(); applyTeamMode(); updateSteps();
  }
  /* ---------- IVA en chips grandes (el <select id="ivaRate"> oculto sigue siendo el valor real) ---------- */
  var IVA_CHIPS = [['21', '21 %'], ['10', '10 %'], ['4', '4 %'], ['0', '0 %'], ['multi', 'Varios']];
  function buildIvaChips() {
    var box = $('ivaChips'); box.innerHTML = '';
    IVA_CHIPS.forEach(function (c) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'rchip'; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', 'false'); b.dataset.v = c[0]; b.textContent = c[1];
      if (c[0] === 'multi') b.title = 'Varios tipos de IVA (supermercado…): se desglosan debajo';
      if (c[0] === '0') b.title = 'Exento (0 %)';
      b.addEventListener('click', function () { var s = $('ivaRate'); if (s.value === c[0]) return; s.value = c[0]; s.dispatchEvent(new Event('change', { bubbles: true })); });
      box.appendChild(b);
    });
    syncIvaChips();
  }
  function syncIvaChips() { var v = $('ivaRate').value; Array.prototype.forEach.call($('ivaChips').querySelectorAll('.rchip'), function (b) { var on = b.dataset.v === v; b.classList.toggle('on', on); b.setAttribute('aria-checked', on ? 'true' : 'false'); }); }
  /* ---------- tipo de documento en dos teselas (Factura / Ticket); otros tipos del servidor, como chips ---------- */
  var DOC_FACT = 'Factura completa', DOC_TICKET = 'Ticket / factura simplificada';
  function docTypes() { var c = state.config || {}, l = Array.isArray(c.docTypes) ? c.docTypes : (c.meta && Array.isArray(c.meta.docTypes) ? c.meta.docTypes : null); l = (l || []).map(function (x) { return String(x).trim(); }).filter(Boolean); return l.length ? l : [DOC_FACT, DOC_TICKET]; }
  function buildDocTiles() {
    var sel = $('docType'), tiles = $('docTiles'), more = $('docMore'), list = docTypes();
    if (list.indexOf(DOC_FACT) < 0) list.unshift(DOC_FACT); if (list.indexOf(DOC_TICKET) < 0) list.splice(1, 0, DOC_TICKET); // las dos de siempre van fijas: el resto de la app las distingue por nombre
    sel.innerHTML = ''; sel.appendChild(opt('', 'Elige…')); list.forEach(function (t) { sel.appendChild(opt(t, t)); });
    tiles.innerHTML = ''; more.innerHTML = '';
    function pick(v) { if (sel.value === v) return; sel.value = v; sel.dispatchEvent(new Event('change', { bubbles: true })); }
    [[DOC_FACT, 'invoice', 'Factura', 'Con razón social y NIF del emisor'], [DOC_TICKET, 'ticket', 'Ticket', 'Factura simplificada: solo establecimiento e importe']].forEach(function (d) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'dtile'; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', 'false'); b.dataset.v = d[0];
      b.innerHTML = icon(d[1], 28) + '<b>' + esc(d[2]) + '</b><small>' + esc(d[3]) + '</small>';
      b.addEventListener('click', function () { pick(d[0]); }); tiles.appendChild(b);
    });
    var extra = list.filter(function (t) { return t !== DOC_FACT && t !== DOC_TICKET; });
    extra.forEach(function (t) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'rchip'; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', 'false'); b.dataset.v = t; b.textContent = t;
      b.addEventListener('click', function () { pick(t); }); more.appendChild(b);
    });
    more.hidden = !extra.length;
    syncDocTiles();
  }
  function syncDocTiles() { var v = $('docType').value; Array.prototype.forEach.call(document.querySelectorAll('#docTiles .dtile, #docMore .rchip'), function (b) { var on = b.dataset.v === v; b.classList.toggle('on', on); b.setAttribute('aria-checked', on ? 'true' : 'false'); }); }
  /* ---------- teselas de concepto (los más usados a un toque; el resto en «Más tipos») ---------- */
  var TOP = [['Comida', 'food', 'Comida'], ['Supermercado', 'cart', 'Supermercado'], ['Diésel', 'fuel', 'Diésel'], ['Peajes/Parking', 'parking', 'Peajes · Parking'], ['Hotel/Apartamentos', 'bed', 'Hotel'], ['Vuelos/Barco', 'plane', 'Vuelos · Barco'], ['Coche de alquiler', 'car', 'Coche alquiler'], ['Material/Recambios', 'tools', 'Material'], ['Otros', 'other', 'Otros']];
  var conceptWired = false;
  function buildConceptTiles() {
    var box = $('conceptTiles'), have = {}; box.innerHTML = '';
    Array.prototype.forEach.call($('concept').options, function (o) { have[o.value] = 1; });
    TOP.forEach(function (t) {
      if (!have[t[0]]) return;
      var b = document.createElement('button'); b.type = 'button'; b.className = 'ct'; b.dataset.v = t[0];
      b.innerHTML = '<span class="ci">' + icon(t[1], 24) + '</span><span class="cl">' + esc(t[2]) + '</span>';
      b.addEventListener('click', function () { $('concept').value = t[0]; $('concept').dispatchEvent(new Event('change', { bubbles: true })); });
      box.appendChild(b);
    });
    var m = document.createElement('button'); m.type = 'button'; m.className = 'ct'; m.id = 'conceptMoreBtn';
    m.innerHTML = '<span class="ci">' + icon('plus', 24) + '</span><span class="cl">Más tipos</span>';
    m.addEventListener('click', function () { $('conceptMore').hidden = !$('conceptMore').hidden; });
    box.appendChild(m);
    if (!conceptWired) { $('concept').addEventListener('change', syncConceptTiles); conceptWired = true; }
    syncConceptTiles();
  }
  function syncConceptTiles() {
    var v = $('concept').value, inTop = false;
    Array.prototype.forEach.call($('conceptTiles').querySelectorAll('.ct[data-v]'), function (b) { var on = b.dataset.v === v; b.classList.toggle('on', on); if (on) inTop = true; });
    $('conceptMoreBtn').classList.toggle('on', !!v && !inTop);
    if (v && !inTop) $('conceptMore').hidden = false; else if (inTop) $('conceptMore').hidden = true;
  }
  function personNeedsPin(name) { var os = $('person') ? $('person').options : []; for (var i = 0; i < os.length; i++) if (os[i].value === name) return os[i].dataset.nopin !== '1'; return true; }
  function needsPin() { var o = $('person').options[$('person').selectedIndex]; return !!($('person').value && o && o.dataset.nopin !== '1'); }
  function onPersonChange() {
    var sel = $('person'), o = sel.options[sel.selectedIndex], n = $('personNote');
    if (o && o.dataset.sup === '1') { n.textContent = 'Factura de un proveedor (agencia de viajes, etc.) que pagará el club por transferencia: queda pendiente de pago hasta que se abone. Indica en "Más datos" para quién es.'; n.hidden = false; }
    else if (o && o.dataset.reimb === '0') { n.textContent = 'Pago con la tarjeta del club: se guarda para el IVA, pero NO entra en ninguna liquidación de gastos.'; n.hidden = false; } else n.hidden = true;
    applyEvent();
    $('pinBox').hidden = !needsPin(); $('pin').value = needsPin() ? (state.pins[sel.value] || (sel.value !== 'José María Sánchez' && state.mpin) || '') : ''; state.salary = false; $('pinStatus').textContent = '';
    if (sel.value) { lsSet('gx.person', sel.value); if ($('minePerson').value !== sel.value) { $('minePerson').value = sel.value; onMinePersonChange(); } } // «Mis gastos» sigue a la persona elegida aquí
    if (state.team) { state.salary = !!(state.team.salary && sel.value === state.team.name); markPayer(); updateIva(); }
    else if (needsPin() && $('pin').value) verifyPin();
    updateStep2();
  }
  /* ---------- pasos: marca de completado, plegado y resumen «Revisa y envía» ---------- */
  function stepCard(n) { return document.querySelector('.stepc[data-step="' + n + '"]'); }
  function amountOk() { var a = parseAmount($('amount').value); return !isNaN(a) && a > 0; }
  function dateOk() { var d = $('date').value; return !!d && d >= '2026-11-01' && d <= todayISO(); }
  function stepDone(n) { // mismas condiciones que validate(), paso a paso
    var a = parseAmount($('amount').value);
    switch (n) {
      case 1: return state.files.length > 0;
      case 2: return !!($('person').value && $('event').value && (!needsPin() || $('pin').value.trim()));
      case 3: return dateOk() && amountOk();
      case 4: return !!$('concept').value;
      case 5: var r = $('ivaRate').value; return !!r && (r !== 'multi' || !multiErrors(a).length) && (isTicket() || !!$('inClub').value) && (!needsIrpf() || irpfValue() !== '');
      case 6: var d = $('docType').value; if (!d) return false; if (d !== DOC_FACT) return !(isHon() || (needsIrpf() && irpfPositive())); return $('supplier').value.trim().length >= 2 && !!$('docNumber').value.trim() && !nifCheck($('nif').value).error;
    }
    return false;
  }
  function ivaText() { var r = $('ivaRate').value; if (!r) return ''; if (r === 'multi') { var rows = breakdown(), tot = 0; rows.forEach(function (x) { tot += x.b + x.c; }); return 'Varios tipos' + (rows.length ? ' · desglose ' + fmt(tot) + ' €' : ''); } return r + ' %'; }
  function docShort() { var d = $('docType').value; return d === DOC_FACT ? 'Factura' : d === DOC_TICKET ? 'Ticket' : d; }
  function stepValue(n) { // resumen corto que se ve en la cabecera cuando el paso está plegado
    switch (n) {
      case 1: return state.files.length ? state.files.length + ' archivo' + (state.files.length > 1 ? 's' : '') : '';
      case 2: return [$('person').value, $('event').value ? eventLabel() : ''].filter(Boolean).join(' · ');
      case 3: return [dateOk() ? dmy($('date').value) : '', amountOk() ? fmt(parseAmount($('amount').value)) + ' €' : ''].filter(Boolean).join(' · ');
      case 4: return $('concept').value;
      case 5: return [ivaText(), (!isTicket() && $('inClub').value) ? 'Club: ' + $('inClub').value : ''].filter(Boolean).join(' · ');
      case 6: return docShort();
    }
    return '';
  }
  function setCollapsed(n, on) { var c = stepCard(n); if (!c) return; c.classList.toggle('collapsed', !!on); c.querySelector('.step').setAttribute('aria-expanded', on ? 'false' : 'true'); }
  function isCollapsed(n) { var c = stepCard(n); return !!(c && c.classList.contains('collapsed')); }
  function openStep(n, focusId) { // despliega el paso, lo pone a la vista y lleva el foco al campo
    if (n === 'more') { $('more').open = true; $('more').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    else { setCollapsed(n, false); var c = stepCard(n); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    if (focusId) { var el = $(focusId); if (el && el.focus && !el.hidden) setTimeout(function () { try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); } }, 350); }
  }
  function updateSteps() { // una sola fuente de verdad: los campos. Se llama en cada cambio del formulario
    for (var n = 1; n <= 6; n++) {
      var c = stepCard(n); if (!c) continue;
      var ok = stepDone(n), num = c.querySelector('.num');
      num.classList.toggle('done', ok); num.innerHTML = ok ? icon('check', 18) : String(n);
      num.setAttribute('aria-label', 'Paso ' + n + (ok ? ', completado' : ''));
      c.querySelector('.sval').textContent = stepValue(n);
    }
    syncIvaChips(); syncDocTiles(); renderReview();
  }
  function updateStep2() { updateSteps(); }
  var REVIEW_ROWS = [['Fecha', function () { return dateOk() ? dmy($('date').value) : ''; }, 3, 'date'], ['Importe', function () { return amountOk() ? fmt(parseAmount($('amount').value)) + ' €' : ''; }, 3, 'amount'],
    ['Concepto', function () { return $('concept').value; }, 4, 'conceptTiles'], ['IVA', ivaText, 5, 'ivaChips'], ['A nombre del club', function () { return isTicket() ? null : $('inClub').value; }, 5, 'inClub'],
    ['Tipo de documento', docShort, 6, 'docTiles'], ['Proveedor', function () { return $('supplier').value.trim(); }, 'more', 'supplier'], ['Nº de documento', function () { return $('docNumber').value.trim(); }, 'more', 'docNumber']];
  function renderReview() {
    var card = $('reviewCard'), form = $('expenseForm');
    form.classList.toggle('review', !!state.review);
    if (!state.review) { card.hidden = true; return; }
    $('reviewRows').innerHTML = REVIEW_ROWS.map(function (r) {
      var v = r[1](); if (v === null) return ''; // fila que no aplica (p. ej. «a nombre del club» con un ticket)
      var optional = r[2] === 'more' && $('docType').value !== DOC_FACT;
      return '<div class="rrow' + (!v && !optional ? ' miss' : '') + '"><span class="rk">' + esc(r[0]) + '</span><span class="rv">' + (v ? esc(v) : (optional ? '<span class="muted">Opcional</span>' : 'Sin rellenar')) + '</span><button type="button" class="rbtn" data-step="' + r[2] + '" data-focus="' + r[3] + '" aria-label="Cambiar ' + esc(r[0].toLowerCase()) + '">Cambiar</button></div>';
    }).join('');
    card.hidden = false;
  }
  function enterReview() { // tras la lectura: lo que ya está completo se pliega y se revisa en la tarjeta; lo que falte sigue abierto
    state.review = true;
    [3, 4, 5, 6].forEach(function (n) { setCollapsed(n, stepDone(n)); });
    if ($('docType').value === DOC_FACT && stepDone(6)) $('more').open = false;
    updateSteps();
  }
  function leaveReview() { state.review = false; [1, 2, 3, 4, 5, 6].forEach(function (n) { setCollapsed(n, false); }); renderReview(); }
  var HON = 'Honorarios profesionales';
  function irpfValue() {
    var v = $('irpfRate').value; if (v !== 'other') return v;
    var t = $('irpfOther').value.trim().replace(',', '.'), n = /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
    return (!isNaN(n) && n >= 0 && n <= 47) ? String(Math.round(n * 100) / 100) : '';
  }
  function isHon() { return $('concept').value === HON; } // reglas exclusivas de honorarios (factura completa, un solo IVA, partida anual)
  function irpfList() { var l = state.config && state.config.irpfConcepts; return Array.isArray(l) ? l : [HON]; } // conceptos que piden retención (respaldo: solo honorarios)
  function needsIrpf() { return irpfList().indexOf($('concept').value) >= 0; }
  function irpfPositive() { var v = irpfValue(); return v !== '' && Number(v) > 0; }
  function isTicket() { return $('docType').value === 'Ticket / factura simplificada'; }
  function updateIrpfWarn() { $('irpfWarn').hidden = !(needsIrpf() && irpfPositive() && isTicket()); }
  var TRAVEL = ['Vuelos/Barco', 'Hotel/Apartamentos', 'Coche de alquiler', 'Inscripciones'];
  function updateWhom() {
    var po = $('person').options[$('person').selectedIndex], c = $('concept').value;
    var show = !!c && c !== HON && ((po && po.dataset.sup === '1') || TRAVEL.indexOf(c) >= 0);
    $('forWhomBox').hidden = !show; if (!show) $('forWhom').value = '';
  }
  function verifyPin() {
    var person = $('person').value, pin = $('pin').value.trim(), st = $('pinStatus');
    if (!person || !pin) { st.textContent = ''; state.salary = false; return Promise.resolve(false); }
    if (state.offline || !navigator.onLine) { st.textContent = 'Sin cobertura: el PIN se comprobará al enviar.'; return Promise.resolve(false); }
    return api({ action: 'pin', password: state.password, person: person, pin: pin }).then(function (res) {
      if (res && res.ok && res.master) { state.mpin = pin; ssSet('gx.mpin', pin); state.salary = false; setStatus(st, 'check', 'PIN maestro: solo sirve para consultar «Mis gastos» de esta persona'); updateIva(); return true; }
      if (res && res.ok) { state.pins[person] = pin; savePins(); state.salary = !!res.salary; setStatus(st, 'check', 'PIN correcto'); updateIva(); retryFailed(person, true); return true; }
      state.salary = false; st.textContent = (res && res.error) || 'PIN incorrecto'; updateIva(); return false;
    }).catch(function (e) { st.textContent = (e && e.server) ? e.message : 'No se pudo comprobar (sin conexión).'; return false; });
  }
  function updateIva() {
    updateWhom();
    var hon = isHon(), irp = needsIrpf();
    $('amountLabel').textContent = irp ? 'Total de la factura ANTES de la retención (base + IVA)' : 'Importe IVA incluido';
    var a = parseAmount($('amount').value), r = $('ivaRate').value, el = $('ivaCalc'), ir = irpfValue(), ic = $('irpfCalc'); $('irpfOther').hidden = $('irpfRate').value !== 'other';
    $('irpfBox').hidden = !irp; $('irpfNote').hidden = !(hon && state.salary);
    $('irpfHelp').textContent = hon ? 'Pon el porcentaje que indique la factura del profesional.' : 'Si quien te factura es un autónomo, su factura suele llevar retención de IRPF (15 % o 7 %). Elige 0 % si no lleva.';
    if (hon && !$('docType').value) { $('docType').value = 'Factura completa'; updateDoc(); }
    updateIrpfWarn();
    ic.hidden = true; $('ivaMulti').hidden = r !== 'multi'; if (r === 'multi') updateMulti();
    if (!isNaN(a) && a > 0 && r !== '' && r !== 'multi') {
      var base = Math.round(a / (1 + Number(r) / 100) * 100) / 100, cuota = Math.round((a - base) * 100) / 100; // base redondeada y cuota por diferencia: siempre suman el importe
      el.textContent = 'Base imponible ' + fmt(base) + ' € · IVA ' + fmt(cuota) + ' €'; el.hidden = false;
      if (irp && ir !== '') { var ret = Math.round(base * Number(ir)) / 100; ic.textContent = 'Retención ' + fmt(ret) + ' € · A transferir ' + fmt(a - ret) + ' €'; ic.hidden = false; }
    } else el.hidden = true;
  }

  /* ---------- atajos: último evento e IVA sugerido ---------- */
  function evMap() { var m = null; try { m = JSON.parse(lsGet('gx.events') || '{}'); } catch (e) {} return (m && typeof m === 'object' && !Array.isArray(m)) ? m : {}; }
  function rememberEvent(person, id) { if (!person || !id) return; var m = evMap(); m[person] = id; lsSet('gx.events', JSON.stringify(m)); }
  function updateEventHint() { var p = $('person').value, id = p ? evMap()[p] : ''; $('eventHint').hidden = !(id && $('event').value === id); }
  function applyEvent() { // deja puesto el último evento de esta persona, salvo que ya haya elegido uno a mano; la primera vez no hay nada
    var e = $('event'), p = $('person').value, id = p ? evMap()[p] : '', ok = false;
    Array.prototype.forEach.call(e.options, function (o) { if (id && o.value === id) ok = true; });
    if (!state.eventManual) e.value = ok ? id : '';
    updateEventHint();
  }
  function suggestIva() {
    var c = $('concept').value, d = state.config && state.config.ivaDefaults, sel = $('ivaRate'), n = $('ivaSuggest'), v = (c && d && Object.prototype.hasOwnProperty.call(d, c)) ? String(d[c]).trim() : '';
    if (['21', '10', '4', '0'].indexOf(v) < 0) v = '';
    if (sel.value !== '' && !state.ivaAuto) return; // la persona ya eligió el IVA: no se pisa
    if (v) { sel.value = v; state.ivaAuto = true; n.textContent = 'Sugerido para ' + c + ': ' + v + ' %. Cámbialo si tu ticket dice otro.'; n.hidden = false; }
    else if (state.ivaAuto) { sel.value = ''; state.ivaAuto = false; n.hidden = true; n.textContent = ''; }
  }
  function onConceptChange() { suggestIva(); updateIva(); }
  function onIvaChange() { state.ivaAuto = false; $('ivaSuggest').hidden = true; aiTouch('iva'); updateIva(); } // cambio hecho por la persona

  /* ---------- varios tipos de IVA (supermercado…) ---------- */
  var RATES = [21, 10, 4, 0];
  function money(v) { var n = parseAmount(v); return isNaN(n) ? 0 : Math.round(n * 100) / 100; }
  function breakdown() {
    var rows = [];
    RATES.forEach(function (rt) { var b = money($('mb' + rt).value), c = rt === 0 ? 0 : money($('mc' + rt).value); if (b > 0) rows.push({ r: rt, b: b, c: c }); });
    return rows;
  }
  function updateMulti() {
    RATES.forEach(function (rt) {
      if (rt === 0) return;
      var c = $('mc' + rt), b = money($('mb' + rt).value);
      if (!c.dataset.manual) c.value = b > 0 ? (Math.round(b * rt) / 100).toFixed(2).replace('.', ',') : '';
    });
    var rows = breakdown(), base = 0, cuota = 0, a = parseAmount($('amount').value), el = $('multiSum');
    rows.forEach(function (x) { base += x.b; cuota += x.c; });
    var tot = Math.round((base + cuota) * 100) / 100;
    if (!rows.length) { el.textContent = ''; el.className = 'small'; return; }
    var ok = !isNaN(a) && Math.abs(tot - a) <= 0.02, noA = isNaN(a) || a <= 0;
    setStatus(el, noA ? '' : (ok ? 'check' : 'warn'), 'Suma del desglose: ' + fmt(tot) + ' € (base ' + fmt(base) + ' + IVA ' + fmt(cuota) + ')' + (noA ? '' : ok ? ' · cuadra con el importe' : ' · el importe es ' + fmt(a) + ' €: revisa los números'));
    el.className = 'small ' + (noA ? '' : ok ? 'msum-ok' : 'msum-bad');
  }
  function multiErrors(a) {
    var rows = breakdown(), e = [], base = 0, cuota = 0;
    if (isHon()) return ['Los honorarios profesionales llevan un único tipo de IVA'];
    if (rows.length < 2) return ['Rellena la base de al menos dos tipos de IVA (si solo hay uno, elígelo en la lista)'];
    rows.forEach(function (x) {
      base += x.b; cuota += x.c;
      if (Math.abs(x.c - x.b * x.r / 100) > 0.05) e.push('La cuota del ' + x.r + ' % no cuadra con su base (debería rondar ' + fmt(Math.round(x.b * x.r) / 100) + ' €)');
    });
    if (!e.length && !isNaN(a) && Math.abs(base + cuota - a) > 0.02) e.push('El desglose suma ' + fmt(base + cuota) + ' € y el importe es ' + fmt(a) + ' €');
    return e;
  }

  /* ---------- fotos y archivos ---------- */
  function blobToBase64(blob) { return new Promise(function (res, rej) { var r = new FileReader(); r.onload = function () { res(String(r.result).split(',')[1]); }; r.onerror = rej; r.readAsDataURL(blob); }); }
  function loadImage(file) { return new Promise(function (res, rej) { var url = URL.createObjectURL(file), img = new Image(); img.onload = function () { res({ img: img, url: url }); }; img.onerror = function () { rej(new Error('No se pudo leer la imagen')); }; img.src = url; }); }
  function sharpness(src) {
    var w = Math.min(500, src.width), h = Math.round(src.height * w / src.width), c = document.createElement('canvas'); c.width = w; c.height = h;
    var x = c.getContext('2d'); x.drawImage(src, 0, 0, w, h); var d = x.getImageData(0, 0, w, h).data, g = new Float32Array(w * h), i, j;
    for (i = 0, j = 0; i < d.length; i += 4, j++) g[j] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    var s = 0, s2 = 0, n = 0, yy, xx;
    for (yy = 1; yy < h - 1; yy++) for (xx = 1; xx < w - 1; xx++) { i = yy * w + xx; var l = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w]; s += l; s2 += l * l; n++; }
    var m = s / n; c.width = c.height = 0; return s2 / n - m * m;
  }
  function freeCanvas(c) { if (c && c.width) { c.width = 0; c.height = 0; } } // libera la memoria del lienzo temporal (en móviles cuenta mucho)
  function processImage(file) {
    return loadImage(file).then(function (o) {
      var max = 1800, w = o.img.naturalWidth, h = o.img.naturalHeight, s = Math.min(1, max / Math.max(w, h));
      w = Math.round(w * s); h = Math.round(h * s);
      var c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(o.img, 0, 0, w, h);
      var sharp = sharpness(c); URL.revokeObjectURL(o.url);
      return new Promise(function (res) { c.toBlob(res, 'image/jpeg', 0.82); }).then(function (blob) {
        freeCanvas(c);
        return blobToBase64(blob).then(function (b64) { return { kind: 'img', name: file.name || 'foto.jpg', mime: 'image/jpeg', base64: b64, preview: URL.createObjectURL(blob), size: blob.size, sharp: sharp }; });
      });
    });
  }
  /* ---------- recorte: detección automática + esquinas ajustables ---------- */
  // La foto original se conserva siempre (imagen fiel para una posible revisión); lo que se ve y se contabiliza es el recorte.
  var SRC_MAX = 2800, CROP_MAX_SIDE = 3000, CROP_MAX_PIXELS = 8e6, ORIG_MAX_BYTES = 5 * 1048576, ORIG_REDUCED_SIDE = 3500;
  function sha256Hex(blob) {
    if (!(window.crypto && crypto.subtle && blob.arrayBuffer)) return Promise.resolve('');
    return blob.arrayBuffer().then(function (b) { return crypto.subtle.digest('SHA-256', b); }).then(function (d) {
      return Array.prototype.map.call(new Uint8Array(d), function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
    }).catch(function () { return ''; });
  }
  function canvasToBlob(c, q) { return new Promise(function (res) { c.toBlob(res, 'image/jpeg', q); }); }
  function fileInfo(blob, name) {
    return Promise.all([blobToBase64(blob), sha256Hex(blob)]).then(function (r) { return { name: name, mime: blob.type, base64: r[0], sha256: r[1], size: blob.size }; });
  }
  // La original va tal cual salió de la cámara; solo si pesa demasiado (o no es JPEG/PNG) se recomprime sin recortar.
  function originalBlob(file, src) {
    if ((file.type === 'image/jpeg' || file.type === 'image/png') && file.size <= ORIG_MAX_BYTES) return Promise.resolve(file);
    var k = Math.min(1, ORIG_REDUCED_SIDE / Math.max(src.width, src.height)), c = document.createElement('canvas');
    c.width = Math.round(src.width * k); c.height = Math.round(src.height * k); c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    return canvasToBlob(c, 0.88).then(function (b) { // el servidor admite 9 MB por archivo: si aún pesa demasiado, se reduce algo más
      if (b.size <= 8 * 1048576) { freeCanvas(c); return b; }
      var k2 = 2500 / Math.max(c.width, c.height), c2 = document.createElement('canvas'); c2.width = Math.round(c.width * k2); c2.height = Math.round(c.height * k2);
      c2.getContext('2d').drawImage(c, 0, 0, c2.width, c2.height); freeCanvas(c);
      return canvasToBlob(c2, 0.8).then(function (b2) { freeCanvas(c2); return b2; });
    });
  }
  function autoQuad(src) {
    var k = Math.min(1, 420 / Math.max(src.width, src.height)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(src.width * k)); c.height = Math.max(1, Math.round(src.height * k));
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    var r = Scan.detect(c.getContext('2d').getImageData(0, 0, c.width, c.height)), fx = src.width / c.width, fy = src.height / c.height;
    freeCanvas(c);
    return { found: r.found, quad: r.quad.map(function (p) { return [p[0] * fx, p[1] * fy]; }) };
  }
  function cropDialog(file, idx, total) {
    return loadImage(file).then(function (o) {
      var k = Math.min(1, SRC_MAX / Math.max(o.img.naturalWidth, o.img.naturalHeight)), src = document.createElement('canvas');
      src.width = Math.round(o.img.naturalWidth * k); src.height = Math.round(o.img.naturalHeight * k);
      src.getContext('2d').drawImage(o.img, 0, 0, src.width, src.height); URL.revokeObjectURL(o.url);
      var det = autoQuad(src);
      return new Promise(function (resolve) {
        var view = $('cropView'), cv = $('cropCanvas'), ctx = cv.getContext('2d'), dpr = window.devicePixelRatio || 1;
        var q = det.quad.map(function (p) { return p.slice(); }), rot = 0, active = -1, off = [0, 0], scale = 1;
        $('cropCount').textContent = total > 1 ? 'Foto ' + idx + ' de ' + total : '';
        var cut = det.found && [[0, 0, 1], [0, 1, 1], [1, 0, 1], [1, 1, 1]].some(function (s) { // dos esquinas pegadas al mismo borde de la foto: el papel puede estar cortado
          var n = det.quad.filter(function (p) { var v = s[0] ? p[1] : p[0], m = s[0] ? src.height : src.width; return s[1] ? v >= m * 0.985 : v <= m * 0.015; }).length;
          return n >= 2;
        });
        $('cropHint').textContent = !det.found ? 'No hemos podido detectar los bordes. Arrastra las esquinas hasta las puntas del documento o usa la foto completa.'
          : cut ? 'El papel llega al borde de la foto: puede que falte una parte. Si es así, usa «Repetir foto» y haz la foto más lejos.'
          : 'Hemos detectado el documento. Comprueba que las 4 esquinas están en sus puntas y arrástralas si hace falta.';
        function eff() { return [0, 1, 2, 3].map(function (i) { return q[(i + rot) % 4]; }); }
        function disp(p) { return [p[0] * scale, p[1] * scale]; }
        function layout() {
          var st = $('cropStage'), W = Math.max(100, st.clientWidth - 16), H = Math.max(100, st.clientHeight - 16);
          scale = Math.min(W / src.width, H / src.height);
          var cw = Math.round(src.width * scale), ch = Math.round(src.height * scale);
          cv.style.width = cw + 'px'; cv.style.height = ch + 'px'; cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr);
          draw();
        }
        function draw() {
          var cw = cv.width / dpr, ch = cv.height / dpr, d = q.map(disp), e = eff().map(disp), i;
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, cw, ch); ctx.drawImage(src, 0, 0, cw, ch);
          ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.beginPath(); ctx.rect(0, 0, cw, ch); ctx.moveTo(d[0][0], d[0][1]);
          for (i = 1; i < 4; i++) ctx.lineTo(d[i][0], d[i][1]);
          ctx.closePath(); ctx.fill('evenodd');
          ctx.lineWidth = 2; ctx.strokeStyle = '#3ddc84'; ctx.beginPath(); ctx.moveTo(d[0][0], d[0][1]);
          for (i = 1; i < 4; i++) ctx.lineTo(d[i][0], d[i][1]);
          ctx.closePath(); ctx.stroke();
          ctx.lineWidth = 4; ctx.strokeStyle = '#ffd66e'; ctx.beginPath(); ctx.moveTo(e[0][0], e[0][1]); ctx.lineTo(e[1][0], e[1][1]); ctx.stroke(); // lado de «arriba» del resultado
          for (i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(d[i][0], d[i][1], i === active ? 15 : 12, 0, 6.2832); ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#3ddc84'; ctx.stroke(); }
          if (active >= 0) { // lupa: el dedo tapa la esquina, así se ve con precisión
            var R = 48, h = d[active], lx = h[0] < cw / 2 ? cw - R - 8 : R + 8, ly = R + 8, z = 3, sx = q[active][0] - R / (z * scale), sy = q[active][1] - R / (z * scale), sw = 2 * R / (z * scale);
            ctx.save(); ctx.beginPath(); ctx.arc(lx, ly, R, 0, 6.2832); ctx.clip(); ctx.fillStyle = '#000'; ctx.fillRect(lx - R, ly - R, 2 * R, 2 * R);
            ctx.drawImage(src, sx, sy, sw, sw, lx - R, ly - R, 2 * R, 2 * R); ctx.restore();
            ctx.lineWidth = 3; ctx.strokeStyle = '#3ddc84'; ctx.beginPath(); ctx.arc(lx, ly, R, 0, 6.2832); ctx.stroke();
            ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(lx - 10, ly); ctx.lineTo(lx + 10, ly); ctx.moveTo(lx, ly - 10); ctx.lineTo(lx, ly + 10); ctx.stroke();
          }
        }
        function pos(e) { var r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
        cv.onpointerdown = function (e) {
          var p = pos(e), best = -1, bd = 52, i, h, dd;
          for (i = 0; i < 4; i++) { h = disp(q[i]); dd = Math.hypot(h[0] - p[0], h[1] - p[1]); if (dd < bd) { bd = dd; best = i; } }
          if (best < 0) return;
          active = best; h = disp(q[best]); off = [h[0] - p[0], h[1] - p[1]];
          try { cv.setPointerCapture(e.pointerId); } catch (x) {}
          e.preventDefault(); draw();
        };
        cv.onpointermove = function (e) {
          if (active < 0) return;
          var p = pos(e); q[active] = [Math.min(src.width, Math.max(0, (p[0] + off[0]) / scale)), Math.min(src.height, Math.max(0, (p[1] + off[1]) / scale))];
          e.preventDefault(); draw();
        };
        cv.onpointerup = cv.onpointercancel = function () { active = -1; draw(); };
        function finish(r) { view.hidden = true; document.body.classList.remove('noscroll'); window.removeEventListener('resize', layout); resolve(r); }
        $('cropRotate').onclick = function () { rot = (rot + 1) % 4; draw(); };
        $('cropAuto').onclick = function () { q = det.quad.map(function (p) { return p.slice(); }); rot = 0; draw(); };
        $('cropUse').onclick = function () {
          var e = eff();
          if (!Scan.isConvex(e) || Scan.polyArea(e) < src.width * src.height * 0.02) { toast('Las esquinas se cruzan o el recorte es muy pequeño: colócalas en las 4 puntas del documento'); return; }
          finish({ mode: 'crop', quad: e, src: src });
        };
        $('cropFull').onclick = function () { finish({ mode: 'full', src: src }); };
        $('cropCancel').onclick = function () { finish({ mode: 'cancel', src: src }); };
        view.hidden = false; document.body.classList.add('noscroll'); window.addEventListener('resize', layout); layout();
      });
    });
  }
  // Devuelve el documento a adjuntar: { …, role, sha256, orig? }. null si el usuario prefiere repetir la foto.
  function processPhoto(file, idx, total) {
    if (!window.Scan) return processImage(file);
    busy(false);
    return cropDialog(file, idx, total).then(function (r) {
      if (r.mode === 'cancel') { freeCanvas(r.src); return null; }
      busy(true, 'Preparando imagen…');
      return originalBlob(file, r.src).then(function (ob) {
        return fileInfo(ob, file.name || 'foto.jpg').then(function (orig) {
          if (r.mode === 'full') { var sh = sharpness(r.src); freeCanvas(r.src); return { kind: 'img', name: orig.name, mime: orig.mime, base64: orig.base64, sha256: orig.sha256, role: 'original', preview: URL.createObjectURL(ob), size: orig.size, sharp: sh }; }
          var sz = Scan.outputSize(r.quad, CROP_MAX_SIDE, CROP_MAX_PIXELS), sd = r.src.getContext('2d').getImageData(0, 0, r.src.width, r.src.height);
          var c = document.createElement('canvas'); c.width = sz.w; c.height = sz.h;
          c.getContext('2d').putImageData(new ImageData(Scan.warp(sd.data, r.src.width, r.src.height, r.quad, sz.w, sz.h), sz.w, sz.h), 0, 0);
          sd = null; freeCanvas(r.src);
          var sharp = sharpness(c);
          return canvasToBlob(c, 0.86).then(function (cb) {
            freeCanvas(c);
            return fileInfo(cb, file.name || 'foto.jpg').then(function (crop) {
              return { kind: 'img', name: crop.name, mime: 'image/jpeg', base64: crop.base64, sha256: crop.sha256, role: 'recorte', preview: URL.createObjectURL(cb), size: crop.size, sharp: sharp, orig: orig };
            });
          });
        });
      }).catch(function (e) { freeCanvas(r.src); throw e; });
    });
  }
  // Lo que se envía al servidor: por cada documento, el recorte y, aparte, la foto original con su huella SHA-256.
  function filesPayload() {
    var out = [];
    state.files.forEach(function (f, i) {
      out.push({ name: f.name, mime: f.mime, base64: f.base64, doc: i + 1, role: f.role || '', sha256: f.sha256 || '' });
      if (f.orig) out.push({ name: f.orig.name, mime: f.orig.mime, base64: f.orig.base64, doc: i + 1, role: 'original', sha256: f.orig.sha256 || '' });
    });
    return out;
  }
  function addFiles(list) {
    var arr = Array.prototype.slice.call(list || []);
    if (!arr.length) return;
    if (state.files.length + arr.length > MAX_FILES) { toast('Máximo ' + MAX_FILES + ' archivos por gasto'); arr = arr.slice(0, MAX_FILES - state.files.length); }
    var nImg = arr.filter(function (f) { return f.type !== 'application/pdf'; }).length, k = 0;
    busy(true, 'Preparando imagen…');
    arr.reduce(function (p, f) {
      return p.then(function () {
        if (f.type === 'application/pdf') {
          if (f.size > MAX_PDF_MB * 1048576) { toast('El PDF pesa más de ' + MAX_PDF_MB + ' MB'); return; }
          return blobToBase64(f).then(function (b64) { state.files.push({ kind: 'pdf', name: f.name, mime: 'application/pdf', base64: b64, size: f.size }); });
        }
        k++;
        return processPhoto(f, k, nImg).then(function (x) { if (x) state.files.push(x); }).catch(function () {
          busy(true, 'Preparando imagen…'); // el recorte falló (p. ej. poca memoria): se usa la foto completa de siempre
          return processImage(f).then(function (x) { state.files.push(x); toast('No se pudo recortar: se ha usado la foto completa'); }).catch(function () { toast('No se pudo leer "' + f.name + '"'); });
        });
      });
    }, Promise.resolve()).then(function () { busy(false); renderThumbs(); aiFilesChanged(); });
  }
  function renderThumbs() {
    var ul = $('thumbs'); ul.innerHTML = ''; var blurry = false;
    state.files.forEach(function (f, i) {
      var li = document.createElement('li'), vis;
      if (f.kind === 'img') { vis = document.createElement('img'); vis.src = f.preview; vis.alt = ''; } else { vis = document.createElement('div'); vis.className = 'pdf'; vis.textContent = 'PDF'; }
      var meta = document.createElement('div'); meta.className = 'meta';
      var isBlur = f.kind === 'img' && f.sharp < BLUR_THRESHOLD; if (isBlur) blurry = true;
      var b = document.createElement('b'); b.textContent = f.name; var sp = document.createElement('span');
      sp.textContent = (f.size / 1024 < 1024 ? Math.round(f.size / 1024) + ' KB' : (f.size / 1048576).toFixed(1) + ' MB') + (f.orig ? ' · recortada (se guarda también la original)' : '') + (isBlur ? ' · ' : '');
      meta.appendChild(b); meta.appendChild(sp);
      if (isBlur) { var s = document.createElement('span'); s.className = 'blur'; s.textContent = 'parece borrosa'; meta.appendChild(s); }
      var rm = document.createElement('button'); rm.type = 'button'; rm.setAttribute('aria-label', 'Quitar este archivo'); rm.innerHTML = icon('close', 22);
      rm.onclick = function () { releaseFile(f); state.files.splice(i, 1); renderThumbs(); aiFilesChanged(); };
      li.appendChild(vis); li.appendChild(meta); li.appendChild(rm); ul.appendChild(li);
    });
    var w = $('fileWarn'); if (blurry) { w.textContent = 'Alguna foto parece borrosa. Repítela con buena luz y el papel plano: la factura debe leerse bien.'; w.hidden = false; } else w.hidden = true;
    updateSteps(); draftSoon();
  }
  function releaseFile(f) { if (f && f.preview) { try { URL.revokeObjectURL(f.preview); } catch (e) {} f.preview = ''; } } // la miniatura ya no se ve: se libera el blob

  /* ---------- factura o ticket: datos fiscales ---------- */
  // Misma comprobación que el servidor (NIF/CIF/NIE con letra de control; identificadores extranjeros con prefijo de país).
  function nifCheck(raw) {
    var s = String(raw == null ? '' : raw).toUpperCase().replace(/[\s.\-\/]/g, '');
    if (/^ES[0-9A-Z]{9}$/.test(s)) s = s.slice(2);
    if (!s) return { error: 'Indica el NIF / CIF del emisor de la factura' };
    var L = 'TRWAGMYFPDXBNJZSQVHLCKE', i, dg, sum;
    if (/^[0-9]{8}[A-Z]$/.test(s)) return L.charAt(Number(s.slice(0, 8)) % 23) === s.charAt(8) ? { nif: s } : { error: 'El NIF no es válido: revisa los números y la letra' };
    if (/^[XYZ][0-9]{7}[A-Z]$/.test(s)) return L.charAt(Number('XYZ'.indexOf(s.charAt(0)) + s.slice(1, 8)) % 23) === s.charAt(8) ? { nif: s } : { error: 'El NIE no es válido: revisa los números y la letra' };
    if (/^[ABCDEFGHJNPQRSUVW][0-9]{7}[0-9A-J]$/.test(s)) {
      sum = 0;
      for (i = 0; i < 7; i++) { dg = Number(s.charAt(i + 1)); if (i % 2 === 0) { dg *= 2; if (dg > 9) dg -= 9; } sum += dg; }
      var ctl = (10 - sum % 10) % 10, letter = 'JABCDEFGHI'.charAt(ctl), c = s.charAt(8), f = s.charAt(0);
      var ok = /[PQRSNW]/.test(f) ? c === letter : (/[ABEH]/.test(f) ? c === String(ctl) : (c === String(ctl) || c === letter));
      return ok ? { nif: s } : { error: 'El CIF no es válido: revisa los números y el último carácter' };
    }
    if (/^[KLM][0-9]{7}[0-9A-Z]$/.test(s)) return { nif: s };
    if (/^[A-Z]{2,3}[A-Z0-9]{6,16}$/.test(s)) return { nif: s };
    return { error: 'El NIF / CIF no tiene un formato válido (ej. B12345678, 12345678Z, o un identificador extranjero con prefijo de país)' };
  }
  function updateDoc() {
    var fact = $('docType').value === 'Factura completa', d = $('more');
    $('nifBox').hidden = !fact;
    $('lblSupplier').textContent = fact ? 'Razón social del emisor (obligatorio)' : 'Establecimiento (opcional)';
    $('lblDocNumber').textContent = fact ? 'Nº de factura (obligatorio)' : 'Nº de ticket (opcional)';
    $('moreSum').textContent = fact ? 'Datos de la factura (obligatorios)' : 'Más datos (opcional)';
    $('supplier').placeholder = fact ? 'Nombre de la empresa o autónomo que emite la factura' : 'Ej. Repsol, Hotel Girona…';
    if (fact) d.open = true;
    syncClub(); updateIrpfWarn();
    updateNif();
  }
  function syncClub() { // un ticket nunca va a nombre del club: se oculta la pregunta y se envía «No»
    var tk = isTicket(), sel = $('inClub');
    $('inClubBox').hidden = tk; $('inClubTicket').hidden = !tk; $('inClubHelp').hidden = tk;
    if (tk) { if (!state.clubAuto) { state.clubPrev = sel.value; state.clubAuto = true; } sel.value = 'No'; }
    else if (state.clubAuto) { sel.value = state.clubPrev || ''; state.clubAuto = false; state.clubPrev = ''; }
  }
  function updateNif() {
    var el = $('nifStatus'), v = $('nif').value.trim();
    if ($('nifBox').hidden || !v) { el.textContent = ''; return; }
    var r = nifCheck(v); if (r.error) setStatus(el, 'warn', r.error); else setStatus(el, 'check', 'NIF válido: ' + r.nif);
  }

  /* ---------- concepto sugerido por el proveedor (gx.sup: proveedor normalizado → concepto; nunca importes ni datos personales) ---------- */
  var SUP_MAX = 60;
  function supKey(s) { s = String(s == null ? '' : s).toLowerCase(); try { s = s.normalize('NFD').replace(/[̀-ͯ]/g, ''); } catch (e) {} return s.replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 40); }
  function supMap() { var m = null; try { m = JSON.parse(lsGet('gx.sup') || '{}'); } catch (e) {} return (m && typeof m === 'object' && !Array.isArray(m)) ? m : {}; }
  function rememberSupplier(sup, concept) { // se actualiza al enviar; máximo 60 proveedores (se descartan los más antiguos)
    var k = supKey(sup); if (k.length < 2 || !concept) return;
    var m = supMap(); m[k] = { c: concept, n: String(sup).trim().slice(0, 60), t: Date.now() };
    var ks = Object.keys(m); if (ks.length > SUP_MAX) { ks.sort(function (a, b) { return (m[a].t || 0) - (m[b].t || 0); }); ks.slice(0, ks.length - SUP_MAX).forEach(function (x) { delete m[x]; }); }
    lsSet('gx.sup', JSON.stringify(m));
  }
  function suggestConcept() { // si el proveedor ya se usó, se preselecciona su concepto (solo si no hay concepto elegido o lo puso esta misma sugerencia)
    var sel = $('concept'), n = $('conceptSuggest'), k = supKey($('supplier').value), hit = k.length >= 2 ? supMap()[k] : null, valid = false;
    if (hit) Array.prototype.forEach.call(sel.options, function (o) { if (o.value && o.value === hit.c) valid = true; });
    if (valid && (!sel.value || state.supAuto)) {
      if (sel.value !== hit.c) { sel.value = hit.c; syncConceptTiles(); onConceptChange(); }
      state.supAuto = true; n.textContent = 'Sugerido por el último gasto de ' + hit.n; n.hidden = false;
    } else if (state.supAuto && !valid) { sel.value = ''; state.supAuto = false; syncConceptTiles(); onConceptChange(); n.hidden = true; n.textContent = ''; }
    updateSteps();
  }
  function onConceptUser() { if (ai.filling) return; if (state.supAuto) { state.supAuto = false; $('conceptSuggest').hidden = true; } } // la persona ha elegido el concepto a mano: la sugerencia deja de mandar

  /* ---------- lectura automática del papel (IA): solo ayuda a rellenar, nunca guarda nada ---------- */
  var AI_FIELDS = { date: ['date'], amount: ['amount'], concept: ['conceptTiles'], iva: ['ivaChips'], inClub: ['inClub'], docType: ['docTiles'], supplier: ['supplier'], nif: ['nif'], docNumber: ['docNumber'] };
  var AI_TAG = '<span class="ai-tag">' + icon('sparkle', 12) + ' leído de la foto</span>', AI_DOUBT = '<span class="ai-doubt">' + icon('warn', 12) + ' revísalo</span>';
  var AI_DOUBT_KEYS = [[/nif|cif|identificaci/i, 'nif'], [/fecha/i, 'date'], [/total|importe|suma/i, 'amount'], [/iva|cuota|base|impositiv/i, 'iva'], [/n[uú]mero|\bn[ºo°]/i, 'docNumber'], [/proveedor|emisor|raz[oó]n|establecimiento/i, 'supplier'], [/tipo de documento|simplificada|completa/i, 'docType'], [/a nombre|club|titular|cliente/i, 'inClub'], [/concepto/i, 'concept']];
  function aiAvailable() { return !!(state.config && state.config.ai === true) && !state.offline && navigator.onLine !== false; }
  function aiRenderMarks() {
    Object.keys(AI_FIELDS).forEach(function (f) {
      var box = document.querySelector('.aitags[data-f="' + f + '"]');
      if (box) box.innerHTML = (ai.tag[f] ? AI_TAG : '') + (ai.doubt[f] ? AI_DOUBT : '');
      AI_FIELDS[f].forEach(function (id) { $(id).classList.toggle('ai-warn', !!ai.doubt[f]); });
    });
  }
  function aiTouch(f) { // la persona ha tocado el campo: la lectura ya no lo pisa y desaparecen sus marcas
    if (ai.filling) return;
    ai.touched[f] = true;
    if (ai.tag[f] || ai.doubt[f]) { ai.tag[f] = false; ai.doubt[f] = false; aiRenderMarks(); }
  }
  function aiReset() { clearTimeout(ai.timer); ai.seq++; ai.touched = {}; ai.tag = {}; ai.doubt = {}; ai.view = 'none'; ai.data = null; ai.firstKey = ''; ai.read = false; aiRenderMarks(); aiRenderCard(); if (state.review) leaveReview(); }
  function aiFileKey(f) { return f ? (f.kind + '|' + (f.sha256 || '') + '|' + f.name + '|' + f.size) : ''; }
  function aiFilesChanged() { // solo se vuelve a leer cuando cambia el PRIMER documento (o si aún no se ha leído nada); la respuesta de una lectura anterior se ignora
    if (!state.files.length) { clearTimeout(ai.timer); ai.seq++; ai.view = 'none'; ai.tag = {}; ai.doubt = {}; ai.firstKey = ''; ai.read = false; aiRenderMarks(); aiRenderCard(); if (state.review) leaveReview(); return; }
    var key = aiFileKey(state.files[0]);
    if (key === ai.firstKey && (ai.read || ai.view === 'reading')) { aiRenderCard(); return; } // se añadió o quitó otro archivo: lo leído sigue valiendo
    clearTimeout(ai.timer); ai.seq++; ai.firstKey = key; ai.read = false;
    if (!aiAvailable()) { if (ai.view === 'reading') ai.view = 'none'; aiRenderCard(); return; }
    ai.view = 'reading'; aiRenderCard();
    var my = ai.seq; ai.timer = setTimeout(function () { aiRead(my); }, AI_DEBOUNCE);
  }
  function loadImageUrl(url) { return new Promise(function (res, rej) { var img = new Image(); img.onload = function () { res(img); }; img.onerror = function () { rej(new Error('No se pudo leer la imagen')); }; img.src = url; }); }
  function aiShrink(f) { // copia reducida solo para la lectura (1600 px de lado mayor, JPEG 0,8); lo que se SUBE al servidor no cambia
    if (f.kind !== 'img' || !f.preview) return Promise.resolve({ name: f.name, mime: f.mime, base64: f.base64 });
    if (f.aiB64) return Promise.resolve({ name: f.name, mime: 'image/jpeg', base64: f.aiB64 });
    return loadImageUrl(f.preview).then(function (img) {
      var w = img.naturalWidth, h = img.naturalHeight, s = Math.min(1, AI_MAX_SIDE / Math.max(w, h));
      if (s >= 1 && f.mime === 'image/jpeg') return { name: f.name, mime: f.mime, base64: f.base64 }; // ya es pequeña
      var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(h * s));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      return canvasToBlob(c, 0.8).then(function (b) { freeCanvas(c); return blobToBase64(b); }).then(function (b64) { f.aiB64 = b64; return { name: f.name, mime: 'image/jpeg', base64: b64 }; });
    }).catch(function () { return { name: f.name, mime: f.mime, base64: f.base64 }; });
  }
  function aiRead(my) {
    Promise.all(state.files.map(aiShrink)).then(function (files) {
      if (my !== ai.seq) return null;
      return api({ action: 'extract', password: state.password, files: files });
    }).then(function (res) {
      if (my !== ai.seq) return; // llegó tarde: ya hay otra lectura o se ha cambiado el papel
      if (!res || !res.ok || !res.data) { ai.view = 'down'; aiRenderCard(); return; }
      ai.data = res.data; ai.read = true;
      if (res.data.legible === false) { ai.view = 'illegible'; aiRenderCard(); return; }
      aiApply(res.data); ai.view = 'summary'; aiRenderCard(); enterReview(); draftSoon();
    }).catch(function (e) { if (window.console && !(e && e.network)) console.error('[lectura]', e); if (my === ai.seq) { ai.view = 'down'; aiRenderCard(); } });
  }
  function aiMoney(n) { return (Math.round(n * 100) / 100).toFixed(2).replace('.', ','); }
  function aiIsEur(d) { var m = String(d.moneda == null || d.moneda === '' ? 'EUR' : d.moneda).trim().toUpperCase(); return m === 'EUR' || m === '€'; }
  function aiClearMulti() { ['mb21', 'mb10', 'mb4', 'mb0', 'mc21', 'mc10', 'mc4'].forEach(function (i) { $(i).value = ''; delete $(i).dataset.manual; }); }
  function aiApply(d) { // rellena SOLO lo que la persona no ha tocado a mano; nunca persona, PIN ni evento
    var T = ai.touched, old = ai.tag, tag = {}, dbt = {}, cfg = state.config || {};
    ai.filling = true;
    try {
      // concepto: solo si aún no está elegido (o lo puso una lectura anterior)
      var cc = (d.concepto && (cfg.concepts || []).indexOf(d.concepto) >= 0) ? d.concepto : '';
      if (!T.concept) {
        if (cc && (!$('concept').value || old.concept)) { $('concept').value = cc; syncConceptTiles(); onConceptChange(); tag.concept = true; }
        else if (old.concept) tag.concept = true;
      }
      // tipo de documento
      if (!T.docType) {
        var dt = (d.tipoDocumento === 'Factura completa' || d.tipoDocumento === 'Ticket / factura simplificada') ? d.tipoDocumento : '';
        if (dt) { $('docType').value = dt; updateDoc(); tag.docType = true; } else if (old.docType) { $('docType').value = ''; updateDoc(); }
      }
      // IVA (un tipo, o «Varios tipos» con la base y la cuota de cada uno)
      if (!T.iva) {
        var by = {}, rows = [];
        (Array.isArray(d.iva) ? d.iva : []).forEach(function (r) {
          var t = r && Number(r.tipo); if (!r || RATES.indexOf(t) < 0) return;
          var o = by[t] || (by[t] = { t: t, b: 0, c: 0, hasB: false, hasC: false });
          if (isFinite(Number(r.base)) && r.base != null && Number(r.base) > 0) { o.b += Number(r.base); o.hasB = true; }
          if (isFinite(Number(r.cuota)) && r.cuota != null && Number(r.cuota) > 0) { o.c += Number(r.cuota); o.hasC = true; }
        });
        RATES.forEach(function (t) { if (by[t]) rows.push(by[t]); });
        if (rows.length === 1) {
          aiClearMulti(); $('ivaRate').value = String(rows[0].t); state.ivaAuto = false; $('ivaSuggest').hidden = true; tag.iva = true;
        } else if (rows.length >= 2 && rows.filter(function (r) { return r.hasB; }).length >= 2) {
          aiClearMulti(); $('ivaRate').value = 'multi'; state.ivaAuto = false; $('ivaSuggest').hidden = true; tag.iva = true;
          rows.forEach(function (r) { if (!r.hasB) return; $('mb' + r.t).value = aiMoney(r.b); if (r.t !== 0 && r.hasC) { $('mc' + r.t).value = aiMoney(r.c); $('mc' + r.t).dataset.manual = '1'; } });
        } else if (old.iva) { aiClearMulti(); $('ivaRate').value = ''; state.ivaAuto = false; suggestIva(); } // sin desglose: se queda como estaba (o el sugerido del concepto)
      }
      // ¿a nombre del club? (un ticket nunca lo está: lo fija updateDoc)
      if (!T.inClub) {
        if (d.aNombreDelClub === true && $('docType').value === 'Factura completa') { $('inClub').value = 'Sí'; tag.inClub = true; }
        else if (d.aNombreDelClub === false && !isTicket()) { $('inClub').value = 'No'; tag.inClub = true; }
        else if (old.inClub && !isTicket()) $('inClub').value = '';
      }
      // fecha
      if (!T.date) {
        var dd = /^\d{4}-\d{2}-\d{2}$/.test(String(d.fecha || '')) && d.fecha >= $('date').min && d.fecha <= $('date').max ? d.fecha : '';
        if (dd) { $('date').value = dd; tag.date = true; } else if (old.date) $('date').value = '';
      }
      // importe (con coma decimal); si no está en euros no se rellena
      if (!T.amount) {
        var tot = Number(d.total);
        if (aiIsEur(d) && d.total != null && isFinite(tot) && tot > 0) { $('amount').value = aiMoney(tot); tag.amount = true; } else if (old.amount) $('amount').value = '';
      }
      // proveedor, NIF y nº de documento
      [['supplier', 'supplier', d.proveedor, 120], ['nif', 'nif', d.nifEmisor, 30], ['docNumber', 'docNumber', d.numeroDocumento, 60]].forEach(function (x) {
        if (T[x[0]]) return;
        var v = String(x[2] == null ? '' : x[2]).trim().slice(0, x[3]); if (x[0] === 'nif') v = v.toUpperCase();
        if (v) { $(x[1]).value = v; tag[x[0]] = true; } else if (old[x[0]]) $(x[1]).value = '';
      });
      updateIva(); updateNif();
      if (!$('concept').value && $('supplier').value.trim()) suggestConcept(); // sin concepto leído: el del último gasto de ese proveedor, si lo hay
      // dudas del servidor → campos a revisar
      (Array.isArray(d.dudas) ? d.dudas : []).forEach(function (t) { AI_DOUBT_KEYS.forEach(function (k) { if (k[0].test(String(t))) dbt[k[1]] = true; }); });
      if (d.nifValido === false && d.nifEmisor) dbt.nif = true;
      // obligatorios que han quedado vacíos
      var fact = $('docType').value === 'Factura completa';
      var empty = { date: !$('date').value, amount: isNaN(parseAmount($('amount').value)), concept: !$('concept').value, iva: !$('ivaRate').value, docType: !$('docType').value,
        inClub: !isTicket() && !$('inClub').value, supplier: fact && $('supplier').value.trim().length < 2, docNumber: fact && !$('docNumber').value.trim(), nif: fact && !!nifCheck($('nif').value).error };
      Object.keys(empty).forEach(function (f) { if (empty[f]) dbt[f] = true; });
    } finally { ai.filling = false; }
    Object.keys(T).forEach(function (f) { delete tag[f]; delete dbt[f]; });
    ai.tag = tag; ai.doubt = dbt; aiRenderMarks(); updateSteps();
  }
  function aiRenderCard() {
    var c = $('aiCard'), d = ai.data, h = '', btns = '<div class="aiact"><button type="button" data-act="reread">Volver a leer</button><button type="button" class="main" data-act="ok">Entendido</button></div>';
    if (ai.view === 'none') { c.hidden = true; c.innerHTML = ''; return; }
    c.className = 'aicard';
    if (ai.view === 'reading') h = '<h2><span class="aispin"></span>Leyendo el papel…</h2><p>Puedes ir rellenando; lo que lea se pondrá solo en lo que no hayas tocado.</p>';
    else if (ai.view === 'illegible') { c.className = 'aicard soft'; h = '<p class="aiwarn" style="margin:0">No he conseguido leer el papel. Prueba con una foto más nítida y sin sombras, o rellénalo a mano.</p>' + btns; }
    else if (ai.view === 'down') { c.className = 'aicard soft'; h = '<p style="margin:0">La lectura automática no está disponible ahora: rellénalo a mano.</p>' + btns; }
    else if (ai.view === 'summary' && d) { // los datos leídos se revisan en la tarjeta «Revisa y envía»: aquí solo los avisos
      var eur = aiIsEur(d), tot = Number(d.total);
      h = '<h2>' + icon('sparkle', 18) + 'Papel leído</h2><p>Los datos están en «Revisa y envía», justo debajo. Lo que no se ha podido leer sigue abierto para rellenarlo a mano.</p>';
      if (!eur && d.total != null && isFinite(tot) && tot > 0) h += '<p class="aiwarn">El importe parece estar en ' + esc(d.moneda) + ' (' + esc(fmt(tot) + ' ' + d.moneda) + ', sin rellenar). Los gastos en otra divisa los anota administración: avísame</p>';
      (Array.isArray(d.dudas) ? d.dudas : []).slice(0, 3).forEach(function (t) { h += '<p class="aiwarn">' + icon('warn', 14) + ' ' + esc(t) + '</p>'; });
      if (Object.keys(ai.doubt).some(function (f) { return ai.doubt[f]; })) h += '<p class="aiwarn">Revisa lo que está marcado con «revísalo» antes de enviar.</p>';
      h += btns;
    } else { c.hidden = true; c.innerHTML = ''; return; }
    c.innerHTML = h; c.hidden = false;
  }
  function aiCardClick(ev) {
    var b = ev.target.closest ? ev.target.closest('button[data-act]') : null; if (!b) return;
    if (b.dataset.act === 'ok') { ai.view = 'none'; aiRenderCard(); return; }
    if (b.dataset.act === 'reread') {
      if (!state.files.length) return;
      if (!aiAvailable()) { toast('Sin cobertura: la lectura automática necesita conexión'); return; }
      clearTimeout(ai.timer); ai.seq++; ai.view = 'reading'; aiRenderCard(); aiRead(ai.seq);
    }
  }

  /* ---------- envío ---------- */
  function validate() {
    var err = [], a = parseAmount($('amount').value);
    $('date').max = todayISO(); // «hoy» se recalcula en cada envío: la app puede llevar días abierta
    if (!state.files.length) err.push(['btnCamera', 'Haz la foto o adjunta el archivo del papel']);
    if (!$('person').value) err.push(['person', 'Elige la persona']);
    if (needsPin() && !$('pin').value.trim()) err.push(['pin', 'Escribe tu PIN personal']);
    else if (needsPin() && state.mpin && $('person').value !== 'José María Sánchez' && $('pin').value.trim() === state.mpin) err.push(['pin', 'Ese es el PIN maestro: solo sirve para consultar. Para subir un gasto a nombre de esta persona hace falta su propio PIN']);
    if (!$('event').value) err.push(['event', 'Elige el evento']);
    if (!$('date').value) err.push(['date', 'Indica la fecha que figura en la factura o ticket']);
    else if ($('date').value > todayISO() || $('date').value < '2026-11-01') err.push(['date', 'La fecha debe estar entre el 01/11/2026 y hoy']);
    if (isNaN(a) || a <= 0) err.push(['amount', 'Escribe el importe con IVA (mayor que 0)']);
    if (!$('concept').value) err.push(['concept', 'Elige el tipo de gasto']);
    if (!$('ivaRate').value) err.push(['ivaRate', 'Indica el tipo de IVA (mira la factura)']);
    else if ($('ivaRate').value === 'multi') multiErrors(a).forEach(function (m) { err.push(['mb21', m]); });
    if (!isTicket() && !$('inClub').value) err.push(['inClub', 'Indica si la factura está a nombre del club']);
    if (needsIrpf() && irpfValue() === '') err.push([$('irpfRate').value === 'other' ? 'irpfOther' : 'irpfRate', 'Indica la retención de IRPF de la factura (0 si no lleva; entre 0 y 47 %)']);
    if (!$('docType').value) err.push(['docType', 'Indica si es factura completa o ticket']);
    else if ($('docType').value !== 'Factura completa' && isHon()) err.push(['docType', 'Los honorarios profesionales requieren factura completa']);
    else if ($('docType').value !== 'Factura completa' && needsIrpf() && irpfPositive()) err.push(['docType', 'Si la factura lleva retención de IRPF hace falta una factura completa (un ticket no sirve). Elige «Factura completa» o pon la retención a 0 % si no la lleva']);
    else if ($('docType').value === 'Factura completa') {
      if ($('supplier').value.trim().length < 2) err.push(['supplier', 'Indica la razón social del emisor de la factura']);
      if (!$('docNumber').value.trim()) err.push(['docNumber', 'Indica el nº de factura']);
      var nv = nifCheck($('nif').value); if (nv.error) err.push(['nif', nv.error]);
    }
    return err;
  }
  var STEP_OF = { btnCamera: 1, person: 2, pin: 2, event: 2, date: 3, amount: 3, concept: 4, ivaRate: 5, mb21: 5, inClub: 5, irpfRate: 5, irpfOther: 5, docType: 6, supplier: 6, docNumber: 6, nif: 6 };
  function eventLabel() { return $('event').options[$('event').selectedIndex].textContent; }
  function submit(ev) {
    ev.preventDefault(); if (state.submitting) return;
    var err = validate(), box = $('formError');
    if (err.length) {
      box.textContent = err.map(function (e) { return '• ' + e[1] + (STEP_OF[e[0]] ? ' (paso ' + STEP_OF[e[0]] + ')' : ''); }).join('\n'); box.style.whiteSpace = 'pre-line'; box.hidden = false;
      var fid = err[0][0], sn = STEP_OF[fid]; if (sn) setCollapsed(sn, false); if (['supplier', 'docNumber', 'nif'].indexOf(fid) >= 0) $('more').open = true; // el paso con el error se despliega antes de ir a él
      var el = $(fid === 'concept' ? 'conceptTiles' : fid === 'ivaRate' ? 'ivaChips' : fid === 'docType' ? 'docTiles' : fid); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' }); return;
    }
    box.hidden = true;
    var a = parseAmount($('amount').value);
    if (!state.clientId) state.clientId = uuid(); // se mantiene si hay que reintentar → el servidor no duplica
    draftSave(); // el borrador lleva ya el identificador: si la app se cierra ahora, no se podrá enviar dos veces
    var payload = {
      action: 'submit', clientId: state.clientId,
      data: { person: $('person').value, eventId: $('event').value, date: $('date').value, amount: Math.round(a * 100) / 100, concept: $('concept').value,
        forWhom: $('forWhomBox').hidden ? '' : $('forWhom').value, supplier: $('supplier').value.trim(), docNumber: $('docNumber').value.trim(), nif: $('docType').value === 'Factura completa' ? nifCheck($('nif').value).nif || '' : '', docType: $('docType').value, ivaRate: $('ivaRate').value, ivaBreakdown: $('ivaRate').value === 'multi' ? breakdown() : undefined, irpfRate: needsIrpf() ? irpfValue() : '', inClub: isTicket() ? 'No' : $('inClub').value, notes: $('notes').value.trim() },
      files: filesPayload()
    };
    var info = { who: payload.data.person, eventId: payload.data.eventId, label: eventLabel(), amount: fmt(a), reimb: $('person').options[$('person').selectedIndex].dataset.reimb !== '0', sup: $('person').options[$('person').selectedIndex].dataset.sup === '1' };
    // v51: el gasto se guarda en el móvil (la misma cola de «sin cobertura»), se confirma al momento y se sube en segundo plano.
    state.submitting = true;
    var id = state.clientId, off = !navigator.onLine, late = false;
    var timer = setTimeout(function () { late = true; state.submitting = false; submitDirect(ev, payload, info); }, 6000); // el móvil no contesta al guardar: se sube como siempre (el identificador evita duplicados)
    saveLocal(payload, info, off, function () { return late; }).then(function (ok) {
      if (late) return; clearTimeout(timer); state.submitting = false;
      if (ok) { if (!off) flushQueue(); return; }
      submitDirect(ev, payload, info); // el móvil no deja guardar (memoria llena, modo privado…): se sube como siempre, sin cerrar la página
    }, function () { if (late) return; clearTimeout(timer); state.submitting = false; state.clientId = id; submitDirect(ev, payload, info); });
  }
  /** Subida con la pantalla bloqueada: solo si el móvil no ha podido guardar el gasto. */
  function submitDirect(ev, payload, info) {
    var box = $('formError');
    busy(true, 'Subiendo gasto… no cierres la página'); busyProgress(0, 1, false); state.uploading = true;
    api(Object.assign({ password: state.password, pin: needsPin() ? $('pin').value.trim() : '', force: state.force }, payload), busyProgress).then(function (res) {
      state.uploading = false; busy(false);
      if (res && res.sessionError) return;
      if (res && res.pinError) { state.force = false; box.textContent = res.error; box.hidden = false; $('pinStatus').textContent = res.error; setCollapsed(2, false); $('pin').scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
      if (res && res.duplicate) { state.force = false; if (window.confirm(res.message + '\n\n¿Subirlo de todas formas?')) { state.force = true; submitDirect(ev, payload, info); } return; }
      state.force = false;
      if (!res || !res.ok) { box.textContent = (res && res.error) || 'No se pudo guardar. Inténtalo de nuevo.'; box.hidden = false; return; }
      if (needsPin()) { state.pins[payload.data.person] = $('pin').value.trim(); savePins(); } state.clientId = ''; rememberSupplier(payload.data.supplier, payload.data.concept); mine.res = null; qDel(payload.clientId).then(renderQueue); done(info, res.reimbursable !== false, false, !!res.auto);
    }).catch(function (e) {
      state.uploading = false; busy(false); state.force = false;
      box.textContent = 'No se ha podido enviar (' + ((e && e.message) || 'error') + ') y este móvil no deja guardarlo para después. No cierres la página y vuelve a pulsar Enviar.'; box.hidden = false;
    });
  }
  /** Guarda el gasto en la cola y lo confirma en pantalla. Devuelve false si no ha quedado escrito en el móvil. */
  function saveLocal(payload, info, off, isLate) {
    var item = Object.assign({ savedAt: Date.now(), info: info, env: CFG.env || '', by: state.team ? state.team.name : '', pin: needsPin() ? $('pin').value.trim() : '', tries: 0, nextTry: 0, forceSend: !!state.force }, payload); // el PIN escrito viaja con el gasto; si ya confirmó el duplicado, se envía forzado
    return qPut(item).then(function () { return qSaved(item.clientId); }).then(function (ok) {
      if (isLate()) return ok;
      if (!ok && !off) return qDel(item.clientId).then(function () { return false; });
      state.force = false; state.clientId = ''; rememberSupplier(payload.data.supplier, payload.data.concept);
      done(info, info.reimb, off ? true : 'sending'); state.doneId = item.clientId; renderQueue(); return true;
    });
  }
  /** Resultado de un envío en segundo plano: actualiza la pantalla de confirmación si sigue abierta en ese gasto; si no, avisa. kind: ok | wait | err. Devuelve true si se ha visto en la pantalla. */
  function sendResult(it, kind, res) {
    var same = state.doneId === it.clientId, here = same && !$('doneView').hidden; // same: la pantalla de confirmación es la de este gasto, aunque ahora se esté mirando otra pestaña
    if (kind === 'ok') { if (!$('mineView').hidden && mine.person) loadMine(!!(state.team && mine.res)); else mine.res = null; }
    if (!here && kind === 'err') toast('Un gasto no se ha podido enviar: míralo en «en cola», arriba' + (same ? ', o en «Subir gasto»' : '') + '.');
    if (!same) return false;
    if (kind === 'ok') { done(it.info, res.reimbursable !== false, false, !!res.auto, !here); return here; }
    if (kind === 'wait') { if (it.srvFail) $('doneNote').textContent = 'El servidor no ha respondido bien. El gasto está guardado en el móvil y se volverá a intentar solo.'; else done(it.info, it.info.reimb, true, false, !here); state.doneId = it.clientId; return here; }
    $('doneIcon').innerHTML = icon('warn', 38); $('doneTitle').textContent = 'No se ha podido enviar';
    $('doneNote').textContent = it.failedMsg + '. Sigue guardado en el móvil: puedes corregirlo ahora o verlo en «en cola», arriba.'; $('doneNote').hidden = false; $('doneAuto').hidden = true; fixBtn(state.files.length > 0 && !(it.tries >= MAX_TRIES)); // tras varios cortes de red el servidor podría tenerlo ya: corregirlo aquí no lo cambiaría
    return here;
  }
  function fixBtn(on) { var b = $('fixSendBtn'); if (b) b.hidden = !on; }
  /** «Volver y corregirlo»: el gasto sale de la cola y el formulario sigue como estaba, con el mismo identificador. */
  function fixSend() {
    var id = state.doneId; if (!id || state.sending === id) return;
    qAll().then(function (items) {
      var it = items.filter(function (i) { return i.clientId === id; })[0]; if (!it) return;
      return qDel(id).then(function () { state.doneId = ''; state.clientId = id; $('formError').textContent = it.failedMsg || ''; $('formError').hidden = !it.failedMsg; if (it.pinFail) setCollapsed(2, false); show('formView'); state.sent = false; draft.on = true; draftSave(); renderQueue(); });
    });
  }
  function done(info, reimb, local, auto, quiet) { // quiet: solo actualiza el texto, sin cambiar de pestaña
    clearTimeout(ai.timer); ai.seq++; // ya no hace falta ninguna lectura pendiente
    rememberEvent(info.who, info.eventId);
    var sending = local === 'sending'; state.doneId = ''; fixBtn(false); draftClear(); draft.on = false; state.sent = true; // ya está en la cola o en el servidor
    $('doneIcon').innerHTML = icon(sending ? 'check' : (local ? 'clock' : 'check'), 38);
    $('doneTitle').textContent = sending ? 'Guardado: se está enviando' : (local ? 'Guardado en el móvil' : 'Gasto enviado');
    $('doneSummary').textContent = info.who + ' · ' + info.label + ' · ' + info.amount + ' €';
    var n = $('doneNote');
    var ios = /iPhone|iPad|iPod/.test(navigator.userAgent) && !(window.navigator.standalone);
    n.textContent = sending ? 'Ya puedes seguir: la foto se sube sola en segundo plano. Si cierras la app antes de que termine, se enviará al volver a abrirla.' : local ? 'No hay cobertura: se enviará automáticamente en cuanto la recuperes (mantén la app instalada o abierta una vez con señal).' + (ios ? ' En iPhone, añade esta web a la pantalla de inicio (Compartir → Añadir a pantalla de inicio): si no, el móvil puede borrar los pendientes pasados unos días.' : '')
      : (info.sup ? 'Factura de proveedor registrada: queda pendiente de pago por el club.' : (reimb ? 'Queda pendiente de liquidar a ' + info.who + '.' : 'Gasto de tarjeta del club: registrado para el IVA, sin liquidación.'));
    n.hidden = false; $('doneAuto').hidden = !(auto && !local); if (!quiet) show('doneView');
  }
  function resetForAnother() { draftClear(); formWipe(); show('formView'); draft.on = true; }
  function formWipe() { // deja el formulario en blanco (sin tocar el borrador guardado)
    state.sent = false; state.doneId = ''; if (!$('conceptMoreBtn')) return; // los corredores no tienen formulario
    state.files.forEach(releaseFile); state.files = []; state.clientId = ''; state.force = false; state.ivaAuto = false; state.clubAuto = false; state.clubPrev = ''; state.eventManual = false; state.supAuto = false; renderThumbs(); aiReset();
    $('ivaSuggest').hidden = true; $('conceptSuggest').hidden = true; $('conceptSuggest').textContent = '';
    ['amount', 'supplier', 'docNumber', 'notes'].forEach(function (i) { $(i).value = ''; });
    ['docType', 'ivaRate', 'inClub', 'forWhom', 'irpfRate', 'irpfOther', 'mb21', 'mb10', 'mb4', 'mb0', 'mc21', 'mc10', 'mc4'].forEach(function (i) { $(i).value = ''; if ($(i).dataset) delete $(i).dataset.manual; });
    $('ivaMulti').hidden = true;
    $('nif').value = ''; $('concept').value = ''; syncConceptTiles(); $('date').value = ''; updateDoc(); $('ivaCalc').hidden = true; $('irpfBox').hidden = true; $('irpfWarn').hidden = true; $('forWhomBox').hidden = true; $('formError').hidden = true; $('more').open = false; applyEvent(); leaveReview(); updateSteps();
  }

  /* ---------- v52: borrador del gasto ---------- */
  // Lo escrito se guarda en el móvil mientras se rellena: los campos en localStorage y las fotos aparte (IndexedDB). Al enviar, «Empezar de cero» o «Salir» se borra. Solo se recupera para la misma persona y durante 14 días.
  var DRAFT_IDS = ['person', 'event', 'date', 'amount', 'concept', 'forWhom', 'docType', 'ivaRate', 'mb21', 'mb10', 'mb4', 'mb0', 'mc21', 'mc10', 'mc4', 'inClub', 'irpfRate', 'irpfOther', 'supplier', 'docNumber', 'nif', 'notes'], DRAFT_DAYS = 14;
  var draft = { timer: null, on: false, files: '', own: false, chain: Promise.resolve() }; // own: el borrador guardado es de esta pestaña
  function draftOwner() { return state.team ? state.team.name : 'clave'; }
  function draftDb(mode, fn) {
    return new Promise(function (res, rej) {
      if (!window.indexedDB) return rej(new Error('sin IndexedDB'));
      var r = indexedDB.open('gx-draft', 1); r.onupgradeneeded = function () { r.result.createObjectStore('f'); }; r.onerror = function () { rej(r.error); }; r.onblocked = function () { rej(new Error('ocupada')); };
      r.onsuccess = function () { var db = r.result, tx = db.transaction('f', mode), q = fn(tx.objectStore('f')); tx.oncomplete = function () { db.close(); res(q && q.result); }; tx.onerror = tx.onabort = function () { db.close(); rej(tx.error); }; };
    });
  }
  function draftFilesKey() { return state.files.map(aiFileKey).join('#'); }
  /** Borradores de más de 14 días o ilegibles: fuera al abrir la app, aunque nadie entre. */
  function draftPurge() {
    var t = lsGet(cacheKey('gx.draft')), d = null; try { d = JSON.parse(t); } catch (e) {}
    if (!d || !d.v || !(Date.now() - d.at < DRAFT_DAYS * 86400000)) draftClear(true);
  }
  function draftSave() {
    clearTimeout(draft.timer);
    if (!draft.on || !(state.team || state.password)) return;
    if (!lsGet('gx.ts') && !lsGet('gx.pw')) return; // sin «mantener la sesión en este móvil» no se deja nada guardado
    if (!formDirty()) { draftClear(); return; }
    draft.own = true;
    var v = {}, man = {}; DRAFT_IDS.forEach(function (i) { v[i] = $(i).value; if ($(i).dataset.manual) man[i] = $(i).dataset.manual; });
    var key = draftFilesKey();
    lsSet(cacheKey('gx.draft'), JSON.stringify({ at: Date.now(), by: draftOwner(), v: v, man: man, id: state.clientId, touched: ai.touched, tag: ai.tag, doubt: ai.doubt, read: ai.read, review: state.review, evMan: state.eventManual, n: state.files.length, key: key }));
    if (key === draft.files) return; draft.files = key;
    var rec = { key: key, files: state.files.map(function (f) { var o = Object.assign({}, f); delete o.preview; delete o.aiB64; return o; }) };
    draft.chain = draft.chain.then(function () { return draftDb('readwrite', function (st) { return rec.files.length ? st.put(rec, cacheKey('files')) : st.delete(cacheKey('files')); }); }).catch(function () { draft.files = ''; });
  }
  function draftSoon() { if (!draft.on) return; clearTimeout(draft.timer); draft.timer = setTimeout(draftSave, 500); }
  function draftClear(force) { // sin force solo borra el que ha guardado o recuperado esta pestaña (puede haber otra abierta con su propio gasto)
    clearTimeout(draft.timer); draft.files = ''; $('draftBar').hidden = true;
    if (!force && !draft.own) return; draft.own = false;
    try { localStorage.removeItem(cacheKey('gx.draft')); } catch (e) {}
    draft.chain = draft.chain.then(function () { return draftDb('readwrite', function (st) { return st.delete(cacheKey('files')); }); }).catch(function () {});
  }
  function b64Blob(b64, mime) { var bin = atob(b64), a = new Uint8Array(bin.length); for (var k = 0; k < bin.length; k++) a[k] = bin.charCodeAt(k); return new Blob([a], { type: mime }); }
  /** Al entrar: si había un gasto a medias de esta persona, el formulario vuelve a quedar como estaba. */
  function draftRestore() {
    draft.on = false; $('draftBar').hidden = true;
    var d = null; try { d = JSON.parse(lsGet(cacheKey('gx.draft')) || 'null'); } catch (e) {}
    if (!d || !d.v || formDirty()) { draft.on = true; return; }
    if (d.by !== draftOwner() || Date.now() - d.at > DRAFT_DAYS * 86400000) { draftClear(true); draft.on = true; return; } // de otra persona o antiguo: no se enseña
    var who = draftOwner(), get = d.n ? draft.chain.then(function () { return draftDb('readonly', function (st) { return st.get(cacheKey('files')); }); }).catch(function () { return null; }) : Promise.resolve(null);
    Promise.all([get, d.id ? qAll() : []]).then(function (rs) {
      if (!(state.team || state.password) || draftOwner() !== who || formDirty() || state.submitting) return;
      if (d.id && rs[1].some(function (i) { return i.clientId === d.id; })) { draftClear(true); return; } // ese gasto ya está en la cola de envío
      var rec = rs[0], fs = rec && rec.key === d.key ? rec.files : [];
      ai.filling = true;
      try {
        DRAFT_IDS.forEach(function (i) { var el = $(i); if (!d.v[i] || el.value === d.v[i]) return; el.value = d.v[i]; if (el.value === d.v[i]) el.dispatchEvent(new Event('change', { bubbles: true })); });
        DRAFT_IDS.forEach(function (i) { if (d.v[i] != null && $(i).value !== d.v[i]) $(i).value = d.v[i]; if (d.man && d.man[i]) $(i).dataset.manual = d.man[i]; });
      } finally { ai.filling = false; }
      state.eventManual = !!d.evMan; state.clientId = d.id || ''; ai.touched = d.touched || {};
      state.files = fs.map(function (f) { if (f.kind === 'img') f.preview = URL.createObjectURL(b64Blob(f.base64, f.mime)); return f; });
      draft.files = draftFilesKey(); draft.own = true;
      syncConceptTiles(); syncIvaChips(); updateDoc(); updateNif(); if ($('ivaRate').value === 'multi') updateMulti(); updateIva(); updateEventHint();
      if (state.files.length && d.read) { ai.firstKey = aiFileKey(state.files[0]); ai.read = true; ai.tag = d.tag || {}; ai.doubt = d.doubt || {}; aiRenderMarks(); }
      renderThumbs(); if (state.files.length && !d.read) aiFilesChanged();
      if (d.review && state.files.length) enterReview(); else updateSteps();
      if (!lsGet('gx.ts') && !lsGet('gx.pw')) draftClear(true); // sin «mantener la sesión»: recuperado una vez y fuera del móvil
      $('draftBar').hidden = false; if (d.n && !fs.length) toast('La foto no se ha podido recuperar: vuelve a hacerla.');
    }).catch(function () {}).then(function () { if ((state.team || state.password) && draftOwner() === who) draft.on = true; });
  }

  /* ---------- envío de la cola ---------- */
  function flushQueue() {
    if (state.flushing) { state.again = true; return Promise.resolve(); } // si llega otra orden mientras envía, se repasa al terminar
    if (!(state.password || state.team) || !navigator.onLine) return Promise.resolve();
    state.flushing = true;
    return qAll().then(function (items) {
      var sent = 0, badPins = {}, now = Date.now();
      return items.filter(function (i) { return !i.failedMsg && !(i.nextTry > now) && !otherOwner(i); }).reduce(function (p, it) { // los que esperan su turno (espera creciente) se saltan
        return p.then(function (stop) {
          if (stop || !(state.password || state.team) || otherOwner(it)) return true; // sin sesión (se ha cerrado a mitad) no se envía nada
          var pinV = it.pin || state.pins[it.data.person] || '';
          if (!state.team && !pinV && personNeedsPin(it.data.person)) { // sin PIN no se envía (cada intento vacío cuenta como fallo y bloquea); el aviso, una vez por sesión, y no frena a los demás
            if (!state.pinWarned) { state.pinWarned = true; toast('Falta el PIN de ' + it.data.person + ': ábrelo en «Subir gasto» y escríbelo para enviar los pendientes.'); }
            return false;
          }
          var bad = it.data.person + '|' + pinV;
          if (badPins[bad]) return failPin(it).then(function () { return false; }); // mismo PIN que ya falló: no se vuelve a probar (evita bloquear el PIN)
          var body = Object.assign({}, it, { password: state.password, pin: pinV, force: !!it.forceSend }); delete body.info; delete body.savedAt; delete body.dupe; delete body.forceSend; delete body.failedMsg; delete body.pinFail; delete body.tries; delete body.nextTry; delete body.by; delete body.srvFail; delete body.env;
          state.sending = it.clientId; state.sendTxt = ''; renderQueue(); // el panel de la cola muestra «Enviando…» en ese gasto
          return api(body, sendProgress).then(function (res) { // con progreso: el tiempo de espera cuenta desde el último avance, no desde el principio (fotos grandes con mala cobertura)
            state.sending = '';
            if (res && res.ok) { if (it.pin && !state.team) { state.pins[it.data.person] = it.pin; savePins(); } return qDel(it.clientId).then(function () { if (!sendResult(it, 'ok', res)) sent++; return false; }); }
            if (res && res.sessionError) return true; // la sesión ha caducado: el gasto se queda pendiente para cuando vuelva a entrar
            if (res && res.duplicate) { it.failedMsg = 'Posible duplicado (' + (res.message || 'ya hay un gasto igual') + ')'; it.dupe = true; return qPut(it).then(function () { sendResult(it, 'err'); return false; }); }
            if (res && res.pinError) { badPins[bad] = 1; return failPin(it).then(function () { sendResult(it, 'err'); return false; }); }
            if (res && /Clave incorrecta/.test(res.error || '')) { if (!state.pwWarned) { state.pwWarned = true; sessionLost('La clave del equipo ha cambiado: vuelve a entrar con la nueva para enviar los gastos pendientes.'); } return true; }
            if (res && /^Error del servidor/.test(res.error || '')) { var se = new Error(res.error); se.server = true; throw se; } // fallo pasajero de Google: se reintenta solo
            it.failedMsg = (res && res.error) || 'Error'; return qPut(it).then(function () { sendResult(it, 'err'); return false; });
          }).catch(function (e) {
            state.sending = '';
            state.offline = false; it.srvFail = !!(e && e.server); // sin cobertura o fallo pasajero del servidor (el identificador evita duplicados): espera creciente (1, 2, 5, 15, 60 min) y, tras varios intentos, se para hasta que la persona pulse Reintentar
            it.tries = (it.tries || 0) + 1; it.nextTry = Date.now() + RETRY_MIN[Math.min(it.tries - 1, RETRY_MIN.length - 1)] * 60000;
            if (it.tries >= MAX_TRIES) it.failedMsg = 'No se ha podido enviar tras varios intentos: pulsa Reintentar';
            return qPut(it).then(function () { sendResult(it, it.failedMsg ? 'err' : 'wait'); return !it.srvFail; });
          });
        });
      }, Promise.resolve(false)).then(function () { if (sent) toast(sent + ' gasto' + (sent > 1 ? 's' : '') + ' enviado' + (sent > 1 ? 's' : '') + ' desde el móvil'); });
    }).catch(function () {}).then(function () { state.flushing = false; state.sending = ''; renderQueue(); if (state.again) { state.again = false; return flushQueue(); } });
  }
  function sendProgress(loaded, total, saving) { // «Enviando… 40 %» en el panel de la cola, sin redibujarlo entero
    var t = saving || (total > 0 && loaded >= total) ? 'Guardando en Drive…' : 'Enviando… ' + (total > 0 ? Math.floor(loaded / total * 100) : 0) + ' %';
    if (t === state.sendTxt) return; state.sendTxt = t;
    if (state.qOpen && state.sending) Array.prototype.forEach.call($('queueList').querySelectorAll('li'), function (li) { var q = li.dataset.id === state.sending && li.querySelector('.qs'); if (q) q.innerHTML = '<span class="aispin"></span>' + esc(t); });
  }
  var PIN_FAIL = 'El PIN no es correcto. Abre el gasto, escribe tu PIN y reenvíalo';
  function failPin(it) { // queda como fallido y NO se reintenta solo hasta que la persona lo corrija o lo reenvíe
    it.failedMsg = PIN_FAIL; it.pinFail = true; return qPut(it);
  }
  function retryFailed(person, onlyPin, id) { // person vacío = todos los fallidos; los de PIN solo se reenvían si ya hay un PIN comprobado. «Reintentar» también pone a cero la espera de los que aguardan. id: solo ese gasto (botón por gasto del panel)
    return qAll().then(function (items) {
      var missing = false;
      return Promise.all(items.map(function (i) {
        if (id && i.clientId !== id) return null;
        if (i.failedMsg && (!person || i.data.person === person) && (!onlyPin || i.pinFail)) {
          if (i.pinFail) { if (!state.pins[i.data.person] && personNeedsPin(i.data.person)) { missing = true; return null; } delete i.pin; delete i.pinFail; }
          i.failedMsg = ''; i.tries = 0; i.nextTry = 0; return qPut(i);
        }
        if (!person && !onlyPin && !i.failedMsg && (i.tries || i.nextTry)) { i.tries = 0; i.nextTry = 0; return qPut(i); }
        return null;
      })).then(function () { if (missing) toast('Para reenviar el gasto con el PIN mal: elige tu nombre en «Subir gasto», escribe tu PIN y vuelve a pulsar Reintentar.'); });
    }).then(function () { renderQueue(); return flushQueue(); });
  }

  /* ---------- Mis gastos ---------- */
  var mine = { res: null, local: [], person: '', status: '', event: '', group: 'event' }; // group: barras por evento o por mes
  var MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  function monthLabel(ym) { var m = /^(\d{4})-(\d{2})/.exec(String(ym || '')); return m ? MONTHS[Number(m[2]) - 1] + ' ' + m[1] : 'Sin fecha'; }
  // Gráficos de «Mis gastos» (SVG dibujado a mano, solo con la respuesta del servidor; los anulados no cuentan)
  /* v57: la cifra principal de la pantalla (céntimos y € en pequeño) y la barra de lo ya liquidado */
  function heroNum(n) { var p = fmt(n).split(','); return '<p class="hn">' + p[0] + '<small>,' + p[1] + ' €</small></p>'; }
  function heroBar(pend, paid) { var t = (Number(pend) || 0) + (Number(paid) || 0); return t > 0 ? '<div class="hbar" role="img" aria-label="Liquidado ' + Math.round(paid / t * 100) + ' %"><i style="width:' + Math.max(0, Math.min(100, paid / t * 100)).toFixed(1) + '%"></i></div>' : ''; }
  function mineCharts(items, reimb, inHero) {
    var live = (items || []).filter(function (i) { return i.status !== 'Anulado'; });
    if (!live.length) return '<p class="muted small nochart">Sin gastos todavía: aquí verás el resumen cuando subas el primero.</p>';
    var pend = 0, paid = 0, h = '';
    live.forEach(function (i) { var a = Number(i.amount) || 0; if (i.status === 'Pendiente') pend += a; else if (i.status === 'Liquidado') paid += a; });
    var tot = Math.round((pend + paid) * 100) / 100;
    if (tot > 0 && !inHero) { // (con la cifra grande arriba ya se ve ahí) barra apilada pendiente / liquidado
      var pp = Math.round(pend / tot * 100), pq = 100 - pp, w1 = pend / tot * 100, lab = 'Pendiente ' + fmt(pend) + ' € (' + pp + ' %) y liquidado ' + fmt(paid) + ' € (' + pq + ' %)';
      h += '<div class="mchart"><p class="mct">Pendiente y liquidado</p><svg class="stack" viewBox="0 0 100 12" preserveAspectRatio="none" role="img" aria-label="' + esc(lab) + '"><title>' + esc(lab) + '</title>'
        + (pend > 0 ? '<rect x="0" y="0" width="' + w1.toFixed(2) + '" height="12" class="sp"><title>Pendiente: ' + esc(fmt(pend)) + ' €</title></rect>' : '')
        + (paid > 0 ? '<rect x="' + w1.toFixed(2) + '" y="0" width="' + (100 - w1).toFixed(2) + '" height="12" class="sq"><title>Liquidado: ' + esc(fmt(paid)) + ' €</title></rect>' : '') + '</svg>'
        + '<div class="legend"><span><i class="lp"></i>Pendiente <b>' + fmt(pend) + ' €</b> · ' + pp + ' %</span><span><i class="lq"></i>Liquidado <b>' + fmt(paid) + ' €</b> · ' + pq + ' %</span></div></div>';
    }
    // barras por evento o por mes
    var groups = {}, order = [], byMonth = mine.group === 'month';
    live.forEach(function (i) { var k = byMonth ? (String(i.date || '').slice(0, 7) || '0000-00') : (i.event || 'Sin evento'); if (!groups[k]) { groups[k] = { k: k, a: 0, n: 0 }; order.push(k); } groups[k].a += Number(i.amount) || 0; groups[k].n++; });
    var rows = order.map(function (k) { return groups[k]; });
    rows.sort(byMonth ? function (a, b) { return a.k < b.k ? -1 : 1; } : function (a, b) { return b.a - a.a; });
    var W = Math.max(280, Math.min(560, ($('mineBody').clientWidth || 320) - 34)), LW = Math.round(W * 0.36), VW = 74, RH = 30, H = rows.length * RH, max = rows.reduce(function (m, r) { return Math.max(m, r.a); }, 0) || 1;
    var title = byMonth ? 'Gastos por mes' : 'Gastos por evento', desc = rows.map(function (r) { return (byMonth ? monthLabel(r.k) : r.k) + ' ' + fmt(r.a) + ' €'; }).join('; ');
    var svg = '<svg class="bars" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(title + ': ' + desc) + '">';
    rows.forEach(function (r, i) {
      var y = i * RH, bw = Math.max(3, Math.round((W - LW - VW) * r.a / max)), lbl = byMonth ? monthLabel(r.k) : r.k;
      svg += '<g><title>' + esc(lbl + ': ' + fmt(r.a) + ' € (' + r.n + ' gasto' + (r.n === 1 ? '' : 's') + ')') + '</title><text x="0" y="' + (y + 19) + '" class="bl">' + esc(trunc(lbl, Math.max(10, Math.round(LW / 7.2)))) + '</text><rect x="' + LW + '" y="' + (y + 7) + '" width="' + bw + '" height="16" rx="4" class="br"/><text x="' + (LW + bw + 6) + '" y="' + (y + 19) + '" class="bv">' + esc(fmt(r.a)) + ' €</text></g>';
    });
    svg += '</svg>';
    h += '<div class="mchart"><div class="mchead"><p class="mct">' + title + '</p><div class="chips gsel" role="radiogroup" aria-label="Agrupar"><button type="button" class="chip' + (byMonth ? '' : ' on') + '" role="radio" aria-checked="' + (byMonth ? 'false' : 'true') + '" data-g="event">Por evento</button><button type="button" class="chip' + (byMonth ? ' on' : '') + '" role="radio" aria-checked="' + (byMonth ? 'true' : 'false') + '" data-g="month">Por mes</button></div></div>' + svg + '</div>';
    // última liquidación
    if (reimb) {
      var paidItems = live.filter(function (i) { return i.status === 'Liquidado' && i.paidOn; }), last = '';
      paidItems.forEach(function (i) { var k = isoKey(i.paidOn); if (k > last) last = k; });
      if (last) { var sum = paidItems.filter(function (i) { return isoKey(i.paidOn) === last; }).reduce(function (a, i) { return a + (Number(i.amount) || 0); }, 0); h += '<div class="tiles"><div class="tile full lastpay"><small>Última liquidación</small><b>' + fmt(sum) + ' €</b><span class="muted">' + esc(dmy(last)) + '</span></div></div>'; }
      else h += '<div class="tiles"><div class="tile full lastpay"><small>Última liquidación</small><span class="muted">Todavía no hay ninguna liquidación.</span></div></div>';
    }
    return h;
  }
  function mineNeedsPin() { return !!$('minePerson').value && personNeedsPin($('minePerson').value); }
  function onMinePersonChange() { // la pestaña tiene su propio nombre y PIN; el PIN se precarga si ya se escribió en «Subir gasto» (nunca se guarda en el móvil)
    var p = $('minePerson').value;
    if (p) lsSet('gx.person', p);
    $('minePinBox').hidden = !mineNeedsPin();
    if (mineNeedsPin()) $('minePin').value = ($('person').value === p && $('pin').value.trim()) || state.pins[p] || state.mpin || ''; else $('minePin').value = '';
    if (mine.person && mine.person !== p) { mine.res = null; $('mineBody').innerHTML = ''; }
  }
  function openMine() {
    show('mineView');
    if (state.team) { if (!mine.res) { var c0 = cacheGet('gx.mine'); if (c0) { mine.person = state.team.name; mine.res = c0; mine.local = []; } } if (mine.res && mine.person === state.team.name) renderMine(); else mine.res = null; loadMine(!!mine.res); return; }
    if (!$('minePerson').value && $('person').value) { $('minePerson').value = $('person').value; onMinePersonChange(); }
    else if (mineNeedsPin() && !$('minePin').value && $('person').value === $('minePerson').value && $('pin').value.trim()) $('minePin').value = $('pin').value.trim();
    if (mine.res && mine.person === $('minePerson').value) { renderMine(); return; }
    if ($('minePerson').value && (!mineNeedsPin() || $('minePin').value.trim())) loadMine();
    else $('mineBody').innerHTML = '<p class="empty">Elige tu nombre' + (mineNeedsPin() || !$('minePerson').value ? ', escribe tu PIN' : '') + ' y pulsa «Ver mis gastos».</p>';
  }
  function loadMine(quiet) { // quiet: ya hay datos en pantalla y se renuevan por detrás
    var seq = mine.seq = (mine.seq || 0) + 1, person = state.team ? state.team.name : $('minePerson').value, pin = (!state.team && mineNeedsPin()) ? $('minePin').value.trim() : '', body = $('mineBody');
    if (state.team) { if (!quiet) body.innerHTML = '<p class="empty">Cargando…</p>'; }
    else {
    if (!person) { body.innerHTML = '<p class="empty">Elige tu nombre para ver tus gastos.</p>'; return; }
    if (mineNeedsPin() && !pin) { body.innerHTML = '<p class="empty">Escribe tu PIN personal para ver tus gastos.</p>'; $('minePin').focus(); return; }
    body.innerHTML = '<p class="empty">Cargando…</p>';
    }
    Promise.all([api({ action: 'mine', password: state.password, person: person, pin: pin }).catch(function (e) { return { ok: false, error: e.message, network: !!(e && e.network) }; }), qAll()]).then(function (r) {
      if (seq !== mine.seq || (state.team ? state.team.name !== person : $('loginView').hidden === false)) return; // ha llegado tarde: hay otra petición o ha cambiado la persona
      if (quiet && !r[0].ok) { mine.local = r[1].filter(function (i) { return i.data.person === person; }); renderMine(); if (r[0].network) body.insertAdjacentHTML('afterbegin', '<p class="stale">Sin conexión: ves lo último que se cargó.</p>'); return; }
      if (state.team && r[0].ok) cacheSet('gx.mine', r[0]);
      if (mine.person !== person) { mine.status = ''; mine.event = ''; }
      mine.person = person; mine.res = r[0]; mine.local = r[1].filter(function (i) { return i.data.person === person; });
      renderMine(); todoCard();
    });
  }
  function renderMine() {
    var res = mine.res, person = mine.person, body = $('mineBody'), html = '';
    if (!res.ok) html += '<p class="warn">' + esc(res.network ? 'Sin conexión: no se puede consultar el servidor. Solo se muestran los gastos guardados en este móvil.' : (res.error || 'No se pudo consultar')) + '</p>';
    else if (res.master) html += '<p class="muted small" style="margin-bottom:8px">Consulta con PIN maestro: estás viendo los gastos de ' + esc(res.person) + '.</p>';
    else if (res.reimbursable) html += '<div class="hero"><p class="hl">' + (res.supplier ? 'Pendiente de pago a proveedores' : 'Pendiente de cobro') + '</p>' + heroNum(res.pending) + heroBar(res.pending, res.paid) + '<div class="hglass"><span>Ya liquidado<b>' + fmt(res.paid) + ' €</b></span><span>Total subido<b>' + fmt(res.total) + ' €</b></span></div></div>';
    else html += '<div class="hero"><p class="hl">Pagado con la tarjeta del club (no se liquida)</p>' + heroNum(res.total) + '</div>';
    if (res.ok) html += mineCharts(res.items || [], !!res.reimbursable, !res.master && !!res.reimbursable);
    var all = [];
    mine.local.forEach(function (i) { all.push({ event: i.info.label, status: 'Sin enviar', amount: Number(i.data.amount) || 0, li: '<li><span class="t">' + esc(i.info.label) + '</span><span class="a">' + fmt(i.data.amount) + ' €</span><span class="s">' + esc(i.data.concept) + ' · ' + esc(dmy(i.data.date)) + '</span><span class="s" style="text-align:right"><span class="pill local">Sin enviar</span></span></li>' }); });
    if (res.ok) res.items.forEach(function (i) {
      var cls = i.status === 'Pendiente' ? 'pend' : (i.status === 'Liquidado' ? 'paid' : ''), extra = i.status === 'Liquidado' && i.paidOn ? ' · ' + esc(dmy(i.paidOn)) : '';
      var rv = i.status !== 'Pendiente' ? '' : (i.review === 'Revisado' ? ' <span class="pill paid">Revisado</span>' : (i.review === 'Incidencia' ? ' <span class="pill warnx">Incidencia: ' + esc(String(i.reviewNote || '').replace(/^\d{4}-\d{2}-\d{2}( · )?/, '')) + '</span>' : ' <span class="pill">En revisión</span>'));
      all.push({ event: i.event, status: i.status, amount: Number(i.amount) || 0, li: '<li><span class="t">' + esc(i.event) + '</span><span class="a">' + fmt(i.amount) + ' €</span><span class="s">' + esc(i.concept) + (i.supplier ? ' · ' + esc(i.supplier) : '') + ' · ' + esc(dmy(i.date)) + (i.irpf ? ' · IRPF −' + fmt(i.irpf) + ' € (neto ' + fmt(i.net) + ' €)' : '') + '</span><span class="s" style="text-align:right"><span class="pill ' + cls + '">' + esc(i.status) + '</span>' + extra + rv + '</span></li>' });
    });
    function wire() { // conmutador por evento / por mes de los gráficos
      Array.prototype.forEach.call(body.querySelectorAll('.chip[data-g]'), function (b) { b.addEventListener('click', function () { mine.group = b.dataset.g; renderMine(); }); });
    }
    if (!all.length) { body.innerHTML = html + (res.ok ? '<p class="empty">Todavía no hay gastos ' + (state.team ? 'a tu nombre' : 'de ' + esc(person)) + '.</p>' : '') + mineClub(res); wire(); return; }
    var sts = [], evs = [];
    all.forEach(function (x) { if (sts.indexOf(x.status) < 0) sts.push(x.status); if (evs.indexOf(x.event) < 0) evs.push(x.event); });
    if (sts.indexOf(mine.status) < 0) mine.status = '';
    if (evs.indexOf(mine.event) < 0) mine.event = '';
    html += '<div class="chips">' + ['Todos'].concat(sts).map(function (s2) { var v = s2 === 'Todos' ? '' : s2; return '<button type="button" class="chip' + (mine.status === v ? ' on' : '') + '" data-st="' + esc(v) + '">' + esc(s2) + '</button>'; }).join('') + '</div>';
    if (evs.length > 1) html += '<select id="mineEvent" class="mine-ev"><option value="">Todos los eventos</option>' + evs.map(function (e2) { return '<option value="' + esc(e2) + '"' + (mine.event === e2 ? ' selected' : '') + '>' + esc(e2) + '</option>'; }).join('') + '</select>';
    var shown = all.filter(function (x) { return (!mine.status || x.status === mine.status) && (!mine.event || x.event === mine.event); });
    var tot = shown.reduce(function (a, x) { return a + x.amount; }, 0);
    html += '<p class="mine-sum">' + shown.length + ' gasto' + (shown.length === 1 ? '' : 's') + ' · <b>' + fmt(tot) + ' €</b>' + ((mine.status || mine.event) ? ' <span class="muted">(filtrado)</span>' : '') + '</p>';
    html += shown.length ? '<ul class="items">' + shown.map(function (x) { return x.li; }).join('') + '</ul>' : '<p class="empty">Ningún gasto con ese filtro.</p>';
    html += mineClub(res);
    body.innerHTML = html; wire();
    Array.prototype.forEach.call(body.querySelectorAll('.chip[data-st]'), function (b) { b.addEventListener('click', function () { mine.status = b.dataset.st; renderMine(); }); });
    var se = $('mineEvent'); if (se) se.addEventListener('change', function () { mine.event = se.value; renderMine(); });
  }

  function mineClub(res) { // v45: lo que la persona registró con la tarjeta del club o para pagar por transferencia
    if (!res || !res.ok || !res.club || !res.club.length) return '';
    return '<div class="mine-club"><h3>Pagado por el club y registrado por ti</h3><p class="muted small" style="margin:0 0 8px">Tarjeta del club o transferencia a proveedores: no entra en tu liquidación. Total ' + fmt(res.clubTotal) + ' €.</p><ul class="items">'
      + res.club.map(function (i) { return '<li><span class="t">' + esc(i.event) + '</span><span class="a">' + fmt(i.amount) + ' €</span><span class="s">' + esc(dmy(i.date)) + ' · ' + esc(i.concept) + (i.supplier ? ' · ' + esc(i.supplier) : '') + ' · ' + esc(i.payer) + ' · ' + esc(i.status) + (i.review === 'Incidencia' ? ' · Incidencia: ' + esc(i.reviewNote || '') : '') + '</span></li>'; }).join('') + '</ul></div>';
  }


  /* ---------- v46: MIS DOCUMENTOS (subir documentación y firmar documentos del club) ---------- */
  var DOC_ST = { ok: ['ok', 'Al día'], pronto: ['soon', 'Caduca pronto'], caducado: ['bad', 'Caducado'], falta: ['bad', 'Pendiente'], antigua: ['bad', 'Hay versión nueva'], club: ['soon', 'Falta la firma del club'], borrador: ['off', 'Aún no disponible'] };
  function docsBadge(st) {
    var put = function (r) { var n = r && r.ok ? r.total - r.done : 0; $('docsBadge').textContent = n; $('docsBadge').hidden = !n; };
    if (st) return put(st);
    var old = cacheGet('gx.docs'), tk = state.team && state.team.t; if (old) put(old);
    api({ action: 'docsMine' }).then(function (r) { if (!state.team || state.team.t !== tk) return; put(r); if (r && r.ok && $('docsView').hidden) setDocs(r); }).catch(function () {});
    if (state.team && state.team.role !== 'corredor') { // sus gastos viajan en la misma petición: avisa de las incidencias y «Mis gastos» se abre sin esperar
      if (!mine.res) { var c0 = cacheGet('gx.mine'); if (c0) { mine.person = state.team.name; mine.res = c0; mine.local = []; } }
      var n = mine.seq || 0;
      api({ action: 'mine' }).then(function (r) { if (!state.team || state.team.t !== tk || !r || !r.ok || n !== (mine.seq || 0)) return; cacheSet('gx.mine', r); mine.person = state.team.name; mine.res = r; mine.local = mine.local || []; todoCard(); }).catch(function () {});
    }
    todoCard();
  }
  /** v53: lo que la persona tiene pendiente, arriba al entrar, con un botón que lleva directo. Sin nada pendiente no se enseña. */
  function todoCard() {
    var box = $('todoCard'); if (!box) return;
    var h = '', who = state.team && state.team.name, d = who ? (state.docs && state.docsBy === who ? state.docs : cacheGet('gx.docs')) : null, m = who && mine.res && mine.res.ok && mine.person === who ? mine.res : null;
    var falta = ((d && d.items) || []).filter(function (i) { return i.required && /falta|antigua|caducado/.test(i.state); }), inc = ((m && m.items) || []).filter(function (i) { return i.status === 'Pendiente' && i.review === 'Incidencia'; }).length + ((m && m.club) || []).filter(function (i) { return i.status !== 'Anulado' && i.review === 'Incidencia'; }).length;
    var row = function (go, t, s, b) { return '<div class="todo"><span><b>' + t + '</b><small>' + esc(s) + '</small></span><button type="button" class="btn" data-go="' + go + '">' + b + '</button></div>'; };
    if (inc) h += row('mine', inc === 1 ? 'Un gasto con incidencia' : inc + ' gastos con incidencia', 'Administración te pide que lo revises.', 'Ver');
    if (falta.length) h += row('docs', falta.length === 1 ? 'Te falta un documento' : 'Te faltan ' + falta.length + ' documentos', falta.map(function (i) { return i.title; }).join(', '), 'Completar');
    box.innerHTML = h; box.hidden = !h;
    Array.prototype.forEach.call(box.querySelectorAll('[data-go]'), function (b) { b.addEventListener('click', function () { if (b.dataset.go === 'docs') { show('docsView'); openDocs(); } else openMine(); }); });
  }
  function setDocs(r) { state.docs = r; state.docsBy = state.team ? state.team.name : ''; cacheSet('gx.docs', r); todoCard(); }
  function openDocs() {
    var b = $('docsBody'), old = state.docs && state.team && state.docsBy === state.team.name ? state.docs : cacheGet('gx.docs'), tk = state.team && state.team.t, seq = state.docsSeq = (state.docsSeq || 0) + 1;
    if (old) { state.docs = old; state.docsBy = state.team.name; renderDocs(); } else b.innerHTML = '<div class="card empty">Cargando tu documentación…</div>';
    var here = function () { return state.docsSeq === seq && state.team && state.team.t === tk; }; // sigue la misma persona y no hay nada más nuevo
    api({ action: 'docsMine' }).then(function (r) {
      if (!here()) return;
      if (!r || !r.ok) { if (!old) b.innerHTML = '<div class="card empty">' + esc((r && r.error) || 'No se pudo cargar') + '</div>'; return; }
      var same = old && JSON.stringify(old) === JSON.stringify(r); setDocs(r); if (!same && !$('dBack')) renderDocs(); // con un documento abierto no se toca la pantalla
    }).catch(function () {
      if (!here()) return;
      if (!old) b.innerHTML = '<div class="card empty">No se pudo conectar. Revisa la cobertura y vuelve a entrar en la pestaña.</div>';
      else if (!$('dBack') && !b.querySelector('.stale')) b.insertAdjacentHTML('afterbegin', '<p class="stale">Sin conexión: ves lo último que se cargó.</p>');
    });
  }
  function docRow(i) {
    var st = DOC_ST[i.state] || DOC_ST.falta, sign = i.kind === 'sign', info = [];
    if (sign && i.date) info.push('Firmado el ' + dmy(i.date));
    if (!sign && i.date) info.push('Subido el ' + dmy(i.date));
    if (!sign && i.expires) info.push((i.state === 'caducado' ? 'Caducó el ' : 'Caduca el ') + dmy(i.expires));
    if (!i.required && i.state === 'falta') info.push(sign ? '' : 'Opcional');
    return '<button type="button" class="drow ' + (sign ? 'sign' : 'up') + '" data-k="' + i.kind + '" data-id="' + esc(i.id) + '" data-rec="' + esc(i.recId || '') + '"' + (i.state === 'borrador' ? ' disabled' : '') + '>'
      + '<span class="dkind">' + (sign ? 'Firmar' : 'Subir') + '</span><span class="dtxt"><span class="dtit">' + esc(i.title) + '</span>' + (info.filter(String).length ? '<small>' + esc(info.filter(String).join(' · ')) + '</small>' : '') + '</span>'
      + '<span class="pill d-' + st[0] + '">' + st[1] + '</span></button>';
  }
  function renderDocs() {
    var r = state.docs, b = $('docsBody'), it = r.items, todo = it.filter(function (i) { return i.required && /falta|antigua|caducado/.test(i.state); });
    var soon = it.filter(function (i) { return i.state === 'pronto'; }), pc = r.total ? Math.round(r.done / r.total * 100) : 100, h = '';
    h += '<div class="hero"><p class="hl">' + (todo.length ? 'Te falta' + (todo.length === 1 ? '' : 'n') + ' ' + todo.length + ' documento' + (todo.length === 1 ? '' : 's') : 'Tienes todo al día') + '</p><p class="hn">' + r.done + '<small> de ' + r.total + '</small></p>'
      + '<div class="hbar" aria-hidden="true"><i style="width:' + pc + '%"></i></div></div><div class="card"><p class="muted small" style="margin:0">Los documentos <b class="kup">Subir</b> son fotos o PDF de tu documentación. Los <b class="ksign">Firmar</b> los lees y firmas aquí con el dedo. Todo se guarda en una carpeta privada del club.</p></div>';
    function block(t, list) { if (list.length) h += '<h3 class="dsec">' + t + '</h3><div class="card dlist">' + list.map(docRow).join('') + '</div>'; }
    block('Pendiente', todo);
    block('Caduca pronto', soon);
    block('Al día', it.filter(function (i) { return /ok|club/.test(i.state); }));
    block('Opcional (si te corresponde)', it.filter(function (i) { return !i.required && i.state === 'falta'; }));
    block('Próximamente', it.filter(function (i) { return i.state === 'borrador'; }));
    b.innerHTML = h; docsBadge(r);
    Array.prototype.forEach.call(b.querySelectorAll('.drow'), function (el) {
      el.addEventListener('click', function () { var i = it.filter(function (x) { return x.id === el.dataset.id && (x.recId || '') === el.dataset.rec; })[0]; if (!i) return; if (i.kind === 'up') docUploadView(i); else docSignView(i); });
    });
  }
  function docBack(msg) { renderDocs(); window.scrollTo(0, 0); if (msg) toast(msg); }
  function docFileToPart(file) { // fotos reducidas a 2000 px (JPEG); los PDF tal cual (máx. 8 MB)
    if (/pdf$/i.test(file.type) || /\.pdf$/i.test(file.name)) {
      if (file.size > 7.5 * 1048576) return Promise.reject(new Error('El PDF ocupa más de 7,5 MB'));
      return blobToBase64(file).then(function (b) { return { mime: 'application/pdf', name: file.name, base64: b }; });
    }
    return loadImage(file).then(function (o) {
      var k = Math.min(1, 2000 / Math.max(o.img.naturalWidth, o.img.naturalHeight)), c = document.createElement('canvas');
      c.width = Math.round(o.img.naturalWidth * k); c.height = Math.round(o.img.naturalHeight * k); c.getContext('2d').drawImage(o.img, 0, 0, c.width, c.height);
      try { URL.revokeObjectURL(o.url); } catch (e) {}
      return canvasToBlob(c, 0.85).then(function (bl) { return blobToBase64(bl).then(function (b64) { return { mime: 'image/jpeg', name: 'foto.jpg', base64: b64, preview: c.toDataURL('image/jpeg', 0.5) }; }); });
    });
  }
  function docUploadView(i) {
    var b = $('docsBody'), parts = [], prep = [];
    b.innerHTML = '<button type="button" class="dback" id="dBack">‹ Mis documentos</button><div class="card"><span class="dkind solo">Subir</span><h2 class="dh">' + esc(i.title) + '</h2><p class="muted small">' + esc(i.hint || '') + '</p>'
      + (i.date ? '<p class="small">Ya lo subiste el ' + dmy(i.date) + (i.expires ? ' (caduca el ' + dmy(i.expires) + ')' : '') + '. Si subes otro, el anterior se guarda como sustituido.</p>' : '')
      + i.sides.map(function (sd, n) { return '<label class="sub">' + esc(sd) + '</label><label class="dpick" id="dPick' + n + '"><input type="file" accept="image/*,application/pdf" hidden data-n="' + n + '"><span>Hacer foto o elegir archivo</span></label>'; }).join('')
      + (i.needsDate ? '<label class="sub" for="dExp">Fecha de caducidad (la que pone el documento)</label><input type="date" id="dExp">' : '')
      + '<p id="dErr" class="error" hidden></p><button type="button" class="btn primary big" id="dSave" style="margin-top:16px">Guardar documento</button></div>';
    $('dBack').onclick = function () { docBack(); };
    Array.prototype.forEach.call(b.querySelectorAll('input[type=file]'), function (inp) {
      inp.addEventListener('change', function () {
        var f = inp.files && inp.files[0], n = Number(inp.dataset.n), lab = $('dPick' + n); if (!f) return;
        lab.querySelector('span').textContent = 'Preparando…';
        prep[n] = docFileToPart(f).then(function (pt) { parts[n] = pt; lab.classList.add('done'); lab.querySelector('span').innerHTML = pt.preview ? '<img src="' + pt.preview + '" alt=""> Cambiar' : '📄 ' + esc(f.name) + ' · Cambiar'; })
          .catch(function (e) { parts[n] = null; lab.querySelector('span').textContent = (e && e.message) || 'No se pudo leer el archivo'; });
      });
    });
    $('dSave').onclick = function () {
      var err = function (m) { $('dErr').textContent = m; $('dErr').hidden = !m; };
      if (prep.some(Boolean)) { busy(true, 'Preparando las fotos…'); var w = prep.slice(); prep = []; return Promise.all(w.map(function (x) { return x && x.catch(function () {}); })).then(function () { busy(false); $('dSave').onclick(); }); }
      for (var n = 0; n < i.sides.length; n++) if (!parts[n]) return err('Falta: ' + i.sides[n]);
      var exp = i.needsDate ? $('dExp').value : ''; if (i.needsDate && !exp) return err('Indica la fecha de caducidad');
      err(''); busy(true, 'Guardando el documento…');
      api({ action: 'docUpload', docId: i.id, expires: exp, files: parts.map(function (p) { return { mime: p.mime, name: p.name, base64: p.base64 }; }) }).then(function (r) {
        busy(false); if (!r || !r.ok) return err((r && r.error) || 'No se pudo guardar');
        state.docsSeq++; setDocs(r); docBack('Guardado: ' + i.title);
      }).catch(function (e) { busy(false); err(e && e.server ? e.message : 'No se pudo conectar. Inténtalo con mejor cobertura.'); });
    };
  }
  function sigPad(cv) { // firma con el dedo o el ratón
    var ctx = cv.getContext('2d'), drawing = false, used = false, last = null, r = window.devicePixelRatio || 1;
    function size() { var w = cv.clientWidth; cv.width = w * r; cv.height = 180 * r; ctx.scale(r, r); ctx.lineWidth = 2.4; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#10243a'; }
    size();
    function pt(e) { var b = cv.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; }
    cv.addEventListener('pointerdown', function (e) { drawing = true; last = pt(e); try { cv.setPointerCapture(e.pointerId); } catch (x) {} e.preventDefault(); });
    cv.addEventListener('pointermove', function (e) { if (!drawing) return; var p = pt(e); ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.lineTo(p.x, p.y); ctx.stroke(); last = p; used = true; e.preventDefault(); });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (ev) { cv.addEventListener(ev, function () { drawing = false; }); });
    return { clear: function () { ctx.clearRect(0, 0, cv.width, cv.height); used = false; }, used: function () { return used; }, png: function () { return cv.toDataURL('image/png'); } };
  }
  function openPdfB64(r) {
    var bin = atob(r.base64), a = new Uint8Array(bin.length); for (var k = 0; k < bin.length; k++) a[k] = bin.charCodeAt(k);
    var url = URL.createObjectURL(new Blob([a], { type: r.mime })), w = window.open(url, '_blank'); if (!w) location.href = url;
  }
  function docSignView(i) {
    var b = $('docsBody');
    if (i.state === 'ok' || i.state === 'club') { // ya firmado: solo información (la copia en PDF le llegó por correo)
      b.innerHTML = '<button type="button" class="dback" id="dBack">‹ Mis documentos</button><div class="card"><span class="dkind solo sign">Firmar</span><h2 class="dh">' + esc(i.title) + '</h2><p>Lo firmaste el ' + dmy(i.date) + '. Te llegó una copia en PDF a tu correo.' + (i.state === 'club' ? ' Falta la firma del club: cuando firme, te llegará la versión definitiva.' : '') + '</p></div>';
      $('dBack').onclick = function () { docBack(); }; return;
    }
    busy(true, 'Abriendo el documento…');
    api({ action: 'docSignStart', docId: i.id, recId: i.recId }).then(function (d) {
      busy(false); if (!d || !d.ok) { toast((d && d.error) || 'No se pudo abrir'); return; }
      var f = d.fields || [];
      b.innerHTML = '<button type="button" class="dback" id="dBack">‹ Mis documentos</button><div class="card"><span class="dkind solo sign">Firmar</span><h2 class="dh">' + esc(d.title) + '</h2><p class="muted small">' + esc(d.intro || '') + '</p>'
        + (d.contract ? '<button type="button" class="btn" id="dPdf">Ver el contrato (PDF)</button>' : '')
        + '<div class="dtext">' + d.html + '</div>'
        + f.map(function (x) {
          if (x.type === 'check') return '<label class="check dchk"><input type="checkbox" data-f="' + esc(x.id) + '"> ' + esc(x.label) + '</label>';
          if (x.type === 'radio') return '<p class="sub dq">' + esc(x.label) + '</p><div class="dradio">' + x.options.map(function (o) { return '<label><input type="radio" name="r_' + esc(x.id) + '" value="' + esc(o.v) + '" data-f="' + esc(x.id) + '"> ' + esc(o.t) + '</label>'; }).join('') + '</div>';
          return '<label class="sub dq">' + esc(x.label) + (x.required ? '' : ' (opcional)') + '</label><textarea rows="3" data-f="' + esc(x.id) + '"></textarea>';
        }).join('')
        + '<p class="daccept">' + esc(d.accept || 'He leído el documento y lo acepto.') + '</p>'
        + '<label class="sub">Tu firma</label><canvas class="sigpad" id="dSig"></canvas><button type="button" class="linkbtn" id="dClr">Borrar firma</button>'
        + '<p class="muted small">Para firmar te enviamos un código de 6 cifras a tu correo.</p><button type="button" class="btn" id="dCode">Enviarme el código</button>'
        + '<div id="dCodeBox" hidden><label class="sub" for="dCodeIn">Código del correo</label><input id="dCodeIn" inputmode="numeric" maxlength="6" autocomplete="one-time-code" placeholder="6 cifras"></div>'
        + '<p id="dErr" class="error" hidden></p><button type="button" class="btn primary big" id="dSign" style="margin-top:16px">Firmar</button></div>';
      window.scrollTo(0, 0);
      var pad = sigPad($('dSig')), err = function (m) { $('dErr').textContent = m; $('dErr').hidden = !m; };
      $('dBack').onclick = function () { docBack(); }; $('dClr').onclick = function () { pad.clear(); };
      if (d.contract) $('dPdf').onclick = function () { busy(true, 'Abriendo…'); api({ action: 'docFile', recId: i.recId, which: 'contract' }).then(function (r) { busy(false); if (r && r.ok) openPdfB64(r); else toast((r && r.error) || 'No se pudo abrir'); }).catch(function () { busy(false); toast('No se pudo conectar'); }); };
      $('dCode').onclick = function () {
        busy(true, 'Enviando el código…');
        api({ action: 'docSignStart', docId: i.id, recId: i.recId, sendCode: true }).then(function (r) { busy(false); if (!r || !r.ok) return err((r && r.error) || 'No se pudo enviar'); err(''); $('dCodeBox').hidden = false; $('dCode').textContent = 'Reenviar el código'; toast('Código enviado a ' + r.email); $('dCodeIn').focus(); })
          .catch(function () { busy(false); err('No se pudo conectar.'); });
      };
      $('dSign').onclick = function () {
        var vals = {}, miss = null;
        f.forEach(function (x) {
          var els = b.querySelectorAll('[data-f="' + x.id + '"]'), v;
          if (x.type === 'check') v = els[0].checked; else if (x.type === 'radio') { v = ''; Array.prototype.forEach.call(els, function (e) { if (e.checked) v = e.value; }); } else v = els[0].value.trim();
          vals[x.id] = v; if (x.required && (v === '' || v === false) && !miss) miss = x.label;
        });
        if (miss) return err('Completa: ' + miss);
        if (!pad.used()) return err('Firma en el recuadro');
        var code = ($('dCodeIn').value || '').replace(/\D/g, ''); if ($('dCodeBox').hidden) return err('Pulsa «Enviarme el código» y escribe el código que te llegue');
        if (code.length !== 6) return err('Escribe el código de 6 cifras');
        err(''); busy(true, 'Firmando…');
        api({ action: 'docSign', docId: i.id, recId: i.recId, code: code, signature: pad.png(), values: vals, agent: navigator.userAgent }).then(function (r) {
          busy(false); if (!r || !r.ok) return err((r && r.error) || 'No se pudo firmar');
          state.docsSeq++; setDocs(r); docBack('Firmado. Te hemos enviado una copia en PDF.');
        }).catch(function (e) { busy(false); err(e && e.server ? e.message : 'No se pudo conectar.'); });
      };
    }).catch(function () { busy(false); toast('No se pudo conectar'); });
  }

  /* ---------- v54: pedir material (solo corredores; el catálogo lo da el servidor) ---------- */
  var mat = { info: null, scott: null, lines: [], how: '', ship: {}, cid: '', sig: '', sel: null, seq: 0, sent: null, by: '' };
  function matReset() { mat = { info: null, scott: null, lines: [], how: '', ship: {}, cid: '', sig: '', sel: null, seq: mat.seq + 1, sent: null, by: '', step: '' }; }
  function matSave() { if (!state.team) return; lsSet(cacheKey('gx.matd'), JSON.stringify({ by: state.team.name, lines: mat.lines, how: mat.how, cid: mat.cid, sig: mat.sig })); } // los datos de envío no se guardan nunca en el móvil: se rellenan en cada pedido
  var MSHIP = [['name', 'Nombre', 40], ['last', 'Apellidos', 60], ['tel', 'Teléfono de contacto', 20, 'tel'], ['addr', 'Dirección: calle, número y piso', 120], ['cp', 'Código postal', 5, 'numeric'], ['city', 'Población', 60], ['prov', 'Provincia'], ['more', 'Indicaciones para el reparto (opcional)', 150]];
  function matHash(s) { var h = 5381; for (var i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0; return s.length + '.' + h.toString(36); }
  function matLoad() { // lo que quedó a medias en este móvil
    if (mat.by === state.team.name) return;
    matReset(); mat.by = state.team.name;
    try { var d = JSON.parse(lsGet(cacheKey('gx.matd')) || 'null'); if (d && d.by === mat.by) { mat.lines = Array.isArray(d.lines) ? d.lines : []; mat.how = d.how || ''; mat.cid = d.cid || ''; mat.sig = d.sig || ''; } } catch (e) {}
  }
  /* v57: «Carreras» va en su propio archivo y no se descarga hasta abrir la pestaña: el arranque no carga con él */
  var car = null, carP = null, carIr = '';
  function carBadge(n) { $('carBadge').textContent = n || ''; $('carBadge').hidden = !n; }
  function carTar() { if (car) { car.open('tar'); return; } carIr = 'tar'; openCar(); } // al tocar un aviso de tarea
  /* v60: cuántas tareas de carrera tiene pendientes la persona. Se pide sin prisa, después de abrir */
  function carTasks() { var tk = state.team && state.team.t; setTimeout(function () { if (!state.team || state.team.t !== tk) return; api({ action: 'tasks' }).then(function (r) { if (r && r.ok && state.team && state.team.t === tk) carBadge(r.tasks.filter(function (t) { return !t.done && t.who.indexOf(r.me) >= 0 && !(t.who.length > 1 && !t.una && t.ok[r.me]); }).length); }).catch(function () {}); }, 1200); }
  function openCar() {
    if (car) return car.open();
    show('carView'); $('carBody').innerHTML = '<div class="hero"><p class="hl">Temporada 2027</p><h1>Carreras</h1></div><div class="card empty">Cargando las carreras…</div>';
    carP = carP || new Promise(function (ok, mal) {
      var l = document.createElement('link'), s = document.createElement('script'), s2 = document.createElement('script'), n = 3, ya = function () { if (!--n) ok(); }; l.rel = 'stylesheet'; l.href = 'carreras.css?v=61'; s.src = 'carreras.js?v=61'; s2.src = 'tareas.js?v=61'; l.onload = s.onload = s2.onload = ya; l.onerror = s.onerror = s2.onerror = mal; document.head.appendChild(l); document.head.appendChild(s2); document.head.appendChild(s);
    });
    carP.then(function () { car = car || window.CARRERAS({ $: $, esc: esc, api: api, state: state, cacheGet: cacheGet, cacheSet: cacheSet, show: show, todayISO: todayISO, dmy: dmy, toast: toast, aviso: carBadge }); if (state.team && !$('carView').hidden) { var v = carIr; carIr = ''; car.open(v); } }, function () { carP = null; if (!$('carView').hidden) $('carBody').innerHTML = '<div class="card empty">No se pudo cargar. Revisa la cobertura y vuelve a tocar la pestaña.</div>'; });
  }
  function openMat() {
    show('matView'); matLoad();
    var old = mat.info || cacheGet('gx.mat'), tk = state.team.t, b = $('matBody');
    if (old) { mat.info = old; matRender(); } else b.innerHTML = '<div class="card empty">Cargando el catálogo…</div>';
    api({ action: 'material' }).then(function (r) {
      if (!state.team || state.team.t !== tk) return;
      if (!r || !r.ok) { if (!old) b.innerHTML = '<div class="card empty">' + esc((r && r.error) || 'No se pudo cargar') + '</div>'; return; }
      var same = old && JSON.stringify(old) === JSON.stringify(r); mat.info = r; cacheSet('gx.mat', r); if (!same && !(old && mat.sel && mat.sel.brand)) matRender(); // con un artículo a medio elegir no se toca la pantalla
    }).catch(function () { if (!old && state.team && state.team.t === tk) b.innerHTML = '<div class="card empty">No se pudo conectar. Revisa la cobertura y vuelve a entrar en la pestaña.</div>'; });
  }
  function matScott() { // catálogo de SCOTT y SYNCROS: se descarga una vez y se queda en el móvil hasta que cambie
    if (mat.scott) return Promise.resolve(mat.scott);
    var v = mat.info.scott; try { var o = JSON.parse(lsGet(cacheKey('gx.matsc')) || 'null'); if (o && o.v === v && o.a) { mat.scott = o; return Promise.resolve(o); } } catch (e) {}
    return api({ action: 'materialScott' }).then(function (r) { if (!r || !r.ok) { var e = new Error((r && r.error) || 'No se pudo cargar el catálogo'); e.server = true; throw e; } mat.scott = r; lsSet(cacheKey('gx.matsc'), JSON.stringify(r)); return r; });
  }
  function matBrand(b) { return mat.info.catalog.filter(function (x) { return x.b === b; })[0]; }
  function matNorm(s) { return String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
  function matQty(l) { var n = l.qty, one = Number(n) === 1; return n === '' || n == null ? '' : n + (l.opts && /^Caja/.test(l.opts.Formato) ? (one ? ' caja' : ' cajas') : (one ? ' ud.' : ' uds.')); }
  function matRender() {
    var s = mat.sent, n = mat.lines.length, h = '';
    if (s) {
      h = '<div class="card center"><div class="ok" aria-hidden="true">' + icon('check', 40) + '</div><h1>Solicitud enviada</h1><p class="muted">Pedido ' + esc(s.id) + ', con ' + s.n + (s.n === 1 ? ' artículo.' : ' artículos.') + '</p>'
        + (s.mailed.director && s.mailed.rider ? '<p class="note">Te hemos mandado una copia a ' + esc(s.email) + ' y otra a José María.</p>' : '<p class="warn">El pedido está guardado, pero ' + (s.mailed.director ? 'tu copia no ha salido por correo.' : 'el correo a José María no ha salido.') + '</p><button type="button" class="btn" id="mRetry">Reintentar el correo</button>')
        + '<button type="button" class="btn primary" id="mAgain">Hacer otro pedido</button></div>';
      $('matBody').innerHTML = h; $('mAgain').onclick = function () { mat.sent = null; matRender(); window.scrollTo(0, 0); };
      if ($('mRetry')) $('mRetry').onclick = function () { matPost(s.body); };
      return;
    }
    // Con artículos en el pedido: '' = ¿otro o terminar? · 'add' = eligiendo artículo · 'end' = entrega y envío (solo aquí se puede enviar)
    var step = n ? mat.step : 'add';
    if (step === 'add') h = '<div class="card">' + (n ? '<h1>Añadir otro artículo</h1>' : '') + '<p class="muted small">' + (n ? 'Se suma a tu pedido. Lo envías todo junto al terminar.' : 'Añade todos los artículos que necesites, de las marcas que quieras. Se envían juntos, en un solo pedido.') + '</p>'
      + '<label for="mBrand">Marca</label><select id="mBrand"><option value="">Elige la marca…</option>' + mat.info.catalog.map(function (b) { return '<option>' + esc(b.b) + '</option>'; }).join('') + '</select><div id="mItem"></div></div>';
    if (n) {
      h += '<div class="card"><div class="dhead"><b>Tu pedido</b><span>' + n + (n === 1 ? ' artículo' : ' artículos') + '</span></div><ul class="mlist">' + mat.lines.map(function (l, i) {
        return '<li><span><small class="mbr">' + esc(l.brand) + '</small><b>' + esc(l.title) + '</b>' + (l.info ? '<small>' + esc(l.info) + '</small>' : '') + (l.note ? '<small>Nota: ' + esc(l.note) + '</small>' : '') + '</span><em>' + esc(matQty(l)) + '</em><button type="button" data-del="' + i + '" aria-label="Quitar ' + esc(l.title) + '">' + icon('close', 20) + '</button></li>';
      }).join('') + '</ul>'
        + (step === '' ? '<p class="note"><b>Todavía no se ha enviado.</b> ¿Necesitas algo más?</p>' : '')
        + (step !== 'add' ? '<button type="button" class="btn' + (step === '' ? ' primary' : '') + '" style="margin-top:16px" id="mMore">Añadir otro artículo</button>' : '')
        + (step !== 'end' ? '<button type="button" class="btn" style="margin-top:10px" id="mEnd">Terminar y enviar todo</button>' : '') + '</div>';
    }
    if (n && step === 'end') {
      h += '<div class="card" id="mEndCard"><b>¿Cómo quieres recibirlo?</b><div class="dtiles mhow" role="radiogroup" aria-label="Entrega">' + [['carrera', 'En la próxima carrera', mat.info.race ? 'La siguiente del calendario: ' + mat.info.race : 'Te lo llevamos allí'], ['casa', 'Enviar a casa', 'Rellena los datos de entrega']].map(function (o) {
          return '<button type="button" class="dtile' + (mat.how === o[0] ? ' on' : '') + '" role="radio" aria-checked="' + (mat.how === o[0]) + '" data-how="' + o[0] + '"><b>' + o[1] + '</b><small>' + esc(o[2]) + '</small></button>'; }).join('') + '</div>'
        + '<div id="mAddrBox"' + (mat.how === 'casa' ? '' : ' hidden') + '><p class="note">Rellena los datos de quien recibe este pedido. Se piden cada vez, por si la dirección cambia.</p>' + MSHIP.map(function (f) {
          var id = 'mS_' + f[0], v = mat.ship[f[0]] || '', lb = '<label for="' + id + '">' + f[1] + '</label>';
          if (f[0] === 'prov') return lb + '<select id="' + id + '" autocomplete="off"><option value="">Elige la provincia…</option>' + mat.info.prov.slice().sort(function (a, b) { return a.localeCompare(b, 'es'); }).map(function (p) { return '<option' + (p === v ? ' selected' : '') + '>' + esc(p) + '</option>'; }).join('') + '</select>';
          return lb + '<input id="' + id + '" type="text"' + (f[3] ? ' inputmode="' + f[3] + '"' : '') + ' maxlength="' + f[2] + '" autocomplete="off" value="' + esc(v) + '">'; }).join('') + '</div>'
        + '<p id="mSendErr" class="error" role="alert" hidden></p><button type="button" class="btn primary big" id="mSend" style="margin-top:16px">Enviar ' + (n === 1 ? 'pedido (1 artículo)' : 'todo (' + n + ' artículos)') + '</button></div>';
    }
    $('matBody').innerHTML = h; mat.sel = null;
    if ($('mBrand')) $('mBrand').onchange = function () { matPick(this.value); };
    if (!n) return;
    var go = function (st) { return function () { mat.step = st; matRender(); window.scrollTo(0, 0); }; };
    if ($('mMore')) $('mMore').onclick = go('add');
    if ($('mEnd')) $('mEnd').onclick = go('end');
    Array.prototype.forEach.call($('matBody').querySelectorAll('[data-del]'), function (b) { b.onclick = function () { mat.lines.splice(Number(b.dataset.del), 1); matSave(); matRender(); }; });
    Array.prototype.forEach.call($('matBody').querySelectorAll('[data-how]'), function (b) { b.onclick = function () {
      mat.how = b.dataset.how; matSave(); $('mAddrBox').hidden = mat.how !== 'casa'; $('mSendErr').hidden = true;
      Array.prototype.forEach.call($('matBody').querySelectorAll('[data-how]'), function (x) { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', String(x === b)); });
    }; });
    if (step !== 'end') return;
    MSHIP.forEach(function (f) { $('mS_' + f[0]).oninput = $('mS_' + f[0]).onchange = function () { mat.ship[f[0]] = this.value; }; });
    $('mSend').onclick = matSend;
  }
  /* Elegir artículo: lista (o buscador en Scott) y, debajo, solo lo que ese artículo necesita */
  function matPick(brand) {
    var box = $('mItem'), br = brand && matBrand(brand); mat.sel = brand ? { brand: brand } : null; if (!br) { box.innerHTML = ''; return; }
    if (br.search) {
      box.innerHTML = '<div id="mTypeBox"></div><label for="mFind">Busca el artículo</label><input id="mFind" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="Nombre o referencia" disabled><div id="mHits"><p class="muted small">Cargando el catálogo…</p></div><div id="mForm"></div>';
      matScott().then(function () { if (!$('mFind') || !mat.sel || mat.sel.brand !== brand) return; var ty = []; mat.scott.a.forEach(function (a) { if (a[3] === brand && ty.indexOf(a[4]) < 0) ty.push(a[4]); });
        $('mTypeBox').innerHTML = '<label for="mType">Tipo de artículo</label><select id="mType"><option value="">Todos</option>' + ty.map(function (t) { return '<option>' + esc(t) + '</option>'; }).join('') + '</select>';
        $('mType').onchange = function () { $('mFind').value = ''; matHits(); }; $('mFind').disabled = false; $('mFind').oninput = matHits; matHits(); }).catch(function (e) { if ($('mHits')) $('mHits').innerHTML = '<p class="warn">' + esc(e && e.server ? e.message : 'No se pudo conectar. Vuelve a elegir la marca.') + '</p>'; });
      return;
    }
    if (br.i.length === 1 && !br.other) { box.innerHTML = '<div id="mForm"></div>'; matForm(br.i[0]); return; }
    box.innerHTML = '<label for="mArt">Artículo</label><select id="mArt"><option value="">Elige el artículo…</option>' + br.i.map(function (x, i) { return '<option value="' + i + '">' + esc(x.n) + '</option>'; }).join('') + (br.other ? '<option value="o">' + esc(mat.info.other) + ' (escríbelo)</option>' : '') + '</select><div id="mForm"></div>';
    $('mArt').onchange = function () { if (this.value === '') { $('mForm').innerHTML = ''; mat.sel = { brand: brand }; } else if (this.value === 'o') matForm(null); else matForm(br.i[Number(this.value)]); };
  }
  function matHits() {
    var q = matNorm($('mFind').value).trim(), box = $('mHits'), w = q.split(/\s+/).filter(Boolean), b0 = mat.sel.brand, ty = $('mType').value, more = matBrand(b0).other ? '<button type="button" class="linkbtn" id="mNo">No lo encuentro: escribirlo a mano</button>' : ''; mat.sel = { brand: b0 }; $('mForm').innerHTML = '';
    if (q.length < 2 && !ty) box.innerHTML = '<p class="muted small">Elige el tipo de artículo o escribe su nombre o referencia.</p>';
    else {
      var all = mat.scott.a.filter(function (a) { if (!a.k) a.k = matNorm(a[1]) + ' ' + a[2].map(function (c) { return a[0] + c[0]; }).join(' '); return a[3] === b0 && (!ty || a[4] === ty) && w.every(function (x) { return a.k.indexOf(x) >= 0; }); });
      box.innerHTML = all.length ? '<div class="mhits">' + all.slice(0, 60).map(function (a) { return '<button type="button" data-c="' + a[0] + '"><b>' + esc(a[1]) + '</b><small>Ref. ' + a[0] + (a[2].length > 1 ? ', ' + a[2].length + ' colores' : '') + '</small></button>'; }).join('') + '</div>' + (all.length > 60 ? '<p class="muted small">Hay ' + all.length + ' resultados. Escribe algo más para afinar.</p>' : '') : '<p class="muted small">No hay ningún artículo con ese nombre o referencia.</p>';
    }
    box.insertAdjacentHTML('beforeend', more); if (more) $('mNo').onclick = function () { box.innerHTML = ''; matForm(null); };
    Array.prototype.forEach.call(box.querySelectorAll('[data-c]'), function (b) { b.onclick = function () { var a = mat.scott.a.filter(function (x) { return x[0] === b.dataset.c; })[0]; $('mFind').value = a[1]; box.innerHTML = ''; matForm(null, a); }; });
  }
  function matSelect(id, label, vals) { return '<label for="' + id + '">' + esc(label) + '</label><select id="' + id + '">' + (vals.length > 1 ? '<option value="">Elige…</option>' : '') + vals.map(function (v) { return '<option value="' + esc(v[0]) + '">' + esc(v[1]) + '</option>'; }).join('') + '</select>'; }
  /** it: artículo de la lista · sc: artículo de Scott · ninguno: escrito a mano */
  function matForm(it, sc) {
    var br = matBrand(mat.sel.brand), f = $('mForm'), h = '', free = !it && !sc; mat.sel = { brand: br.b, it: it, sc: sc };
    if (free) h = '<label for="mName">Artículo, con talla y color</label><input id="mName" type="text" maxlength="100" autocomplete="off"><label for="mRef">Referencia' + (br.otherRef ? '' : ' (si la sabes)') + '</label><input id="mRef" type="text" maxlength="40" autocomplete="off" autocapitalize="characters" spellcheck="false">';
    if (sc) h = '<p class="note" id="mRefTxt"></p>' + matSelect('mCol', 'Color', sc[2].map(function (c) { return [c[0], c[1] + ' (' + sc[0] + c[0] + ')']; })) + '<div id="mSizeBox"></div>';
    if (it) h = (it.ref ? '<p class="note">Referencia ' + esc(it.ref) + '</p>' : '') + (it.o || []).map(function (o, i) { return matSelect('mO' + i, o[0], o[1].map(function (v) { return [v, v]; })); }).join('')
      + (it.t || []).map(function (t, i) { return '<label for="mT' + i + '">' + esc(t[0]) + '</label>' + (it.noqty ? '<textarea id="mT' + i + '" rows="3" maxlength="300" placeholder="' + esc(t[1]) + '"></textarea>' : '<input id="mT' + i + '" type="text" maxlength="100" autocomplete="off" placeholder="' + esc(t[1]) + '">'); }).join('');
    if (!(it && it.noqty)) h += '<label for="mQty">Cantidad</label><div class="mqty"><button type="button" id="mLess" aria-label="Quitar una unidad">−</button><input id="mQty" type="text" inputmode="numeric" maxlength="3" value="1"><button type="button" id="mPlus" aria-label="Añadir una unidad">+</button></div><label for="mNote">Nota (opcional)</label><input id="mNote" type="text" maxlength="200" autocomplete="off">';
    f.innerHTML = h + '<p id="mErr" class="error" role="alert" hidden></p><button type="button" class="btn primary" id="mAdd">Añadir al pedido</button>';
    if ($('mQty')) { var step = function (d) { $('mQty').value = Math.max(1, Math.min(200, (parseInt($('mQty').value, 10) || 0) + d)); }; $('mLess').onclick = function () { step(-1); }; $('mPlus').onclick = function () { step(1); }; }
    if (sc) {
      var color = function () {
        var c = sc[2].filter(function (x) { return x[0] === $('mCol').value; })[0], many = sc[2].length > 1, ts = c ? mat.scott.s[c[2]] || [] : [];
        $('mCol').hidden = !many; f.querySelector('label[for=mCol]').hidden = !many; $('mRefTxt').textContent = (c || !many) ? 'Referencia ' + sc[0] + (c ? c[0] : '') : 'Referencia ' + sc[0] + ': elige color para completarla';
        $('mSizeBox').innerHTML = ts.length ? matSelect('mSize', 'Talla', ts.map(function (t) { return [t, t]; })) : ''; if (ts.length === 1 && ts[0] === 'UNICA') $('mSizeBox').hidden = true; else $('mSizeBox').hidden = false;
      };
      $('mCol').onchange = color; color();
    }
    $('mAdd').onclick = matAdd;
  }
  function matAdd() {
    var s = mat.sel, it = s.it, sc = s.sc, l = { brand: s.brand }, info = [], bad = '', v = function (id) { return $(id) ? $(id).value.trim() : ''; }, miss = function (m, id) { if (!bad) { bad = m; if ($(id)) $(id).focus(); } };
    if (sc) {
      var c = sc[2].filter(function (x) { return x[0] === $('mCol').value; })[0]; if (!c) miss('Elige el color.', 'mCol');
      if (c) { l.ref = sc[0] + c[0]; info.push('Ref. ' + l.ref); if (c[0]) info.push(c[1]); if ($('mSize')) { l.size = v('mSize'); if (!l.size) miss('Elige la talla.', 'mSize'); else if (l.size !== 'UNICA') info.push('Talla ' + l.size); } }
      l.title = sc[1];
    } else if (it) {
      l.item = it.n; l.title = it.n; l.opts = {}; l.texts = {}; if (it.ref) info.push('Ref. ' + it.ref);
      (it.o || []).forEach(function (o, i) { var x = v('mO' + i); if (!x) miss('Elige: ' + o[0].toLowerCase() + '.', 'mO' + i); l.opts[o[0]] = x; info.push(o[0] + ' ' + x); });
      (it.t || []).forEach(function (t, i) { var x = v('mT' + i); if (x.length < 3) miss('Falta rellenar «' + t[0] + '».', 'mT' + i); l.texts[t[0]] = x; info.push(x); });
    } else {
      l.item = mat.info.other; l.name = l.title = v('mName'); l.ref = v('mRef');
      if (l.name.length < 3) miss('Escribe el artículo.', 'mName');
      if (matBrand(s.brand).otherRef && l.ref.replace(/\W/g, '').length < 5) miss('Escribe la referencia del artículo.', 'mRef');
      if (l.ref) info.push('Ref. ' + l.ref);
    }
    if (it && it.noqty) l.qty = ''; else { l.qty = /^\d+$/.test(v('mQty')) ? Number(v('mQty')) : 0; if (l.qty < 1 || l.qty > 200) miss('Revisa la cantidad.', 'mQty'); l.note = v('mNote'); }
    if (!bad && mat.lines.length >= 30) bad = 'Has llegado a 30 artículos. Envía este pedido y haz otro.';
    $('mErr').textContent = bad; $('mErr').hidden = !bad; if (bad) return;
    l.info = info.join(', '); mat.lines.push(l); mat.step = ''; matSave(); matRender(); window.scrollTo(0, 0); toast('Añadido: ' + l.title);
  }
  /** Primer dato de envío que falta o está mal: [campo, aviso] (el servidor hace la misma comprobación) */
  function matShipBad() {
    var v = function (k) { return (mat.ship[k] || '').trim(); }, P = mat.info.prov, cp = v('cp');
    if (v('name').length < 2) return ['name', 'Falta el nombre.'];
    if (v('last').length < 2) return ['last', 'Faltan los apellidos.'];
    if (!/^[6-9]\d{8}$/.test(v('tel').replace(/[\s.()-]/g, '').replace(/^(\+|00)34/, ''))) return ['tel', 'El teléfono debe tener 9 cifras.'];
    if (v('addr').length < 5 || !/\d|s\/n/i.test(v('addr'))) return ['addr', 'Escribe la calle y el número (o s/n).'];
    if (!/^(0[1-9]|[1-4]\d|5[0-2])\d{3}$/.test(cp)) return ['cp', 'El código postal debe tener 5 cifras.'];
    if (v('city').length < 2) return ['city', 'Falta la población.'];
    if (!v('prov')) return ['prov', 'Elige la provincia.'];
    if (P[Number(cp.slice(0, 2)) - 1] !== v('prov')) return ['cp', 'El código postal ' + cp + ' es de ' + P[Number(cp.slice(0, 2)) - 1] + ', no de ' + v('prov') + '. Revisa los dos.'];
    return null;
  }
  function matSend() {
    var err = function (m) { $('mSendErr').textContent = m; $('mSendErr').hidden = !m; };
    if (mat.sel && $('mAdd')) { err('Tienes un artículo sin añadir. Pulsa «Añadir al pedido» o deja la marca en blanco.'); return; }
    if (!mat.how) { err('Elige cómo quieres recibirlo.'); return; }
    var ship = null, bad = mat.how === 'casa' ? matShipBad() : null; if (bad) { err(bad[1]); $('mS_' + bad[0]).focus(); return; }
    if (mat.how === 'casa') { ship = {}; MSHIP.forEach(function (f) { ship[f[0]] = (mat.ship[f[0]] || '').trim(); }); }
    err('');
    var b = { action: 'materialSubmit', how: mat.how, ship: ship, lines: mat.lines.map(function (l) { return { brand: l.brand, item: l.item, name: l.name, ref: l.ref, size: l.size, opts: l.opts, texts: l.texts, qty: l.qty, note: l.note }; }) }, sig = matHash(JSON.stringify(b));
    if (!mat.cid || mat.sig !== sig) { mat.cid = uuid(); mat.sig = sig; matSave(); } // mismo pedido reintentado = mismo envío: el servidor no lo duplica
    b.clientId = mat.cid; matPost(b);
  }
  function matPost(b) {
    var tk = state.team.t; busy(true, 'Enviando la solicitud…');
    api(b).then(function (r) {
      busy(false); if (!state.team || state.team.t !== tk) return;
      if (!r || !r.ok) { matFail((r && r.error) || 'No se pudo enviar'); return; }
      mat.sent = { id: r.id, n: b.lines.length, mailed: r.mailed, email: r.email, body: b }; mat.lines = []; mat.step = ''; mat.how = ''; mat.ship = {}; mat.cid = ''; mat.sig = ''; matSave(); matRender(); window.scrollTo(0, 0);
    }).catch(function (e) { busy(false); if (state.team && state.team.t === tk) matFail(e && e.server ? e.message : 'No se pudo conectar. Tu pedido sigue aquí: vuelve a pulsar «Enviar» cuando tengas cobertura.'); });
  }
  function matFail(m) { if ($('mSendErr')) { $('mSendErr').textContent = m; $('mSendErr').hidden = false; } else toast(m); }

  /* ---------- eventos ---------- */
  $('loginBtn').addEventListener('click', function () { var pw = $('password').value.trim(); if (!pw) { $('loginError').textContent = 'Escribe la clave'; $('loginError').hidden = false; return; } $('loginError').hidden = true; doLogin(pw, $('remember').checked, false); });
  $('password').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('loginBtn').click(); });
  $('logout').addEventListener('click', function () { var tk = state.team && state.team.t, gp = null; try { gp = JSON.parse(lsGet('gx.push' + (CFG.env ? '.' + CFG.env : '')) || 'null'); } catch (e) {} if (gp) { try { localStorage.removeItem('gx.push' + (CFG.env ? '.' + CFG.env : '')); } catch (e) {} } if (tk) (gp ? apiRaw(Object.assign({ action: 'pushOff', id: gp.id, key: gp.key, teamSession: tk }, CFG.env ? { env: CFG.env } : {})).catch(function () {}) : Promise.resolve()).then(function () { return api({ action: 'teamLogout', teamSession: tk }); }).catch(function () {}); leave(false); $('password').value = ''; $('teamEmail').value = lsGet('gx.email') || ''; });
  $('teamLoginBtn').addEventListener('click', function () { if (state.resetting) resetSave(); else teamLogin(); });
  $('resetBtn').addEventListener('click', resetRequest);
  ['teamEmail', 'teamPin', 'resetPin2'].forEach(function (i) { $(i).addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); $('teamLoginBtn').click(); } }); });
  $('tabUpload').addEventListener('click', function () { // tras enviar, la pestaña abre un gasto nuevo (antes volvía a salir el ya enviado, y era fácil mandarlo dos veces)
    if (!state.sent) show('formView'); else if ($('fixSendBtn') && !$('fixSendBtn').hidden) show('doneView'); else resetForAnother();
  });
  $('tabMine').addEventListener('click', openMine);
  $('tabMat').addEventListener('click', openMat);
  $('tabCar').addEventListener('click', openCar);
  $('tabDocs').addEventListener('click', function () { show('docsView'); openDocs(); });
  $('minePerson').addEventListener('change', onMinePersonChange);
  $('mineBtn').addEventListener('click', function () { loadMine(); });
  $('minePin').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); loadMine(); } });
  $('pin').addEventListener('change', verifyPin); $('pin').addEventListener('input', updateStep2);
  $('person').addEventListener('change', onPersonChange);
  $('aiCard').addEventListener('click', aiCardClick);
  ['date', 'amount', 'supplier', 'nif', 'docNumber'].forEach(function (i) { $(i).addEventListener('input', function () { aiTouch(i); }); }); // marcar como «tocado a mano»
  $('date').addEventListener('change', function () { aiTouch('date'); }); $('docType').addEventListener('change', function () { aiTouch('docType'); }); $('inClub').addEventListener('change', function () { aiTouch('inClub'); }); $('concept').addEventListener('change', function () { aiTouch('concept'); onConceptUser(); });
  var supTimer = null; $('supplier').addEventListener('input', function () { clearTimeout(supTimer); supTimer = setTimeout(suggestConcept, 300); }); // concepto sugerido por el proveedor
  // pasos: marca de completado y resumen en cada cambio; cabecera que pliega/despliega; «Hecho, plegar»; «Cambiar» de la tarjeta de revisión
  $('expenseForm').addEventListener('input', updateSteps); $('expenseForm').addEventListener('change', updateSteps);
  ['input', 'change', 'click'].forEach(function (ev) { $('expenseForm').addEventListener(ev, draftSoon); });
  document.addEventListener('visibilitychange', function () { if (document.hidden) draftSave(); }); window.addEventListener('pagehide', draftSave);
  $('draftDrop').addEventListener('click', function () { if (window.confirm('¿Borrar lo que habías rellenado, con sus fotos?')) resetForAnother(); });
  $('expenseForm').addEventListener('click', function (ev) {
    var t = ev.target, head = t.closest ? t.closest('.step') : null, cl = t.closest ? t.closest('.sdone') : null, rb = t.closest ? t.closest('.rbtn') : null;
    if (head) { var n = Number(head.parentNode.dataset.step); setCollapsed(n, !isCollapsed(n)); return; }
    if (cl) { setCollapsed(Number(cl.dataset.close), true); $('reviewCard').scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    if (rb) { var s = rb.dataset.step; openStep(s === 'more' ? 'more' : Number(s), rb.dataset.focus); }
  });
  $('expenseForm').addEventListener('keydown', function (ev) { var head = ev.target.closest ? ev.target.closest('.step') : null; if (head && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); var n = Number(head.parentNode.dataset.step); setCollapsed(n, !isCollapsed(n)); } });
  // cola: chip de la cabecera y botones por gasto
  $('queueChip').addEventListener('click', function () { state.qOpen = !state.qOpen; $('queueBanner').hidden = !state.qOpen; this.setAttribute('aria-expanded', state.qOpen ? 'true' : 'false'); if (state.qOpen) renderQueue(); });
  $('queueList').addEventListener('click', function (ev) {
    var b = ev.target.closest ? ev.target.closest('button[data-act]') : null, li = b && b.closest('li'); if (!b || !li) return;
    var id = li.dataset.id;
    if (b.dataset.act === 'retry') { if (!navigator.onLine) toast('Aún no hay cobertura'); state.offline = false; retryFailed('', false, id); }
    else if (b.dataset.act === 'force') forceQueued(id);
    else if (b.dataset.act === 'discard') { if (window.confirm('¿Descartar este gasto de la cola? Se perderá, con sus fotos.')) discardQueued(id); }
  });
  $('updateBtn').addEventListener('click', function () { location.reload(); });
  ['mb21', 'mb10', 'mb4', 'mb0', 'mc21', 'mc10', 'mc4'].forEach(function (i) { $(i).addEventListener('input', function () { aiTouch('iva'); }); });
  ['mb21', 'mb10', 'mb4', 'mb0'].forEach(function (i) { $(i).addEventListener('input', updateMulti); }); ['mc21', 'mc10', 'mc4'].forEach(function (i) { $(i).addEventListener('input', function () { $(i).dataset.manual = $(i).value.trim() ? '1' : ''; updateMulti(); }); });
  $('docType').addEventListener('change', updateDoc); $('nif').addEventListener('input', updateNif); $('amount').addEventListener('input', updateIva); $('ivaRate').addEventListener('change', onIvaChange); $('event').addEventListener('change', function () { state.eventManual = true; updateEventHint(); updateStep2(); }); $('irpfRate').addEventListener('change', updateIva); $('irpfOther').addEventListener('input', updateIva); $('concept').addEventListener('change', onConceptChange); $('person').addEventListener('change', updateIva);
  $('amount').addEventListener('blur', function () { var a = parseAmount(this.value); if (!isNaN(a) && a > 0) this.value = a.toFixed(2).replace('.', ','); updateIva(); updateSteps(); });
  $('btnCamera').addEventListener('click', function () { $('fileCamera').click(); });
  $('btnGallery').addEventListener('click', function () { $('fileGallery').click(); });
  $('fileCamera').addEventListener('change', function () { addFiles(this.files); this.value = ''; });
  $('fileGallery').addEventListener('change', function () { addFiles(this.files); this.value = ''; });
  $('expenseForm').addEventListener('submit', submit);
  $('againBtn').addEventListener('click', resetForAnother); if ($('fixSendBtn')) $('fixSendBtn').addEventListener('click', fixSend); // puede faltar si el móvil aún tiene la página anterior guardada
  $('queueRetry').addEventListener('click', function () { if (!navigator.onLine) toast('Aún no hay cobertura'); state.offline = false; retryFailed(''); });
  window.addEventListener('online', function () { state.offline = false; flushQueue(); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) flushQueue(); });
  setInterval(function () { flushQueue(); if (state.password || state.team) renderQueue(); }, 60000); // el panel de la cola actualiza el «próximo intento en…»

  /* ---------- versión nueva de la app (service worker) ---------- */
  function formDirty() { // formulario a medias: hay algo escrito o adjuntado
    return !!(!$('matView').hidden || state.files.length || $('amount').value.trim() || $('date').value || $('concept').value || $('ivaRate').value || $('docType').value || $('supplier').value.trim() || $('docNumber').value.trim() || $('notes').value.trim());
  }
  function swUpdateReady() { // si no hay nada a medias se recarga sola; si hay un envío en curso o un formulario empezado, el aviso se queda hasta que la persona pulse
    if (state.updateShown) return; state.updateShown = true;
    var idle = !state.uploading && !state.submitting && !state.sending && !formDirty() && $('cropView').hidden && $('busy').hidden;
    if (idle && !MOCK) { location.reload(); return; }
    $('updateBar').hidden = false;
  }
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    var swHad = !!navigator.serviceWorker.controller; // sin controlador previo es la primera instalación, no una actualización
    navigator.serviceWorker.register('sw.js').then(function (reg) {
      if (reg.waiting && swHad) swUpdateReady();
      reg.addEventListener('updatefound', function () { var nw = reg.installing; if (!nw) return; nw.addEventListener('statechange', function () { if (nw.state === 'installed' && swHad) swUpdateReady(); }); });
    }).catch(function () {});
    navigator.serviceWorker.addEventListener('message', function (e) { if (e.data === 'tareas' && state.team && $('loginView').hidden) carTar(); });
    navigator.serviceWorker.addEventListener('controllerchange', function () { if (swHad) swUpdateReady(); });
  }

  /* ---------- demostración (?mock=1): su código y sus datos están en app-demo.js y solo se descargan entonces ---------- */
  var demo = MOCK ? new Promise(function (ok, mal) {
    var s = document.createElement('script'); s.src = 'app-demo.js?v=61'; s.onload = function () { ok(window.DEMO_APP({ ai: ai, docTypes: docTypes, done: done, esc: esc, mine: mine, netError: netError, state: state, submit: submit, todayISO: todayISO })); }; s.onerror = function () { mal(new Error('No se pudo abrir la demostración')); }; document.head.appendChild(s);
  }) : null;

  /* ---------- arranque ---------- */
  var pw = savedPassword(), ts = readTs();
  if (!ts) try { ['gx.ts', cacheKey('gx.docs'), cacheKey('gx.mine'), cacheKey('gx.mat'), cacheKey('gx.matd'), cacheKey('gx.carr'), cacheKey('gx.carl'), cacheKey('gx.rank')].forEach(function (k) { localStorage.removeItem(k); }); } catch (e) {} // sesión caducada: fuera también lo que se guardó con ella
  draftPurge();
  show('loginView'); $('teamEmail').value = lsGet('gx.email') || '';
  if (MOCK) { demo.then(function (d) { d.mockAiPresets(); }).catch(function () {}); if (/[?&]offline=1/.test(location.search)) window.__mockOffline = true; } // &offline=1: el servidor simulado falla por red (para probar la cola)
  if (MOCK) { $('loginError').textContent = 'MODO DEMO: cualquier correo y PIN 123456 (código 111111), o la clave "demo". No se guarda nada real.'; $('loginError').hidden = false; }
  if (ts) {
    state.team = ts; var tcfg = null; try { tcfg = JSON.parse(lsGet('gx.cfg') || 'null'); } catch (e) {}
    if (tcfg) { // v51: con sesión y listas guardadas se entra al momento; el servidor lo confirma en segundo plano
      startSession('', tcfg, !navigator.onLine);
      if (!navigator.onLine) toast('Sin cobertura: puedes registrar gastos, se enviarán después.'); else checkTeam(ts.t);
    } else { busy(true, 'Entrando…'); api({ action: 'teamMe' }).then(function (r) { busy(false); if (r && r.ok) startTeam(r, !!lsGet('gx.ts')); else if (!(r && r.sessionError)) teamLost(r && r.error); })
      .catch(function () { busy(false); loginErr('No se pudo conectar. Revisa la cobertura.'); }); }
  } else if (pw) {
    var cfg = null; try { cfg = JSON.parse(lsGet('gx.cfg') || 'null'); } catch (e) {}
    if (!navigator.onLine && cfg) { startSession(pw, cfg, true); toast('Sin cobertura: puedes registrar gastos, se enviarán después.'); }
    else doLogin(pw, !!lsGet('gx.pw'), true);
  }
})();
