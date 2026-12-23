/* Pantalla de administración · Gastos SCOTT-ISB 2027.
   La clave se comprueba en el servidor (Apps Script); aquí no hay claves ni datos. Con ?mock=1 funciona con datos de ejemplo. */
(function () {
  'use strict';
  var CFG = window.CONFIG || {}, MOCK = /[?&]mock=1/.test(location.search);
  var $ = function (id) { return document.getElementById(id); };
  var state = { key: '', rep: null, tab: 'pan', sinfo: null, lgEmail: '', idle: null, idleWarn: null, hist: null, hshown: 50, fopen: {}, rf: null, hf: null, fixFrom: null, ctlMsg: '',
    /* escritorio: sel = ids marcados en la tabla, hsort = orden del histórico, frow = fila enfocada, wide = pantalla ≥ 1100 px, refreshing = refresco en segundo plano, defer = pestañas con re-render pospuesto (el usuario está escribiendo), viewer = justificante abierto */
    sel: {}, hsort: { k: 'date', d: -1 }, frow: '', wide: false, refreshing: false, again: false, defer: {}, chartsAll: false, viewer: null };
  state.rf = newF(); state.hf = newF();
  var MQ = window.matchMedia ? window.matchMedia('(min-width:1100px)') : null;
  state.wide = !!(MQ && MQ.matches);
  var PAGE = 50;
  /** Servidor con las funciones de la versión 38 (presupuesto, miniaturas, reconstrucción, segundo correo). */
  function v38() { return !!(state.rep && Number(state.rep.version) >= 38); }
  var NO38 = '<p class="muted small" style="margin:0">Disponible al desplegar la versión 38 del servidor</p>';
  var ICO_DOC = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M6 2h8l5 5v15H6z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M14 2v5h5M9 13h6M9 17h6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
  var QUARTERS = ['2026-T4', '2027-T1', '2027-T2', '2027-T3', '2027-T4', '2028-T1'];
  var IDLE_MS = 20 * 60 * 1000, IDLE_WARN_MS = IDLE_MS - 60 * 1000;
  var KEY_GONE = 'La sesión ha caducado o se ha cerrado: vuelve a entrar';
  /** Errores del servidor que significan «ya no tienes acceso con lo que traes»: sesión caducada o clave mala. */
  function authErr(e) { return e === 'Sesión caducada' || e === 'Clave incorrecta' || e === 'Clave de administración incorrecta'; }

  /** Escapa texto para meterlo en HTML o dentro de atributos (value="...", data-*="..."). */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  /** Importe escrito a mano -> número. «1.500» = 1500; «1.500,25» = 1500,25; «12,5» = 12,5; «1.5» = 1,5. Vacío = 0; no válido = NaN. */
  function num(v) {
    v = String(v == null ? '' : v).trim().replace(/[\s€]/g, ''); if (!v) return 0;
    var neg = /^[-−]/.test(v); v = v.replace(/^[-−+]/, '');
    var c = v.lastIndexOf(','), d = v.lastIndexOf('.');
    if (c > -1 && d > -1) v = c > d ? v.replace(/\./g, '').replace(',', '.') : v.replace(/,/g, '');
    else if (c > -1) v = (v.match(/,/g).length > 1 && /^[1-9]\d{0,2}(,\d{3})+$/.test(v)) ? v.replace(/,/g, '') : v.replace(',', '.');
    else if (d > -1 && /^[1-9]\d{0,2}(\.\d{3})+$/.test(v)) v = v.replace(/\./g, '');
    if (!/^(\d+\.?\d*|\.\d+)$/.test(v)) return NaN;
    return neg ? -Number(v) : Number(v);
  }
  function fmtS(n) { n = Number(n) || 0; return (n > 0 ? '+' : '') + fmt(n); }
  /** «2027-01-20» o «2027-01-20 10:15» -> «20/01/2027» (con withTime, «20/01/2027 10:15»). Si no es ISO, devuelve el texto tal cual. */
  function dmy(s, withTime) {
    s = String(s || ''); var m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}:\d{2}))?/.exec(s);
    if (!m) return s;
    return m[3] + '/' + m[2] + '/' + m[1] + (withTime && m[4] ? ' ' + m[4] : '');
  }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
  /** 5043.26 -> «5.043,26». A mano: toLocaleString('es-ES') no pone el punto de los miles en las cifras de cuatro dígitos. */
  function miles(t) { return String(t).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
  function fmt(n) { var p = Number(n || 0).toFixed(2).split('.'); return miles(p[0]) + (p.length > 1 ? ',' + p[1] : ''); }
  /** Etiquetas de los gráficos: sin decimales por encima de 1000 €. */
  function fmtK(n) { n = Number(n) || 0; return Math.abs(n) > 1000 ? miles(Math.round(n)) : fmt(n); }
  function r2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
  function trunc(s, n) { s = String(s == null ? '' : s); return s.length > n ? s.slice(0, n - 1) + '…' : s; }
  /** Clave de comparación de partidas: mayúsculas, sin acentos ni espacios dobles. */
  function normKey(s) { s = String(s == null ? '' : s); try { s = s.normalize('NFD').replace(/[̀-ͯ]/g, ''); } catch (e) {} return s.toUpperCase().replace(/\s+/g, ' ').trim(); }
  /** Id de Drive de una URL de justificante (para la caché de miniaturas). */
  function driveId(u) { var m = /\/d\/([A-Za-z0-9_-]{6,})/.exec(u) || /[?&]id=([A-Za-z0-9_-]{6,})/.exec(u); return m ? m[1] : String(u).replace(/[^A-Za-z0-9_-]/g, '').slice(-48); }
  /** Aviso breve. opt: {ms, action (texto del botón), onAction}. */
  function toast(m, opt) {
    var t = $('toast'); opt = opt || {};
    t.textContent = ''; var sp = document.createElement('span'); sp.textContent = m; t.appendChild(sp);
    if (opt.action && opt.onAction) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'abtn link tbtn'; b.textContent = opt.action;
      b.addEventListener('click', function () { clearTimeout(toast._t); t.hidden = true; opt.onAction(); });
      t.appendChild(b);
    }
    t.hidden = false; clearTimeout(toast._t); toast._t = setTimeout(function () { t.hidden = true; }, opt.ms || 5000);
  }
  function busy(on, txt) { $('busy').hidden = !on; if (txt) $('busyText').textContent = txt; }
  function today() { return new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10); }
  function files(s) { return String(s || '').split('\n').filter(function (u) { return /^https:\/\/drive\.google\.com\//.test(u); }); }

  /* ---------- API ---------- */
  function api(body) {
    if (MOCK) return mockApi(body);
    if (state.key && !body.adminSession) body.adminSession = state.key; /* v41: testigo de sesión; la clave nunca se guarda ni se envía con cada petición */
    if (CFG.env) body.env = CFG.env;
    /* Fallo de red -> «Sin conexión» (offline:true). Respuesta que no es JSON o con código de error -> «El servidor ha respondido con un error (código N)». */
    var srvFail = function (status) { return { ok: false, error: 'El servidor ha respondido con un error (código ' + (status || '?') + ')' }; };
    var netFail = function () { return { ok: false, error: 'Sin conexión con el servidor. Inténtalo de nuevo.', offline: true }; };
    return fetch(CFG.backendUrl, { method: 'POST', body: JSON.stringify(body), redirect: 'follow' })
      .then(function (r) {
        return r.text().then(function (t) {
          var j = null; try { j = JSON.parse(t); } catch (e) { j = null; }
          if (j && typeof j === 'object' && (r.ok || j.error)) return j;
          return srvFail(r.status);
        }, function () { return srvFail(r.status); });
      }, netFail)
      .catch(netFail);
  }

  /* ---------- sesión ---------- */
  function touch() {
    if (!state.key) return;
    clearTimeout(state.idle); clearTimeout(state.idleWarn);
    state.idleWarn = setTimeout(function () { toast('La sesión se cerrará en 1 minuto por inactividad'); }, IDLE_WARN_MS);
    state.idle = setTimeout(function () { logout('Sesión cerrada por inactividad.', true); }, IDLE_MS);
  }
  /* Cualquier actividad real (toque, tecla, scroll) reinicia el temporizador, como mucho una vez por segundo. */
  var lastActive = 0;
  function userActive() { var n = Date.now(); if (!state.key || n - lastActive < 1000) return; lastActive = n; touch(); }
  ['pointerdown', 'keydown', 'scroll'].forEach(function (ev) { document.addEventListener(ev, userActive, true); });
  /** keepRemembered = cierre por inactividad: se conserva la clave «recordada en este dispositivo» (localStorage); solo se olvida la de la sesión. */
  function logout(msg, keepRemembered) {
    clearTimeout(state.idle); clearTimeout(state.idleWarn);
    if (state.key && !keepRemembered && !MOCK) api({ action: 'adminLogout', adminSession: state.key }); /* el servidor borra la sesión */
    state.sinfo = null; try { sessionStorage.removeItem('ga.si'); if (!keepRemembered) localStorage.removeItem('ga.si'); } catch (e) {}
    clearTimeout(state.preT); dropRep(); state.doc = null; state.acc = null;
    state.key = ''; state.rep = null; state.hist = null; state.histOld = null; state.bj = null; state.fac = null; state.facLoading = null; state.rf = newF(); state.hf = newF(); state.sel = {}; state.frow = ''; state.defer = {}; closeFix(); closeViewer();
    try { sessionStorage.removeItem('ga.s'); if (!keepRemembered) localStorage.removeItem('ga.s'); } catch (e) {}
    var aik = $('aiKey'); if (aik) aik.value = '';
    $('appView').hidden = true; $('tabs').hidden = true; $('logout').hidden = true; $('loginView').hidden = false; document.dispatchEvent(new CustomEvent('admin:salida')); $('key').value = ''; $('lgCode').value = ''; lgStep(false); paintDataState();
    if (msg) { $('loginError').textContent = msg; $('loginError').hidden = false; }
  }
  /* v52: el último informe se guarda en el dispositivo, en el mismo sitio que la sesión (solo dura la pestaña, o los 7 días si se eligió «Recordar»), para dibujar el panel al instante. «Salir» y la sesión caducada lo borran. */
  var REPK = 'ga.rep' + (CFG.env ? '.' + CFG.env : ''); // la web de pruebas comparte dirección con la real: cada una guarda lo suyo
  function saveRep() {
    if (MOCK || !state.key || !state.rep) return;
    try { var st = sessionStorage.getItem('ga.s') === state.key ? sessionStorage : (localStorage.getItem('ga.s') === state.key ? localStorage : null); if (st) st.setItem(REPK, JSON.stringify({ at: Date.now(), rep: state.rep })); } catch (e) {}
  }
  function savedRep(local) {
    try { var o = JSON.parse((local ? localStorage : sessionStorage).getItem(REPK) || 'null'); if (o && o.rep && o.rep.ok && Date.now() - o.at < 7 * 86400000) return o.rep; } catch (e) {}
    dropRep(); return null;
  }
  function dropRep() { try { sessionStorage.removeItem(REPK); localStorage.removeItem(REPK); } catch (e) {} }
  function showApp() { $('loginView').hidden = true; $('appView').hidden = false; $('tabs').hidden = false; $('logout').hidden = false; $('loginError').hidden = true; }
  /** Entrada con sesión y datos guardados: se ve todo al momento y el servidor lo confirma por detrás (si la sesión ya no vale, vuelve al acceso). */
  function openSaved(k, rep) {
    state.key = k; rep.cached = true; state.rep = rep; showApp(); touch(); renderAll(); refreshBg({ soft: true }); precargar();
  }
  /** Bandeja, histórico y facturas se piden por detrás, de una en una, para que sus pestañas se abran sin esperar. */
  function precargar() {
    clearTimeout(state.preT);
    state.preT = setTimeout(function () {
      var k = state.key, vale = function () { return state.key && state.key === k && !document.hidden; };
      Promise.resolve().then(function () { if (vale() && v40() && !state.bj && !state.bjLoading) return loadBj(true); })
        .then(function () { var n = state.hseq || 0; if (vale() && !state.hist) return api({ action: 'adminHistory' }).then(function (r) { if (r && r.ok && vale() && !state.hist && n === (state.hseq || 0)) { state.hist = r; if (state.tab === 'his') renderHis(); } }); })
        .then(function () { if (vale() && v48() && !state.fac) return loadFac(true); }).catch(function () {});
    }, 1200);
  }
  /** El histórico ya visto se conserva como «anterior»: al volver a la pestaña se enseña al momento mientras llega el nuevo. */
  function staleHist() { if (state.hist) state.histOld = state.hist; state.hist = null; }
  /** El servidor dice «Clave incorrecta» con una clave que antes valía: se olvida y se vuelve al acceso con el motivo. */
  function keyGone() {
    if (!state.key) return;
    logout(KEY_GONE);
  }
  function login(k, remember, silent) {
    state.key = k; busy(true, 'Comprobando…');
    return api({ action: 'adminReport' }).then(function (res) {
      busy(false);
      if (!res || !res.ok) {
        state.key = '';
        var err = (res && res.error) || 'Sesión caducada', m;
        if (res && res.offline) m = 'Sin conexión: la sesión se mantiene. Inténtalo de nuevo.';
        else if (authErr(err)) { dropRep(); try { sessionStorage.removeItem('ga.s'); localStorage.removeItem('ga.s'); sessionStorage.removeItem('ga.si'); localStorage.removeItem('ga.si'); } catch (e) {} m = silent ? 'La sesión ha caducado: vuelve a entrar.' : KEY_GONE; }
        else m = 'No se pudo entrar: ' + err;
        $('loginError').textContent = m; $('loginError').hidden = false; return false;
      }
      try { (remember ? localStorage : sessionStorage).setItem('ga.s', k); } catch (e) {}
      state.rep = res; showApp(); saveRep();
      touch(); renderAll(); paintDataState(); precargar(); return true;
    });
  }
  /** Vuelve a pedir el informe CON la pantalla bloqueada. v51: solo donde ver un momento los datos viejos puede llevar a un error de dinero o de impuestos:
   *  liquidar y deshacer una liquidación, cerrar o reabrir trimestre, pagos de impuestos, saldo de IVA y facturas emitidas. Lo demás usa refreshBg(). */
  function reload(msg, opt) {
    busy(true, 'Actualizando…'); state.hist = null; state.histOld = null; state.hseq = (state.hseq || 0) + 1; /* cambio de dinero: el histórico anterior no se enseña */ state.rseq = (state.rseq || 0) + 1; /* lo que estuviera en camino en segundo plano ya no se aplica */
    return api({ action: 'adminReport', fresh: true }).then(function (res) { busy(false); if (res && res.ok) { state.rep = res; saveRep(); renderAll(); paintDataState(); precargar(); if (msg) toast(msg, opt); } else toast(srvErr(res, 'No se pudo actualizar')); });
  }
  /** Refresco en segundo plano (sin pantalla bloqueada), tras un cambio ya aplicado en local. Si se pide otro mientras tanto, la respuesta en camino se descarta
   *  (es anterior al último cambio) y se pide de nuevo. o: {full: releer todo de las hojas, soft: vale el informe ya preparado por el servidor, msg: aviso al terminar}. */
  function refreshBg(o) {
    if (!state.key) return;
    o = o || {};
    if (state.refreshing) { var w = state.again || {}; state.again = { full: !!(w.full || o.full), msg: o.msg || w.msg || '' }; return; }
    state.refreshing = true; paintDataState();
    var seq = state.rseq || 0, body = o.soft ? { action: 'adminReport' } : { action: 'adminReport', fresh: true }; if (o.full) body.full = true;
    var lim = new Promise(function (ok) { setTimeout(function () { ok({ ok: false, error: 'El servidor tarda demasiado en responder' }); }, 60000); }); /* que un refresco colgado no bloquee los siguientes */
    Promise.race([api(body), lim]).then(function (res) {
      state.refreshing = false;
      if (!state.key) { state.again = null; return; }
      var next = state.again; state.again = null;
      if (res && authErr(res.error)) { srvErr(res); return; }
      if (next) { refreshBg({ full: !!(next.full || o.full), msg: next.msg || o.msg || '' }); return; }
      if (seq !== (state.rseq || 0)) { paintDataState(); return; } /* una recarga con pantalla bloqueada es más nueva */
      if (res && res.ok) {
        state.rep = res; saveRep(); if (state.tab !== 'his') staleHist(); else if (state.hist) refreshHist();
        renderSmart(); if (o.msg) toast(o.msg);
        if (state.bj && res.inbox && typeof res.inbox.pending === 'number' && res.inbox.pending !== state.bj.pending.length) loadBj(true); /* ha llegado (o se ha resuelto) algo en la bandeja */
      } else toast(o.msg ? srvErr(res, 'No se pudo actualizar') : 'No se han podido actualizar los datos de la pantalla. Pulsa «Actualizar» en un momento.');
      paintDataState();
    });
  }
  /** Histórico a la vista: se vuelve a pedir sin borrar lo que hay en pantalla. */
  function refreshHist() {
    var n = state.hseq = (state.hseq || 0) + 1;
    api({ action: 'adminHistory' }).then(function (res) {
      if (n !== state.hseq || !state.key) return; /* hay una petición más nueva */
      if (!res || !res.ok) { state.histStale = true; if (state.tab === 'his') toast('El histórico puede no estar al día: no se ha podido actualizar.'); return; }
      state.hist = res; state.histStale = false; if (state.tab === 'his') drawHis();
    });
  }
  /** Quita un gasto de los datos ya cargados (anulado o corregido) para no esperar al servidor. */
  function applyVoidLocal(id, why) {
    var r = state.rep; if (!r) return;
    r.porRevisar = (r.porRevisar || []).filter(function (x) { return x.id !== id; });
    r.pending = (r.pending || []).filter(function (p) {
      var it = p.items.filter(function (i) { return i.id === id; })[0]; if (!it) return true;
      p.items = p.items.filter(function (i) { return i.id !== id; }); p.count = p.items.length; p.total = r2(p.total - (it.net != null ? Number(it.net) || 0 : Number(it.amount) || 0));
      return p.items.length > 0;
    });
    if (state.hist) state.hist.items.forEach(function (x) { if (x.id === id) { x.status = 'Anulado'; x.voidNote = why || ''; } });
    delete state.sel[id];
    if (state.viewer && state.viewer.id === id) closeViewer();
    renderRev(); if (!state.wide) renderLiq();
    if (state.tab === 'his' && state.hist) drawHis();
  }
  /** Quita del Panel un movimiento del banco recién marcado. */
  function applyCqLocal(apunte) {
    var C = state.rep && state.rep.cuadre;
    ((C && C.items) || []).forEach(function (x) { if (x.k !== 'banco' || !x.list) return; x.list = x.list.filter(function (l) { return Number(l.apunte) !== Number(apunte); }); x.n = x.list.length; if (!x.n) x.st = 'ok'; x.sub = x.n ? x.n + ' por confirmar' : 'todos los movimientos están cruzados'; });
    renderPan();
  }
  /** ¿Hay un campo de texto con el foco dentro de la pestaña? (entonces no se vuelve a dibujar: se perdería lo escrito). */
  function editingIn(tabId) { var a = document.activeElement, box = $(tabId); return !!(a && box && box.contains(a) && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && ['checkbox', 'radio', 'button', 'file'].indexOf(a.type) < 0))); }
  var RENDER = { pan: function () { renderPan(); }, bj: function () { renderBj(); }, rev: function () { renderRev(); }, liq: function () { if (!state.wide) renderLiq(); }, imp: renderImp, mas: renderMas };
  /** Vuelve a dibujar todo salvo las pestañas donde el usuario está escribiendo: esas se posponen hasta que el campo pierda el foco o se cambie de pestaña. */
  function renderSmart() {
    Object.keys(RENDER).forEach(function (t) { if (editingIn('tab-' + t)) state.defer[t] = true; else { state.defer[t] = false; RENDER[t](); } });
    if (state.tab === 'his' && state.hist) drawHis();
    try { document.dispatchEvent(new CustomEvent('admin:data')); } catch (e) {}
  }
  /** force = al cambiar de pestaña: se dibuja lo pospuesto aunque el campo aún tenga el foco (la pestaña deja de verse). */
  function flushDeferred(force) { if (!state.rep) return; Object.keys(state.defer).forEach(function (t) { if (state.defer[t] && (force || !editingIn('tab-' + t))) { state.defer[t] = false; RENDER[t](); } }); }
  document.addEventListener('focusout', function () { if (state.rep) setTimeout(flushDeferred, 0); });
  /** Indicador de la cabecera: «Datos de hh:mm» (solo la hora si son de hoy) y el punto de «Actualizando…». */
  function paintDataState() {
    var el = $('dataState'); if (!el) return;
    if (!state.key || !state.rep) { el.hidden = true; return; }
    el.hidden = false;
    /* En móvil (< 600 px) el texto se oculta por CSS y queda solo el punto mientras se actualiza. */
    if (state.refreshing) { el.innerHTML = '<span class="pdot" aria-hidden="true"></span><span class="dtxt">Actualizando…</span>'; return; }
    var g = String(state.rep.generated || ''), m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/.exec(g), txt = m ? (m[1] === today() ? m[2] : dmy(g, true)) : dmy(g);
    el.innerHTML = '<span class="dtxt">' + esc((txt ? 'Datos de ' + txt : 'Datos cargados')) + '</span>';
  }
  function selectTab(t) {
    /* En pantalla ancha la liquidación vive en la columna derecha de Revisar. */
    if (t === 'liq' && state.wide) { selectTab('rev'); var rr = $('revRight'); if (rr) rr.scrollIntoView({ block: 'start' }); return; }
    flushDeferred(true);
    state.tab = t; ['pan', 'rev', 'bj', 'liq', 'his', 'imp', 'mas', 'doc', 'fac'].forEach(function (x) { var el = $('tab-' + x); if (el) el.hidden = x !== t; }); /* tab-fac solo existe en panel.html */
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (b) { b.classList.toggle('active', b.dataset.tab === t); });
    var at = document.querySelector('.tab.active'); if (at && at.scrollIntoView) try { at.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) {}
    window.scrollTo(0, 0); touch();
    if (t === 'his') loadHist();
    if (t === 'bj') loadBj();
    if (t === 'doc') loadDoc();
    if (t === 'fac') { state.facLoading = loadFac(); if (state.fac) renderFac(); }
    try { document.dispatchEvent(new CustomEvent('admin:tab', { detail: t })); } catch (e) {}
  }
  /* Cambio de ancho (375 → 1440 px o al revés): se vuelve a dibujar con la otra disposición. */
  function onWide(m) {
    var w = !!m.matches; if (w === state.wide) return;
    state.wide = w; closeViewer(); state.frow = ''; state.sel = {};
    if (state.rep && state.key) { renderAll(); if (state.tab === 'liq' && w) selectTab('rev'); }
  }
  if (MQ) { if (MQ.addEventListener) MQ.addEventListener('change', onWide); else if (MQ.addListener) MQ.addListener(onWide); }

  /* ---------- filtros (los comparten Revisar e Histórico) ---------- */
  var FKEYS = ['person', 'event', 'status', 'q', 'from', 'to', 'min', 'max'];
  function newF() { return { person: '', event: '', status: '', q: '', from: '', to: '', min: '', max: '' }; }
  function fnum(s) { if (String(s == null ? '' : s).trim() === '') return null; var n = num(s); return isNaN(n) ? null : n; }
  function filtActive(f) { return FKEYS.some(function (k) { return !!f[k]; }); }
  function fOpts(o, cur, all) { return '<option value="">' + all + '</option>' + Object.keys(o).sort().map(function (k) { return '<option value="' + esc(k) + '"' + (k === cur ? ' selected' : '') + '>' + esc(k) + ' (' + o[k] + ')</option>'; }).join(''); }
  function filtMatch(f, x) {
    var mn = fnum(f.min), mx = fnum(f.max), a = Number(x.amount) || 0, q = String(f.q || '').toLowerCase().trim();
    /* La búsqueda mira proveedor, concepto, nº de documento, persona, notas (del gasto, de la revisión y de la anulación) y el importe (escrito como «12,50» o como «12.5»). */
    var hay = q ? [x.supplier, x.concept, x.docNumber, x.person, x.notes, x.reviewNote, x.voidNote, fmt(a), a.toFixed(2).replace('.', ','), String(x.amount == null ? '' : x.amount)].map(function (s) { return String(s || ''); }).join(' ').toLowerCase() : '';
    return (!f.person || x.person === f.person) && (!f.event || x.event === f.event) && (!f.from || String(x.date) >= f.from) && (!f.to || String(x.date) <= f.to)
      && (mn === null || a >= mn) && (mx === null || a <= mx)
      && (!q || hay.indexOf(q) >= 0);
  }
  function filtSummary(p, f) {
    var act = FKEYS.filter(function (k) { return f[k]; }).length, s = $(p + 'Box') && $(p + 'Box').querySelector('summary');
    if (s) s.innerHTML = 'Filtrar gastos' + (act ? ' · <b>' + act + ' activo' + (act > 1 ? 's' : '') + '</b>' : '');
  }
  /** p = prefijo de ids ('rf' Revisar, 'hf' Histórico); hist = añade estado y búsqueda de texto. */
  function filtHtml(p, f, list, hist) {
    var persons = {}, events = {};
    list.forEach(function (x) { persons[x.person] = (persons[x.person] || 0) + 1; events[x.event] = (events[x.event] || 0) + 1; });
    if (f.person && !persons[f.person]) f.person = '';
    if (f.event && !events[f.event]) f.event = '';
    var act = FKEYS.filter(function (k) { return f[k]; }).length;
    var sts = [['', 'Vigentes'], ['Pendiente', 'Por liquidar'], ['Liquidado', 'Liquidado'], ['No aplica', 'Sin liquidar'], ['Anulado', 'Anulado']];
    return '<details class="rf" id="' + p + 'Box"' + (state.fopen[p] || act ? ' open' : '') + '><summary>Filtrar gastos' + (act ? ' · <b>' + act + ' activo' + (act > 1 ? 's' : '') + '</b>' : '') + '</summary><div class="rfh"><button id="' + p + 'Clear" class="abtn link" type="button">Quitar filtros</button></div>'
      + '<div class="row"><label>Persona<select id="' + p + 'Person">' + fOpts(persons, f.person, 'Todas') + '</select></label><label>Evento<select id="' + p + 'Event">' + fOpts(events, f.event, 'Todos') + '</select></label></div>'
      + (hist ? '<div class="row"><label>Estado<select id="' + p + 'Status">' + sts.map(function (s) { return '<option value="' + s[0] + '"' + (f.status === s[0] ? ' selected' : '') + '>' + s[1] + '</option>'; }).join('') + '</select></label><label>Buscar<input id="' + p + 'Q" type="text" placeholder="proveedor, nº, persona, nota o importe" value="' + esc(f.q) + '"></label></div>'
        : '<div class="row"><label>Buscar<input id="' + p + 'Q" type="text" placeholder="proveedor, nº, persona, nota o importe" value="' + esc(f.q) + '"></label></div>')
      + '<div class="row"><label>Fecha desde<input id="' + p + 'From" type="date" value="' + esc(f.from) + '"></label><label>Fecha hasta<input id="' + p + 'To" type="date" value="' + esc(f.to) + '"></label></div>'
      + '<div class="row"><label>Importe desde (€)<input id="' + p + 'Min" type="text" inputmode="decimal" placeholder="0" value="' + esc(f.min) + '"></label><label>Importe hasta (€)<input id="' + p + 'Max" type="text" inputmode="decimal" placeholder="sin límite" value="' + esc(f.max) + '"></label></div></details>';
  }
  function filtBind(p, f, draw, again) {
    [['Person', 'person'], ['Event', 'event'], ['Status', 'status'], ['Q', 'q'], ['From', 'from'], ['To', 'to'], ['Min', 'min'], ['Max', 'max']].forEach(function (k) {
      var el = $(p + k[0]); if (!el) return;
      var h = function () { f[k[1]] = el.value.trim(); filtSummary(p, f); draw(); };
      el.addEventListener('input', h); el.addEventListener('change', h);
    });
    var bx = $(p + 'Box'); if (bx) bx.addEventListener('toggle', function () { state.fopen[p] = bx.open; });
    var clr = $(p + 'Clear'); if (clr) clr.addEventListener('click', function () { var o = newF(); FKEYS.forEach(function (k) { f[k] = o[k]; }); again(); });
  }

  /* ---------- pestaña Revisar ---------- */
  /* Disposición: en móvil una columna (teselas, avisos, «Gráficos» plegado, filtros, lista, incidencias). En escritorio tres columnas: izquierda teselas+gráficos, centro lista, derecha liquidación. */
  function renderRev() {
    var r = state.rep, list = r.porRevisar || [];
    var inc = []; (r.pending || []).forEach(function (p) { p.items.forEach(function (i) { if (i.review === 'Incidencia') inc.push(Object.assign({ person: p.person }, i)); }); });
    $('nRev').textContent = list.length ? '(' + list.length + ')' : '';
    var left = tilesHtml(list, inc.length) + warnHtml();
    left += state.wide ? '<div id="chBud" class="chart-box"></div><div id="chPend" class="chart-box"></div><div id="chDl" class="chart-box"></div>'
      : '<details class="more2 charts"' + (state.fopen.ch ? ' open' : '') + '><summary>Gráficos</summary><div id="chBud" class="chart-box"></div><div id="chPend" class="chart-box"></div></details>';
    var center = '';
    /* El bloque de filtros se enseña si hay más de un gasto o si queda algún filtro activo (si no, un filtro «fantasma» podría vaciar la lista sin forma de quitarlo). */
    if (list.length > 1 || filtActive(state.rf)) center += filtHtml('rf', state.rf, list, false);
    center += '<div id="rfList"></div>';
    if (inc.length) {
      center += '<div class="sec"><span>Con incidencia</span></div>';
      inc.forEach(function (o) {
        var fl = files(o.files);
        center += '<div class="acard" data-id="' + esc(o.id) + '"><div class="top1">' + thumbHtml(o, fl) + '<div class="tinfo"><div class="ttl">' + esc(o.supplier || o.concept) + ' <span class="pill inc">Incidencia</span></div><div class="sub2">' + esc(o.person) + ' · ' + esc(dmy(o.date)) + '</div><div class="sub2">' + esc(String(o.reviewNote || '')) + '</div></div><div class="amt">' + fmt(o.amount) + ' €</div></div>'
          + '<div class="acts">' + fileLinks(fl) + '<button class="abtn go" data-act="ap" type="button">Aprobar ya resuelto</button><button class="abtn link" data-act="fix" type="button">Corregir</button></div></div>';
      });
    }
    if (state.wide) center += '<p class="muted small keys">Atajos: 1-6 pestañas · ↑↓ fila · A aprobar · I incidencia · C corregir · Espacio marcar · Enter justificante · Esc cerrar</p>';
    $('tab-rev').innerHTML = '<div class="revgrid"><div id="revLeft">' + left + '</div><div id="revMain">' + center + '</div><aside id="revRight"' + (state.wide ? '' : ' hidden') + '></aside></div>';
    bindTiles(); drawCharts();
    var chd = $('tab-rev').querySelector('details.charts'); if (chd) chd.addEventListener('toggle', function () { state.fopen.ch = chd.open; });
    filtBind('rf', state.rf, drawRevList, renderRev);
    drawRevList();
    Array.prototype.forEach.call($('revMain').querySelectorAll('.acard[data-id]'), function (c) { if (c.closest('#rfList')) return; bindCard(c); });
    if (state.wide) renderLiqInto($('revRight'));
  }
  /* ---------- teselas «Hoy» ---------- */
  function tile(go, big, label, st) { var tag = go ? 'button' : 'div'; return '<' + tag + (go ? ' type="button" data-go="' + go + '"' : '') + ' class="tile2 t-' + st + '"><b>' + esc(big) + '</b><small>' + esc(label) + '</small></' + tag + '>'; }
  function tilesHtml(list, nInc) {
    var r = state.rep, tot = list.reduce(function (a, x) { return a + (Number(x.amount) || 0); }, 0), ready = 0, people = 0, nd = r.nextDeadline, c = r.control || {}, h = c.health || c, t = [];
    (r.pending || []).forEach(function (p) { var v = readyOf(p); if (v > 0) { ready += v; people++; } });
    var miss = Array.isArray(h.missing) ? h.missing.length : (Number(h.missing) || 0), known = !!(c.backup || c.at), good = known && miss === 0 && /^OK/.test(String(c.backup || ''));
    t.push(tile(list.length ? 'list' : '', String(list.length), 'Por revisar' + (list.length ? ' · ' + fmt(tot) + ' €' : ''), list.length ? 'warn' : 'ok'));
    t.push(tile('', String(nInc), 'Con incidencia', nInc ? 'bad' : 'ok'));
    t.push(tile(ready > 0 ? 'liq' : '', fmt(ready) + ' €', 'Listo para liquidar' + (people ? ' · ' + plural(people, 'persona', 'personas') : ''), ready > 0 ? 'ok' : 'gray'));
    if (nd && nd.title) { var d = Number(nd.days); t.push(tile('imp', nd.days != null ? daysText(d) : dmy(nd.date), 'Próximo plazo · ' + nd.title + (nd.date ? ' · ' + dmy(nd.date) : ''), nd.days == null ? 'gray' : (d <= 7 ? 'bad' : (d <= 20 ? 'warn' : 'ok')))); }
    t.push(tile('mas', known ? (good ? 'Correcto' : 'Revisar') : 'Sin datos', 'Copia y control' + (c.at ? ' · ' + dmy(c.at) : ''), known ? (good ? 'ok' : 'bad') : 'gray'));
    if (v38()) t.push(tile('', r.syncPending ? 'Pendiente (≤5 min)' : 'Al día', 'Volcado al presupuesto', r.syncPending ? 'warn' : 'ok'));
    return '<div class="tiles2">' + t.join('') + '</div>';
  }
  function bindTiles() {
    Array.prototype.forEach.call($('tab-rev').querySelectorAll('[data-go]'), function (b) {
      b.addEventListener('click', function () {
        var g = b.dataset.go, el;
        if (g === 'list') { el = $('rfList'); if (el) el.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
        else if (g === 'liq') { if (state.wide) { el = $('revRight'); if (el) el.scrollIntoView({ block: 'start', behavior: 'smooth' }); } else selectTab('liq'); }
        else selectTab(g);
      });
    });
  }
  /** Avisos ámbar del servidor y aviso de consumo de la IA. */
  function warnHtml() {
    var r = state.rep, h = '';
    (r.warnings || []).forEach(function (w) { h += '<div class="note warn">' + esc(w) + '</div>'; });
    var ai = r.ai; /* la IA es opcional: sin clave no se dice nada */
    if (ai && ai.hasKey && ai.enabled && Number(ai.dailyMax) > 0 && Number(ai.usedToday) >= 0.8 * Number(ai.dailyMax)) h += '<div class="note warn">Hoy llevas ' + esc(Number(ai.usedToday)) + ' de ' + esc(Number(ai.dailyMax)) + ' lecturas automáticas</div>';
    return h ? '<div style="margin-bottom:8px">' + h + '</div>' : '';
  }

  /* ---------- pestaña Panel (v41) ---------- */
  function curQuarter() { var d = today(), y = Number(d.slice(0, 4)), m = Number(d.slice(5, 7)); return y < 2027 ? '2027-T1' : y + '-T' + (Math.floor((m - 1) / 3) + 1); }
  function kpi(go, v, l, sub, st, bar) {
    var tag = go ? 'button' : 'div';
    return '<' + tag + (go ? ' type="button" data-go="' + go + '"' : '') + ' class="kpi k-' + (st || 'brand') + '"><span class="v">' + esc(v) + '</span><span class="l">' + esc(l) + '</span>' + (sub ? '<span class="s">' + esc(sub) + '</span>' : '')
      + (bar != null ? '<span class="kbar" aria-hidden="true"><i style="width:' + Math.max(0, Math.min(100, bar)) + '%"></i></span>' : '') + '</' + tag + '>';
  }
  function renderPan() {
    var r = state.rep; if (!r) return;
    if (document.body.classList.contains('panel')) { /* v52: en panel.html las cifras, los pendientes y los plazos están en «Hoy» (panel.js); aquí solo va el detalle */
      $('tab-pan').innerHTML = '<div class="pan pan-hoy">' + panCuadre() + panBudget() + '</div>';
      var pz0 = $('tab-pan').querySelector('.pbzero'); if (pz0) pz0.addEventListener('toggle', function () { state.pbZeroOpen = pz0.open; });
      cqBind(); return;
    }
    var q = r.ivaByQuarter || [], gasto = q.reduce(function (a, x) { return a + (Number(x.total) || 0); }, 0), docs = q.reduce(function (a, x) { return a + (Number(x.docs) || 0); }, 0);
    var pr = r.presupuesto || {}, prev = Number(pr.totalPrevisto) || 0, real = (pr.items || []).reduce(function (a, x) { return a + (Number(x.real) || 0); }, 0);
    var pend = 0, ready = 0, people = 0, inc = 0;
    (r.pending || []).forEach(function (p) { pend += Number(p.total) || 0; var v = readyOf(p); if (v > 0) { ready += v; people++; } p.items.forEach(function (i) { if (i.review === 'Incidencia') inc++; }); });
    var rev = (r.porRevisar || []).length, revTot = (r.porRevisar || []).reduce(function (a, x) { return a + (Number(x.amount) || 0); }, 0);
    var imps = r.impuestos || [], emN = imps.reduce(function (a, x) { return a + (Number(x.facturasEmitidas) || 0); }, 0), emTot = imps.reduce(function (a, x) { return a + (Number(x.baseRep) || 0) + (Number(x.ivaRep) || 0); }, 0); /* de los trimestres: la lista «emitidas» solo trae las 30 últimas */
    var cq = curQuarter(), t = (r.impuestos || []).filter(function (x) { return x.quarter === cq; })[0];
    var bj = r.inbox && typeof r.inbox.pending === 'number' ? r.inbox.pending : null, ai = r.ai || {};
    var c = r.control || {}, h = c.health || c, miss = Array.isArray(h.missing) ? h.missing.length : (Number(h.missing) || 0), known = !!(c.backup || c.at), good = known && miss === 0 && /^OK/.test(String(c.backup || ''));
    var k = [];
    k.push(kpi('his', fmt(gasto) + ' €', 'Gastado en la temporada', plural(docs, 'gasto', 'gastos') + ' registrados', 'brand'));
    if (pr.ok && prev > 0) { var pc = Math.round(real / prev * 100); k.push(kpi('', pc + ' %', 'Presupuesto consumido', fmt(real) + ' € de ' + fmt(prev) + ' € (sin IVA)', pc > 100 ? 'bad' : (pc > 85 ? 'warn' : 'ok'), pc)); }
    k.push(kpi(rev ? 'rev' : '', String(rev), 'Por revisar', rev ? fmt(revTot) + ' €' : 'todo revisado', rev ? 'warn' : 'ok'));
    if (inc) k.push(kpi('rev', String(inc), 'Con incidencia', 'gastos a corregir', 'bad'));
    k.push(kpi('liq', fmt(pend) + ' €', 'Pendiente de liquidar', ready > 0 ? fmt(ready) + ' € listos · ' + plural(people, 'persona', 'personas') : 'nada listo todavía', ready > 0 ? 'ok' : 'brand'));
    if (bj != null) k.push(kpi('bj', String(bj), 'Documentos en la bandeja', bj ? 'pendientes de registrar o descartar' : 'bandeja vacía', bj ? 'warn' : 'ok'));
    if (t) {
      var pay = Number(t.ivaToPay) || 0, carry = Number(t.carryOut) || 0;
      k.push(kpi('imp', fmt(pay > 0 ? pay : carry) + ' €', 'IVA ' + cq + (pay > 0 ? ' a ingresar' : ' a compensar'), 'repercutido ' + fmt(t.ivaRep) + ' € · soportado ' + fmt(t.ivaSop) + ' €' + (t.closed ? ' · cerrado' : ''), pay > 0 ? 'warn' : 'ok'));
      k.push(kpi('imp', fmt(t.irpf) + ' €', 'IRPF retenido ' + cq, 'modelo 111' + (Number(t.irpfPending) > 0 ? ' · pendiente ' + fmt(t.irpfPending) + ' €' : ''), Number(t.irpfPending) > 0 ? 'warn' : 'brand'));
    }
    k.push(kpi('imp', fmt(emTot) + ' €', 'Facturas emitidas', plural(emN, 'factura', 'facturas') + ' (con IVA)', 'brand'));
    if (ai.hasKey) k.push(kpi('', String(Number(ai.usedToday) || 0) + ' / ' + (Number(ai.dailyMax) || 0), 'Lecturas con IA hoy', ai.enabled ? 'tope diario' : 'desactivada', ai.enabled ? (Number(ai.usedToday) >= 0.8 * Number(ai.dailyMax) ? 'warn' : 'ok') : 'brand'));
    k.push(kpi('mas', known ? (good ? 'Correcto' : 'Revisar') : 'Sin datos', 'Copia y control diario', c.at ? 'último: ' + dmy(c.at, true) : '', known ? (good ? 'ok' : 'bad') : 'brand'));
    var dl = Array.isArray(r.deadlines) && r.deadlines.length ? r.deadlines : (r.nextDeadline && r.nextDeadline.title ? [r.nextDeadline] : []);
    var plz = dl.length ? dl.map(function (d) { var n = Number(d.days), st = n <= 7 ? 'bad' : (n <= 20 ? 'warn' : 'ok'); return '<div class="plz p-' + st + '"><b>' + esc(dmy(d.date)) + '</b><div><div>' + esc(d.title) + '</div><div class="d">' + esc(daysText(n)) + (d.note ? ' · ' + esc(d.note) : '') + '</div></div></div>'; }).join('') : '<p class="muted">Sin plazos próximos.</p>';
    var acts = [['rev', 'Revisar gastos' + (rev ? ' (' + rev + ')' : '')], ['bj', 'Bandeja de documentos' + (bj ? ' (' + bj + ')' : '')], ['liq', 'Liquidar a corredores'], ['imp', 'Impuestos y facturas emitidas'], ['his', 'Histórico'], ['mas', 'Copias y ajustes']]
      .filter(function (a) { return a[0] !== 'bj' || bj != null; });
    var si = state.sinfo;
    $('tab-pan').innerHTML = '<div class="pan">'
      + (si && si.email ? '<p class="muted small" style="margin:0 0 10px">Has entrado como ' + esc(si.email) + (si.expires ? ' · la sesión caduca el ' + esc(dmy(si.expires, true)) : '') + '</p>' : '')
      + panCuadre()
      + '<div class="kpis">' + k.join('') + '</div>'
      + panBudget()
      + '<div class="pgrid"><div class="card"><h2>Próximos plazos</h2>' + plz + '</div>'
      + '<div class="card"><h2>Acciones rápidas</h2><div class="qacts">' + acts.map(function (a) { return '<button class="btn" type="button" data-go="' + a[0] + '">' + esc(a[1]) + '</button>'; }).join('') + '</div>'
      + (warnHtml() ? '<h2 style="margin-top:14px">Avisos</h2>' + warnHtml() : '') + '</div></div></div>';
    Array.prototype.forEach.call($('tab-pan').querySelectorAll('[data-go]'), function (b) { b.addEventListener('click', function () { selectTab(b.dataset.go); }); });
    var pz = $('tab-pan').querySelector('.pbzero'); if (pz) pz.addEventListener('toggle', function () { state.pbZeroOpen = pz.open; });
    cqBind();
  }
  /** v44: subir el extracto del banco desde el Panel y resolver movimientos «Por confirmar». */
  function cqBind() {
    var b = $('cqUp'), f = $('cqFile');
    if (b && f) {
      b.addEventListener('click', function () { f.value = ''; f.click(); });
      f.addEventListener('change', function () { if (f.files && f.files[0]) cqUpload(f.files[0]); });
    }
    Array.prototype.forEach.call($('tab-pan').querySelectorAll('[data-cqres]'), function (x) { x.addEventListener('click', function () { cqResolve(Number(x.dataset.cqres), x.dataset.st, x.closest('.cql')); }); });
  }
  function cqUpload(file) {
    if (file.size > 8 * 1024 * 1024) { toast('El archivo es demasiado grande (máximo 8 MB)'); return; }
    busy(true, 'Leyendo el extracto…'); touch();
    parseBankFile(file).then(function (rows) {
      if (!rows.length) { busy(false); toast('No encuentro movimientos en el archivo: hace falta fecha, concepto, importe, saldo y nº de apunte'); return; }
      return new Promise(function (ok) { var fr = new FileReader(); fr.onload = function () { ok(String(fr.result).split(',')[1] || ''); }; fr.onerror = function () { ok(''); }; fr.readAsDataURL(file); }).then(function (b64) {
        busy(true, 'Cargando ' + plural(rows.length, 'movimiento', 'movimientos') + '…');
        return api({ action: 'adminExtracto', rows: rows, file: b64 ? { name: file.name, mime: file.type || 'application/octet-stream', base64: b64 } : null });
      }).then(function (res) {
        busy(false);
        if (!res || !res.ok) { toast(srvErr(res, 'No se pudo cargar el extracto'), { long: true }); return; }
        if (!res.added) { state.cqLast = '<b>Nada nuevo:</b> ' + esc(res.msg || 'todos los movimientos del archivo ya estaban cargados') + '.'; renderPan(); return; }
        var parts = [];
        if (res.cuadrados) parts.push(plural(res.cuadrados, 'cuadrado solo', 'cuadrados solos'));
        if (res.porConfirmar) parts.push(plural(res.porConfirmar, 'por confirmar', 'por confirmar'));
        if (res.neutros) parts.push(plural(res.neutros, 'apunte del banco', 'apuntes del banco'));
        if (res.antiguos) parts.push(plural(res.antiguos, 'anterior al 1/10', 'anteriores al 1/10'));
        var det = (res.items || []).map(function (it) { return '<div class="cql"><div><div>' + esc(it.concept) + '</div><div class="muted small">' + esc(dmy(it.date)) + ' · ' + esc(it.state) + (it.ref ? ' · ' + esc(it.ref) : '') + '</div></div><b>' + fmt(it.amount) + ' €</b></div>'; }).join('');
        state.cqLast = '<b>Extracto cargado:</b> ' + plural(res.added, 'movimiento nuevo', 'movimientos nuevos') + ' hasta el ' + esc(dmy(res.to)) + ' (' + parts.join(', ') + ')' + (res.skipped ? ' · ' + res.skipped + ' ya estaban' : '') + (res.saved ? ' · original guardado en Drive' : '') + '.'
          + '<details class="cqr c-ok" style="margin-top:6px"><summary><span class="cqt"><b>Ver los movimientos añadidos</b></span></summary><div class="cqd">' + det + '</div></details>';
        renderPan(); toast('Extracto cargado'); refreshBg();
      });
    }).catch(function (e) { busy(false); toast('No se pudo leer el archivo: ' + String(e && e.message || e)); });
  }
  function cqResolve(apunte, st, line) {
    var what = line && line.firstElementChild && line.firstElementChild.firstElementChild ? line.firstElementChild.firstElementChild.textContent : 'apunte ' + apunte;
    if (st === 'Neutro') {
      if (!window.confirm('¿«' + what + '» no es un gasto ni un cobro del equipo (comisión, devolución del banco…)? Dejará de salir como pendiente.')) return;
      busy(true, 'Guardando…'); touch();
      api({ action: 'adminExtractoResolve', apunte: apunte, state: 'Neutro', ref: 'Marcado desde el Panel' }).then(function (res) { busy(false); if (!res || !res.ok) { toast(srvErr(res, 'No se pudo guardar')); return; } applyCqLocal(apunte); toast('Movimiento marcado'); refreshBg(); });
      return;
    }
    openReason({ title: 'Dar por cuadrado', ok: 'Guardar', label: '¿Con qué cuadra? (obligatorio)', ph: 'ej. factura 3/2027 de ISB, liquidación a Luis, cobro de SCOTT',
      intro: '<p class="muted small" style="margin:0 0 8px"><b>' + esc(what) + '</b></p><p class="muted small">Se anota en la hoja de caja como «Cuadrado» con este texto en «Cuadra con».</p>',
      call: function (why) { return { action: 'adminExtractoResolve', apunte: apunte, state: 'Cuadrado', ref: why }; },
      after: function () { applyCqLocal(apunte); toast('Movimiento cuadrado'); refreshBg(); } });
  }
  /** Lee el Excel (.xlsx) o CSV del banco en el navegador y devuelve filas {date, concept, amount, balance, apunte}. Sin librerías: el .xlsx es un zip con XML. */
  function parseBankFile(file) {
    var name = String(file.name || '').toLowerCase();
    if (/\.csv$/.test(name)) return file.text().then(function (t) { return bankRows(csvGrid(t)); });
    return file.arrayBuffer().then(xlsxGrid).then(bankRows);
  }
  function csvGrid(t) {
    var lines = t.replace(/^\ufeff/, '').split(/\r?\n/), sep = (t.split(';').length > t.split(',').length) ? ';' : ',';
    return lines.map(function (ln) { var out = [], cur = '', q = false; for (var i = 0; i < ln.length; i++) { var c = ln[i]; if (c === '"') { if (q && ln[i + 1] === '"') { cur += '"'; i++; } else q = !q; } else if (c === sep && !q) { out.push(cur); cur = ''; } else cur += c; } out.push(cur); return out; });
  }
  function xlsxGrid(buf) {
    var dv = new DataView(buf), u8 = new Uint8Array(buf), n = u8.length, eocd = -1;
    for (var i = n - 22; i >= Math.max(0, n - 70000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('no es un archivo .xlsx');
    var count = dv.getUint16(eocd + 10, true), off = dv.getUint32(eocd + 16, true), entries = {}, td = new TextDecoder();
    for (var k = 0; k < count; k++) {
      if (dv.getUint32(off, true) !== 0x02014b50) break;
      var method = dv.getUint16(off + 10, true), csize = dv.getUint32(off + 20, true), nl = dv.getUint16(off + 28, true), el = dv.getUint16(off + 30, true), cl = dv.getUint16(off + 32, true), lho = dv.getUint32(off + 42, true);
      var nm = td.decode(u8.subarray(off + 46, off + 46 + nl));
      entries[nm] = { method: method, csize: csize, lho: lho };
      off += 46 + nl + el + cl;
    }
    function read(nm) {
      var e = entries[nm]; if (!e) return Promise.resolve('');
      var h = e.lho, nl2 = dv.getUint16(h + 26, true), el2 = dv.getUint16(h + 28, true), data = u8.subarray(h + 30 + nl2 + el2, h + 30 + nl2 + el2 + e.csize);
      if (e.method === 0) return Promise.resolve(td.decode(data));
      if (e.method !== 8 || typeof DecompressionStream === 'undefined') return Promise.reject(new Error('este navegador no puede abrir el .xlsx; guárdalo como CSV'));
      return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
    }
    var sheetName = Object.keys(entries).filter(function (x) { return /^xl\/worksheets\/sheet\d+\.xml$/.test(x); }).sort(function (a, b) { return Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]); })[0];
    if (!sheetName) throw new Error('el .xlsx no tiene hojas');
    return Promise.all([read('xl/sharedStrings.xml'), read(sheetName)]).then(function (xs) {
      var P = new DOMParser(), ss = [], grid = [];
      if (xs[0]) Array.prototype.forEach.call(P.parseFromString(xs[0], 'application/xml').getElementsByTagName('si'), function (si) { ss.push(Array.prototype.map.call(si.getElementsByTagName('t'), function (t) { return t.textContent; }).join('')); });
      Array.prototype.forEach.call(P.parseFromString(xs[1], 'application/xml').getElementsByTagName('row'), function (row) {
        var r = Number(row.getAttribute('r')) || grid.length + 1, cells = [];
        Array.prototype.forEach.call(row.getElementsByTagName('c'), function (c) {
          var ref = c.getAttribute('r') || '', col = 0, letters = ref.replace(/\d+/g, '');
          for (var j = 0; j < letters.length; j++) col = col * 26 + (letters.charCodeAt(j) - 64);
          var t = c.getAttribute('t'), v = c.getElementsByTagName('v')[0], val = v ? v.textContent : '';
          if (t === 's') val = ss[Number(val)] != null ? ss[Number(val)] : '';
          else if (t === 'inlineStr') { var is = c.getElementsByTagName('t')[0]; val = is ? is.textContent : ''; }
          else if (t === 'b') val = val === '1';
          else if (t !== 'str' && val !== '' && !isNaN(Number(val))) val = Number(val);
          cells[col - 1] = val;
        });
        grid[r - 1] = cells;
      });
      return grid;
    });
  }
  function bankRows(grid) {
    var norm = function (x) { return normKey(x).toLowerCase(); }, cols = null, out = [];
    function toDate(v) {
      if (v instanceof Date) return v.toISOString().slice(0, 10);
      if (typeof v === 'number' && v > 20000 && v < 80000) { var d = new Date(Math.round((v - 25569) * 86400000)); return d.toISOString().slice(0, 10); }
      var t = String(v == null ? '' : v).trim(), m = t.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return m[1] + '-' + m[2] + '-' + m[3];
      m = t.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/); if (m) return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
      return '';
    }
    function toNum(v) {
      if (typeof v === 'number') return r2(v);
      var t = String(v == null ? '' : v).replace(/[\u00a0\s€]/g, '');
      if (!t) return null;
      if (/,\d{1,2}$/.test(t)) t = t.replace(/\./g, '').replace(',', '.'); else t = t.replace(/,/g, '');
      var n = Number(t); return isFinite(n) ? r2(n) : null;
    }
    grid.forEach(function (row) {
      if (!row) return;
      if (!cols) {
        var h = row.map(norm), fi = function (re) { for (var i = 0; i < h.length; i++) if (re.test(h[i])) return i; return -1; };
        var d = fi(/^fecha/), c = fi(/concepto|descripci/), a = fi(/^importe/), b = fi(/^saldo/), ap = fi(/apunte|n.? ?apunte|^n[ºo.]?$/);
        if (d >= 0 && a >= 0 && (c >= 0 || b >= 0)) { cols = { d: d, c: c >= 0 ? c : 2, a: a, b: b >= 0 ? b : 4, ap: ap >= 0 ? ap : 5 }; return; }
        if (toDate(row[0]) && toNum(row[3]) != null && toNum(row[4]) != null) cols = { d: 0, c: 2, a: 3, b: 4, ap: 5 }; else return;
      }
      var date = toDate(row[cols.d]), amount = toNum(row[cols.a]), bal = toNum(row[cols.b]), apunte = Number(String(row[cols.ap] == null ? '' : row[cols.ap]).replace(/\D/g, ''));
      if (!date || amount == null || bal == null || !(apunte > 0)) return;
      out.push({ date: date, concept: String(row[cols.c] == null ? '' : row[cols.c]).trim(), amount: amount, balance: bal, apunte: apunte });
    });
    return out;
  }
  /** ¿Está todo cuadrado? (v43): comprobaciones del servidor con la hoja de caja + desviaciones del presupuesto (calculadas aquí). */
  function panCuadre() {
    var r = state.rep, C = r.cuadre;
    if (!C) return '';
    var items = (C.ok && Array.isArray(C.items) ? C.items.slice() : []), dev = budgetDev();
    if (dev) items.push(dev);
    var ICON = { ok: '✓', warn: '!', bad: '✕' }, ORDER = { bad: 0, warn: 1, ok: 2 };
    var MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
    function pretty(t) { return String(t == null ? '' : t).replace(/(\d{4})-(\d{2})-(\d{2})/g, '$3/$2/$1').replace(/(\d{4})-(\d{2})(?![\d\/])/g, function (m, y, mo) { return MES[Number(mo) - 1] + ' de ' + y; }).replace(/(^|[^\d,.])(-?\d+(?:\.\d+)?) €/g, function (m, p, n) { return p + fmt(Number(n)) + ' €'; }); }
    var bad = items.filter(function (x) { return x.st === 'bad'; }).length, warn = items.filter(function (x) { return x.st === 'warn'; }).length;
    var head = !C.ok ? '<span class="cqst warn">No se pudo leer la hoja de caja</span>' : (bad ? '<span class="cqst bad">' + plural(bad, 'cosa no cuadra', 'cosas no cuadran') + '</span>' : (warn ? '<span class="cqst warn">' + plural(warn, 'cosa por revisar', 'cosas por revisar') + '</span>' : '<span class="cqst ok">Todo cuadrado</span>'));
    items.sort(function (a, b) { return ORDER[a.st] - ORDER[b.st]; });
    var rows = items.map(function (x) {
      var list = (x.list || []).slice(0, 30).map(function (l) {
        var acts = x.k === 'banco' && l.apunte ? '<div class="cqres"><button class="abtn link xs" type="button" data-cqres="' + l.apunte + '" data-st="Cuadrado">Cuadra con…</button><button class="abtn link xs" type="button" data-cqres="' + l.apunte + '" data-st="Neutro">No es del equipo</button></div>' : '';
        return '<div class="cql"><div><div>' + esc(pretty(l.t)) + '</div><div class="muted small">' + esc(pretty(l.s || '')) + '</div>' + acts + '</div>' + (l.amount != null ? '<b>' + fmt(l.amount) + ' €</b>' : '') + '</div>'; }).join('');
      var more = (x.list || []).length > 30 ? '<p class="muted small">… y ' + ((x.list || []).length - 30) + ' más</p>' : '';
      return '<details class="cqr c-' + x.st + '" data-k="' + esc(x.k || '') + '"' + (x.list && x.list.length ? '' : ' data-empty="1"') + '><summary><span class="cqi">' + ICON[x.st] + '</span><span class="cqt"><b>' + esc(x.title) + '</b><span class="muted small">' + esc(pretty(x.sub || '')) + '</span></span>'
        + (x.n ? '<span class="cqn">' + x.n + '</span>' : '') + '</summary>' + (list ? '<div class="cqd">' + list + more + '</div>' : '') + '</details>';
    }).join('');
    var up = state.cqLast ? '<div class="cqup">' + state.cqLast + '</div>' : '';
    var upBtn = '<div class="acts cqacts"><button id="cqUp" class="abtn go" type="button">Subir extracto del banco</button><input id="cqFile" type="file" accept=".xlsx,.csv" hidden><span class="muted small">Excel (.xlsx) o CSV tal cual lo baja el banco. Solo se añaden los apuntes nuevos.</span></div>';
    return '<div class="card cq"><div class="pbhead"><h2>¿Está todo cuadrado?</h2>' + head + '</div>' + upBtn + up
      + (C.ok ? rows : '<p class="muted small">' + esc(C.error || 'Sin datos') + '</p>')
      + '<p class="muted small" style="margin:8px 0 0">Cruza la hoja de caja (movimientos del banco' + (C.lastDate ? ' hasta el ' + esc(dmy(C.lastDate)) : '') + ') con lo registrado aquí. Toca una línea para ver el detalle.</p></div>';
  }
  /** Desviaciones del presupuesto: partidas al 80 % o más (ámbar) o pasadas (rojo). */
  function budgetDev() {
    var r = state.rep, P = r.presupuesto;
    if (!P || P.ok === false || !Array.isArray(P.items) || !P.items.length) return null;
    var real = {}; (r.byEvent || []).forEach(function (e) { var k = normKey(e.partida); real[k] = r2((real[k] || 0) + (Number(e.total) || 0)); });
    var list = [];
    P.items.forEach(function (it) { var pv = Number(it.previsto) || 0, k = normKey(it.partida), rv = real[k] != null ? real[k] : (Number(it.real) || 0); if (pv > 0 && rv / pv >= 0.8) list.push({ t: it.partida, s: fmt(rv) + ' € de ' + fmt(pv) + ' € (' + Math.round(rv / pv * 100) + ' %)', amount: rv > pv ? r2(rv - pv) : null, over: rv > pv + 0.004, pc: rv / pv }); });
    list.sort(function (a, b) { return b.pc - a.pc; });
    var over = list.filter(function (x) { return x.over; }).length;
    list.forEach(function (x) { if (x.over) x.s += ' · se ha pasado'; });
    return { k: 'presupuesto', title: 'Desviaciones del presupuesto', st: over ? 'bad' : (list.length ? 'warn' : 'ok'), n: list.length, list: list,
      sub: list.length ? (over ? plural(over, 'partida pasada', 'partidas pasadas') + (list.length > over ? ' · ' : '') : '') + (list.length > over ? plural(list.length - over, 'partida al 80 % o más', 'partidas al 80 % o más') : '') : 'ninguna partida pasa del 80 %' };
  }
  /** Presupuesto por partida (v42): cuánto se ha consumido de cada partida. Real = gasto sin IVA recuperable (byEvent, al momento); previsto = hoja «Presupuesto». */
  function panBudget() {
    var r = state.rep, P = r.presupuesto;
    if (!P || P.ok === false || !Array.isArray(P.items) || !P.items.length) return '';
    var real = {}, conc = {}, cnt = {};
    (r.byEvent || []).forEach(function (e) { var k = normKey(e.partida); real[k] = r2((real[k] || 0) + (Number(e.total) || 0)); cnt[k] = (cnt[k] || 0) + (Number(e.count) || 0); conc[k] = conc[k] || {}; Object.keys(e.byConcept || {}).forEach(function (c) { conc[k][c] = r2((conc[k][c] || 0) + (Number(e.byConcept[c]) || 0)); }); });
    var seen = {}, used = [], zero = [], totR = 0, totP = 0;
    P.items.forEach(function (it) {
      var k = normKey(it.partida), pv = Number(it.previsto) || 0, rv = real[k] != null ? real[k] : (Number(it.real) || 0); seen[k] = 1;
      totP = r2(totP + pv); totR = r2(totR + rv);
      var row = { name: it.partida, dates: it.dates || '', pv: pv, rv: rv, pc: pv > 0 ? rv / pv * 100 : (rv > 0 ? 999 : 0), conc: conc[k] || {}, n: cnt[k] || 0 };
      (rv > 0 ? used : zero).push(row);
    });
    (r.byEvent || []).forEach(function (e) { var k = normKey(e.partida); if (seen[k]) return; seen[k] = 1; var rv = real[k] || 0; if (rv <= 0) return; totR = r2(totR + rv); used.push({ name: e.partida, dates: '', pv: 0, rv: rv, pc: 999, conc: conc[k] || {}, n: cnt[k] || 0, nobud: true }); });
    used.sort(function (a, b) { return b.pc - a.pc || b.rv - a.rv; });
    function st(x) { return x.pc > 100 ? 'bad' : (x.pc >= 80 ? 'warn' : 'ok'); }
    function bar(x) {
      var w = Math.min(100, x.pv > 0 ? x.pc : 100), over = x.pv > 0 && x.rv > x.pv + 0.004;
      var cs = Object.keys(x.conc).filter(function (c) { return x.conc[c] > 0; }).sort(function (a, b) { return x.conc[b] - x.conc[a]; });
      var right = x.pv > 0 ? fmt(x.rv) + ' / ' + fmt(x.pv) + ' € <b>' + Math.round(x.pc) + ' %</b>' : fmt(x.rv) + ' € <b>' + (x.nobud ? 'fuera del presupuesto' : 'sin previsto') + '</b>';
      return '<details class="pbr p-' + st(x) + '"><summary><div class="pbt"><span class="pbn">' + esc(x.name) + (x.dates ? '<small> · ' + esc(x.dates) + '</small>' : '') + '</span><span class="pbv">' + right + '</span></div>'
        + '<div class="pbbar" role="img" aria-label="' + esc(x.name) + ': ' + (x.pv > 0 ? Math.round(x.pc) + ' % consumido' : 'sin previsto') + '"><i style="width:' + w.toFixed(1) + '%"></i></div></summary>'
        + '<div class="pbd">' + (cs.length ? cs.map(function (c) { return '<div class="pbc"><span>' + esc(c) + '</span><span>' + fmt(x.conc[c]) + ' €</span></div>'; }).join('') : '')
        + '<div class="muted small" style="margin-top:4px">' + plural(x.n, 'gasto', 'gastos') + (x.pv > 0 ? (over ? ' · se ha pasado en ' + fmt(r2(x.rv - x.pv)) + ' €' : ' · quedan ' + fmt(r2(x.pv - x.rv)) + ' €') : '') + '</div></div></details>';
    }
    var pc = totP > 0 ? Math.round(totR / totP * 100) : 0, zp = zero.reduce(function (a, x) { return a + x.pv; }, 0);
    var h = '<div class="card pbud"><div class="pbhead"><h2>Presupuesto por partida</h2><span class="muted small">' + fmt(totR) + ' € de ' + fmt(totP) + ' € · ' + pc + ' % · quedan ' + fmt(r2(totP - totR)) + ' €</span></div>'
      + '<div class="pbbar pbtot p-' + (pc > 100 ? 'bad' : (pc >= 80 ? 'warn' : 'ok')) + '"><i style="width:' + Math.min(100, pc) + '%"></i></div>'
      + (used.length ? used.map(bar).join('') : '<p class="muted small">Todavía no hay gastos en ninguna partida.</p>')
      + (zero.length ? '<details class="pbzero"' + (state.pbZeroOpen ? ' open' : '') + '><summary class="muted small">Partidas sin gasto todavía (' + zero.length + ') · ' + fmt(zp) + ' € previstos</summary><div class="pbzl">'
        + zero.slice().sort(function (a, b) { return b.pv - a.pv; }).map(function (x) { return '<div class="pbc"><span>' + esc(x.name) + (x.dates ? '<small class="muted"> · ' + esc(x.dates) + '</small>' : '') + '</span><span>' + fmt(x.pv) + ' €</span></div>'; }).join('') + '</div></details>' : '')
      + '<p class="muted small" style="margin:8px 0 0">Sin IVA (como la hoja del presupuesto). Verde hasta el 80 %, ámbar del 80 al 100 %, rojo si se pasa. Toca una partida para ver en qué se ha gastado.</p></div>';
    return h;
  }

  /* ---------- gráficos (SVG a mano) ---------- */
  /** Barras horizontales. o = {rows:[{label, bg (previsto, gris), bgTitle, segs:[{v, c, t}], right, rightCls}], max, w, rowH, labelW, rightW, labelMax, aria}. */
  function svgBars(o) {
    var w = o.w || 300, rowH = o.rowH || 22, lw = o.labelW == null ? 108 : o.labelW, rw = o.rightW == null ? 54 : o.rightW, rows = o.rows || [], max = Number(o.max) || 0;
    if (!max) rows.forEach(function (r) { var s = (r.segs || []).reduce(function (a, x) { return a + (Number(x.v) || 0); }, 0); max = Math.max(max, s, Number(r.bg) || 0); });
    if (!(max > 0)) max = 1;
    var bx = lw + 8, bw = Math.max(20, w - bx - rw - 8), h = rows.length * rowH + 4, out = '';
    function px(v) { return Math.round(Math.max(0, Number(v) || 0) / max * bw * 10) / 10; }
    rows.forEach(function (r, i) {
      var y = i * rowH + 2, ty = y + rowH / 2 + 4, x = bx;
      out += '<text x="' + lw + '" y="' + ty + '" text-anchor="end" font-size="11" fill="var(--muted)"><title>' + esc(r.label) + '</title>' + esc(trunc(r.label, o.labelMax || 15)) + '</text>';
      if (r.bg != null) out += '<rect x="' + bx + '" y="' + (y + 4) + '" width="' + px(r.bg) + '" height="' + (rowH - 8) + '" rx="3" fill="var(--line)"><title>' + esc(r.bgTitle || '') + '</title></rect>';
      (r.segs || []).forEach(function (s) { var sw = px(s.v); if (sw <= 0) return; out += '<rect x="' + x + '" y="' + (y + 4) + '" width="' + sw + '" height="' + (rowH - 8) + '" rx="2" fill="' + s.c + '"><title>' + esc(s.t || '') + '</title></rect>'; x += sw; });
      if (r.right != null) out += '<text x="' + (w - 2) + '" y="' + ty + '" text-anchor="end" font-size="11" font-weight="700" fill="' + (r.rightCls || 'var(--text)') + '" style="font-variant-numeric:tabular-nums">' + esc(r.right) + '</text>';
    });
    return '<svg class="chart" viewBox="0 0 ' + w + ' ' + h + '" width="100%" role="img" aria-label="' + esc(o.aria || '') + '" xmlns="http://www.w3.org/2000/svg">' + out + '</svg>';
  }
  function legend(items) { return '<div class="chl">' + items.map(function (i) { return '<span><i style="background:' + i[1] + '"></i>' + esc(i[0]) + '</span>'; }).join('') + '</div>'; }
  /** a) Gasto real por partida frente a previsto (presupuesto.items; si no hay, solo byEvent). */
  function chartBudget() {
    var r = state.rep, P = r.presupuesto, bud = P && P.ok !== false && Array.isArray(P.items) && P.items.length ? P.items : null, real = {}, rows = [], totR = 0, totP = 0;
    (r.byEvent || []).forEach(function (e) { var k = normKey(e.partida); real[k] = r2((real[k] || 0) + (Number(e.total) || 0)); });
    if (bud) {
      bud.slice().sort(function (a, b) { return (Number(b.previsto) || 0) - (Number(a.previsto) || 0); }).forEach(function (it) {
        var k = normKey(it.partida), rv = real[k] != null ? real[k] : (Number(it.real) || 0), pv = Number(it.previsto) || 0, over = pv > 0 && rv > pv + 0.004;
        totR = r2(totR + rv); totP = r2(totP + pv);
        rows.push({ label: it.partida, bg: pv, bgTitle: esc(it.partida) + ': previsto ' + fmt(pv) + ' €', segs: [{ v: rv, c: over ? 'var(--danger)' : 'var(--brand)', t: it.partida + ': real ' + fmt(rv) + ' € de ' + fmt(pv) + ' € previstos' }],
          right: pv > 0 ? Math.round(rv / pv * 100) + ' %' : fmtK(rv) + ' €', rightCls: over ? 'var(--danger)' : 'var(--text)' });
      });
    } else {
      (r.byEvent || []).slice().sort(function (a, b) { return (Number(b.total) || 0) - (Number(a.total) || 0); }).forEach(function (e) {
        var v = Number(e.total) || 0; totR = r2(totR + v);
        rows.push({ label: e.partida, segs: [{ v: v, c: 'var(--brand)', t: e.partida + ': ' + fmt(v) + ' €' }], right: fmtK(v) + ' €' });
      });
    }
    if (!rows.length) return '';
    var max = 0; rows.forEach(function (x) { max = Math.max(max, Number(x.bg) || 0, x.segs[0].v); });
    var shown = state.chartsAll ? rows : rows.slice(0, 12), more = rows.length - shown.length, ttl = 'Gasto real por partida' + (bud ? ' frente a previsto' : '');
    var h = '<div class="chh">' + ttl + '</div>' + svgBars({ rows: shown, max: max, aria: ttl + ': ' + plural(shown.length, 'partida', 'partidas') + (bud ? '. Real ' + fmt(totR) + ' € de ' + fmt(totP) + ' € previstos' : '') });
    if (more > 0) h += '<button class="abtn link xs" id="chBudMore" type="button">Ver todas (' + rows.length + ')</button>';
    else if (rows.length > 12) h += '<button class="abtn link xs" id="chBudMore" type="button">Ver menos</button>';
    h += '<p class="chf">' + (bud ? 'Real ' + fmt(totR) + ' € de ' + fmt(totP) + ' € previstos' + (totP > 0 ? ' (' + Math.round(totR / totP * 100) + ' %)' : '') : 'Total ' + fmt(totR) + ' €') + '</p>';
    return h;
  }
  /** c) Pendiente por persona: barra apilada revisado / por revisar / incidencia (importes netos). */
  function chartPending() {
    var rows = [], tot = 0;
    (state.rep.pending || []).forEach(function (p) {
      var ok = 0, por = 0, inc = 0;
      p.items.forEach(function (i) { var v = Number(i.net) || 0; if (i.review === 'Revisado') ok += v; else if (i.review === 'Incidencia') inc += v; else por += v; });
      var t = r2(ok + por + inc); tot = r2(tot + t);
      rows.push({ t: t, label: p.person, right: fmtK(t) + ' €', segs: [{ v: ok, c: 'var(--ok)', t: p.person + ': revisado ' + fmt(ok) + ' €' }, { v: por, c: 'var(--warn)', t: p.person + ': por revisar ' + fmt(por) + ' €' }, { v: inc, c: 'var(--danger)', t: p.person + ': con incidencia ' + fmt(inc) + ' €' }] });
    });
    if (!rows.length) return '';
    rows.sort(function (a, b) { return b.t - a.t; });
    return '<div class="chh">Pendiente por persona</div>' + svgBars({ rows: rows, aria: 'Pendiente de liquidar por persona: ' + plural(rows.length, 'persona', 'personas') + ', total ' + fmt(tot) + ' €' })
      + legend([['Revisado', 'var(--ok)'], ['Por revisar', 'var(--warn)'], ['Incidencia', 'var(--danger)']]) + '<p class="chf">Total ' + fmt(tot) + ' €</p>';
  }
  /** b) IVA por trimestre: repercutido, soportado y saldo (repercutido − soportado) por trimestre con movimiento. */
  function chartIva() {
    var qs = (state.rep.impuestos || []).filter(function (x) { return Number(x.ivaRep) || Number(x.ivaSop) || Number(x.facturasEmitidas) || Number(x.ivaPaid); });
    if (!qs.length) return '<div class="chh">IVA por trimestre</div><p class="muted small" style="margin:0">Todavía no hay movimientos de IVA en 2027</p>';
    /* Ancho 460 con max-width 460px: en la pestaña Impuestos (760 px) se dibuja 1:1 y en móvil (343 px) se reduce a 0,75. */
    var w = 460, h = 170, padL = 10, padB = 22, top = 18, gw = (w - padL * 2) / qs.length, bw = Math.max(10, Math.min(30, (gw - 24) / 3)), max = 1, out = '';
    qs.forEach(function (q) { max = Math.max(max, Number(q.ivaRep) || 0, Number(q.ivaSop) || 0, Math.abs((Number(q.ivaRep) || 0) - (Number(q.ivaSop) || 0))); });
    var base = h - padB, sc = (base - top) / max;
    qs.forEach(function (q, i) {
      var rep = Number(q.ivaRep) || 0, sop = Number(q.ivaSop) || 0, sal = r2(rep - sop), x0 = padL + i * gw + (gw - bw * 3 - 8) / 2;
      [[rep, 'var(--brand)', 'IVA repercutido ' + fmt(rep) + ' €'], [sop, 'var(--brand-light)', 'IVA soportado ' + fmt(sop) + ' €'], [Math.abs(sal), sal > 0 ? 'var(--warn)' : 'var(--ok)', 'Saldo ' + fmt(sal) + ' € (' + (sal > 0 ? 'a ingresar' : 'a compensar') + ')']].forEach(function (b, k) {
        var hh = Math.round(b[0] * sc * 10) / 10, x = x0 + k * (bw + 4), y = base - hh;
        out += '<rect x="' + x + '" y="' + y + '" width="' + bw + '" height="' + hh + '" rx="2" fill="' + b[1] + '"><title>' + esc(q.quarter + ': ' + b[2]) + '</title></rect>';
        if (b[0] > 0) out += '<text x="' + (x + bw / 2) + '" y="' + (y - 3) + '" text-anchor="middle" font-size="10" fill="var(--muted)">' + esc(fmtK(k === 2 ? sal : b[0])) + '</text>';
      });
      out += '<text x="' + (padL + i * gw + gw / 2) + '" y="' + (h - 6) + '" text-anchor="middle" font-size="12" fill="var(--muted)">' + esc(q.quarter) + '</text>';
    });
    out += '<line x1="' + padL + '" y1="' + base + '" x2="' + (w - padL) + '" y2="' + base + '" stroke="var(--line)" stroke-width="1"/>';
    return '<div class="chh">IVA por trimestre</div><svg class="chart" style="max-width:460px" viewBox="0 0 ' + w + ' ' + h + '" width="100%" role="img" aria-label="IVA por trimestre: repercutido, soportado y saldo de ' + esc(qs.map(function (q) { return q.quarter; }).join(', ')) + '" xmlns="http://www.w3.org/2000/svg">' + out + '</svg>'
      + legend([['Repercutido', 'var(--brand)'], ['Soportado', 'var(--brand-light)'], ['Saldo a ingresar', 'var(--warn)'], ['Saldo a compensar', 'var(--ok)']]);
  }
  /** d) Plazos fiscales: los próximos 90 días con «hoy» a la izquierda y cada plazo conocido marcado. */
  function chartDeadlines() {
    var r = state.rep, list = Array.isArray(r.deadlines) ? r.deadlines.slice() : [], nd = r.nextDeadline;
    if (nd && nd.title && !list.some(function (d) { return d && d.date === nd.date && d.title === nd.title; })) list.push(nd);
    list = list.filter(function (d) { return d && d.title && d.days != null && !isNaN(Number(d.days)); }).sort(function (a, b) { return Number(a.days) - Number(b.days); });
    if (!list.length) return '';
    var w = 300, x0 = 14, x1 = w - 14, ly = 22, n = list.length, h = ly + 16 + n * 34, out = '';
    function xOf(d) { return Math.round((x0 + Math.max(0, Math.min(90, Number(d))) / 90 * (x1 - x0)) * 10) / 10; }
    out += '<line x1="' + x0 + '" y1="' + ly + '" x2="' + x1 + '" y2="' + ly + '" stroke="var(--line)" stroke-width="2"/>';
    [30, 60, 90].forEach(function (t) { var x = xOf(t); out += '<line x1="' + x + '" y1="' + (ly - 4) + '" x2="' + x + '" y2="' + (ly + 4) + '" stroke="var(--muted)" stroke-width="1"/><text x="' + x + '" y="' + (ly - 8) + '" text-anchor="middle" font-size="9" fill="var(--muted)">' + t + ' d</text>'; });
    out += '<circle cx="' + x0 + '" cy="' + ly + '" r="4" fill="var(--text)"/><text x="' + x0 + '" y="' + (ly - 8) + '" text-anchor="start" font-size="9" fill="var(--muted)">hoy</text>';
    list.forEach(function (d, i) {
      var days = Number(d.days), x = xOf(days), col = days <= 7 ? 'var(--danger)' : (days <= 20 ? 'var(--warn)' : 'var(--ok)'), yt = ly + 18 + i * 34, t = d.title + (d.date ? ' · ' + dmy(d.date) : '') + ' · ' + daysText(days);
      out += '<circle cx="' + x + '" cy="' + ly + '" r="5" fill="' + col + '"><title>' + esc(t) + '</title></circle>'
        + '<text x="' + x0 + '" y="' + (yt + 8) + '" font-size="11" fill="var(--text)"><title>' + esc(t) + '</title><tspan fill="' + col + '" font-weight="700">' + esc(dmy(d.date) + (days > 90 ? ' (' + daysText(days) + ')' : ' · ' + daysText(days))) + '</tspan><tspan x="' + x0 + '" dy="14">' + esc(trunc(d.title, 48)) + '</tspan></text>';
    });
    return '<div class="chh">Plazos fiscales (90 días)</div><svg class="chart" viewBox="0 0 ' + w + ' ' + h + '" width="100%" role="img" aria-label="' + esc('Plazos fiscales de los próximos 90 días: ' + list.map(function (d) { return d.title + ' el ' + dmy(d.date) + ' (' + daysText(Number(d.days)) + ')'; }).join('; ')) + '" xmlns="http://www.w3.org/2000/svg">' + out + '</svg>';
  }
  /** Pinta los gráficos en los huecos que existan (#chBud, #chPend, #chDl en Revisar; #chIva, #chDl2 en Impuestos). */
  function drawCharts() {
    var put = function (id, html) { var el = $(id); if (el) el.innerHTML = html; };
    put('chBud', chartBudget()); put('chPend', chartPending()); put('chDl', chartDeadlines()); put('chIva', chartIva()); put('chDl2', chartDeadlines());
    function bindMore() { var more = $('chBudMore'); if (more) more.addEventListener('click', function () { state.chartsAll = !state.chartsAll; put('chBud', chartBudget()); bindMore(); }); }
    bindMore();
  }
  /** Dinero listo para liquidar (gastos revisados, neto) de una persona de «pending». */
  function readyOf(p) { return Math.round(p.items.filter(function (i) { return i.review === 'Revisado'; }).reduce(function (a, i) { return a + (Number(i.net) || 0); }, 0) * 100) / 100; }
  function daysText(n) { n = Number(n); return n === 0 ? 'hoy' : (n === 1 ? 'mañana' : (n > 1 ? 'en ' + n + ' días' : 'vencido hace ' + Math.abs(n) + (Math.abs(n) === 1 ? ' día' : ' días'))); }
  function revFiltered() { return (state.rep.porRevisar || []).filter(function (x) { return filtMatch(state.rf, x); }); }
  function drawRevList() {
    var all = state.rep.porRevisar || [], list = revFiltered(), html = '';
    var filtered = list.length !== all.length, tot = list.reduce(function (a, x) { return a + (Number(x.amount) || 0); }, 0);
    var pp = state.rf.person && (state.rep.pending || []).filter(function (p) { return p.person === state.rf.person; })[0], pready = pp ? readyOf(pp) : 0;
    if (pready > 0) html += '<div class="note strip"><span>' + esc(state.rf.person) + ': <b>' + fmt(pready) + ' €</b> listos para liquidar</span><button id="goLiq" class="abtn go" type="button">Ir a liquidar</button></div>';
    var wide = state.wide;
    if (wide) { var vis = {}; list.forEach(function (x) { vis[x.id] = 1; }); Object.keys(state.sel).forEach(function (k) { if (!vis[k]) delete state.sel[k]; }); }
    html += '<div class="sec"><span>' + (filtered ? 'Por revisar · ' + list.length + ' de ' + all.length : 'Por revisar') + '</span>' + (wide ? '<span id="selBar" class="selbar"></span>' : (list.length > 1 ? '<button class="abtn go" id="apAll" type="button">Aprobar ' + (filtered ? 'estos ' : 'los ') + list.length + '</button>' : '')) + '</div>';
    if (filtered && list.length) html += '<p class="muted small rfsum">' + list.length + ' gastos · ' + fmt(tot) + ' €</p>';
    if (!all.length) html += '<p class="empty">No hay gastos por revisar.</p>';
    else if (!list.length) html += '<p class="empty">Ningún gasto cumple los filtros.</p><div class="acts" style="justify-content:center;margin-top:0"><button id="rfClear2" class="abtn link" type="button">Quitar filtros</button></div>';
    else if (wide) {
      html += '<div class="tblw"><table class="gt" id="rvTable"><thead><tr><th class="tdck"><input type="checkbox" id="selAll" aria-label="Marcar todos los visibles"></th><th></th><th>Fecha</th><th>Persona</th><th>Proveedor / concepto</th><th class="tdev">Evento</th><th class="tddoc">Documento</th><th class="tdamt">Importe</th><th>Acciones</th></tr></thead><tbody>'
        + list.map(revRowHtml).join('') + '</tbody></table></div>';
    } else list.forEach(function (x) { html += revCardHtml(x); });
    $('rfList').innerHTML = html;
    var clr2 = $('rfClear2'); if (clr2) clr2.addEventListener('click', function () { var o = newF(); FKEYS.forEach(function (k) { state.rf[k] = o[k]; }); renderRev(); });
    var gl = $('goLiq'); if (gl) gl.addEventListener('click', function () { goLiquidar(state.rf.person); });
    var apAllFn = function () {
      var what = filtered ? 'los ' + list.length + ' gastos filtrados (' + fmt(tot) + ' €)' : 'los ' + list.length + ' gastos (' + fmt(tot) + ' €)';
      if (window.confirm('¿Aprobar ' + what + '? Hazlo solo si has mirado los justificantes.')) review(list.map(function (x) { return x.id; }), 'Revisado', '');
    };
    var btn = $('apAll'); if (btn) btn.addEventListener('click', apAllFn);
    if (wide) {
      Array.prototype.forEach.call($('rfList').querySelectorAll('tr.trow'), bindRow);
      var sa = $('selAll'); if (sa) sa.addEventListener('change', function () { list.forEach(function (x) { if (sa.checked) state.sel[x.id] = 1; else delete state.sel[x.id]; }); Array.prototype.forEach.call($('rfList').querySelectorAll('.rck'), function (c) { c.checked = sa.checked; }); selPaint(list, apAllFn); });
      selPaint(list, apAllFn);
    } else Array.prototype.forEach.call($('rfList').querySelectorAll('.acard'), bindCard);
  }
  /** Tarjeta de un gasto por revisar (móvil). */
  function revCardHtml(x) {
    var fl = files(x.files);
    return '<div class="acard" data-id="' + esc(x.id) + '"><div class="top1">' + thumbHtml(x, fl) + '<div class="tinfo"><div class="ttl">' + esc(x.supplier || x.concept) + '</div><div class="sub2">' + esc(x.person) + ' · ' + esc(dmy(x.date)) + ' · ' + esc(x.event) + '</div><div class="sub2">' + esc(x.concept) + ' · ' + esc(x.docType || '') + (x.docNumber ? ' nº ' + esc(x.docNumber) : '') + '</div></div><div class="amt">' + fmt(x.amount) + ' €</div></div>'
      + '<div class="acts">' + fileLinks(fl)
      + '<button class="abtn go" data-act="ap" type="button">Aprobar</button><button class="abtn wr" data-act="inc" type="button">Incidencia</button><button class="abtn link" data-act="fix" type="button">Corregir</button></div>'
      + '<div class="inl" hidden><input type="text" placeholder="¿Qué pasa? (ej. falta el NIF)"><button class="abtn wr" data-act="incsave" type="button">Guardar</button></div></div>';
  }
  /** Fila de la tabla (escritorio) + fila extra oculta con el campo de incidencia. */
  function revRowHtml(x, i) {
    var fl = files(x.files);
    return '<tr class="trow' + (i % 2 ? ' odd' : '') + (state.frow === x.id ? ' row-focus' : '') + '" data-id="' + esc(x.id) + '" tabindex="0">'
      + '<td class="tdck"><input type="checkbox" class="rck" aria-label="Marcar"' + (state.sel[x.id] ? ' checked' : '') + '></td>'
      + '<td class="tdth">' + thumbHtml(x, fl) + '</td>'
      + '<td class="nowrap">' + esc(dmy(x.date)) + '</td><td>' + esc(x.person) + '</td>'
      + '<td><div class="ttl">' + esc(x.supplier || x.concept) + '</div><div class="sub2">' + esc(x.concept) + '</div><div class="sub2 xtra">' + esc(x.event) + ' · ' + esc(x.docType || '') + (x.docNumber ? ' nº ' + esc(x.docNumber) : '') + '</div></td>'
      + '<td class="sub2 tdev">' + esc(x.event) + '</td>'
      + '<td class="sub2 tddoc">' + esc(x.docType || '') + (x.docNumber ? '<br>nº ' + esc(x.docNumber) : '') + '</td>'
      + '<td class="tdamt">' + fmt(x.amount) + ' €</td>'
      + '<td class="tdact"><button class="abtn go xs" data-act="ap" type="button">Aprobar</button><button class="abtn wr xs" data-act="inc" type="button">Incidencia</button><button class="abtn link xs" data-act="fix" type="button">Corregir</button>' + fileLinks(fl, true) + '</td></tr>'
      + '<tr class="rinl" hidden><td colspan="9"><div class="inl"><input type="text" placeholder="¿Qué pasa? (ej. falta el NIF)"><button class="abtn wr" data-act="incsave" type="button">Guardar</button></div></td></tr>';
  }
  /** Barra de selección de la tabla: «N seleccionados · X €» + «Aprobar seleccionados» (una sola llamada a review con todos los ids); sin selección, el botón «Aprobar los N» de siempre. */
  function selPaint(list, apAllFn) {
    var bar = $('selBar'); if (!bar) return;
    var ids = Object.keys(state.sel), tot = 0; ids.forEach(function (id) { var it = findItem(id); if (it) tot += Number(it.amount) || 0; });
    bar.innerHTML = ids.length ? '<span>' + ids.length + ' seleccionado' + (ids.length === 1 ? '' : 's') + ' · ' + fmt(tot) + ' €</span><button id="apSel" class="abtn go xs" type="button">Aprobar seleccionados</button>'
      : (list.length > 1 ? '<button class="abtn go xs" id="apAll" type="button">Aprobar los ' + list.length + '</button>' : '');
    var sa = $('selAll'); if (sa) { sa.checked = !!ids.length && ids.length === list.length; sa.indeterminate = !!ids.length && ids.length < list.length; }
    var b = $('apSel'); if (b) b.addEventListener('click', function () { review(Object.keys(state.sel), 'Revisado', ''); });
    var b2 = $('apAll'); if (b2 && apAllFn) b2.addEventListener('click', apAllFn);
  }
  function goLiquidar(person) {
    var box = state.wide ? $('revRight') : $('tab-liq');
    if (!state.wide) selectTab('liq');
    var c = box && Array.prototype.filter.call(box.querySelectorAll('.acard[data-p]'), function (x) { return x.dataset.p === person; })[0];
    if (c) { c.scrollIntoView({ block: 'start' }); c.classList.add('flash'); setTimeout(function () { c.classList.remove('flash'); }, 2500); }
  }
  /** Enlaces «Ver justificante» (uno por archivo) para la fila de acciones de una tarjeta; xs = botones pequeños (tablas). */
  function fileLinks(fl, xs) { return fl.map(function (u, k) { return '<a class="abtn link' + (xs ? ' xs' : '') + '" target="_blank" rel="noopener" href="' + esc(u) + '">Ver justificante' + (fl.length > 1 ? ' ' + (k + 1) : '') + '</a>'; }).join(''); }
  /** Acciones de un gasto. el = tarjeta, fila o visor; inl = el bloque .inl con el campo de incidencia (puede estar fuera de el, en la fila extra de la tabla); box = lo que se muestra/oculta (por defecto el propio .inl). */
  function bindActs(el, id, inl, box) {
    box = box || inl;
    if (inl) inl.querySelector('input').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); inl.querySelector('[data-act="incsave"]').click(); } });
    var btns = Array.prototype.slice.call(el.querySelectorAll('[data-act]'));
    if (box && !el.contains(box)) btns = btns.concat(Array.prototype.slice.call(box.querySelectorAll('[data-act]')));
    btns.forEach(function (b) {
      b.addEventListener('click', function () {
        var a = b.dataset.act;
        if (a === 'ap') review([id], 'Revisado', '');
        else if (a === 'unap') review([id], '', '');
        else if (a === 'fix') { var it = findItem(id); if (it) { closeViewer(); openFix(it); } }
        else if (a === 'void') { var iv = findItem(id); if (iv) voidDlg(iv); }
        else if (a === 'unliq') { var iu = findItem(id); if (iu) unliqDlg(iu); }
        else if (a === 'inc') { if (!inl) return; box.hidden = !box.hidden; if (!box.hidden) inl.querySelector('input').focus(); }
        else if (a === 'incsave') { var n = inl.querySelector('input').value.trim(); if (!n) { toast('Escribe qué pasa con el gasto.'); return; } review([id], 'Incidencia', n); }
      });
    });
    Array.prototype.forEach.call(el.querySelectorAll('.th[data-th]'), function (t) { t.addEventListener('click', function () { openViewer(t.dataset.id || id, 0); }); });
    thObserve(el);
  }
  function bindCard(c) { bindActs(c, c.dataset.id, c.querySelector('.inl')); }
  function bindRow(tr) {
    var id = tr.dataset.id, nx = tr.nextElementSibling, inlRow = nx && nx.classList.contains('rinl') ? nx : null;
    bindActs(tr, id, inlRow ? inlRow.querySelector('.inl') : null, inlRow);
    tr.addEventListener('focus', function () { setFocusRow(tr, false); });
    var ck = tr.querySelector('.rck'); if (ck) ck.addEventListener('change', function () { toggleSel(id, ck.checked); });
  }
  function toggleSel(id, on) { if (on) state.sel[id] = 1; else delete state.sel[id]; selPaint(revFiltered()); }
  function setFocusRow(tr, scroll) {
    Array.prototype.forEach.call(document.querySelectorAll('tr.row-focus'), function (t) { if (t !== tr) t.classList.remove('row-focus'); });
    tr.classList.add('row-focus'); state.frow = tr.dataset.id;
    if (scroll) { try { tr.focus({ preventScroll: true }); } catch (e) { tr.focus(); } tr.scrollIntoView({ block: 'nearest' }); }
  }

  /* ---------- miniaturas de justificantes (adminThumb, solo v38) ---------- */
  var THUMBS = new Map(), THNAME = {}, thLoading = {}, thBytes = 0, thObs = null;
  function thGet(did) {
    if (THUMBS.has(did)) return THUMBS.get(did);
    var v = null; try { v = sessionStorage.getItem('ga.th.' + did); if (v && !THNAME[did]) THNAME[did] = sessionStorage.getItem('ga.thn.' + did) || ''; } catch (e) { v = null; }
    if (v) { THUMBS.set(did, v); return v; }
    return null;
  }
  /** Guarda en memoria y, si cabe (~2 MB en total, nada mayor de 400 KB), en sessionStorage. Si setItem falla, se ignora. */
  function thStore(did, data) {
    THUMBS.set(did, data);
    if (data === 'fail' || data.length > 400000 || thBytes + data.length > 1800000) return;
    try { sessionStorage.setItem('ga.th.' + did, data); thBytes += data.length; if (THNAME[did]) sessionStorage.setItem('ga.thn.' + did, THNAME[did]); } catch (e) {}
  }
  /** Pinta la miniatura en todos los huecos de ese archivo; si falló, deja un icono de documento enlazado a Drive. */
  function thPaint(did, data) {
    Array.prototype.forEach.call(document.querySelectorAll('.th[data-th="' + did + '"]'), function (b) {
      if (data && data !== 'fail') { var n = b.querySelector('.thn'); b.innerHTML = '<img alt="" src="' + esc(data) + '">' + (n ? n.outerHTML : ''); return; }
      var a = document.createElement('a'); a.className = 'th tha'; a.href = b.dataset.url; a.target = '_blank'; a.rel = 'noopener'; a.setAttribute('aria-label', 'Ver justificante en Drive'); a.innerHTML = ICO_DOC;
      b.parentNode.replaceChild(a, b);
    });
  }
  function thLoad(did, url) {
    var cached = thGet(did); if (cached) { thPaint(did, cached); return Promise.resolve(cached); }
    if (!v38() || !/^https:\/\/drive\.google\.com\//.test(String(url || ''))) return Promise.resolve(null);
    if (thLoading[did]) return thLoading[did];
    thLoading[did] = api({ action: 'adminThumb', url: url }).then(function (res) {
      delete thLoading[did];
      if (res && authErr(res.error)) { srvErr(res); return null; }
      var data = res && res.ok && /^data:image\/[a-z+.-]+;base64,[A-Za-z0-9+/=]+$/.test(String(res.data || '')) ? res.data : 'fail';
      if (res && res.name) THNAME[did] = String(res.name);
      thStore(did, data); thPaint(did, data); return data;
    });
    return thLoading[did];
  }
  /** Carga las miniaturas solo cuando entran en pantalla. */
  function thObserve(root) {
    var els = root.querySelectorAll('.th[data-th]'); if (!els.length) return;
    if (!('IntersectionObserver' in window)) { Array.prototype.forEach.call(els, function (b) { thLoad(b.dataset.th, b.dataset.url); }); return; }
    if (!thObs) thObs = new IntersectionObserver(function (entries) { entries.forEach(function (en) { if (en.isIntersecting) { thObs.unobserve(en.target); thLoad(en.target.dataset.th, en.target.dataset.url); } }); }, { rootMargin: '150px' });
    Array.prototype.forEach.call(els, function (b) { thObs.observe(b); });
  }
  /** Hueco de miniatura 44×44 del primer justificante: botón (abre el visor) o, sin v38 / si falló, icono enlazado a Drive. */
  function thumbHtml(x, fl) {
    if (!fl.length) return '';
    var u = fl[0], did = driveId(u), cached = thGet(did);
    if (!v38() || cached === 'fail') return '<a class="th tha" href="' + esc(u) + '" target="_blank" rel="noopener" aria-label="Ver justificante en Drive">' + ICO_DOC + '</a>';
    return '<button class="th" type="button" data-id="' + esc(x.id) + '" data-th="' + esc(did) + '" data-url="' + esc(u) + '" aria-label="Ver justificante">' + (cached ? '<img alt="" src="' + esc(cached) + '">' : ICO_DOC) + (fl.length > 1 ? '<span class="thn">' + fl.length + '</span>' : '') + '</button>';
  }

  /* ---------- visor del justificante (#viewer: pantalla completa en móvil, panel derecho de 420 px en escritorio) ---------- */
  function openViewer(id, k) {
    var it = findItem(id); if (!it) return;
    var fl = files(it.files); if (!fl.length) return;
    k = Math.max(0, Math.min(fl.length - 1, Number(k) || 0)); state.viewer = { id: id, k: k };
    var u = fl[k], did = driveId(u), data = thGet(did), canAct = it.status !== 'Liquidado' && it.status !== 'Anulado' && it.review !== 'Revisado';
    var img = function (d) { return d && d !== 'fail' ? '<img alt="Justificante" src="' + esc(d) + '">' : '<div class="vwno">' + ICO_DOC + '<span>' + (v38() ? 'Vista previa no disponible: abre el archivo en Drive' : 'Disponible al desplegar la versión 38 del servidor') + '</span></div>'; };
    var h = '<div class="vwhd"><div><div class="ttl">' + esc(it.supplier || it.concept) + '</div><div class="sub2">' + esc(it.person) + ' · ' + esc(dmy(it.date)) + ' · ' + fmt(it.amount) + ' €</div></div><button id="vwClose" class="abtn link xs" type="button">Cerrar</button></div>'
      + '<div class="vwimg" id="vwImg">' + (data || !v38() ? img(data) : '<div class="vwno"><div class="aispin"></div><span>Cargando…</span></div>') + '</div>'
      + '<div class="sub2" id="vwName">' + esc(THNAME[did] || 'Justificante') + (fl.length > 1 ? ' · ' + (k + 1) + ' de ' + fl.length : '') + '</div>'
      + '<div class="acts" style="margin-top:0"><a class="abtn link" target="_blank" rel="noopener" href="' + esc(u) + '">Abrir en Drive</a>'
      + (fl.length > 1 ? '<button id="vwPrev" class="abtn link" type="button"' + (k > 0 ? '' : ' disabled') + '>Anterior</button><button id="vwNext" class="abtn link" type="button"' + (k < fl.length - 1 ? '' : ' disabled') + '>Siguiente</button>' : '') + '</div>'
      + (canAct ? '<div class="acts" style="margin-top:4px;padding-top:10px;border-top:1px solid var(--line)"><button class="abtn go" data-act="ap" type="button">Aprobar</button><button class="abtn wr" data-act="inc" type="button">Incidencia</button><button class="abtn link" data-act="fix" type="button">Corregir</button></div>'
        + '<div class="inl" hidden><input type="text" placeholder="¿Qué pasa? (ej. falta el NIF)"><button class="abtn wr" data-act="incsave" type="button">Guardar</button></div>' : '');
    var v = $('viewer'), box = v.querySelector('.vwbox'), wasOpen = !v.hidden;
    box.innerHTML = h; v.hidden = false; document.body.classList.add('viewer-open'); touch();
    if (!wasOpen) state.vwFrom = document.activeElement;
    $('vwClose').addEventListener('click', closeViewer);
    var pv = $('vwPrev'), nx = $('vwNext');
    if (pv) pv.addEventListener('click', function () { openViewer(id, k - 1); });
    if (nx) nx.addEventListener('click', function () { openViewer(id, k + 1); });
    bindActs(box, id, box.querySelector('.inl'));
    v.addEventListener('click', vwBackdrop);
    if (!data && v38()) thLoad(did, u).then(function (d) {
      if (!state.viewer || state.viewer.id !== id || state.viewer.k !== k) return;
      var im = $('vwImg'); if (im) im.innerHTML = img(d);
      var nm = $('vwName'); if (nm && THNAME[did]) nm.textContent = THNAME[did] + (fl.length > 1 ? ' · ' + (k + 1) + ' de ' + fl.length : '');
    });
    if (!wasOpen) { var cb = $('vwClose'); if (cb) try { cb.focus(); } catch (e) {} }
  }
  function vwBackdrop(e) { if (e.target === $('viewer')) closeViewer(); }
  function closeViewer() {
    var v = $('viewer'); if (!v || v.hidden) { state.viewer = null; return; }
    v.hidden = true; v.classList.remove('vwfac'); document.body.classList.remove('viewer-open'); state.viewer = null; v.removeEventListener('click', vwBackdrop);
    if (state.vwFrom && state.vwFrom.focus && document.body.contains(state.vwFrom)) try { state.vwFrom.focus(); } catch (e) {}
    state.vwFrom = null;
  }
  /** Busca un gasto por id en lo que ya está cargado (por revisar, pendientes con incidencia, histórico). */
  function findItem(id) {
    var r = state.rep, hit = (r.porRevisar || []).filter(function (x) { return x.id === id; })[0];
    if (!hit) (r.pending || []).forEach(function (p) { p.items.forEach(function (i) { if (i.id === id) hit = Object.assign({ person: p.person }, i); }); });
    if (!hit && state.hist) hit = state.hist.items.filter(function (x) { return x.id === id; })[0];
    return hit || null;
  }


  /* ---------- pestaña Bandeja (v40): documentos que llegan por correo (etiqueta de Gmail) o subidos aquí, leídos por la IA, para registrar o descartar ---------- */
  function v40() { return !!(state.rep && Number(state.rep.version) >= 40); }
  function paintBjTab() {
    var b = document.querySelector('.tab[data-tab="bj"]'); if (!b) return;
    b.hidden = !v40();
    var bd = document.querySelector('.tab[data-tab="doc"]'); if (bd) { bd.hidden = !(state.rep && Number(state.rep.version) >= 46); if (bd.hidden && state.tab === 'doc') selectTab('pan'); }
    var n = state.bj ? state.bj.pending.length : (state.rep && state.rep.inbox ? Number(state.rep.inbox.pending) || 0 : 0);
    $('nBj').textContent = n ? '(' + n + ')' : '';
    if (!v40() && state.tab === 'bj') selectTab('rev');
    var bf = document.querySelector('.tab[data-tab="fac"]'); if (bf) { bf.hidden = !v48(); if (bf.hidden && state.tab === 'fac') selectTab('pan'); }
  }
  function loadBj(quiet) {
    if (!v40()) return Promise.resolve();
    if (!quiet && !state.bj) $('tab-bj').innerHTML = '<p class="empty">Cargando la bandeja…</p>';
    return api({ action: 'adminInboxList' }).then(function (res) {
      if (!res || !res.ok) { if (!state.bj) $('tab-bj').innerHTML = '<p class="empty">' + esc(srvErr(res, 'No se pudo cargar la bandeja')) + '</p>'; return; }
      state.bj = res; paintBjTab(); if (state.tab === 'bj' && !editingIn('tab-bj')) renderBj();
    });
  }
  var BJ_ST = { 'Registrado': 'paid', 'Descartado': '', 'Excel 2026': 'local', 'Factura emitida': 'local', 'Sin adjunto': 'pend' };
  function bjRead(it) { return it.read || {}; }
  function bjTitle(it) { var r = bjRead(it); return r.proveedor || it.name || it.subject || 'Documento'; }
  function bjCard(it) {
    var r = bjRead(it), did = driveId(it.url), cached = did ? thGet(did) : '';
    var th = it.url ? '<a class="th tha bjth" href="' + esc(it.url) + '" target="_blank" rel="noopener" aria-label="Abrir el documento en Drive"' + (did && v38() && cached !== 'fail' ? ' data-th="' + esc(did) + '" data-url="' + esc(it.url) + '"' : '') + '>' + (cached && cached !== 'fail' ? '<img alt="" src="' + esc(cached) + '">' : ICO_DOC) + '</a>' : '';
    var line2 = [r.tipoDocumento, r.numeroDocumento ? 'nº ' + r.numeroDocumento : '', r.nifEmisor ? 'NIF ' + r.nifEmisor : '', r.concepto].filter(Boolean).map(esc).join(' · ');
    var src = /^Correo/.test(it.origin || '') ? (/automático/.test(it.origin) ? 'Encontrada en el correo de ' : 'Correo de ') + esc(it.from || '¿?') + (it.subject ? ' · «' + esc(it.subject) + '»' : '') : 'Subido desde administración';
    var flags = (it.flags || []).map(function (f) { return '<li class="bjf ' + esc(f.k) + '">' + esc(f.t) + '</li>'; }).join('');
    var hasBad = (it.flags || []).some(function (f) { return f.k === 'bad'; });
    return '<div class="card bjc' + (hasBad ? ' bjbad' : '') + '" data-bj="' + esc(it.id) + '"><div class="bjtop">' + th + '<div class="bjtx">'
      + '<div class="bjh"><b>' + esc(bjTitle(it)) + '</b>' + (r.total != null ? '<span class="bjamt">' + fmt(r.total) + (r.moneda && r.moneda !== 'EUR' ? ' ' + esc(r.moneda) : ' €') + '</span>' : '') + '</div>'
      + '<div class="muted small" style="margin:2px 0">' + (r.fecha || r.fechaLeida ? esc(dmy(r.fecha || r.fechaLeida)) + (line2 ? ' · ' : '') : '') + line2 + '</div>'
      + '<div class="muted small" style="margin:2px 0">' + src + ' · llegó ' + esc(dmy(it.arrived, true)) + '</div></div></div>'
      + (flags ? '<ul class="bjfl">' + flags + '</ul>' : '')
      + '<div class="acts"><button class="abtn go" data-bjact="reg" type="button">Registrar gasto</button>' + (it.guess && it.guess !== 'equipo' ? '<button class="abtn link" data-bjact="nop" type="button">No es del equipo</button>' : '') + '<button class="abtn link" data-bjact="dis" type="button">Descartar</button>'
      + '<details class="bjmore"><summary class="abtn link">Más</summary><div class="bjmenu">'
      + '<button class="abtn link" data-bjact="x26" type="button">Lo paso al Excel 2026</button><button class="abtn link" data-bjact="emi" type="button">Es una factura emitida</button>'
      + (!it.read ? '' : '<button class="abtn link" data-bjact="read" type="button">Volver a leer con la IA</button>')
      + (it.mailUrl ? '<a class="abtn link" href="' + esc(it.mailUrl) + '" target="_blank" rel="noopener">Ver el correo</a>' : '')
      + (it.url ? '<a class="abtn link" href="' + esc(it.url) + '" target="_blank" rel="noopener">Abrir en Drive</a>' : '') + '</div></details>'
      + (!it.read ? '<button class="abtn link" data-bjact="read" type="button">Leer con la IA</button>' : '') + '</div></div>';
  }
  function bjDone(it) {
    var undo = it.status !== 'Registrado' && it.status !== 'Sin adjunto';
    return '<li class="bjd"><span class="pill ' + (BJ_ST[it.status] || '') + '">' + esc(it.status) + '</span> <b>' + esc(bjTitle(it)) + '</b>'
      + (it.read && it.read.total != null ? ' · ' + fmt(it.read.total) + ' €' : '') + (it.expense ? ' · gasto ' + esc(it.expense) : '')
      + '<div class="muted small" style="margin:2px 0">' + (/^Correo/.test(it.origin || '') ? esc(it.from || '') + (it.subject ? ' · «' + esc(it.subject) + '»' : '') : 'Subido') + (it.note ? ' · ' + esc(it.note) : '') + (it.resolved ? ' · ' + esc(dmy(it.resolved, true)) : '') + '</div>'
      + '<div class="acts" style="margin-top:4px">' + (it.mailUrl ? '<a class="abtn link xs" href="' + esc(it.mailUrl) + '" target="_blank" rel="noopener">Ver el correo</a>' : '') + (it.url ? '<a class="abtn link xs" href="' + esc(it.url) + '" target="_blank" rel="noopener">Abrir en Drive</a>' : '')
      + (undo ? '<button class="abtn link xs" data-bjundo="' + esc(it.id) + '" type="button">Devolver a pendientes</button>' : '') + '</div></li>';
  }
  function renderBj() {
    var el = $('tab-bj'); if (!el) return;
    if (!v40()) { el.innerHTML = ''; return; }
    if (!state.bj) { el.innerHTML = '<p class="empty">Cargando la bandeja…</p>'; if (!state.bjLoading) { state.bjLoading = true; loadBj(true).then(function () { state.bjLoading = false; }, function () { state.bjLoading = false; }); } return; }
    var b = state.bj, c = b.cfg || {}, ai = state.rep.ai || {};
    var h = '<div class="card bjhead"><h2 style="margin:0 0 4px">Bandeja de documentos</h2>'
      + '<p class="muted small">Llegan aquí los PDF y fotos de los correos con la etiqueta <b>«' + esc(c.label || '') + '»</b> de Gmail' + (c.auto ? ', las facturas que encuentra solas en todo tu correo (desde el ' + esc(dmy(c.autoFrom)) + ')' : '') + ' y lo que subas desde aquí. La IA los lee y avisa de lo importante; tú decides si se registran como gasto. No se borra nada.</p>'
      + '<p class="muted small" style="margin:0 0 8px">Lectura automática del correo (cada hora): <b>' + (c.on ? 'activada' : 'apagada') + '</b>' + (c.last ? ' · última revisión ' + esc(dmy(c.last, true)) : '') + (ai.enabled ? '' : ' · <span class="aiwarn" style="color:var(--warn)">la lectura con IA está apagada: los documentos entran sin leer</span>') + '</p>'
      + '<div class="acts"><button id="bjNueva" class="abtn go" type="button">Nueva factura recibida</button><button id="bjScan" class="abtn" type="button">Revisar el correo ahora</button><label class="abtn link bjup">Subir documentos<input id="bjFile" type="file" accept="application/pdf,image/jpeg,image/png" multiple hidden></label>'
      + '<button id="bjAuto" class="abtn link" type="button">' + (c.on ? 'Apagar la lectura automática' : 'Activar la lectura automática') + '</button>'
      + '<button id="bjFind" class="abtn link" type="button">' + (c.auto ? 'Dejar de buscar facturas en todo el correo' : 'Buscar facturas solas en todo el correo') + '</button></div><div id="bjMsg" class="msg"></div></div>';
    var isPers = function (x) { return x.guess === 'personal' || x.guess === 'nofactura'; }, team = b.pending.filter(function (x) { return !isPers(x); }), pers = b.pending.filter(isPers);
    h += team.length ? '<h3 class="bjsec">Pendientes (' + team.length + ')</h3>' + team.map(bjCard).join('') : '<p class="empty">No hay documentos pendientes' + (pers.length ? ' del equipo' : '') + '.</p>';
    if (pers.length) h += '<details class="card bjpers"' + (state.bjPersOpen ? ' open' : '') + '><summary><b>Posibles facturas personales (' + pers.length + ')</b> <span class="muted small">no van a nombre del club o no parecen facturas</span></summary>'
      + '<p class="muted small" style="margin:8px 0">Las ha encontrado la búsqueda automática y no están a nombre del club (o no parecen facturas). Si alguna es del equipo, regístrala; si no, descártala.</p>'
      + '<div class="acts" style="margin-bottom:8px"><button id="bjPersAll" class="abtn link" type="button">Descartar todas</button></div>' + pers.map(bjCard).join('') + '</details>';
    if (b.done.length) h += '<details class="card bjdone"' + (state.bjDoneOpen ? ' open' : '') + '><summary><b>Resueltos recientes (' + b.done.length + ')</b></summary><ul class="bjdl">' + b.done.map(bjDone).join('') + '</ul></details>';
    el.innerHTML = h;
    thObserve(el);
    $('bjScan').addEventListener('click', bjScan);
    $('bjFile').addEventListener('change', function () { bjUpload(this.files); this.value = ''; });
    $('bjNueva').addEventListener('click', nuevaFactura);
    $('bjAuto').addEventListener('click', function () {
      busy(true, 'Guardando…'); touch();
      api({ action: 'adminInboxConfig', on: !c.on }).then(function (res) {
        busy(false);
        if (!res || !res.ok) { msg('bjMsg', srvErr(res, 'No se pudo cambiar'), false); return; }
        b.cfg = res.cfg; renderBj(); toast(res.cfg.on ? 'Lectura automática activada: el correo se revisa cada hora.' : 'Lectura automática apagada.');
      });
    });
    var dd = el.querySelector('.bjdone'); if (dd) dd.addEventListener('toggle', function () { state.bjDoneOpen = dd.open; });
    var dp = el.querySelector('.bjpers'); if (dp) dp.addEventListener('toggle', function () { state.bjPersOpen = dp.open; });
    $('bjFind').addEventListener('click', function () {
      busy(true, 'Guardando…'); touch();
      api({ action: 'adminInboxConfig', auto: !c.auto }).then(function (res) {
        busy(false);
        if (!res || !res.ok) { msg('bjMsg', srvErr(res, 'No se pudo cambiar'), false); return; }
        b.cfg = res.cfg; renderBj(); toast(res.cfg.auto ? 'Buscaré facturas en todo el correo desde el ' + dmy(res.cfg.autoFrom) + '. Pulsa «Revisar el correo ahora» para empezar.' : 'Búsqueda en todo el correo apagada: solo se lee la etiqueta.');
      });
    });
    var pa = $('bjPersAll'); if (pa) pa.addEventListener('click', function () {
      if (!confirm('¿Descartar las ' + pers.length + ' posibles facturas personales? Quedan en «Resueltos» y se pueden devolver.')) return;
      busy(true, 'Descartando…'); touch();
      pers.reduce(function (pr, it) { return pr.then(function () { return api({ action: 'adminInboxResolve', id: it.id, status: 'Descartado', note: 'No es del equipo (personal)' }); }); }, Promise.resolve())
        .then(function () { busy(false); bjAfter('Descartadas como personales.'); });
    });
    Array.prototype.forEach.call(el.querySelectorAll('[data-bjundo]'), function (bt) { bt.addEventListener('click', function () { bjResolve(bt.dataset.bjundo, 'Pendiente', '', 'Devuelto a pendientes.'); }); });
    Array.prototype.forEach.call(el.querySelectorAll('.bjc'), function (card) {
      var id = card.dataset.bj, it = b.pending.filter(function (x) { return x.id === id; })[0];
      Array.prototype.forEach.call(card.querySelectorAll('[data-bjact]'), function (bt) {
        bt.addEventListener('click', function () {
          var a = bt.dataset.bjact; touch();
          if (a === 'reg') bjRegister(it);
          else if (a === 'dis') openReason({ title: 'Descartar documento', ok: 'Sí, descartar', ph: 'ej. no es del equipo, publicidad, ya registrada',
            intro: '<p class="muted small" style="margin:0 0 8px"><b>' + esc(bjTitle(it)) + '</b></p><p class="muted small">Sale de pendientes y queda en «Resueltos» con tu motivo (puedes devolverlo). El archivo sigue en Drive.</p>',
            call: function (why) { return { action: 'adminInboxResolve', id: id, status: 'Descartado', note: why }; },
            after: function () { bjAfter('Documento descartado.'); } });
          else if (a === 'nop') bjResolve(id, 'Descartado', 'No es del equipo (personal)', 'Descartada: no es del equipo.');
          else if (a === 'x26') bjResolve(id, 'Excel 2026', 'Pasa al Excel IVA 2026', 'Marcado para el Excel IVA 2026: apúntalo allí.');
          else if (a === 'emi') bjResolve(id, 'Factura emitida', 'Factura emitida por el club', 'Marcado como factura emitida: si falta, regístrala en Impuestos.');
          else if (a === 'read') { busy(true, 'Leyendo con la IA…'); api({ action: 'adminInboxRead', id: id }).then(function (res) { busy(false); if (!res || !res.ok) { toast(srvErr(res, 'No se pudo leer')); return; } bjAfter('Documento leído.'); }); }
        });
      });
    });
  }
  function bjAfter(t) { busy(true, 'Actualizando…'); return loadBj(true).then(function () { busy(false); renderBj(); refreshBg(); if (t) toast(t); }); }
  function bjResolve(id, st, note, t) {
    busy(true, 'Guardando…'); touch();
    api({ action: 'adminInboxResolve', id: id, status: st, note: note }).then(function (res) { busy(false); if (!res || !res.ok) { toast(srvErr(res, 'No se pudo guardar')); return; } bjAfter(t); });
  }
  /** Revisa el correo por tandas (el servidor para a los ~40 s y dice more:true). */
  function bjScan() {
    var added = 0, rep = 0, round = 0;
    busy(true, 'Revisando el correo…'); touch();
    (function step() {
      api({ action: 'adminInboxScan' }).then(function (res) {
        if (!res || !res.ok) { busy(false); msg('bjMsg', srvErr(res, 'No se pudo revisar el correo'), false); return; }
        added += res.added || 0; rep += res.repeated || 0; round++;
        if (res.created) { busy(false); msg('bjMsg', res.message, true); bjAfter(); return; }
        if (res.more && round < 8) { $('busyText').textContent = 'Revisando el correo… ' + added + ' documento' + (added === 1 ? '' : 's') + ' nuevo' + (added === 1 ? '' : 's'); step(); return; }
        busy(false); bjAfter(added ? added + ' documento' + (added === 1 ? '' : 's') + ' nuevo' + (added === 1 ? '' : 's') + ' en la bandeja.' + (res.more ? ' Quedan más: vuelve a pulsar.' : '') : 'No hay documentos nuevos en el correo.' + (rep ? ' (' + rep + ' repetido' + (rep === 1 ? '' : 's') + ')' : ''));
      });
    })();
  }
  function bjUpload(fl) {
    fl = Array.prototype.slice.call(fl || []); if (!fl.length) return;
    if (fl.length > 8) { msg('bjMsg', 'Sube como mucho 8 archivos a la vez.', false); return; }
    var big = fl.filter(function (f) { return f.size > 10 * 1024 * 1024; })[0]; if (big) { msg('bjMsg', 'Pesa más de 10 MB: ' + big.name, false); return; }
    busy(true, 'Subiendo y leyendo ' + fl.length + ' documento' + (fl.length > 1 ? 's' : '') + '…'); touch();
    Promise.all(fl.map(function (f) { return new Promise(function (ok) { var fr = new FileReader(); fr.onload = function () { ok({ name: f.name, mime: f.type, base64: String(fr.result).split(',')[1] }); }; fr.onerror = function () { ok(null); }; fr.readAsDataURL(f); }); })).then(function (arr) {
      if (arr.some(function (x) { return !x; })) { busy(false); msg('bjMsg', 'No se pudo leer algún archivo.', false); return; }
      api({ action: 'adminInboxUpload', files: arr }).then(function (res) {
        busy(false);
        if (!res || !res.ok) { msg('bjMsg', srvErr(res, 'No se pudo subir'), false); return; }
        var rp = res.files.filter(function (x) { return x.repeated; }).length;
        bjAfter((res.files.length - rp) + ' documento' + (res.files.length - rp === 1 ? '' : 's') + ' en la bandeja.' + (rp ? ' ' + rp + ' ya estaba' + (rp > 1 ? 'n' : '') + '.' : ''));
      });
    });
  }
  /** Formulario de registro con lo leído por la IA; se revisa y se guarda como gasto (queda «por revisar» como cualquier otro). */
  function bjRegister(it) {
    var m = state.rep.meta; if (!m || !m.persons) { toast('Falta la versión 40 del servidor.'); return; }
    var r = bjRead(it), ivas = Array.isArray(r.iva) ? r.iva.filter(function (x) { return x && x.tipo != null; }) : [];
    var multi = ivas.length > 1, rate = ivas.length === 1 ? String(Number(ivas[0].tipo)) : '';
    if (rate && ['21', '10', '4', '0'].indexOf(rate) < 0) rate = '';
    var sel = function (id, opts, cur, blank) { return '<select id="' + id + '">' + (blank ? '<option value="">' + blank + '</option>' : '') + opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(cur) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>'; };
    var con = m.concepts.indexOf(r.concepto) >= 0 ? r.concepto : '', dt = m.docTypes.indexOf(r.tipoDocumento) >= 0 ? r.tipoDocumento : m.docTypes[0];
    var club = r.aNombreDelClub === true ? 'Sí' : (r.aNombreDelClub === false ? 'No' : '');
    var fecha = r.fecha || r.fechaLeida || '';
    var ivaHtml = multi ? '<div class="muted small" style="margin:0">Varios tipos de IVA: ' + ivas.map(function (x) { return esc(x.tipo) + ' % (base ' + fmt(x.base) + ' €, cuota ' + fmt(x.cuota) + ' €)'; }).join(' · ') + '. Se guardan tal cual; si no cuadran con el total, el servidor lo dirá.</div>'
      : '<label>IVA' + sel('bjIva', [['21', '21 %'], ['10', '10 %'], ['4', '4 %'], ['0', '0 %']], rate, rate ? '' : 'Elegir…') + '</label>';
    var warn = (it.flags || []).filter(function (f) { return f.k !== 'info'; }).map(function (f) { return '<li class="bjf ' + esc(f.k) + '">' + esc(f.t) + '</li>'; }).join('');
    var h = '<p class="muted small" style="margin:0 0 8px"><b>' + esc(bjTitle(it)) + '</b>' + (it.url ? ' · <a href="' + esc(it.url) + '" target="_blank" rel="noopener">ver el documento</a>' : '') + '</p>'
      + (warn ? '<ul class="bjfl">' + warn + '</ul>' : '')
      + '<div class="frm"><label>¿Quién lo pagó?' + sel('bjPer', m.persons.map(function (p) { return [p, p]; }), 'Tarjeta empresa') + '</label>'
      + '<label>Evento' + sel('bjEv', m.events.map(function (e) { return [e.id, e.label]; }), '', 'Elegir…') + '</label>'
      + '<label>Concepto' + sel('bjCon', m.concepts.map(function (c) { return [c, c]; }), con, con ? '' : 'Elegir…') + '</label>'
      + '<div class="row"><label>Fecha<input id="bjDate" type="date" value="' + esc(fecha) + '"></label><label>Importe total (€)<input id="bjAmt" type="text" inputmode="decimal" value="' + esc(r.total != null ? String(r.total).replace('.', ',') : '') + '"></label></div>'
      + '<div class="row"><label>Proveedor<input id="bjSup" type="text" value="' + esc(r.proveedor || '') + '"></label><label>Nº documento<input id="bjNum" type="text" value="' + esc(r.numeroDocumento || '') + '"></label></div>'
      + '<div class="row"><label>NIF del emisor<input id="bjNif" type="text" value="' + esc(r.nifEmisor || '') + '"></label>' + ivaHtml + '</div>'
      + '<label>Tipo de documento' + sel('bjDt', m.docTypes.map(function (d) { return [d, d]; }), dt) + '</label>'
      + '<label>Factura a nombre del club' + sel('bjClub', [['Sí', 'Sí'], ['No', 'No']], club, club ? '' : 'Elegir…') + '</label>'
      + '<label id="bjIrW"' + (con === m.honorarios ? '' : ' hidden') + '>Retención IRPF (%)<input id="bjIr" type="text" inputmode="decimal" value="0"></label>'
      + '<label>Notas<input id="bjNotes" type="text" maxlength="200" value="' + esc(r.notas || '') + '"></label></div>'
      + '<p class="muted small">Se crea el gasto con este documento adjunto y queda <b>por revisar</b>, como cualquier otro. Revisa sobre todo el evento, el concepto y quién lo pagó.</p>'
      + '<div class="acts"><button id="bjSave" class="abtn go" type="button">Registrar gasto</button><button id="bjCancel" class="abtn link" type="button">Cancelar</button></div><div id="bjFMsg" class="msg"></div>';
    $('fixTitle').textContent = 'Registrar gasto desde la bandeja';
    $('fixBody').innerHTML = h; openModal();
    $('bjCon').addEventListener('change', function () { $('bjIrW').hidden = $('bjCon').value !== m.honorarios; });
    $('bjCancel').addEventListener('click', closeFix);
    $('bjSave').addEventListener('click', function () { bjSave(it, m, multi, ivas, false); });
  }
  function bjSave(it, m, multi, ivas, force) {
    var amt = num($('bjAmt').value), f = function (t) { msg('bjFMsg', t, false); };
    if (!$('bjEv').value) return f('Elige el evento.');
    if (!$('bjCon').value) return f('Elige el concepto.');
    if (!$('bjDate').value) return f('Escribe la fecha.');
    if (isNaN(amt) || amt <= 0) return f('Escribe un importe válido.');
    if (!multi && !$('bjIva').value) return f('Elige el tipo de IVA.');
    if (!$('bjClub').value) return f('Indica si la factura está a nombre del club.');
    var data = { person: $('bjPer').value, eventId: $('bjEv').value, concept: $('bjCon').value, date: $('bjDate').value, amount: amt, supplier: $('bjSup').value.trim(), docNumber: $('bjNum').value.trim(), nif: $('bjNif').value.trim(),
      docType: $('bjDt').value, inClub: $('bjClub').value, notes: $('bjNotes').value.trim(), ivaRate: multi ? 'multi' : $('bjIva').value };
    if (multi) data.ivaBreakdown = ivas.map(function (x) { return { r: Number(x.tipo), b: Number(x.base), c: Number(x.cuota) }; });
    if (data.concept === m.honorarios) { var ir = num($('bjIr').value); if (isNaN(ir)) return f('Escribe la retención de IRPF (0 si no lleva).'); data.irpfRate = ir; }
    busy(true, 'Registrando…'); touch();
    api({ action: 'adminInboxRegister', id: it.id, data: data, force: force === true }).then(function (res) {
      busy(false);
      if (res && res.duplicate && !force && /^Ya hay un gasto de/.test(String(res.message || ''))) { if (window.confirm(res.message + '\n\n¿Registrarlo igualmente?')) bjSave(it, m, multi, ivas, true); return; }
      if (!res || !res.ok) { msg('bjFMsg', res && res.duplicate ? res.message : srvErr(res, 'No se pudo registrar'), false); return; }
      closeFix(); staleHist(); bjAfter('Gasto ' + res.id + ' registrado: ya está en «Revisar».');
    });
  }

  /* ---------- nueva factura recibida (v47.3): se sube, la IA la lee y rellena el desglose; se revisa y se guarda como gasto ---------- */
  function nuevaFactura() {
    var m = state.rep && state.rep.meta; if (!m || !m.persons) { toast('Falta la versión 40 del servidor.'); return; }
    var irc = (state.rep.config && state.rep.config.irpfConcepts) || [m.honorarios, 'Media/Filmaker', 'Social media'];
    var nf = { id: '', url: '', name: '', totalTocado: false };
    var opt = function (arr, cur, blank) { return (blank ? '<option value="">' + blank + '</option>' : '') + arr.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(cur) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join(''); };
    var imp = function (id, lab) { return '<label>' + lab + '<input id="' + id + '" type="text" inputmode="decimal" autocomplete="off"></label>'; };
    var hoy = new Date(); hoy = hoy.getFullYear() + '-' + String(hoy.getMonth() + 1).padStart(2, '0') + '-' + String(hoy.getDate()).padStart(2, '0');
    var h = '<div class="nf">'
      + '<div class="nf-doc"><div id="nfZona" class="nf-zona"><span class="nf-ico" aria-hidden="true">&#8593;</span><p>PDF o foto de la factura. Se lee sola y rellena los campos; después se guarda en Drive junto al gasto.</p>'
      + '<label class="abtn go nf-elegir">Elegir archivo<input id="nfFile" type="file" accept="application/pdf,image/jpeg,image/png" hidden></label></div>'
      + '<div id="nfLeido" class="nf-leido" hidden></div></div>'
      + '<div class="nf-campos frm">'
      + '<div class="row"><label>Fecha de la factura *<input id="nfDate" type="date" value="' + hoy + '"></label><label>Nº de factura<input id="nfNum" type="text"></label></div>'
      + '<div class="row"><label>NIF del proveedor<input id="nfNif" type="text"></label><label>Proveedor *<input id="nfSup" type="text"></label></div>'
      + '<div class="row"><label>Evento *<select id="nfEv">' + opt(m.events.map(function (e) { return [e.id, e.label]; }), '', 'Elegir…') + '</select></label>'
      + '<label>Categoría de gasto *<select id="nfCon">' + opt(m.concepts.map(function (c) { return [c, c]; }), '', 'Elegir…') + '</select></label></div>'
      + '<h3 class="nf-h">Importes</h3>'
      + '<div class="row">' + imp('nfB21', 'Base 21 %') + imp('nfC21', 'Cuota 21 %') + imp('nfB0', 'Base exenta o sin IVA') + '</div>'
      + '<div class="row">' + imp('nfB10', 'Base 10 %') + imp('nfC10', 'Cuota 10 %') + '<label id="nfIrW" hidden>% retención IRPF<input id="nfIr" type="text" inputmode="decimal" value="0"></label><span class="nf-hueco" id="nfIrH"></span></div>'
      + '<div class="row">' + imp('nfB4', 'Base 4 %') + imp('nfC4', 'Cuota 4 %') + imp('nfTot', 'Total factura *') + '</div>'
      + '<p id="nfSuma" class="muted small nf-suma"></p>'
      + '<div class="row"><label>¿Quién lo pagó? *<select id="nfPer">' + opt(m.persons.map(function (p) { return [p, p]; }), 'Tarjeta empresa') + '</select></label>'
      + '<label>Tipo de documento<select id="nfDt">' + opt(m.docTypes.map(function (d) { return [d, d]; }), m.docTypes[0]) + '</select></label></div>'
      + '<div class="row"><label>A nombre del club (IVA deducible) *<select id="nfClub">' + opt([['Sí', 'Sí'], ['No', 'No']], 'Sí') + '</select></label><span class="nf-hueco"></span></div>'
      + '<label>Notas<input id="nfNotes" type="text" maxlength="200"></label></div></div>'
      + '<p class="muted small">El gasto queda <b>por revisar</b>, como cualquier otro. Si cierras sin guardar, el documento se queda en la Bandeja para registrarlo después.</p>'
      + '<div class="acts"><button id="nfSave" class="abtn go" type="button">Guardar factura</button><button id="nfCancel" class="abtn link" type="button">Cancelar</button></div><div id="nfMsg" class="msg"></div>';
    $('fixTitle').textContent = 'Nueva factura recibida';
    $('fixBody').innerHTML = h; $('fix').classList.add('ancho'); openModal();
    var R = [['21', 'nfB21', 'nfC21'], ['10', 'nfB10', 'nfC10'], ['4', 'nfB4', 'nfC4']];
    var val = function (id) { var v = $(id).value.trim(); return v === '' ? null : num(v); };
    var put = function (id, v) { $(id).value = v == null || v === '' || isNaN(v) ? '' : r2(v).toFixed(2).replace('.', ','); };
    function suma() { var s = 0; R.forEach(function (x) { s += (val(x[1]) || 0) + (val(x[2]) || 0); }); s += val('nfB0') || 0; return r2(s); }
    function recalc() {
      var s = suma(); if (!nf.totalTocado && s > 0) put('nfTot', s);
      var t = val('nfTot'), d = t != null && !isNaN(t) ? r2(t - s) : 0;
      $('nfSuma').textContent = s > 0 ? 'Bases + cuotas: ' + fmt(s) + ' €' + (Math.abs(d) > 0.05 ? ' · no cuadra con el total (diferencia ' + fmt(d) + ' €)' : ' · cuadra con el total') : '';
      $('nfSuma').className = 'muted small nf-suma' + (s > 0 && Math.abs(d) > 0.05 ? ' mal' : '');
    }
    R.forEach(function (x) {
      $(x[1]).addEventListener('input', function () { var b = val(x[1]); if (!$(x[2]).dataset.tocado) put(x[2], b != null && !isNaN(b) ? b * Number(x[0]) / 100 : null); recalc(); });
      $(x[2]).addEventListener('input', function () { $(x[2]).dataset.tocado = $(x[2]).value ? '1' : ''; recalc(); });
    });
    $('nfB0').addEventListener('input', recalc);
    $('nfTot').addEventListener('input', function () { nf.totalTocado = !!$('nfTot').value; recalc(); });
    function irpfVis() { var on = irc.indexOf($('nfCon').value) >= 0; $('nfIrW').hidden = !on; $('nfIrH').hidden = on; }
    $('nfCon').addEventListener('change', irpfVis);
    $('nfCancel').addEventListener('click', function () { cerrarNf(); });
    function cerrarNf() { $('fix').classList.remove('ancho'); closeFix(); if (nf.id) { state.bj = null; refreshBg(); } }
    function rellenar(r) {
      r = r || {};
      if (r.fecha) $('nfDate').value = r.fecha;
      if (r.numeroDocumento) $('nfNum').value = r.numeroDocumento;
      if (r.nifEmisor) $('nfNif').value = r.nifEmisor;
      if (r.proveedor) $('nfSup').value = r.proveedor;
      if (m.concepts.indexOf(r.concepto) >= 0) { $('nfCon').value = r.concepto; irpfVis(); }
      if (m.docTypes.indexOf(r.tipoDocumento) >= 0) $('nfDt').value = r.tipoDocumento;
      if (r.aNombreDelClub === true) $('nfClub').value = 'Sí'; else if (r.aNombreDelClub === false) $('nfClub').value = 'No';
      if (r.notas) $('nfNotes').value = String(r.notas).slice(0, 200);
      var ivas = Array.isArray(r.iva) ? r.iva : [], otros = [];
      ivas.forEach(function (x) {
        var t = Number(x && x.tipo), f = R.filter(function (y) { return Number(y[0]) === t; })[0];
        if (f) { put(f[1], (val(f[1]) || 0) + (Number(x.base) || 0)); put(f[2], (val(f[2]) || 0) + (Number(x.cuota) || 0)); $(f[2]).dataset.tocado = '1'; }
        else if (t === 0) put('nfB0', (val('nfB0') || 0) + (Number(x.base) || 0));
        else otros.push(t + ' %');
      });
      if (r.total != null) { put('nfTot', Number(r.total)); nf.totalTocado = true; }
      recalc();
      var dudas = (Array.isArray(r.dudas) ? r.dudas : []).concat(otros.length ? ['Tipo de IVA no previsto: ' + otros.join(', ') + '; revisa el desglose.'] : []);
      return dudas;
    }
    $('nfFile').addEventListener('change', function () {
      var f = this.files && this.files[0]; this.value = ''; if (!f) return;
      if (nf.id) { msg('nfMsg', 'Ya hay un documento en esta factura. Cancela y empieza otra para subir uno distinto.', false); return; }
      if (f.size > 10 * 1024 * 1024) { msg('nfMsg', 'Pesa más de 10 MB.', false); return; }
      busy(true, 'Subiendo la factura…'); touch();
      var fr = new FileReader();
      fr.onerror = function () { busy(false); msg('nfMsg', 'No se pudo leer el archivo.', false); };
      fr.onload = function () {
        api({ action: 'adminInboxUpload', files: [{ name: f.name, mime: f.type, base64: String(fr.result).split(',')[1] }] }).then(function (res) {
          if (!res || !res.ok || !res.files || !res.files[0] || !res.files[0].id) { busy(false); msg('nfMsg', srvErr(res, 'No se pudo subir'), false); return; }
          nf.id = res.files[0].id; nf.name = f.name;
          $('nfZona').hidden = true; $('nfLeido').hidden = false;
          $('nfLeido').innerHTML = '<p><b>' + esc(f.name) + '</b>' + (res.files[0].repeated ? '<br><span class="muted small">Ya estaba en la Bandeja: se usa ese.</span>' : '') + '</p><p class="muted small">Leyendo con la IA…</p>';
          busy(true, 'Leyendo con la IA…');
          api({ action: 'adminInboxRead', id: nf.id }).then(function (rd) {
            busy(false);
            if (!rd || !rd.ok) { $('nfLeido').querySelector('.muted:last-child').textContent = 'No se pudo leer sola (' + srvErr(rd, 'sin lectura') + '). Rellena los campos a mano.'; return; }
            var du = rellenar(rd.read);
            $('nfLeido').querySelector('.muted:last-child').innerHTML = 'Leída con la IA. Revisa los datos, el evento y la categoría antes de guardar.'
              + (du.length ? '<ul class="bjfl">' + du.map(function (d) { return '<li class="bjf warn">' + esc(d) + '</li>'; }).join('') + '</ul>' : '');
          });
        });
      };
      fr.readAsDataURL(f);
    });
    $('nfSave').addEventListener('click', function () { guardar(false); });
    function guardar(force) {
      var e = function (t) { msg('nfMsg', t, false); };
      if (!nf.id) return e('Sube primero el PDF o la foto de la factura.');
      if (!$('nfDate').value) return e('Escribe la fecha de la factura.');
      if (!$('nfSup').value.trim()) return e('Escribe el proveedor.');
      if (!$('nfEv').value) return e('Elige el evento.');
      if (!$('nfCon').value) return e('Elige la categoría de gasto.');
      var tot = val('nfTot'); if (tot == null || isNaN(tot) || tot <= 0) return e('Escribe el total de la factura.');
      var br = [];
      R.forEach(function (x) { var b = val(x[1]), c = val(x[2]); if ((b != null && isNaN(b)) || (c != null && isNaN(c))) br.push(null); else if (b) br.push({ r: Number(x[0]), b: r2(b), c: r2(c || 0) }); });
      var b0 = val('nfB0'); if (b0 != null && isNaN(b0)) br.push(null); else if (b0) br.push({ r: 0, b: r2(b0), c: 0 });
      if (br.some(function (x) { return !x; })) return e('Hay un importe mal escrito.');
      if (!br.length) return e('Escribe al menos una base (o la base exenta).');
      if (br.length > 4) return e('Como mucho 4 tipos de IVA.');
      if (Math.abs(suma() - tot) > 0.05) return e('Las bases y cuotas no cuadran con el total: revísalo.');
      var data = { person: $('nfPer').value, eventId: $('nfEv').value, concept: $('nfCon').value, date: $('nfDate').value, amount: r2(tot), supplier: $('nfSup').value.trim(), docNumber: $('nfNum').value.trim(), nif: $('nfNif').value.trim(), docType: $('nfDt').value, inClub: $('nfClub').value, notes: $('nfNotes').value.trim() };
      if (br.length === 1) data.ivaRate = String(br[0].r); else { data.ivaRate = 'multi'; data.ivaBreakdown = br; }
      if (irc.indexOf(data.concept) >= 0) { var ir = val('nfIr'); if (ir == null || isNaN(ir)) return e('Escribe la retención de IRPF (0 si no lleva).'); data.irpfRate = ir; }
      busy(true, 'Guardando…'); touch();
      api({ action: 'adminInboxRegister', id: nf.id, data: data, force: force === true }).then(function (res) {
        busy(false);
        if (res && res.duplicate && !force && /^Ya hay un gasto de/.test(String(res.message || ''))) { if (window.confirm(res.message + '\n\n¿Guardarla igualmente?')) guardar(true); return; }
        if (!res || !res.ok) { msg('nfMsg', res && res.duplicate ? res.message : srvErr(res, 'No se pudo guardar'), false); return; }
        nf.id = ''; $('fix').classList.remove('ancho'); closeFix(); staleHist(); state.bj = null;
        if (state.tab === 'bj') loadBj(true);
        toast('Factura guardada: gasto ' + res.id + '. En unos segundos la verás en «Revisar».'); refreshBg();
      });
    }
  }
  /* ---------- corregir un gasto (el original queda anulado con el motivo; se crea otro con los datos corregidos) ---------- */
  function openFix(it) {
    var m = state.rep.meta;
    if (!m) { toast('Falta la versión nueva del servidor para corregir gastos.'); return; }
    var sel = function (id, opts, cur, blank) { return '<select id="' + id + '">' + (blank ? '<option value="">' + blank + '</option>' : '') + opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(cur) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>'; };
    var varios = String(it.ivaRate) === 'Varios', honor = it.concept === m.honorarios;
    var ivaSel = varios ? '<div class="muted small" style="margin:0">Varios tipos de IVA: se conservan. Si cambias el importe, el desglose dejará de cuadrar y habrá que repetirlo.</div>'
      : '<label>IVA' + sel('fxIva', [['21', '21 %'], ['10', '10 %'], ['4', '4 %'], ['0', '0 %']], String(it.ivaRate), String(it.ivaRate) === '' ? 'Elegir…' : '') + '</label>';
    var h = '<p class="muted small" style="margin:0 0 8px"><b>' + esc(it.supplier || it.concept) + '</b> · ' + esc(it.person) + ' · ' + fmt(it.amount) + ' €</p>'
      + '<div class="frm"><label>Evento' + sel('fxEv', m.events.map(function (e) { return [e.id, e.label]; }), it.eventId, it.eventId ? '' : 'Elegir…') + '</label>'
      + '<label>Concepto' + sel('fxCon', m.concepts.map(function (c) { return [c, c]; }), it.concept) + '</label>'
      + '<div class="row"><label>Fecha<input id="fxDate" type="date" value="' + esc(it.date) + '"></label><label>Importe (€)<input id="fxAmt" type="text" inputmode="decimal" value="' + esc(String(it.amount).replace('.', ',')) + '"></label></div>'
      + '<div class="row"><label>Proveedor<input id="fxSup" type="text" value="' + esc(it.supplier) + '"></label><label>Nº documento<input id="fxNum" type="text" value="' + esc(it.docNumber) + '"></label></div>'
      + '<div class="row"><label>NIF del emisor<input id="fxNif" type="text" value="' + esc(it.nif) + '"></label>' + ivaSel + '</div>'
      + '<label>Tipo de documento' + sel('fxDt', m.docTypes.map(function (d) { return [d, d]; }), it.docType) + '</label>'
      + '<label>Factura a nombre del club' + sel('fxClub', [['Sí', 'Sí'], ['No', 'No']], it.inClub) + '</label>'
      + '<label id="fxIrW"' + (honor ? '' : ' hidden') + '>Retención IRPF (%)<input id="fxIr" type="text" inputmode="decimal" value="' + esc(String(it.irpfRate || 0).replace('.', ',')) + '"></label>'
      + '<label>Notas<input id="fxNotes" type="text" value="' + esc(it.notes) + '"></label>'
      + '<label>Motivo de la corrección (obligatorio)<input id="fxWhy" type="text" placeholder="ej. importe mal leído"></label></div>'
      + '<p class="muted small">El gasto original queda anulado, con tu motivo, y se crea uno nuevo con estos datos y los mismos justificantes. El nuevo vuelve a quedar <b>por revisar</b>. Todo queda anotado en la pestaña «Cambios».</p>'
      + '<div class="acts"><button id="fxSave" class="abtn go" type="button">Guardar corrección</button><button id="fxCancel" class="abtn link" type="button">Cancelar</button></div><div id="fxMsg" class="msg"></div>';
    $('fixTitle').textContent = 'Corregir gasto';
    $('fixBody').innerHTML = h; openModal();
    $('fxCon').addEventListener('change', function () { $('fxIrW').hidden = $('fxCon').value !== m.honorarios; });
    $('fxCancel').addEventListener('click', closeFix);
    $('fxSave').addEventListener('click', function () {
      var ch = {}, was = function (k, now, before) { if (String(now) !== String(before)) ch[k] = now; };
      var amt = num($('fxAmt').value); if (isNaN(amt) || amt <= 0) { msg('fxMsg', 'Escribe un importe válido.', false); return; }
      var why = $('fxWhy').value.trim(); if (!why) { msg('fxMsg', 'Escribe el motivo de la corrección.', false); return; }
      was('eventId', $('fxEv').value, it.eventId); was('concept', $('fxCon').value, it.concept); was('date', $('fxDate').value, it.date);
      if (Math.abs(amt - Number(it.amount)) > 0.004) ch.amount = amt;
      was('supplier', $('fxSup').value.trim(), it.supplier); was('docNumber', $('fxNum').value.trim(), it.docNumber); was('nif', $('fxNif').value.trim(), it.nif); was('docType', $('fxDt').value, it.docType);
      if (!varios) { if (!$('fxIva').value) { msg('fxMsg', 'Elige el tipo de IVA.', false); return; } was('ivaRate', $('fxIva').value, String(it.ivaRate)); }
      was('inClub', $('fxClub').value, it.inClub); was('notes', $('fxNotes').value.trim(), it.notes);
      if ($('fxCon').value === m.honorarios) { var ir = num($('fxIr').value); if (isNaN(ir)) { msg('fxMsg', 'Escribe la retención de IRPF (0 si no lleva).', false); return; } if (Math.abs(ir - Number(it.irpfRate || 0)) > 0.004) ch.irpfRate = ir; }
      if (!Object.keys(ch).length) { msg('fxMsg', 'No has cambiado nada.', false); return; }
      busy(true, 'Corrigiendo…'); touch();
      api({ action: 'adminCorrect', id: it.id, changes: ch, reason: why }).then(function (res) {
        busy(false);
        if (!res || !res.ok) { msg('fxMsg', srvErr(res, 'No se pudo corregir'), false); return; }
        closeFix(); applyVoidLocal(it.id, 'corregido · ' + why); toast('Corregido. El gasto nuevo aparecerá en unos segundos, por revisar.'); refreshBg();
      });
    });
  }
  /** Cuadro propio (sin window.prompt) que pide un motivo y lo envía al servidor. o: {title, intro (HTML ya escapado), label, ph, ok, call(motivo)->cuerpo, after(res, motivo)}. */
  function openReason(o) {
    $('fixTitle').textContent = o.title;
    $('fixBody').innerHTML = o.intro + '<div class="frm"><label>' + esc(o.label || 'Motivo (obligatorio)') + '<input id="rsWhy" type="text" maxlength="200" placeholder="' + esc(o.ph || '') + '"></label></div>'
      + '<div class="acts"><button id="rsOk" class="abtn wr" type="button">' + esc(o.ok) + '</button><button id="rsCancel" class="abtn link" type="button">Cancelar</button></div><div id="rsMsg" class="msg"></div>';
    openModal();
    $('rsCancel').addEventListener('click', closeFix);
    $('rsOk').addEventListener('click', function () {
      var why = $('rsWhy').value.trim(); if (!why) { msg('rsMsg', 'Escribe el motivo.', false); return; }
      busy(true, 'Guardando…'); touch();
      api(o.call(why)).then(function (res) {
        busy(false);
        if (!res || !res.ok) { msg('rsMsg', srvErr(res, 'No se pudo guardar'), false); return; }
        closeFix(); o.after(res, why);
      });
    });
  }
  function itemLine(it) { return '<p class="muted small" style="margin:0 0 8px"><b>' + esc(it.supplier || it.concept) + '</b> · ' + esc(it.person) + ' · ' + esc(dmy(it.date)) + ' · ' + fmt(it.amount) + ' €</p>'; }
  function voidDlg(it) {
    openReason({ title: 'Anular gasto', ok: 'Sí, anular el gasto', ph: 'ej. duplicado, no es del equipo',
      intro: itemLine(it) + '<p class="muted small">El gasto queda <b>anulado</b>: deja de contar en liquidaciones e impuestos. No se borra; queda anotado con tu motivo en la pestaña «Cambios».</p>',
      call: function (why) { return { action: 'adminVoid', id: it.id, reason: why }; },
      after: function (res, why) { applyVoidLocal(it.id, why); toast('Gasto anulado.'); refreshBg(); } });
  }
  function unliqDlg(it) {
    openReason({ title: 'Deshacer liquidación', ok: 'Sí, deshacer la liquidación', ph: 'ej. la transferencia no se hizo',
      intro: itemLine(it) + '<p class="muted small">El gasto vuelve a quedar <b>«Pendiente»</b> (por liquidar) y la reversión se anota en la pestaña «Cambios». Esto <b>no devuelve dinero</b>: solo corrige el registro. Hazlo solo si el pago no se hizo o estaba mal.</p>',
      call: function (why) { return { action: 'unliquidate', person: it.person, ids: [it.id], reason: why }; },
      after: function () { reload('Liquidación deshecha: el gasto vuelve a estar pendiente.'); } });
  }
  /** Abre el cuadro (#fix) con lo que ya haya en #fixBody: recuerda quién tenía el foco y lo lleva al primer campo (o al primer botón). */
  function openModal() {
    state.fixFrom = document.activeElement;
    $('fix').hidden = false; document.body.classList.add('modal'); $('fix').scrollTop = 0; touch();
    var first = $('fixBody').querySelector('input:not([type="hidden"]), select, textarea') || $('fixBody').querySelector('button');
    if (first) try { first.focus(); } catch (e) {}
  }
  function closeFix() {
    var wasOpen = !$('fix').hidden;
    $('fix').hidden = true; $('fix').classList.remove('ancho'); document.body.classList.remove('modal');
    if (wasOpen && state.fixFrom && state.fixFrom.focus && document.body.contains(state.fixFrom)) try { state.fixFrom.focus(); } catch (e) {}
    state.fixFrom = null;
  }
  /* Teclado en el cuadro: Esc cierra; Enter en un campo de texto pulsa el botón principal (el primero de .acts). */
  document.addEventListener('keydown', function (e) {
    if ($('fix').hidden) return;
    if (!$('viewer').hidden) { if (e.key === 'Escape' || e.key === 'Esc') { e.preventDefault(); closeViewer(); } return; } /* v48: vista previa de la factura encima del formulario */
    if (e.key === 'Escape' || e.key === 'Esc') { e.preventDefault(); closeFix(); return; }
    if (e.key === 'Enter' && e.target && e.target.tagName === 'INPUT' && ['checkbox', 'file', 'radio'].indexOf(e.target.type) < 0 && $('fixBody').contains(e.target)) {
      var main = $('fixBody').querySelector('.acts button'); if (main) { e.preventDefault(); main.click(); }
    }
  });
  /** Texto de error del servidor. «Clave incorrecta» en una sesión abierta = la clave ya no vale: se cierra la sesión y se avisa en el acceso. */
  function srvErr(res, def) {
    var e = res && res.error;
    if (authErr(e)) { keyGone(); return KEY_GONE; }
    if (/^Acción desconocida/.test(String(e || ''))) return 'Esta función aún no está en el servidor (falta desplegar la versión nueva).';
    return e || def;
  }

  /* ---------- pestaña Histórico ---------- */
  function loadHist(force) {
    if (state.hist && !force) { renderHis(); if (state.histStale) refreshHist(); return; }
    if (state.histOld && !force) { state.hist = state.histOld; renderHis(); refreshHist(); return; }
    $('tab-his').innerHTML = '<p class="empty">Cargando el histórico…</p>';
    var n = state.hseq = (state.hseq || 0) + 1;
    api({ action: 'adminHistory' }).then(function (res) {
      if (n !== state.hseq || !state.key) return;
      if (!res || !res.ok) { $('tab-his').innerHTML = '<p class="empty">' + esc(srvErr(res, 'No se pudo cargar el histórico')) + '</p><button id="hisRetry" class="btn" type="button">Reintentar</button>'; $('hisRetry').addEventListener('click', function () { loadHist(true); }); return; }
      state.hist = res; state.histStale = false; renderHis();
    });
  }
  function renderHis() {
    var h = state.hist, f = state.hf;
    $('tab-his').innerHTML = filtHtml('hf', f, h.items, true) + '<div id="hfList"></div>';
    filtBind('hf', f, function () { state.hshown = PAGE; drawHis(); }, renderHis);
    drawHis();
  }
  /** Estado, pills y permisos de un gasto del histórico (lo comparten tarjetas y filas). */
  function hisMeta(x) {
    var m = { fl: files(x.files) };
    m.cls = x.status === 'Liquidado' ? 'rev' : (x.status === 'Anulado' ? 'inc' : ''); m.lab = x.status === 'Pendiente' ? 'Por liquidar' : (x.status === 'No aplica' ? 'Sin liquidar' : x.status);
    m.statusPill = '<span class="pill ' + m.cls + '">' + esc(m.lab) + '</span>' + (x.status === 'Liquidado' && x.paidOn ? ' <span class="hd">' + esc(dmy(x.paidOn)) + '</span>' : '');
    m.rv = x.status === 'Anulado' ? '' : (x.review ? '<span class="pill ' + (x.review === 'Revisado' ? 'rev' : 'inc') + '">' + esc(x.review) + '</span>' : '<span class="pill">Por revisar</span>');
    m.auto = String(x.reviewNote || '').indexOf('Auto') >= 0 && x.status !== 'Anulado' ? ' <span class="pill auto">Auto</span>' : '';
    m.canFix = x.status !== 'Liquidado' && x.status !== 'Anulado'; m.canUnliq = x.status === 'Liquidado'; m.canUnap = m.canFix && x.review === 'Revisado';
    m.acts = function (xs) { return fileLinks(m.fl, xs) + (m.canUnap ? '<button class="abtn link' + (xs ? ' xs' : '') + '" data-act="unap" type="button">Quitar aprobación</button>' : '') + (m.canFix ? '<button class="abtn link' + (xs ? ' xs' : '') + '" data-act="fix" type="button">Corregir</button><button class="abtn wr' + (xs ? ' xs' : '') + '" data-act="void" type="button">Anular</button>' : '') + (m.canUnliq ? '<button class="abtn wr' + (xs ? ' xs' : '') + '" data-act="unliq" type="button">Deshacer liquidación</button>' : ''); };
    m.notes = (x.status === 'Anulado' && x.voidNote ? '<div class="sub2">' + esc(x.voidNote) + '</div>' : '') + (x.review === 'Incidencia' && x.reviewNote ? '<div class="sub2">' + esc(x.reviewNote) + '</div>' : '');
    return m;
  }
  function hisCardHtml(x) {
    var m = hisMeta(x);
    return '<div class="acard" data-id="' + esc(x.id) + '"><div class="top1"><div><div class="ttl">' + esc(x.supplier || x.concept) + '</div><div class="sub2">' + esc(x.person) + ' · ' + esc(dmy(x.date)) + ' · ' + esc(x.event) + '</div><div class="sub2">' + esc(x.concept) + ' · ' + esc(x.docType || '') + (x.docNumber ? ' nº ' + esc(x.docNumber) : '') + '</div>'
      + '<div class="sub2">' + m.statusPill + ' ' + m.rv + m.auto + '</div>' + m.notes + '</div><div class="amt">' + fmt(x.amount) + ' €</div></div>'
      + ((m.fl.length || m.canFix || m.canUnliq) ? '<div class="acts">' + m.acts(false) + '</div>' : '') + '</div>';
  }
  function hisRowHtml(x, i) {
    var m = hisMeta(x);
    return '<tr class="trow' + (i % 2 ? ' odd' : '') + '" data-id="' + esc(x.id) + '"><td class="nowrap">' + esc(dmy(x.date)) + '</td><td>' + esc(x.person) + '</td>'
      + '<td><div class="ttl">' + esc(x.supplier || x.concept) + '</div><div class="sub2">' + esc(x.concept) + (x.docNumber ? ' · nº ' + esc(x.docNumber) : '') + '</div>' + m.notes + '</td>'
      + '<td class="sub2">' + esc(x.event) + '</td><td class="nowrap">' + m.statusPill + '</td><td class="nowrap">' + m.rv + m.auto + '</td>'
      + '<td class="tdamt">' + fmt(x.amount) + ' €</td><td class="tdact">' + m.acts(true) + '</td></tr>';
  }
  /** Orden de la tabla del histórico (fecha, persona, importe o estado); empate: fecha más reciente primero. */
  function hisSorted(list) {
    var k = state.hsort.k, d = state.hsort.d, ord = { 'Pendiente': 1, 'No aplica': 2, 'Liquidado': 3, 'Anulado': 4 };
    return list.slice().sort(function (a, b) {
      var va, vb;
      if (k === 'amount') { va = Number(a.amount) || 0; vb = Number(b.amount) || 0; }
      else if (k === 'status') { va = ord[a.status] || 9; vb = ord[b.status] || 9; }
      else { va = String(a[k] || '').toLowerCase(); vb = String(b[k] || '').toLowerCase(); }
      if (va < vb) return -d; if (va > vb) return d;
      return String(a.date) < String(b.date) ? 1 : (String(a.date) > String(b.date) ? -1 : 0);
    });
  }
  function drawHis() {
    var f = state.hf, list = state.hist.items.filter(function (x) { return filtMatch(f, x) && (f.status ? x.status === f.status : x.status !== 'Anulado'); });
    if (state.wide) list = hisSorted(list);
    var shown = list.slice(0, state.hshown), tot = list.reduce(function (a, x) { return a + (Number(x.amount) || 0); }, 0), html = '';
    html += '<div class="sec"><span>' + list.length + ' gasto' + (list.length === 1 ? '' : 's') + '</span><span>' + fmt(tot) + ' €</span></div>';
    if (state.hist.total > state.hist.items.length) html += '<p class="muted small rfsum">Se cargan los ' + state.hist.items.length + ' más recientes de ' + state.hist.total + '.</p>';
    if (!list.length) html += '<p class="empty">Ningún gasto cumple los filtros.</p>';
    else if (state.wide) {
      var th = function (k, label, cls) { var on = state.hsort.k === k; return '<th class="sortable' + (on ? (state.hsort.d > 0 ? ' sort-asc' : ' sort-desc') : '') + (cls ? ' ' + cls : '') + '" data-sort="' + k + '" tabindex="0" role="button" aria-sort="' + (on ? (state.hsort.d > 0 ? 'ascending' : 'descending') : 'none') + '">' + label + '</th>'; };
      html += '<div class="tblw"><table class="gt" id="hsTable"><thead><tr>' + th('date', 'Fecha') + th('person', 'Persona') + '<th>Proveedor / concepto</th><th>Evento</th>' + th('status', 'Estado') + '<th>Revisión</th>' + th('amount', 'Importe', 'tdamt') + '<th>Acciones</th></tr></thead><tbody>' + shown.map(hisRowHtml).join('') + '</tbody></table></div>';
    } else shown.forEach(function (x) { html += hisCardHtml(x); });
    if (list.length > shown.length) html += '<button id="hisMore" class="btn" type="button">Mostrar más (' + (list.length - shown.length) + ')</button>';
    $('hfList').innerHTML = html;
    var more = $('hisMore'); if (more) more.addEventListener('click', function () { state.hshown += PAGE; drawHis(); });
    if (state.wide) {
      Array.prototype.forEach.call($('hfList').querySelectorAll('tr.trow'), function (tr) { bindActs(tr, tr.dataset.id, null); });
      Array.prototype.forEach.call($('hfList').querySelectorAll('th[data-sort]'), function (h) {
        var go = function () { var k = h.dataset.sort; if (state.hsort.k === k) state.hsort.d = -state.hsort.d; else state.hsort = { k: k, d: (k === 'date' || k === 'amount') ? -1 : 1 }; state.hshown = PAGE; drawHis(); };
        h.addEventListener('click', go); h.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
      });
    } else Array.prototype.forEach.call($('hfList').querySelectorAll('.acard'), bindCard);
  }
  /** status: 'Revisado' (aprobar), 'Incidencia' (con nota) o '' (quitar la aprobación: vuelve a «por revisar»). Al aprobar un solo gasto, el aviso lleva «Deshacer» 6 s. */
  /* Sin pantalla bloqueada: se aplica el cambio en local, se vuelve a dibujar y se refresca el informe en segundo plano. */
  function review(ids, status, note) {
    touch();
    api({ action: 'adminReview', ids: ids, status: status, note: note }).then(function (res) {
      if (!res || !res.ok) { toast(srvErr(res, 'No se pudo guardar')); return; }
      var n = res.n != null ? Number(res.n) : ids.length, nf = res.noEncontrados, nfn = Array.isArray(nf) ? nf.length : (Number(nf) || 0), m;
      if (n === 0) m = 'No se ha cambiado ningún gasto';
      else if (status === 'Revisado') m = n === 1 ? '1 gasto aprobado' : n + ' gastos aprobados';
      else if (status === 'Incidencia') m = n === 1 ? 'Incidencia anotada en 1 gasto' : 'Incidencia anotada en ' + n + ' gastos';
      else m = n === 1 ? 'Aprobación quitada: el gasto vuelve a estar por revisar' : 'Aprobación quitada: ' + n + ' gastos vuelven a estar por revisar';
      if (nfn) m += ' · ' + (nfn === 1 ? '1 no se ha encontrado' : nfn + ' no se han encontrado');
      var undo = status === 'Revisado' && ids.length === 1 && n === 1 ? { ms: 6000, action: 'Deshacer', onAction: function () { review(ids, '', ''); } } : null;
      if (n > 0) applyReviewLocal(ids, status, note);
      ids.forEach(function (id) { delete state.sel[id]; });
      if (state.viewer && ids.indexOf(state.viewer.id) >= 0) closeViewer();
      renderRev(); if (!state.wide) renderLiq();
      if (state.tab === 'his' && state.hist) drawHis();
      toast(m, undo);
      refreshBg();
    });
  }
  /** Aplica una revisión en los datos ya cargados (porRevisar, pending e histórico) para redibujar sin esperar al servidor. */
  function applyReviewLocal(ids, status, note) {
    var r = state.rep, stamp = today() + (note ? ' · ' + note : '');
    r.porRevisar = r.porRevisar || []; r.pending = r.pending || [];
    ids.forEach(function (id) {
      var it = findItem(id); if (!it) return;
      var mark = function (i) { if (i.id === id) { i.review = status; i.reviewNote = status ? stamp : ''; } };
      r.pending.forEach(function (p) { p.items.forEach(mark); });
      if (state.hist) state.hist.items.forEach(mark);
      if (status) {
        r.porRevisar = r.porRevisar.filter(function (x) { return x.id !== id; });
        if (it.status === 'Pendiente') {
          var p = r.pending.filter(function (q) { return q.person === it.person; })[0];
          if (!p) { p = { person: it.person, total: 0, count: 0, items: [] }; r.pending.push(p); }
          if (!p.items.some(function (i) { return i.id === id; })) { var net = it.net != null ? Number(it.net) || 0 : Number(it.amount) || 0; p.items.push(Object.assign({}, it, { review: status, reviewNote: stamp, net: net })); p.total = r2(p.total + net); p.count++; }
        }
      } else if (!r.porRevisar.some(function (x) { return x.id === id; })) r.porRevisar.push(Object.assign({}, it, { review: '', reviewNote: '' }));
    });
  }

  /* ---------- pestaña Liquidar ---------- */
  function copyText(t) {
    function legacy() {
      var ta = document.createElement('textarea'), ok = false; ta.value = t; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
      document.body.appendChild(ta); ta.select(); try { ta.setSelectionRange(0, t.length); ok = document.execCommand('copy'); } catch (e) { ok = false; }
      document.body.removeChild(ta); return ok;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(t).then(function () { return true; }, function () { return legacy(); });
    return Promise.resolve(legacy());
  }
  /** En móvil pinta en la pestaña Liquidar; en escritorio, en la columna derecha de Revisar (y la pestaña queda oculta). */
  function renderLiq() {
    if (state.wide) { var rr = $('revRight'); if (rr) renderLiqInto(rr); $('tab-liq').innerHTML = '<p class="empty">En pantalla ancha, la liquidación está en la columna derecha de Revisar.</p>'; }
    else renderLiqInto($('tab-liq'));
  }
  function renderLiqInto(box) {
    var r = state.rep, html = '', trf = (r.pending || []).filter(function (p) { return readyOf(p) > 0; });
    html += '<div class="sec"><span>Pendiente de liquidar</span>' + (trf.length ? '<button id="copyTr" class="abtn link" type="button">Copiar lista de transferencias</button>' : '') + '</div>';
    if (!(r.pending || []).length) html += '<p class="empty">No hay nada pendiente de liquidar.</p>';
    (r.pending || []).forEach(function (p) {
      var ok = p.items.filter(function (i) { return i.review === 'Revisado'; }), okTot = ok.reduce(function (a, i) { return a + (Number(i.net) || 0); }, 0);
      var nPor = p.items.filter(function (i) { return !i.review; }).length, nInc = p.items.filter(function (i) { return i.review === 'Incidencia'; }).length, sin = nPor + nInc, sinTxt = [];
      if (nPor) sinTxt.push(nPor + ' por revisar'); if (nInc) sinTxt.push(nInc + ' con incidencia');
      html += '<div class="acard" data-p="' + esc(p.person) + '"><div class="top1"><div><div class="ttl">' + esc(p.person) + '</div><div class="sub2">' + plural(p.items.length, 'gasto pendiente', 'gastos pendientes') + ' · total ' + fmt(p.total) + ' €</div></div><div class="amt">' + fmt(okTot) + ' €</div></div>';
      html += '<div style="margin-top:6px">' + p.items.map(function (i) {
        var cls = i.review === 'Revisado' ? 'rev' : (i.review === 'Incidencia' ? 'inc' : '');
        var unap = i.review === 'Revisado' ? ' <button class="abtn link xs" data-unap="' + esc(i.id) + '" type="button">Quitar aprobación</button>' : '';
        return '<div class="qrow"><span>' + esc(i.supplier || i.concept) + ' <span class="hd">' + esc(dmy(i.date)) + '</span>' + unap + '</span><span class="pill ' + cls + '">' + esc(i.review || 'Por revisar') + '</span><span class="n">' + fmt(i.net) + ' €</span></div>';
      }).join('') + '</div>';
      html += '<div class="sub2" style="margin-top:6px">' + (sin ? sinTxt.join(' · ') + ': no se ' + (sin === 1 ? 'incluye' : 'incluyen') + ' en la transferencia.' : 'Todo revisado.') + '</div>';
      html += '<div class="acts"><button class="abtn go" data-act="liq" type="button"' + (okTot > 0 ? '' : ' disabled') + '>Liquidar lo revisado (' + fmt(okTot) + ' €)</button></div>'
        + '<div class="inl" hidden><input type="text" placeholder="Nota (ej. transferencia 27/11)" value="transferencia ' + today().slice(8, 10) + '/' + today().slice(5, 7) + '"><button class="abtn go" data-act="liqgo" type="button">Confirmar</button></div></div>';
    });
    box.innerHTML = html;
    var ct = box.querySelector('#copyTr'); if (ct) ct.addEventListener('click', function () {
      var d = today(), lines = trf.map(function (p) { return p.person + ' · ' + fmt(readyOf(p)) + ' € · transferencia ' + d.slice(8, 10) + '/' + d.slice(5, 7); }), text = lines.join('\n');
      touch();
      copyText(text).then(function (ok) { toast(ok ? 'Copiada la lista: ' + plural(lines.length, 'transferencia', 'transferencias') + '. Pégala donde la necesites.' : 'No se pudo copiar. Hazlo a mano o prueba con otro navegador.'); });
    });
    Array.prototype.forEach.call(box.querySelectorAll('.acard'), function (c) {
      var person = c.dataset.p, p = (state.rep.pending || []).filter(function (x) { return x.person === person; })[0], inl = c.querySelector('.inl');
      var ok = p.items.filter(function (i) { return i.review === 'Revisado'; }), okTot = Math.round(ok.reduce(function (a, i) { return a + (Number(i.net) || 0); }, 0) * 100) / 100;
      Array.prototype.forEach.call(c.querySelectorAll('[data-unap]'), function (b) { b.addEventListener('click', function () { review([b.dataset.unap], '', ''); }); });
      c.querySelector('[data-act="liq"]').addEventListener('click', function () { inl.hidden = !inl.hidden; if (!inl.hidden) inl.querySelector('input').focus(); });
      inl.querySelector('input').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); c.querySelector('[data-act="liqgo"]').click(); } });
      c.querySelector('[data-act="liqgo"]').addEventListener('click', function () {
        var note = inl.querySelector('input').value.trim();
        if (!window.confirm('Vas a marcar como liquidados ' + plural(ok.length, 'gasto', 'gastos') + ' de ' + person + ' por ' + fmt(okTot) + ' €. Esto no mueve dinero: solo lo anota. ¿Seguro?')) return;
        busy(true, 'Liquidando…'); touch();
        api({ action: 'liquidate', person: person, ids: ok.map(function (i) { return i.id; }), expectedTotal: okTot, note: note }).then(function (res) { busy(false); if (!res || !res.ok) { toast(srvErr(res, 'No se pudo liquidar')); return; } reload('Liquidado: ' + fmt(res.total) + ' € de ' + person); });
      });
    });
  }

  /* ---------- pestaña Impuestos ---------- */
  function renderImp() {
    var r = state.rep, t = r.impuestos || [], html = '';
    /* Gráficos arriba: IVA por trimestre siempre; la línea de plazos solo en móvil (en escritorio está en la columna izquierda de Revisar). */
    html += '<div id="chIva" class="chart-box"></div>' + (state.wide ? '' : '<div id="chDl2" class="chart-box"></div>');
    html += '<div class="sec"><span>IVA e IRPF por trimestre</span></div>';
    var cy = r.ivaCarry;
    /* v46.5: arriba, cómo va el IVA del trimestre en curso (a ingresar o a compensar) según lo registrado hasta hoy. */
    var nowQ = fiscalQuarter(today()); if (nowQ < '2027-T1') nowQ = '2027-T1';
    var cq = t.filter(function (x) { return x.quarter === nowQ; })[0] || { quarter: nowQ, ivaRep: 0, ivaSop: 0, carryIn: cy ? cy.amount : 0, ivaToPay: 0, carryOut: cy ? cy.amount : 0, ivaPaid: 0 };
    var res = Math.round(((Number(cq.ivaRep) || 0) - (Number(cq.ivaSop) || 0) - (Number(cq.carryIn) || 0)) * 100) / 100, toPay = Math.max(0, res), toComp = Math.max(0, -res), qn = Number(String(nowQ).slice(-1)), qy = Number(String(nowQ).slice(0, 4));
    var dl = qn === 4 ? '30/01/' + (qy + 1) : '20/' + ['04', '07', '10'][qn - 1] + '/' + qy;
    html += '<div class="acard"><div class="top1"><div><div class="ttl">IVA del trimestre en curso · ' + esc(nowQ) + ' <span class="pill ' + (cq.closed ? 'rev">Cerrado' : 'pend">Provisional') + '</span></div>'
      + '<div class="sub2">Con lo registrado hasta hoy · se declara hasta el ' + dl + '</div></div>'
      + '<div class="amt" style="color:' + (toPay > 0 ? 'var(--danger)' : 'var(--ok)') + '">' + (toPay > 0 ? 'A ingresar ' + fmt(toPay) : (toComp > 0 ? 'A compensar ' + fmt(toComp) : 'Sin saldo · 0,00')) + ' €</div></div>'
      + '<div class="qrow"><span>IVA repercutido (facturas emitidas)</span><span></span><span class="n">' + fmt(cq.ivaRep) + ' €</span></div>'
      + '<div class="qrow"><span>IVA soportado deducible (gastos)</span><span></span><span class="n">− ' + fmt(cq.ivaSop) + ' €</span></div>'
      + '<div class="qrow"><span>Saldo a compensar del trimestre anterior</span><span></span><span class="n">− ' + fmt(cq.carryIn) + ' €</span></div>'
      + (Number(cq.ivaPaid) ? '<div class="qrow"><span>IVA ya ingresado de este trimestre</span><span></span><span class="n">' + fmt(cq.ivaPaid) + ' €</span></div>' : '')
      + '<details class="more2" style="margin:10px 0 0"><summary>Saldo que viene de 2026: ' + (cy ? fmt(cy.amount) + ' € · ' + (cy.status === 'definitivo' ? 'definitivo' : 'provisional') : 'sin anotar') + '</summary>'
      + (cy && cy.note ? '<p class="muted small" style="margin:8px 0 0">' + esc(cy.note) + (cy.at ? ' (anotado el ' + esc(dmy(cy.at)) + ')' : '') + '</p>' : '')
      + '<div class="frm"><div class="row"><input id="cAmt" type="text" inputmode="decimal" placeholder="Importe (€)" value="' + (cy ? esc(String(cy.amount).replace('.', ',')) : '') + '"><select id="cSt"><option value="provisional"' + (cy && cy.status === 'definitivo' ? '' : ' selected') + '>Provisional</option><option value="definitivo"' + (cy && cy.status === 'definitivo' ? ' selected' : '') + '>Definitivo</option></select></div>'
      + '<input id="cNote" type="text" placeholder="Nota (ej. según el modelo 303 del 4T)"><p class="muted small" style="margin:0">«Provisional» si la cifra aún puede cambiar; «Definitivo» si ya está presentada.</p><button id="cGo" class="abtn go" type="button">Guardar saldo</button><div id="cMsg" class="msg"></div></div></details></div>';
    t.forEach(function (x) {
      var mov = x.facturasEmitidas || x.ivaSop || x.irpf || x.ivaPaid || x.irpfPaid;
      if (!mov && !x.closed) return;
      var lt = x.late || {}, late = x.closed && (Number(lt.ivaRep) || Number(lt.ivaSop) || Number(lt.irpf));
      html += '<div class="acard"><div class="top1"><div class="ttl">' + esc(x.quarter) + (x.closed ? ' <span class="pill rev">Cerrado ' + esc(dmy(x.closed)) + '</span>' : '') + '</div><div class="amt">IVA a ingresar ' + fmt(x.ivaToPay) + ' €</div></div>'
        + '<div class="qrow"><span>IVA repercutido / soportado</span><span class="n">' + fmt(x.ivaRep) + ' €</span><span class="n">' + fmt(x.ivaSop) + ' €</span></div>'
        + '<div class="qrow"><span>Saldo a compensar (anterior → siguiente)</span><span class="n">' + fmt(x.carryIn) + ' €</span><span class="n">' + fmt(x.carryOut) + ' €</span></div>'
        + '<div class="qrow"><span>IVA ingresado / pendiente</span><span class="n">' + fmt(x.ivaPaid) + ' €</span><span class="n">' + fmt(x.ivaPending) + ' €</span></div>'
        + '<div class="qrow"><span>IRPF retenido / ingresado / pendiente</span><span class="n">' + fmt(x.irpf) + ' € · ' + fmt(x.irpfPaid) + ' €</span><span class="n">' + fmt(x.irpfPending) + ' €</span></div>'
        + (late ? '<div class="note warn">Cambios posteriores al cierre: IVA soportado ' + fmtS(lt.ivaSop) + ' €, repercutido ' + fmtS(lt.ivaRep) + ' €, IRPF ' + fmtS(lt.irpf) + ' €</div>' : '')
        + '<div class="acts">' + (x.closed ? '<button class="abtn link" data-act="reopenq" data-q="' + esc(x.quarter) + '" type="button">Reabrir</button>' : '<button class="abtn link" data-act="closeq" data-q="' + esc(x.quarter) + '" type="button">Cerrar trimestre</button>') + '</div></div>';
    });
    if (!t.some(function (x) { return x.facturasEmitidas || x.ivaSop || x.irpf || x.ivaPaid || x.irpfPaid || x.closed; })) html += '<p class="empty">Todavía no hay movimientos de IVA o IRPF en 2027.</p>';
    if (r.impuestos2026T4) html += '<p class="muted small">2026-T4 (se declara con el Excel de 2026): IVA soportado deducible registrado aquí ' + fmt(r.impuestos2026T4.ivaSop) + ' €, IRPF retenido ' + fmt(r.impuestos2026T4.irpf) + ' €.</p>';
    /* El trimestre del pago viene preseleccionado con el trimestre fiscal en curso (según la fecha de hoy), si está en la lista. */
    var curQ = fiscalQuarter(today()), qopts = QUARTERS.slice(1).map(function (q) { return '<option' + (q === curQ ? ' selected' : '') + '>' + q + '</option>'; }).join(''), allq = QUARTERS.map(function (q) { return '<option>' + q + '</option>'; }).join('');
    html += '<details class="more2"><summary>Anotar un pago de impuestos</summary><div class="frm"><div class="row"><select id="pTax"><option>IVA</option><option>IRPF</option></select><select id="pQ">' + qopts + '</select></div>'
      + '<div class="row"><input id="pAmt" type="text" inputmode="decimal" placeholder="Importe (€)"><input id="pDate" type="date" value="' + today() + '"></div><input id="pNote" type="text" placeholder="Nota (ej. 303 del 1T)"><button id="pGo" class="abtn go" type="button">Anotar pago</button><div id="pMsg" class="msg"></div></div></details>';
    html += '<details class="more2"><summary>Registrar factura emitida</summary><div class="frm"><div class="row"><input id="eDate" type="date" value="' + today() + '"><input id="eNum" type="text" placeholder="Nº factura"></div>'
      + '<input id="eCli" type="text" placeholder="Cliente"><div class="row"><input id="eNif" type="text" placeholder="NIF/CIF del cliente"><select id="eRate"><option value="21">IVA 21 %</option><option value="10">10 %</option><option value="4">4 %</option><option value="0">0 %</option></select></div>'
      + '<input id="eBase" type="text" inputmode="decimal" placeholder="Base imponible (€)"><input id="eNote" type="text" placeholder="Notas (opcional)"><input id="eFile" type="file" accept="application/pdf,image/*"><label class="check"><input id="eCredit" type="checkbox"> Es un abono (importe en negativo)</label><button id="eGo" class="abtn go" type="button">Registrar factura</button><div id="eMsg" class="msg"></div></div></details>';
    html += '<details class="more2"><summary>Exportar para la gestoría</summary><div class="frm"><div class="row"><select id="xFrom">' + allq + '</select><select id="xTo">' + allq + '</select></div><button id="xGo" class="abtn go" type="button">Crear hoja de exportación</button><div id="xMsg" class="msg"></div></div></details>';
    html += '<div class="sec"><span>Facturas emitidas recientes</span></div>';
    var em = r.emitidas || []; html += em.length ? em.map(function (e) { return '<div class="acard"><div class="top1"><div><div class="ttl">' + esc(e.client) + '</div><div class="sub2">nº ' + esc(e.number) + ' · ' + esc(dmy(e.date)) + ' · ' + esc(e.quarter) + '</div></div><div class="amt">' + fmt(e.total) + ' €</div></div><div class="acts"><button class="abtn wr" data-act="ivoid" data-id="' + esc(e.id) + '" type="button">Anular</button></div></div>'; }).join('') : '<p class="empty">Aún no hay facturas emitidas de 2027.</p>';
    html += '<div class="sec"><span>Pagos de impuestos anotados</span></div>';
    var pg = r.pagos || []; html += pg.length ? pg.map(function (e) { return '<div class="acard"><div class="top1"><div><div class="ttl">' + esc(e.tax) + ' ' + esc(e.quarter) + '</div><div class="sub2">' + esc(dmy(e.date)) + (e.note ? ' · ' + esc(e.note) : '') + '</div></div><div class="amt">' + fmt(e.amount) + ' €</div></div></div>'; }).join('') : '<p class="empty">Aún no hay pagos anotados.</p>';
    $('tab-imp').innerHTML = html;
    drawCharts(); wireImp();
  }
  /** «2027-05-14» -> «2027-T2» (trimestre natural de la fecha). */
  function fiscalQuarter(iso) { var m = /^(\d{4})-(\d{2})/.exec(String(iso || '')); return m ? m[1] + '-T' + (Math.floor((Number(m[2]) - 1) / 3) + 1) : ''; }
  function msg(id, text, ok) { var m = $(id); m.textContent = text; m.className = 'msg ' + (ok ? 'good' : 'bad'); }
  /** Cierra un trimestre: pide confirmación; si el servidor dice que hay bloqueos, los enseña y ofrece «Cerrar igualmente». */
  function closeQuarter(q, force) {
    if (!force && !window.confirm('¿Cerrar el trimestre ' + q + '? Se guardan las cifras de IVA e IRPF de hoy y, si después cambia algo, te lo avisaremos aquí. Puedes reabrirlo cuando quieras.')) return;
    busy(true, 'Cerrando…'); touch();
    api({ action: 'adminCloseQuarter', quarter: q, force: force === true }).then(function (res) {
      busy(false);
      if (res && res.ok) {
        closeFix();
        var w = (res.checks || []).filter(function (c) { return c.n > 0; }).map(function (c) { return c.label + ' (' + c.n + ')'; });
        reload('Trimestre ' + q + ' cerrado' + (w.length ? '. Avisos: ' + w.join(', ') : '') + '.'); return;
      }
      if (res && res.blockers) { blockersDlg(q, res.checks || []); return; }
      toast(srvErr(res, 'No se pudo cerrar el trimestre'));
    });
  }
  function blockersDlg(q, checks) {
    var bad = checks.filter(function (c) { return c.n > 0; });
    $('fixTitle').textContent = 'No se puede cerrar ' + q + ' todavía';
    $('fixBody').innerHTML = '<p class="muted small" style="margin:0 0 8px">Esto está pendiente en el trimestre:</p><ul class="blk">' + bad.map(function (c) { return '<li><span>' + esc(c.label) + '</span><b>' + esc(c.n) + '</b>' + (c.blocks ? '<span class="pill inc">Bloquea</span>' : '<span class="pill pend">Aviso</span>') + '</li>'; }).join('') + '</ul>'
      + '<p class="muted small">Lo mejor es resolverlo y volver a intentarlo. Si aun así quieres cerrarlo, queda anotado que se cerró con avisos.</p>'
      + '<div class="acts"><button id="blkForce" class="abtn wr" type="button">Cerrar igualmente</button><button id="blkCancel" class="abtn link" type="button">Cancelar</button></div>';
    openModal();
    $('blkCancel').addEventListener('click', closeFix);
    $('blkForce').addEventListener('click', function () {
      if (!window.confirm('Vas a cerrar ' + q + ' con ' + plural(bad.filter(function (c) { return c.blocks; }).length, 'bloqueo', 'bloqueos') + ' sin resolver. ¿Cerrarlo igualmente?')) return;
      closeFix(); closeQuarter(q, true);
    });
  }
  function wireImp() {
    function sendPago(force) {
      var a = num($('pAmt').value); if (isNaN(a) || a === 0) { msg('pMsg', 'Escribe el importe.', false); return; }
      busy(true, 'Anotando…'); touch();
      api({ action: 'adminTaxPaid', tax: $('pTax').value, quarter: $('pQ').value, amount: a, date: $('pDate').value, note: $('pNote').value.trim(), force: force === true }).then(function (res) {
        busy(false);
        if (res && res.duplicate) { if (window.confirm(res.message + '\n\n¿Anotarlo igualmente?')) sendPago(true); return; }
        if (!res || !res.ok) { msg('pMsg', srvErr(res, 'No se pudo anotar'), false); return; }
        reload('Pago anotado');
      });
    }
    $('pGo').addEventListener('click', function () { sendPago(false); });
    $('cGo').addEventListener('click', function () {
      var a = num($('cAmt').value), st = $('cSt').value, from = (state.rep.ivaCarry && state.rep.ivaCarry.from) || '2026-T4';
      if ($('cAmt').value.trim() === '' || isNaN(a) || a < 0) { msg('cMsg', 'Escribe el importe del saldo (0 si no hay).', false); return; }
      if (!window.confirm('¿Cambiar el saldo de IVA a favor de 2026 a ' + fmt(a) + ' € (' + st + ')? Se recalculan los trimestres de 2027 y el cambio queda anotado.')) return;
      busy(true, 'Guardando…'); touch();
      api({ action: 'adminSetCarry', amount: a, status: st, note: $('cNote').value.trim(), from: from }).then(function (res) {
        busy(false);
        if (!res || !res.ok) { msg('cMsg', srvErr(res, 'No se pudo guardar el saldo'), false); return; }
        reload('Saldo de IVA guardado: ' + fmt(a) + ' € (' + st + ')');
      });
    });
    Array.prototype.forEach.call($('tab-imp').querySelectorAll('[data-act]'), function (b) {
      b.addEventListener('click', function () {
        var a = b.dataset.act, q = b.dataset.q;
        if (a === 'closeq') closeQuarter(q, false);
        else if (a === 'reopenq') openReason({ title: 'Reabrir ' + q, ok: 'Sí, reabrir el trimestre', ph: 'ej. falta una factura por apuntar',
          intro: '<p class="muted small" style="margin:0 0 8px">El trimestre <b>' + esc(q) + '</b> vuelve a quedar abierto y dejará de mostrarse como cerrado. Si ya presentaste los impuestos, avisa a la gestoría. El motivo queda anotado.</p>',
          call: function (why) { return { action: 'adminReopenQuarter', quarter: q, reason: why }; }, after: function () { reload('Trimestre ' + q + ' reabierto.'); } });
        else if (a === 'ivoid') {
          var e = (state.rep.emitidas || []).filter(function (x) { return String(x.id) === b.dataset.id; })[0]; if (!e) return;
          openReason({ title: 'Anular factura emitida', ok: 'Sí, anular la factura', ph: 'ej. emitida por error',
            intro: '<p class="muted small" style="margin:0 0 8px"><b>' + esc(e.client) + '</b> · nº ' + esc(e.number) + ' · ' + esc(dmy(e.date)) + ' · ' + fmt(e.total) + ' €</p><p class="muted small">La factura queda <b>anulada</b> y deja de contar en el IVA repercutido de ' + esc(e.quarter) + '. No se borra; queda anotada con tu motivo.</p>',
            call: function (why) { return { action: 'adminIssuedVoid', id: e.id, reason: why }; }, after: function () { reload('Factura anulada.'); } });
        }
      });
    });
    $('eGo').addEventListener('click', function () {
      var base = num($('eBase').value); if (isNaN(base) || base <= 0) { msg('eMsg', 'Escribe la base imponible.', false); return; }
      var f = $('eFile').files[0], data = { date: $('eDate').value, number: $('eNum').value.trim(), client: $('eCli').value.trim(), nif: $('eNif').value.trim(), base: base, ivaRate: $('eRate').value, notes: $('eNote').value.trim(), credit: $('eCredit').checked };
      function send(filesArr, force) {
        busy(true, 'Registrando…'); touch();
        api({ action: 'adminIssuedAdd', data: data, files: filesArr, force: force === true }).then(function (res) {
          busy(false);
          if (res && res.duplicate) { if (window.confirm(res.message + '\n\n¿Registrarla igualmente?')) send(filesArr, true); return; }
          if (!res || !res.ok) { msg('eMsg', srvErr(res, 'No se pudo registrar'), false); return; }
          reload('Factura registrada: IVA ' + fmt(res.iva) + ' € en ' + res.quarter);
        });
      }
      if (!f) { send([]); return; }
      if (f.size > 10 * 1024 * 1024) { msg('eMsg', 'El archivo pesa más de 10 MB.', false); return; }
      var fr = new FileReader(); fr.onload = function () { send([{ name: f.name, mime: f.type, base64: String(fr.result).split(',')[1] }]); }; fr.readAsDataURL(f);
    });
    $('xGo').addEventListener('click', function () {
      var from = $('xFrom').value, to = $('xTo').value;
      if (from > to) { msg('xMsg', 'El trimestre «desde» (' + from + ') no puede ser posterior al «hasta» (' + to + ').', false); return; }
      busy(true, 'Creando la hoja…'); touch();
      api({ action: 'adminExport', from: from, to: to }).then(function (res) {
        busy(false);
        if (!res || !res.ok) { msg('xMsg', srvErr(res, 'No se pudo exportar'), false); return; }
        /* Solo se enlaza a una hoja de Google: cualquier otra URL se ignora. */
        var url = String(res.url || ''), okUrl = /^https:\/\/docs\.google\.com\//.test(url);
        $('xMsg').className = 'msg good'; $('xMsg').innerHTML = 'Hecho: ' + esc(res.recibidas) + ' recibidas y ' + esc(res.emitidas) + ' emitidas. ' + (okUrl ? '<a target="_blank" rel="noopener" style="color:var(--brand-light)" href="' + esc(url) + '">Abrir la hoja</a>' : 'No se ha recibido el enlace de la hoja: búscala en la carpeta de Drive del equipo.');
      });
    });
  }

  /* ---------- v48: pestaña Facturar (facturas del club a los patrocinadores). Contrato con el servidor: gastos-backend/FACTURACION.md, apartado 4 ---------- */
  function v48() { return !!(state.rep && Number(state.rep.version) >= 48); }
  var FST = { 'Borrador': ['', 'Borrador'], 'Emitida': ['local', 'Emitida'], 'Enviada': ['pend', 'Enviada'], 'Cobrada': ['paid', 'Cobrada'], 'Anulada': ['inc', 'Anulada'] };
  /* Acciones por estado: [acción, texto, estilo del botón] */
  var FACTS = { 'Borrador': [['edit', 'Editar', 'link'], ['issue', 'Emitir', 'go'], ['del', 'Eliminar', 'wr']],
    'Emitida': [['pdf', 'PDF', 'link'], ['send', 'Enviar', 'go'], ['rect', 'Rectificar', 'link'], ['void', 'Anular', 'wr'], ['paid', 'Marcar cobrada', 'link']],
    'Enviada': [['pdf', 'PDF', 'link'], ['send', 'Reenviar', 'link'], ['rect', 'Rectificar', 'link'], ['paid', 'Marcar cobrada', 'go']],
    'Cobrada': [['pdf', 'PDF', 'link'], ['rect', 'Rectificar', 'link']], 'Anulada': [['pdf', 'PDF', 'link']] };
  var FAC_LINEA = 'Patrocinio publicitario SCOTT-ISB 2027';
  function facChip(x) { var s = FST[x.state] || ['', x.state || '—']; return '<span class="pill ' + s[0] + '">' + esc(s[1]) + '</span>'; }
  function facIsRect(x) { return !!x && (x.type === 'R1' || /^R/.test(String(x.number || x.serie || '')) || !!x.rectifies); }
  function isoAdd(iso, n) { var d = new Date(String(iso || today()) + 'T12:00:00'); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function money(n) { return fmt(n) + ' €'; }
  /** NIF español (DNI, NIE o NIF de sociedad) con su letra o dígito de control. */
  function nifOk(s) {
    s = String(s || '').toUpperCase().replace(/[\s.\-]/g, ''); var L = 'TRWAGMYFPDXBNJZSQVHLCKE';
    if (/^\d{8}[A-Z]$/.test(s)) return L.charAt(Number(s.slice(0, 8)) % 23) === s.charAt(8);
    if (/^[XYZ]\d{7}[A-Z]$/.test(s)) return L.charAt(Number('XYZ'.indexOf(s.charAt(0)) + s.slice(1, 8)) % 23) === s.charAt(8);
    if (/^[ABCDEFGHJNPQRSUVW]\d{7}[0-9A-J]$/.test(s)) {
      var sum = 0; for (var i = 0; i < 7; i++) { var n = Number(s.charAt(i + 1)); if (i % 2 === 0) { n *= 2; n = Math.floor(n / 10) + n % 10; } sum += n; }
      var c = (10 - sum % 10) % 10, k = s.charAt(8); return k === String(c) || k === 'JABCDEFGHI'.charAt(c);
    }
    return false;
  }
  /** IBAN español: ES + 22 cifras y dígitos de control correctos (módulo 97). */
  function ibanOk(s) {
    s = String(s || '').toUpperCase().replace(/\s/g, ''); if (!/^ES\d{22}$/.test(s)) return false;
    var r = s.slice(4) + s.slice(0, 4), t = '', k; for (k = 0; k < r.length; k++) { var ch = r.charAt(k); t += /[A-Z]/.test(ch) ? String(ch.charCodeAt(0) - 55) : ch; }
    var m = 0; for (k = 0; k < t.length; k += 7) m = Number(String(m) + t.slice(k, k + 7)) % 97; return m === 1;
  }
  function ibanFmt(s) { return String(s || '').toUpperCase().replace(/\s/g, '').replace(/(.{4})/g, '$1 ').trim(); }
  function mailOk(s) { return /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]{2,}$/.test(String(s || '').trim()); }
  function mailsOk(s) { var l = String(s || '').split(/[,;]/).map(function (x) { return x.trim(); }).filter(Boolean); return l.length > 0 && l.every(mailOk); }
  /** «2027-01-15» o «15/01/2027» -> ISO; cualquier otro texto («Temporada 2027») -> ''. */
  function isoOf(s) { s = String(s || '').trim(); var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s); if (m) return s; m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s); return m ? m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2) : ''; }
  function facClientOf(x) { var F = state.fac || {}, cl = F.clients || []; return cl.filter(function (c) { return x.clientId ? c.id === x.clientId : (c.nif && c.nif === x.clientNif); })[0] || null; }
  function facFind(id) { return ((state.fac && state.fac.inv) || []).filter(function (x) { return x.id === id; })[0] || null; }
  function facLine(x) { return '<p class="muted small" style="margin:0 0 8px"><b>' + esc(x.number || 'Borrador') + '</b> · ' + esc(x.clientName || '') + ' · ' + esc(dmy(x.date)) + ' · ' + money(x.total) + '</p>'; }
  /** Última fecha de expedición emitida en la serie (2027 o R2027): no se puede emitir con una fecha anterior. */
  function facLastDate(rect) { var d = ''; ((state.fac && state.fac.inv) || []).forEach(function (x) { if (x.state !== 'Borrador' && x.number && facIsRect(x) === !!rect && x.date > d) d = x.date; }); return d; }

  function loadFac(quiet) {
    var box = $('tab-fac'); if (!box) return Promise.resolve(false);
    if (!v48()) { box.innerHTML = '<p class="empty">Disponible al desplegar la versión 48 del servidor.</p>'; return Promise.resolve(false); }
    if (!quiet && !state.fac) box.innerHTML = '<p class="empty">Cargando las facturas…</p>';
    return Promise.all([api({ action: 'adminInvoiceList' }), api({ action: 'adminClientList' }), api({ action: 'adminInvoiceConfig' })]).then(function (rs) {
      var bad = rs.filter(function (r) { return !r || !r.ok; })[0];
      if (bad) {
        var e = srvErr(bad, 'No se pudieron cargar las facturas');
        if (!state.fac) { box.innerHTML = '<p class="empty">' + esc(e) + '</p><p style="text-align:center"><button id="facRetry" class="abtn go" type="button">Reintentar</button></p>'; var rb = $('facRetry'); if (rb) rb.addEventListener('click', function () { loadFac(); }); } else toast(e);
        return false;
      }
      var old = state.fac || {};
      state.fac = { inv: rs[0].invoices || [], clients: rs[1].clients || [], cfg: rs[2].config || {}, f: old.f || '', q: old.q || '', drafts: old.drafts || {} };
      if (state.tab === 'fac') renderFac();
      return true;
    });
  }
  /** Vuelve a pedir facturas, clientes y ajustes (con pantalla bloqueada) y refresca el informe en segundo plano (tesela de Inicio). */
  function facReload(m, opt) {
    busy(true, 'Actualizando…');
    return loadFac(true).then(function (okk) { busy(false); if (m) toast(m, opt); refreshBg(); return okk; });
  }
  function renderFac() {
    var F = state.fac, box = $('tab-fac'); if (!F || !box) return;
    var cfg = F.cfg || {}, nB = 0, nS = 0, tS = 0, nC = 0, tC = 0, nE = 0;
    F.inv.forEach(function (x) { var t = Number(x.total) || 0; if (x.state === 'Borrador') nB++; else if (x.state === 'Emitida' || x.state === 'Enviada') { nS++; tS += t; nE++; } else if (x.state === 'Cobrada') { nC++; tC += t; nE++; } });
    var ico = function (n) { return '<svg class="ico"><use href="#i-' + n + '"/></svg>'; };
    var h = '<div class="cab-vista"><div><h1>Facturar</h1><span class="sub">Facturas del club a los patrocinadores · serie ' + esc(String(cfg.nextNumber || '2027').split('-')[0]) + '</span></div>'
      + '<div class="acciones"><button type="button" class="btn medio blanco" id="facCli">' + ico('usuario') + 'Clientes</button><button type="button" class="btn medio blanco" id="facCfg">' + ico('puntos') + 'Ajustes</button><button type="button" class="btn medio primary" id="facNew">' + ico('facturar') + 'Nueva factura</button></div></div>';
    h += '<div class="kpis fac-kpis">'
      + '<div class="kpi ' + (nS ? 'k-warn' : 'k-ok') + '"><span class="v">' + money(tS) + '</span><span class="l">Sin cobrar</span><span class="s">' + (nS ? plural(nS, 'factura emitida', 'facturas emitidas') + ' pendiente' + (nS === 1 ? '' : 's') : 'todo cobrado') + '</span></div>'
      + '<div class="kpi k-ok"><span class="v">' + money(tC) + '</span><span class="l">Cobrado</span><span class="s">' + plural(nC, 'factura', 'facturas') + '</span></div>'
      + '<div class="kpi ' + (nB ? 'k-warn' : 'k-brand') + '"><span class="v">' + nB + '</span><span class="l">Borradores</span><span class="s">' + (nB ? 'sin número: aún no cuentan' : 'ninguno pendiente') + '</span></div>'
      + '<div class="kpi k-brand"><span class="v">' + esc(cfg.nextNumber || '—') + '</span><span class="l">Próximo número</span><span class="s">rectificativas: ' + esc(cfg.nextRectNumber || '—') + '</span></div></div>';
    var av = [];
    if (!cfg.iban) av.push('<div class="note warn">Falta el IBAN de la cuenta del club. Guárdalo en <b>Ajustes</b> antes de emitir: sale impreso en la factura para el pago por transferencia.</div>');
    if (!cfg.logo) av.push('<p class="muted small" style="margin:8px 2px 0">Sin logo guardado: la factura lleva el nombre del club en verde. Puedes subirlo en Ajustes.</p>');
    h += av.join('');
    h += '<div class="fac-filtro"><select id="facF" aria-label="Qué facturas ver"><option value="">Todas</option><option value="b">Borradores</option><option value="s">Sin cobrar</option><option value="c">Cobradas</option><option value="a">Anuladas</option></select>'
      + '<input id="facQ" type="text" placeholder="Buscar cliente, NIF o número" autocomplete="off" aria-label="Buscar factura"></div><div id="facList"></div>';
    box.innerHTML = h;
    $('facF').value = F.f || ''; $('facQ').value = F.q || '';
    $('facNew').addEventListener('click', function () { openInvoiceForm(facNewDraft()); });
    $('facCli').addEventListener('click', function () { openClients(); });
    $('facCfg').addEventListener('click', function () { openFacCfg(); });
    $('facF').addEventListener('change', function () { F.f = this.value; drawFacList(); });
    $('facQ').addEventListener('input', function () { F.q = this.value; drawFacList(); });
    $('facList').addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('[data-fa]') : null; if (!b) return;
      var x = facFind(b.dataset.id); if (x) facAct(b.dataset.fa, x);
    });
    drawFacList();
  }
  function drawFacList() {
    var F = state.fac, box = $('facList'); if (!box) return;
    var q = normKey(F.q || ''), f = F.f || '';
    var list = F.inv.filter(function (x) {
      if (f === 'b' && x.state !== 'Borrador') return false;
      if (f === 's' && x.state !== 'Emitida' && x.state !== 'Enviada') return false;
      if (f === 'c' && x.state !== 'Cobrada') return false;
      if (f === 'a' && x.state !== 'Anulada') return false;
      return !q || normKey([x.number, x.clientName, x.clientNif].join(' ')).indexOf(q) >= 0;
    });
    if (!F.inv.length) { box.innerHTML = '<div class="acard fac-vacio"><b>Todavía no hay facturas.</b><p class="muted small" style="margin:6px 0 0">Pulsa «Nueva factura», elige el patrocinador y escribe el concepto. Se guarda como borrador hasta que la emites; al emitirla recibe el número ' + esc((F.cfg && F.cfg.nextNumber) || '2027-001') + '.</p></div>'; return; }
    if (!list.length) { box.innerHTML = '<p class="empty">Ninguna factura con ese filtro.</p>'; return; }
    var acts = function (x, xs) { return (FACTS[x.state] || []).map(function (a) { return '<button type="button" class="abtn ' + a[2] + (xs ? ' xs' : '') + '" data-fa="' + a[0] + '" data-id="' + esc(x.id) + '">' + esc(a[1]) + '</button>'; }).join(''); };
    var sub = function (x) {
      var s = [];
      if (facIsRect(x) && x.rectifies) s.push('Rectifica a la ' + x.rectifies);
      if (x.state === 'Enviada' && x.sentTo) s.push('Enviada a ' + x.sentTo + (x.sentAt ? ' el ' + dmy(String(x.sentAt).slice(0, 10)) : ''));
      if (x.state === 'Cobrada' && x.paidAt) s.push('Cobrada el ' + dmy(String(x.paidAt).slice(0, 10)));
      if ((x.state === 'Emitida' || x.state === 'Enviada') && x.due) s.push((x.due < today() ? 'Vencida el ' : 'Vence el ') + dmy(x.due));
      if ((x.state === 'Emitida' || x.state === 'Enviada') && x.cobroBanco) s.push('El banco ya muestra el abono');
      if (x.state === 'Anulada' && x.motivo) s.push(x.motivo);
      return s;
    };
    var num = function (x) { return x.number ? esc(x.number) : '<span class="muted">Sin número</span>'; };
    var t = '<div class="tblw fac-tabla"><table class="gt"><thead><tr><th>Número</th><th>Fecha</th><th>Cliente</th><th style="text-align:right">Base</th><th style="text-align:right">Total</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>'
      + list.map(function (x) {
        var s = sub(x), late = (x.state === 'Emitida' || x.state === 'Enviada') && x.due && x.due < today();
        return '<tr' + (x.state === 'Anulada' ? ' class="fac-anulada"' : '') + '><td class="fac-num">' + num(x) + (facIsRect(x) ? '<div class="sub2">Rectificativa</div>' : '') + '</td><td class="nowrap">' + esc(dmy(x.date)) + '</td>'
          + '<td><div class="ttl">' + esc(x.clientName || '—') + '</div><div class="sub2">' + esc(x.clientNif || '') + '</div></td>'
          + '<td class="tdamt" style="font-weight:600">' + money(x.base) + '</td><td class="tdamt">' + money(x.total) + '</td>'
          + '<td>' + facChip(x) + (s.length ? '<div class="sub2' + (late ? ' fac-tarde' : '') + '">' + esc(s.join(' · ')) + '</div>' : '') + '</td>'
          + '<td class="tdact">' + acts(x, true) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
    var c = '<div class="fac-cards">' + list.map(function (x) {
      var s = sub(x);
      return '<div class="acard' + (x.state === 'Anulada' ? ' fac-anulada' : '') + '"><div class="top1"><div style="min-width:0"><div class="ttl">' + num(x) + ' ' + facChip(x) + '</div><div class="sub2">' + esc(x.clientName || '—') + ' · ' + esc(dmy(x.date)) + (facIsRect(x) ? ' · rectificativa' : '') + '</div>'
        + (s.length ? '<div class="sub2">' + esc(s.join(' · ')) + '</div>' : '') + '</div><div class="amt">' + money(x.total) + '</div></div><div class="acts">' + acts(x, false) + '</div></div>';
    }).join('') + '</div>';
    box.innerHTML = t + c;
  }
  function facAct(a, x) {
    if (a === 'edit') openInvoiceForm(facDraftOf(x));
    else if (a === 'issue') facIssue(x);
    else if (a === 'del') facConfirm({ title: 'Eliminar borrador', ok: 'Sí, eliminar el borrador', danger: true, focusNo: true,
      html: facLine(x) + '<p class="muted small">El borrador no tiene número, así que no afecta a la numeración. Queda marcado como eliminado en la hoja (no se borra).</p>',
      call: function () { return { action: 'adminInvoiceDeleteDraft', id: x.id }; }, after: function () { facReload('Borrador eliminado.'); } });
    else if (a === 'pdf') facPdf(x);
    else if (a === 'send') facSend(x);
    else if (a === 'rect') facRectify(x);
    else if (a === 'void') openReason({ title: 'Anular factura ' + x.number, ok: 'Sí, anular la factura', ph: 'ej. emitida por error, el patrocinador no la necesita',
      intro: facLine(x) + '<p class="muted small">La factura queda <b>anulada</b>: deja de contar en el IVA repercutido y se apunta la anulación en el registro de facturación. El número <b>' + esc(x.number) + '</b> no se vuelve a usar y el PDF se conserva. Si hay que cambiar un importe o un dato, usa mejor «Rectificar».</p>',
      call: function (why) { return { action: 'adminInvoiceVoid', id: x.id, motivo: why }; }, after: function () { facReload('Factura ' + x.number + ' anulada.'); } });
    else if (a === 'paid') facPaid(x);
  }
  /** Ventana de confirmación propia. o: {title, html, ok, no, danger, focusNo, busy, call()->cuerpo, after(res)} */
  function facConfirm(o) {
    $('fix').classList.remove('ancho');
    $('fixTitle').textContent = o.title;
    $('fixBody').innerHTML = o.html + '<div class="acts"><button id="fcOk" class="abtn ' + (o.danger ? 'wr' : 'go') + '" type="button">' + esc(o.ok) + '</button><button id="fcNo" class="abtn link" type="button">' + esc(o.no || 'Cancelar') + '</button></div><div id="fcMsg" class="msg"></div>';
    openModal(); if (o.focusNo) try { $('fcNo').focus(); } catch (e) {}
    $('fcNo').addEventListener('click', closeFix);
    $('fcOk').addEventListener('click', function () {
      var bt = this; bt.disabled = true; busy(true, o.busy || 'Guardando…'); touch();
      api(o.call()).then(function (res) {
        busy(false); bt.disabled = false;
        if (!res || !res.ok) { msg('fcMsg', srvErr(res, 'No se pudo hacer'), false); return; }
        closeFix(); o.after(res);
      });
    });
  }
  function facIssue(x) {
    var cfg = (state.fac && state.fac.cfg) || {}, rect = facIsRect(x), n = rect ? cfg.nextRectNumber : cfg.nextNumber;
    if (!cfg.iban) { toast('Antes de emitir, guarda el IBAN del club en Ajustes: sale impreso en la factura.'); return; }
    var last = facLastDate(rect), w = last && x.date && x.date < last ? '<div class="note warn">La última factura de la serie es del ' + esc(dmy(last)) + ' y esta lleva fecha ' + esc(dmy(x.date)) + ': el servidor no la dejará emitir con una fecha anterior. Edita el borrador y cambia la fecha.</div>' : '';
    facConfirm({ title: rect ? 'Emitir factura rectificativa' : 'Emitir factura', ok: 'Sí, emitir', focusNo: true, busy: 'Emitiendo la factura…',
      html: facLine(x) + '<p class="fac-aviso-num">Se asignará el número ' + esc(n || '(el siguiente de la serie)') + '. Una vez emitida no se puede modificar, solo anular o rectificar.</p>'
        + (rect && x.rectifies ? '<p class="muted small">Al emitirla, la factura ' + esc(x.rectifies) + ' queda anulada y sustituida por esta.</p>' : '') + w,
      call: function () { return { action: 'adminInvoiceIssue', id: x.id }; },
      after: function (res) {
        var inv = res.invoice || {}, id = inv.id || x.id;
        delete state.fac.drafts[x.id];
        facReload('Factura ' + (inv.number || '') + ' emitida. El PDF está guardado en Drive.', { ms: 10000, action: 'Enviar por correo', onAction: function () { var y = facFind(id); if (y) facSend(y); } });
      } });
  }
  function facPdf(x) {
    busy(true, 'Preparando el PDF…'); touch();
    api({ action: 'adminInvoicePdf', id: x.id }).then(function (res) {
      busy(false);
      if (!res || !res.ok) { toast(srvErr(res, 'No se pudo descargar el PDF')); return; }
      var m = /^data:application\/pdf;base64,([A-Za-z0-9+\/=\s]+)$/.exec(String(res.dataUrl || ''));
      if (!m) { toast('El servidor no ha devuelto un PDF.'); return; }
      var name = String(res.name || (x.number || 'factura') + '.pdf').replace(/[\\\/:*?"<>|]/g, '-');
      b64Open({ base64: m[1].replace(/\s/g, ''), mime: 'application/pdf', name: name }, true);
      toast('PDF descargado: ' + name);
    });
  }
  function facSend(x) {
    var cfg = (state.fac && state.fac.cfg) || {}, c = facClientOf(x) || {}, re = x.state === 'Enviada' || !!x.sentAt;
    var subj = 'Factura ' + x.number + ' · C.D. Probikes Morón (SCOTT-ISB)';
    var body = 'Hola:\n\nOs enviamos adjunta la factura ' + x.number + ' de C.D. Probikes Morón (SCOTT-ISB) por un total de ' + money(x.total) + (x.due ? ', con vencimiento el ' + dmy(x.due) : '') + '.\n\n'
      + 'El pago es por transferencia bancaria a la cuenta indicada en la factura. Os agradecemos que pongáis el número de factura en el concepto.\n\n'
      + 'Para cualquier duda, estamos a vuestra disposición.\n\nUn saludo,\nC.D. Probikes Morón · SCOTT-ISB' + (cfg.email || cfg.phone ? '\n' + [cfg.email, cfg.phone].filter(Boolean).join(' · ') : '');
    var file = x.number + ' - ' + (x.clientName || 'Cliente') + '.pdf';
    $('fix').classList.remove('ancho');
    $('fixTitle').textContent = (re ? 'Reenviar' : 'Enviar') + ' factura ' + x.number;
    $('fixBody').innerHTML = facLine(x) + (re && x.sentTo ? '<p class="muted small" style="margin:0 0 8px">Ya se envió a ' + esc(x.sentTo) + (x.sentAt ? ' el ' + esc(dmy(String(x.sentAt).slice(0, 10))) : '') + '.</p>' : '')
      + '<div class="frm"><label>Para *<input id="snTo" type="email" autocomplete="off" value="' + esc(x.sentTo || c.email || '') + '"></label>'
      + '<label>Copia (CC)<input id="snCc" type="email" autocomplete="off" value="' + esc(cfg.email || '') + '"></label>'
      + '<label>Asunto<input id="snSub" type="text" value="' + esc(subj) + '"></label>'
      + '<label>Mensaje<textarea id="snBody" rows="10">' + esc(body) + '</textarea></label></div>'
      + '<p class="muted small fac-adj">Se adjunta el PDF: <b>' + esc(file) + '</b></p>'
      + (c.email ? '' : '<p class="muted small">Este cliente no tiene correo guardado: escríbelo arriba (y añádelo en Clientes para la próxima vez).</p>')
      + '<div class="acts"><button id="snGo" class="abtn go" type="button">Enviar factura</button><button id="snNo" class="abtn link" type="button">Cancelar</button></div><div id="snMsg" class="msg"></div>';
    openModal();
    $('snNo').addEventListener('click', closeFix);
    $('snGo').addEventListener('click', function () {
      var to = $('snTo').value.trim(), cc = $('snCc').value.trim();
      if (!mailsOk(to)) { msg('snMsg', 'Escribe un correo válido en «Para».', false); return; }
      if (cc && !mailsOk(cc)) { msg('snMsg', 'El correo de copia no es válido.', false); return; }
      if (!$('snSub').value.trim() || !$('snBody').value.trim()) { msg('snMsg', 'El asunto y el mensaje no pueden quedar vacíos.', false); return; }
      busy(true, 'Enviando la factura…'); touch();
      api({ action: 'adminInvoiceSend', id: x.id, to: to, cc: cc, subject: $('snSub').value.trim(), body: $('snBody').value }).then(function (res) {
        busy(false);
        if (!res || !res.ok) { msg('snMsg', srvErr(res, 'No se pudo enviar'), false); return; }
        closeFix(); facReload('Factura ' + x.number + ' enviada a ' + (res.sentTo || to) + '.');
      });
    });
  }
  function facPaid(x) {
    $('fix').classList.remove('ancho');
    $('fixTitle').textContent = 'Marcar como cobrada';
    $('fixBody').innerHTML = facLine(x) + (x.cobroBanco ? '<div class="note" style="margin:0 0 8px">El extracto del banco ya muestra un abono que cuadra con esta factura.</div>' : '')
      + '<div class="frm"><label>Fecha del cobro<input id="pdDate" type="date" value="' + today() + '"></label></div>'
      + '<p class="muted small">Solo anota el cobro. Si te equivocas, puedes deshacerlo más tarde.</p>'
      + '<div class="acts"><button id="pdGo" class="abtn go" type="button">Marcar cobrada</button><button id="pdNo" class="abtn link" type="button">Cancelar</button></div><div id="pdMsg" class="msg"></div>';
    openModal();
    $('pdNo').addEventListener('click', closeFix);
    $('pdGo').addEventListener('click', function () {
      var d = $('pdDate').value; if (!d) { msg('pdMsg', 'Escribe la fecha del cobro.', false); return; }
      if (x.date && d < x.date) { msg('pdMsg', 'El cobro no puede ser anterior a la fecha de la factura (' + dmy(x.date) + ').', false); return; }
      busy(true, 'Guardando…'); touch();
      api({ action: 'adminInvoicePaid', id: x.id, paidAt: d }).then(function (res) {
        busy(false);
        if (!res || !res.ok) { msg('pdMsg', srvErr(res, 'No se pudo guardar'), false); return; }
        closeFix();
        facReload('Factura ' + x.number + ' marcada como cobrada.', { action: 'Deshacer', onAction: function () {
          busy(true, 'Deshaciendo…'); api({ action: 'adminInvoicePaid', id: x.id, paidAt: '', unset: true }).then(function (r2) { busy(false); if (!r2 || !r2.ok) { toast(srvErr(r2, 'No se pudo deshacer')); return; } facReload('Cobro deshecho.'); });
        } });
      });
    });
  }
  function facRectify(x) {
    openReason({ title: 'Rectificar factura ' + x.number, ok: 'Crear la rectificativa', label: 'Motivo de la rectificación (sale en la factura)', ph: 'ej. el importe del segundo plazo era 2.500 €',
      intro: facLine(x) + '<p class="muted small">Se prepara un <b>borrador de factura rectificativa</b> (serie R) con los datos de la ' + esc(x.number) + '. Corrige lo que haga falta y pon los importes correctos completos. Cuando la emitas, la ' + esc(x.number) + ' quedará anulada y sustituida por la nueva.</p>',
      call: function (why) { return { action: 'adminInvoiceRectify', id: x.id, motivo: why }; },
      after: function (res) {
        var d = res.draft || null; if (d && d.id) state.fac.drafts[d.id] = d;
        facReload('Borrador de rectificativa creado.').then(function () { var y = d && d.id ? facFind(d.id) : null; if (d || y) openInvoiceForm(facDraftOf(y || d)); });
      } });
  }
  function facNewDraft() { var t = today(); return { id: '', clientId: '', date: t, opDate: 'Temporada 2027', due: isoAdd(t, 30), lines: [{ descripcion: FAC_LINEA, cantidad: 1, precio: '' }], rate: 21, notes: '', internalNotes: '' }; }
  /** Datos completos de un borrador para editarlo: lo guardado en esta sesión o lo que traiga la lista (clientId, lines, notes, internalNotes). */
  function facDraftOf(x) {
    var F = state.fac, c = F.drafts[x.id] ? Object.assign({}, x, F.drafts[x.id]) : x, lines = c.lines, lost = false;
    if (typeof lines === 'string') try { lines = JSON.parse(lines); } catch (e) { lines = null; }
    if (!Array.isArray(lines) || !lines.length) { lost = true; lines = [{ descripcion: '', cantidad: 1, precio: c.base != null ? c.base : '' }]; }
    var cli = c.clientId ? null : facClientOf(c);
    return { id: c.id || '', clientId: c.clientId || (cli ? cli.id : ''), date: c.date || today(), opDate: c.opDate != null ? c.opDate : 'Temporada 2027', due: c.due || '', rate: c.rate != null ? Number(c.rate) : 21,
      lines: lines.map(function (l) { return { descripcion: l.descripcion || '', cantidad: l.cantidad != null ? l.cantidad : 1, precio: l.precio != null ? l.precio : '' }; }),
      notes: c.notes || '', internalNotes: c.internalNotes || '', type: c.type || '', rectifies: c.rectifies || '', motivo: c.motivo || '', number: c.number || '', lost: lost };
  }
  function openInvoiceForm(d) {
    var F = state.fac; if (!F) { toast('Las facturas aún se están cargando.'); return; }
    var cfg = F.cfg || {}, rect = facIsRect(d), dec = function (v) { return v === '' || v == null ? '' : String(v).replace('.', ','); };
    var cls = F.clients.filter(function (c) { return c.active !== false || c.id === d.clientId; }).sort(function (a, b) { return String(a.name).localeCompare(String(b.name), 'es'); });
    var h = '<div class="fx">'
      + (rect ? '<div class="note warn fx-rect"><b>Factura rectificativa (sustitución)</b>' + (d.rectifies ? ' de la factura ' + esc(d.rectifies) : '') + (d.motivo ? '. Motivo: ' + esc(d.motivo) : '') + '. Pon los importes correctos completos, no la diferencia.</div>' : '')
      + (d.lost ? '<div class="note warn">No se han podido recuperar las líneas de este borrador: revisa la descripción y los importes antes de guardarlo.</div>' : '')
      + '<div class="frm fx-cab"><div class="row fx-clirow"><label class="fx-cli">Cliente *<select id="ivCli"><option value="">Elegir cliente…</option>' + cls.map(function (c) { return '<option value="' + esc(c.id) + '"' + (c.id === d.clientId ? ' selected' : '') + '>' + esc(c.name) + (c.active === false ? ' (inactivo)' : '') + '</option>'; }).join('') + '</select></label>'
      + '<button id="ivNewCli" class="abtn link" type="button">Nuevo cliente</button></div><div id="ivCliInfo" class="fx-cliinfo"></div>'
      + '<div class="row fx-fechas"><label>Fecha de expedición *<input id="ivDate" type="date" value="' + esc(d.date) + '"></label><label>Fecha de la operación o periodo<input id="ivOp" type="text" maxlength="60" value="' + esc(d.opDate) + '" placeholder="Temporada 2027 o 15/01/2027"></label><label>Vencimiento<input id="ivDue" type="date" value="' + esc(d.due) + '"></label></div></div>'
      + '<h3 class="nf-h">Conceptos</h3><div class="fx-lhead" aria-hidden="true"><span>Descripción</span><span>Cantidad</span><span>Precio sin IVA</span><span style="text-align:right">Importe</span><span></span></div><div id="ivLines"></div>'
      + '<button id="ivAdd" class="abtn link xs" type="button">Añadir línea</button>'
      + '<p class="muted small" style="margin:8px 0 0">Si el contrato va por plazos, añade el plazo o el periodo a la descripción (por ejemplo, «· 1.er plazo»).</p>'
      + '<div class="fx-pie"><div class="frm fx-notas"><label>Tipo de IVA<select id="ivRate"><option value="21">21 %</option><option value="10">10 %</option><option value="4">4 %</option><option value="0">0 % (exenta)</option></select></label>'
      + '<label><span id="ivNotesL">Notas que salen en la factura</span><textarea id="ivNotes" rows="2" maxlength="400">' + esc(d.notes) + '</textarea></label>'
      + '<label>Notas internas (no salen en la factura)<textarea id="ivInt" rows="2" maxlength="400">' + esc(d.internalNotes) + '</textarea></label></div>'
      + '<div class="fx-tot"><div class="fx-tl"><span>Base imponible</span><b id="ivBase">0,00 €</b></div><div class="fx-tl"><span id="ivTaxL">IVA 21 %</span><b id="ivTax">0,00 €</b></div><div class="fx-tl fx-total"><span>Total</span><b id="ivTot">0,00 €</b></div>'
      + '<p class="muted small" style="margin:8px 0 0">Forma de pago: transferencia bancaria' + (cfg.iban ? ' a ' + esc(ibanFmt(cfg.iban)) : ' (falta el IBAN en Ajustes)') + '.</p></div></div>'
      + '<div id="ivWarn" class="fx-avisos"></div>'
      + '<div class="acts fx-acts"><button id="ivSave" class="abtn" type="button">Guardar borrador</button><button id="ivPrev" class="abtn link" type="button">Vista previa</button><button id="ivIssue" class="abtn go" type="button">Emitir</button><button id="ivCancel" class="abtn link" type="button">Cancelar</button></div><div id="ivMsg" class="msg"></div></div>';
    $('fixTitle').textContent = rect ? (d.id ? 'Factura rectificativa (borrador)' : 'Nueva factura rectificativa') : (d.id ? 'Editar borrador de factura' : 'Nueva factura a patrocinador');
    $('fixBody').innerHTML = h; $('fix').classList.add('ancho');
    $('ivRate').value = String([21, 10, 4, 0].indexOf(Number(d.rate)) >= 0 ? Number(d.rate) : 21);
    function addLine(l) {
      var r = document.createElement('div'); r.className = 'fx-l';
      r.innerHTML = '<input class="lD" type="text" maxlength="200" placeholder="Descripción" aria-label="Descripción"><input class="lQ" type="text" inputmode="decimal" placeholder="Cantidad" aria-label="Cantidad"><input class="lP" type="text" inputmode="decimal" placeholder="Precio sin IVA (€)" aria-label="Precio sin IVA en euros"><span class="lI">0,00 €</span><button class="abtn link xs lX" type="button">Quitar</button>';
      r.querySelector('.lD').value = l.descripcion || ''; r.querySelector('.lQ').value = dec(l.cantidad != null ? l.cantidad : 1); r.querySelector('.lP').value = dec(l.precio);
      r.querySelector('.lX').addEventListener('click', function () { if ($('ivLines').children.length <= 1) { msg('ivMsg', 'La factura necesita al menos una línea.', false); return; } r.remove(); recalc(); });
      $('ivLines').appendChild(r);
    }
    d.lines.forEach(addLine);
    function lines() {
      return Array.prototype.map.call($('ivLines').children, function (r) {
        var q = num(r.querySelector('.lQ').value), p = num(r.querySelector('.lP').value), ds = r.querySelector('.lD').value.trim();
        return { r: r, descripcion: ds, cantidad: q, precio: p, importe: isNaN(q) || isNaN(p) ? NaN : r2(q * p), empty: !ds && !r.querySelector('.lP').value.trim() };
      });
    }
    function totals() { var rate = Number($('ivRate').value), b = 0; lines().forEach(function (l) { if (!isNaN(l.importe)) b = r2(b + l.importe); }); var t = r2(b * rate / 100); return { base: b, tax: t, total: r2(b + t), rate: rate }; }
    function cliInfo() {
      var c = F.clients.filter(function (x) { return x.id === $('ivCli').value; })[0], el = $('ivCliInfo');
      if (!c) { el.innerHTML = ''; return; }
      var dir = [c.address, [c.zip, c.city].filter(Boolean).join(' '), c.province && c.province !== c.city ? '(' + c.province + ')' : '', c.country && c.country !== 'España' ? c.country : ''].filter(Boolean).join(', ');
      el.innerHTML = '<b>' + esc(c.name) + '</b> · NIF ' + esc(c.nif || '—') + (dir ? '<br>' + esc(dir) : '<br><span class="fac-tarde">Falta la dirección: es obligatoria en la factura. Complétala en Clientes.</span>')
        + '<br>' + (c.email ? esc(c.email) : '<span class="fac-tarde">Sin correo: no se podrá enviar desde aquí hasta que lo añadas.</span>') + ' <button type="button" class="abtn link xs" id="ivEditCli">Editar cliente</button>';
      $('ivEditCli').addEventListener('click', function () { var cur = collect().d; openClientForm(c, function (saved) { cur.clientId = saved.id; openInvoiceForm(cur); }, function () { openInvoiceForm(cur); }); });
    }
    function warn() {
      var w = [], dt = $('ivDate').value, op = isoOf($('ivOp').value), due = $('ivDue').value, last = facLastDate(rect);
      if (op && dt) { var m = /^(\d{4})-(\d{2})/.exec(op), y = Number(m[1]), mo = Number(m[2]) + 1; if (mo > 12) { mo = 1; y++; } var lim = y + '-' + ('0' + mo).slice(-2) + '-15';
        if (dt > lim) w.push('La fecha de expedición pasa del día 15 del mes siguiente a la operación (plazo del artículo 11 del Reglamento de facturación). Se puede emitir, pero conviene no retrasarla.'); }
      if (last && dt && dt < last) w.push('La última factura emitida de la serie es del ' + dmy(last) + ': la fecha de expedición no puede ser anterior.');
      if (due && dt && due < dt) w.push('El vencimiento es anterior a la fecha de expedición.');
      if (!cfg.iban) w.push('Falta el IBAN del club en Ajustes: sin él no se puede emitir.');
      $('ivWarn').innerHTML = w.map(function (t) { return '<div class="note warn">' + esc(t) + '</div>'; }).join('');
    }
    function recalc() {
      lines().forEach(function (l) { l.r.querySelector('.lI').textContent = isNaN(l.importe) ? '—' : money(l.importe); });
      var t = totals(); $('ivBase').textContent = money(t.base); $('ivTax').textContent = money(t.tax); $('ivTot').textContent = money(t.total);
      $('ivTaxL').textContent = t.rate ? 'IVA ' + t.rate + ' %' : 'IVA 0 % (exenta)';
      $('ivNotesL').textContent = t.rate ? 'Notas que salen en la factura' : 'Motivo de la exención (sale en la factura) *';
      warn();
    }
    /** Lee el formulario. strict = para guardar o emitir (todo obligatorio); sin strict, para la vista previa. */
    function collect(strict) {
      var t = totals(), ls = lines().filter(function (l) { return !l.empty; }), e = '';
      var d2 = { clientId: $('ivCli').value, date: $('ivDate').value, opDate: $('ivOp').value.trim(), due: $('ivDue').value, rate: t.rate, notes: $('ivNotes').value.trim(), internalNotes: $('ivInt').value.trim(),
        lines: ls.map(function (l) { return { descripcion: l.descripcion, cantidad: isNaN(l.cantidad) ? 0 : l.cantidad, precio: isNaN(l.precio) ? 0 : l.precio }; }) };
      if (d.id) d2.id = d.id;
      if (!d2.clientId) e = 'Elige el cliente.';
      else if (!d2.date) e = 'Escribe la fecha de expedición.';
      else if (!ls.length) e = 'Escribe al menos una línea.';
      else if (ls.some(function (l) { return !l.descripcion; })) e = 'Hay una línea sin descripción.';
      else if (ls.some(function (l) { return isNaN(l.cantidad) || isNaN(l.precio); })) e = 'Hay una cantidad o un precio mal escrito.';
      else if (ls.some(function (l) { return !l.cantidad; })) e = 'Hay una línea con cantidad 0.';
      else if (t.total <= 0) e = 'El total de la factura tiene que ser mayor que 0.';
      else if (strict && !t.rate && !d2.notes) e = 'Con IVA 0 % escribe el motivo de la exención: es obligatorio y sale en la factura.';
      return { d: Object.assign({}, d, d2), body: d2, err: e };
    }
    function closeForm() { $('fix').classList.remove('ancho'); closeFix(); }
    function save(then) {
      var c = collect(true); if (c.err) { msg('ivMsg', c.err, false); return; }
      busy(true, 'Guardando el borrador…'); touch();
      api({ action: 'adminInvoiceDraft', draft: c.body }).then(function (res) {
        busy(false);
        if (!res || !res.ok) { msg('ivMsg', srvErr(res, 'No se pudo guardar el borrador'), false); return; }
        var dd = Object.assign({}, c.d, res.draft || {}); delete dd.lost; d.id = dd.id || d.id;
        if (d.id) state.fac.drafts[d.id] = dd;
        then(dd);
      });
    }
    $('ivLines').addEventListener('input', recalc);
    ['ivRate', 'ivDate', 'ivDue'].forEach(function (id) { $(id).addEventListener('change', recalc); });
    $('ivOp').addEventListener('input', warn);
    $('ivCli').addEventListener('change', cliInfo);
    $('ivAdd').addEventListener('click', function () { addLine({ descripcion: '', cantidad: 1, precio: '' }); recalc(); var ls = $('ivLines').querySelectorAll('.lD'); try { ls[ls.length - 1].focus(); } catch (e) {} });
    $('ivNewCli').addEventListener('click', function () { var cur = collect().d; openClientForm(null, function (saved) { cur.clientId = saved.id; openInvoiceForm(cur); }, function () { openInvoiceForm(cur); }); });
    $('ivCancel').addEventListener('click', closeForm);
    $('ivSave').addEventListener('click', function () { save(function () { closeForm(); facReload('Borrador guardado. Aún no tiene número: lo recibe al emitirlo.'); }); });
    $('ivIssue').addEventListener('click', function () {
      if (!cfg.iban) { msg('ivMsg', 'Antes de emitir, guarda el IBAN del club en Ajustes (sale impreso en la factura). Puedes guardar el borrador mientras tanto.', false); return; }
      save(function (dd) {
        closeForm(); busy(true, 'Preparando…');
        loadFac(true).then(function () { busy(false); var y = facFind(dd.id); facIssue(y || { id: dd.id, number: '', state: 'Borrador', date: dd.date, total: dd.total != null ? dd.total : totals().total, clientName: (F.clients.filter(function (c) { return c.id === dd.clientId; })[0] || {}).name || '', type: dd.type, rectifies: dd.rectifies }); });
      });
    });
    $('ivPrev').addEventListener('click', function () {
      var c = collect(false); if (c.err) { msg('ivMsg', c.err, false); return; }
      busy(true, 'Preparando la vista previa…'); touch();
      api({ action: 'adminInvoicePreview', draft: c.body }).then(function (res) {
        busy(false);
        if (!res || !res.ok || !res.html) { msg('ivMsg', srvErr(res, 'No se pudo preparar la vista previa'), false); return; }
        facPreviewShow(res.html, 'Vista previa · ' + ((F.clients.filter(function (x) { return x.id === c.body.clientId; })[0] || {}).name || 'factura'));
      });
    });
    openModal(); cliInfo(); recalc();
  }
  /** Vista previa del PDF en la ventana de documentos (vw), dentro de un marco aislado (sin scripts). */
  function facPreviewShow(html, title) {
    var v = $('viewer'), box = v.querySelector('.vwbox'), was = !v.hidden;
    box.innerHTML = '<div class="vwhd"><div><div class="ttl">' + esc(title) + '</div><div class="sub2">Así saldrá el PDF. Es un borrador: no se ha emitido nada.</div></div><button id="vwClose" class="abtn link xs" type="button">Cerrar</button></div>'
      + '<iframe class="fac-prev" sandbox="" referrerpolicy="no-referrer" title="Vista previa de la factura"></iframe>';
    box.querySelector('iframe').srcdoc = String(html);
    v.classList.add('vwfac'); v.hidden = false; if (!was) state.vwFrom = document.activeElement;
    $('vwClose').addEventListener('click', closeViewer); v.addEventListener('click', vwBackdrop);
    try { $('vwClose').focus(); } catch (e) {}
  }
  /* ---------- clientes ---------- */
  function openClients() {
    var F = state.fac; if (!F) return;
    var cl = F.clients.slice().sort(function (a, b) { return (a.active === false) - (b.active === false) || String(a.name).localeCompare(String(b.name), 'es'); });
    $('fix').classList.remove('ancho');
    $('fixTitle').textContent = 'Clientes';
    $('fixBody').innerHTML = '<p class="muted small" style="margin:0 0 10px">Los datos de cada patrocinador que salen en sus facturas. Al emitir, la factura guarda una copia de los datos de ese momento: cambiarlos aquí no altera las ya emitidas.</p>'
      + '<div class="acts" style="margin:0 0 10px"><button id="clNew" class="abtn go" type="button">Nuevo cliente</button><button id="clClose" class="abtn link" type="button">Cerrar</button></div>'
      + (cl.length ? '<div class="fac-cli">' + cl.map(function (c) {
        var falta = [!c.address && 'dirección', !c.email && 'correo'].filter(Boolean);
        return '<div class="qrow acc"><span><b>' + esc(c.name) + '</b>' + (c.active === false ? ' <span class="pill">Inactivo</span>' : '') + '<br><span class="muted small">' + esc([c.nif, c.city].filter(Boolean).join(' · ')) + (c.email ? ' · ' + esc(c.email) : '') + '</span>'
          + (falta.length ? '<br><span class="fac-tarde small">Falta ' + esc(falta.join(' y ')) + '</span>' : '') + '</span><span><button class="abtn link xs" type="button" data-cl="' + esc(c.id) + '">Editar</button></span></div>';
      }).join('') + '</div>' : '<p class="empty">Todavía no hay clientes.</p>');
    openModal();
    $('clClose').addEventListener('click', closeFix);
    $('clNew').addEventListener('click', function () { openClientForm(null, function () { openClients(); }, openClients); });
    Array.prototype.forEach.call($('fixBody').querySelectorAll('[data-cl]'), function (b) {
      b.addEventListener('click', function () { var c = F.clients.filter(function (x) { return x.id === b.dataset.cl; })[0]; if (c) openClientForm(c, function () { openClients(); }, openClients); });
    });
  }
  /** Alta o edición de un cliente. onSaved(cliente) tras guardar; onBack() al cancelar. */
  function openClientForm(c, onSaved, onBack) {
    c = c || { country: 'España', active: true };
    var f = function (id, lab, v, extra) { return '<label>' + lab + '<input id="' + id + '" type="' + (id === 'clEmail' ? 'email' : 'text') + '" value="' + esc(v || '') + '"' + (extra || '') + '></label>'; };
    $('fix').classList.remove('ancho');
    $('fixTitle').textContent = c.id ? 'Editar cliente' : 'Nuevo cliente';
    $('fixBody').innerHTML = '<div class="frm">' + f('clName', 'Razón social *', c.name, ' maxlength="120" autocomplete="off"')
      + '<div class="row">' + f('clNif', 'NIF *', c.nif, ' maxlength="20" autocomplete="off" autocapitalize="characters"') + '<label>Activo<select id="clAct"><option value="1">Sí</option><option value="0">No (no sale al elegir cliente)</option></select></label></div>'
      + f('clAddr', 'Dirección *', c.address, ' maxlength="160"')
      + '<div class="row">' + f('clZip', 'Código postal', c.zip, ' maxlength="10" inputmode="numeric"') + f('clCity', 'Localidad', c.city, ' maxlength="80"') + '</div>'
      + '<div class="row">' + f('clProv', 'Provincia', c.province, ' maxlength="80"') + f('clCountry', 'País', c.country || 'España', ' maxlength="60"') + '</div>'
      + '<div class="row">' + f('clEmail', 'Correo para las facturas', c.email, ' maxlength="120" autocomplete="off"') + f('clPhone', 'Teléfono', c.phone, ' maxlength="30" inputmode="tel"') + '</div>'
      + f('clContact', 'Persona de contacto', c.contact, ' maxlength="80"') + f('clNotes', 'Notas internas', c.notes, ' maxlength="300"') + '</div>'
      + '<p class="muted small">La razón social, el NIF y la dirección completa son obligatorios en la factura.</p>'
      + '<div class="acts"><button id="clSave" class="abtn go" type="button">Guardar cliente</button><button id="clBack" class="abtn link" type="button">Volver</button></div><div id="clMsg" class="msg"></div>';
    $('clAct').value = c.active === false ? '0' : '1';
    openModal();
    $('clBack').addEventListener('click', function () { if (onBack) onBack(); else closeFix(); });
    $('clSave').addEventListener('click', function () {
      var v = function (id) { return $(id).value.trim(); };
      var cli = { name: v('clName'), nif: v('clNif').toUpperCase().replace(/[\s.\-]/g, ''), address: v('clAddr'), zip: v('clZip'), city: v('clCity'), province: v('clProv'), country: v('clCountry') || 'España', email: v('clEmail'), phone: v('clPhone'), contact: v('clContact'), notes: v('clNotes'), active: $('clAct').value === '1' };
      if (c.id) cli.id = c.id;
      var es = normKey(cli.country) === 'ESPANA';
      if (!cli.name) { msg('clMsg', 'Escribe la razón social.', false); return; }
      if (!cli.nif) { msg('clMsg', 'Escribe el NIF.', false); return; }
      if (es && !nifOk(cli.nif)) { msg('clMsg', 'El NIF ' + cli.nif + ' no es válido (revisa la letra o el dígito de control).', false); return; }
      if (!cli.address) { msg('clMsg', 'Escribe la dirección: es obligatoria en la factura.', false); return; }
      if (es && cli.zip && !/^\d{5}$/.test(cli.zip)) { msg('clMsg', 'El código postal tiene 5 cifras.', false); return; }
      if (cli.email && !mailOk(cli.email)) { msg('clMsg', 'El correo no es válido.', false); return; }
      busy(true, 'Guardando…'); touch();
      api({ action: 'adminClientSave', client: cli }).then(function (res) {
        busy(false);
        if (!res || !res.ok) { msg('clMsg', srvErr(res, 'No se pudo guardar el cliente'), false); return; }
        var saved = res.client || cli, F = state.fac;
        if (F) { F.clients = F.clients.filter(function (x) { return x.id !== saved.id; }).concat([saved]); }
        toast('Cliente guardado: ' + saved.name);
        loadFac(true); onSaved(saved);
      });
    });
  }
  /* ---------- ajustes de facturación ---------- */
  function openFacCfg() {
    var F = state.fac; if (!F) return; var c = F.cfg || {}, club = c.club || {};
    $('fix').classList.remove('ancho');
    $('fixTitle').textContent = 'Ajustes de facturación';
    $('fixBody').innerHTML = '<p class="muted small" style="margin:0 0 8px">Emisor: <b>' + esc(club.name || 'C.D. Probikes Morón') + '</b>' + (club.nif ? ' · NIF ' + esc(club.nif) : '') + (club.addr ? '<br>' + esc(club.addr) : '') + '</p>'
      + '<div class="frm"><div class="row"><label>Correo que sale en la factura<input id="fcEmail" type="email" value="' + esc(c.email || '') + '"></label><label>Teléfono<input id="fcPhone" type="text" inputmode="tel" value="' + esc(c.phone || '') + '"></label></div>'
      + '<label>IBAN de la cuenta del club (sale en la factura)<input id="fcIban" type="text" autocomplete="off" spellcheck="false" placeholder="ES00 0000 0000 0000 0000 0000" value="' + esc(ibanFmt(c.iban || '')) + '"></label>'
      + '<label>Nota sobre la numeración (interna)<input id="fcNote" type="text" maxlength="200" value="' + esc(c.nextNote || '') + '"></label></div>'
      + '<div class="qrow" style="margin-top:10px"><span>Próxima factura</span><span></span><span class="n"><b>' + esc(c.nextNumber || '—') + '</b></span></div>'
      + '<div class="qrow"><span>Próxima rectificativa</span><span></span><span class="n"><b>' + esc(c.nextRectNumber || '—') + '</b></span></div>'
      + '<p class="muted small" style="margin:4px 0 0">La numeración la lleva el servidor: es correlativa, sin huecos, y un número anulado no se vuelve a usar.</p>'
      + '<div class="acts"><button id="fcSave" class="abtn go" type="button">Guardar ajustes</button><button id="fcClose" class="abtn link" type="button">Cerrar</button></div><div id="fcMsg2" class="msg"></div>'
      + '<div class="sec" style="margin:18px 0 8px"><span>Logo de la factura</span></div>'
      + '<p class="muted small" style="margin:0 0 8px">' + (c.logo ? 'Hay un logo guardado: sale arriba a la izquierda de la factura.' : 'Sin logo: la factura lleva el nombre del club en verde.') + ' PNG horizontal, fondo transparente o blanco, de 300 KB como mucho. El anterior se guarda en «_antiguos».</p>'
      + '<label class="abtn link" style="cursor:pointer">Subir logo (PNG)<input id="fcLogo" type="file" accept="image/png" hidden></label><div id="fcLogoMsg" class="msg"></div>'
      + '<div class="sec" style="margin:18px 0 8px"><span>Registro de facturación</span></div>'
      + '<p class="muted small" style="margin:0 0 8px">Cada factura emitida o anulada deja un registro encadenado con su huella (preparado para VeriFactu). ' + (c.verifactuOn ? 'El envío a la Agencia Tributaria está activado.' : 'El envío a la Agencia Tributaria aún no está activo: hoy no es obligatorio.') + '</p>'
      + '<button id="fcChain" class="abtn link" type="button">Comprobar la cadena de registros</button><div id="fcChainMsg" class="msg"></div>';
    openModal();
    $('fcClose').addEventListener('click', closeFix);
    $('fcSave').addEventListener('click', function () {
      var em = $('fcEmail').value.trim(), ph = $('fcPhone').value.trim(), ib = $('fcIban').value.toUpperCase().replace(/\s/g, '');
      if (!mailOk(em)) { msg('fcMsg2', 'Escribe un correo válido.', false); return; }
      if (ib && !ibanOk(ib)) { msg('fcMsg2', 'El IBAN no es válido: tiene que ser una cuenta española (ES y 22 cifras) con los dígitos de control correctos.', false); return; }
      busy(true, 'Guardando…'); touch();
      api({ action: 'adminInvoiceConfig', set: { email: em, phone: ph, iban: ib, nextNote: $('fcNote').value.trim() } }).then(function (res) {
        busy(false);
        if (!res || !res.ok) { msg('fcMsg2', srvErr(res, 'No se pudieron guardar los ajustes'), false); return; }
        if (res.config) state.fac.cfg = res.config;
        closeFix(); if (state.tab === 'fac') renderFac(); toast('Ajustes de facturación guardados.');
      });
    });
    $('fcLogo').addEventListener('change', function () {
      var f = this.files && this.files[0]; this.value = ''; if (!f) return;
      if (f.type !== 'image/png') { msg('fcLogoMsg', 'Tiene que ser un PNG.', false); return; }
      if (f.size > 300 * 1024) { msg('fcLogoMsg', 'Pesa ' + Math.round(f.size / 1024) + ' KB: como mucho 300 KB.', false); return; }
      var fr = new FileReader();
      fr.onload = function () {
        busy(true, 'Subiendo el logo…'); touch();
        api({ action: 'adminInvoiceLogo', dataUrl: String(fr.result) }).then(function (res) {
          busy(false);
          if (!res || !res.ok) { msg('fcLogoMsg', srvErr(res, 'No se pudo guardar el logo'), false); return; }
          state.fac.cfg.logo = true; msg('fcLogoMsg', 'Logo guardado. Sale en las facturas que se emitan a partir de ahora.', true);
        });
      };
      fr.readAsDataURL(f);
    });
    $('fcChain').addEventListener('click', function () {
      busy(true, 'Comprobando la cadena…'); touch();
      api({ action: 'adminInvoiceChainCheck' }).then(function (res) {
        busy(false);
        if (res && res.broken) { msg('fcChainMsg', 'La cadena está rota en la fila ' + res.broken.row + (res.broken.number ? ' (factura ' + res.broken.number + ')' : '') + ': alguien ha cambiado ese registro a mano en la hoja.', false); return; }
        if (!res || !res.ok) { msg('fcChainMsg', srvErr(res, 'No se pudo comprobar'), false); return; }
        msg('fcChainMsg', 'Todo correcto: ' + plural(Number(res.rows) || 0, 'registro comprobado', 'registros comprobados') + ', ninguno alterado.', true);
      });
    });
  }
  /** Atajo del Inicio: abre «Facturar» y la ventana de nueva factura. */
  function nuevaFacturaEmitida() {
    if (!v48()) { toast('Falta la versión 48 del servidor.'); return; }
    selectTab('fac');
    (state.facLoading || loadFac()).then(function () { if (state.fac) openInvoiceForm(facNewDraft()); });
  }

  /* ---------- pestaña Más ---------- */
  /* Aprobación automática (apagada por defecto): solo tickets pequeños de conceptos rutinarios. */
  var AUTO_EXCL = ['Honorarios profesionales', 'Media/Filmaker', 'Social media'];
  function autoConcepts() { return ((state.rep.meta && state.rep.meta.concepts) || []).filter(function (c) { return AUTO_EXCL.indexOf(c) < 0; }); }
  function autoHtml() {
    var a = state.rep.autoApprove || { enabled: false, maxAmount: 30, concepts: [], sampleEvery: 5 }, cs = autoConcepts();
    return '<div class="sec"><span>Aprobación automática</span><span id="aaState" class="pill ' + (a.enabled ? 'rev' : '') + '">' + (a.enabled ? 'Activada' : 'Apagada') + '</span></div>'
      + '<div class="acard"><p class="muted small" style="margin:0 0 8px">Solo para <b>tickets pequeños</b> de los conceptos que marques. Se anotan como «Revisado · Auto». Aun así, <b>1 de cada N</b> se deja para revisión manual. Puedes apagarla cuando quieras.</p>'
      + (state.rep.autoApprove ? '' : '<p class="muted small" style="margin:0 0 8px">Esta función necesita la versión nueva del servidor.</p>')
      + '<label class="check" style="margin-top:0"><input id="aaOn" type="checkbox"' + (a.enabled ? ' checked' : '') + '> Aprobar automáticamente</label>'
      + '<div class="frm"><div class="row"><label class="fl">Importe máximo (€)<input id="aaMax" type="text" inputmode="decimal" value="' + esc(String(a.maxAmount).replace('.', ',')) + '"></label><label class="fl">Revisar a mano 1 de cada…<input id="aaN" type="text" inputmode="numeric" value="' + esc(a.sampleEvery) + '"></label></div>'
      + '<div class="fl">Conceptos que se aprueban solos</div><div class="aaList">' + cs.map(function (c, i) { return '<label class="check"><input type="checkbox" data-aac="' + esc(c) + '"' + ((a.concepts || []).indexOf(c) >= 0 ? ' checked' : '') + '> ' + esc(c) + '</label>'; }).join('') + '</div>'
      + '<button id="aaSave" class="abtn go" type="button">Guardar</button><div id="aaMsg" class="msg"></div></div></div>';
  }
  function wireAuto() {
    $('aaSave').addEventListener('click', function () {
      var was = state.rep.autoApprove && state.rep.autoApprove.enabled, on = $('aaOn').checked, mx = num($('aaMax').value), n = num($('aaN').value);
      var cs = Array.prototype.filter.call($('tab-mas').querySelectorAll('[data-aac]'), function (i) { return i.checked; }).map(function (i) { return i.dataset.aac; });
      if ($('aaMax').value.trim() === '' || isNaN(mx) || mx <= 0 || mx > 200) { msg('aaMsg', 'El importe máximo debe estar entre 0,01 y 200 €.', false); return; }
      if (isNaN(n) || n !== Math.floor(n) || n < 2 || n > 50) { msg('aaMsg', 'Revisar a mano 1 de cada…: escribe un número entero entre 2 y 50.', false); return; }
      if (on && !cs.length) { msg('aaMsg', 'Marca al menos un concepto.', false); return; }
      if (on && !was && !window.confirm('Vas a activar la aprobación automática: los tickets de hasta ' + fmt(mx) + ' € de los conceptos marcados se aprobarán solos (salvo 1 de cada ' + n + '). ¿Activarla?')) return;
      busy(true, 'Guardando…'); touch();
      api({ action: 'adminSetAutoApprove', enabled: on, maxAmount: mx, concepts: cs, sampleEvery: n }).then(function (res) {
        busy(false);
        if (!res || !res.ok) { msg('aaMsg', srvErr(res, 'No se pudo guardar'), false); return; }
        state.rep.autoApprove = res.autoApprove; var st = $('aaState'); st.textContent = res.autoApprove.enabled ? 'Activada' : 'Apagada'; st.className = 'pill' + (res.autoApprove.enabled ? ' rev' : '');
        msg('aaMsg', res.autoApprove.enabled ? 'Guardado. La aprobación automática está activada.' : 'Guardado. La aprobación automática está apagada.', true);
      });
    });
  }
  /* Lectura de papeles con IA: la clave se guarda solo en el servidor y nunca vuelve a la web. */
  function aiOf() { return Object.assign({ hasKey: false, enabled: false, model: '', dailyMax: 50, usedToday: 0 }, state.rep && state.rep.ai || {}); }
  /** Quita de un texto cualquier cosa que parezca una clave, por si el servidor la repitiera en un error. */
  function aiErr(res, def) { return String(srvErr(res, def)).replace(/sk-ant-\S*/gi, '…'); }
  function aiHtml() {
    return '<div class="sec"><span>Lectura de papeles con IA</span><span id="aiState" class="pill"></span></div>'
      + '<div class="acard"><div id="aiStat" class="sub2" style="margin:0 0 8px"></div>'
      + (state.rep.ai ? '' : '<p class="muted small" style="margin:0 0 8px">Esta función necesita la versión nueva del servidor.</p>')
      + '<p class="muted small" style="margin:0 0 8px">La foto del papel se envía a Anthropic para leerla y rellenar el formulario del equipo. Cuesta unos céntimos por papel. La clave se guarda solo en el servidor y no se vuelve a mostrar.</p>'
      + '<div class="frm"><label class="fl">Clave de la IA<input id="aiKey" type="password" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="sk-ant-…"></label>'
      + '<div class="acts" style="margin-top:0"><button id="aiKeySave" class="abtn go" type="button">Guardar clave</button></div><div id="aiKeyMsg" class="msg" style="margin-top:0"></div></div>'
      + '<div style="margin-top:14px;padding-top:10px;border-top:1px solid var(--line)"><p id="aiNoKey" class="muted small" style="margin:0 0 8px" hidden>Primero guarda la clave de la IA para poder activar la lectura.</p>'
      + '<label class="check" style="margin-top:0"><input id="aiOn" type="checkbox"> Lectura automática</label>'
      + '<div class="frm"><label class="fl">Tope diario de lecturas<input id="aiMax" type="text" inputmode="numeric" autocomplete="off" placeholder="1 a 1000"></label>'
      + '<div class="acts" style="margin-top:0"><button id="aiCfgSave" class="abtn go" type="button">Guardar</button><button id="aiTest" class="abtn link" type="button">Probar conexión</button></div>'
      + '<div id="aiCfgMsg" class="msg" style="margin-top:0"></div><div id="aiTestMsg" class="msg" style="margin-top:0"></div></div></div></div>';
  }
  /** Pone al día estado, botones y bloqueos. fields = también reescribe el interruptor y el tope (no al guardar la clave, para no pisar lo que se esté editando). */
  function aiPaint(fields) {
    var a = aiOf(), st = $('aiState'), key = a.hasKey;
    st.textContent = !key ? 'Falta la clave' : (a.enabled ? 'Activada' : 'Apagada'); st.className = 'pill' + (!key ? ' pend' : (a.enabled ? ' rev' : ''));
    $('aiStat').textContent = (a.model ? 'Modelo: ' + a.model + ' · ' : '') + 'Hoy: ' + (Number(a.usedToday) || 0) + ' de ' + (Number(a.dailyMax) || 0) + ' lecturas';
    $('aiKeySave').textContent = key ? 'Cambiar clave' : 'Guardar clave';
    $('aiNoKey').hidden = key;
    ['aiOn', 'aiMax', 'aiCfgSave', 'aiTest'].forEach(function (id) { $(id).disabled = !key; });
    if (fields) { $('aiOn').checked = !!a.enabled && key; $('aiMax').value = String(a.dailyMax); }
  }
  function wireAi() {
    aiPaint(true);
    $('aiKeySave').addEventListener('click', function () {
      var inp = $('aiKey'), k = inp.value.trim();
      if (!k) { msg('aiKeyMsg', 'Pega la clave de la IA.', false); return; }
      if (!/^sk-ant-\S{12,}$/.test(k)) { msg('aiKeyMsg', 'La clave no parece válida: debe empezar por «sk-ant-» y no llevar espacios.', false); return; }
      if (aiOf().hasKey && !window.confirm('Ya hay una clave de la IA guardada en el servidor. ¿Sustituirla por esta? La anterior dejará de usarse.')) { k = ''; return; }
      var body = { action: 'adminSetAiKey', key: k }; k = '';
      busy(true, 'Guardando la clave…'); touch();
      api(body).then(function (res) {
        body.key = ''; busy(false);
        if (!res || !res.ok) { msg('aiKeyMsg', aiErr(res, 'No se pudo guardar la clave'), false); return; }
        inp.value = ''; state.rep.ai = res.ai || Object.assign({}, aiOf(), { hasKey: true });
        aiPaint(false); renderRev(); msg('aiKeyMsg', 'Clave guardada', true);
      });
    });
    $('aiCfgSave').addEventListener('click', function () {
      var raw = $('aiMax').value.trim(), on = $('aiOn').checked;
      if (!/^\d+$/.test(raw) || Number(raw) < 1 || Number(raw) > 1000) { msg('aiCfgMsg', 'El tope diario debe ser un número entero entre 1 y 1000.', false); return; }
      busy(true, 'Guardando…'); touch();
      api({ action: 'adminAiConfig', enabled: on, dailyMax: Number(raw) }).then(function (res) {
        busy(false);
        if (!res || !res.ok) { msg('aiCfgMsg', aiErr(res, 'No se pudo guardar'), false); return; }
        state.rep.ai = res.ai || Object.assign({}, aiOf(), { enabled: on, dailyMax: Number(raw) });
        aiPaint(true); renderRev(); msg('aiCfgMsg', aiOf().enabled ? 'Guardado. La lectura automática está activada.' : 'Guardado. La lectura automática está apagada.', true);
      });
    });
    $('aiTest').addEventListener('click', function () {
      $('aiTestMsg').textContent = ''; busy(true, 'Probando la conexión…'); touch();
      api({ action: 'adminAiTest' }).then(function (res) {
        busy(false);
        if (!res || !res.ok) { msg('aiTestMsg', aiErr(res, 'No se pudo conectar con la IA'), false); return; }
        msg('aiTestMsg', 'Conectado · modelo ' + String(res.model || '—') + ' · ' + String(res.ms != null ? res.ms : '—') + ' ms', true);
      });
    });
  }
  /** Resumen de una ejecución de copia+control (lo que devuelve adminControl en result, o rep.control). */
  function controlSummary(res) {
    var h = (res && res.health) || res || {}, miss = Array.isArray(h.missing) ? h.missing.length : (Number(h.missing) || 0);
    var s = 'Copia: ' + ((res && res.backup) || '—') + ' · Archivos: ' + (h.found != null ? h.found : '—') + ' encontrados de ' + (h.expected != null ? h.expected : '—') + ' esperados' + (miss ? ' · ' + plural(miss, 'archivo falta', 'archivos faltan') : '');
    if (res && res.alert) s += ' · Aviso: ' + res.alert;
    return s;
  }
  /** v41: en «Más», con qué se ha entrado y botón para cerrar la sesión en todos los dispositivos. */
  function masAccess() {
    var si = state.sinfo || {}, box = document.createElement('div');
    box.innerHTML = '<div class="sec"><span>Acceso</span></div><div class="card"><p style="margin:0 0 6px">' + (si.email ? 'Has entrado como <b>' + esc(si.email) + '</b>' + (si.via === 'clave' ? ' (clave de emergencia)' : ' (código por correo)') : 'Sesión abierta') + (si.expires ? '. La sesión caduca el ' + esc(dmy(si.expires, true)) + '.' : '.') + '</p>'
      + '<p class="muted small" style="margin:0 0 10px">Se entra con el correo y un código de 6 cifras que caduca en 10 minutos. La clave de emergencia solo sirve si el correo falla, y cada uso se avisa por correo.</p>'
      + '<button id="logoutAll" class="btn" type="button">Cerrar la sesión en todos los dispositivos</button></div>';
    $('tab-mas').appendChild(box);
    $('logoutAll').addEventListener('click', function () {
      if (!confirm('¿Cerrar la sesión en todos los dispositivos (también en este)? Habrá que volver a entrar con el código.')) return;
      busy(true, 'Cerrando sesiones…');
      api({ action: 'adminLogoutAll' }).then(function (res) { busy(false); if (res && res.ok) { state.key = ''; logout(res.message || 'Sesiones cerradas.'); } else toast(srvErr(res, 'No se pudieron cerrar')); });
    });
  }
  function renderMas() { renderMas0(); masAccess(); }
  function renderMas0() {
    var r = state.rep, c = r.control || {}, team = r.team || [], h = c.health || c;
    var miss = Array.isArray(h.missing) ? h.missing.length : (Number(h.missing) || 0), known = !!(c.backup || c.at);
    var good = known && miss === 0 && /^OK/.test(String(c.backup || ''));
    var dot = known ? '<span class="dot ' + (good ? 'ok' : 'ko') + '" aria-hidden="true"></span>' : '';
    var rows = h.rows != null ? h.rows : r.registroRows;
    $('tab-mas').innerHTML = '<div class="sec"><span>' + dot + 'Estado del sistema</span><span class="pill ' + (known ? (good ? 'rev' : 'inc') : '') + '">' + (known ? (good ? 'Todo correcto' : 'Revisar') : 'Sin datos') + '</span></div>'
      + '<div class="acard"><div class="qrow"><span>Copia de seguridad</span><span class="n">' + esc(c.backup || '—') + '</span><span></span></div>'
      + '<div class="qrow"><span>Control de archivos</span><span class="n">' + esc(c.detail || '—') + '</span><span></span></div>'
      + '<div class="qrow"><span>Gastos en el registro</span><span class="n">' + esc(rows != null ? rows : '—') + '</span><span></span></div>'
      + '<div class="qrow"><span>Justificantes esperados / encontrados</span><span class="n">' + esc(h.expected != null ? h.expected : '—') + '</span><span class="n">' + esc(h.found != null ? h.found : '—') + '</span></div>'
      + '<div class="qrow"><span>Justificantes que faltan</span><span class="n' + (miss ? ' bad' : '') + '">' + esc(h.missing != null ? miss : '—') + '</span><span></span></div>'
      + '<div class="qrow"><span>Último control</span><span class="n">' + esc(c.at ? dmy(c.at, true) : '—') + '</span><span></span></div>'
      + '<div class="acts"><button id="ctlRun" class="abtn link" type="button">Ejecutar control ahora</button></div><div id="ctlMsg" class="msg' + (state.ctlMsg ? ' good' : '') + '">' + esc(state.ctlMsg) + '</div></div>'
      + autoHtml()
      + '<div id="aiBox">' + aiHtml() + '</div>'
      + '<div class="sec"><span>Avisos y copias por correo</span></div>'
      + '<div class="acard"><p class="muted small" style="margin:0 0 8px"><b>Aviso de pendientes:</b> te llega' + (r.reminderEmail ? ' a ' + esc(r.reminderEmail) : '') + ' los lunes si hay gastos por revisar, y cada 2 días si se acumulan 10 o más.<br><b>Copia por correo:</b> el día 1 de cada mes, con todos los datos en archivos que abre Excel. Guárdala en tu ordenador.</p>'
      + '<div class="acts"><button id="mDigest" class="abtn link" type="button">Enviarme ahora el aviso</button><button id="mBackup" class="abtn link" type="button">Enviarme ahora la copia</button></div><div id="mMsg" class="msg"></div></div>'
      + (team.length ? '<details class="more2"><summary>Correos del equipo (acceso a la app y avisos)</summary><div class="frm">'
        + '<p class="muted small" style="margin:0">Con su correo cada persona entra en la app con su PIN personal. Además, quien tenga correo recibe un aviso cuando apruebas o marcas una incidencia en sus gastos, y cuando se le liquida. Quien no lo tenga, no recibe nada. Los correos se guardan solo en el servidor, no en la web.</p>'
        + team.map(function (t) { return '<label class="tm">' + esc(t.name) + '<input type="text" inputmode="email" autocapitalize="off" data-tm="' + esc(t.name) + '" placeholder="correo (opcional)" value="' + esc(t.email) + '"></label>'; }).join('')
        + '<button id="tmSave" class="abtn go" type="button">Guardar correos</button><div id="tmMsg" class="msg"></div></div></details>' : '')
      + '<div class="sec"><span>Acceso del equipo a la app</span></div><div class="acard" id="accBox">' + accHtml() + '</div>'
      + v38Html()
      + '<p class="muted small">La clave de esta pantalla se guarda solo en este navegador mientras la sesión está abierta (o en el dispositivo, si marcaste «recordar»). La sesión se cierra tras 20 minutos sin usarla; si marcaste «recordar», la clave se conserva para la próxima vez.</p>'
      + '<button id="refresh" class="btn" type="button">Actualizar datos</button>';
    $('refresh').addEventListener('click', function () { refreshBg({ full: true, msg: 'Datos actualizados' }); });
    wireV38();
    $('ctlRun').addEventListener('click', function () {
      busy(true, 'Haciendo la copia y el control…'); touch();
      api({ action: 'adminControl' }).then(function (res) {
        busy(false);
        if (!res || !res.ok) { msg('ctlMsg', srvErr(res, 'No se pudo ejecutar el control'), false); return; }
        state.ctlMsg = 'Control ejecutado ' + dmy(today()) + ' · ' + controlSummary(res.result || {});
        msg('ctlMsg', state.ctlMsg, true); toast('Control ejecutado'); refreshBg();
      });
    });
    wireAuto(); wireAi();
    function mail(btn, action, label) {
      $(btn).addEventListener('click', function () {
        busy(true, 'Enviando…'); touch();
        api({ action: action }).then(function (res) { busy(false); if (!res || !res.ok) { msg('mMsg', srvErr(res, 'No se pudo enviar'), false); return; } msg('mMsg', label + ' se ha enviado a tu correo.', true); });
      });
    }
    mail('mDigest', 'adminDigestTest', 'El aviso'); mail('mBackup', 'adminBackupMailNow', 'La copia');
    wireAcc(); if (!state.acc && !state.accLoading) loadAcc();
    var tm = $('tmSave'); if (tm) tm.addEventListener('click', function () {
      var emails = {}; Array.prototype.forEach.call($('tab-mas').querySelectorAll('[data-tm]'), function (i) { emails[i.dataset.tm] = i.value.trim(); });
      busy(true, 'Guardando…'); touch();
      api({ action: 'adminSetTeamEmails', emails: emails }).then(function (res) { busy(false); if (!res || !res.ok) { msg('tmMsg', srvErr(res, 'No se pudo guardar'), false); return; } state.rep.team = res.team; msg('tmMsg', 'Guardado: ' + res.n + ' persona(s) con correo.', true); loadAcc(); });
    });
  }

  /* ---------- v46: pestaña Documentación (expediente de cada persona, firma del club, paquetes, corredores) ---------- */
  var DST = { ok: ['ok', 'Al día'], pronto: ['soon', 'Caduca pronto'], caducado: ['bad', 'Caducado'], falta: ['bad', 'Falta'], antigua: ['bad', 'Versión antigua'], club: ['soon', 'Falta firma del club'], borrador: ['off', 'Sin publicar'] };
  function loadDoc() {
    var box = $('tab-doc'); if (!state.doc) box.innerHTML = '<p class="empty">Cargando la documentación…</p>';
    api({ action: 'adminDocs' }).then(function (r) { if (!r || !r.ok) { box.innerHTML = '<p class="empty">' + esc(srvErr(r, 'No se pudo cargar')) + '</p>'; return; } state.doc = r; if (!editingIn('tab-doc')) renderDoc(); try { document.dispatchEvent(new CustomEvent('admin:data')); } catch (e) {} })
      .catch(function () { if (!state.doc) box.innerHTML = '<p class="empty">No se pudo conectar.</p>'; });
  }
  function docPending(p) { return p.items.filter(function (i) { return i.required && /falta|antigua|caducado/.test(i.state); }).length; }
  function renderDoc() {
    var d = state.doc, box = $('tab-doc'), q = (state.docQ || '').toLowerCase(), h = '';
    var withPend = d.people.filter(function (p) { return docPending(p); }).length;
    $('nDoc').textContent = withPend ? '(' + withPend + ')' : '';
    h += '<div class="acard"><b>' + d.people.length + ' personas</b> · ' + (d.people.length - withPend) + ' con todo al día · ' + withPend + ' con pendientes'
      + '<p class="muted small" style="margin:6px 0 0">Cada persona sube su documentación y firma desde la app del equipo (pestaña «Documentos»). Los archivos están en la carpeta privada «EXPEDIENTES SCOTT-ISB 2027 (PRIVADO)» de tu Drive. Cada vez que abres o descargas un documento queda anotado en la pestaña «Accesos documentación» de la hoja.</p>'
      + '<p style="margin:10px 0 0">' + (d.signOn ? '<span class="pill rev">Documentos para firmar publicados</span> <button class="abtn link xs" type="button" id="dSignOff">Retirar</button>' : '<span class="pill pend">Los documentos para firmar aún no están publicados</span> <button class="abtn go xs" type="button" id="dSignOn">Publicar para firmar</button>') + '</p></div>';
    if (d.pendingClub.length) {
      h += '<div class="sec"><span>Pendiente de la firma del club (' + d.pendingClub.length + ')</span><button class="abtn go" type="button" id="dClubBtn">Firmar como club</button></div><div class="acard">'
        + d.pendingClub.map(function (x) { return '<label class="qrow" style="grid-template-columns:auto 1fr auto"><input type="checkbox" class="dcl" value="' + esc(x.recId) + '" checked><span><b>' + esc(x.person) + '</b> · ' + esc(x.title) + '</span><span class="muted small">' + dmy(x.date.slice(0, 10)) + '</span></label>'; }).join('')
        + '<div id="dClubBox" hidden></div></div>';
    }
    h += '<div class="sec"><span>Por persona</span><input id="dQ" type="search" placeholder="Buscar persona o documento" value="' + esc(state.docQ || '') + '" style="max-width:240px;min-height:40px"></div>'
      + '<div class="dleg"><span><i style="border-color:var(--ok)"></i>Al día</span><span><i style="border-color:var(--warn)"></i>Caduca en 30 días</span><span><i style="border-color:var(--danger)"></i>Falta o caducado</span><span><b>Negrita</b> = para firmar · normal = para subir</span></div>';
    d.people.filter(function (p) { return !q || p.name.toLowerCase().indexOf(q) >= 0 || p.items.some(function (i) { return i.title.toLowerCase().indexOf(q) >= 0; }); }).forEach(function (p) {
      var pend = docPending(p), pc = p.total ? Math.round(p.done / p.total * 100) : 100;
      h += '<details class="dper"' + (q ? ' open' : '') + '><summary><b>' + esc(p.name) + '</b><span class="pill">' + (p.role === 'corredor' ? 'Corredor' : 'Staff') + '</span><span class="dmini"><i style="width:' + pc + '%"></i></span><span class="dn">' + (pend ? pend + ' pendiente' + (pend === 1 ? '' : 's') : 'Al día') + '</span></summary><div class="dchips">'
        + p.items.map(function (i) {
          var st = DST[i.state] || DST.falta, cls = 'dchip ' + (i.kind === 'sign' ? 'sign ' : '') + (!i.required && i.state === 'falta' ? 'opt' : st[0]) + (i.recId && i.state !== 'falta' && i.state !== 'borrador' ? ' open' : '');
          var sub = !i.required && i.state === 'falta' ? 'Opcional' : st[1] + (i.expires ? ' · ' + dmy(i.expires) : (i.date && i.state !== 'falta' ? ' · ' + dmy(i.date) : ''));
          return '<button type="button" class="' + cls + '" data-rec="' + esc(i.recId || '') + '" data-n="' + (i.nfiles || 1) + '" data-p="' + esc(p.name) + '">' + esc(i.title) + '<small>' + esc(sub) + '</small></button>';
        }).join('') + '</div></details>';
    });
    h += '<div class="sec"><span>Preparar paquete (ZIP)</span></div><div class="acard"><p class="muted small" style="margin:0 0 8px">Para mandar a una organización, al seguro o al hotel: elige personas y documentos y se descarga un ZIP.</p>'
      + '<p class="sub">Personas <button class="abtn link xs" type="button" id="dAllP">Todas</button></p><div class="dgrid">' + d.people.map(function (p) { return '<label><input type="checkbox" class="dpp" value="' + esc(p.name) + '"> ' + esc(p.name) + '</label>'; }).join('') + '</div>'
      + '<p class="sub" style="margin-top:12px">Documentos</p><div class="dgrid">' + d.up.concat(d.sign.filter(function (x) { return !x.repeat; }).map(function (x) { return { id: x.id, title: x.title, sign: 1 }; })).map(function (x) { return '<label><input type="checkbox" class="dpd" value="' + esc(x.id) + '"> ' + (x.sign ? '<b>' + esc(x.title) + '</b>' : esc(x.title)) + '</label>'; }).join('') + '</div>'
      + '<button class="abtn go" type="button" id="dPack" style="margin-top:12px">Descargar ZIP</button><div id="dPackMsg" class="msg"></div></div>';
    h += '<div class="sec"><span>Nuevo documento para firmar</span></div><div class="acard"><p class="muted small" style="margin:0 0 8px">Acta de entrega de material o un contrato / convenio en PDF. Lo firma la persona en la app y después el club.</p>'
      + '<label class="sub">Persona</label><select id="dNP">' + d.people.map(function (p) { return '<option>' + esc(p.name) + '</option>'; }).join('') + '</select>'
      + '<label class="sub" style="margin-top:8px">Tipo</label><select id="dNT"><option value="material">Acta de entrega de material</option><option value="contrato">Contrato o convenio (PDF) para firmar en la app</option><option value="firmado">Contrato ya firmado (subir PDF o foto)</option></select>'
      + '<div id="dNMat"><p class="sub" style="margin-top:8px">Material (nombre · unidades · nº de serie o talla)</p><div id="dItems"></div><button class="abtn link xs" type="button" id="dAddItem">+ Añadir línea</button></div>'
      + '<div id="dNCon" hidden><label class="sub" style="margin-top:8px">Título</label><input id="dNTit" type="text" placeholder="Convenio de colaboración 2027"><label class="sub" style="margin-top:8px" id="dNFileL">PDF del contrato</label><input id="dNFile" type="file" accept="application/pdf">'
      + '<div id="dNSig" hidden><label class="sub" style="margin-top:8px">Fecha de firma (opcional)</label><input id="dNDate" type="date"><p class="muted small" style="margin:6px 0 0">Se guarda en su expediente como <b>firmado</b>, sin pedirle nada ni enviarle correos. Solo para contratos que ya tengan la firma de las dos partes.</p></div></div>'
      + '<label id="dNMailL" style="display:flex;gap:8px;align-items:center;margin-top:10px;font-size:14px"><input type="checkbox" id="dNMail" checked> Avisarle por correo</label>'
      + '<button class="abtn go" type="button" id="dNew" style="margin-top:10px">Crear documento</button><div id="dNewMsg" class="msg"></div></div>';
    var riders = d.people.filter(function (p) { return p.role === 'corredor'; });
    h += '<div class="sec"><span>Subir un documento de otra persona</span></div><div class="acard"><p class="muted small" style="margin:0 0 8px">Si alguien te pasa su DNI, licencia, etc., lo subes tú a su expediente. Las fotos se reducen solas; recórtalas antes para que solo se vea el documento.</p>'
      + '<label class="sub">Persona</label><select id="dUP">' + d.people.map(function (p) { return '<option>' + esc(p.name) + '</option>'; }).join('') + '</select>'
      + '<label class="sub" style="margin-top:8px">Documento</label><select id="dUD"></select><div id="dUF"></div>'
      + '<button class="abtn go" type="button" id="dUSave" style="margin-top:10px">Guardar en su expediente</button><div id="dUMsg" class="msg"></div></div>';
    h += '<div class="sec"><span>Corredores</span></div><div class="acard"><p class="muted small" style="margin:0 0 8px">El staff sale de la lista de la app de gastos. Aquí das de alta a los corredores: entran en la app con su correo y un PIN, y solo ven «Documentos».</p>'
      + (riders.length ? riders.map(function (p) { return '<div class="qrow acc"><span><b>' + esc(p.name) + '</b><br><span class="muted small">' + esc(p.expenses ? 'También apunta gastos' : (p.email || 'sin correo')) + '</span></span><span></span><span>' + (p.expenses ? '<button class="abtn link xs" type="button" data-rrole="staff" data-rn="' + esc(p.name) + '">Volver a staff</button>' : '<button class="abtn link xs" type="button" data-rdel="' + esc(p.name) + '">Dar de baja</button>') + '</span></div>'; }).join('') : '<p class="muted small">Todavía no hay corredores.</p>')
      + (d.people.some(function (p) { return p.role === 'staff'; }) ? '<p class="sub" style="margin-top:12px">¿Alguien del staff también corre?</p><div class="ditem" style="grid-template-columns:1fr auto"><select id="dRS">' + d.people.filter(function (p) { return p.role === 'staff'; }).map(function (p) { return '<option>' + esc(p.name) + '</option>'; }).join('') + '</select><button class="abtn" type="button" id="dRSet">Pasar a corredor</button></div><p class="muted small" style="margin:4px 0 0">Se le piden los documentos de corredor y sigue pudiendo apuntar gastos.</p>' : '')
      + '<p class="sub" style="margin-top:12px">Alta de un corredor nuevo</p><div class="ditem" style="grid-template-columns:1fr 1fr auto;margin-top:4px"><input id="dRN" placeholder="Nombre y apellidos"><input id="dRE" type="email" placeholder="correo@ejemplo.com"><button class="abtn go" type="button" id="dRAdd">Añadir</button></div><div id="dRMsg" class="msg"></div>'
      + '<p class="muted small" style="margin:8px 0 0">Para enviarle el acceso: Más › Acceso del equipo a la app › «Enviar acceso».</p></div>';
    box.innerHTML = h; wireDoc();
  }
  function docSigPad(cv) {
    var ctx = cv.getContext('2d'), drawing = false, used = false, last = null, r = window.devicePixelRatio || 1;
    cv.width = cv.clientWidth * r; cv.height = 170 * r; ctx.scale(r, r); ctx.lineWidth = 2.4; ctx.lineCap = 'round'; ctx.strokeStyle = '#10243a';
    function pt(e) { var b = cv.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; }
    cv.addEventListener('pointerdown', function (e) { drawing = true; last = pt(e); try { cv.setPointerCapture(e.pointerId); } catch (x) {} e.preventDefault(); });
    cv.addEventListener('pointermove', function (e) { if (!drawing) return; var p = pt(e); ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.lineTo(p.x, p.y); ctx.stroke(); last = p; used = true; e.preventDefault(); });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (ev) { cv.addEventListener(ev, function () { drawing = false; }); });
    return { clear: function () { ctx.clearRect(0, 0, cv.width, cv.height); used = false; }, used: function () { return used; }, png: function () { return cv.toDataURL('image/png'); } };
  }
  function b64Open(r, download) {
    var bin = atob(r.base64), a = new Uint8Array(bin.length); for (var k = 0; k < bin.length; k++) a[k] = bin.charCodeAt(k);
    var url = URL.createObjectURL(new Blob([a], { type: r.mime || 'application/zip' }));
    if (download) { var l = document.createElement('a'); l.href = url; l.download = r.name; document.body.appendChild(l); l.click(); l.remove(); return; }
    var w = window.open(url, '_blank'); if (!w) location.href = url;
  }
  function docItemRow() { var d = document.createElement('div'); d.className = 'ditem'; d.innerHTML = '<input class="diN" placeholder="Bici SCOTT…"><input class="diU" type="number" min="1" value="1"><input class="diR" placeholder="Nº serie / talla"><button class="abtn link xs" type="button">✕</button>'; d.querySelector('button').onclick = function () { d.remove(); }; $('dItems').appendChild(d); }
  function wireDoc() {
    var d = state.doc, act = function (body, okMsg, msgId) {
      busy(true, 'Un momento…'); touch();
      return api(body).then(function (r) { busy(false); if (!r || !r.ok) { if (msgId && $(msgId)) msg(msgId, srvErr(r, 'No se pudo'), false); else toast(srvErr(r, 'No se pudo')); return null; } if (r.people) { state.doc = r; renderDoc(); } if (okMsg) toast(okMsg); return r; })
        .catch(function () { busy(false); toast('No se pudo conectar'); return null; });
    };
    var q = $('dQ'); q.addEventListener('input', function () { state.docQ = q.value; clearTimeout(state.docQT); state.docQT = setTimeout(function () { renderDoc(); var n = $('dQ'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 350); });
    if ($('dSignOn')) $('dSignOn').onclick = function () { if (confirm('¿Publicar los documentos para firmar? A partir de ahora le aparecerán a cada persona como pendientes y recibirán los avisos. Antes conviene que la gestoría o un abogado revise los textos.')) act({ action: 'adminDocsConfig', signOn: true }, 'Publicados'); };
    if ($('dSignOff')) $('dSignOff').onclick = function () { if (confirm('¿Retirar los documentos para firmar? Lo ya firmado se conserva.')) act({ action: 'adminDocsConfig', signOn: false }, 'Retirados'); };
    Array.prototype.forEach.call(document.querySelectorAll('#tab-doc .dchip.open'), function (c) {
      c.addEventListener('click', function () {
        var n = Number(c.dataset.n) || 1, idx = 0;
        if (n > 1) { var a = prompt('Este documento tiene ' + n + ' archivos. ¿Cuál quieres ver? (1-' + n + ')', '1'); if (!a) return; idx = Math.max(0, Math.min(n - 1, (Number(a) || 1) - 1)); }
        busy(true, 'Abriendo…'); touch();
        api({ action: 'adminDocFile', recId: c.dataset.rec, idx: idx }).then(function (r) { busy(false); if (r && r.ok) b64Open(r); else if (r && r.url) window.open(r.url, '_blank'); else toast(srvErr(r, 'No se pudo abrir')); }).catch(function () { busy(false); toast('No se pudo conectar'); });
      });
    });
    if ($('dClubBtn')) $('dClubBtn').onclick = function () {
      var b = $('dClubBox'); b.hidden = false;
      b.innerHTML = '<p class="sub" style="margin-top:10px">Firma del presidente</p><canvas class="sigpad" id="dClubSig"></canvas><button class="abtn link xs" type="button" id="dClubClr">Borrar firma</button> <button class="abtn xs" type="button" id="dClubCode">Enviarme el código</button>'
        + '<div style="display:flex;gap:8px;margin-top:8px;align-items:center"><input id="dClubCodeIn" inputmode="numeric" maxlength="6" placeholder="Código de 6 cifras" style="max-width:180px"><button class="abtn go" type="button" id="dClubGo">Firmar los marcados</button></div><div id="dClubMsg" class="msg"></div>';
      var pad = docSigPad($('dClubSig'));
      $('dClubClr').onclick = function () { pad.clear(); };
      $('dClubCode').onclick = function () { act({ action: 'adminClubSign', sendCode: true }, 'Código enviado a tu correo', 'dClubMsg'); };
      $('dClubGo').onclick = function () {
        var ids = Array.prototype.map.call(document.querySelectorAll('.dcl:checked'), function (x) { return x.value; }), code = $('dClubCodeIn').value.replace(/\D/g, '');
        if (!ids.length) return msg('dClubMsg', 'Marca al menos un documento', false);
        if (!pad.used()) return msg('dClubMsg', 'Firma en el recuadro', false);
        if (code.length !== 6) return msg('dClubMsg', 'Pide el código y escríbelo', false);
        act({ action: 'adminClubSign', code: code, signature: pad.png(), recIds: ids }, null, 'dClubMsg').then(function (r) { if (r) toast(r.signedNow + ' documento(s) firmados por el club. Copia enviada a cada persona.'); });
      };
    };
    $('dAllP').onclick = function () { var all = document.querySelectorAll('.dpp'), on = Array.prototype.some.call(all, function (x) { return !x.checked; }); Array.prototype.forEach.call(all, function (x) { x.checked = on; }); };
    $('dPack').onclick = function () {
      var pp = Array.prototype.map.call(document.querySelectorAll('.dpp:checked'), function (x) { return x.value; }), dd = Array.prototype.map.call(document.querySelectorAll('.dpd:checked'), function (x) { return x.value; });
      if (!pp.length || !dd.length) return msg('dPackMsg', 'Elige al menos una persona y un documento', false);
      busy(true, 'Preparando el ZIP…'); touch();
      api({ action: 'adminDocPack', people: pp, docs: dd }).then(function (r) { busy(false); if (!r || !r.ok) return msg('dPackMsg', srvErr(r, 'No se pudo'), false); b64Open({ base64: r.base64, name: r.name, mime: 'application/zip' }, true); msg('dPackMsg', 'Descargado: ' + r.n + ' archivos.', true); })
        .catch(function () { busy(false); msg('dPackMsg', 'No se pudo conectar', false); });
    };
    docItemRow(); $('dAddItem').onclick = docItemRow;
    $('dNT').onchange = function () {
      var t = $('dNT').value, m = t === 'material', sg = t === 'firmado';
      $('dNMat').hidden = !m; $('dNCon').hidden = m; $('dNSig').hidden = !sg; $('dNMailL').hidden = sg;
      $('dNFile').accept = sg ? 'application/pdf,image/jpeg,image/png' : 'application/pdf'; $('dNFileL').textContent = sg ? 'Contrato firmado (PDF o foto)' : 'PDF del contrato';
      $('dNew').textContent = sg ? 'Guardar como firmado' : 'Crear documento';
    };
    $('dNew').onclick = function () {
      var signed = $('dNT').value === 'firmado';
      var body = { action: 'adminDocCreate', person: $('dNP').value, docId: signed ? 'contrato' : $('dNT').value, notify: !signed && $('dNMail').checked };
      if (signed) { body.signed = true; body.signedOn = $('dNDate').value || ''; }
      var go = function () { act(body, null, 'dNewMsg').then(function (r) { if (r) toast('Documento creado. ' + (body.notify ? 'Le hemos avisado por correo.' : '')); }); };
      if (body.docId === 'material') {
        body.items = Array.prototype.map.call(document.querySelectorAll('#dItems .ditem'), function (x) { return { item: x.querySelector('.diN').value.trim(), units: Number(x.querySelector('.diU').value) || 1, ref: x.querySelector('.diR').value.trim() }; }).filter(function (x) { return x.item; });
        if (!body.items.length) return msg('dNewMsg', 'Añade al menos un material', false);
        return go();
      }
      var f = $('dNFile').files && $('dNFile').files[0]; if (!f) return msg('dNewMsg', signed ? 'Elige el archivo del contrato firmado' : 'Elige el PDF', false);
      if (f.size > 9.5 * 1048576) return msg('dNewMsg', 'El archivo ocupa demasiado (máx. 10 MB)', false);
      var fm = /\.pdf$/i.test(f.name) ? 'application/pdf' : (f.type || '');
      if (signed && ['application/pdf', 'image/jpeg', 'image/png'].indexOf(fm) < 0) return msg('dNewMsg', 'Solo PDF, JPG o PNG', false);
      if (signed && $('dNTit').value.trim().length < 3) return msg('dNewMsg', 'Escribe el título del contrato', false);
      if (signed) go = function () { act(body, null, 'dNewMsg').then(function (r) { if (r) { toast('Contrato guardado como firmado en el expediente de ' + body.person); $('dNFile').value = ''; } }); };
      var rd = new FileReader(); rd.onload = function () { body.title = $('dNTit').value.trim(); body.file = { name: f.name, mime: signed ? fm : 'application/pdf', base64: String(rd.result).split(',')[1] }; go(); }; rd.readAsDataURL(f);
    };
    var upParts = [], upItems = function () { var p = d.people.filter(function (x) { return x.name === $('dUP').value; })[0]; return p ? p.items.filter(function (i) { return i.kind === 'up'; }) : []; };
    var upFields = function () {
      var i = upItems().filter(function (x) { return x.id === $('dUD').value; })[0]; upParts = []; if (!i) { $('dUF').innerHTML = ''; return; }
      $('dUF').innerHTML = (i.date ? '<p class="muted small" style="margin:6px 0 0">Ya tiene uno subido el ' + dmy(i.date) + (i.expires ? ' (caduca el ' + dmy(i.expires) + ')' : '') + '; el anterior quedará como sustituido.</p>' : '')
        + (i.sides || ['Archivo']).map(function (sd, n) { return '<label class="sub" style="margin-top:8px">' + esc(sd) + '</label><input type="file" class="dUFile" data-n="' + n + '" accept="image/*,application/pdf">'; }).join('')
        + (i.needsDate ? '<label class="sub" style="margin-top:8px">Fecha de caducidad (la que pone el documento)</label><input type="date" id="dUExp">' : '');
      Array.prototype.forEach.call(document.querySelectorAll('.dUFile'), function (inp) { inp.onchange = function () { var f = inp.files && inp.files[0], n = Number(inp.dataset.n); upParts[n] = f ? upPart(f) : null; }; });
    };
    var upPart = function (f) {
      var rd = function (bl) { return new Promise(function (ok, ko) { var r = new FileReader(); r.onload = function () { ok(String(r.result).split(',')[1] || ''); }; r.onerror = ko; r.readAsDataURL(bl); }); };
      if (/pdf$/i.test(f.type) || /\.pdf$/i.test(f.name)) return f.size > 7.5 * 1048576 ? Promise.reject(new Error('El PDF ocupa más de 7,5 MB')) : rd(f).then(function (b) { return { mime: 'application/pdf', name: f.name, base64: b }; });
      return new Promise(function (ok, ko) { var u = URL.createObjectURL(f), im = new Image(); im.onload = function () { var k = Math.min(1, 2000 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u); c.toBlob(function (bl) { bl ? rd(bl).then(function (b) { ok({ mime: 'image/jpeg', name: 'foto.jpg', base64: b }); }, ko) : ko(new Error('No se pudo leer la foto')); }, 'image/jpeg', 0.85); }; im.onerror = function () { ko(new Error('No se pudo leer la foto (prueba con JPG o PDF)')); }; im.src = u; });
    };
    var upDocs = function () { $('dUD').innerHTML = upItems().map(function (i) { return '<option value="' + esc(i.id) + '">' + esc(i.title) + (i.state === 'falta' ? (i.required ? ' · falta' : ' · opcional') : ' · ya subido') + '</option>'; }).join(''); upFields(); };
    if (state.docUP && d.people.some(function (x) { return x.name === state.docUP; })) $('dUP').value = state.docUP;
    $('dUP').onchange = function () { state.docUP = $('dUP').value; upDocs(); }; $('dUD').onchange = upFields; upDocs();
    $('dUSave').onclick = function () {
      var i = upItems().filter(function (x) { return x.id === $('dUD').value; })[0]; if (!i) return msg('dUMsg', 'Elige el documento', false);
      var sides = i.sides || ['Archivo'];
      for (var n = 0; n < sides.length; n++) if (!upParts[n]) return msg('dUMsg', 'Falta: ' + sides[n], false);
      var exp = i.needsDate ? ($('dUExp').value || '') : ''; if (i.needsDate && !exp) return msg('dUMsg', 'Indica la fecha de caducidad', false);
      var who = $('dUP').value; state.docUP = who; busy(true, 'Preparando…');
      Promise.all(upParts.slice(0, sides.length)).then(function (files) { busy(false); return act({ action: 'adminDocUpload', person: who, docId: i.id, expires: exp, files: files }, null, 'dUMsg'); }, function (e) { busy(false); msg('dUMsg', (e && e.message) || 'No se pudo leer el archivo', false); return null; })
        .then(function (r) { if (r) toast(i.title + ' guardado en el expediente de ' + who); });
    };
    $('dRAdd').onclick = function () { var n = $('dRN').value.trim(), e = $('dRE').value.trim(); if (n.length < 3) return msg('dRMsg', 'Escribe nombre y apellidos', false); act({ action: 'adminRiders', op: 'add', name: n, email: e }, null, 'dRMsg').then(function (r) { if (r) { state.acc = r.team; loadDoc(); toast(n + ' dado de alta'); } }); };
    var setRole = function (n, role) { act({ action: 'adminRiders', op: 'setRole', name: n, role: role }, null, 'dRMsg').then(function (r) { if (r) { state.acc = r.team; loadDoc(); toast(n + (role === 'corredor' ? ' pasa a corredor' : ' vuelve a staff')); } }); };
    if ($('dRSet')) $('dRSet').onclick = function () { setRole($('dRS').value, 'corredor'); };
    Array.prototype.forEach.call(document.querySelectorAll('[data-rrole]'), function (b) { b.onclick = function () { setRole(b.dataset.rn, b.dataset.rrole); }; });
    Array.prototype.forEach.call(document.querySelectorAll('[data-rdel]'), function (b) { b.onclick = function () { var n = b.dataset.rdel; if (confirm('¿Dar de baja a ' + n + '? Ya no podrá entrar en la app; su documentación se conserva.')) act({ action: 'adminRiders', op: 'remove', name: n }, null, 'dRMsg').then(function (r) { if (r) { state.acc = r.team; loadDoc(); toast(n + ' dado de baja'); } }); }; });
  }
  /* ---------- v45: acceso del equipo (correo + PIN personal) ---------- */
  function accHtml() {
    var a = state.acc;
    if (!a) return '<p class="muted small" style="margin:0">' + (state.accErr ? esc(state.accErr) : 'Cargando…') + '</p>';
    var n = a.length, withMail = a.filter(function (t) { return t.email; }).length, withPin = a.filter(function (t) { return t.pin && t.email; }).length;
    return '<p class="muted small" style="margin:0 0 8px">Cada persona entra en la app con su correo y su PIN de 6 cifras. La primera vez (o si lo olvida) pulsa «Crear o cambiar mi PIN» y le llega un código a su correo. «Enviar acceso» le manda el enlace de la app y cómo entrar. ' + withPin + ' de ' + n + ' listas para entrar; ' + (n - withMail) + ' sin correo.</p>'
      + a.map(function (t) {
        var st = !t.email ? '<span class="pill pend">Sin correo</span>' : (t.locked ? '<span class="pill inc">Bloqueado</span>' : (t.pin ? '<span class="pill rev">Con PIN</span>' : '<span class="pill">Sin PIN todavía</span>'));
        return '<div class="qrow acc"><span><b>' + esc(t.name) + '</b><br><span class="muted small">' + esc(t.email || 'pon su correo arriba') + (t.sessions ? ' · ' + t.sessions + (t.sessions === 1 ? ' sesión abierta' : ' sesiones abiertas') : '') + (t.projects && t.projects.length ? ' · ' + esc(t.projects.join(', ')) : '') + '</span></span><span class="n">' + st + '</span><span class="accb">'
          + (t.email ? '<button class="abtn link" type="button" data-acc="invite" data-p="' + esc(t.name) + '">Enviar acceso</button>' : '')
          + (t.locked ? '<button class="abtn link" type="button" data-acc="unlock" data-p="' + esc(t.name) + '">Desbloquear</button>' : '')
          + (t.sessions ? '<button class="abtn link" type="button" data-acc="logout" data-p="' + esc(t.name) + '">Cerrar sesiones</button>' : '') + '</span></div>';
      }).join('') + '<div id="accMsg" class="msg"></div>';
  }
  function loadAcc() {
    state.accLoading = true;
    api({ action: 'adminTeam' }).then(function (res) { state.accLoading = false; if (res && res.ok) { state.acc = res.team; state.accErr = ''; } else state.accErr = srvErr(res, 'No se pudo cargar (¿servidor sin actualizar?)'); var b = $('accBox'); if (b) { b.innerHTML = accHtml(); wireAcc(); } })
      .catch(function () { state.accLoading = false; });
  }
  function wireAcc() {
    var b = $('accBox'); if (!b) return;
    Array.prototype.forEach.call(b.querySelectorAll('[data-acc]'), function (x) {
      x.addEventListener('click', function () {
        var op = x.dataset.acc, p = x.dataset.p;
        if (op === 'invite' && !confirm('¿Enviar a ' + p + ' un correo con el enlace de la app y cómo entrar?')) return;
        busy(true, 'Un momento…'); touch();
        api({ action: 'adminTeamAction', person: p, op: op }).then(function (res) {
          busy(false);
          if (!res || !res.ok) { msg('accMsg', srvErr(res, 'No se pudo'), false); return; }
          state.acc = res.team; b.innerHTML = accHtml(); wireAcc();
          msg('accMsg', op === 'invite' ? 'Acceso enviado a ' + res.sent + '.' : (op === 'unlock' ? p + ' desbloqueado.' : 'Sesiones de ' + p + ' cerradas.'), true);
        });
      });
    });
  }
  /* ---------- novedades del servidor v38 en «Más» (reconstruir hoja, segundo correo de la copia, origen de las listas, volcado) ---------- */
  function v38Html() {
    var r = state.rep, h = '<div class="sec"><span>Hoja y servidor</span></div><div class="acard">';
    if (!v38()) return h + NO38 + '</div>';
    return h + '<div class="qrow"><span>Listas de personas/eventos/conceptos</span><span class="n">' + (r.configSource === 'código' ? 'desde el código' : 'desde la pestaña Configuración de la hoja') + '</span><span></span></div>'
      + '<div class="qrow"><span>Volcado al presupuesto</span><span class="n' + (r.syncPending ? ' bad' : '') + '">' + (r.syncPending ? 'Pendiente (≤5 min)' : 'Al día') + '</span><span></span></div>'
      + '<div class="acts"><button id="rbSheets" class="abtn link" type="button">Reconstruir pestañas y activadores</button></div><div id="rbMsg" class="msg' + (state.rbMsg ? ' good' : '') + '">' + esc(state.rbMsg || '') + '</div>'
      + '<div style="margin-top:14px;padding-top:10px;border-top:1px solid var(--line)"><label class="fl">Segundo correo para la copia mensual<input id="ccMail" type="text" inputmode="email" autocapitalize="off" autocomplete="off" spellcheck="false" placeholder="correo (opcional)" value="' + esc(r.backupCc || '') + '"></label>'
      + '<p class="muted small" style="margin:6px 0 8px">La copia mensual se envía el día 1 a la cuenta del club; aquí puedes añadir un segundo destinatario (gestoría o correo personal).</p>'
      + '<div class="acts" style="margin-top:0"><button id="ccSave" class="abtn go" type="button">Guardar</button></div><div id="ccMsg" class="msg"></div></div></div>';
  }
  function wireV38() {
    var rb = $('rbSheets'), cc = $('ccSave'); if (!rb || !cc) return;
    rb.addEventListener('click', function () {
      if (!window.confirm('Se vuelven a crear las pestañas auxiliares y los activadores automáticos de la hoja. No se borra ningún dato ni ningún gasto. ¿Continuar?')) return;
      busy(true, 'Reconstruyendo…'); touch();
      api({ action: 'adminRebuildSheets' }).then(function (res) {
        busy(false);
        if (!res || !res.ok) { msg('rbMsg', srvErr(res, 'No se pudo reconstruir'), false); return; }
        var done = Array.isArray(res.done) ? res.done.map(String) : [];
        /* Se guarda en state: el refresco en segundo plano vuelve a dibujar la pestaña y el mensaje debe seguir ahí. */
        state.rbMsg = 'Reconstruido ' + dmy(today()) + (done.length ? ' · ' + done.join(', ') : '') + (res.triggers != null ? ' · activadores: ' + String(res.triggers) : '');
        msg('rbMsg', state.rbMsg, true);
        refreshBg();
      });
    });
    cc.addEventListener('click', function () {
      var v = $('ccMail').value.trim();
      if (v && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) { msg('ccMsg', 'Ese correo no parece válido.', false); return; }
      busy(true, 'Guardando…'); touch();
      api({ action: 'adminSetBackupCc', email: v }).then(function (res) {
        busy(false);
        if (!res || !res.ok) { msg('ccMsg', srvErr(res, 'No se pudo guardar'), false); return; }
        state.rep.backupCc = res.backupCc || ''; $('ccMail').value = state.rep.backupCc;
        msg('ccMsg', state.rep.backupCc ? 'Guardado: la copia mensual también se enviará a ' + state.rep.backupCc + '.' : 'Guardado: la copia mensual solo se envía a la cuenta del club.', true);
      });
    });
  }
  function renderAll() { state.frow = ''; renderPan(); renderRev(); if (!state.wide) renderLiq(); else $('tab-liq').innerHTML = '<p class="empty">En pantalla ancha, la liquidación está en la columna derecha de Revisar.</p>'; renderImp(); renderMas(); if (state.tab !== 'bj') state.bj = null; paintBjTab(); if (state.tab === 'bj') renderBj(); if (state.tab === 'his') loadHist(); if (state.tab === 'fac' && state.fac) renderFac(); try { document.dispatchEvent(new CustomEvent('admin:data')); } catch (e) {} }

  /* ---------- teclado (solo escritorio) ---------- */
  function isTyping(t) { return !!(t && (t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable || (t.tagName === 'INPUT' && ['checkbox', 'radio', 'button', 'file', 'range'].indexOf(t.type) < 0))); }
  /** Lleva el foco al campo «Buscar» de los filtros de la pestaña actual (abre el bloque si estaba plegado). */
  function focusSearch() {
    var p = state.tab === 'his' ? 'hf' : (state.tab === 'rev' ? 'rf' : ''), q = p && $(p + 'Q'); if (!q) return;
    var bx = $(p + 'Box'); if (bx && !bx.open) { bx.open = true; state.fopen[p] = true; }
    q.focus(); try { q.select(); } catch (e) {}
  }
  document.addEventListener('keydown', function (e) {
    if (!state.key || !state.rep || !$('fix').hidden) return; /* el cuadro de corrección tiene su propio manejador */
    var vw = $('viewer');
    if (!vw.hidden) {
      if (e.key === 'Escape' || e.key === 'Esc') { e.preventDefault(); closeViewer(); return; }
      if (state.viewer && !isTyping(e.target)) {
        if (e.key === 'ArrowLeft') { e.preventDefault(); openViewer(state.viewer.id, state.viewer.k - 1); return; }
        if (e.key === 'ArrowRight') { e.preventDefault(); openViewer(state.viewer.id, state.viewer.k + 1); return; }
      }
      return;
    }
    if (!state.wide || e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return;
    var k = e.key, tgt = e.target, onCtl = !!(tgt && ['BUTTON', 'A', 'SUMMARY', 'TH', 'INPUT'].indexOf(tgt.tagName) >= 0); /* en un control, Espacio/Enter son suyos */
    if (/^[1-6]$/.test(k)) { e.preventDefault(); selectTab(['pan', 'rev', 'liq', 'his', 'imp', 'mas'][Number(k) - 1]); return; }
    if (k === '/') { e.preventDefault(); focusSearch(); return; }
    if (state.tab !== 'rev') return;
    var rows = Array.prototype.slice.call(document.querySelectorAll('#rfList tr.trow')); if (!rows.length) return;
    var idx = -1; rows.forEach(function (tr, i) { if (tr.dataset.id === state.frow) idx = i; });
    if (k === 'ArrowDown' || k === 'ArrowUp') { if (onCtl && tgt.closest && !tgt.closest('#rfList')) return; e.preventDefault(); idx = k === 'ArrowDown' ? Math.min(rows.length - 1, idx + 1) : Math.max(0, idx - 1); setFocusRow(rows[idx], true); return; }
    var tr = idx >= 0 ? rows[idx] : null; if (!tr) return;
    var id = tr.dataset.id;
    if (k === 'a' || k === 'A') { e.preventDefault(); review([id], 'Revisado', ''); }
    else if (k === 'i' || k === 'I') { e.preventDefault(); var bi = tr.querySelector('[data-act="inc"]'); if (bi) bi.click(); }
    else if (k === 'c' || k === 'C') { e.preventDefault(); var it = findItem(id); if (it) openFix(it); }
    else if ((k === ' ' || k === 'Spacebar') && !onCtl) { e.preventDefault(); var ck = tr.querySelector('.rck'); if (ck) { ck.checked = !ck.checked; toggleSel(id, ck.checked); } }
    else if (k === 'Enter' && !onCtl) { if (tr.querySelector('.th[data-th]')) { e.preventDefault(); openViewer(id, 0); } }
  });

  /* ---------- servidor simulado (?mock=1) ---------- */
  /* v48: datos de la facturación simulada (?mock=1). Todo inventado: clientes, NIF, correos y la cuenta (IBAN de ejemplo con dígitos de control válidos). */
  var mockF = null;
  function mockFac() {
    if (mockF) return mockF;
    var cli = function (id, name, nif, address, zip, city, province, email, contact, active) { return { id: id, name: name, nif: nif, address: address, zip: zip, city: city, province: province, country: 'España', email: email, phone: '', contact: contact, notes: '', active: active !== false }; };
    var C = [cli('C001', 'Patrocinador Ejemplo S.L.', 'B12345674', 'C/ Ejemplo, 1', '41530', 'Morón de la Frontera', 'Sevilla', 'facturas@patrocinador-ejemplo.es', 'Persona de contacto A'),
      cli('C002', 'Marca Demo S.L.U.', 'B87654323', 'Avda. de la Demostración, 22, 3.º B', '28001', 'Madrid', 'Madrid', 'administracion@marcademo.es', 'Persona de contacto B'),
      cli('C003', 'Componentes Ficticios S.A.', 'A11111119', 'Polígono Inventado, nave 7', '46900', 'Torrent', 'Valencia', 'marketing@componentes-ficticios.es', ''),
      cli('C004', 'Bebidas Inventadas S.L.', 'B22222228', 'C/ Sin Salida, 5', '21003', 'Huelva', 'Huelva', '', ''),
      cli('C005', 'Cliente Antiguo S.L.', 'B33333337', 'C/ Vieja, 9', '41001', 'Sevilla', 'Sevilla', 'hola@clienteantiguo.es', '', false)];
    var t = today(), d = function (n) { return isoAdd(t, n); }, L = function (ds, q, p) { return { descripcion: ds, cantidad: q, precio: p }; };
    var F = function (id, n, st, date, c, lines, extra) { var x = Object.assign({ id: id, serie: '2027', number: n, state: st, date: date, opDate: 'Temporada 2027', due: isoAdd(date, 30), clientId: c.id, client: Object.assign({}, c), lines: lines, rate: 21, type: 'F1', rectifies: '', motivo: '', notes: '', internalNotes: '', pdfUrl: n ? 'https://drive.google.com/file/d/1DemoFactura' + n.replace(/\W/g, '') + '/view' : '', sentTo: '', sentAt: '', paidAt: '' }, extra || {});
      var bs = 0; x.lines = x.lines.map(function (l) { var im = r2(l.cantidad * l.precio); bs = r2(bs + im); return Object.assign({ importe: im }, l); }); x.base = bs; x.tax = r2(bs * x.rate / 100); x.total = r2(bs + x.tax); return x; };
    mockF = { clients: C, cfg: { email: 'facturas@ejemplo.es', phone: '600 000 000', iban: 'ES9121000418450200051332', nextNote: '', logo: true, verifactuOn: false },
      inv: [F('FAC-D1', '2027-001', 'Cobrada', d(-40), C[0], [L('Patrocinio publicitario SCOTT-ISB 2027 · 1.er plazo', 1, 2000)], { sentTo: C[0].email, sentAt: d(-39) + ' 10:12', paidAt: d(-25) }),
        F('FAC-D2', '2027-002', 'Anulada', d(-30), C[1], [L('Patrocinio publicitario SCOTT-ISB 2027', 1, 800)], { motivo: 'Emitida a nombre de otra empresa del grupo' }),
        F('FAC-D3', '2027-003', 'Enviada', d(-20), C[1], [L('Patrocinio publicitario SCOTT-ISB 2027', 1, 800), L('Presencia de marca en la equipación', 1, 400)], { sentTo: C[1].email, sentAt: d(-19) + ' 09:40', cobroBanco: true }),
        F('FAC-D4', '2027-004', 'Emitida', d(-10), C[2], [L('Patrocinio publicitario SCOTT-ISB 2027 · material técnico valorado', 1, 1500)]),
        F('FAC-D5', '2027-005', 'Emitida', d(-5), C[0], [L('Patrocinio publicitario SCOTT-ISB 2027 · 2.º plazo', 1, 2000)]),
        F('FAC-D6', '', 'Borrador', t, C[3], [L('Patrocinio publicitario SCOTT-ISB 2027', 1, 600)], { internalNotes: 'Falta confirmar el correo de administración' })] };
    return mockF;
  }
  function mockFacNext(rect) { var mx = 0; mockFac().inv.forEach(function (x) { var m = /^(R?)2027-(\d+)$/.exec(String(x.number || '')); if (m && !!m[1] === !!rect) mx = Math.max(mx, Number(m[2])); }); return (rect ? 'R' : '') + '2027-' + ('00' + (mx + 1)).slice(-3); }
  function mockFacCfg() { var c = mockFac().cfg; return { email: c.email, phone: c.phone, iban: c.iban, nextNote: c.nextNote, logo: !!c.logo, verifactuOn: !!c.verifactuOn, nextNumber: mockFacNext(false), nextRectNumber: mockFacNext(true), club: { name: 'C.D. Probikes Morón', nif: 'G04981965', addr: 'Dirección del club (demo)' } }; }
  function mockFacSummary() {
    var v = mockFac().inv, sin = v.filter(function (x) { return x.state === 'Emitida' || x.state === 'Enviada'; }), nums = v.filter(function (x) { return x.number && x.type !== 'R1'; }).map(function (x) { return x.number; }).sort();
    return { borradores: v.filter(function (x) { return x.state === 'Borrador'; }).length, emitidasSinCobrar: sin.length, totalSinCobrar: r2(sin.reduce(function (a, x) { return a + x.total; }, 0)), ultimaNumero: nums[nums.length - 1] || '', nextNumber: mockFacNext(false) };
  }
  /** HTML sencillo de la vista previa (el bueno lo genera el servidor). */
  function mockFacHtml(x, draft) {
    var c = x.client, cf = mockFacCfg(), e = function (s) { return esc(s); }, eu = function (n) { return fmt(n) + ' &euro;'; };
    var rect = x.type === 'R1', n = (rect ? cf.nextRectNumber : cf.nextNumber) + ' (provisional)';
    return '<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:Helvetica,Arial,sans-serif;color:#111;margin:0;padding:36px 40px;position:relative}'
      + '.wm{position:fixed;top:40%;left:0;right:0;text-align:center;font-size:96px;font-weight:800;color:rgba(79,134,142,.13);transform:rotate(-24deg);letter-spacing:.08em}'
      + '.hd{display:flex;justify-content:space-between;align-items:flex-start}.club{color:#4F868E;font-size:22px;font-weight:800}.fa{text-align:right}.fa h1{margin:0;font-size:13px;letter-spacing:.2em;color:#5B6770}.fa .n{font-size:24px;font-weight:800}.fa p{margin:2px 0;font-size:12px;color:#5B6770}'
      + '.band{height:4px;background:#4F868E;margin:16px 0 18px}.cols{display:flex;gap:30px;font-size:12px}.cols div{flex:1}.cols b.t{display:block;color:#5B6770;font-size:10px;letter-spacing:.12em;margin-bottom:4px}'
      + 'table{width:100%;border-collapse:collapse;margin-top:22px;font-size:12px}th{text-align:left;color:#5B6770;font-size:10px;letter-spacing:.08em;border-bottom:1px solid #ccc;padding:6px}td{padding:8px 6px;border-bottom:1px solid #eee}.r{text-align:right}'
      + '.tot{margin:16px 0 0 auto;width:260px;font-size:13px}.tot div{display:flex;justify-content:space-between;padding:5px 8px}.tot .g{background:#4F868E;color:#fff;font-weight:800;font-size:15px}'
      + '.rect{border:1px solid #4F868E;color:#2F5258;padding:8px 10px;font-size:12px;margin-top:14px}.pie{margin-top:26px;font-size:11px;color:#333}</style></head><body>'
      + (draft ? '<div class="wm">BORRADOR</div>' : '')
      + '<div class="hd"><div class="club">C.D. Probikes Mor&oacute;n<br><span style="font-size:12px;color:#5B6770;font-weight:400">SCOTT-ISB</span></div><div class="fa"><h1>' + (rect ? 'FACTURA RECTIFICATIVA' : 'FACTURA') + '</h1><div class="n">' + e(n) + '</div><p>Fecha de expedici&oacute;n: ' + e(dmy(x.date)) + '</p><p>Operaci&oacute;n: ' + e(isoOf(x.opDate) ? dmy(isoOf(x.opDate)) : x.opDate) + '</p>' + (x.due ? '<p>Vencimiento: ' + e(dmy(x.due)) + '</p>' : '') + '</div></div><div class="band"></div>'
      + '<div class="cols"><div><b class="t">EMISOR</b>C.D. Probikes Mor&oacute;n<br>NIF G04981965<br>' + e(cf.club.addr) + '<br>' + e(cf.email) + ' &middot; ' + e(cf.phone) + '</div><div><b class="t">CLIENTE</b>' + e(c.name) + '<br>NIF ' + e(c.nif) + '<br>' + e(c.address) + '<br>' + e(c.zip + ' ' + c.city + (c.province ? ' (' + c.province + ')' : '')) + '</div></div>'
      + (rect ? '<div class="rect">FACTURA RECTIFICATIVA (sustituci&oacute;n). Rectifica a la factura ' + e(x.rectifies) + '. Motivo: ' + e(x.motivo) + '</div>' : '')
      + '<table><thead><tr><th>Descripci&oacute;n</th><th class="r">Cantidad</th><th class="r">Precio (sin IVA)</th><th class="r">Importe</th></tr></thead><tbody>' + x.lines.map(function (l) { return '<tr><td>' + e(l.descripcion) + '</td><td class="r">' + e(fmt(l.cantidad).replace(/,00$/, '')) + '</td><td class="r">' + eu(l.precio) + '</td><td class="r">' + eu(l.importe) + '</td></tr>'; }).join('') + '</tbody></table>'
      + '<div class="tot"><div><span>Base imponible</span><span>' + eu(x.base) + '</span></div><div><span>IVA ' + x.rate + ' %</span><span>' + eu(x.tax) + '</span></div><div class="g"><span>Total</span><span>' + eu(x.total) + '</span></div></div>'
      + (Number(x.rate) === 0 ? '<p class="pie"><b>Operaci&oacute;n exenta de IVA.</b> ' + e(x.notes) + '</p>' : (x.notes ? '<p class="pie">' + e(x.notes) + '</p>' : ''))
      + '<div class="pie">Forma de pago: transferencia bancaria &middot; IBAN ' + e(ibanFmt(cf.iban)) + ' &middot; Indique el n&uacute;mero de factura en el concepto.</div></body></html>';
  }
  var mock = null;
  function mockApi(b) {
    var LT = 'Leyenda de Tartessos · 21–24 ene', ME = 'Mediterranean Epic · 4 feb';
    var META = { concepts: ['Vuelos/Barco', 'Diésel', 'Peajes/Parking', 'Comida', 'Supermercado', 'Hotel/Apartamentos', 'Coche de alquiler', 'Material/Recambios', 'Inscripciones', 'Media/Filmaker', 'Licencias/Federación', 'Gestoría/Bancos', 'Social media', 'Extras', 'Otros', 'Honorarios profesionales'],
      events: [{ id: 'leyenda', label: LT }, { id: 'medepic', label: ME }, { id: 'abr', label: 'Andalucía Bike Race · 22–27 feb' }, { id: 'general', label: 'Gastos generales del equipo (sin evento)' }], docTypes: ['Factura completa', 'Ticket / factura simplificada'], honorarios: 'Honorarios profesionales', persons: ['Tarjeta empresa', 'Proveedor (pago por transferencia del club)', 'Gestor del club', 'Persona A', 'Persona B'] };
    function R(id, person, date, ev, concept, supplier, amount, status, review, extra) {
      var e = META.events.filter(function (x) { return x.label === ev; })[0];
      return Object.assign({ id: id, person: person, date: date, event: ev, eventId: e ? e.id : '', concept: concept, supplier: supplier, docType: 'Ticket / factura simplificada', docNumber: '', amount: amount, net: amount, status: status, review: review, reviewNote: '', files: '', nif: '', ivaRate: '21', inClub: 'No', irpfRate: 0, notes: '', paidOn: '', voidNote: '', origin: 'App' }, extra || {});
    }
    if (!mock) mock = { seq: 0, team: {}, rows: [
      R('A1', 'Persona A', '2026-11-11', ME, 'Hotel/Apartamentos', 'Hotel Sol', 186.16, 'Pendiente', '', { docType: 'Factura completa', docNumber: 'F-123', nif: 'B19790278', inClub: 'Sí', files: 'https://drive.google.com/file/d/1DemoHotelSol0001/view' }),
      R('A2', 'Persona B', '2026-11-18', LT, 'Comida', 'Bar Pepe', 42.5, 'Pendiente', '', { files: 'https://drive.google.com/file/d/1DemoBarPepe0001/view\nhttps://drive.google.com/file/d/1DemoBarPepe0002/view' }),
      R('A3', 'Persona A', '2026-11-20', LT, 'Diésel', 'Repsol', 58.3, 'Pendiente', ''),
      R('A4', 'Persona B', '2026-11-25', ME, 'Material/Recambios', 'Bike Center', 312.9, 'Pendiente', '', { docType: 'Factura completa', docNumber: 'B-77', nif: 'B19790278', inClub: 'Sí', files: 'https://drive.google.com/file/d/1DemoBikeCenter01/view' }),
      R('B1', 'Persona A', '2026-11-05', LT, 'Diésel', 'Repsol', 14, 'Pendiente', 'Revisado'),
      R('B2', 'Persona A', '2026-11-06', LT, 'Peajes/Parking', 'Parking Centro', 6.2, 'Pendiente', 'Revisado', { reviewNote: '2026-11-06 · Auto' }),
      R('I1', 'Persona A', '2026-11-15', ME, 'Material/Recambios', 'Decathlon', 89.9, 'Pendiente', 'Incidencia', { reviewNote: '2026-11-26 · falta el NIF', files: 'https://drive.google.com/file/d/1DemoDecathlon001/view' }),
      R('L1', 'Persona A', '2026-11-03', LT, 'Peajes/Parking', 'Autopista AP-7', 9.8, 'Liquidado', 'Revisado', { paidOn: '2026-11-20' }),
      R('L2', 'Persona B', '2026-11-04', ME, 'Comida', 'Restaurante Mar', 27.5, 'Liquidado', 'Revisado', { paidOn: '2026-11-20' }),
      R('V1', 'Persona B', '2026-11-06', ME, 'Comida', 'Restaurante Mar', 27.5, 'Anulado', 'Revisado', { voidNote: '2026-11-07 · duplicado' }),
      R('T1', 'Tarjeta empresa', '2026-11-08', 'Gastos generales del equipo (sin evento)', 'Gestoría/Bancos', 'Gestoría López', 121, 'No aplica', 'Revisado', { docType: 'Factura completa', docNumber: '88', nif: 'B19790278', inClub: 'Sí' })], paid: [],
      carry: { from: '2026-T4', amount: 334.27, status: 'provisional', note: 'Pendiente de presentar el 4T de 2026', at: '2026-11-20 10:00' },
      emitidas: [{ id: 'E1', date: '2027-01-15', number: '2027-001', client: 'Ayuntamiento de Morón', base: 800, iva: 168, total: 968, quarter: '2027-T1' }, { id: 'E2', date: '2027-04-10', number: '2027-002', client: 'Bicicletas Sol S.L.', base: 400, iva: 84, total: 484, quarter: '2027-T2' }],
      closed: { '2027-T1': { at: '2027-04-20 09:30' } },
      auto: { enabled: false, maxAmount: 30, concepts: ['Diésel', 'Peajes/Parking', 'Comida'], sampleEvery: 5 },
      ai: { hasKey: false, enabled: false, model: 'claude-haiku-4-5', dailyMax: 50, usedToday: 0 } }; /* la clave NUNCA se guarda aquí, solo si existe */
    var ok = function (o) { return Promise.resolve(Object.assign({ ok: true }, o)); }, bad = function (e) { return Promise.resolve({ ok: false, error: e }); };
    var rows = mock.rows, find = function (id) { return rows.filter(function (x) { return x.id === id; })[0]; };
    var stamp = function () { var d = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString(); return d.slice(0, 10) + ' ' + d.slice(11, 16); };
    var QV = { '2027-T1': { late: { ivaRep: 0, ivaSop: 12.5, irpf: 0 } } };
    function qChecks(q) { // trimestre T2 de ejemplo = los gastos de la demo (con bloqueos); el resto, limpio
      var rr = q === '2027-T2' ? rows.filter(function (i) { return i.status !== 'Anulado'; }) : [];
      return [{ key: 'sinRevisar', label: 'Gastos por revisar', n: rr.filter(function (i) { return !i.review; }).length, blocks: true },
        { key: 'incidencias', label: 'Gastos con incidencia sin resolver', n: rr.filter(function (i) { return i.review === 'Incidencia'; }).length, blocks: true },
        { key: 'sinIva', label: 'Gastos sin tipo de IVA', n: 0, blocks: false }, { key: 'sinNif', label: 'Facturas completas sin NIF', n: 0, blocks: true },
        { key: 'noTermina', label: 'El trimestre aún no ha terminado', n: 1, blocks: false }];
    }
    if (/^adminInbox/.test(b.action)) {
      if (!mock.bj) mock.bj = { cfg: { label: 'Facturas SCOTT-ISB', on: false, last: '2026-12-15 09:00', auto: true, autoFrom: '2026-11-15' }, items: [
        { id: 'B1', arrived: '2026-12-15 08:12', origin: 'Correo', from: 'Hotel Sol <facturas@hotelsol.es>', subject: 'Su factura F-900', url: 'https://drive.google.com/file/d/1DemoHotelSol0001/view', status: 'Pendiente', mailUrl: 'https://mail.google.com/mail/u/0/#all/demo1',
          read: { legible: true, tipoDocumento: 'Factura completa', proveedor: 'Hotel Sol SL', nifEmisor: 'B19790278', numeroDocumento: 'F-900', fecha: '2027-01-21', total: 242, moneda: 'EUR', iva: [{ tipo: 10, base: 220, cuota: 22 }], aNombreDelClub: true, concepto: 'Hotel/Apartamentos', notas: '2 habitaciones, 1 noche', dudas: [] }, flags: [] },
        { id: 'B2', arrived: '2026-12-14 19:40', origin: 'Correo (automático)', guess: 'personal', from: 'Anthropic <invoice@stripe.com>', subject: 'Your receipt', url: 'https://drive.google.com/file/d/1DemoAnthropic01/view', status: 'Pendiente', mailUrl: 'https://mail.google.com/mail/u/0/#all/demo2',
          read: { legible: true, tipoDocumento: 'Factura completa', proveedor: 'Anthropic Ireland Ltd', nifEmisor: 'IE3668997OH', numeroDocumento: '2611-0042', fecha: '2026-11-30', total: 21.78, moneda: 'EUR', iva: [{ tipo: 21, base: 18, cuota: 3.78 }], aNombreDelClub: false, concepto: 'Social media', notas: '', dudas: [] },
          flags: [{ k: 'warn', t: 'Fecha de 2026: va al Excel IVA 2026, no a la plataforma 2027' }, { k: 'warn', t: 'Emisor extranjero: IVA no deducible (el total es gasto)' }, { k: 'warn', t: 'No está a nombre del club: su IVA no es deducible' }] },
        { id: 'B3', arrived: '2026-12-14 11:02', origin: 'Subida', from: 'Administración', subject: '', url: 'https://drive.google.com/file/d/1DemoBikeCenter01/view', status: 'Pendiente', mailUrl: '',
          read: { legible: true, tipoDocumento: 'Factura completa', proveedor: 'Bike Center', nifEmisor: 'B19790278', numeroDocumento: 'B-77', fecha: '2026-11-25', total: 312.9, moneda: 'EUR', iva: [{ tipo: 21, base: 258.6, cuota: 54.3 }], aNombreDelClub: true, concepto: 'Material/Recambios', notas: '', dudas: [] },
          flags: [{ k: 'bad', t: 'Ya registrada: A4 (Persona B)' }, { k: 'warn', t: 'Fecha de 2026: va al Excel IVA 2026, no a la plataforma 2027' }] },
        { id: 'B4', arrived: '2026-12-13 10:00', origin: 'Correo', from: 'Club <club@ejemplo.es>', subject: 'Factura patrocinio', url: 'https://drive.google.com/file/d/1DemoEmitida001/view', status: 'Pendiente', mailUrl: 'https://mail.google.com/mail/u/0/#all/demo4', read: null,
          flags: [{ k: 'info', t: 'Sin lectura automática: tope diario alcanzado' }] },
        { id: 'B0', arrived: '2026-12-12 10:00', origin: 'Correo', from: 'Ryanair <x@ryanair.com>', subject: 'Tu reserva', url: '', status: 'Sin adjunto', note: 'El correo no trae PDF ni foto: si la factura va en un enlace, descárgala y súbela aquí', mailUrl: 'https://mail.google.com/mail/u/0/#all/demo0', read: null, flags: [] }] };
      var BJ = mock.bj, bj = function (id) { return BJ.items.filter(function (x) { return x.id === id; })[0]; };
      if (b.action === 'adminInboxList') return ok({ pending: BJ.items.filter(function (x) { return x.status === 'Pendiente'; }), done: BJ.items.filter(function (x) { return x.status !== 'Pendiente'; }).reverse(), cfg: BJ.cfg });
      if (b.action === 'adminInboxScan') { BJ.cfg.last = stamp(); if (BJ.scanned) return ok({ added: 0, repeated: 0, more: false }); BJ.scanned = true;
        BJ.items.unshift({ id: 'B5', arrived: stamp(), origin: 'Correo', from: 'Repsol <efactura@repsol.com>', subject: 'Factura electrónica', url: 'https://drive.google.com/file/d/1DemoRepsol0001/view', status: 'Pendiente', mailUrl: 'https://mail.google.com/mail/u/0/#all/demo5',
          read: { legible: true, tipoDocumento: 'Factura completa', proveedor: 'Repsol Comercial', nifEmisor: 'A80298839', numeroDocumento: 'R-55', fecha: '2027-01-20', total: 70.5, moneda: 'EUR', iva: [{ tipo: 21, base: 58.26, cuota: 12.24 }], aNombreDelClub: true, concepto: 'Diésel', notas: '', dudas: [] }, flags: [] });
        return new Promise(function (res) { setTimeout(function () { res({ ok: true, added: 1, repeated: 0, more: false }); }, 700); }); }
      if (b.action === 'adminInboxUpload') { var upIds = []; (b.files || []).forEach(function (f) { var nid = 'B' + (++mock.seq + 100); upIds.push(nid); BJ.items.unshift({ id: nid, demoUp: true, arrived: stamp(), origin: 'Subida', from: 'Administración', subject: '', name: f.name, url: '', status: 'Pendiente', read: null, flags: [{ k: 'info', t: 'Sin lectura automática: (demo)' }] }); }); return ok({ files: (b.files || []).map(function (f, i) { return { name: f.name, id: upIds[i], repeated: false }; }) }); }
      if (b.action === 'adminInboxConfig') { if (b.on != null) BJ.cfg.on = !!b.on; if (b.auto != null) BJ.cfg.auto = !!b.auto; return ok({ cfg: BJ.cfg }); }
      if (b.action === 'adminInboxRead') { var rd = bj(b.id); if (rd && rd.demoUp) { rd.read = { legible: true, tipoDocumento: 'Factura completa', proveedor: 'Hotel Ejemplo S.L.', nifEmisor: 'B12345674', numeroDocumento: 'H-2027-0042', fecha: '2027-01-12', total: 335.5, moneda: 'EUR', iva: [{ tipo: 10, base: 250, cuota: 25 }, { tipo: 21, base: 50, cuota: 10.5 }], aNombreDelClub: true, concepto: 'Hotel/Apartamentos', notas: '', dudas: [] }; rd.flags = []; return new Promise(function (res) { setTimeout(function () { res({ ok: true, read: rd.read }); }, 600); }); } rd.read = { legible: true, tipoDocumento: 'Factura completa', proveedor: 'C.D. Probikes Morón', nifEmisor: 'G04981965', numeroDocumento: '0001-000039', fecha: '2027-01-10', total: 1210, moneda: 'EUR', iva: [{ tipo: 21, base: 1000, cuota: 210 }], aNombreDelClub: false, concepto: '', notas: '', dudas: [] }; rd.flags = [{ k: 'bad', t: 'La ha emitido el club: es una factura EMITIDA, no un gasto' }]; return ok({ read: rd.read }); }
      if (b.action === 'adminInboxResolve') { var rs = bj(b.id); if (!rs) return bad('Documento no encontrado'); if (b.status === 'Descartado' && !b.note) return bad('Escribe el motivo'); rs.status = b.status; rs.note = b.note || rs.note; rs.resolved = b.status === 'Pendiente' ? '' : stamp(); return ok({ id: rs.id, status: rs.status }); }
      if (b.action === 'adminInboxRegister') { var rg = bj(b.id); if (!rg || rg.status !== 'Pendiente') return bad('Este documento ya está resuelto'); var d = b.data || {};
        if ((rg.flags || []).some(function (f) { return /^Ya registrada/.test(f.t); })) return Promise.resolve({ ok: false, duplicate: true, message: 'Esta factura (nº ' + d.docNumber + ', NIF ' + d.nif + ') ya está registrada (A4, de Persona B).' });
        var e = META.events.filter(function (x) { return x.id === d.eventId; })[0], nid = 'N' + (++mock.seq);
        rows.push(R(nid, d.person, d.date, e ? e.label : '', d.concept, d.supplier, Number(d.amount), d.person === 'Tarjeta empresa' ? 'No aplica' : 'Pendiente', '', { docType: d.docType, docNumber: d.docNumber, nif: d.nif, inClub: d.inClub, origin: 'Bandeja (' + rg.origin + ')', files: rg.url }));
        rg.status = 'Registrado'; rg.expense = nid; rg.resolved = stamp(); return ok({ id: nid }); }
    }
    /* v48: facturación simulada. Clientes y datos inventados; nunca empresas ni personas reales. */
    if (/^adminInvoice|^adminClient/.test(b.action)) {
      var MF = mockFac(), fin = function (id) { return MF.inv.filter(function (x) { return x.id === id; })[0]; };
      var calc = function (x) { var bs = 0; x.lines = (x.lines || []).map(function (l) { var q = Number(l.cantidad) || 0, p = Number(l.precio) || 0, im = r2(q * p); bs = r2(bs + im); return { descripcion: String(l.descripcion || ''), cantidad: q, precio: p, importe: im }; }); x.base = bs; x.tax = r2(bs * Number(x.rate) / 100); x.total = r2(bs + x.tax); return x; };
      var item = function (x) { return { id: x.id, number: x.number, state: x.state, date: x.date, opDate: x.opDate, due: x.due, clientName: x.client.name, clientNif: x.client.nif, base: x.base, rate: x.rate, tax: x.tax, total: x.total, type: x.type, rectifies: x.rectifies, pdfUrl: x.pdfUrl, sentTo: x.sentTo, sentAt: x.sentAt, paidAt: x.paidAt, 'void': x.state === 'Anulada', motivo: x.motivo, cobroBanco: !!x.cobroBanco,
        clientId: x.state === 'Borrador' ? x.clientId : undefined, lines: x.state === 'Borrador' ? x.lines : undefined, notes: x.state === 'Borrador' ? x.notes : undefined, internalNotes: x.state === 'Borrador' ? x.internalNotes : undefined }; };
      var full = function (x) { return JSON.parse(JSON.stringify(x)); };
      if (b.action === 'adminClientList') return ok({ clients: MF.clients.map(function (c) { return Object.assign({}, c); }) });
      if (b.action === 'adminClientSave') {
        var cc = b.client || {}; if (!String(cc.name || '').trim()) return bad('Falta la razón social');
        if (normKey(cc.country || 'España') === 'ESPANA' && !nifOk(cc.nif)) return bad('NIF no válido: ' + (cc.nif || '(vacío)'));
        var ex = cc.id ? MF.clients.filter(function (c) { return c.id === cc.id; })[0] : null;
        if (cc.id && !ex) return bad('No existe el cliente ' + cc.id);
        if (!ex) { ex = { id: 'C' + ('00' + (MF.clients.length + 1)).slice(-3) }; MF.clients.push(ex); }
        ['name', 'nif', 'address', 'zip', 'city', 'province', 'country', 'email', 'phone', 'contact', 'notes'].forEach(function (k) { ex[k] = String(cc[k] == null ? '' : cc[k]).trim(); }); ex.active = cc.active !== false;
        return ok({ client: Object.assign({}, ex) });
      }
      if (b.action === 'adminInvoiceConfig') {
        if (b.set) { var st = b.set; if (st.iban && !ibanOk(st.iban)) return bad('IBAN no válido'); if (st.email != null && !mailOk(st.email)) return bad('Correo no válido');
          ['email', 'phone', 'iban', 'nextNote'].forEach(function (k) { if (st[k] != null) MF.cfg[k] = String(st[k]); }); }
        return ok({ config: mockFacCfg() });
      }
      if (b.action === 'adminInvoiceLogo') { if (!/^data:image\/png;base64,/.test(String(b.dataUrl || ''))) return bad('Tiene que ser un PNG'); if (String(b.dataUrl).length > 300 * 1024 * 1.37 + 40) return bad('El logo pesa más de 300 KB'); MF.cfg.logo = true; return ok({}); }
      if (b.action === 'adminInvoiceList') return ok({ invoices: MF.inv.filter(function (x) { return x.state !== 'Borrador eliminado'; }).sort(function (a, c) { if ((a.state === 'Borrador') !== (c.state === 'Borrador')) return a.state === 'Borrador' ? -1 : 1; return String(a.number) < String(c.number) ? 1 : -1; }).map(item) });
      if (b.action === 'adminInvoiceDraft' || b.action === 'adminInvoicePreview') {
        var dr = b.draft || {}, cl = MF.clients.filter(function (c) { return c.id === dr.clientId; })[0];
        if (!cl) return bad('Elige un cliente'); if (!Array.isArray(dr.lines) || !dr.lines.length) return bad('La factura necesita al menos una línea');
        if ([21, 10, 4, 0].indexOf(Number(dr.rate)) < 0) return bad('Tipo de IVA no válido'); if (Number(dr.rate) === 0 && !String(dr.notes || '').trim()) return bad('Con IVA 0 % falta el motivo de la exención');
        var old = dr.id ? fin(dr.id) : null; if (dr.id && (!old || old.state !== 'Borrador')) return bad('Solo se pueden cambiar los borradores');
        var x = calc(Object.assign({ id: old ? old.id : 'FAC-' + Date.now().toString(36).toUpperCase(), serie: old ? old.serie : '2027', number: '', state: 'Borrador', type: old ? old.type : 'F1', rectifies: old ? old.rectifies : '', motivo: old ? old.motivo : '' }, { clientId: cl.id, client: Object.assign({}, cl), date: dr.date || today(), opDate: dr.opDate || '', due: dr.due || '', lines: dr.lines, rate: Number(dr.rate), notes: dr.notes || '', internalNotes: dr.internalNotes || '' }));
        if (b.action === 'adminInvoicePreview') return ok({ html: mockFacHtml(x, true) });
        if (old) MF.inv[MF.inv.indexOf(old)] = x; else MF.inv.push(x);
        return ok({ draft: full(x) });
      }
      if (b.action === 'adminInvoiceIssue') {
        var di = fin(b.id); if (!di || di.state !== 'Borrador') return bad('Solo se emiten borradores');
        if (!MF.cfg.iban) return bad('Falta el IBAN en los ajustes de facturación');
        var rx = di.type === 'R1', last = MF.inv.filter(function (x) { return x.number && (x.type === 'R1') === rx; }).reduce(function (a, x) { return x.date > a ? x.date : a; }, '');
        if (last && di.date < last) return bad('La fecha de expedición no puede ser anterior a la de la última factura emitida de la serie (' + dmy(last) + ')');
        di.number = rx ? mockFacCfg().nextRectNumber : mockFacCfg().nextNumber; di.state = 'Emitida'; di.client = Object.assign({}, MF.clients.filter(function (c) { return c.id === di.clientId; })[0] || di.client);
        di.pdfUrl = 'https://drive.google.com/file/d/1DemoFactura' + di.number.replace(/\W/g, '') + '/view';
        if (rx) { var orig = MF.inv.filter(function (x) { return x.number === di.rectifies; })[0]; if (orig) { orig.state = 'Anulada'; orig.motivo = 'Sustituida por ' + di.number; } }
        return new Promise(function (res) { setTimeout(function () { res({ ok: true, invoice: item(di), pdfUrl: di.pdfUrl }); }, 500); });
      }
      if (b.action === 'adminInvoicePdf') {
        var dp = fin(b.id); if (!dp || !dp.number) return bad('Esta factura no tiene PDF');
        var t = 'Factura ' + dp.number + ' (demo)', pdf = '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj\n4 0 obj<</Length ' + (44 + t.length) + '>>stream\nBT /F1 24 Tf 60 760 Td (' + t + ') Tj ET\nendstream endobj\n5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF';
        return ok({ name: dp.number + ' - ' + dp.client.name + '.pdf', dataUrl: 'data:application/pdf;base64,' + btoa(pdf) });
      }
      if (b.action === 'adminInvoiceSend') {
        var ds = fin(b.id); if (!ds || ['Emitida', 'Enviada', 'Cobrada'].indexOf(ds.state) < 0) return bad('Solo se envían facturas emitidas');
        if (!mailsOk(b.to)) return bad('Correo no válido');
        if (ds.state !== 'Cobrada') ds.state = 'Enviada'; ds.sentTo = b.to; ds.sentAt = stamp();
        return new Promise(function (res) { setTimeout(function () { res({ ok: true, sentTo: b.to }); }, 500); });
      }
      if (b.action === 'adminInvoiceRectify') {
        var dq = fin(b.id); if (!dq || ['Emitida', 'Enviada', 'Cobrada'].indexOf(dq.state) < 0) return bad('Solo se rectifican facturas emitidas');
        if (!String(b.motivo || '').trim()) return bad('Indica el motivo');
        var nr = calc({ id: 'FAC-R' + Date.now().toString(36).toUpperCase(), serie: 'R2027', number: '', state: 'Borrador', type: 'R1', rectifies: dq.number, motivo: String(b.motivo).trim(), clientId: dq.clientId, client: Object.assign({}, dq.client), date: today(), opDate: dq.opDate, due: isoAdd(today(), 30), lines: full(dq.lines), rate: dq.rate, notes: dq.notes, internalNotes: '' });
        MF.inv.push(nr); return ok({ draft: full(nr) });
      }
      if (b.action === 'adminInvoiceVoid') {
        var dv = fin(b.id); if (!dv) return bad('No existe la factura'); if (!String(b.motivo || '').trim()) return bad('Indica el motivo');
        if (dv.state === 'Cobrada') return bad('Una factura cobrada se corrige con una rectificativa');
        if (dv.state !== 'Emitida' && dv.state !== 'Enviada') return bad('Solo se anulan facturas emitidas');
        dv.state = 'Anulada'; dv.motivo = String(b.motivo).trim(); return ok({});
      }
      if (b.action === 'adminInvoicePaid') {
        var dpd = fin(b.id); if (!dpd || !dpd.number || dpd.state === 'Anulada') return bad('Esa factura no se puede marcar');
        if (b.unset) { dpd.state = dpd.sentAt ? 'Enviada' : 'Emitida'; dpd.paidAt = ''; } else { dpd.state = 'Cobrada'; dpd.paidAt = b.paidAt || today(); }
        return ok({});
      }
      if (b.action === 'adminInvoiceChainCheck') return ok({ rows: MF.inv.filter(function (x) { return x.number; }).length + MF.inv.filter(function (x) { return x.state === 'Anulada'; }).length });
      if (b.action === 'adminInvoiceDeleteDraft') { var dd = fin(b.id); if (!dd || dd.state !== 'Borrador') return bad('Solo se eliminan borradores'); dd.state = 'Borrador eliminado'; return ok({}); }
      return bad('Acción desconocida: ' + b.action);
    }
    if (b.action === 'adminCodeRequest') return ok({ message: 'Si ese correo tiene acceso, te llegará un código en unos segundos (demo: 123456).' });
    if (b.action === 'adminCodeLogin') return b.code === '123456' ? ok({ session: 'demo', email: b.email, via: 'codigo', expires: '2026-12-31 20:00', remember: !!b.remember }) : bad('Código incorrecto. Te quedan 4 intentos.');
    if (b.action === 'adminKeyLogin') return ok({ session: 'demo', email: 'clave de emergencia', via: 'clave', expires: '2026-12-31 20:00' });
    if (b.action === 'adminLogout') return ok({});
    if (b.action === 'adminLogoutAll') return ok({ closed: 1, message: 'Cerradas 1 sesiones. Hay que volver a entrar en todos los dispositivos.' });
    if (b.action === 'adminExtracto') { var rw = b.rows || []; return ok({ ok: true, added: rw.length, skipped: 0, cuadrados: Math.min(1, rw.length), porConfirmar: Math.max(0, rw.length - 1), neutros: 0, antiguos: 0, to: rw.length ? rw[rw.length - 1].date : '', saved: 'Extracto demo.xlsx', items: rw.map(function (r, i) { return { apunte: r.apunte, date: r.date, concept: r.concept, amount: r.amount, state: i ? 'Por confirmar' : 'Cuadrado', ref: i ? '' : 'Plataforma DEMO-1' }; }) }); }
    if (b.action === 'adminExtractoResolve') return ok({});
    if (b.action === 'adminReport') {
      var pend = {}, dl = new Date(Date.now() + 12 * 86400000), dls = new Date(dl.getTime() - dl.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
      rows.filter(function (i) { return i.status === 'Pendiente'; }).forEach(function (i) { var p = pend[i.person] = pend[i.person] || { person: i.person, total: 0, count: 0, items: [] }; p.items.push(Object.assign({}, i)); p.total += i.net; p.count++; });
      var emi = mock.emitidas.filter(function (e) { return !e.voided; }), isum = function (q, k) { return emi.filter(function (e) { return e.quarter === q; }).reduce(function (a, e) { return a + e[k]; }, 0); };
      var imp = [{ quarter: '2027-T1', ivaRep: isum('2027-T1', 'iva'), ivaSop: 61.2, irpf: 0, ivaPaid: 0, irpfPaid: 0, facturasEmitidas: emi.filter(function (e) { return e.quarter === '2027-T1'; }).length, carryIn: mock.carry ? mock.carry.amount : 0, carryOut: 334.27, ivaToPay: 0, ivaPending: 0, irpfPending: 0 },
        { quarter: '2027-T2', ivaRep: isum('2027-T2', 'iva'), ivaSop: 120, irpf: 40, ivaPaid: 0, irpfPaid: 0, facturasEmitidas: emi.filter(function (e) { return e.quarter === '2027-T2'; }).length, carryIn: 334.27, carryOut: 334.27, ivaToPay: 0, ivaPending: 0, irpfPending: 40 },
        { quarter: '2027-T3', ivaRep: 50, ivaSop: 10, irpf: 0, ivaPaid: 0, irpfPaid: 0, facturasEmitidas: 1, carryIn: 334.27, carryOut: 294.27, ivaToPay: 0, ivaPending: 0, irpfPending: 0 }];
      imp.forEach(function (x) { var c = mock.closed[x.quarter]; if (c) { x.closed = c.at; x.late = (QV[x.quarter] || { late: { ivaRep: 0, ivaSop: 0, irpf: 0 } }).late; } });
      /* v38: gasto por partida (byEvent) coherente con la hoja de presupuesto simulada. */
      var part = function (ev) { var k = String(ev).split(' · ')[0].toUpperCase(); return /GENERALES/.test(k) ? 'IMPROVISTOS' : k; }, be = {};
      rows.filter(function (i) { return i.status !== 'Anulado'; }).forEach(function (i) { var k = part(i.event), o = be[k] = be[k] || { partida: k, total: 0, count: 0, byConcept: {}, quarter: '2026-T4' }; o.total = r2(o.total + i.amount); o.count++; o.byConcept[i.concept] = r2((o.byConcept[i.concept] || 0) + i.amount); });
      be['S. PERSONA A'] = { partida: 'S. Persona A', total: 3000, count: 3, byConcept: { 'Honorarios profesionales': 3000 }, quarter: '2026-T4' };
      be['LICENCIAS'] = { partida: 'Licencias', total: 385, count: 1, byConcept: { 'Licencias/Federación': 385 }, quarter: '2026-T4' };
      be['SOCIAL MEDIA'] = { partida: 'Social media', total: 790, count: 2, byConcept: { 'Social media': 790 }, quarter: '2026-T4' };
      var bud = [['LEYENDA DE TARTESSOS', 3250], ['ANDALUCÍA BIKE RACE', 4750], ['MEDITERRANEAN EPIC', 2800], ['THE TRAKA', 3150], ['SWISS EPIC', 9600], ['IMPROVISTOS', 2000], ['LICENCIAS', 400], ['SOCIAL MEDIA', 750], ['S. PERSONA A', 12000]];
      var pres = { ok: true, items: bud.map(function (b) { return { partida: b[0], previsto: b[1], real: be[b[0]] ? be[b[0]].total : 0, dates: '', closing: '' }; }), totalPrevisto: bud.reduce(function (a, b) { return a + b[1]; }, 0) };
      /* demo: window.__mockOld = true simula el servidor antiguo (sin version ni novedades v38); window.__mockSync = true, volcado pendiente. El refresco con fresh:true tarda 600 ms, como una red real. */
      var old = !!window.__mockOld || /[?&]old=1/.test(location.search), syncP = !!window.__mockSync || /[?&]sync=1/.test(location.search); /* también ?mock=1&old=1 y ?mock=1&sync=1 */
      var rep38 = old ? {} : { version: 48, facturacion: mockFacSummary(), cuadre: { ok: true, lastDate: '2026-12-10', items: [
        { k: 'extracto', title: 'Extracto del banco', st: 'ok', sub: 'último movimiento hace 5 días (2026-12-10) · saldo 12345 €', n: 0, list: [] },
        { k: 'banco', title: 'Movimientos del banco sin cruzar', st: 'warn', n: 2, sub: '2 por confirmar · entradas 99 € · salidas 15,06 €', list: [{ t: 'ABONO DE EJEMPLO', s: '2026-12-08', amount: 99, apunte: 501 }, { t: 'PAGO CON TARJETA DE EJEMPLO', s: '2026-12-01 · Falta la factura', amount: -15.06, apunte: 502 }] },
        { k: 'emitidas', title: 'Facturas emitidas sin cobrar', st: 'ok', n: 0, sub: 'todas cobradas', list: [] },
        { k: 'atrasados', title: 'Cobros atrasados de 2026', st: 'warn', n: 2, sub: '2 pendientes de cobrar', list: [{ t: 'Cliente de ejemplo A', s: 'se esperaba en 2026-12', amount: 1000 }, { t: 'Cliente de ejemplo B', s: 'se esperaba en 2026-12', amount: 2000 }] },
        { k: 'patrocinadores', title: 'Patrocinadores con cobro vencido', st: 'ok', n: 0, sub: 'al día · próximo: Patrocinador de ejemplo, 5000 € en 2027-01', list: [] },
        { k: 'salidas', title: 'Pagos sin salida en el banco', st: 'bad', n: 1, sub: '1 pago registrado que no aparece en el extracto', list: [{ t: 'Transferencia de ejemplo', s: 'Liquidación · 2026-11-02', amount: 300 }] }] }, deadlines: [{ date: dls, title: 'IVA e IRPF del 4T de 2026', days: 12, note: 'Excel «IVA 2026 (con T4)»' }, { date: '2027-01-30', title: 'Modelo 303 del 4T de 2026 y 390', days: 30 }, { date: '2027-02-28', title: 'Modelo 347 de 2026', days: 59 }], inbox: { pending: mock.bj ? mock.bj.items.filter(function (x) { return x.status === 'Pendiente'; }).length : 4 }, reminderEmail: 'tesoreria@ejemplo.es', backupCc: mock.backupCc || '', syncPending: syncP, configSource: 'hoja', presupuesto: pres };
      var wrap = function (o) { return b.fresh ? new Promise(function (res) { setTimeout(function () { res(Object.assign({ ok: true }, o)); }, 600); }) : ok(o); };
      return wrap(Object.assign(rep38, { generated: stamp(), cached: !b.fresh,
        byEvent: Object.keys(be).map(function (k) { return be[k]; }),
        porRevisar: rows.filter(function (i) { return !i.review && i.status !== 'Anulado'; }).map(function (i) { return Object.assign({}, i); }), meta: META,
        team: ['Gestor del club', 'Persona A', 'Persona B', 'Corredor C'].map(function (n) { return { name: n, email: mock.team[n] || '' }; }),
        pending: Object.keys(pend).map(function (k) { return pend[k]; }), registroRows: rows.length, control: Object.assign({ backup: 'OK', detail: 'Todo correcto', at: '2026-11-27 03:50', health: { rows: rows.length, expected: 1, found: 1, missing: [] } }, mock.control || {}),
        warnings: ['Hay 4 gastos con más de 7 días sin revisar.', 'El saldo de IVA a favor de 2026 sigue como provisional.'],
        nextDeadline: { date: dls, title: 'IVA e IRPF del 4T de 2026', days: 12 },
        autoApprove: Object.assign({}, mock.auto, { concepts: mock.auto.concepts.slice() }),
        ai: Object.assign({}, mock.ai, typeof window.__mockAiUsed === 'number' ? { usedToday: window.__mockAiUsed } : {}), /* demo: window.__mockAiUsed = N simula N lecturas hoy */
        ivaCarry: mock.carry ? Object.assign({}, mock.carry) : null,
        impuestos: imp, impuestos2026T4: { ivaSop: 261.89, irpf: 0 }, emitidas: emi.map(function (e) { return Object.assign({}, e); }), pagos: [] }));
    }
    if (b.action === 'adminHistory') return ok({ total: rows.length, items: rows.slice().sort(function (a, c) { return a.date < c.date ? 1 : -1; }).map(function (i) { return Object.assign({}, i); }) });
    if (b.action === 'adminReview') {
      var nf = [], n = 0; b.ids.forEach(function (id) { var i = find(id); if (i) { i.review = b.status; i.reviewNote = b.note || ''; n++; } else nf.push(id); });
      return ok({ n: n, noEncontrados: nf });
    }
    if (b.action === 'liquidate') { b.ids.forEach(function (id) { var i = find(id); if (i) { i.status = 'Liquidado'; i.paidOn = today(); } }); return ok({ person: b.person, n: b.ids.length, total: b.expectedTotal }); }
    if (b.action === 'adminVoid') {
      var v = find(b.id); if (!v) return bad('No existe el gasto ' + b.id);
      if (!String(b.reason || '').trim()) return bad('Indica el motivo');
      if (v.status === 'Liquidado') return bad('Ya está liquidado: deshaz antes la liquidación (unliquidate)');
      if (v.status === 'Anulado') return bad('Ya estaba anulado');
      v.status = 'Anulado'; v.voidNote = today() + ' · ' + b.reason; return ok({ id: v.id });
    }
    if (b.action === 'unliquidate') {
      if (!String(b.reason || '').trim()) return bad('Indica el motivo');
      if (!b.ids || !b.ids.length) return bad('Faltan los ids');
      var tot = 0, k = 0, err = '';
      b.ids.forEach(function (id) { var i = find(id); if (!i) err = 'No se han encontrado todos los gastos'; else if (i.person !== b.person) err = 'El gasto ' + id + ' no es de ' + b.person; else if (i.status !== 'Liquidado') err = 'El gasto ' + id + ' no está liquidado (' + i.status + ')'; });
      if (err) return bad(err);
      b.ids.forEach(function (id) { var i = find(id); i.status = 'Pendiente'; i.paidOn = ''; k++; tot += i.net; });
      return ok({ person: b.person, n: k, total: Math.round(tot * 100) / 100 });
    }
    if (b.action === 'adminCorrect') {
      var o = find(b.id); if (!o) return bad('No existe el gasto ' + b.id);
      if (!String(b.reason || '').trim()) return bad('Indica el motivo de la corrección');
      if (o.status === 'Liquidado' || o.status === 'Anulado') return bad('Ya está liquidado o anulado');
      var ch = b.changes || {}, n2 = Object.assign({}, o, { id: 'C' + (++mock.seq), review: '', reviewNote: '', origin: 'Corrección', notes: ((o.notes ? o.notes + ' · ' : '') + 'Corrige a ' + o.id) });
      ['concept', 'date', 'amount', 'supplier', 'docNumber', 'nif', 'docType', 'ivaRate', 'inClub', 'irpfRate'].forEach(function (k) { if (ch[k] != null) n2[k] = ch[k]; });
      if (ch.notes != null) n2.notes = ch.notes;
      if (ch.eventId) { var e = META.events.filter(function (x) { return x.id === ch.eventId; })[0]; n2.eventId = ch.eventId; n2.event = e ? e.label : n2.event; }
      n2.net = n2.amount; o.status = 'Anulado'; o.voidNote = today() + ' · corregido por ' + n2.id + ' · ' + b.reason; rows.push(n2);
      return ok({ oldId: o.id, newId: n2.id });
    }
    if (b.action === 'adminSetCarry') {
      var am = Math.round(Number(b.amount) * 100) / 100;
      if (isNaN(am) || am < 0 || am > 1000000) return bad('Importe no válido');
      if (['provisional', 'definitivo'].indexOf(b.status) < 0) return bad('Estado: provisional o definitivo');
      mock.carry = { from: b.from || '2026-T4', amount: am, status: b.status, note: b.note || '', at: stamp() }; return ok({ carry: mock.carry });
    }
    if (b.action === 'adminIssuedVoid') {
      var em = mock.emitidas.filter(function (e) { return e.id === b.id; })[0];
      if (!b.id || !String(b.reason || '').trim()) return bad('Faltan el id y el motivo');
      if (!em || em.voided) return bad('No existe esa factura emitida');
      em.voided = true; return ok({ id: em.id });
    }
    if (b.action === 'adminCloseQuarter') {
      var q = String(b.quarter || ''); if (QUARTERS.indexOf(q) < 1) return bad('Trimestre no válido (de 2027-T1 en adelante)');
      if (mock.closed[q]) return bad('Ese trimestre ya está cerrado (' + mock.closed[q].at + ')');
      var cks = qChecks(q), blk = cks.filter(function (c) { return c.blocks && c.n > 0; });
      if (blk.length && !b.force) return Promise.resolve({ ok: false, error: 'No se puede cerrar: ' + blk.map(function (c) { return c.label + ' (' + c.n + ')'; }).join(', '), checks: cks, blockers: true });
      mock.closed[q] = { at: stamp() }; return ok({ quarter: q, snapshot: { ivaRep: 0, ivaSop: 0, irpf: 0, docs: 0, ivaToPay: 0 }, checks: cks });
    }
    if (b.action === 'adminReopenQuarter') {
      if (!String(b.reason || '').trim()) return bad('Indica el motivo');
      if (!mock.closed[b.quarter]) return bad('Ese trimestre no está cerrado');
      delete mock.closed[b.quarter]; return ok({ quarter: b.quarter });
    }
    if (b.action === 'adminSetAutoApprove') {
      var mx = Math.round(Number(b.maxAmount) * 100) / 100, ne = Math.floor(Number(b.sampleEvery)), cs = (b.concepts || []).filter(function (x) { return META.concepts.indexOf(x) >= 0 && ['Honorarios profesionales', 'Media/Filmaker', 'Social media'].indexOf(x) < 0; });
      if (!(mx > 0 && mx <= 200)) return bad('El importe máximo debe estar entre 0,01 y 200 €');
      if (!(ne >= 2 && ne <= 50)) return bad('La muestra debe ser 1 de cada 2 a 50');
      if (b.enabled === true && !cs.length) return bad('Elige al menos un concepto');
      mock.auto = { enabled: b.enabled === true, maxAmount: mx, concepts: cs, sampleEvery: ne }; return ok({ autoApprove: Object.assign({}, mock.auto) });
    }
    if (b.action === 'adminSetAiKey') {
      if (!/^sk-ant-[A-Za-z0-9_-]{12,}$/.test(String(b.key || '').trim())) return bad('La clave no tiene el formato esperado (empieza por «sk-ant-»).');
      mock.ai.hasKey = true; return ok({ ai: Object.assign({}, mock.ai) });
    }
    if (b.action === 'adminAiConfig') {
      var dm = Number(b.dailyMax);
      if (typeof b.enabled !== 'boolean') return bad('Indica si la lectura está activada o apagada');
      if (!(dm >= 1 && dm <= 1000 && dm === Math.floor(dm))) return bad('El tope diario debe ser un número entero entre 1 y 1000');
      if (b.enabled && !mock.ai.hasKey) return bad('Primero guarda la clave de la IA');
      mock.ai.enabled = b.enabled; mock.ai.dailyMax = dm; return ok({ ai: Object.assign({}, mock.ai) });
    }
    if (b.action === 'adminAiTest') {
      if (!mock.ai.hasKey) return bad('Falta la clave de la IA');
      if (window.__mockAiFail) return bad('La IA no ha respondido (error 401): revisa la clave');
      return ok({ model: mock.ai.model, ms: 840 });
    }
    if (/^adminDoc|^adminClubSign|^adminRiders/.test(b.action)) { // v46: documentación simulada (datos inventados)
      var MD = mock.docs = mock.docs || (function () {
        var it = function (k, id, t, st, req, extra) { return Object.assign({ kind: k, id: id, title: t, state: st, required: req, recId: st === 'falta' ? '' : 'R-' + id + Math.random().toString(36).slice(2, 6), nfiles: id === 'dni' ? 2 : 1 }, extra || {}); };
        var base = function (role, a) { return [it('up', 'dni', 'DNI o NIE (las dos caras)', a[0], true, a[0] === 'ok' ? { expires: '2030-04-02', sides: ['Anverso', 'Reverso'], needsDate: true } : { sides: ['Anverso', 'Reverso'], needsDate: true }), it('up', 'foto', 'Foto tipo carné', a[1], true), it('up', 'licencia', 'Licencia federativa 2027', a[2], true, a[2] !== 'falta' ? { expires: a[2] === 'pronto' ? '2027-01-05' : '2027-12-31' } : {}),
          role === 'corredor' ? it('up', 'apto', 'Certificado médico de aptitud', a[3], true) : it('up', 'cuenta', 'Certificado de titularidad de tu cuenta', a[3], true), it('up', 'pasaporte', 'Pasaporte', 'falta', false),
          it('sign', 'privacidad', 'Protección de datos personales', a[4], true, { date: '2026-12-14' }), it('sign', 'imagen', 'Consentimiento de uso de imagen', a[5], true, { date: '2026-12-14' })]; };
        var P = [['Persona A', 'staff', ['ok', 'ok', 'ok', 'ok', 'ok', 'ok']], ['Persona B', 'staff', ['ok', 'falta', 'pronto', 'falta', 'ok', 'falta']], ['Corredor C', 'corredor', ['falta', 'falta', 'falta', 'falta', 'falta', 'falta']], ['Corredora D', 'corredor', ['ok', 'ok', 'ok', 'ok', 'ok', 'ok']]];
        return { signOn: true, people: P.map(function (x) { var items = base(x[1], x[2]); if (x[0] === 'Corredora D') items.push({ kind: 'sign', id: 'material', title: 'Acta de entrega de material · 12/12/2026', state: 'club', required: true, recId: 'F-9', date: '2026-12-12' }); return { name: x[0], role: x[1], email: x[0].replace(/ /g, '').toLowerCase() + '@ejemplo.es', items: items }; }) };
      })();
      var dout = function () { MD.people.forEach(function (p) { var need = p.items.filter(function (i) { return i.required; }); p.total = need.length; p.done = need.filter(function (i) { return /ok|pronto|club/.test(i.state); }).length; });
        var pc = []; MD.people.forEach(function (p) { p.items.forEach(function (i) { if (i.state === 'club') pc.push({ recId: i.recId, person: p.name, title: i.title, date: i.date }); }); });
        return ({ people: MD.people, pendingClub: pc, signOn: MD.signOn, up: [{ id: 'dni', title: 'DNI o NIE (las dos caras)' }, { id: 'foto', title: 'Foto tipo carné' }, { id: 'licencia', title: 'Licencia federativa 2027' }, { id: 'apto', title: 'Certificado médico de aptitud' }, { id: 'pasaporte', title: 'Pasaporte' }],
          sign: [{ id: 'privacidad', title: 'Protección de datos personales' }, { id: 'imagen', title: 'Consentimiento de uso de imagen' }, { id: 'material', title: 'Acta de entrega de material', repeat: true }] }); };
      if (b.action === 'adminDocsConfig') MD.signOn = !!b.signOn;
      if (b.action === 'adminDocFile') return ok({ name: 'ejemplo.svg', mime: 'image/svg+xml', base64: btoa('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="380"><rect width="600" height="380" fill="#dde"/><text x="40" y="200" font-size="40">DOCUMENTO DE EJEMPLO</text></svg>') });
      if (b.action === 'adminDocPack') return ok({ name: 'Documentacion SCOTT-ISB demo.zip', base64: btoa('demo'), n: b.people.length * b.docs.length });
      if (b.action === 'adminClubSign') { if (b.sendCode) return ok({ sent: true }); if (b.code !== '111111') return bad('Código incorrecto (modo demo: 111111)'); var sn = 0; MD.people.forEach(function (p) { p.items.forEach(function (i) { if (b.recIds.indexOf(i.recId) >= 0) { i.state = 'ok'; sn++; } }); }); var dr1 = dout(); dr1.signedNow = sn; return ok(dr1); }
      if (b.action === 'adminDocCreate') { var pp = MD.people.filter(function (p) { return p.name === b.person; })[0]; pp.items.push({ kind: 'sign', id: b.docId, title: b.docId === 'material' ? 'Acta de entrega de material · hoy' : (b.title || 'Contrato'), state: b.signed ? 'ok' : 'falta', date: b.signed ? '2026-12-16' : '', required: true, recId: 'F-' + Date.now() }); var dr2 = dout(); dr2.created = 'F-1'; return ok(dr2); }
      if (b.action === 'adminDocUpload') { var pu = MD.people.filter(function (p) { return p.name === b.person; })[0], iu = pu && pu.items.filter(function (i) { return i.id === b.docId; })[0]; if (!iu) return bad('Documento no válido'); iu.state = 'ok'; iu.date = '2026-12-16'; iu.expires = b.expires || ''; var dr4 = dout(); dr4.saved = iu.title; return ok(dr4); }
      if (b.action === 'adminRiders') { if (b.op === 'setRole') MD.people.forEach(function (p) { if (p.name === b.name) { p.role = b.role; p.expenses = true; } }); else if (b.op === 'add') MD.people.push({ name: b.name, role: 'corredor', email: b.email, items: [] }); else MD.people = MD.people.filter(function (p) { return p.name !== b.name; }); var dr3 = dout(); dr3.team = []; return ok(dr3); }
      return ok(dout());
    }
    if (b.action === 'adminTeam' || b.action === 'adminTeamAction') {
      mock.acc = mock.acc || {};
      if (b.action === 'adminTeamAction') { var ma = mock.acc[b.person] = mock.acc[b.person] || {}; if (b.op === 'unlock') ma.locked = false; if (b.op === 'logout') ma.sessions = 0; }
      var tn = Object.keys(mock.team).length ? Object.keys(mock.team) : ['Persona A', 'Persona B', 'Persona C']; var tl = tn.map(function (k, i) { var ma2 = mock.acc[k] || {}; return { name: k, email: mock.team[k] || (i < 2 ? 'persona' + (i + 1) + '@ejemplo.es' : ''), pin: i !== 1, locked: ma2.locked != null ? ma2.locked : i === 2, sessions: ma2.sessions != null ? ma2.sessions : (i === 0 ? 2 : 0), projects: i === 0 ? ['Proyecto de ejemplo'] : [] }; });
      return ok({ team: tl, sent: b.op === 'invite' ? (tl.filter(function (x) { return x.name === b.person; })[0] || {}).email : undefined });
    }
    if (b.action === 'adminSetTeamEmails') { Object.keys(b.emails || {}).forEach(function (k) { if (b.emails[k]) mock.team[k] = b.emails[k]; else delete mock.team[k]; }); return ok({ n: Object.keys(mock.team).length, team: Object.keys(b.emails || {}).map(function (k) { return { name: k, email: mock.team[k] || '' }; }) }); }
    if (b.action === 'adminDigestTest') return ok({ result: 'aviso enviado (' + rows.filter(function (i) { return !i.review && i.status !== 'Anulado'; }).length + ' pendientes)' });
    if (b.action === 'adminBackupMailNow') return ok({ result: 'enviada (8 pestañas)' });
    if (b.action === 'adminTaxPaid') return ok({});
    if (b.action === 'adminIssuedAdd') {
      var iva = Math.round(b.data.base * 21) / 100; mock.emitidas.push({ id: 'E' + (3 + mock.seq++), date: b.data.date, number: b.data.number, client: b.data.client, base: b.data.base, iva: iva, total: b.data.base + iva, quarter: '2027-T1' });
      return ok({ iva: iva, quarter: '2027-T1' });
    }
    if (b.action === 'adminExport') return ok({ url: '#', recibidas: 2, emitidas: 0 }); /* '#' no es una hoja de Google: la demo enseña el texto sin enlace */
    /* Servidor antiguo simulado: las acciones nuevas no existen y responderían «Clave incorrecta» (por eso la pantalla no debe llamarlas sin version ≥ 38). */
    if ((window.__mockOld || /[?&]old=1/.test(location.search)) && ['adminThumb', 'adminRebuildSheets', 'adminSetBackupCc'].indexOf(b.action) >= 0) return bad('Clave incorrecta');
    if (b.action === 'adminThumb') {
      if (!/^https:\/\/drive\.google\.com\//.test(String(b.url || ''))) return bad('URL no válida');
      if (/Decathlon/.test(String(b.url))) return new Promise(function (res) { setTimeout(function () { res({ ok: false, error: 'No se pudo generar la miniatura' }); }, 300); }); /* demo: un archivo sin vista previa */
      var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="420" viewBox="0 0 320 420"><rect width="320" height="420" fill="#f2efe6"/><rect x="24" y="24" width="272" height="372" fill="#fff" stroke="#c9c4b4"/><text x="160" y="220" text-anchor="middle" font-family="Helvetica,Arial,sans-serif" font-size="26" fill="#333">Justificante</text><text x="160" y="250" text-anchor="middle" font-family="Helvetica,Arial,sans-serif" font-size="12" fill="#888">' + String(b.url).replace(/[^A-Za-z0-9]/g, '').slice(-12) + '</text></svg>';
      return new Promise(function (res) { setTimeout(function () { res({ ok: true, data: 'data:image/svg+xml;base64,' + btoa(svg), name: 'justificante-' + String(b.url).replace(/[^A-Za-z0-9]/g, '').slice(-6) + '.svg' }); }, 400); });
    }
    if (b.action === 'adminRebuildSheets') return ok({ done: ['Registro', 'Presupuesto', 'Configuración', 'Cambios', 'Impuestos'], triggers: 4, config: 'hoja' });
    if (b.action === 'adminSetBackupCc') {
      var em2 = String(b.email || '').trim();
      if (em2 && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(em2)) return bad('Correo no válido');
      mock.backupCc = em2; return ok({ backupCc: em2 });
    }
    if (b.action === 'adminControl') {
      var hc = { rows: rows.length, expected: 1, found: 1, missing: [] };
      mock.control = { backup: 'OK', detail: 'Todo correcto', at: stamp(), health: hc };
      return ok({ result: { backup: 'OK (copia ' + stamp() + ')', health: hc, alert: '' } });
    }
    return ok({});
  }

  /* ---------- arranque ---------- */
  /* v41: acceso con correo + código; la clave solo como emergencia */
  function lgErr(m) { $('loginError').textContent = m; $('loginError').hidden = !m; }
  function lgStep(code) { $('lgEmailBox').hidden = !!code; $('lgCodeBox').hidden = !code; if (code) setTimeout(function () { $('lgCode').focus(); }, 50); }
  function startSession(res, remember) {
    state.sinfo = { email: res.email, via: res.via, expires: res.expires, remember: !!remember };
    try { (remember ? localStorage : sessionStorage).setItem('ga.si', JSON.stringify(state.sinfo)); } catch (e) {}
    return login(res.session, remember, false);
  }
  function sendCode() {
    var em = $('lgEmail').value.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) { lgErr('Escribe tu correo.'); return; }
    lgErr(''); busy(true, 'Enviando el código…');
    api({ action: 'adminCodeRequest', email: em }).then(function (res) {
      busy(false);
      if (!res || !res.ok) { lgErr(srvErr(res, 'No se pudo enviar el código')); return; }
      state.lgEmail = em; try { localStorage.setItem('ga.em', em); } catch (e) {}
      $('lgSent').textContent = res.message || 'Te hemos enviado un código.'; lgStep(true);
    });
  }
  function codeLogin() {
    var c = $('lgCode').value.replace(/\D/g, '');
    if (c.length !== 6) { lgErr('El código tiene 6 cifras.'); return; }
    lgErr(''); busy(true, 'Comprobando…');
    var rem = $('remember').checked;
    api({ action: 'adminCodeLogin', email: state.lgEmail, code: c, remember: rem }).then(function (res) {
      busy(false);
      if (!res || !res.ok) { lgErr((res && res.error) || 'No se pudo entrar'); $('lgCode').select(); return; }
      startSession(res, rem);
    });
  }
  function keyLogin() {
    var k = $('key').value.trim(); if (!k) { lgErr('Escribe la clave de emergencia.'); return; }
    lgErr(''); busy(true, 'Comprobando…');
    api({ action: 'adminKeyLogin', key: k }).then(function (res) {
      busy(false); $('key').value = '';
      if (!res || !res.ok) { lgErr((res && res.error) || 'No se pudo entrar'); return; }
      startSession(res, false);
    });
  }
  $('lgSend').addEventListener('click', sendCode);
  $('lgEmail').addEventListener('keydown', function (e) { if (e.key === 'Enter') sendCode(); });
  $('loginBtn').addEventListener('click', codeLogin);
  $('lgCode').addEventListener('input', function () { var v = $('lgCode').value.replace(/\D/g, '').slice(0, 6); if (v !== $('lgCode').value) $('lgCode').value = v; if (v.length === 6) codeLogin(); });
  $('lgCode').addEventListener('keydown', function (e) { if (e.key === 'Enter') codeLogin(); });
  $('lgResend').addEventListener('click', function () { $('lgEmail').value = state.lgEmail; sendCode(); });
  $('lgChange').addEventListener('click', function () { lgErr(''); $('lgCode').value = ''; lgStep(false); $('lgEmail').focus(); });
  $('keyBtn').addEventListener('click', keyLogin);
  $('key').addEventListener('keydown', function (e) { if (e.key === 'Enter') keyLogin(); });
  try { $('lgEmail').value = localStorage.getItem('ga.em') || ''; } catch (e) {}
  $('logout').addEventListener('click', function () { logout(''); });
  Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (b) { b.addEventListener('click', function () { selectTab(b.dataset.tab); }); });
  /* Las claves que guardaban las versiones anteriores se borran: ahora solo se guarda un testigo de sesión que caduca. */
  try { sessionStorage.removeItem('ga.k'); localStorage.removeItem('ga.k'); } catch (e) {}
  var saved = '', savedLocal = false; try { saved = sessionStorage.getItem('ga.s') || ''; if (!saved) { saved = localStorage.getItem('ga.s') || ''; savedLocal = !!saved; } state.sinfo = JSON.parse(sessionStorage.getItem('ga.si') || localStorage.getItem('ga.si') || 'null'); } catch (e) {}
  if (MOCK) { state.sinfo = { email: 'demo@ejemplo.es', via: 'codigo', expires: '' }; login('demo', false, true); } else if (saved) { var rep0 = savedRep(savedLocal); if (rep0) openSaved(saved, rep0); else login(saved, savedLocal, true); } else dropRep();
  /* v47: el panel nuevo (panel.html) reutiliza este archivo y necesita leer el estado y algunas funciones. */
  window.ADMIN = { nuevaFactura: nuevaFactura, nuevaFacturaEmitida: nuevaFacturaEmitida, v48: v48, state: state, selectTab: selectTab, reload: reload, refreshBg: refreshBg, budgetDev: budgetDev, readyOf: readyOf, docPending: docPending, loadDoc: loadDoc, curQuarter: curQuarter, fmt: fmt, esc: esc, plural: plural, daysText: daysText, normKey: normKey, r2: r2, logout: logout };
})();
