/* Panel de administración (v47; v48: «Facturar»): capa visual sobre admin.js. Dibuja el Inicio (cifras, pendientes de atender,
   presupuesto y plazos) a partir de los datos que admin.js ya tiene en window.ADMIN.state.rep, y maneja el menú lateral. */
(function () {
  'use strict';
  var A = window.ADMIN; if (!A) return;
  var $ = function (id) { return document.getElementById(id); };
  var esc = A.esc, fmt = A.fmt, plural = A.plural;
  var TABS = ['pan', 'rev', 'bj', 'liq', 'his', 'imp', 'mas', 'doc', 'fac', 'car'];
  var docPedido = false, inicioMostrado = false;
  var MOCK = /[?&]mock=1/.test(location.search);

  /* ---------- menú ---------- */
  /* v52: «Hoy» es la única portada: arriba lo que hay que hacer (tab-ini) y debajo el detalle de cuadre y presupuesto (tab-pan, lo dibuja admin.js). */
  function mostrarInicio() { A.selectTab('pan'); }
  function irA(t) {
    if (t === 'tar') { carIr = 'tar'; A.selectTab('car'); return; }
    var m = /^cq:(.+)$/.exec(t); if (!m) { A.selectTab(t); return; }
    mostrarInicio();
    var d = $('tab-pan').querySelector('.cqr[data-k="' + m[1] + '"]') || $('tab-pan').querySelector('.cq'); if (!d) return;
    if (d.tagName === 'DETAILS' && !d.dataset.empty) d.open = true;
    d.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
  if (navigator.serviceWorker) navigator.serviceWorker.addEventListener('message', function (e) { if (e.data === 'tareas' && carSt && inicioMostrado) irA('tar'); }); // al tocar un aviso
  function menuMovil(on) { document.querySelector('.lateral').classList.toggle('abierto', !!on); $('btnMenu').setAttribute('aria-expanded', on ? 'true' : 'false'); }
  document.addEventListener('admin:tab', function (e) {
    var hoy = e.detail === 'pan', b = document.querySelector('.lateral .tab[data-tab="' + e.detail + '"]');
    $('tab-ini').hidden = !hoy; $('menuInicio').classList.toggle('activa', hoy); menuMovil(false);
    $('btnMenu').classList.toggle('activa', !!(b && b.classList.contains('resto')));
    if (hoy) dibujarInicio();
    if (e.detail === 'car') abrirCarreras();
  });
  $('btnMenu').addEventListener('click', function () { menuMovil(!document.querySelector('.lateral').classList.contains('abierto')); });
  document.addEventListener('click', function (e) { if (!e.target.closest('.lateral')) menuMovil(false); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') menuMovil(false); });
  $('menuInicio').addEventListener('click', function (e) { e.preventDefault(); mostrarInicio(); });
  document.querySelector('.logo-lat').addEventListener('click', function (e) { e.preventDefault(); mostrarInicio(); });
  $('btnRecargar').addEventListener('click', function () { A.refreshBg({ full: true, msg: 'Datos actualizados' }); });
  $('btnCampana').addEventListener('click', mostrarInicio);

  /* Las insignias: admin.js escribe «(4)» en #nRev, #nBj y #nDoc; aquí se copia la cifra a la insignia roja. */
  function insignias() {
    Array.prototype.forEach.call(document.querySelectorAll('.insignia[data-de]'), function (s) {
      var src = $(s.dataset.de), n = src ? (src.textContent.match(/\d+/) || [''])[0] : '';
      s.textContent = n;
    });
  }
  try {
    var obs = new MutationObserver(insignias);
    ['nRev', 'nBj', 'nDoc'].forEach(function (id) { obs.observe($(id), { childList: true, characterData: true, subtree: true }); });
  } catch (e) {}

  /* ---------- v58: Carreras y ranking UCI ----------
     El mismo archivo que usa la app de los corredores (carreras.js); aquí ve todo y pide los datos con la sesión de administración. */
  var car = null, carP = null, carSt = { team: null }, carMem = {}, carIr = '', tareas = null;
  /* v60: en «Hoy» salen las tareas de carrera vencidas o de los próximos 7 días (hace falta el servidor v60) */
  function pideTareas() { if (!MOCK && !(Number(A.state.rep && A.state.rep.version) >= 60)) return; A.api({ action: 'adminRaces', what: 'tasks' }).then(function (r) { if (r && r.ok) { tareas = (r.tasks || []).map(function (t) { t.rn = (r.names || {})[t.race] || ''; return t; }); if (!$('tab-ini').hidden) dibujarInicio(true); } }).catch(function () {}); }
  function abrirCarreras() {
    if (!carSt.team) carSt.team = { name: 'Administración', rider: true, t: String(Date.now()) };
    var ir = carIr; carIr = ''; if (car) return car.open(ir);
    $('carBody').innerHTML = '<p class="empty">Cargando las carreras…</p>';
    carP = carP || new Promise(function (ok, mal) {
      var l = document.createElement('link'), s = document.createElement('script'), s2 = document.createElement('script'), n = 3, ya = function () { if (!--n) ok(); };
      l.rel = 'stylesheet'; l.href = 'carreras.css?v=60'; s.src = 'carreras.js?v=60'; s2.src = 'tareas.js?v=60'; l.onload = s.onload = s2.onload = ya; l.onerror = s.onerror = s2.onerror = mal;
      document.head.insertBefore(l, document.querySelector('link[href^="panel.css"]')); document.head.appendChild(s2); document.head.appendChild(s); // antes de panel.css, para que mande el panel
    });
    carP.then(function () {
      car = car || window.CARRERAS({ $: $, esc: esc, admin: true, state: carSt, show: function () {}, todayISO: A.today, dmy: A.dmy, toast: A.toast,
        api: function (b) { var q = Object.assign({}, b); q.what = b.action; q.action = 'adminRaces'; return A.api(q); },
        cacheGet: function (k) { return carMem[k] || null; }, cacheSet: function (k, v) { carMem[k] = v; } });
      if (carSt.team && !$('tab-car').hidden) car.open(ir);
    }, function () { carP = null; $('carBody').innerHTML = '<p class="empty">No se pudo cargar. Vuelve a entrar en el apartado.</p>'; });
  }

  /* ---------- cabecera ---------- */
  function cabecera() {
    var si = A.state.sinfo || {}, em = si.email || '';
    $('avatar').textContent = (em.charAt(0) || '?').toUpperCase();
    $('quienNombre').textContent = em;
    $('version').textContent = 'Gastos SCOTT-ISB · v' + ((A.state.rep && A.state.rep.version) || '') + (MOCK ? ' · demostración' : '');
  }

  /* ---------- Inicio ---------- */
  function saludo() { var h = new Date().getHours(); return h < 13 ? 'Buenos días' : (h < 21 ? 'Buenas tardes' : 'Buenas noches'); }
  function fechaLarga() {
    var d = new Date(), D = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'], M = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
    var s = D[d.getDay()] + ' ' + d.getDate() + ' de ' + M[d.getMonth()] + ' de ' + d.getFullYear();
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  function ico(n) { return '<svg class="ico"><use href="#i-' + n + '"/></svg>'; }
  function kpi(go, cifra, etiqueta, peq, color, icono) { // v57: una línea por dato (icono, qué es, cifra a la derecha)
    return '<button type="button" class="dato" data-ir="' + go + '"><span class="icono-circulo ' + (color === 'marca' ? '' : color) + '">' + ico(icono) + '</span><span class="txt"><b>' + esc(etiqueta) + '</b>'
      + (peq ? '<small>' + esc(peq) + '</small>' : '') + '</span><span class="cifra">' + cifra + '</span></button>';
  }
  function fila(color, icono, titulo, sub, cuando, botones) {
    return '<li><span class="icono-circulo ' + color + '">' + ico(icono) + '</span><div class="que"><strong>' + esc(titulo) + '</strong>' + (sub ? esc(sub) : '') + (cuando ? '<span class="peq">' + esc(cuando) + '</span>' : '') + '</div><div class="acciones">'
      + botones.map(function (b) { return '<button type="button" class="btn mini' + (b.lleno ? ' lleno' : ' blanco') + '" data-ir="' + b.ir + '">' + (b.icono ? ico(b.icono) : '') + esc(b.texto) + '</button>'; }).join('') + '</div></li>';
  }
  function bonito(t) {
    var MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
    return String(t == null ? '' : t).replace(/(\d{4})-(\d{2})-(\d{2})/g, '$3/$2/$1').replace(/(\d{4})-(\d{2})(?![\d\/])/g, function (m, y, mo) { return MES[Number(mo) - 1] + ' de ' + y; });
  }

  function dibujarInicio(sinPedir) {
    if (!sinPedir) pideTareas();
    var r = A.state.rep, box = $('tab-ini'); if (!r || !box) return;
    var rev = (r.porRevisar || []), revTot = rev.reduce(function (a, x) { return a + (Number(x.amount) || 0); }, 0);
    var inc = 0, pend = 0, listos = [], pendTot = 0;
    (r.pending || []).forEach(function (p) { pend += Number(p.total) || 0; var v = A.readyOf(p); if (v > 0) { listos.push({ n: p.person, v: v }); pendTot += v; } (p.items || []).forEach(function (i) { if (i.review === 'Incidencia') inc++; }); });
    var bj = r.inbox && typeof r.inbox.pending === 'number' ? r.inbox.pending : null;
    var pr = r.presupuesto || {}, prev = Number(pr.totalPrevisto) || 0, real = (pr.items || []).reduce(function (a, x) { return a + (Number(x.real) || 0); }, 0), pc = prev > 0 ? Math.round(real / prev * 100) : null;
    var C = r.cuadre || {}, cq = (C.ok && Array.isArray(C.items) ? C.items.slice() : []), dev = A.budgetDev(); if (dev) cq.push(dev);
    var cqMal = cq.filter(function (x) { return x.st !== 'ok'; });
    var doc = A.state.doc, docPend = doc ? (doc.people || []).filter(function (p) { return A.docPending(p) > 0; }) : null, club = doc ? (doc.pendingClub || []) : [];
    if (!doc && !docPedido) { docPedido = true; try { A.loadDoc(); } catch (e) {} }
    var q = r.ivaByQuarter || [], gasto = q.reduce(function (a, x) { return a + (Number(x.total) || 0); }, 0), nDocs = q.reduce(function (a, x) { return a + (Number(x.docs) || 0); }, 0);
    var dl = (Array.isArray(r.deadlines) && r.deadlines.length ? r.deadlines : (r.nextDeadline && r.nextDeadline.title ? [r.nextDeadline] : [])).slice().sort(function (a, b) { return (Number(a.days) || 0) - (Number(b.days) || 0); });

    /* cifras: solo las que no son tareas (las tareas van en la lista) */
    var k = '', fa = r.facturacion, imps = r.impuestos || [], cqT = A.curQuarter(), tr = imps.filter(function (x) { return x.quarter === cqT; })[0];
    var c = r.control || {}, h = c.health || c, miss = Array.isArray(h.missing) ? h.missing.length : (Number(h.missing) || 0), hayCtl = !!(c.backup || c.at), bien = hayCtl && miss === 0 && /^OK/.test(String(c.backup || ''));
    var ppto = pc == null ? '' : '<button type="button" class="hglass" data-ir="cq:presupuesto"><span>Presupuesto consumido</span><b>' + pc + ' %</b><span class="hbar" aria-hidden="true"><i style="width:' + Math.max(0, Math.min(100, pc)) + '%"></i></span><span>' + fmt(real) + ' € de ' + fmt(prev) + ' €</span></button>';
    k += kpi('his', fmt(gasto) + '<small>€</small>', 'Gastado con IVA', plural(nDocs, 'gasto registrado', 'gastos registrados'), 'marca', 'tabla');
    k += kpi('liq', fmt(pendTot) + '<small>€</small>', 'Listo para liquidar', listos.length ? plural(listos.length, 'persona', 'personas') + ' · ' + fmt(pend) + ' € pendientes en total' : (pend ? fmt(pend) + ' € pendientes, sin revisar' : 'nada pendiente'), listos.length ? 'ok' : 'neutro', 'euro');
    if (fa && A.v48()) k += kpi('fac', fmt(fa.totalSinCobrar) + '<small>€</small>', 'Facturado sin cobrar', plural(Number(fa.emitidasSinCobrar) || 0, 'factura', 'facturas') + (fa.nextNumber ? ' · próxima ' + fa.nextNumber : ''), Number(fa.emitidasSinCobrar) ? 'aviso' : 'ok', 'facturar');
    if (tr) k += kpi('imp', fmt(Number(tr.ivaToPay) > 0 ? tr.ivaToPay : tr.carryOut) + '<small>€</small>', 'IVA ' + cqT + (Number(tr.ivaToPay) > 0 ? ' a ingresar' : ' a compensar'), tr.closed ? 'trimestre cerrado' : 'con lo registrado hasta hoy', Number(tr.ivaToPay) > 0 ? 'aviso' : 'ok', 'factura');
    k += kpi('mas', hayCtl ? (bien ? 'Correcto' : 'Revisar') : 'Sin datos', 'Copia y control', c.at ? 'último: ' + bonito(c.at) : '', hayCtl ? (bien ? 'ok' : 'error') : 'neutro', 'check');

    /* pendientes de atender */
    var P = [], avisos = (r.warnings || []).map(function (w) { return typeof w === 'string' ? { t: w, s: '' } : { t: w.title || w.text || '', s: w.title ? (w.text || w.sub || '') : (w.sub || '') }; });
    var viejos = rev.length ? avisos.filter(function (w) { return /días sin revisar/.test(w.t); }).map(function (w) { return w.t; })[0] || '' : ''; /* va dentro de «esperan revisión», no como otra tarea */
    if (rev.length) P.push({ o: 1, h: fila('aviso', 'check', plural(rev.length, 'gasto espera', 'gastos esperan') + ' revisión', fmt(revTot) + ' € en total.' + (viejos ? ' ' + viejos : ''), '', [{ ir: 'rev', texto: 'Revisar', lleno: true }]) });
    if (inc) P.push({ o: 0, h: fila('error', 'aviso', plural(inc, 'gasto con incidencia', 'gastos con incidencia'), 'La persona tiene que corregirlos o aportar el justificante.', '', [{ ir: 'rev', texto: 'Ver' }]) });
    if (bj) P.push({ o: 1, h: fila('aviso', 'bandeja', plural(bj, 'documento en la bandeja', 'documentos en la bandeja'), 'Facturas llegadas por correo o subidas que aún no se han registrado.', '', [{ ir: 'bj', texto: 'Registrar', lleno: true }]) });
    cqMal.forEach(function (x) { P.push({ o: x.st === 'bad' ? 0 : 1, h: fila(x.st === 'bad' ? 'error' : 'aviso', x.k === 'presupuesto' ? 'porcentaje' : (x.k === 'patrocinadores' || x.k === 'emitidas' || x.k === 'atrasados' ? 'factura' : 'banco'), x.title, bonito(x.sub || ''), '', [{ ir: 'cq:' + x.k, texto: 'Ver' }]) }); });
    if (club.length) P.push({ o: 1, h: fila('aviso', 'firmar', plural(club.length, 'documento espera', 'documentos esperan') + ' la firma del club', club.slice(0, 3).map(function (c) { return c.person + ' · ' + c.title; }).join(' · '), '', [{ ir: 'doc', texto: 'Firmar', icono: 'firmar', lleno: true }]) });
    if (docPend && docPend.length) P.push({ o: 2, h: fila('aviso', 'documentos', plural(docPend.length, 'persona con documentos pendientes', 'personas con documentos pendientes'), docPend.slice().sort(function (x, y) { return A.docPending(y) - A.docPending(x); }).map(function (p) { return p.name.split(' ').slice(0, 2).join(' ') + ' (' + A.docPending(p) + ')'; }).join(', '), '', [{ ir: 'doc', texto: 'Ver' }]) });
    if (fa && A.v48() && Number(fa.borradores)) P.push({ o: 3, h: fila('neutro', 'facturar', plural(Number(fa.borradores), 'borrador de factura sin emitir', 'borradores de factura sin emitir'), 'No tienen número ni cuentan para el IVA hasta que se emiten.', '', [{ ir: 'fac', texto: 'Facturar' }]) });
    listos.forEach(function (l) { P.push({ o: 3, h: fila('ok', 'euro', l.n + ': ' + fmt(l.v) + ' € listos para liquidar', 'Gastos ya revisados. Liquidar solo anota el pago; el dinero se mueve desde el banco.', '', [{ ir: 'liq', texto: 'Liquidar' }]) }); });
    dl.forEach(function (d) { var n = Number(d.days); if (isNaN(n) || n > 20) return; P.push({ o: n < 0 ? 0 : (n <= 7 ? 1 : 3), h: fila(n < 0 ? 'error' : (n <= 7 ? 'aviso' : 'azul'), 'calendario', d.title, d.note || '', bonito(d.date) + ' · ' + A.daysText(n), [{ ir: 'imp', texto: 'Impuestos' }]) }); });
    avisos.filter(function (w) { return w.t && w.t !== viejos; }).slice(0, 5).forEach(function (w) { var ir = /sin revisar/i.test(w.t) ? 'rev' : (/\bIVA\b|IRPF|trimestre|modelo \d/i.test(w.t) ? 'imp' : 'mas'); P.push({ o: 1, h: fila('aviso', 'aviso', w.t, w.s, '', [{ ir: ir, texto: 'Ver' }]) }); });
    var hoyT = A.today(), quedan = function (f) { return Math.round((new Date(f + 'T12:00:00') - new Date(hoyT + 'T12:00:00')) / 86400000); };
    var tq = (tareas || []).filter(function (t) { return !t.done && t.due && quedan(t.due) <= 7; }).sort(function (a, b) { return a.due < b.due ? -1 : 1; });
    if (tq.length) { var tv = tq.filter(function (t) { return t.due < hoyT; }).length; P.push({ o: tv ? 0 : 1, h: fila(tv ? 'error' : 'aviso', 'carreras', plural(tq.length, 'tarea del equipo', 'tareas del equipo') + (tv ? ', ' + plural(tv, 'vencida', 'vencidas') : ' para estos 7 días'), tq.slice(0, 3).map(function (t) { return t.t + (t.rn ? ', ' + t.rn : '') + ' (' + (t.who.join(', ') || 'sin asignar') + ')'; }).join(' · ') + (tq.length > 3 ? ' y ' + (tq.length - 3) + ' más' : ''), '', [{ ir: 'tar', texto: 'Ver' }]) }); }
    if (hayCtl && !bien) P.push({ o: 0, h: fila('error', 'aviso', 'La copia o el control de anoche no han salido bien', String(c.detail || c.backup || ''), '', [{ ir: 'mas', texto: 'Ver' }]) });
    P.sort(function (a, b) { return a.o - b.o; });
    $('insTotal').textContent = P.length ? String(P.length) : ''; $('insCampana').textContent = P.length ? String(P.length) : '';
    function grupo(t, l) { return l.length ? '<h3 class="grupo-pend">' + t + ' <span>' + l.length + '</span></h3><ul class="pendientes">' + l.map(function (x) { return x.h; }).join('') + '</ul>' : ''; }
    var lista = P.length ? grupo('Primero', P.filter(function (x) { return x.o <= 1; })) + grupo('Cuando puedas', P.filter(function (x) { return x.o > 1; })) : '<div class="vacio"><span class="icono-circulo ok">' + ico('check') + '</span>No hay nada pendiente de atender. Todo al día.</div>';

    /* plazos */
    var plazos = dl.length ? '<ul class="lista-simple">' + dl.slice(0, 6).map(function (d) { var n = Number(d.days), cl = n < 0 ? 'error' : (n <= 7 ? 'aviso' : ''); return '<li><span class="izq"><span class="punto ' + (n < 0 ? 'error' : (n <= 7 ? 'aviso' : 'ok')) + '"></span>' + esc(d.title) + '<small>' + esc(bonito(d.date)) + (d.note ? ' · ' + esc(d.note) : '') + '</small></span><b class="' + cl + '">' + esc(A.daysText(n)) + '</b></li>'; }).join('') + '</ul>' : '<p class="muted small" style="margin:0">Sin plazos próximos.</p>';

    var urg = P.filter(function (x) { return x.o <= 1; }).length;
    box.innerHTML = '<div class="cab-vista portada"><div class="resumen"><h1 class="hl">' + saludo() + ' · ' + fechaLarga() + '</h1><p class="hn">' + (P.length || 'Todo al día') + (P.length ? '<small> ' + (P.length === 1 ? 'asunto pendiente' : 'asuntos pendientes') + '</small>' : '') + '</p>' + (P.length ? '<p class="hl">' + (urg ? urg + ' para atender primero' : 'Ninguno urgente') + '</p>' : '') + '</div>' + ppto
      + '<div class="acciones"><button type="button" class="btn medio blanco" id="btnExtracto">' + ico('subir') + 'Subir extracto</button><button type="button" class="btn medio blanco" id="btnNuevaFactura">' + ico('factura') + 'Factura recibida</button>' + (A.v48() ? '<button type="button" class="btn medio blanco" id="btnFacturaPat">' + ico('facturar') + 'Factura a patrocinador</button>' : '') + '</div></div>'
      + '<div class="inicio-rejilla"><div class="tarjeta" id="listaPendientes"><div class="cab-tarjeta"><h2>Qué hay que hacer</h2></div>' + lista + '</div>'
      + '<div class="columna"><div class="tarjeta datos"><div class="cab-tarjeta"><h2>Cuentas</h2></div>' + k + '</div>'
      + '<div class="tarjeta"><div class="cab-tarjeta"><h2>Próximos plazos</h2><button type="button" class="enlace-ver" data-ir="imp">Impuestos</button></div>' + plazos + '</div></div></div>';
    var ext = $('btnExtracto'); ext.addEventListener('click', function () { var u = $('cqUp'); if (u) u.click(); });
    Array.prototype.forEach.call(box.querySelectorAll('[data-ir]'), function (b) { b.addEventListener('click', function () { irA(b.dataset.ir); }); });
    var nfb = $('btnNuevaFactura'); if (nfb) nfb.addEventListener('click', function () { A.nuevaFactura(); });
    var nfp = $('btnFacturaPat'); if (nfp) nfp.addEventListener('click', function () { A.nuevaFacturaEmitida(); });
    insignias();
  }

  function alLlegarDatos() {
    cabecera(); insignias();
    /* v48: #facturar en la dirección abre directamente ese apartado (enlace directo y pruebas) */
    if (!inicioMostrado) { inicioMostrado = true; if (/[?&]tareas/.test(location.search)) { try { history.replaceState(null, '', location.pathname); } catch (e) {} irA('tar'); } else if (/^#facturar$/.test(location.hash) && A.v48()) irA('fac'); else if (A.state.tab === 'pan') mostrarInicio(); } else if (!$('tab-ini').hidden) dibujarInicio();
  }
  document.addEventListener('admin:data', alLlegarDatos);
  /* si los datos llegaron antes de cargar este archivo (sesión recordada o demo), se dibuja ya */
  if (A.state.rep) alLlegarDatos();
  /* al salir, la próxima entrada vuelve a empezar por el Inicio */
  document.addEventListener('admin:salida', function () { inicioMostrado = false; docPedido = false; $('tab-ini').innerHTML = ''; $('tab-pan').innerHTML = ''; carSt.team = null; carMem = {}; tareas = null; if (car) car.reset(); else $('carBody').innerHTML = ''; }); // también al cerrarse sola por inactividad o caducidad
})();
