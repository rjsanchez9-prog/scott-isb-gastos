/* Panel de administración (v47; v48: «Facturar»): capa visual sobre admin.js. Dibuja el Inicio (cifras, pendientes de atender,
   presupuesto y plazos) a partir de los datos que admin.js ya tiene en window.ADMIN.state.rep, y maneja el menú lateral. */
(function () {
  'use strict';
  var A = window.ADMIN; if (!A) return;
  var $ = function (id) { return document.getElementById(id); };
  var esc = A.esc, fmt = A.fmt, plural = A.plural;
  var TABS = ['pan', 'rev', 'bj', 'liq', 'his', 'imp', 'mas', 'doc', 'fac'];
  var docPedido = false, inicioMostrado = false;
  var MOCK = /[?&]mock=1/.test(location.search);

  /* ---------- menú ---------- */
  function mostrarInicio() {
    TABS.forEach(function (t) { var el = $('tab-' + t); if (el) el.hidden = true; });
    $('tab-ini').hidden = false;
    Array.prototype.forEach.call(document.querySelectorAll('.lateral .tab'), function (b) { b.classList.remove('active'); });
    $('menuInicio').classList.add('activa');
    window.scrollTo(0, 0);
    dibujarInicio();
  }
  function irA(t) { A.selectTab(t); }
  document.addEventListener('admin:tab', function () { $('tab-ini').hidden = true; $('menuInicio').classList.remove('activa'); });
  $('menuInicio').addEventListener('click', function (e) { e.preventDefault(); mostrarInicio(); });
  document.querySelector('.logo-lat').addEventListener('click', function (e) { e.preventDefault(); mostrarInicio(); });
  $('btnRecargar').addEventListener('click', function () { A.refreshBg({ full: true, msg: 'Datos actualizados' }); });
  $('btnCampana').addEventListener('click', function () { mostrarInicio(); var l = $('listaPendientes'); if (l) l.scrollIntoView({ block: 'start', behavior: 'smooth' }); });
  if (MOCK) { var el = $('enlaceClasico'); if (el) el.href = 'admin.html?mock=1'; }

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
  function kpi(go, cifra, etiqueta, peq, color, icono, barra) {
    return '<button type="button" class="kpi-tarjeta c-' + color + '" data-ir="' + go + '"><span class="icono-circulo ' + (color === 'marca' ? '' : color) + '">' + ico(icono) + '</span><span class="txt"><span class="cifra">' + cifra + '</span><span class="etiqueta">' + esc(etiqueta) + '</span>'
      + (peq ? '<span class="peq">' + esc(peq) + '</span>' : '') + (barra != null ? '<span class="kbar" aria-hidden="true"><i style="width:' + Math.max(0, Math.min(100, barra)) + '%"></i></span>' : '') + '</span></button>';
  }
  function fila(color, icono, titulo, sub, cuando, botones) {
    return '<li><span class="icono-circulo ' + color + '">' + ico(icono) + '</span><div class="que"><strong>' + esc(titulo) + '</strong>' + (sub ? esc(sub) : '') + (cuando ? '<span class="peq">' + esc(cuando) + '</span>' : '') + '</div><div class="acciones">'
      + botones.map(function (b) { return '<button type="button" class="btn mini' + (b.lleno ? ' lleno' : ' blanco') + '" data-ir="' + b.ir + '">' + (b.icono ? ico(b.icono) : '') + esc(b.texto) + '</button>'; }).join('') + '</div></li>';
  }
  function bonito(t) {
    var MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
    return String(t == null ? '' : t).replace(/(\d{4})-(\d{2})-(\d{2})/g, '$3/$2/$1').replace(/(\d{4})-(\d{2})(?![\d\/])/g, function (m, y, mo) { return MES[Number(mo) - 1] + ' de ' + y; });
  }

  function dibujarInicio() {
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

    /* cifras */
    var k = '';
    k += kpi('rev', String(rev.length), 'Gastos por revisar', rev.length ? fmt(revTot) + ' €' : 'todo revisado', rev.length ? 'aviso' : 'ok', 'check');
    if (bj != null) k += kpi('bj', String(bj), 'En la bandeja', bj ? 'facturas por registrar' : 'bandeja vacía', bj ? 'aviso' : 'ok', 'bandeja');
    k += kpi('doc', docPend ? String(docPend.length) : '…', 'Personas con documentos pendientes', docPend ? (docPend.length ? 'falta algo obligatorio' : 'todos al día') : 'cargando…', docPend ? (docPend.length ? 'error' : 'ok') : 'neutro', 'documentos');
    k += kpi('pan', String(cqMal.length), 'Cosas que no cuadran', cqMal.length ? 'banco, presupuesto o cobros' : 'todo cuadrado', cqMal.length ? (cqMal.some(function (x) { return x.st === 'bad'; }) ? 'error' : 'aviso') : 'ok', 'banco');
    var fa = r.facturacion; /* v48 */
    if (fa && A.v48()) k += kpi('fac', String(Number(fa.emitidasSinCobrar) || 0), 'Facturación · sin cobrar', fmt(fa.totalSinCobrar) + ' € pendientes' + (Number(fa.borradores) ? ' · ' + plural(Number(fa.borradores), 'borrador', 'borradores') : '') + (fa.nextNumber ? ' · próxima ' + fa.nextNumber : ''), Number(fa.emitidasSinCobrar) ? 'aviso' : 'ok', 'facturar');
    if (pc != null) k += kpi('pan', pc + '<small>%</small>', 'Presupuesto consumido', fmt(real) + ' € de ' + fmt(prev) + ' €', pc > 100 ? 'error' : (pc > 85 ? 'aviso' : 'marca'), 'porcentaje', pc);
    k += kpi('liq', fmt(pendTot) + '<small>€</small>', 'Listo para liquidar', listos.length ? plural(listos.length, 'persona', 'personas') + ' · ' + fmt(pend) + ' € pendientes en total' : (pend ? fmt(pend) + ' € pendientes, sin revisar' : 'nada pendiente'), listos.length ? 'ok' : 'neutro', 'euro');

    /* pendientes de atender */
    var P = [];
    if (rev.length) P.push({ o: 1, h: fila('aviso', 'check', plural(rev.length, 'gasto espera', 'gastos esperan') + ' revisión', fmt(revTot) + ' € en total.', '', [{ ir: 'rev', texto: 'Revisar', lleno: true }]) });
    if (inc) P.push({ o: 0, h: fila('error', 'aviso', plural(inc, 'gasto con incidencia', 'gastos con incidencia'), 'La persona tiene que corregirlos o aportar el justificante.', '', [{ ir: 'rev', texto: 'Ver' }]) });
    if (bj) P.push({ o: 1, h: fila('aviso', 'bandeja', plural(bj, 'documento en la bandeja', 'documentos en la bandeja'), 'Facturas llegadas por correo o subidas que aún no se han registrado.', '', [{ ir: 'bj', texto: 'Registrar', lleno: true }]) });
    cqMal.forEach(function (x) { P.push({ o: x.st === 'bad' ? 0 : 1, h: fila(x.st === 'bad' ? 'error' : 'aviso', x.k === 'presupuesto' ? 'porcentaje' : (x.k === 'patrocinadores' || x.k === 'emitidas' || x.k === 'atrasados' ? 'factura' : 'banco'), x.title, bonito(x.sub || ''), '', [{ ir: 'pan', texto: 'Ver detalle' }]) }); });
    if (club.length) P.push({ o: 1, h: fila('aviso', 'firmar', plural(club.length, 'documento espera', 'documentos esperan') + ' la firma del club', club.slice(0, 3).map(function (c) { return c.person + ' · ' + c.title; }).join(' · '), '', [{ ir: 'doc', texto: 'Firmar', icono: 'firmar', lleno: true }]) });
    if (docPend) docPend.slice(0, 6).forEach(function (p) { var n = A.docPending(p); P.push({ o: 2, h: fila('error', 'documentos', p.name, 'Le ' + (n === 1 ? 'falta 1 documento obligatorio' : 'faltan ' + n + ' documentos obligatorios') + (p.role === 'corredor' ? ' (corredor).' : ' (staff).'), '', [{ ir: 'doc', texto: 'Ver' }]) }); });
    if (docPend && docPend.length > 6) P.push({ o: 2, h: fila('neutro', 'documentos', '… y ' + (docPend.length - 6) + ' personas más con documentos pendientes', '', '', [{ ir: 'doc', texto: 'Documentación' }]) });
    if (fa && A.v48() && Number(fa.borradores)) P.push({ o: 3, h: fila('neutro', 'facturar', plural(Number(fa.borradores), 'borrador de factura sin emitir', 'borradores de factura sin emitir'), 'No tienen número ni cuentan para el IVA hasta que se emiten.', '', [{ ir: 'fac', texto: 'Facturar' }]) });
    listos.forEach(function (l) { P.push({ o: 3, h: fila('ok', 'euro', l.n + ': ' + fmt(l.v) + ' € listos para liquidar', 'Gastos ya revisados. Liquidar solo anota el pago; el dinero se mueve desde el banco.', '', [{ ir: 'liq', texto: 'Liquidar' }]) }); });
    dl.forEach(function (d) { var n = Number(d.days); if (isNaN(n) || n > 20) return; P.push({ o: n < 0 ? 0 : (n <= 7 ? 1 : 3), h: fila(n < 0 ? 'error' : (n <= 7 ? 'aviso' : 'azul'), 'calendario', d.title, d.note || '', bonito(d.date) + ' · ' + A.daysText(n), [{ ir: 'imp', texto: 'Impuestos' }]) }); });
    (r.warnings || []).slice(0, 5).forEach(function (w) { P.push({ o: 1, h: fila('aviso', 'aviso', typeof w === 'string' ? w : (w.title || w.text || ''), typeof w === 'string' ? '' : (w.text || w.sub || ''), '', [{ ir: 'mas', texto: 'Más' }]) }); });
    P.sort(function (a, b) { return a.o - b.o; });
    $('insTotal').textContent = P.length ? String(P.length) : ''; $('insCampana').textContent = P.length ? String(P.length) : '';
    var lista = P.length ? '<ul class="pendientes">' + P.map(function (x) { return x.h; }).join('') + '</ul>' : '<div class="vacio"><span class="icono-circulo ok">' + ico('check') + '</span>No hay nada pendiente de atender. Todo al día.</div>';

    /* presupuesto por partida (las más consumidas) */
    var partidas = '';
    if (pr.ok && Array.isArray(pr.items) && pr.items.length) {
      var realK = {}; (r.byEvent || []).forEach(function (e) { var kk = A.normKey(e.partida); realK[kk] = A.r2((realK[kk] || 0) + (Number(e.total) || 0)); });
      var its = pr.items.map(function (it) { var pv = Number(it.previsto) || 0, kk = A.normKey(it.partida), rv = realK[kk] != null ? realK[kk] : (Number(it.real) || 0); return { p: it.partida, pv: pv, rv: rv, pc: pv > 0 ? Math.round(rv / pv * 100) : null }; })
        .filter(function (x) { return x.pv > 0 || x.rv > 0; }).sort(function (a, b) { return (b.pc == null ? -1 : b.pc) - (a.pc == null ? -1 : a.pc); }).slice(0, 6);
      partidas = '<div class="mes-rejilla"><div class="mes-dato"><div class="v">' + fmt(real) + ' €</div><div class="l">Gastado (sin IVA)</div></div><div class="mes-dato"><div class="v">' + fmt(prev) + ' €</div><div class="l">Previsto</div></div><div class="mes-dato"><div class="v' + (prev - real < 0 ? ' error' : '') + '">' + fmt(prev - real) + ' €</div><div class="l">Margen</div></div></div>'
        + '<div class="barra-h' + (pc > 100 ? ' error' : (pc > 85 ? ' aviso' : '')) + '"><span style="width:' + Math.min(100, pc || 0) + '%"></span></div>'
        + '<ul class="lista-simple">' + its.map(function (x) { var cl = x.pc == null ? '' : (x.pc > 100 ? 'error' : (x.pc >= 80 ? 'aviso' : '')); return '<li><span class="izq">' + esc(x.p) + '<small>' + fmt(x.rv) + ' € de ' + fmt(x.pv) + ' €</small></span><b class="' + cl + '">' + (x.pc == null ? '—' : x.pc + ' %') + '</b></li>'; }).join('') + '</ul>';
    } else partidas = '<p class="muted small" style="margin:0">Sin hoja de presupuesto.</p>';

    /* plazos */
    var plazos = dl.length ? '<ul class="lista-simple">' + dl.slice(0, 6).map(function (d) { var n = Number(d.days), cl = n < 0 ? 'error' : (n <= 7 ? 'aviso' : ''); return '<li><span class="izq"><span class="punto ' + (n < 0 ? 'error' : (n <= 7 ? 'aviso' : 'ok')) + '"></span>' + esc(d.title) + '<small>' + esc(bonito(d.date)) + (d.note ? ' · ' + esc(d.note) : '') + '</small></span><b class="' + cl + '">' + esc(A.daysText(n)) + '</b></li>'; }).join('') + '</ul>' : '<p class="muted small" style="margin:0">Sin plazos próximos.</p>';

    /* temporada */
    var imps = r.impuestos || [], emN = imps.reduce(function (a, x) { return a + (Number(x.facturasEmitidas) || 0); }, 0);
    var cqT = A.curQuarter(), t = imps.filter(function (x) { return x.quarter === cqT; })[0], iva = t ? (Number(t.ivaToPay) > 0 ? fmt(t.ivaToPay) + ' € a ingresar' : fmt(t.carryOut) + ' € a compensar') : '—';
    var temporada = '<div class="mes-rejilla"><div class="mes-dato"><div class="v">' + fmt(gasto) + ' €</div><div class="l">Gastado con IVA</div><div class="s">' + plural(nDocs, 'gasto registrado', 'gastos registrados') + '</div></div><div class="mes-dato"><div class="v">' + emN + '</div><div class="l">Facturas emitidas</div></div><div class="mes-dato"><div class="v" style="font-size:1rem">' + iva + '</div><div class="l">IVA ' + esc(cqT) + '</div></div></div>';

    box.innerHTML = '<div class="cab-vista"><div><h1>' + saludo() + '</h1><span class="sub">' + fechaLarga() + (r.generated ? ' · datos de las ' + esc(String(r.generated).slice(11, 16)) + (r.cached ? ' (caché)' : '') : '') + '</span></div>'
      + '<div class="acciones"><button type="button" class="btn medio blanco" data-ir="pan">' + ico('subir') + 'Subir extracto del banco</button><button type="button" class="btn medio blanco" id="btnNuevaFactura">' + ico('factura') + 'Nueva factura recibida</button>' + (A.v48() ? '<button type="button" class="btn medio blanco" id="btnFacturaPat">' + ico('facturar') + 'Nueva factura a patrocinador</button>' : '') + '<button type="button" class="btn medio primary" data-ir="rev">' + ico('check') + 'Revisar gastos</button></div></div>'
      + '<div class="kpis-inicio">' + k + '</div>'
      + '<div class="inicio-rejilla"><div class="columna"><div class="tarjeta" id="listaPendientes"><div class="cab-tarjeta"><h2>Pendientes de atender' + (P.length ? ' <span class="insignia">' + P.length + '</span>' : '') + '</h2><button type="button" class="enlace-ver" data-ir="pan">Ver el panel completo</button></div><div class="lista-scroll">' + lista + '</div></div>'
      + '<div class="tarjeta"><div class="cab-tarjeta"><h2>Temporada 2027</h2><button type="button" class="enlace-ver" data-ir="his">Histórico</button></div>' + temporada + '</div></div>'
      + '<div class="columna"><div class="tarjeta"><div class="cab-tarjeta"><h2>Presupuesto</h2><button type="button" class="enlace-ver" data-ir="pan">Por partidas</button></div>' + partidas + '</div>'
      + '<div class="tarjeta"><div class="cab-tarjeta"><h2>Próximos plazos</h2><button type="button" class="enlace-ver" data-ir="imp">Impuestos</button></div>' + plazos + '</div></div></div>';
    Array.prototype.forEach.call(box.querySelectorAll('[data-ir]'), function (b) { b.addEventListener('click', function () { irA(b.dataset.ir); }); });
    var nfb = $('btnNuevaFactura'); if (nfb) nfb.addEventListener('click', function () { A.nuevaFactura(); });
    var nfp = $('btnFacturaPat'); if (nfp) nfp.addEventListener('click', function () { A.nuevaFacturaEmitida(); });
    insignias();
  }

  function alLlegarDatos() {
    cabecera(); insignias();
    /* v48: #facturar en la dirección abre directamente ese apartado (enlace directo y pruebas) */
    if (!inicioMostrado) { inicioMostrado = true; if (/^#facturar$/.test(location.hash) && A.v48()) irA('fac'); else mostrarInicio(); } else if (!$('tab-ini').hidden) dibujarInicio();
  }
  document.addEventListener('admin:data', alLlegarDatos);
  /* si los datos llegaron antes de cargar este archivo (sesión recordada o demo), se dibuja ya */
  if (A.state.rep) alLlegarDatos();
  /* al salir, la próxima entrada vuelve a empezar por el Inicio */
  $('logout').addEventListener('click', function () { inicioMostrado = false; docPedido = false; });
})();
