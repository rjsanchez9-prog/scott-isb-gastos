/* Detección de los bordes de un ticket o factura y recorte con corrección de perspectiva.
   Sin dependencias: todo se calcula en el móvil y la imagen no se envía a ningún servicio externo.
   Pasos: gris + suavizado → umbral de Otsu (el papel es más claro que el fondo) → mayor zona clara →
   envolvente convexa → cuadrilátero que la encierra → (el usuario puede ajustar las esquinas) → recorte con perspectiva. */
(function (root) {
  'use strict';

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function dist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }
  function cross(o, a, b) { return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); }

  function toGray(d, n) {
    var g = new Uint8Array(n), i, j;
    for (i = 0, j = 0; j < n; i += 4, j++) g[j] = (299 * d[i] + 587 * d[i + 1] + 114 * d[i + 2]) / 1000;
    return g;
  }

  function boxBlur(g, w, h, r) {
    var t = new Uint8Array(w * h), o = new Uint8Array(w * h), k = 2 * r + 1, x, y, s, row;
    for (y = 0; y < h; y++) {
      row = y * w; s = 0;
      for (x = -r; x <= r; x++) s += g[row + clamp(x, 0, w - 1)];
      for (x = 0; x < w; x++) { t[row + x] = s / k; s += g[row + Math.min(x + r + 1, w - 1)] - g[row + Math.max(x - r, 0)]; }
    }
    for (x = 0; x < w; x++) {
      s = 0;
      for (y = -r; y <= r; y++) s += t[clamp(y, 0, h - 1) * w + x];
      for (y = 0; y < h; y++) { o[y * w + x] = s / k; s += t[Math.min(y + r + 1, h - 1) * w + x] - t[Math.max(y - r, 0) * w + x]; }
    }
    return o;
  }

  function otsu(g) {
    var hist = new Float64Array(256), n = g.length, i, sum = 0, sumB = 0, wB = 0, wF, best = 0, thr = 127, mB, mF, between;
    for (i = 0; i < n; i++) hist[g[i]]++;
    for (i = 0; i < 256; i++) sum += i * hist[i];
    for (i = 0; i < 256; i++) {
      wB += hist[i]; if (!wB) continue;
      wF = n - wB; if (!wF) break;
      sumB += i * hist[i]; mB = sumB / wB; mF = (sum - sumB) / wF;
      between = wB * wF * (mB - mF) * (mB - mF);
      if (between > best) { best = between; thr = i; }
    }
    return thr;
  }

  /* Zonas claras conectadas (4 vecinos). Devuelve la etiqueta de cada píxel y el tamaño de cada zona. */
  function components(mask, w, h) {
    var n = w * h, lab = new Int32Array(n), stack = new Int32Array(n), comps = [], p, sp, q, x, id = 0, size;
    for (p = 0; p < n; p++) {
      if (!mask[p] || lab[p]) continue;
      id++; size = 0; sp = 0; stack[sp++] = p; lab[p] = id;
      while (sp) {
        q = stack[--sp]; size++; x = q % w;
        if (x > 0 && mask[q - 1] && !lab[q - 1]) { lab[q - 1] = id; stack[sp++] = q - 1; }
        if (x < w - 1 && mask[q + 1] && !lab[q + 1]) { lab[q + 1] = id; stack[sp++] = q + 1; }
        if (q >= w && mask[q - w] && !lab[q - w]) { lab[q - w] = id; stack[sp++] = q - w; }
        if (q < n - w && mask[q + w] && !lab[q + w]) { lab[q + w] = id; stack[sp++] = q + w; }
      }
      comps.push({ id: id, size: size });
    }
    return { lab: lab, comps: comps };
  }

  function hull(pts) {
    pts.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    var lo = [], up = [], i, p;
    for (i = 0; i < pts.length; i++) { p = pts[i]; while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (i = pts.length - 1; i >= 0; i--) { p = pts[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
    lo.pop(); up.pop();
    return lo.concat(up);
  }

  /* Quita, uno a uno, los vértices que menos aportan (triángulo de menor área) hasta quedar 4. */
  function reduceTo(poly, n) {
    poly = poly.slice();
    var i, a, b, c, min, mi, ar;
    while (poly.length > n) {
      min = Infinity; mi = 0;
      for (i = 0; i < poly.length; i++) {
        a = poly[(i + poly.length - 1) % poly.length]; b = poly[i]; c = poly[(i + 1) % poly.length];
        ar = Math.abs(cross(a, b, c));
        if (ar < min) { min = ar; mi = i; }
      }
      poly.splice(mi, 1);
    }
    return poly;
  }

  /* Cuadrilátero con las mismas direcciones de lado que q pero desplazado hasta contener todos los puntos: no recorta nada. */
  function enclose(q, pts) {
    var lines = [], out = [], i, j, k, e, n, d, len, p, a, b, den, t;
    for (i = 0; i < 4; i++) {
      j = (i + 1) % 4; e = [q[j][0] - q[i][0], q[j][1] - q[i][1]]; len = Math.hypot(e[0], e[1]) || 1;
      e = [e[0] / len, e[1] / len]; n = [e[1], -e[0]]; d = 0;
      for (k = 0; k < pts.length; k++) { p = pts[k]; d = Math.max(d, (p[0] - q[i][0]) * n[0] + (p[1] - q[i][1]) * n[1]); }
      lines.push({ p: [q[i][0] + n[0] * d, q[i][1] + n[1] * d], e: e });
    }
    for (i = 0; i < 4; i++) {
      a = lines[(i + 3) % 4]; b = lines[i]; den = a.e[0] * b.e[1] - a.e[1] * b.e[0];
      if (Math.abs(den) < 1e-3) { out.push(q[i]); continue; }
      t = ((b.p[0] - a.p[0]) * b.e[1] - (b.p[1] - a.p[1]) * b.e[0]) / den;
      out.push([a.p[0] + a.e[0] * t, a.p[1] + a.e[1] * t]);
    }
    return out;
  }

  /* Orden en pantalla, sentido horario: arriba-izquierda, arriba-derecha, abajo-derecha, abajo-izquierda. */
  function order(q) {
    var cx = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, cy = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4, s, i, tl = 0;
    s = q.slice().sort(function (a, b) { return Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx); });
    for (i = 1; i < 4; i++) if (s[i][0] + s[i][1] < s[tl][0] + s[tl][1]) tl = i;
    return [s[tl], s[(tl + 1) % 4], s[(tl + 2) % 4], s[(tl + 3) % 4]];
  }

  function polyArea(p) {
    var a = 0, i, j;
    for (i = 0; i < p.length; i++) { j = (i + 1) % p.length; a += p[i][0] * p[j][1] - p[j][0] * p[i][1]; }
    return Math.abs(a) / 2;
  }
  function isConvex(p) {
    var s = 0, i, c;
    for (i = 0; i < p.length; i++) {
      c = cross(p[i], p[(i + 1) % p.length], p[(i + 2) % p.length]);
      if (Math.abs(c) < 1e-6) return false;
      if (!s) s = c > 0 ? 1 : -1; else if ((c > 0 ? 1 : -1) !== s) return false;
    }
    return true;
  }

  function defaultQuad(w, h) {
    var mx = w * 0.06, my = h * 0.06;
    return [[mx, my], [w - mx, my], [w - mx, h - my], [mx, h - my]];
  }

  /* Cierra los huecos que deja el texto oscuro dentro del papel y quita motas: mayoría en una ventana de 7x7. */
  function smooth(mask, w, h) {
    var n = w * h, t = new Uint8Array(n), i;
    for (i = 0; i < n; i++) t[i] = mask[i] ? 255 : 0;
    t = boxBlur(t, w, h, 3);
    for (i = 0; i < n; i++) mask[i] = t[i] > 100 ? 1 : 0;
    return mask;
  }

  /* Qué parte del borde del cuadrilátero es un borde de verdad (más claro dentro que fuera, a 3 px de distancia).
     Lo que cae sobre el marco de la foto no cuenta en contra. Una zona de luz difusa tiene un borde flojo: se descarta. */
  function edgeCoverage(g, w, h, q) {
    var ok = 0, tot = 0, meas = 0, i, j, k, len, steps, e, nx, ny, px, py, ix, iy, ox, oy, off = 3;
    for (i = 0; i < 4; i++) {
      j = (i + 1) % 4; len = dist(q[i], q[j]); steps = Math.max(2, Math.round(len / 2));
      e = [(q[j][0] - q[i][0]) / (len || 1), (q[j][1] - q[i][1]) / (len || 1)]; nx = e[1]; ny = -e[0]; // hacia fuera en sentido horario
      for (k = 0; k < steps; k++) {
        px = q[i][0] + (q[j][0] - q[i][0]) * (k + 0.5) / steps; py = q[i][1] + (q[j][1] - q[i][1]) * (k + 0.5) / steps;
        ox = Math.round(px + nx * off); oy = Math.round(py + ny * off); ix = Math.round(px - nx * off); iy = Math.round(py - ny * off);
        tot++;
        if (ox < 0 || oy < 0 || ox >= w || oy >= h || ix < 0 || iy < 0 || ix >= w || iy >= h) continue; // sobre el marco de la foto: no se puede medir
        meas++;
        if (g[iy * w + ix] - g[oy * w + ox] >= 5) ok++;
      }
    }
    return { cov: meas ? ok / meas : 0, measured: tot ? meas / tot : 0 };
  }

  /* Mejor documento candidato dentro de una máscara de zonas claras: { quad, score } o null. */
  /* Un papel no es una tira: lado corto de al menos el 6 % de la foto y proporción de hasta 1:9. */
  function papery(q, w, h) {
    var a = (dist(q[0], q[1]) + dist(q[3], q[2])) / 2, b = (dist(q[0], q[3]) + dist(q[1], q[2])) / 2, lo = Math.min(a, b), hi = Math.max(a, b);
    return lo >= 0.06 * Math.min(w, h) && hi <= 9 * lo;
  }

  var DBG = null;
  function bestInMask(mask, g, w, h) {
    var n = w * h, cc = components(mask, w, h), list = [], best = null, x, y, p, lab = cc.lab;
    cc.comps.forEach(function (c) { if (c.size >= n * 0.025 && c.size <= n * 0.96) list.push(c); });
    list.sort(function (a, b) { return b.size - a.size; });
    list.slice(0, 3).forEach(function (c) {
      var pts = [], hl, q, cx = 0, cy = 0, area, fill, cov, ec, score;
      for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
        p = y * w + x;
        if (lab[p] !== c.id) continue;
        if (x === 0 || y === 0 || x === w - 1 || y === h - 1 || lab[p - 1] !== c.id || lab[p + 1] !== c.id || lab[p - w] !== c.id || lab[p + w] !== c.id) pts.push([x, y]);
      }
      hl = hull(pts);
      if (hl.length < 4) return;
      q = enclose(reduceTo(hl, 4), hl);
      q.forEach(function (v) { cx += v[0] / 4; cy += v[1] / 4; });
      q = order(q.map(function (v) { return [clamp(cx + (v[0] - cx) * 1.012, 0, w), clamp(cy + (v[1] - cy) * 1.012, 0, h)]; }));
      area = polyArea(q);
      if (DBG) DBG.push({ size: +(c.size / n).toFixed(3), area: +(area / n).toFixed(3), convex: isConvex(q), fill: +(c.size / area).toFixed(2), q: q.map(function (v) { return [Math.round(v[0]), Math.round(v[1])]; }) });
      if (!isConvex(q) || area < n * 0.025 || area > n * 0.97 || !papery(q, w, h)) return;
      fill = Math.min(1, c.size / area);
      if (fill < 0.55) return;
      ec = edgeCoverage(g, w, h, q); cov = ec.cov;
      if (DBG) { DBG[DBG.length - 1].cov = +cov.toFixed(2); DBG[DBG.length - 1].meas = +ec.measured.toFixed(2); }
      score = cov * fill * Math.pow(area / n, 0.3);
      if (cov >= 0.6 && ec.measured >= 0.3 && (!best || score > best.score)) best = { quad: q, score: score };
    });
    return best;
  }

  /* img: { data: RGBA, width, height } (conviene reducida, ~400 px). Devuelve { found, quad } en coordenadas de img.
     Prueba varias formas de separar el papel del fondo (umbral global, umbral local por si hay luz desigual) y se
     queda con la que tiene el borde más nítido. Si ninguna convence, found = false (no afirma lo que no ve). */
  function detect(img) {
    var w = img.width, h = img.height, n = w * h, i, g = boxBlur(toGray(img.data, n), w, h, 2), t = otsu(g);
    var bg = boxBlur(g, w, h, Math.max(8, Math.round(Math.max(w, h) * 0.15))), masks = [], m, res, best = null;
    m = new Uint8Array(n); for (i = 0; i < n; i++) m[i] = g[i] > t ? 1 : 0; masks.push(m);
    m = new Uint8Array(n); for (i = 0; i < n; i++) m[i] = g[i] > bg[i] * 1.06 + 2 ? 1 : 0; masks.push(m);
    m = new Uint8Array(n); for (i = 0; i < n; i++) m[i] = g[i] > bg[i] * 1.12 + 4 ? 1 : 0; masks.push(m);
    m = new Uint8Array(n); for (i = 0; i < n; i++) m[i] = g[i] > Math.min(250, t + 18) ? 1 : 0; masks.push(m);
    masks.forEach(function (mk) { res = bestInMask(smooth(mk, w, h), g, w, h); if (res && (!best || res.score > best.score)) best = res; });
    return best ? { found: true, quad: best.quad } : { found: false, quad: defaultQuad(w, h) };
  }

  /* Tamaño de la imagen recortada: el que tiene el documento en la foto, sin pasar de maxSide ni de maxPixels. */
  function outputSize(q, maxSide, maxPixels) {
    var w = Math.max(dist(q[0], q[1]), dist(q[3], q[2])), h = Math.max(dist(q[0], q[3]), dist(q[1], q[2]));
    var s = Math.min(1, maxSide / Math.max(w, h), Math.sqrt(maxPixels / (w * h)));
    return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)) };
  }

  /* Transformación proyectiva del cuadrado unidad al cuadrilátero q (Heckbert). */
  function mapper(q) {
    var x0 = q[0][0], y0 = q[0][1], x1 = q[1][0], y1 = q[1][1], x2 = q[2][0], y2 = q[2][1], x3 = q[3][0], y3 = q[3][1];
    var dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
    var det = dx1 * dy2 - dx2 * dy1, g = 0, h = 0;
    if (Math.abs(dx3) > 1e-9 || Math.abs(dy3) > 1e-9) { g = (dx3 * dy2 - dx2 * dy3) / det; h = (dx1 * dy3 - dx3 * dy1) / det; }
    return { a: x1 - x0 + g * x1, b: x3 - x0 + h * x3, c: x0, d: y1 - y0 + g * y1, e: y3 - y0 + h * y3, f: y0, g: g, h: h };
  }

  /* Recorta y endereza: src es RGBA de sw×sh; q = esquinas (arriba-izq, arriba-der, abajo-der, abajo-izq). */
  function warp(src, sw, sh, q, ow, oh) {
    var m = mapper(q), out = new Uint8ClampedArray(ow * oh * 4), o = 0, i, j, c, u, v, den, x, y, x0, y0, fx, fy, p, r, top, bot;
    r = sw * 4;
    for (j = 0; j < oh; j++) {
      v = (j + 0.5) / oh;
      for (i = 0; i < ow; i++) {
        u = (i + 0.5) / ow; den = m.g * u + m.h * v + 1;
        x = clamp((m.a * u + m.b * v + m.c) / den - 0.5, 0, sw - 1.001); y = clamp((m.d * u + m.e * v + m.f) / den - 0.5, 0, sh - 1.001);
        x0 = x | 0; y0 = y | 0; fx = x - x0; fy = y - y0; p = (y0 * sw + x0) * 4;
        for (c = 0; c < 3; c++) {
          top = src[p + c] + (src[p + 4 + c] - src[p + c]) * fx;
          bot = src[p + r + c] + (src[p + r + 4 + c] - src[p + r + c]) * fx;
          out[o + c] = top + (bot - top) * fy;
        }
        out[o + 3] = 255; o += 4;
      }
    }
    return out;
  }

  var api = { _debug: function (on) { DBG = on ? [] : null; return DBG; }, detect: detect, warp: warp, outputSize: outputSize, defaultQuad: defaultQuad, isConvex: isConvex, polyArea: polyArea, mapper: mapper };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.Scan = api;
})(typeof window !== 'undefined' ? window : this);
