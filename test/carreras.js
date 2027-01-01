/* v60 · Carreras: calendario, etapas con su perfil, horarios, inscritos y clasificaciones. Se descarga solo al abrir la pestaña.
   Los datos los da el servidor (acción «races») y se quedan en el móvil: se abre al momento y también sin cobertura. */
window.CARRERAS = function (K) {
  'use strict';
  var $ = K.$, esc = K.esc, D = null, cur = null, tab = 'etapas', lists = {}, seq = 0, by = '', stale = false, R = null, vista = 'cal', who = null, TA = null;
  var MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'], DIA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  function dt(iso) { var p = String(iso).split('-'); return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])); }
  function corta(iso) { var d = dt(iso); return d.getDate() + ' ' + MES[d.getMonth()]; }
  function larga(iso) { var d = dt(iso), s = DIA[d.getDay()]; return s.charAt(0).toUpperCase() + s.slice(1) + ' ' + corta(iso); }
  function rango(r) { if (r.ini === r.fin) return corta(r.ini); return r.ini.slice(0, 7) === r.fin.slice(0, 7) ? dt(r.ini).getDate() + '–' + corta(r.fin) : corta(r.ini) + ' – ' + corta(r.fin); }
  function dias(iso) { return Math.round((dt(iso) - dt(K.todayISO())) / 86400000); }
  function num(n, dec) { var s = Number(n).toFixed(dec && Number(n) % 1 ? 1 : 0).split('.'); return s[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (s[1] ? ',' + s[1] : ''); }
  function suma(r, k) { // solo si todas las etapas lo tienen: una suma a medias engaña
    var e = r.etapas || []; if (!e.length || r.opciones || e.some(function (x) { return x[k] == null || (x.edicion && Number(x.edicion) < 2027); })) return null;
    return e.reduce(function (a, x) { return a + Number(x[k]); }, 0);
  }
  function vieja(x) { return x && x.edicion && Number(x.edicion) < 2027 ? '<span class="pill c-ant">Datos de ' + esc(x.edicion) + '</span>' : ''; }
  function link(u, t) { return /^https:\/\//.test(u || '') ? '<a class="btn" href="' + esc(u) + '" target="_blank" rel="noopener">' + esc(t) + '</a>' : ''; }
  function pone() { by = K.state.team ? K.state.team.name : ''; }

  /* v60: tareas (tareas.js). Si el servidor aún no las tiene, no aparecen */
  if (window.TAREAS) TA = window.TAREAS(K, { races: function () { return D ? D.races : []; }, dias: dias, corta: corta, rango: rango, aviso: function (n) { if (K.aviso) K.aviso(n); [].forEach.call($('carBody').querySelectorAll('.tk-n'), function (e) { e.textContent = n; e.hidden = !n; }); } });
  function open(v) {
    if (by !== (K.state.team && K.state.team.name)) { D = null; R = null; vista = 'cal'; who = null; cur = null; lists = {}; if (TA) TA.reset(); pone(); }
    if (v) { vista = v; cur = null; if (TA) TA.limpia(); }
    K.show('carView'); D = D || K.cacheGet('gx.carr'); render(); if (TA) { var h0 = TA.hay(); TA.carga().then(function (hay) { if (!$('carView').hidden && $('carBody').isConnected && (vista === 'tar' || (hay && !h0 && vista === 'cal'))) render(true); }); } if (vista === 'rank') return; // el ranking se pide al entrar en él
    var tk = K.state.team.t, n = ++seq;
    K.api({ action: 'races', v: D ? D.v : '' }).then(function (r) {
      if (!K.state.team || K.state.team.t !== tk || n !== seq) return;
      if (!r || !r.ok) { if (!D) vacio((r && r.error) || 'No se pudo cargar'); return; }
      stale = false; if (r.same) return;
      D = r; K.cacheSet('gx.carr', r); lists = {}; if (cur) cur = r.races.filter(function (x) { return x.id === cur.id; })[0] || null;
      if (!$('carView').hidden) render(true);
    }).catch(function () {
      if (n !== seq) return;
      if (!D) vacio('No se pudo conectar. Revisa la cobertura y vuelve a entrar.'); else if (!stale) { stale = true; K.toast('Sin conexión: ves lo último que se cargó.'); }
    });
  }
  function vacio(t) { if (vista !== 'cal') return; $('carBody').innerHTML = selector() + '<div class="hero"><p class="hl">Temporada 2027</p><h1>Carreras</h1></div><div class="card empty">' + esc(t) + '</div>'; cambia(); }
  function render(quiet) { if (vista === 'rank') { ranking(); if (!quiet) window.scrollTo(0, 0); return; } if (vista === 'tar') { TA.vista(selector, cambia); if (!quiet) window.scrollTo(0, 0); return; } if (!D) return vacio('Cargando las carreras…'); if (cur) ficha(); else lista(); if (!quiet) window.scrollTo(0, 0); }

  /* ---------- calendario ---------- */
  function lista() {
    var hoy = K.todayISO(), fut = D.races.filter(function (r) { return r.fin >= hoy; }), pas = D.races.filter(function (r) { return r.fin < hoy; }), p = fut[0], h;
    if (!D.races.length) return vacio('Todavía no hay carreras publicadas.');
    if (p) {
      var n = dias(p.ini), km = suma(p, 'km'), dn = suma(p, 'desnivel');
      h = '<button type="button" class="hero c-prox" data-r="' + p.id + '"><span class="hl">' + (p.evento ? (n > 0 ? 'Próxima cita del equipo' : 'En marcha') : (n > 0 ? 'Próxima carrera' : 'En carrera')) + '</span><span class="hn">' + (n > 0 ? n + '<small>' + (n === 1 ? ' día' : ' días') + '</small>' : 'Hoy') + '</span><b class="c-nom">' + esc(p.nombre) + '</b>'
        + (p.evento ? '<span class="hglass c2"><span>Fecha<b>' + rango(p) + '</b></span><span>Lugar<b>' + esc(p.lugar || 'Por decidir') + '</b></span></span></button>' : '<span class="hglass c3"><span>Fecha<b>' + rango(p) + '</b></span><span>Distancia<b>' + (km != null ? num(km) + ' km' : 'Por salir') + '</b></span><span>Desnivel<b>' + (dn != null ? num(dn) + ' m' : 'Por salir') + '</b></span></span></button>');
    } else h = '<div class="hero"><p class="hl">Temporada 2027</p><h1>Carreras</h1></div>';
    var mes = '', primera = true;
    fut.forEach(function (r) { var m = dt(r.ini).getMonth(); if (m !== mes) { h += (mes === '' ? '' : '</div>') + (primera ? '' : '<h3 class="dsec">' + ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'][m] + '</h3>') + '<div class="card c-list">'; mes = m; primera = false; } h += fila(r); });
    if (fut.length) h += '</div>';
    if (pas.length) h += '<h3 class="dsec">Ya disputadas</h3><div class="card c-list">' + pas.slice().reverse().map(fila).join('') + '</div>';
    $('carBody').innerHTML = selector() + h; cambia(); enlaza();
  }
  function fila(r) {
    var d = dt(r.ini), km = suma(r, 'km'), l = D.lists[r.id] || {}, et = (r.etapas || []).length, inf = [r.lugar || (r.evento ? 'Lugar por decidir' : '')];
    if (r.opciones) inf.push(et + ' recorridos'); else if (et > 1) inf.push(et + ' etapas'); if (km != null) inf.push(num(km) + ' km');
    var c = l.resultados ? 'Clasificación' : (l.inscritos ? 'Inscritos' : (r.evento ? 'Equipo' : (r.estado === 'pendiente' ? 'Sin publicar' : '')));
    return '<button type="button" class="c-row" data-r="' + r.id + '"><span class="c-dia"><b>' + d.getDate() + '</b>' + MES[d.getMonth()] + '</span><span class="dtxt"><b>' + esc(r.nombre) + '</b><small>' + esc(inf.filter(Boolean).join(' · ')) + '</small></span>' + (c ? '<span class="pill' + (c === 'Sin publicar' ? '' : ' local') + '">' + c + '</span>' : '') + '</button>';
  }
  function enlaza() { Array.prototype.forEach.call($('carBody').querySelectorAll('[data-r]'), function (b) { b.onclick = function () { cur = D.races.filter(function (x) { return x.id === b.dataset.r; })[0]; var l = D.lists[cur.id] || {}; tab = cur.evento ? 'tareas' : (l.resultados ? 'resultados' : 'etapas'); render(); }; }); }

  /* ---------- ranking UCI Marathon (solo corredores: lo comprueba el servidor) ---------- */
  function selector() { var r = K.state.team && K.state.team.rider, t = TA && TA.hay(), n = t ? TA.cuenta() : 0; return r || t ? '<div class="c-sel" role="tablist"><button type="button" role="tab" aria-selected="' + (vista === 'cal') + '" data-vi="cal">Calendario</button>' + (t ? '<button type="button" role="tab" aria-selected="' + (vista === 'tar') + '" data-vi="tar">Tareas<span class="tk-n"' + (n ? '' : ' hidden') + '>' + n + '</span></button>' : '') + (r ? '<button type="button" role="tab" aria-selected="' + (vista === 'rank') + '" data-vi="rank">Ranking UCI</button>' : '') + '</div>' : ''; }
  function cambia() { Array.prototype.forEach.call($('carBody').querySelectorAll('[data-vi]'), function (b) { b.onclick = function () { if (vista === b.dataset.vi) return; vista = b.dataset.vi; who = null; if (TA) TA.limpia(); render(); }; }); }
  var pedido = 0;
  function ranking() {
    R = R || K.cacheGet('gx.rank'); pintaR();
    if (Date.now() - pedido < 60000 && R) return; pedido = Date.now();
    var tk = K.state.team.t;
    K.api({ action: 'raceRanking', v: R ? R.v : '' }).then(function (r) {
      if (!K.state.team || K.state.team.t !== tk) return;
      if (r && r.ok && !r.same) { R = r; K.cacheSet('gx.rank', r); }
      if ((!r || !r.ok) && !R) return errorR((r && r.error) || 'No se pudo cargar');
      if (!(r && r.same) && vista === 'rank' && !$('carView').hidden) pintaR();
    }).catch(function () { pedido = 0; if (!R) errorR('No se pudo conectar. Revisa la cobertura y vuelve a entrar.'); });
  }
  function errorR(t) { if (vista !== 'rank') return; $('carBody').innerHTML = selector() + '<div class="hero"><p class="hl">Mountain Bike Marathon</p><h1>Ranking UCI</h1></div><div class="card empty">' + esc(t) + '</div>'; cambia(); }
  /** Cambio frente a la semana anterior y mejor puesto del periodo. */
  function mov(c) { var h = c.h, a = h[h.length - 1], b = h[h.length - 2]; return a && b && a[1] && b[1] ? b[1] - a[1] : null; }
  function flecha(n) { return n == null ? '' : (n === 0 ? '<i class="c-mv">Igual que la semana pasada</i>' : '<i class="c-mv ' + (n > 0 ? 'sube' : 'baja') + '">' + (n > 0 ? 'Sube ' : 'Baja ') + Math.abs(n) + (Math.abs(n) === 1 ? ' puesto' : ' puestos') + '</i>'); }
  function pintaR() {
    if (!R) return errorR('Cargando el ranking…');
    var d = R.data, L = d.r.slice().sort(function (a, b) { return (a.p || 1e6) - (b.p || 1e6); }), yo = L.filter(function (c) { return c.app === K.state.team.name; })[0], c = who ? L.filter(function (x) { return x.app === who; })[0] : null;
    if (c) return corredor(c, d);
    var h = selector(), cab = yo || null;
    h += cab ? '<button type="button" class="hero c-prox" data-w="' + esc(cab.app) + '"><span class="hl">Tu puesto en el ranking UCI Marathon</span><span class="hn">' + (cab.p ? cab.p + '<small> de ' + num(d.total) + '</small>' : 'Sin puesto') + '</span><span class="hglass c3"><span>Puntos<b>' + num(cab.x, 1) + '</b></span><span>Esta semana<b>' + semana(mov(cab)) + '</b></span><span>Mejor puesto<b>' + (mejor(cab) || '–') + '</b></span></span></button>'
      : '<div class="hero"><p class="hl">Mountain Bike Marathon</p><h1>Ranking UCI</h1></div>';
    h += '<div class="card c-list">' + L.map(function (x) { return '<button type="button" class="c-row" data-w="' + esc(x.app) + '"><span class="c-dia"><b>' + (x.p || '–') + '</b></span><span class="dtxt"><b>' + esc(x.n) + '</b><small>' + num(x.x, 1) + ' puntos</small>' + flecha(mov(x)) + '</span>' + mini(x) + '</button>'; }).join('') + '</div>'
      + '<p class="muted small center">Ranking élite masculino del ' + K.dmy(d.fecha) + '. La UCI lo actualiza los martes. La línea muestra el puesto en las últimas 12 semanas.</p>';
    $('carBody').innerHTML = h; cambia();
    Array.prototype.forEach.call($('carBody').querySelectorAll('[data-w]'), function (b) { b.onclick = function () { who = b.dataset.w; pintaR(); window.scrollTo(0, 0); }; });
  }
  function semana(n) { return n == null ? '–' : (n === 0 ? 'Igual' : (n > 0 ? 'Sube ' : 'Baja ') + Math.abs(n)); }
  function mejor(c) { var m = c.h.filter(function (x) { return x[1]; }).map(function (x) { return x[1]; }); return m.length ? Math.min.apply(0, m) : 0; }
  function mini(c) {
    var H = c.h.slice(-12).filter(function (x) { return x[1]; }); if (H.length < 2) return '';
    var v = H.map(function (x) { return x[1]; }), a = Math.min.apply(0, v), b = Math.max(Math.max.apply(0, v), a + 4);
    return '<svg class="c-mini" viewBox="0 0 64 28" aria-hidden="true"><path d="M' + v.map(function (y, i) { return (2 + i / (v.length - 1) * 60).toFixed(1) + ' ' + (3 + (y - a) / (b - a) * 22).toFixed(1); }).join('L') + '"/></svg>';
  }
  var CL = { 'UCI World Cup': 'Copa del Mundo', 'UCI World Championships': 'Mundial', 'Continental Championships': 'Campeonato continental', 'National Championships': 'Campeonato nacional', 'Hors Class': 'Clase HC', 'Class 1': 'Clase 1', 'Class 2': 'Clase 2', 'Class 3': 'Clase 3', 'Stage Hors Class': 'Por etapas, HC', 'Stage Class 1': 'Por etapas, clase 1', 'Stage Class 2': 'Por etapas, clase 2' };
  function corredor(c, d) {
    var ok = c.res.filter(function (r) { return !r.no; }), no = c.res.filter(function (r) { return r.no; }), mx = Math.max.apply(0, ok.map(function (r) { return r.x; }).concat([1]));
    var fila = function (r) { return '<li' + (r.no ? ' class="no"' : '') + '><span class="c-pt"><b>' + esc(String(r.c).replace(/\s*-\s*XCMS?$/, '')) + '</b><em>' + num(r.x, 1) + '</em></span><small>' + esc([K.dmy(r.f), r.p ? r.p + '.º' : '', r.e, CL[r.cl] || r.cl].filter(Boolean).join(' · ')) + '</small>' + (r.no ? '' : '<i style="width:' + Math.max(2, r.x / mx * 100).toFixed(1) + '%"></i>') + '</li>'; };
    $('carBody').innerHTML = '<div class="hero"><button type="button" class="c-volver" id="cBack">Ranking del equipo</button><h1>' + esc(c.n) + '</h1><p class="hn">' + (c.p ? c.p + '<small> de ' + num(d.total) + '</small>' : 'Sin puesto') + '</p><div class="hglass c3"><span>Puntos<b>' + num(c.x, 1) + '</b></span><span>Esta semana<b>' + semana(mov(c)) + '</b></span><span>Mejor puesto<b>' + (mejor(c) || '–') + '</b></span></div></div>'
      + '<div class="c-duo"><div class="card"><h2 class="c-h2">Puesto semana a semana</h2>' + curva(c, 1) + '</div><div class="card"><h2 class="c-h2">Puntos acumulados</h2>' + curva(c, 2) + '</div>'
      + '<div class="card"><h2 class="c-h2">De dónde salen los puntos</h2>' + (ok.length ? '<ul class="c-pts2">' + ok.slice().sort(function (a, b) { return b.x - a.x; }).map(fila).join('') + '</ul>' : '<p class="muted">No tiene puntos ahora mismo.</p>')
      + (no.length ? '<details class="c-mas"><summary>' + (no.length === 1 ? '1 resultado que no cuenta' : no.length + ' resultados que no cuentan') + '</summary><p class="muted small">La UCI solo suma los mejores resultados.</p><ul class="c-pts2">' + no.map(fila).join('') + '</ul></details>' : '') + '</div></div>'
      + '<p class="muted small center">Ranking UCI Marathon élite masculino del ' + K.dmy(d.fecha) + '.</p>';
    $('cBack').onclick = function () { who = null; pintaR(); window.scrollTo(0, 0); };
    Array.prototype.forEach.call($('carBody').querySelectorAll('.c-curva'), function (b) { tocaC(b, c); });
  }
  /* Curva de puesto (el 1 arriba) o de puntos. Las semanas sin puesto quedan en blanco. */
  function curva(c, k) {
    var H = c.h, n = H.length, V = H.map(function (x) { return x[k] == null ? null : x[k]; }), W = 340, A = 16, B = 118, v = V.filter(function (x) { return x != null; }); if (v.length < 2) return '<p class="muted">Todavía no hay semanas suficientes.</p>';
    var lo = Math.min.apply(0, v), hi = Math.max.apply(0, v); if (k === 2) lo = 0; if (hi - lo < 4) hi = lo + 4;
    var x = function (i) { return (38 + i / (n - 1) * (W - 46)).toFixed(1); }, y = function (a) { var f = k === 1 ? Math.log(a / lo) / Math.log(hi / lo) : (a - lo) / (hi - lo); return (k === 1 ? A + f * (B - A) : B - f * (B - A)).toFixed(1); }, p = '', on = false, ej = '', mes = -1, ux = -99;
    V.forEach(function (a, i) { if (a == null) { on = false; return; } p += (on ? 'L' : 'M') + x(i) + ' ' + y(a); on = true; });
    H.forEach(function (s, i) { var m = Number(s[0].slice(5, 7)) - 1; if (m !== mes) { mes = m; if (x(i) - ux > 44 && x(i) < W - 20) { ux = Number(x(i)); ej += '<text x="' + x(i) + '" y="136">' + MES[m] + '</text>'; } } });
    var u = n - 1; while (V[u] == null) u--;
    var i0 = V.findIndex(function (a) { return a != null; }), ar = k === 2 && V.indexOf(null) < 0 ? '<path class="cf" d="' + p + 'L' + x(n - 1) + ' ' + B + 'L' + x(i0) + ' ' + B + 'Z"/>' : '';
    return '<div class="c-perfil c-curva" data-k="' + k + '"><p class="c-lee">' + leeC(H[u], k) + '</p><svg viewBox="0 0 340 142" role="img" aria-label="' + (k === 1 ? 'Puesto: del ' : 'Puntos: de ') + V[i0] + ' a ' + V[u] + ' en ' + n + ' semanas"><path class="cg" d="M38 ' + A + 'H332M38 ' + B + 'H332"/>' + ar + '<path class="cl" d="' + p + '"/><circle class="cp" cx="' + x(u) + '" cy="' + y(V[u]) + '" r="4"/><path class="cm" d=""/><g class="ce"><text x="0" y="' + (A + 4) + '">' + (k === 1 ? lo + '.º' : num(hi)) + '</text><text x="0" y="' + (B + 4) + '">' + (k === 1 ? hi + '.º' : lo) + '</text>' + ej + '</g></svg></div>';
  }
  function leeC(s, k) { return K.dmy(s[0]) + ' · ' + (k === 1 ? (s[1] ? 'puesto <b>' + s[1] + '</b>' : 'sin puesto') : '<b>' + num(s[2], 1) + '</b> puntos'); }
  function tocaC(b, c) {
    var H = c.h, k = Number(b.dataset.k), s = b.querySelector('svg'), t = b.querySelector('.c-lee'), m = b.querySelector('.cm'); if (!s) return; var ini = t.innerHTML;
    function mv(e) { var r = s.getBoundingClientRect(), i = Math.round(Math.max(0, Math.min(1, ((e.clientX - r.left) / r.width * 340 - 38) / 294)) * (H.length - 1)); m.setAttribute('d', 'M' + (38 + i / (H.length - 1) * 294).toFixed(1) + ' 10V118'); t.innerHTML = leeC(H[i], k); }
    s.addEventListener('pointerdown', mv); s.addEventListener('pointermove', mv); s.addEventListener('pointerleave', function () { m.setAttribute('d', ''); t.innerHTML = ini; });
  }

  /* ---------- una carrera ---------- */
  function ficha() {
    var r = cur, l = D.lists[r.id] || {}, et = r.etapas || [], km = suma(r, 'km'), dn = suma(r, 'desnivel'), una = et.length === 1 && !r.opciones;
    var T = [['etapas', r.opciones ? 'Recorridos' : (una ? 'Recorrido' : 'Etapas')], ['horarios', 'Horarios'], ['inscritos', 'Inscritos'], ['resultados', 'Clasificación'], ['info', 'Info']]; if (TA && TA.enCarrera(r)) T.splice(1, 0, ['tareas', 'Tareas']); else if (tab === 'tareas') tab = 'etapas';
    if (r.evento) { T = [['horarios', 'Programa'], ['info', 'Info']]; if (TA && TA.enCarrera(r)) T.unshift(['tareas', 'Tareas']); if (!T.some(function (t) { return t[0] === tab; })) tab = T[0][0]; }
    var fal = r.evento ? dias(r.ini) : 0, h = '<div class="hero"><button type="button" class="c-volver" id="cBack">Todas las carreras</button><h1>' + esc(r.nombre) + '</h1><p class="hl c-sub">' + esc([rango(r), r.lugar].filter(Boolean).join(' · ')) + '</p>'
      + (r.evento ? '<div class="hglass c2"><span>' + (fal > 0 ? 'Faltan<b>' + fal + (fal === 1 ? ' día' : ' días') : (dias(r.fin) >= 0 ? 'Estado<b>En marcha' : 'Estado<b>Terminado')) + '</b></span><span>Lugar<b>' + esc(r.lugar || 'Por decidir') + '</b></span></div></div>' : '<div class="hglass c3"><span>' + (r.opciones ? 'Recorridos' : 'Etapas') + '<b>' + (et.length || 'Por salir') + '</b></span><span>Distancia<b>' + (km != null ? num(km) + ' km' : (r.opciones ? 'Según recorrido' : 'Por salir')) + '</b></span><span>Desnivel<b>' + (dn != null ? num(dn) + ' m' : (r.opciones ? 'Según recorrido' : 'Por salir')) + '</b></span></div></div>')
      + (r.evento ? sitio(r.sitio) : '') + '<div class="card c-tabs" role="tablist">' + T.map(function (t) { return '<button type="button" role="tab" aria-selected="' + (tab === t[0]) + '" data-t="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div><div id="cTab"></div>';
    $('carBody').innerHTML = h;
    $('cBack').onclick = function () { cur = null; if (TA) TA.limpia(); render(); };
    Array.prototype.forEach.call($('carBody').querySelectorAll('[data-t]'), function (b) { b.onclick = function () { tab = b.dataset.t; if (TA) TA.limpia(); Array.prototype.forEach.call($('carBody').querySelectorAll('[data-t]'), function (x) { x.setAttribute('aria-selected', String(x === b)); }); cuerpo(); }; });
    var on = $('carBody').querySelector('[aria-selected=true]'); if (on) on.parentNode.scrollLeft = on.offsetLeft - 60;
    cuerpo();
  }
  function cuerpo() {
    var r = cur, b = $('cTab'), h = ''; b.className = tab === 'inscritos' || tab === 'resultados' || tab === 'tareas' ? '' : 'c-duo';
    if (tab === 'etapas') {
      if (r.fechaOk === false && r.fechaNota) h += '<p class="note c-nota">' + esc(r.fechaNota) + '</p>';
      h += (r.etapas || []).map(etapa).join('') || '<div class="card empty">La organización todavía no ha publicado el recorrido.</div>';
      b.innerHTML = h; Array.prototype.forEach.call(b.querySelectorAll('.c-perfil[data-i]'), toca); return;
    }
    if (tab === 'tareas') { TA.deCarrera(b, r); return; }
    if (tab === 'horarios') { b.innerHTML = horarios(r); return; }
    if (tab === 'info') { b.innerHTML = info(r); return; }
    listado(tab);
  }
  function etapa(e, i) {
    var dato = function (t, v) { return v ? '<span>' + t + '<b>' + v + '</b></span>' : ''; }, I = e.perfilInfo || {}, av = avits(e), tr = I.tramos || [], ed = Number(I.edicion || e.trackEdicion) || 0, ant = ed && ed < 2027, hay = e.perfil && e.perfil.length > 5, kp = I.km || e.km;
    var h = '<div class="card c-et"><div class="c-cab"><div><small>' + esc(e.fecha ? larga(e.fecha) : 'Fecha por confirmar') + '</small><h2>' + (cur.etapas.length > 1 && !cur.opciones ? e.n + '. ' : '') + esc(e.nombre || 'Recorrido') + '</h2>' + (e.modalidad ? '<small>' + esc(e.modalidad) + '</small>' : '') + '</div>' + vieja(e) + '</div>'
      + '<div class="c-datos">' + dato('Salida', e.salida ? esc(e.salida) : '') + dato('Distancia', e.km != null ? num(e.km, 1) + ' km' : '') + dato('Desnivel', e.desnivel != null ? num(e.desnivel) + ' m' : '') + '</div>';
    if (hay) h += perfil(e, i); else if (av.length && kp) h += tira(kp, av);
    if (ant) h += '<p class="c-lug">' + (hay ? (I.avit ? 'Perfil y avituallamientos' : 'Perfil') : 'Avituallamientos') + ' del recorrido de ' + ed + ' (' + num(kp, 1) + ' km); el de 2027 puede cambiar.' + (I.nota ? ' ' + esc(I.nota) + '.' : '') + '</p>';
    if (!hay) h += '<p class="c-lug">La organización todavía no ha publicado el perfil. Lo buscamos cada día desde dos semanas antes.</p>';
    if (e.salidaLugar || e.metaLugar) h += '<p class="c-lug">' + (e.metaLugar && e.metaLugar !== e.salidaLugar ? esc(e.salidaLugar || '') + ' → ' + esc(e.metaLugar) : esc(e.salidaLugar || e.metaLugar)) + '</p>';
    h += '<h3>Avituallamientos' + (av.some(function (a) { return a.tec; }) ? ' y zonas técnicas' : '') + '</h3>' + (av.length ? '<ul class="c-av">' + av.map(function (a) { return '<li' + (a.tec ? ' class="tec"' : '') + '><b>km ' + num(a.km, 1) + '</b><span>' + esc(a.que || 'Avituallamiento') + (a.nota ? '<small>' + esc(a.nota) + '</small>' : '') + '</span></li>'; }).join('') + '</ul>' : '<p class="muted small">Kilómetros sin publicar.</p>');
    if (tr.length) h += '<details class="c-mas"' + (tr.length < 5 ? ' open' : '') + '><summary>Tramos técnicos y sendas (' + tr.length + ')</summary><ul class="c-av c-tr">' + tr.map(function (t) { return '<li><b>km ' + num(t[0], 1) + (t[1] ? '–' + num(t[1], 1) : '') + '</b><span>' + esc(t[2] || 'Tramo marcado en el perfil oficial') + '<small>' + (t[1] ? num(t[1] - t[0], 1) + ' km' : 'Empieza aquí; el final no está publicado') + '</small></span></li>'; }).join('') + '</ul></details>';
    if ((e.puertos || []).length) h += '<details class="c-mas"><summary>Puertos y puntos clave</summary><ul class="c-av">' + e.puertos.map(function (p) { return '<li><b>' + (p.km != null ? 'km ' + num(p.km, 1) : '') + '</b><span>' + esc(p.nombre || 'Alto') + (p.alt || p.nota ? '<small>' + esc([p.alt ? num(p.alt) + ' m de altitud' : '', p.nota].filter(Boolean).join(' · ')) + '</small>' : '') + '</span></li>'; }).join('') + '</ul></details>';
    if (e.corte) h += '<p class="c-lug"><b>Corte:</b> ' + esc(e.corte) + '</p>';
    if (e.trackUrl || e.fuente) h += '<p class="c-ofi">' + link(e.trackUrl || e.fuente, /\.(jpe?g|png)(\?|$)/i.test(e.trackUrl || '') ? 'Ver el perfil oficial' : 'Ver el recorrido oficial') + '</p>';
    return h + '</div>';
  }
  /* Avituallamientos con km: los del recorrido dibujado si es de otra edición; si no, los de la etapa */
  function avits(e) { return ((e.perfilInfo || {}).avit || e.avit || []).filter(function (a) { return a.km != null; }); }
  /* Marcas a escala: círculo = avituallamiento, cuadrado con llave = zona técnica. Las que se pisan bajan a otra altura */
  function marcas(av, x, y0, pie) {
    var last = [-99, -99, -99], n = 0;
    var s = av.map(function (a) {
      var X = Math.max(8, Math.min(332, x(a.km))), f = 0; while (f < 2 && X - last[f] < 17) f++; last[f] = X; n = Math.max(n, f); var Y = y0 + f * 17;
      return (pie ? '<path d="M' + X.toFixed(1) + ' ' + Y + 'V' + pie + '" class="ca"/>' : '') + '<g transform="translate(' + X.toFixed(1) + ' ' + Y + ')">' + (a.tec ? LLAVE : '<circle r="5" class="cc"/>') + '</g>';
    }).join('');
    return { s: s, filas: n };
  }
  var LLAVE = '<rect x="-7.5" y="-7.5" width="15" height="15" rx="4" class="cz"/><path class="ck" d="M4.4-3.2 2.3-1.1 1.1-2.3 3.2-4.4A3.2 3.2 0 0 0-.9-.4L-4.4 3.1A.9.9 0 0 0-3.1 4.4L.4 .9A3.2 3.2 0 0 0 4.4-3.2Z"/>';
  function leyenda(av, tr) {
    var o = (av.some(function (a) { return !a.tec; }) ? '<span><i></i>Avituallamiento</span>' : '') + (av.some(function (a) { return a.tec; }) ? '<span><svg viewBox="-8 -8 16 16" aria-hidden="true">' + LLAVE + '</svg>Zona técnica</span>' : '') + (tr.length ? '<span><i class="t"></i>Tramo técnico o senda</span>' : '');
    return o ? '<p class="c-ley">' + o + '</p>' : '';
  }
  /* Sin perfil: la etapa como una línea con sus avituallamientos a escala */
  function tira(km, av) {
    var m = marcas(av, function (k) { return 16 + Math.min(1, k / km) * 308; }, 12, 0), Y = 12;
    return '<div class="c-perfil"><svg viewBox="0 0 340 ' + (42 + m.filas * 17) + '" role="img" aria-label="Avituallamientos en los ' + num(km, 1) + ' kilómetros"><path class="ct" d="M16 ' + Y + 'H324"/><circle cx="16" cy="' + Y + '" r="4" class="cp"/><circle cx="324" cy="' + Y + '" r="4" class="cp"/>' + m.s + '<g class="ce"><text x="12" y="' + (36 + m.filas * 17) + '">Salida</text><text x="328" y="' + (36 + m.filas * 17) + '" text-anchor="end">' + num(km, 1) + ' km</text></g></svg>' + leyenda(av, []) + '</div>';
  }
  /* Perfil dibujado con los puntos del recorrido: área, tramos técnicos, avituallamientos y lectura al pasar el dedo */
  function perfil(e, i) {
    var P = e.perfil, W = 340, B = 20, km = P[P.length - 1][0], lo = 1e9, hi = -1e9; P.forEach(function (p) { lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); });
    var meta = !(e.perfilInfo || {}).avit && e.km, av = avits(e), tr = (e.perfilInfo || {}).tramos || [], nx = function (k) { return Math.min(1, k / km) * W; }, ma = function (k) { return meta && k >= meta ? W : nx(k); } /* el de meta va al final aunque el track mida otra cosa */, m = marcas(av, ma, 10, 0), A = av.length ? 26 + m.filas * 17 : 10, H = A + 118;
    var top = Math.max(hi, lo + 200), x = function (k) { return nx(k).toFixed(1); }, y = function (a) { return (A + (1 - (a - lo) / (top - lo)) * (H - A - B)).toFixed(1); };
    var pt = function (p) { return x(p[0]) + ' ' + y(p[1]); }, ln = P.map(pt).join('L'), paso = km > 120 ? 50 : (km > 60 ? 20 : (km > 25 ? 10 : 5)), ej = '';
    for (var k = 0; k <= km - paso * 0.4; k += paso) ej += '<text x="' + Math.max(1, x(k)) + '" y="' + (H - 5) + '"' + (k ? ' text-anchor="middle"' : '') + '>' + k + (k ? '' : ' km') + '</text>';
    var tt = tr.map(function (t) {
      var a = [t[0], alt(P, t[0])]; if (!t[1]) return '<path class="cu" d="M' + pt(a) + 'V' + (H - B) + '"/><circle class="cv" cx="' + x(a[0]) + '" cy="' + y(a[1]) + '" r="3.5"/>';
      var L = [a].concat(P.filter(function (p) { return p[0] > t[0] && p[0] < t[1]; }), [[t[1], alt(P, t[1])]]).map(pt).join('L');
      return '<path class="cs" d="M' + x(t[0]) + ' ' + (H - B) + 'L' + L + 'V' + (H - B) + 'Z"/><path class="cw" d="M' + L + '"/>';
    }).join('');
    m = marcas(av, ma, 10, H - B);
    return '<div class="c-perfil" data-i="' + i + '"><p class="c-lee"><b>' + num(lo) + ' m</b> mínima · <b>' + num(hi) + ' m</b> máxima</p><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Perfil: de ' + num(lo) + ' a ' + num(hi) + ' metros en ' + num(km, 1) + ' kilómetros"><path class="cf" d="M0 ' + (H - B) + 'L' + ln + 'L' + W + ' ' + (H - B) + 'Z"/><path class="cl" d="M' + ln + '"/>' + tt + m.s + '<g class="ce">' + ej + '</g><path class="cm" d="" data-a="' + (A - 4) + '" data-b="' + (H - B) + '"/></svg>' + leyenda(av, tr) + '</div>';
  }
  function alt(P, k) { var j = 0; while (j < P.length - 2 && P[j + 1][0] < k) j++; var a = P[j], b = P[j + 1], f = Math.max(0, Math.min(1, (k - a[0]) / (b[0] - a[0] || 1))); return a[1] + (b[1] - a[1]) * f; }
  function toca(box) {
    var E = cur.etapas[Number(box.dataset.i)], P = E.perfil, T = (E.perfilInfo || {}).tramos || [], km = P[P.length - 1][0], s = box.querySelector('svg'), t = box.querySelector('.c-lee'), m = box.querySelector('.cm'), ini = t.innerHTML;
    function mv(e) { var r = s.getBoundingClientRect(), k = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * km, en = T.some(function (z) { return z[1] && k >= z[0] && k <= z[1]; }); m.setAttribute('d', 'M' + (k / km * 340).toFixed(1) + ' ' + m.dataset.a + 'V' + m.dataset.b); t.innerHTML = 'km <b>' + num(k, 1) + '</b> · altitud <b>' + num(Math.round(alt(P, k))) + ' m</b>' + (en ? ' · tramo técnico' : ''); }
    s.addEventListener('pointerdown', mv); s.addEventListener('pointermove', mv);
    s.addEventListener('pointerleave', function () { m.setAttribute('d', ''); t.innerHTML = ini; });
  }
  function sitio(s) { // dónde es un evento del equipo y cómo llegar
    if (!s) return '';
    return '<div class="card c-sitio"><h2 class="c-h2">' + esc(s.nombre) + '</h2><p class="muted">' + esc(s.dir) + (s.nota ? '<br>' + esc(s.nota) : '') + '</p><div class="c-links">' + link(s.mapa, 'Cómo llegar').replace('class="btn"', 'class="btn primary"') + (s.tel ? '<a class="btn" href="tel:+34' + esc(String(s.tel).replace(/\D/g, '')) + '">Llamar</a>' : '') + link(s.web, 'Web del hotel') + '</div></div>';
  }
  function horarios(r) {
    var P = (r.programa || []).map(function (p) { return Object.assign({}, p); }), h = '';
    (r.etapas || []).forEach(function (e) { var ya = P.filter(function (p) { return p.fecha === e.fecha && p.hora === e.salida && /salida/i.test(p.que); })[0]; if (ya) ya.s = 1; else if (e.fecha && e.salida) P.push({ fecha: e.fecha, hora: e.salida, que: 'Salida: ' + (e.nombre || 'carrera') + (r.opciones && e.modalidad ? ' (' + e.modalidad + ')' : ''), donde: e.salidaLugar, edicion: e.edicion, s: 1 }); });
    if (!P.length) return '<div class="card empty">' + (r.evento ? 'El programa todavía está por decidir.' : 'Los horarios todavía no están publicados.') + '</div>';
    P.sort(function (a, b) { var x = (a.fecha || '9') + (a.hora || '99'), y = (b.fecha || '9') + (b.hora || '99'); return x < y ? -1 : (x > y ? 1 : 0); });
    var ant = P.filter(function (p) { return p.edicion && Number(p.edicion) < 2027; }), d = null;
    if (ant.length) h += '<p class="note c-nota">' + (ant.length === P.length ? 'Horarios' : 'Los marcados son horarios') + ' de la edición de ' + esc(ant[0].edicion) + ', como referencia: los de 2027 aún no han salido.</p>';
    P.forEach(function (p) { if (p.fecha !== d) { h += (d === null ? '' : '</ul></div>') + '<div class="card"><h2 class="c-h2">' + (p.fecha ? larga(p.fecha) : 'Sin día confirmado') + '</h2><ul class="c-av">'; d = p.fecha; } h += '<li' + (p.s ? ' class="sal"' : '') + '><b>' + esc(p.hora || '–') + '</b><span>' + esc(p.que) + (ant.length && ant.length < P.length ? ' ' + vieja(p) : '') + (p.donde ? '<small>' + esc(p.donde) + '</small>' : '') + '</span></li>'; });
    return h + '</ul></div>';
  }
  function info(r) {
    var L = r.enlaces || {}, bl = function (t, a) { return (a || []).length ? '<div class="card"><h2 class="c-h2">' + t + '</h2><ul class="c-pts">' + a.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>' : ''; };
    return (r.resumen ? '<div class="card"><p style="margin:0">' + esc(r.resumen) + '</p></div>' : '') + bl('Para tener en cuenta', r.avisos) + bl(r.evento ? 'Por decidir' : 'Todavía sin publicar', r.falta)
      + (r.evento ? '<p class="muted small center">Evento del equipo. Actualizado el ' + esc(K.dmy(r.actualizado)) + '.</p>' : '<div class="card c-links">' + link(r.web, 'Web de la prueba') + link(L.guia, 'Guía técnica') + link(L.reglamento, 'Reglamento') + link(L.directo, 'Seguimiento en directo') + link(L.inscritos, 'Inscritos en la web') + link(L.resultados, 'Clasificaciones en la web') + '</div>'
      + '<p class="muted small center">Datos de la organización, revisados el ' + esc(K.dmy(r.actualizado)) + '. Ante la duda, manda su web.</p>');
  }

  /* ---------- inscritos y clasificaciones ---------- */
  function listado(k) {
    var id = cur.id, b = $('cTab'), at = (D.lists[id] || {})[k], key = id + k;
    if (!at) { b.innerHTML = '<div class="card empty">' + (k === 'inscritos' ? 'La lista de inscritos aparecerá aquí unos días antes, cuando la publique la organización.' : 'Las clasificaciones aparecerán aquí cada tarde de carrera.') + '</div>'; return; }
    if (lists[key]) return pinta(k, lists[key]);
    var old = K.cacheGet('gx.carl'), hay = old && old.key === key && old.at === at; if (hay) { lists[key] = old.data; return pinta(k, old.data); }
    b.innerHTML = '<div class="card empty">Cargando…</div>';
    K.api({ action: 'raceList', id: id, kind: k }).then(function (r) {
      if (r && r.ok) { lists[key] = r.data; K.cacheSet('gx.carl', { ok: true, key: key, at: at, data: r.data }); }
      if (!cur || cur.id !== id || tab !== k || !$('cTab')) return;
      if (r && r.ok) pinta(k, r.data); else b.innerHTML = '<div class="card empty">' + esc((r && r.error) || 'No se pudo cargar') + '</div>';
    }).catch(function () { if (cur && cur.id === id && tab === k) b.innerHTML = '<div class="card empty">No se pudo conectar. Vuelve a intentarlo.</div>'; });
  }
  function pinta(k, d) {
    var b = $('cTab'), res = k === 'resultados', E = res ? d.etapas : [{ nombre: '', grupos: d.grupos }], sel = res ? E.length - 1 : 0, grp = 0;
    function dib() {
      var e = E[sel] || { grupos: [] }, G = e.grupos || [], g = G[grp] || G[0] || { r: [] }, h = '';
      if (res && E.length > 1) h += '<div class="chips c-sc">' + E.map(function (x, i) { return '<button type="button" class="chip' + (i === sel ? ' on' : '') + '" data-e="' + i + '">' + esc(x.nombre) + '</button>'; }).join('') + '</div>';
      if (G.length > 1) h += '<select id="cGrp" aria-label="Categoría">' + G.map(function (x, i) { return '<option value="' + i + '"' + (x === g ? ' selected' : '') + '>' + esc(x.n) + ' (' + x.r.length + ')</option>'; }).join('') + '</select>';
      h += '<div class="card c-res"><div class="dhead"><b>' + esc(G.length === 1 ? g.n : (e.nombre || g.n || '')) + '</b><span>' + esc(d.provisional ? 'Provisional' : '') + '</span></div>' + (g.r.length > 25 ? '<input id="cBus" type="text" inputmode="search" placeholder="Buscar corredor o equipo" autocomplete="off">' : '') + '<ul id="cRows"></ul></div><p class="muted small center">Actualizado el ' + esc(K.dmy(d.at) + ' a las ' + String(d.at).slice(11)) + '</p>';
      b.innerHTML = h; filas(g.r, '');
      Array.prototype.forEach.call(b.querySelectorAll('[data-e]'), function (x) { x.onclick = function () { sel = Number(x.dataset.e); grp = 0; dib(); }; });
      if ($('cGrp')) $('cGrp').onchange = function () { grp = Number(this.value); dib(); };
      if ($('cBus')) $('cBus').oninput = function () { filas(g.r, this.value); };
    }
    function n1(s) { return String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
    /* fila: {p: puesto o dorsal, n: nombre, t: equipo, x: tiempo o país, d: diferencia, e: 1 si es del equipo}. Los nuestros van también arriba. */
    function filas(R, q) {
      q = n1(q).trim(); var M = q ? R.filter(function (r) { return n1(r.n + ' ' + (r.t || '')).indexOf(q) >= 0; }) : R, F = q ? [] : R.filter(function (r) { return r.e; });
      var li = function (r) { return '<li' + (r.e ? ' class="eq"' : '') + '><b>' + esc(r.p == null ? '' : r.p) + '</b><span>' + esc(r.n) + (r.t ? '<small>' + esc(r.t) + '</small>' : '') + '</span><em>' + esc(r.x || '') + (r.d ? '<small>' + esc(r.d) + '</small>' : '') + '</em></li>'; };
      $('cRows').innerHTML = (F.length && R.length > 10 ? '<li class="c-tit">Nuestro equipo</li>' + F.map(li).join('') + '<li class="c-tit">Todos</li>' : '') + (M.slice(0, 150).map(li).join('') || '<li class="c-tit">Nadie con ese nombre.</li>') + (M.length > 150 ? '<li class="c-tit">Hay ' + M.length + '. Usa el buscador para encontrar al resto.</li>' : '');
    }
    dib();
  }
  return { open: function (v) { if (!$('carView').hidden) { cur = null; who = null; } open(v); }, reset: function () { if (TA) TA.reset(); D = null; R = null; pedido = 0; vista = 'cal'; who = null; cur = null; lists = {}; by = ''; seq++; $('carBody').innerHTML = ''; } };
};
