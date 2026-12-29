/* Datos y servidor de mentira de la demostración. Solo se descarga con ?mock=1: en el uso normal no viaja. */
window.DEMO_APP = function (K) {
  'use strict';
  var ai = K.ai, docTypes = K.docTypes, done = K.done, esc = K.esc, mine = K.mine, netError = K.netError, state = K.state, submit = K.submit, todayISO = K.todayISO;
  /* ---------- servidor simulado (solo ?mock=1) ---------- */
  var mockDb = /[?&]seed=1/.test(location.search) ? [ // datos de ejemplo solo en modo demo (?mock=1&seed=1)
    { id: 'D1', clientId: 'a', reimb: true, date: '2026-11-05', event: 'Leyenda de Tartessos · 21–24 ene', concept: 'Diésel', supplier: 'Repsol', amount: 14, person: 'Persona A', status: 'Liquidado', paidOn: '2026-11-30' },
    { id: 'D2', clientId: 'b', reimb: true, date: '2026-11-11', event: 'Leyenda de Tartessos · 21–24 ene', concept: 'Hotel/Apartamentos', supplier: 'Hotel Sol', amount: 186.16, person: 'Persona A', status: 'Pendiente' },
    { id: 'D3', clientId: 'c', reimb: true, date: '2026-11-18', event: 'Mediterranean Epic · 4 feb', concept: 'Comida', supplier: 'Bar Pepe', amount: 42.5, person: 'Persona A', status: 'Pendiente', review: 'Incidencia', reviewNote: 'La foto no se lee' },
    { id: 'D4', clientId: 'd', reimb: true, date: '2026-11-20', event: 'Mediterranean Epic · 4 feb', concept: 'Peajes/Parking', supplier: '', amount: 9.8, person: 'Persona A', status: 'Liquidado', paidOn: '2026-12-10' },
    { id: 'D5', clientId: 'e', reimb: true, date: '2026-12-02', event: 'Gastos generales (sin evento)', concept: 'Supermercado', supplier: 'Mercadona', amount: 23.4, person: 'Persona A', status: 'Anulado' },
    { id: 'D6', clientId: 'f', reimb: true, date: '2026-12-04', event: 'Mediterranean Epic · 4 feb', concept: 'Diésel', supplier: 'Repsol', amount: 61.3, person: 'Persona A', status: 'Liquidado', paidOn: '2026-12-10' }] : [];
  /* CATALOGO-INICIO: lo copia gastos-backend/tools/crear-pruebas.py desde el servidor; no editar aquí */
  var MATERIAL = [
  { b: 'SCOTT', search: 1, i: [] },
  { b: 'SYNCROS', search: 1, other: 1, otherRef: 1, i: [] },
  { b: 'CASTELLI', i: [ // ropa con el diseño del equipo: solo prenda y talla
    { n: 'Maillot corto del equipo', o: [['Talla', ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL']]] },
    { n: 'Maillot largo del equipo', o: [['Talla', ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL']]] },
    { n: 'Culote corto del equipo', o: [['Talla', ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL']]] },
    { n: 'Culote largo del equipo', o: [['Talla', ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL']]] },
    { n: 'Chaleco cortaviento del equipo', o: [['Talla', ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL']]] }
  ] },
  { b: 'NUTRINOVEX', i: [
    { n: 'Gel Longovit 360 (30 g de hidratos)', o: [['Sabor', ['Neutro', 'Cola', 'Fresa kiwi', 'Fresa plátano', 'Frutos del bosque', 'Lima limón', 'Mango mandarina', 'Manzana verde con cafeína', 'Sandía']], ['Formato', ['Unidad suelta', 'Caja de 24']]] },
    { n: 'Gel Longovit 360 (50 g de hidratos)', o: [['Sabor', ['Neutro', 'Fresa plátano', 'Frutos del bosque', 'Mango mandarina', 'Manzana verde con cafeína']], ['Formato', ['Unidad suelta', 'Caja de 18']]] },
    { n: 'Gel Longogel 360 PRO (cafeína 180 mg)', o: [['Sabor', ['Frambuesa', 'Limón menta', 'Plátano']], ['Formato', ['Unidad suelta', 'Caja de 18']]] },
    { n: 'Gel Prolance', o: [['Hidratos', ['30 g', '60 g']], ['Sabor', ['Frutos del bosque', 'Manzana verde']], ['Formato', ['Unidad suelta', 'Caja']]] },
    { n: 'Glucomin Hydrogel', o: [['Sabor', ['Neutro', 'Cítrico', 'Eucalipto mentol']], ['Formato', ['Unidad suelta', 'Caja de 18']]] },
    { n: 'Barrita Glucobar', o: [['Sabor', ['Fresa (magnesio)', 'Kiwi (magnesio)', 'Lima limón (magnesio)', 'Naranja (magnesio)', 'Sandía (magnesio)', 'Blue tropic (cafeína)', 'Cola (cafeína)', 'Manzana (cafeína)', 'Maracuyá mandarina (cafeína)', 'Fresa (sodio)', 'Grosella negra (sodio)', 'Plátano (sodio)', 'Sandía (sodio)']], ['Formato', ['Unidad suelta', 'Caja de 24']]] },
    { n: 'Barrita Longobar', o: [['Sabor', ['Plátano', 'Tarta de queso']], ['Formato', ['Unidad suelta', 'Caja de 24']]] },
    { n: 'Barrita ProteinBar', o: [['Sabor', ['Black Cookies', 'Nocciola']], ['Formato', ['Unidad suelta', 'Caja de 24']]] },
    { n: 'Bebida Longovit 360 Drink', o: [['Formato', ['Bolsa de 1.080 g', 'Monodosis suelta', 'Caja de 12 monodosis']], ['Sabor', ['Blue tropic', 'Limón menta', 'Mango maracuyá', 'Sandía']]] },
    { n: 'Bebida Longovit 360 Drink PRO (monodosis)', o: [['Sabor', ['Limón', 'Mandarina']], ['Formato', ['Monodosis suelta', 'Caja de 10 monodosis']]] },
    { n: 'Recuperador Suproplex Recovery 3.1', o: [['Formato', ['Bolsa de 1.000 g', 'Monodosis suelta', 'Caja de 12 monodosis']], ['Sabor', ['Chocolate', 'Fresa', 'Tropical']]] },
    { n: 'Sales Hidratein en polvo (600 g)', o: [['Sabor', ['Frutos del bosque', 'Lima limón', 'Naranja']]] },
    { n: 'Sales Hidratein efervescentes', o: [['Sabor', ['Cítrico', 'Frutos del bosque']]] },
    { n: 'Sales Hidratein en cápsulas', o: [['Formato', ['Bote de 120 cápsulas', 'Duplo suelto', 'Caja de 48 duplos']]] },
    { n: 'Cramp Rescuer', o: [['Sabor', ['Frambuesa limón', 'Hierbabuena regaliz']], ['Formato', ['Unidad suelta', 'Caja de 24']]] },
    { n: 'Nitrates + Citrulina (remolacha)', o: [['Formato', ['Unidad suelta', 'Caja de 24']]] },
    { n: 'Triple Magnesio', o: [['Formato', ['Bote de 120 cápsulas', 'Vial suelto', 'Caja de 24 viales']]] },
    { n: 'Magnesio 250 mg (lima limón)', o: [['Formato', ['Unidad suelta', 'Caja de 24']]] },
    { n: 'Cafeína + Taurina', o: [['Formato', ['Bote de 120 cápsulas', 'Duplo suelto', 'Caja de 48 duplos']]] },
    { n: 'Aminoglu (90 cápsulas)' },
    { n: 'Beta Alanina (120 cápsulas)' },
    { n: 'Creatina 200 Mesh (250 g)' },
    { n: 'Creatina + Beta Alanina (300 g)' },
    { n: 'Ferdygen Ferro Flash' },
    { n: 'Bidón Nutrinovex', o: [['Tamaño', ['550 ml', '750 ml']]] },
    { n: 'Gorra Trucker Nutrinovex azul' },
    { n: 'Soft Flask Nutrinovex 500 ml' },
    { n: 'Soft Cup Nutrinovex 200 ml' },
    { n: 'Shaker Nutrinovex 250 ml' },
    { n: 'Toalla Nutrinovex' }
  ] },
  { b: 'GALFER', i: [
    { n: 'Disco Shark (6 tornillos)', o: [['Diámetro', ['160 mm', '180 mm']]] },
    { n: 'Disco Wave (6 tornillos)', o: [['Diámetro', ['140 mm', '160 mm']]] },
    { n: 'Pastillas para SRAM Motive (rojas)' },
    { n: 'Pastillas para SRAM Red (negras)' },
    { n: 'Pastillas para Shimano Dura-Ace (azules)' }
  ] },
  { b: 'CHAOYANG', i: [
    { n: 'MTB Phantom Dry', o: [['Medida', ['29 x 2.30 (120 TPI)', '29 x 2.40 (próximamente)']]] },
    { n: 'MTB Phantom Wet', o: [['Medida', ['29 x 2.30 (120 TPI)']]] },
    { n: 'MTB Phantom Speed', o: [['Medida', ['29 x 2.30 (120 TPI)', '29 x 2.0']]] },
    { n: 'Gravel GP', o: [['Medida', ['700 x 40', '700 x 45']]] }
  ] },
  { b: 'MADEINN', i: [
    { n: 'Sugerencia', noqty: 1, t: [['Escribe tu sugerencia', 'Cuéntanos qué necesitas o qué mejorarías']] }
  ] },
  { b: 'ISB', i: [
    { n: 'Rodamiento', t: [['Número completo del rodamiento', 'Ej. 6902-2RS']] }
  ] },
  { b: 'GREZZY+', other: 1, i: [
    { n: 'Lubricante de cera Hyperlube Formula', o: [['Tamaño', ['30 ml', '125 ml', '500 ml']]] },
    { n: 'Lubricante de cera Hyperlube Graphene', o: [['Tamaño', ['30 ml', '125 ml', '500 ml']]] },
    { n: 'Lubricante de aceite Oil-Power Formula', o: [['Tamaño', ['30 ml', '125 ml', '500 ml']]] },
    { n: 'Lubricante de aceite Oil-Power Graphene', o: [['Tamaño', ['30 ml', '125 ml', '500 ml']]] },
    { n: 'Lubricante de suspensión Slider Formula 30 ml' },
    { n: 'Grasa Advance Pro Calcium 500 ml' },
    { n: 'Grasa de montaje Lithium White Paste 500 ml' },
    { n: 'Limpiador Supreme Cleaner 500 ml' },
    { n: 'Limpiador sin agua Waterless Formula', o: [['Tamaño', ['500 ml', '5 L']]] },
    { n: 'Limpiador E-Razer Formula', o: [['Tamaño', ['1 L', '5 L']]] },
    { n: 'Desengrasante Drivetrain Formula', o: [['Tamaño', ['500 ml', '5 L']]] },
    { n: 'Acabado Hydrofinish Formula 500 ml' },
    { n: 'Alcohol IPA Pure 99,9 %', o: [['Tamaño', ['500 ml', '2 L', '5 L']]] },
    { n: 'Esponja Microcell' },
    { n: 'Bayeta de microfibra doble tacto' },
    { n: 'Líquido tubeless TSF alta presión', o: [['Tamaño', ['500 ml', '5 L']]] },
    { n: 'Líquido tubeless TSF baja presión', o: [['Tamaño', ['500 ml', '5 L']]] },
    { n: 'Fondo de llanta tubeless', o: [['Ancho', ['22 mm', '25 mm', '27 mm', '31 mm', '35 mm']]] },
    { n: 'Válvula Presta Mousse Black', o: [['Largo', ['44 mm', '60 mm', '80 mm']]] },
    { n: 'Obuses de válvula Presta (10 uds.)', o: [['Color', ['Normal', 'Negro']]] },
    { n: 'Protector de cuadro transparente', o: [['Kit', ['10 piezas', '25 piezas (e-bike)']]] },
    { n: 'Rollo de film protector de cuadro (5 m)', o: [['Ancho', ['60 mm', '100 mm']]] }
  ] }
];
// Provincias por orden de código postal (01 Álava … 52 Melilla)
var MATERIAL_PROV = 'Álava,Albacete,Alicante,Almería,Ávila,Badajoz,Illes Balears,Barcelona,Burgos,Cáceres,Cádiz,Castellón,Ciudad Real,Córdoba,A Coruña,Cuenca,Girona,Granada,Guadalajara,Gipuzkoa,Huelva,Huesca,Jaén,León,Lleida,La Rioja,Lugo,Madrid,Málaga,Murcia,Navarra,Ourense,Asturias,Palencia,Las Palmas,Pontevedra,Salamanca,Santa Cruz de Tenerife,Cantabria,Segovia,Sevilla,Soria,Tarragona,Teruel,Toledo,Valencia,Valladolid,Bizkaia,Zamora,Zaragoza,Ceuta,Melilla'.split(',');
  /* CATALOGO-FIN */
  var SCOTT_DEMO = { v: 'demo2', s: [['S', 'M', 'L'], ['UNICA'], ['XS', 'S', 'M', 'L', 'XL'], ['40', '41', '42', '43', '44', '45'], ['70 mm', '80 mm']], a: [ // muestra: el catálogo entero solo lo da el servidor
    ['427252', 'CASCO CADENCE RC MIPS (CE)', [['0002', 'WHITE', 0]], 'SCOTT', 'Cascos'], ['427053', 'CASCO CENTRIC RC MIPS (CE)', [['0002', 'WHITE', 0]], 'SCOTT', 'Cascos'], ['426691', 'GAFAS DE SOL BLADE LS', [['0001', 'BLACK', 1], ['0002', 'WHITE', 1]], 'SCOTT', 'Gafas'],
    ['419385', 'GUANTE ULTD. SF', [['0001', 'BLACK', 2], ['8359', 'PORTOBELLO BEIGE', 2]], 'SCOTT', 'Guantes'], ['427838', 'ZAPATILLAS MTB RC ULTIMATE', [['0001', 'BLACK', 3], ['0002', 'WHITE', 3]], 'SCOTT', 'Zapatillas'], ['427837', 'ZAPATILLAS ROAD RC ULTIMATE', [['0002', 'WHITE', 3]], 'SCOTT', 'Zapatillas'],
    ['427493', 'MANILLAR IC-M100-SL1, 740MM', [['0135', 'BLACK MATT', 4]], 'SYNCROS', 'Manillares'], ['423513', 'PORTABIDON CAGE COUPE CAGE 1.0', [['0135', 'BLACK MATT', 1]], 'SYNCROS', 'Portabidones'], ['234805', 'PUÑOS SYNCROS SILICONE', [['0001', 'BLACK', 1]], 'SYNCROS', 'Puños'] ] };
  function mockAiPresets() { // respuestas de ejemplo de la lectura (también en window.__mockAiPresets para pruebas)
    var f = todayISO(); if (f > '2026-11-14') f = '2026-11-14';
    var base = function (o) { return { ok: true, remaining: 18, data: Object.assign({ legible: true, tipoDocumento: null, proveedor: null, nifEmisor: null, nifValido: null, numeroDocumento: null, fecha: null, total: null, moneda: 'EUR', iva: [], aNombreDelClub: null, concepto: null, notas: '', dudas: [] }, o) }; };
    var P = {
      factura1: base({ tipoDocumento: 'Factura completa', proveedor: 'Estación de Servicio El Pino S.L.', nifEmisor: 'B12345674', nifValido: true, numeroDocumento: 'F-2026-0412', fecha: f, total: 60.5, iva: [{ tipo: 21, base: 50, cuota: 10.5 }], aNombreDelClub: true, concepto: 'Diésel' }),
      factura2: base({ tipoDocumento: 'Factura completa', proveedor: 'Supermercados La Vega S.A.', nifEmisor: 'A28000727', nifValido: true, numeroDocumento: 'A-77310', fecha: f, total: 57.2, iva: [{ tipo: 10, base: 30, cuota: 3 }, { tipo: 21, base: 20, cuota: 4.2 }], aNombreDelClub: true, concepto: 'Supermercado' }),
      ticket: base({ tipoDocumento: 'Ticket / factura simplificada', proveedor: 'Bar Pepe', numeroDocumento: 'T-0087', fecha: f, total: 12.4, iva: [{ tipo: 10, base: 11.27, cuota: 1.13 }], aNombreDelClub: false, concepto: 'Comida' }),
      ilegible: base({ legible: false }),
      nodisponible: { ok: false, error: 'La lectura automática no está disponible', unavailable: true },
      chf: base({ tipoDocumento: 'Ticket / factura simplificada', proveedor: 'Migros Zürich', fecha: f, total: 45.3, moneda: 'CHF', concepto: 'Comida' })
    };
    window.__mockAiPresets = window.__mockAiPresets || P; return P;
  }
  function mockApi(body, onProgress) { // onProgress: en «submit» simula una subida por tramos (progreso real en producción vía XHR)
    return new Promise(function (res, rej) {
      (window.__mockLog = window.__mockLog || []).push({ action: body.action, env: body.env, pin: body.pin, data: body.data, files: (body.files || []).map(function (f) { return { name: f.name, mime: f.mime, len: String(f.base64 || '').length }; }) }); // solo demo: permite comprobar qué se envía
      var aiRes = null, delay = 350;
      if (body.action === 'submit' && onProgress && !window.__mockOffline) {
        var total = JSON.stringify(body).length, steps = 8, k = 0, tick = typeof window.__mockUploadMs === 'number' ? window.__mockUploadMs : 180;
        delay = steps * tick + 600;
        (function up() { k++; if (k < steps) { onProgress(Math.round(total * k / steps), total, false); setTimeout(up, tick); } else onProgress(total, total, true); })();
      }
      if (body.action === 'extract') { // lectura simulada: window.__mockAi (objeto o función(body, n) con la respuesta completa) y window.__mockAiDelay (ms o función(n))
        var aiN = window.__mockAiCalls = (window.__mockAiCalls || 0) + 1, aiR = window.__mockAi, aiD = window.__mockAiDelay;
        if (typeof aiR === 'function') aiR = aiR(body, aiN);
        aiRes = aiR || mockAiPresets().factura1; delay = typeof aiD === 'function' ? aiD(aiN) : (typeof aiD === 'number' ? aiD : 800);
      }
      setTimeout(function () {
        if (window.__mockOffline) return rej(netError('Sin conexión'));
        if (/^team/.test(body.action) || body.teamSession) { // v45: acceso personal simulado (cualquier correo, PIN 123456, código 111111)
          if (window.__mockLost && body.teamSession) return res({ ok: false, sessionError: true, error: 'Tu sesión ha caducado. Vuelve a entrar con tu correo y tu PIN.' });
          if (body.action === 'teamBatch') return Promise.all(body.items.map(function (a) { return mockApi({ action: a, teamSession: body.teamSession }); })).then(function (l) { res({ ok: true, batch: l }); });
          var meD = { name: 'Persona A', salary: false }; if (/^corredor/i.test(body.email || '') || (state.team && state.team.role === 'corredor')) meD = { name: 'Corredor C', salary: false, role: 'corredor', rider: true }; else if (/^mixto/i.test(body.email || '') || (state.team && state.team.name === 'Corredor D')) meD = { name: 'Corredor D', salary: false, rider: true }; // «mixto…»: corredor que también apunta gastos // demo: un correo que empieza por «corredor» entra como corredor
          if (body.action === 'teamCodeRequest') return res({ ok: true, message: 'Si ese correo es del equipo, te llegará un código en unos segundos. Caduca en 10 minutos.' });
          if (body.action === 'teamLogout') return res({ ok: true });
          if (body.action === 'teamLogin' && body.pin !== '123456') return res({ ok: false, error: 'Correo o PIN incorrectos. (modo demo: 123456)' });
          if (body.action === 'teamSetPin' && body.code !== '111111') return res({ ok: false, error: 'Código incorrecto. Te quedan 4 intentos. (modo demo: 111111)' });
          if (body.action === 'teamLogin' || body.action === 'teamSetPin' || body.action === 'teamMe') {
            return mockApi({ action: 'login', password: 'demo' }).then(function (r) { r.config.events = r.config.events.filter(function (e) { return e.id !== 'proy'; }); res({ ok: true, session: body.action === 'teamMe' ? undefined : 'd'.repeat(96), config: r.config, me: meD }); });
          }
          if (/^task/.test(body.action)) { // v60: tareas de carrera simuladas; las ve y cambia el staff, los corredores solo las suyas
            var carga = window.TAREAS_DEMO ? Promise.resolve() : new Promise(function (si) { var s = document.createElement('script'); s.src = 'demo-tareas.js'; s.onload = s.onerror = si; document.head.appendChild(s); });
            return carga.then(function () { return !window.TAREAS_DEMO ? { ok: false } : window.TAREAS_DEMO(body, { name: meD.name, can: meD.role !== 'corredor' }); }).then(res);
          }
          if (/^race/.test(body.action)) { // v57: carrera inventada; si existe demo-carreras.json (solo en local), los datos de verdad
            if (body.action === 'raceRanking') return fetch('demo-ranking.json').then(function (r) { if (!r.ok) throw 0; return r.json(); }).catch(function () { var h = []; for (var i = 0; i < 40; i++) h.push([new Date(Date.UTC(2026, 2, 31 + i * 7)).toISOString().slice(0, 10), Math.round(140 - i * 2 + 14 * Math.sin(i / 3)), 60 + i * 5]); return { fecha: '2026-12-29', total: 900, r: [{ app: 'Corredor D', n: 'Corredor D de Ejemplo', p: h[39][1], x: 255, h: h, res: [{ f: '2026-10-04', c: 'Maratón inventado', e: '', cl: 'Class 1', p: 2, x: 155, no: 0 }, { f: '2026-06-14', c: 'Otra carrera de ejemplo', e: '', cl: 'Class 1', p: 6, x: 100, no: 0 }] }] }; }).then(function (d) { res({ ok: true, v: 'r1', data: d }); });
            return fetch('demo-carreras.json').then(function (r) { if (!r.ok) throw 0; return r.json(); }).catch(function () { var p = []; for (var i = 0; i <= 60; i++) p.push([i, Math.round(400 + 260 * Math.sin(i / 7) + 90 * Math.sin(i / 2.3))]); return { v: 'd1', lists: {}, races: [{ id: 'ejemplo', nombre: 'Carrera de ejemplo', lugar: 'Sierra inventada', ini: '2027-01-21', fin: '2027-01-21', estado: 'completo', actualizado: '2026-12-29', etapas: [{ n: 1, nombre: 'Maratón', fecha: '2027-01-21', edicion: 2027, salida: '10:00', km: 60, desnivel: 1500, avit: [{ km: 20, que: 'Líquido y sólido' }, { km: 41, que: 'Líquido' }], perfil: p }] }] }; })
              .then(function (d) { if (body.action === 'races') return res(body.v === d.v ? { ok: true, same: true, v: d.v } : { ok: true, v: d.v, races: d.races, lists: d.lists }); var x = (d.data || {})[body.id + '-' + body.kind]; res(x ? { ok: true, data: x } : { ok: false, error: 'Todavía no hay datos' }); });
          }
          if (/^material/.test(body.action)) { // v54: pedir material simulado (window.__mockMailFail: el correo del director falla la primera vez)
            if (!meD.rider) return res({ ok: false, error: 'Este apartado es solo para corredores' });
            if (body.action === 'material') return res({ ok: true, catalog: MATERIAL, other: 'Otro artículo', prov: MATERIAL_PROV, scott: 'demo2', race: 'Carrera de ejemplo · 21–24 ene', email: 'corredor@ejemplo.es' });
            if (body.action === 'materialScott') return res(JSON.parse(JSON.stringify(Object.assign({ ok: true }, SCOTT_DEMO))));
            var mf = window.__mockMailFail; window.__mockMailFail = false; console.log('[demo] pedido de material', body); return res({ ok: true, id: 'M-DEMO-1', mailed: { director: !mf, rider: true }, email: 'corredor@ejemplo.es' });
          }
          if (/^doc/.test(body.action)) { // v46: documentación simulada
            var md = window.__mockDocs = window.__mockDocs || { items: [
              { kind: 'up', id: 'dni', title: 'DNI o NIE (las dos caras)', required: true, state: 'falta', sides: ['Anverso', 'Reverso'], needsDate: true, hint: 'Foto nítida de cada cara, sin reflejos.' },
              { kind: 'up', id: 'foto', title: 'Foto tipo carné', required: true, state: 'ok', date: '2026-12-10', sides: ['Foto'], hint: 'De frente, fondo claro.' },
              { kind: 'up', id: 'licencia', title: 'Licencia federativa 2027', required: true, state: 'pronto', date: '2026-12-01', expires: '2026-12-31', sides: ['Licencia'], needsDate: true, hint: 'La de la RFEC.' },
              { kind: 'up', id: 'cuenta', title: 'Certificado de titularidad de tu cuenta', required: true, state: 'falta', sides: ['Certificado'], hint: 'Lo descargas de tu banco.' },
              { kind: 'up', id: 'conducir', title: 'Carnet de conducir (las dos caras)', required: false, state: 'falta', sides: ['Anverso', 'Reverso'], needsDate: true, hint: 'Si conduces la furgoneta.' },
              { kind: 'sign', id: 'privacidad', title: 'Protección de datos personales', required: true, state: 'falta', intro: 'Te explicamos qué datos tuyos usa el club y para qué.' },
              { kind: 'sign', id: 'imagen', title: 'Consentimiento de uso de imagen', required: true, state: 'ok', date: '2026-12-12' },
              { kind: 'sign', id: 'material', recId: 'F-1', title: 'Acta de entrega de material · 15/12/2026', required: true, state: 'falta' }] };
            var cnt = function () { var need = md.items.filter(function (x) { return x.required; }); return { ok: true, name: meD.name, role: 'staff', items: md.items, total: need.length, done: need.filter(function (x) { return /ok|pronto|club/.test(x.state); }).length }; };
            var find = function () { return md.items.filter(function (x) { return x.id === body.docId && (x.recId || '') === (body.recId || ''); })[0]; };
            if (body.action === 'docsMine') return res(cnt());
            if (body.action === 'docUpload') { var u = find(); if (u.needsDate && !body.expires) return res({ ok: false, error: 'Indica la fecha de caducidad' }); u.state = 'ok'; u.date = todayISO(); u.expires = body.expires || ''; return res(Object.assign(cnt(), { saved: u.title })); }
            if (body.action === 'docSignStart') { if (body.sendCode) return res({ ok: true, sent: true, email: 'pe…@ejemplo.es' }); var g = find(); return res({ ok: true, id: g.id, title: g.title, intro: 'Léelo con calma. Si tienes dudas, pregunta antes de firmar.', accept: 'He leído este documento y lo acepto.', html: '<p>De una parte, <b>C.D. PROBIKES MORÓN</b>… (texto de ejemplo).</p><h2>1. Objeto</h2><p>Texto de ejemplo del documento «' + esc(g.title) + '».</p><ul><li>Punto uno.</li><li>Punto dos.</li></ul>', fields: g.id === 'privacidad' ? [{ id: 'leido', type: 'check', label: 'He leído la información sobre protección de datos', required: true }] : (g.id === 'material' ? [{ id: 'obs', type: 'area', label: 'Observaciones', required: false }] : []) }); }
            if (body.action === 'docSign') { if (body.code !== '111111') return res({ ok: false, error: 'Código incorrecto. Te quedan 4 intentos. (modo demo: 111111)' }); var s2 = find(); s2.state = s2.id === 'material' ? 'club' : 'ok'; s2.date = todayISO(); return res(Object.assign(cnt(), { signed: s2.title })); }
            return res({ ok: false, error: 'Demo' });
          }
          var b2 = Object.assign({}, body, { password: 'demo', pin: '123456' }); delete b2.teamSession;
          if (body.action === 'submit') { var pay = body.data.payer; b2.data = Object.assign({}, body.data, { person: pay === 'yo' ? meD.name : (pay === 'tarjeta' ? 'Tarjeta empresa' : 'Proveedor') }); }
          if (body.action === 'mine') { b2.person = meD.name; return mockApi(b2).then(function (r) { r.club = mockDb.filter(function (x) { return x.person !== meD.name && x.by === meD.name; }).map(function (x) { return { date: x.date, event: x.event, concept: x.concept, supplier: x.supplier, amount: x.amount, payer: x.person === 'Tarjeta empresa' ? 'Tarjeta del club' : 'Transferencia del club', status: x.person === 'Tarjeta empresa' ? 'No se liquida' : x.status }; }); r.clubTotal = r.club.reduce(function (t, x) { return t + Number(x.amount); }, 0); res(r); }); }
          return mockApi(b2).then(function (r) { if (body.action === 'submit' && r.ok) { var last = mockDb[mockDb.length - 1]; if (last) last.by = meD.name; } res(r); });
        }
        if (body.password !== 'demo') return res({ ok: false, error: 'Clave incorrecta (modo demo: usa "demo")' });
        if (body.action === 'extract') { if (!body.files || !body.files.length) return res({ ok: false, error: 'Faltan archivos', unavailable: false }); return res(JSON.parse(JSON.stringify(aiRes))); }
        if (['pin', 'submit', 'mine'].indexOf(body.action) >= 0 && (body.action === 'submit' ? body.data.person : body.person) !== 'Tarjeta empresa' && body.pin !== '123456') return res({ ok: false, pinError: true, error: 'PIN incorrecto (modo demo: 123456)' });
        if (body.action === 'pin') return res({ ok: true, salary: body.person === 'Persona A' });
        if (body.action === 'submit' && window.__mockDup && !body.force) return res({ ok: false, duplicate: true, message: 'Ya hay un gasto igual (demo).' });
        if (body.action === 'login') return res({ ok: true, config: { ai: !window.__mockNoAi, docTypes: Array.isArray(window.__mockDocTypes) ? window.__mockDocTypes : undefined, // window.__mockDocTypes: lista de tipos de documento para probar los chips extra
          persons: ['Tarjeta empresa', 'Persona A', 'Persona B', 'Persona C'].map(function (n) { return { name: n, reimbursable: n !== 'Tarjeta empresa', noPin: n === 'Tarjeta empresa' }; }),
          events: [{ id: 'e1', label: 'Evento de ejemplo 1', quarter: 1 }, { id: 'e2', label: 'Evento de ejemplo 2', quarter: 2 }, { id: 'proy', label: 'Proyecto de ejemplo (todo el año)', quarter: 0, project: true }, { id: 'general', label: 'Gastos generales (sin evento)', quarter: 0 }],
          concepts: ['Vuelos/Barco', 'Diésel', 'Peajes/Parking', 'Comida', 'Hotel/Apartamentos', 'Supermercado', 'Otros', 'Honorarios profesionales', 'Media/Filmaker', 'Social media'],
          irpfConcepts: ['Honorarios profesionales', 'Media/Filmaker', 'Social media'],
          ivaDefaults: { 'Diésel': '21', 'Peajes/Parking': '21', 'Hotel/Apartamentos': '10', 'Comida': '10', 'Coche de alquiler': '21' } } });
        if (body.action === 'submit') {
          var dup = mockDb.filter(function (x) { return x.clientId === body.clientId; })[0]; if (dup) return res({ ok: true, id: dup.id, already: true, reimbursable: dup.reimb });
          var id = 'DEMO-' + (mockDb.length + 1), reimb = body.data.person !== 'Tarjeta empresa';
          var evLabel = { e1: 'Evento de ejemplo 1', e2: 'Evento de ejemplo 2', proy: 'Proyecto de ejemplo (todo el año)', general: 'Gastos generales (sin evento)' }[body.data.eventId] || body.data.eventId; // como el servidor real: «mine» devuelve la etiqueta del evento
          mockDb.push({ id: id, clientId: body.clientId, reimb: reimb, date: body.data.date, event: evLabel, concept: body.data.concept, supplier: body.data.supplier, amount: body.data.amount, person: body.data.person, status: reimb ? 'Pendiente' : 'No aplica', paidOn: '' });
          console.log('[demo] gasto guardado', id, body.data); return res({ ok: true, id: id, reimbursable: reimb, auto: !!window.__mockAuto });
        }
        if (body.action === 'mine') {
          var mine = mockDb.filter(function (x) { return x.person === body.person; }), sum = function (st) { return mine.filter(function (x) { return x.status === st; }).reduce(function (a, x) { return a + x.amount; }, 0); };
          return res({ ok: true, person: body.person, reimbursable: body.person !== 'Tarjeta empresa', pending: sum('Pendiente'), paid: sum('Liquidado'), total: mine.reduce(function (a, x) { return a + x.amount; }, 0), count: mine.length,
            items: mine.map(function (x) { return { date: x.date, event: x.event, concept: x.concept, supplier: x.supplier, amount: x.amount, status: x.status, paidOn: x.paidOn || '', review: x.review || '', reviewNote: x.reviewNote || '' }; }) });
        }
        res({ ok: false, error: 'Acción desconocida' });
      }, delay);
    });
  }
  return { mockApi: mockApi, mockAiPresets: mockAiPresets };
};
