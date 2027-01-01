/* v60 · Tareas del equipo: cualquiera manda a cualquiera; con lista dentro (compra, bici, reponer, contenido), convocatoria por carrera y avisos al móvil.
   Lo usan «Carreras» en la app y en el panel de administración. Qué ve y qué puede cambiar cada uno lo decide el servidor (Tareas.gs). */
window.TAREAS = function (K, H) {
  'use strict';
  var $ = K.$, esc = K.esc, T = null, filtro = K.admin ? 'todas' : 'mias', ed = null, conv = null, rec = {}, ab = {}, pinta = null, fallo = false, ADM = 'Administración';
  var TIPO = { // nombre, título que propone, qué se escribe en la lista, cómo se añade después
    tarea: ['Tarea', '', '', 'Añadir un paso'], compra: ['Compra', 'Hacer la compra', 'Qué hay que comprar', 'Añadir a la lista'], taller: ['Bici', '', 'Qué hay que mirar', 'Añadir algo más'],
    reponer: ['Reponer', 'Reponer material de mecánica', 'Qué hace falta', 'Añadir lo que falte'], contenido: ['Contenido', '', 'Piezas que hay que hacer', 'Añadir una pieza'] };
  function yo() { return T ? T.me : ''; }
  function nom(p) { return p === ADM && !K.admin ? 'Administración' : (p === yo() ? (K.admin ? ADM : 'Yo') : p); }
  function dame(id) { return T.tasks.filter(function (t) { return t.id === id; })[0]; }
  function cada(t) { return t.who.length > 1 && !t.una; } // cada persona marca la suya
  function mia(t) { return t.who.indexOf(yo()) >= 0; }
  function manda1(t) { return T.can || t.by === yo(); }
  function lista1(t) { return !!(t.done || (cada(t) && mia(t) && t.ok[yo()] && filtro === 'mias')); }
  function fin(t) { var L = cada(t) ? t.who.map(function (p) { return t.ok[p] || ''; }) : Object.keys(t.ok).map(function (k) { return t.ok[k]; }); return cada(t) && L.some(function (d) { return !d; }) ? '' : (L.sort().pop() || ''); }
  function abierta(t) { return !lista1(t); }
  function entra(t) {
    if (filtro === 'todas') return true; if (filtro === 'mias') return mia(t); if (filtro === 'env') return t.by === yo() && !(t.who.length === 1 && mia(t));
    if (filtro.slice(0, 2) === 'k:') return t.kind === filtro.slice(2); return filtro === 'p:' ? !t.who.length : t.who.indexOf(filtro.slice(2)) >= 0;
  }
  function races() { return H.races(); }
  function carrera(id) { return races().filter(function (r) { return r.id === id; })[0]; }
  function va(id) { return !T.conv[id] || T.conv[id].indexOf(yo()) >= 0; }
  function orden(a, b) { var x = a.due || '9', y = b.due || '9'; return x < y ? -1 : (x > y ? 1 : 0); }
  function dice(r) { if (r && r.ok && r.tasks) { T = r; if (H.aviso) H.aviso(cuenta()); return true; } return false; }
  function cuenta() { return T ? T.tasks.filter(function (t) { return !t.done && mia(t) && !(cada(t) && t.ok[yo()]); }).length : 0; }
  function carga() { return K.api({ action: 'tasks' }).then(function (r) { fallo = !dice(r) && !T; if (T) movil(); return !!T; }, function () { fallo = !T; return !!T; }); }
  function plural(n, a, b) { return n + ' ' + (n === 1 ? a : b); }

  /* ---------- una tarea ---------- */
  function plazo(t) {
    if (lista1(t)) return '<span class="pill d-ok">Hecha</span>'; var n = t.due ? H.dias(t.due) : 99; if (n > 14) return ''; // más lejos basta la fecha
    return '<span class="pill' + (n < 0 ? ' d-bad' : (n <= 7 ? ' d-soon' : '')) + '">' + (n < 0 ? 'Vencida' : (n === 0 ? 'Hoy' : (n === 1 ? 'Mañana' : 'En ' + n + ' días'))) + '</span>';
  }
  function quien(t) {
    if (!t.who.length) return 'Sin asignar'; if (t.who.length === 1 && mia(t)) return t.by === yo() ? '' : 'De ' + t.by;
    var L = t.who.map(nom); return L.length > 2 ? L.slice(0, 2).join(', ') + ' y ' + (L.length - 2) + ' más' : L.join(t.una ? ' o ' : ' y ');
  }
  function sub(t) {
    var n = t.items.length, k = t.items.filter(function (i) { return i.ok; }).length, h = cada(t) && !t.done ? t.who.filter(function (p) { return t.ok[p]; }).length : 0;
    return [quien(t), t.due ? 'para el ' + H.corta(t.due) : '', n ? k + ' de ' + n : '', h ? 'la han hecho ' + h + ' de ' + t.who.length : ''].filter(Boolean).join(' · ');
  }
  function marcable(t) { return cada(t) ? mia(t) : (mia(t) || manda1(t)); }
  function marcada(t) { return !!(cada(t) ? t.ok[yo()] : t.done); }
  function fila(t) {
    return '<li class="tk-f' + (lista1(t) ? ' ya' : '') + '" data-id="' + esc(t.id) + '">' + (marcable(t) ? '<button type="button" class="tk-ok" role="checkbox" aria-checked="' + marcada(t) + '" aria-label="' + esc('Hecha: ' + t.t) + '"><i></i></button>' : '<span class="tk-ok" aria-hidden="true"><i class="no"></i></span>')
      + '<div class="tk-c"><button type="button" class="tk-q" aria-expanded="' + !!ab[t.id] + '">' + plazo(t) + '<b>' + esc(t.t) + '</b><small' + (t.who.length ? '' : ' class="tk-sin"') + '>' + esc(sub(t)) + '</small></button>' + (ab[t.id] ? dentro(t) : '') + '</div></li>';
  }
  function cosa(t, i) {
    var q = manda1(t) || mia(t) || i.by === yo(), de = i.by !== t.by && i.by !== yo() ? i.by : '';
    return '<li class="' + (i.ok ? 'ya' : '') + '" data-i="' + esc(i.id) + '"><button type="button" class="tk-ok" role="checkbox" aria-checked="' + !!i.ok + '" aria-label="' + esc(i.x) + '"><i></i></button><span>' + esc(i.x) + (de ? '<small>' + esc(de) + '</small>' : '') + '</span>' + (q ? '<button type="button" class="tk-x" aria-label="' + esc('Quitar ' + i.x) + '">×</button>' : '') + '</li>';
  }
  function dentro(t) {
    var G = [], h = ''; t.items.forEach(function (i) { var g = G.filter(function (k) { return k[0] === (i.g || ''); })[0]; if (!g) G.push(g = [i.g || '', []]); g[1].push(i); });
    h += t.nota ? '<p class="tk-nota">' + esc(t.nota) + '</p>' : '';
    h += t.by !== yo() && !(t.who.length === 1 && mia(t)) ? '<p class="muted small">La manda ' + esc(t.by) + '.</p>' : '';
    if (cada(t)) h += '<p class="muted small">' + t.who.map(function (p) { return esc(nom(p)) + ': ' + (t.ok[p] ? 'hecha el ' + H.corta(t.ok[p]) : 'pendiente'); }).join(' · ') + '</p>';
    else if (t.done && Object.keys(t.ok)[0] !== yo()) h += '<p class="muted small">La ha hecho ' + esc(Object.keys(t.ok)[0]) + ' el ' + H.corta(t.done) + '.</p>';
    h += G.map(function (g) { return (g[0] ? '<h3 class="tk-g">' + esc(g[0]) + '</h3>' : '') + '<ul class="tk-i">' + g[1].map(function (i) { return cosa(t, i); }).join('') + '</ul>'; }).join('');
    if (!t.done || manda1(t) || mia(t)) h += '<form class="tk-mete" novalidate><input type="text" maxlength="400" enterkeyhint="done" autocomplete="off" placeholder="' + TIPO[t.kind][3] + '" aria-label="' + TIPO[t.kind][3] + '"><button type="submit" class="btn">Añadir</button></form>';
    var B = []; if ((manda1(t) || mia(t)) && !t.items.length && (t.kind === 'compra' || t.kind === 'contenido')) B.push(['tpl', t.kind === 'compra' ? 'Poner la lista tipo' : 'Poner las marcas']);
    if (manda1(t)) { B.push(['ed', 'Editar']); if (T.push && !t.done && t.who.some(function (p) { return p !== yo() && !t.ok[p]; })) B.push(['rem', 'Recordar']); }
    return '<div class="tk-in">' + h + (B.length ? '<div class="tk-bts">' + B.map(function (b) { return '<button type="button" class="btn" data-a="' + b[0] + '">' + b[1] + '</button>'; }).join('') + '</div>' : '') + '</div>';
  }
  /* Las recién marcadas siguen en su sitio (por si fue sin querer); al volver a entrar pasan a «Hechas» */
  function bloque(L) {
    var a = L.filter(function (t) { return abierta(t) || rec[t.id]; }).sort(orden), h = L.filter(function (t) { return !abierta(t) && !rec[t.id]; }).sort(orden);
    return (a.length ? '<ul class="tk-l">' + a.map(fila).join('') + '</ul>' : '<p class="muted small tk-nada">' + (h.length ? 'Todo hecho.' : 'Sin tareas.') + '</p>')
      + (h.length ? '<details class="c-mas"' + (h.some(function (t) { return ab[t.id]; }) ? ' open' : '') + '><summary>Hechas (' + h.length + ')</summary><ul class="tk-l">' + h.map(fila).join('') + '</ul></details>' : '');
  }

  /* ---------- formulario: nueva o editar ---------- */
  function puede(id) { return (id && T.conv[id] ? T.conv[id] : T.people.map(function (p) { return p.n; })).concat([ADM]); }
  function propone(e) { // a quién se le suele mandar cada tipo
    var P = puede(e.race), L = (T.resp[e.kind] || []).filter(function (p) { return P.indexOf(p) >= 0; });
    e.who = e.kind === 'reponer' ? [ADM] : (e.kind === 'taller' ? L.slice(0, 1) : (e.kind === 'tarea' ? (K.admin ? [] : [yo()]) : L)); e.una = e.kind === 'contenido';
  }
  function chips(L, on, d) { return '<div class="chips" role="group" aria-label="' + d + '">' + L.map(function (p) { var o = on.indexOf(p[0]) >= 0; return '<button type="button" class="chip' + (o ? ' on' : '') + '" aria-pressed="' + o + '" data-p="' + esc(p[0]) + '">' + esc(p[1]) + '</button>'; }).join('') + '</div>'; }
  function opcion(v, t, s) { return '<option value="' + esc(v) + '"' + (v === s ? ' selected' : '') + '>' + esc(t) + '</option>'; }
  function formu() {
    if (!ed) return ''; var e = ed, nueva = !e.id, k = e.kind, hoy = K.todayISO(), R = races().filter(function (r) { return r.id === e.race || (H.dias(r.fin) >= -10 && (T.can || va(r.id))); });
    var P = puede(e.race).concat(e.who.filter(function (p) { return puede(e.race).indexOf(p) < 0; })), C = T.people.filter(function (p) { return p.r === 'c'; }).map(function (p) { return p.n; }), M = (T.marcas || []).slice(); if (e.brand && M.indexOf(e.brand) < 0) M.push(e.brand);
    return '<form class="card tk-form" id="tForm" novalidate><h2 class="c-h2">' + (nueva ? 'Nueva tarea' : 'Editar tarea') + '</h2>'
      + (nueva ? '<div id="tK">' + chips(Object.keys(TIPO).map(function (x) { return [x, TIPO[x][0]]; }), [k], 'Tipo de tarea') + '</div>' : '')
      + (k === 'taller' && nueva ? '<label for="tB">Bici de</label><select id="tB">' + (C.indexOf(e.bike) < 0 ? opcion('', 'Elige corredor', e.bike) : '') + C.map(function (p) { return opcion(p, p, e.bike); }).join('') + '</select>' : '')
      + (k === 'contenido' ? '<label for="tM">Patrocinador</label><select id="tM">' + opcion('', 'Todos', e.brand) + M.map(function (p) { return opcion(p, p, e.brand); }).join('') + '</select>' : '')
      + (k === 'taller' ? '' : '<label for="tT">Qué hay que hacer</label><input type="text" id="tT" maxlength="120" value="' + esc(e.t || '') + '" autocomplete="off">')
      + (nueva && TIPO[k][2] ? '<label for="tI">' + TIPO[k][2] + '</label><textarea id="tI" rows="3" placeholder="' + (k === 'taller' ? 'Fallaba el cambio, cambiar cubierta…' : 'Una cosa por línea o separadas por comas') + '">' + esc(e.items || '') + '</textarea>' : '')
      + (nueva && k === 'compra' ? '<label class="tk-chk"><input type="checkbox" id="tP"' + (e.tpl ? ' checked' : '') + '><span>Empezar con la lista de la compra tipo</span></label>' : '')
      + '<label for="tR">Carrera o evento</label><select id="tR">' + opcion('', 'General del equipo', e.race) + R.map(function (r) { return opcion(r.id, r.nombre, e.race); }).join('') + '</select>'
      + (k === 'taller' && nueva ? '' : '<label for="tD">Para cuándo</label><input type="date" id="tD" value="' + esc(e.due || '') + '">')
      + '<label>Para quién</label><div id="tW">' + chips(P.map(function (p) { return [p, nom(p)]; }), e.who, 'Para quién') + '</div>' + (e.race && T.conv[e.race] ? '<p class="muted small tk-ay">Solo salen los convocados.</p>' : '')
      + (e.who.length > 1 ? '<label class="tk-chk"><input type="checkbox" id="tU"' + (e.una ? ' checked' : '') + '><span>Basta con que la haga una persona</span></label>' : '')
      + (k === 'taller' && nueva ? '' : '<label for="tN">Nota (opcional)</label><input type="text" id="tN" maxlength="300" value="' + esc(e.nota || '') + '" autocomplete="off">') + '<p class="tk-err" id="tE" role="alert" hidden></p>'
      + '<div class="tk-bts"><button type="submit" class="btn primary">' + (nueva ? 'Enviar' : 'Guardar') + '</button><button type="button" class="btn" id="tC">Cancelar</button>' + (nueva ? '' : '<button type="button" class="btn tk-del" id="tX">Quitar</button>') + '</div></form>';
  }
  function lee() { // lo escrito no se pierde al cambiar de tipo, de carrera o de personas
    var v = function (i, c) { if ($(i)) ed[c] = $(i).value; }, m = function (i, c) { if ($(i)) ed[c] = $(i).checked; };
    v('tT', 't'); v('tI', 'items'); v('tR', 'race'); v('tD', 'due'); v('tN', 'nota'); v('tB', 'bike'); v('tM', 'brand'); m('tP', 'tpl'); m('tU', 'una');
  }
  function abre(t) {
    ed = t; if (!t.id) { t.k = Date.now().toString(36) + Math.random().toString(36).slice(2, 10); t.kind = t.kind || 'tarea'; t.t = TIPO[t.kind][1]; t.tpl = true; t.bike = T.can ? '' : yo(); propone(t); }
    pinta(); var f = $('tForm'); if (f) f.scrollIntoView({ block: 'start' });
  }
  function manda(b, fin) { return K.api(b).then(function (r) { if (dice(r)) { if (fin) fin(r); if (pinta) pinta(); return; } K.toast((r && r.error) || 'No se pudo guardar'); }, function () { K.toast('No se pudo conectar. Vuelve a intentarlo.'); }); }
  function guarda(e) {
    e.preventDefault(); lee(); var k = ed.kind, s = document.querySelector('#tForm [type=submit]'), nueva = !ed.id, mal = k === 'taller' && nueva ? (!ed.bike ? 'Elige de quién es la bici.' : (!String(ed.items || '').trim() ? 'Escribe qué hay que mirar en la bici.' : '')) : (String(ed.t || '').trim() ? '' : 'Escribe qué hay que hacer.');
    if (!mal && nueva && !ed.who.length && !T.can) mal = 'Elige para quién es.'; if (mal) { $('tE').textContent = mal; $('tE').hidden = false; return; }
    s.disabled = true; var a = ed.who.filter(function (p) { return p !== yo(); });
    manda({ action: 'taskPut', k: ed.k || '', id: ed.id || '', kind: k, t: ed.t || '', race: ed.race || '', due: ed.due || '', nota: ed.nota || '', who: ed.who, una: ed.who.length > 1 && !!ed.una, items: ed.items || '', tpl: k === 'compra' && !!ed.tpl, bike: ed.bike || '', brand: ed.brand || '' },
      function (r) { ed = null; if (nueva) K.toast(r.sumada ? 'Añadido a la ficha de esa bici.' : (a.length ? 'Enviada a ' + a.map(nom).join(', ') + '.' : 'Guardada.')); }).then(function () { s.disabled = false; });
  }

  /* ---------- enlazar botones ---------- */
  function enlaza(box) {
    var todos = function (q, f) { [].forEach.call(box.querySelectorAll(q), f); };
    todos('.tk-f', function (li) {
      var id = li.dataset.id, c = li.querySelector('button.tk-ok'); if (c && c.parentNode === li) c.onclick = function () { marca(id, li); };
      li.querySelector('.tk-q').onclick = function () { if (ab[id]) delete ab[id]; else ab[id] = 1; pinta(); };
      [].forEach.call(li.querySelectorAll('.tk-i li'), function (l) { var i = l.dataset.i, x = l.querySelector('.tk-x'); l.querySelector('.tk-ok').onclick = function () { tacha(id, i, l, li); }; if (x) x.onclick = function () { x.disabled = true; manda({ action: 'taskItem', id: id, op: 'del', item: i }).then(function () { x.disabled = false; }); }; });
      var f = li.querySelector('.tk-mete'); if (f) f.onsubmit = function (e) { e.preventDefault(); var i = f.querySelector('input'), b = f.querySelector('button'); if (!i.value.trim() || b.disabled) return; b.disabled = true; manda({ action: 'taskItem', id: id, op: 'add', x: i.value }, function (r) { if (!r.n) K.toast('Ya estaba en la lista.'); i.value = ''; }).then(function () { b.disabled = false; var n = document.querySelector('.tk-f[data-id="' + id + '"] .tk-mete input'); if (n) n.focus({ preventScroll: true }); }); };
      [].forEach.call(li.querySelectorAll('[data-a]'), function (b) {
        b.onclick = function () {
          var a = b.dataset.a; if (a === 'ed') { var t = dame(id); abre(Object.assign({}, t, { who: t.who.slice(), items: '' })); return; } b.disabled = true;
          if (a === 'tpl') manda({ action: 'taskTpl', id: id }).then(function () { b.disabled = false; });
          else manda({ action: 'taskRemind', id: id }, function (r) { K.toast(r.moviles ? 'Recordatorio enviado al móvil.' : 'Todavía no tiene activados los avisos del móvil. La verá al entrar en la app.'); }).then(function () { b.disabled = false; });
        };
      });
    });
    todos('[data-nueva]', function (b) { b.onclick = function () { abre({ race: b.dataset.nueva, kind: b.dataset.k || 'tarea' }); }; });
    todos('[data-base]', function (b) { b.onclick = function () { b.disabled = true; manda({ action: 'taskBase', race: b.dataset.base }, function (r) { K.toast(r.n ? 'Lista preparada con ' + plural(r.n, 'tarea', 'tareas') + '. Falta repartir las que no tienen a nadie.' : 'La lista ya estaba preparada.'); }).then(function () { b.disabled = false; }); }; });
    todos('[data-contratos]', function (b) { b.onclick = function () { b.disabled = true; manda({ action: 'taskContratos' }, function (r) { K.toast(r.n ? plural(r.n, 'tarea preparada', 'tareas preparadas') + '.' : 'Ya estaba todo.'); }).then(function () { b.disabled = false; }); }; });
    todos('[data-f]', function (b) { b.onclick = function () { filtro = b.dataset.f; rec = {}; ed = null; pinta(); }; });
    if ($('tF')) $('tF').onchange = function () { filtro = this.value; rec = {}; pinta(); };
    if ($('tAv')) $('tAv').onclick = function () { var b = this; b.disabled = true; activa().then(function () { K.toast('Avisos activados en este dispositivo.'); if (pinta) pinta(); }, function (e) { b.disabled = false; K.toast(e.message || 'No se pudieron activar los avisos.'); }); };
    enlazaConv();
    var f = $('tForm'); if (!f) return; f.onsubmit = guarda; $('tC').onclick = function () { ed = null; pinta(); };
    [].forEach.call(f.querySelectorAll('#tK .chip'), function (b) { b.onclick = function () { lee(); var a = TIPO[ed.kind][1]; ed.kind = b.dataset.p; if (!ed.t || ed.t === a) ed.t = TIPO[ed.kind][1]; propone(ed); pinta(); }; });
    [].forEach.call(f.querySelectorAll('#tW .chip'), function (b) { b.onclick = function () { lee(); var p = b.dataset.p, i = ed.who.indexOf(p); if (i < 0) ed.who.push(p); else ed.who.splice(i, 1); pinta(); }; });
    $('tR').onchange = function () { lee(); var P = puede(ed.race), n = ed.who.length; ed.who = ed.who.filter(function (p) { return P.indexOf(p) >= 0; }); if (n && !ed.who.length && !ed.id) propone(ed); pinta(); };
    var x = $('tX'); if (x) x.onclick = function () { if (!x.dataset.s) { x.dataset.s = 1; x.textContent = 'Sí, quitarla'; return; } x.disabled = true; manda({ action: 'taskDel', id: ed.id }, function () { ed = null; }).then(function () { x.disabled = false; }); };
  }
  function marca(id, li) { // al momento en pantalla; si el servidor falla, vuelve atrás
    var t = dame(id), antes = Object.assign({}, t.ok), on = !marcada(t); if (li.dataset.v) return; li.dataset.v = 1; rec[id] = 1;
    function pon(ok) { var t = dame(id); if (!t) return; t.ok = ok; t.done = fin(t); li.classList.toggle('ya', lista1(t)); li.querySelector('.tk-ok').setAttribute('aria-checked', String(marcada(t))); var p = li.querySelector('.tk-q .pill'); if (p) p.remove(); li.querySelector('.tk-q').insertAdjacentHTML('afterbegin', plazo(t)); cifras(); if (H.aviso) H.aviso(cuenta()); }
    var n = cada(t) || on ? Object.assign({}, t.ok) : {}; if (on) n[yo()] = K.todayISO(); else delete n[yo()]; pon(n);
    K.api({ action: 'taskDone', id: id, done: on }).then(function (r) { if (!r || !r.ok) { pon(antes); K.toast((r && r.error) || 'No se pudo guardar'); return; } dice(r); cifras(); if (r.sent) K.toast('Administración ya tiene la lista de lo que hay que reponer.'); }, function () { pon(antes); K.toast('No se pudo conectar. Vuelve a intentarlo.'); }).then(function () { delete li.dataset.v; });
  }
  function tacha(id, i, l, li) {
    var it = function () { return ((dame(id) || { items: [] }).items.filter(function (x) { return x.id === i; })[0]) || {}; }, on = !it().ok; if (l.dataset.v) return; l.dataset.v = 1;
    function pon(v) { it().ok = v ? K.todayISO() : ''; l.classList.toggle('ya', v); l.querySelector('.tk-ok').setAttribute('aria-checked', String(v)); var t = dame(id); if (t) li.querySelector('.tk-q small').textContent = sub(t); }
    pon(on); K.api({ action: 'taskItem', id: id, op: 'ok', item: i, done: on }).then(function (r) { if (!r || !r.ok) { pon(!on); K.toast((r && r.error) || 'No se pudo guardar'); } }, function () { pon(!on); K.toast('No se pudo conectar. Vuelve a intentarlo.'); }).then(function () { delete l.dataset.v; });
  }
  function cifras() { [].forEach.call(document.querySelectorAll('#carBody [data-c]'), function (e) { e.textContent = hechas(lista(e.dataset.c)); }); var c = $('tCab'); if (c) c.innerHTML = cabecera(); }
  function lista(id) { return T.tasks.filter(function (t) { return (t.race || '') === id && entra(t); }); }
  function hechas(L) { return L.filter(lista1).length + ' de ' + L.length; }

  /* ---------- vista «Tareas»: todas las carreras ---------- */
  function cabecera() {
    var L = T.tasks.filter(function (t) { return abierta(t) && entra(t); }), v = 0, s = 0; L.forEach(function (t) { if (!t.due) return; var n = H.dias(t.due); if (n < 0) v++; else if (n <= 7) s++; });
    var ti = { todas: T.can ? 'Tareas del equipo' : 'Tareas de tus carreras', mias: 'Tus tareas', env: 'Las que has mandado', 'k:contenido': 'Contenido para patrocinadores', 'k:compra': 'Compras', 'k:taller': 'Bicis', 'k:reponer': 'Material que reponer', 'p:': 'Sin asignar' }[filtro] || 'Tareas de ' + filtro.slice(2);
    return '<p class="hl">' + esc(ti) + '</p><p class="hn">' + (L.length ? L.length + '<small>' + (L.length === 1 ? ' pendiente' : ' pendientes') + '</small>' : 'Al día') + '</p><div class="hglass c3"><span>Vencidas<b>' + v + '</b></span><span>En 7 días<b>' + s + '</b></span><span>Más adelante<b>' + (L.length - v - s) + '</b></span></div>';
  }
  function barra() {
    var F = [['mias', 'Mías'], ['env', 'Mandadas'], ['todas', 'Todas']].concat(T.can ? [['k:contenido', 'Patrocinadores']] : []);
    return '<div class="card tk-barra">' + (K.admin ? '<select id="tF" aria-label="Ver">' + [['todas', 'Todo el equipo'], ['p:' + ADM, 'Las de administración'], ['p:', 'Sin asignar'], ['k:contenido', 'Contenido para patrocinadores'], ['k:compra', 'Compras'], ['k:taller', 'Bicis'], ['k:reponer', 'Material que reponer']].concat(T.people.map(function (p) { return ['p:' + p.n, p.n]; })).map(function (o) { return opcion(o[0], o[1], filtro); }).join('') + '</select>'
      : '<div class="chips">' + F.map(function (f) { return '<button type="button" class="chip' + (filtro === f[0] ? ' on' : '') + '" aria-pressed="' + (filtro === f[0]) + '" data-f="' + f[0] + '">' + f[1] + '</button>'; }).join('') + '</div>') + '<button type="button" class="btn primary" data-nueva="" data-k="' + (filtro.slice(0, 2) === 'k:' ? filtro.slice(2) : 'tarea') + '">Nueva tarea</button></div>';
  }
  function marcas() { // contenido por patrocinador: lo suyo y lo que sale en las carreras
    var L = T.tasks.filter(function (t) { return t.kind === 'contenido'; }), B = (T.marcas || []).slice(); L.forEach(function (t) { if (t.brand && B.indexOf(t.brand) < 0) B.push(t.brand); });
    var falta = T.can && !L.some(function (t) { return t.brand && !t.race; });
    return (falta ? '<div class="card"><h2 class="c-h2">Lo que piden los contratos</h2><p class="muted">Pone en tareas las piezas pactadas con cada patrocinador, con su fecha y a nombre de quienes llevan el contenido.</p><button type="button" class="btn primary" data-contratos="1">Prepararlo</button></div>' : '')
      + '<div class="c-duo">' + B.map(function (m, i) { return [L.some(function (t) { return t.brand === m; }) ? 0 : 1, i, m]; }).sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; }).map(function (x) {
        var m = x[2];
        var S = L.filter(function (t) { return t.brand === m; }), n = 0, k = 0; L.forEach(function (t) { if (!t.brand && t.race) t.items.forEach(function (i) { if (i.x === m) { n++; if (i.ok) k++; } }); }); if (!S.length && !n) return '';
        return '<div class="card"><div class="tk-cab"><div><h2 class="c-h2">' + esc(m) + '</h2>' + (n ? '<small>En carreras: ' + k + ' de ' + n + '</small>' : '') + '</div>' + (S.length ? '<span>' + hechas(S) + '</span>' : '') + '</div>' + (S.length ? bloque(S) : '') + '</div>';
      }).join('') + (function () { var S = L.filter(function (t) { return !t.brand; }); return S.length ? '<div class="card"><div class="tk-cab"><h2 class="c-h2">En las carreras</h2><span>' + hechas(S) + '</span></div>' + bloque(S.map(function (t) { return Object.assign({}, t, { t: t.race && T.names[t.race] ? T.names[t.race] : t.t }); })) + '</div>' : ''; })() + '</div>';
  }
  function vista(sel, cambia) {
    pinta = function () { vista(sel, cambia); };
    var b = $('carBody'); if (!T) { b.innerHTML = sel() + '<div class="hero"><p class="hl">Temporada 2027</p><h1>Tareas</h1></div><div class="card empty">' + (fallo ? 'No se pudo conectar. Revisa la cobertura y vuelve a entrar.' : 'Cargando las tareas…') + '</div>'; cambia(); return; }
    var R = races().filter(function (r) { return lista(r.id).length; }).concat([{ id: '', nombre: 'General del equipo' }].filter(function () { return lista('').length; }));
    b.innerHTML = sel() + '<div class="hero" id="tCab">' + cabecera() + '</div><div>' + avisa() + barra() + formu()
      + (filtro === 'k:contenido' ? marcas() : '<div class="c-duo">' + (R.map(function (r) { var n = r.ini ? H.dias(r.ini) : null; return '<div class="card"><div class="tk-cab"><div><h2 class="c-h2">' + esc(r.nombre) + '</h2>' + (r.ini ? '<small>' + H.rango(r) + (n > 0 ? ' · ' + (n === 1 ? 'falta 1 día' : 'faltan ' + n + ' días') : '') + '</small>' : '') + '</div><span data-c="' + r.id + '">' + hechas(lista(r.id)) + '</span></div>' + bloque(lista(r.id)) + '</div>'; }).join('')
        || '<div class="card empty">' + (filtro === 'mias' ? 'No tienes tareas pendientes.' : (filtro === 'env' ? 'Todavía no has mandado ninguna tarea.' : 'Ninguna tarea.')) + '</div>') + '</div>') + '</div>';
    cambia(); enlaza(b);
  }

  /* ---------- convocatoria de una carrera ---------- */
  function convoca(r) {
    var C = T.conv[r.id], g = function (k, ti) { return '<h3 class="tk-g">' + ti + '</h3>' + chips(T.people.filter(function (p) { return p.r === k; }).map(function (p) { return [p.n, p.n]; }), conv.who, ti); };
    if (conv && conv.id === r.id) return '<div class="card" id="tV"><h2 class="c-h2">Convocatoria</h2>' + g('c', 'Corredores') + g('s', 'Staff') + '<p class="muted small tk-ay">Aquí solo se podrá mandar tareas a quien marques, y solo a ellos les llegarán sus avisos.</p><div class="tk-bts"><button type="button" class="btn primary" id="tVg">Guardar</button><button type="button" class="btn" id="tVc">Cancelar</button></div></div>';
    if (!C && !T.can) return ''; var de = function (k) { return T.people.filter(function (p) { return p.r === k && C.indexOf(p.n) >= 0; }).map(function (p) { return p.n; }).join(', '); };
    return '<div class="card"><div class="tk-cab"><h2 class="c-h2">Convocatoria</h2>' + (C ? '<span>' + plural(C.length, 'persona', 'personas') + '</span>' : '') + '</div>' + (C ? (de('c') ? '<p class="tk-cv"><small>Corredores</small>' + esc(de('c')) + '</p>' : '') + (de('s') ? '<p class="tk-cv"><small>Staff</small>' + esc(de('s')) + '</p>' : '') : '<p class="muted">Sin hacer. Mientras tanto, cuenta todo el equipo.</p>') + (T.can ? '<button type="button" class="btn tk-mas" id="tVe">' + (C ? 'Cambiar' : 'Hacer la convocatoria') + '</button>' : '') + '</div>';
  }
  var convR = '';
  function enlazaConv() {
    if ($('tVe')) $('tVe').onclick = function () { conv = { id: convR, who: (T.conv[convR] || []).slice() }; pinta(); };
    if (!$('tV')) return; $('tVc').onclick = function () { conv = null; pinta(); };
    [].forEach.call($('tV').querySelectorAll('.chip'), function (b) { b.onclick = function () { var i = conv.who.indexOf(b.dataset.p), on = i < 0; if (on) conv.who.push(b.dataset.p); else conv.who.splice(i, 1); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }; });
    $('tVg').onclick = function () { var b = this; b.disabled = true; manda({ action: 'taskConv', race: conv.id, who: conv.who }, function (r) { conv = null; K.toast(r.sueltas ? 'Convocatoria guardada. ' + plural(r.sueltas, 'tarea se ha quedado', 'tareas se han quedado') + ' sin asignar.' : 'Convocatoria guardada.'); }).then(function () { b.disabled = false; }); };
  }

  /* ---------- pestaña «Tareas» de una carrera ---------- */
  function deCarrera(box, r) {
    pinta = function () { deCarrera(box, r); }; if (!box.isConnected) return; convR = r.id;
    var L = T.tasks.filter(function (t) { return t.race === r.id; }), n = H.dias(r.fin), crea = T.can || va(r.id), base = T.can && n >= 0 && !(r.evento ? L.length : L.some(function (t) { return t.kind === 'tarea' && t.t === 'Preparar material y recambios'; }));
    var bt = function (k, t, p) { return '<button type="button" class="btn' + (p ? ' primary' : '') + '" data-nueva="' + r.id + '" data-k="' + k + '">' + t + '</button>'; };
    box.innerHTML = convoca(r) + (crea && !ed ? '<div class="card tk-rap"><h2 class="c-h2">Mandar</h2><div class="tk-bts">' + (r.evento ? bt('tarea', 'Tarea', true) + bt('compra', 'Compra') : bt('taller', T.can ? 'Bici' : 'Mi bici', true) + bt('compra', 'Compra') + bt('reponer', 'Reponer') + bt('tarea', 'Otra tarea')) + '</div></div>' : '') + formu()
      + '<div class="card"><div class="tk-cab"><h2 class="c-h2">Tareas</h2>' + (L.length ? '<span>' + hechas(L) + '</span>' : '') + '</div>' + (L.length ? bloque(L) : '<p class="muted">Aún no hay tareas.</p>') + (base ? '<p class="muted tk-ay">' + (r.evento ? 'Haz primero la convocatoria. La lista reparte las tareas entre los convocados y les avisa al momento.' : 'La lista habitual trae la compra, el material, lo propio de esta prueba, el contenido y el repaso de mecánica del final.') + '</p><button type="button" class="btn tk-mas" data-base="' + r.id + '">Preparar la lista</button>' : '') + '</div>';
    enlaza(box);
  }

  /* ---------- avisos en este móvil ---------- */
  var P = window.CONFIG || {}, KEY = 'gx.push' + (P.env ? '.' + P.env : ''), MOCK = /[?&]mock=1/.test(location.search) || P.backendUrl === 'MOCK', act = null; // act: null = aún no se sabe
  function hay() { return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window; }
  function ios() { return /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1); }
  function guardado() { try { return JSON.parse(localStorage.getItem(KEY) || 'null') || {}; } catch (e) { return {}; } }
  function bytes(s) { var b = atob((s + '==='.slice((s.length + 3) % 4)).replace(/-/g, '+').replace(/_/g, '/')), o = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) o[i] = b.charCodeAt(i); return o; }
  function avisa() {
    if (act !== false || !T.push) return ''; if (MOCK) return '<div class="card tk-av"><p><b>Avisos en el móvil</b>Te avisa cuando te mandan una tarea.</p><button type="button" class="btn" id="tAv">Activar</button></div>';
    if (!hay()) return ios() ? '<div class="card tk-av"><p><b>Avisos en el móvil</b>En iPhone, añade antes la app a la pantalla de inicio (Compartir, Añadir a pantalla de inicio) y ábrela desde ese icono.</p></div>' : '';
    if (Notification.permission === 'denied') return '<div class="card tk-av"><p><b>Avisos bloqueados</b>Los tienes desactivados para esta app en los ajustes del móvil.</p></div>';
    return '<div class="card tk-av"><p><b>Avisos en el móvil</b>Te avisa cuando te mandan una tarea.</p><button type="button" class="btn" id="tAv">Activar</button></div>';
  }
  function movil() { // ¿están puestos en este móvil y para esta persona? Si el navegador ha cambiado la dirección, se renueva sola
    if (act !== null || !T.push) return; if (MOCK || !hay()) { act = false; return; } var g = guardado();
    if (Notification.permission !== 'granted' || (g.who || []).indexOf(yo()) < 0) { act = false; return; }
    act = true; navigator.serviceWorker.getRegistration().then(function (r) { return r && r.pushManager.getSubscription(); }).then(function (s) { if (!s || s.endpoint.slice(-60) !== g.e) return apunta(); }).catch(function () { act = false; });
  }
  function apunta() {
    var key; return K.api({ action: 'pushKey' }).then(function (k) { if (!k || !k.ok) throw new Error((k && k.error) || 'No se pudo conectar.'); key = bytes(k.key); return navigator.serviceWorker.register('sw.js'); }).then(function () { return navigator.serviceWorker.ready; }).then(function (reg) {
      return reg.pushManager.getSubscription().then(function (s) { var a = s && s.options && s.options.applicationServerKey; if (!s || !a) return s; a = new Uint8Array(a); return a.length === key.length && a.every(function (x, i) { return x === key[i]; }) ? s : s.unsubscribe().then(function () { return null; }); })
        .then(function (s) { return s || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }); })
        .then(function (s) {
          var g = guardado(); return K.api({ action: 'pushOn', endpoint: s.endpoint, id: g.id || '', key: g.key || '' }).then(function (r) {
            if (!r || !r.ok) throw new Error((r && r.error) || 'No se pudieron activar los avisos.');
            var W = r.key && !K.admin ? [yo()] : (g.who || []).filter(function (p) { return p !== yo() && (p === ADM || K.admin); }).concat([yo()]), n = { id: r.id, key: r.key || g.key, who: W, e: s.endpoint.slice(-60) };
            localStorage.setItem(KEY, JSON.stringify(n));
            return caches.open('avisos').then(function (c) { return c.put(new URL('avisos-ajustes', reg.scope).href, new Response(JSON.stringify({ url: P.backendUrl, env: P.env || '', id: n.id, key: n.key }), { headers: { 'Content-Type': 'application/json' } })); });
          });
        });
    }).then(function () { act = true; });
  }
  function activa() {
    if (MOCK) return Promise.reject(new Error('En la demostración no se activan. En la app real, aquí se da el permiso.'));
    return Promise.resolve(Notification.requestPermission()).then(function (p) { if (p !== 'granted') throw new Error('No se ha dado permiso. Se puede cambiar en los ajustes del móvil.'); return apunta(); });
  }

  return {
    carga: carga, vista: function (s, c) { if (ed && $('tForm')) lee(); vista(s, c); }, deCarrera: function (b, r) { if (ed && $('tForm')) lee(); deCarrera(b, r); }, cuenta: cuenta, hay: function () { return !!T; }, limpia: function () { pinta = null; ed = null; conv = null; rec = {}; ab = {}; },
    enCarrera: function (r) { return !!T && (T.can || va(r.id) || T.tasks.some(function (t) { return t.race === r.id; })); },
    reset: function () { pinta = null; T = null; ed = null; conv = null; rec = {}; ab = {}; act = null; filtro = K.admin ? 'todas' : 'mias'; }
  };
};
