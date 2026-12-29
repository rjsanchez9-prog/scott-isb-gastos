/* Datos y servidor de mentira de la demostración. Solo se descarga con ?mock=1: en el uso normal no viaja. */
window.DEMO_ADMIN = function (K) {
  'use strict';
  var $ = K.$, QUARTERS = K.QUARTERS, dmy = K.dmy, esc = K.esc, files = K.files, fmt = K.fmt, ibanFmt = K.ibanFmt, ibanOk = K.ibanOk, isoAdd = K.isoAdd, isoOf = K.isoOf, mailOk = K.mailOk, mailsOk = K.mailsOk, nifOk = K.nifOk, normKey = K.normKey, r2 = K.r2, review = K.review, saved = K.saved, state = K.state, today = K.today, v38 = K.v38, v48 = K.v48;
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
    (window.__mockLog = window.__mockLog || []).push(b.action);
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
    if (b.action === 'adminRaces' && /^task/.test(b.what)) { // v60: tareas de carrera simuladas
      var carga = window.TAREAS_DEMO ? Promise.resolve() : new Promise(function (si) { var s = document.createElement('script'); s.src = 'demo-tareas.js'; s.onload = s.onerror = si; document.head.appendChild(s); });
      return carga.then(function () { return !window.TAREAS_DEMO ? { ok: false } : window.TAREAS_DEMO(Object.assign({}, b, { action: b.what }), { name: 'Administración', can: true }); });
    }
    if (b.action === 'adminRaces') { // v58: en local, los datos de verdad; publicada, uno inventado
      var toma = function (f, alt) { return fetch(f).then(function (r) { if (!r.ok) throw 0; return r.json(); }).catch(alt); };
      if (b.what === 'raceRanking') return toma('demo-ranking.json', function () { return { fecha: '2026-12-29', total: 900, r: ['A', 'B', 'C'].map(function (n, k) { var h = []; for (var i = 0; i < 40; i++) h.push([new Date(Date.UTC(2026, 2, 31 + i * 7)).toISOString().slice(0, 10), Math.round(140 + k * 90 - i * 2 + 14 * Math.sin(i / 3 + k)), 60 + i * 5]); return { app: 'Corredor ' + n, n: 'Corredor ' + n + ' de Ejemplo', p: h[39][1], x: 255, h: h, res: [{ f: '2026-10-04', c: 'Maratón inventado', e: '', cl: 'Class 1', p: 2, x: 155, no: 0 }, { f: '2026-06-14', c: 'Otra carrera de ejemplo', e: '', cl: 'Class 1', p: 6, x: 100, no: 0 }] }; }) }; }).then(function (d) { return ok({ v: 'r1', data: d }); });
      return toma('demo-carreras.json', function () { var p = []; for (var i = 0; i <= 60; i++) p.push([i, Math.round(400 + 260 * Math.sin(i / 7) + 90 * Math.sin(i / 2.3))]); return { v: 'd1', lists: {}, races: [{ id: 'ejemplo', nombre: 'Carrera de ejemplo', lugar: 'Sierra inventada', ini: '2027-01-21', fin: '2027-01-21', estado: 'completo', actualizado: '2026-12-29', etapas: [{ n: 1, nombre: 'Maratón', fecha: '2027-01-21', edicion: 2027, salida: '10:00', km: 60, desnivel: 1500, avit: [{ km: 20, que: 'Líquido y sólido' }, { km: 41, que: 'Líquido' }], perfil: p }] }] }; })
        .then(function (d) { if (b.what === 'races') return ok(b.v === d.v ? { same: true, v: d.v } : { v: d.v, races: d.races, lists: d.lists }); var x = (d.data || {})[b.id + '-' + b.kind]; return x ? ok({ data: x }) : bad('Todavía no hay datos'); });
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
      var rep38 = old ? {} : { version: 60, facturacion: mockFacSummary(), cuadre: { ok: true, lastDate: '2026-12-10', items: [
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
  return { mockApi: mockApi };
};
