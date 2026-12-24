/* Meshsmith — image to mesh gradient. Client-side only: no uploads, no network calls.
   Control set, ranges, steps and defaults measured from photogradient.com on 24 Dec 2026
   (scrape in Drive, notes/measurements.md). The renderer here is our own. */
(function () {
  'use strict';

  var STYLES = [
    { id: 'sharp', name: 'Sharp Bézier', power: 3.4, layout: 'mesh', warp: true },
    { id: 'soft', name: 'Soft Bézier', power: 1.45, layout: 'mesh', warp: true },
    { id: 'mesh-static', name: 'Mesh Static', power: 2.6, layout: 'grid', warp: false },
    { id: 'mesh-grid', name: 'Mesh Grid', power: 2.2, layout: 'grid', warp: true },
    { id: 'simple', name: 'Simple', power: 1.9, layout: 'line', warp: true }
  ];

  var WARPS = ['Simplex Noise', 'Circular', 'Value Noise', 'Worley Noise', 'FBM Noise',
    'Voronoi Noise', 'Domain Warping', 'Waves', 'Smooth Noise', 'Oval', 'Rows', 'Columns',
    'Flat', 'Gravity'];

  var PRESETS = [
    ['#EB4679', '#051681', '#EE7F7D', '#265BC9', '#C25EA5', '#7961D3'],
    ['#92B3C9', '#C6D1D1', '#7B8E54', '#F66E56', '#F96656', '#F3F4EC'],
    ['#2483A5', '#E0B94B', '#477459', '#C45408', '#6E9091', '#EFE3D1', '#E4D5B9'],
    ['#0F2F65', '#E687D8', '#347BD1', '#6890E2', '#07265C', '#A88BDF']
  ];

  var MAX_COLOURS = 10;
  var MAX_EXPORT = 8192;
  var PREVIEW_MAX = 648;

  var state = {
    colours: [],
    styleIndex: 0,
    warpIndex: 10,
    warp: 0.4,
    warpSize: 1,
    noise: 0.08,
    width: 648,
    height: 648,
    scale: 1,
    seed: 4211,
    points: null,
    pointsTouched: false,
    image: null,
    imageName: ''
  };

  var canvas = document.getElementById('canvas');
  var pending = null;

  /* ---------------- deterministic noise ---------------- */
  function hash2(x, y, seed) {
    var h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 362437);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  }
  function smooth(t) { return t * t * (3 - 2 * t); }

  function vnoise(x, y, seed) {
    var xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    var u = smooth(xf), v = smooth(yf);
    var a = hash2(xi, yi, seed), b = hash2(xi + 1, yi, seed);
    var c = hash2(xi, yi + 1, seed), d = hash2(xi + 1, yi + 1, seed);
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  }

  function grad(ix, iy, seed) {
    var a = hash2(ix, iy, seed) * Math.PI * 2;
    return [Math.cos(a), Math.sin(a)];
  }
  function perlin(x, y, seed) {
    var x0 = Math.floor(x), y0 = Math.floor(y), xf = x - x0, yf = y - y0;
    var u = smooth(xf), v = smooth(yf);
    var g00 = grad(x0, y0, seed), g10 = grad(x0 + 1, y0, seed);
    var g01 = grad(x0, y0 + 1, seed), g11 = grad(x0 + 1, y0 + 1, seed);
    var n00 = g00[0] * xf + g00[1] * yf;
    var n10 = g10[0] * (xf - 1) + g10[1] * yf;
    var n01 = g01[0] * xf + g01[1] * (yf - 1);
    var n11 = g11[0] * (xf - 1) + g11[1] * (yf - 1);
    var nx0 = n00 * (1 - u) + n10 * u, nx1 = n01 * (1 - u) + n11 * u;
    return (nx0 * (1 - v) + nx1 * v) * 1.4;
  }
  function fbm(x, y, seed, oct) {
    var sum = 0, amp = 0.5, f = 1;
    for (var i = 0; i < (oct || 4); i++) {
      sum += perlin(x * f, y * f, seed + i * 31) * amp;
      amp *= 0.5; f *= 2.02;
    }
    return sum;
  }
  function worley(x, y, seed) {
    var xi = Math.floor(x), yi = Math.floor(y), best = 9, second = 9;
    for (var oy = -1; oy <= 1; oy++) {
      for (var ox = -1; ox <= 1; ox++) {
        var cx = xi + ox, cy = yi + oy;
        var px = cx + hash2(cx, cy, seed), py = cy + hash2(cx, cy, seed + 91);
        var d = Math.sqrt((px - x) * (px - x) + (py - y) * (py - y));
        if (d < best) { second = best; best = d; } else if (d < second) { second = d; }
      }
    }
    return [best, second - best];
  }

  /* ---------------- warp field: 14 shapes ---------------- */
  function warpAt(u, v) {
    var shape = WARPS[state.warpIndex];
    if (shape === 'Flat') return [0, 0];
    var amp = state.warp * 0.24;
    if (amp === 0) return [0, 0];
    var f = 0.6 + state.warpSize * 1.5;
    var s = state.seed;
    var cx = u - 0.5, cy = v - 0.5, d, dx = 0, dy = 0, w, ring;

    if (shape === 'Simplex Noise') {
      dx = perlin(u * f * 3.1, v * f * 3.1, s) * amp;
      dy = perlin(u * f * 3.1 + 11.3, v * f * 3.1 + 7.7, s + 3) * amp;
    } else if (shape === 'Value Noise') {
      dx = (vnoise(u * f * 3.4, v * f * 3.4, s) - 0.5) * 2 * amp;
      dy = (vnoise(u * f * 3.4 + 17.1, v * f * 3.4 + 5.3, s + 5) - 0.5) * 2 * amp;
    } else if (shape === 'Smooth Noise') {
      dx = perlin(u * f * 1.15, v * f * 1.15, s) * amp * 1.4;
      dy = perlin(u * f * 1.15 + 3.9, v * f * 1.15 + 9.1, s + 2) * amp * 1.4;
    } else if (shape === 'FBM Noise') {
      dx = fbm(u * f * 2.2, v * f * 2.2, s, 4) * amp * 1.1;
      dy = fbm(u * f * 2.2 + 6.3, v * f * 2.2 + 2.7, s + 13, 4) * amp * 1.1;
    } else if (shape === 'Worley Noise') {
      w = worley(u * f * 3.2, v * f * 3.2, s);
      dx = (w[0] - 0.5) * amp * 1.2;
      dy = (w[1] - 0.35) * amp * 1.2;
    } else if (shape === 'Voronoi Noise') {
      w = worley(u * f * 2.6, v * f * 2.6, s + 7);
      dx = (w[1] - 0.3) * amp * 1.6;
      dy = (w[0] - 0.4) * amp * 1.6;
    } else if (shape === 'Domain Warping') {
      var q1 = fbm(u * f * 2, v * f * 2, s, 2);
      var q2 = fbm(u * f * 2 + 5.2, v * f * 2 + 1.3, s + 11, 2);
      dx = fbm(u * f * 2 + 4 * q1, v * f * 2 + 4 * q2, s + 23, 2) * amp * 1.2;
      dy = fbm(u * f * 2 + 4 * q2 + 3.1, v * f * 2 + 4 * q1 + 1.7, s + 41, 2) * amp * 1.2;
    } else if (shape === 'Circular') {
      d = Math.sqrt(cx * cx + cy * cy) + 1e-6;
      ring = Math.sin(d * f * 9) * amp;
      dx = (cx / d) * ring; dy = (cy / d) * ring;
    } else if (shape === 'Oval') {
      var ex = cx * 1.7, ey = cy * 0.75;
      d = Math.sqrt(ex * ex + ey * ey) + 1e-6;
      var orr = Math.sin(d * f * 8) * amp;
      dx = (ex / d) * orr; dy = (ey / d) * orr;
    } else if (shape === 'Waves') {
      dx = Math.sin((v * f * 2.2 + u * 0.7) * Math.PI * 2) * amp * 0.9;
      dy = Math.cos((u * f * 1.8 + v * 0.5) * Math.PI * 2) * amp * 0.9;
    } else if (shape === 'Rows') {
      dy = Math.sin((v * f * 4 + 0.15) * Math.PI * 2) * amp;
    } else if (shape === 'Columns') {
      dx = Math.sin((u * f * 4 + 0.15) * Math.PI * 2) * amp;
    } else if (shape === 'Gravity') {
      d = Math.sqrt(cx * cx + cy * cy) + 1e-6;
      var pull = (1 - Math.min(1, d * 1.6)) * amp * 1.6;
      dx = -(cx / d) * pull; dy = -(cy / d) * pull;
    }
    return [dx, dy];
  }

  /* ---------------- colour helpers ---------------- */
  function hexToRgb(hex) {
    var h = String(hex || '').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (!/^[0-9a-fA-F]{6}$/.test(h)) return [0, 0, 0];
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  function rgbToHex(r, g, b) {
    function p(v) { var s = Math.max(0, Math.min(255, Math.round(v))).toString(16); return s.length === 1 ? '0' + s : s; }
    return '#' + p(r) + p(g) + p(b);
  }
  function luminance(c) { return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }
  function saturation(c) { var mx = Math.max(c[0], c[1], c[2]), mn = Math.min(c[0], c[1], c[2]); return mx === 0 ? 0 : (mx - mn) / mx; }
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  /* ---------------- palette from a photo (k-means) ---------------- */
  function extractPalette(img, k) {
    k = k || 6;
    var S = 72, c = document.createElement('canvas');
    c.width = S; c.height = S;
    var g = c.getContext('2d');
    g.drawImage(img, 0, 0, S, S);
    var data = g.getImageData(0, 0, S, S).data, pixels = [];
    for (var i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 160) continue;
      var p = [data[i], data[i + 1], data[i + 2]];
      var lum = luminance(p);
      if (lum > 246 || lum < 9) continue;
      pixels.push(p);
    }
    if (!pixels.length) return null;
    k = Math.min(k, Math.max(2, pixels.length));

    var vivid = pixels.filter(function (q) { return saturation(q) > 0.18; });
    var pool = vivid.length >= k ? vivid : pixels;
    var rnd = mulberry32(20261224), centres = [];
    for (var s = 0; s < k; s++) centres.push(pool[Math.floor(rnd() * pool.length)].slice());

    for (var it = 0; it < 12; it++) {
      var sums = [], counts = [];
      for (var j = 0; j < k; j++) { sums.push([0, 0, 0]); counts.push(0); }
      for (var q = 0; q < pixels.length; q++) {
        var px = pixels[q], best = 0, bestD = Infinity;
        for (var m = 0; m < k; m++) {
          var dr = px[0] - centres[m][0], dg = px[1] - centres[m][1], db = px[2] - centres[m][2];
          var dd = dr * dr + dg * dg + db * db;
          if (dd < bestD) { bestD = dd; best = m; }
        }
        sums[best][0] += px[0]; sums[best][1] += px[1]; sums[best][2] += px[2]; counts[best]++;
      }
      for (var n = 0; n < k; n++) {
        if (counts[n]) { centres[n][0] = sums[n][0] / counts[n]; centres[n][1] = sums[n][1] / counts[n]; centres[n][2] = sums[n][2] / counts[n]; }
      }
    }

    var out = [];
    centres.forEach(function (cc) {
      var dup = out.some(function (o) { return Math.abs(o[0] - cc[0]) + Math.abs(o[1] - cc[1]) + Math.abs(o[2] - cc[2]) < 24; });
      if (!dup) out.push(cc);
    });
    out.sort(function (a, b) { return luminance(a) - luminance(b); });
    if (!out.length) return null;
    var read = out.length;
    var shades = [1.55, 0.52, 1.95, 0.34, 1.25, 0.72], guard = 0;
    while (out.length < 3 && guard < 6) {
      var src = out[guard % read], up = shades[guard % shades.length];
      out.push([src[0] * up + 6, src[1] * up + 6, src[2] * up + 6]);
      guard++;
    }
    out.sort(function (a, b) { return luminance(a) - luminance(b); });
    var hexes = out.map(function (cc) { return rgbToHex(cc[0], cc[1], cc[2]); });
    hexes.read = read;
    return hexes;
  }

  /* ---------------- point layouts ---------------- */
  function layoutPoints() {
    var n = state.colours.length;
    var style = STYLES[state.styleIndex];
    var rnd = mulberry32(state.seed);
    var pts = [], i, t;
    if (style.layout === 'line') {
      for (i = 0; i < n; i++) {
        t = n === 1 ? 0.5 : i / (n - 1);
        pts.push({ x: 0.1 + 0.8 * t, y: 0.12 + 0.76 * t });
      }
    } else if (style.layout === 'grid') {
      var cols = Math.ceil(Math.sqrt(n)), rows = Math.ceil(n / cols);
      for (i = 0; i < n; i++) {
        var gx = cols === 1 ? 0.5 : (i % cols) / (cols - 1);
        var gy = rows === 1 ? 0.5 : Math.floor(i / cols) / (rows - 1);
        var jx = style.id === 'mesh-grid' ? (rnd() - 0.5) * 0.12 : 0;
        var jy = style.id === 'mesh-grid' ? (rnd() - 0.5) * 0.12 : 0;
        pts.push({ x: 0.12 + 0.76 * (gx + jx), y: 0.12 + 0.76 * (gy + jy) });
      }
    } else {
      var g2 = Math.ceil(Math.sqrt(n)), r2 = Math.ceil(n / g2);
      for (i = 0; i < n; i++) {
        var cx = g2 === 1 ? 0.5 : (i % g2) / (g2 - 1);
        var cy = r2 === 1 ? 0.5 : Math.floor(i / g2) / (r2 - 1);
        pts.push({
          x: 0.08 + 0.84 * (cx + (rnd() - 0.5) * 0.4),
          y: 0.08 + 0.84 * (cy + (rnd() - 0.5) * 0.4)
        });
      }
    }
    return pts.map(function (p) {
      return { x: Math.max(0.06, Math.min(0.94, p.x)), y: Math.max(0.07, Math.min(0.93, p.y)) };
    });
  }

  function ensurePoints() {
    if (!state.points || state.points.length !== state.colours.length) state.points = layoutPoints();
  }
  function resetPoints() { state.points = layoutPoints(); state.pointsTouched = false; }

  /* ---------------- render ---------------- */
  function renderTo(target, W, H) {
    var tctx = target.getContext('2d');
    var img = tctx.createImageData(W, H);
    var buf = img.data;
    var style = STYLES[state.styleIndex];
    var cols = state.colours.map(hexToRgb);
    ensurePoints();
    var pts = state.points.map(function (p, i) { return { x: p.x, y: p.y, c: cols[i] }; });
    var power = style.power;
    var useWarp = style.warp !== false;
    var grain = state.noise;
    var k = 0;

    for (var y = 0; y < H; y++) {
      var v = H === 1 ? 0 : y / (H - 1);
      for (var x = 0; x < W; x++) {
        var u = W === 1 ? 0 : x / (W - 1);
        var su = u, sv = v;
        if (useWarp) { var w = warpAt(u, v); su = u + w[0]; sv = v + w[1]; }
        var r = 0, g = 0, b = 0, wsum = 0;
        for (var i = 0; i < pts.length; i++) {
          var dx = su - pts[i].x, dy = sv - pts[i].y;
          var d2 = dx * dx + dy * dy;
          if (d2 < 1e-7) { r = pts[i].c[0]; g = pts[i].c[1]; b = pts[i].c[2]; wsum = 1; break; }
          var wt = 1 / Math.pow(d2, power / 2);
          r += pts[i].c[0] * wt; g += pts[i].c[1] * wt; b += pts[i].c[2] * wt; wsum += wt;
        }
        r /= wsum; g /= wsum; b /= wsum;
        if (grain > 0) {
          var nz = (hash2(x, y, state.seed + 91) - 0.5) * 150 * grain;
          r += nz; g += nz; b += nz;
        }
        buf[k] = r < 0 ? 0 : r > 255 ? 255 : r;
        buf[k + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
        buf[k + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
        buf[k + 3] = 255;
        k += 4;
      }
    }
    tctx.putImageData(img, 0, 0);
  }

  function previewDims() {
    var w = state.width, h = state.height;
    var longest = Math.max(w, h);
    if (longest > PREVIEW_MAX) {
      var f = PREVIEW_MAX / longest;
      w = Math.round(w * f); h = Math.round(h * f);
    }
    return [Math.max(1, w), Math.max(1, h)];
  }

  function renderPreview() {
    var d = previewDims();
    if (canvas.width !== d[0] || canvas.height !== d[1]) { canvas.width = d[0]; canvas.height = d[1]; }
    renderTo(canvas, canvas.width, canvas.height);
  }
  function schedulePreview() {
    if (pending) return;
    pending = requestAnimationFrame(function () { pending = null; renderPreview(); });
  }

  /* ---------------- colour list ---------------- */
  var dragState = null;

  function drawColourList() {
    var list = document.getElementById('colourList');
    list.innerHTML = '';
    state.colours.forEach(function (hex, i) {
      var li = document.createElement('li');
      li.className = 'colour-row';
      li.dataset.i = String(i);

      if (state.colours.length > 1) {
        var handle = document.createElement('button');
        handle.type = 'button';
        handle.className = 'handle';
        handle.setAttribute('aria-label', 'Reorder colour ' + (i + 1) + ', use Alt with arrow keys');
        handle.textContent = '\u283f';
        handle.addEventListener('pointerdown', startDrag);
        handle.addEventListener('keydown', function (e) {
          if (!e.altKey) return;
          if (e.key === 'ArrowUp' && i > 0) { moveColour(i, i - 1); e.preventDefault(); }
          if (e.key === 'ArrowDown' && i < state.colours.length - 1) { moveColour(i, i + 1); e.preventDefault(); }
        });
        li.appendChild(handle);
      }

      var sw = document.createElement('input');
      sw.type = 'color';
      sw.className = 'swatch-input';
      sw.value = hex;
      sw.setAttribute('aria-label', 'Colour ' + (i + 1) + ' picker');
      sw.addEventListener('input', function () {
        state.colours[i] = sw.value.toUpperCase();
        var hx = li.querySelector('.hex');
        if (hx) hx.value = sw.value.replace('#', '').toUpperCase();
        drawPoints();
        schedulePreview();
      });
      li.appendChild(sw);

      var hxIn = document.createElement('input');
      hxIn.type = 'text';
      hxIn.className = 'hex';
      hxIn.value = hex.replace('#', '').toUpperCase();
      hxIn.spellcheck = false;
      hxIn.maxLength = 7;
      hxIn.setAttribute('aria-label', 'Colour ' + (i + 1) + ' hex');
      hxIn.addEventListener('change', function () {
        var v = hxIn.value.trim().replace('#', '');
        if (/^[0-9a-fA-F]{3}$/.test(v) || /^[0-9a-fA-F]{6}$/.test(v)) {
          var nx = '#' + v.toUpperCase();
          state.colours[i] = nx;
          sw.value = nx;
          hxIn.value = v.toUpperCase();
          drawPoints();
          schedulePreview();
        } else {
          hxIn.value = state.colours[i].replace('#', '').toUpperCase();
        }
      });
      li.appendChild(hxIn);

      if (i > 0) {
        var rm = document.createElement('button');
        rm.type = 'button';
        rm.className = 'row-remove';
        rm.title = 'Remove color';
        rm.setAttribute('aria-label', 'Remove colour ' + (i + 1));
        rm.textContent = '\u2212';
        rm.addEventListener('click', function () { removeColour(i); });
        li.appendChild(rm);
      }
      list.appendChild(li);
    });
    document.getElementById('colourCount').textContent = state.colours.length + ' of ' + MAX_COLOURS;
  }

  function startDrag(e) {
    var row = e.target.closest('.colour-row');
    if (!row) return;
    e.preventDefault();
    dragState = { from: Number(row.dataset.i) };
    row.classList.add('dragging');
    window.addEventListener('pointermove', onDragMove);
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
  }

  function onDragMove(e) {
    if (!dragState) return;
    var el = document.elementFromPoint(e.clientX, e.clientY);
    var row = el && el.closest ? el.closest('.colour-row') : null;
    if (!row) return;
    var to = Number(row.dataset.i);
    if (to !== dragState.from) { moveColour(dragState.from, to); dragState.from = to; }
  }

  function endDrag() {
    dragState = null;
    window.removeEventListener('pointermove', onDragMove);
    window.removeEventListener('pointerup', endDrag);
    window.removeEventListener('pointercancel', endDrag);
    drawColourList();
  }

  function moveColour(from, to) {
    if (to < 0 || to >= state.colours.length || from === to) return;
    ensurePoints();
    var c = state.colours.splice(from, 1)[0];
    state.colours.splice(to, 0, c);
    var p = state.points.splice(from, 1)[0];
    state.points.splice(to, 0, p);
    state.pointsTouched = true;
    drawColourList();
    drawPoints();
    schedulePreview();
  }

  function addColour() {
    if (state.colours.length >= MAX_COLOURS) return;
    var base = hexToRgb(state.colours[Math.floor(Math.random() * state.colours.length)]);
    var lift = luminance(base) > 140 ? 0.72 : 1.28;
    state.colours.push(rgbToHex(base[0] * lift + 8, base[1] * lift + 8, base[2] * lift + 8));
    ensurePoints();
    state.points.push({ x: 0.2 + Math.random() * 0.6, y: 0.2 + Math.random() * 0.6 });
    drawColourList();
    drawPoints();
    schedulePreview();
  }

  function removeColour(i) {
    if (state.colours.length <= 1 || i === 0) return;
    state.colours.splice(i, 1);
    ensurePoints();
    state.points.splice(i, 1);
    drawColourList();
    drawPoints();
    schedulePreview();
  }

  /* ---------------- colour points ---------------- */
  function drawPoints() {
    ensurePoints();
    var layer = document.getElementById('pointsLayer');
    layer.innerHTML = '';
    var photo = document.getElementById('pointsPhoto');
    if (state.image) { photo.hidden = false; document.getElementById('pointsEmpty').hidden = true; }
    else { photo.hidden = true; document.getElementById('pointsEmpty').hidden = false; }

    state.points.forEach(function (pt, i) {
      var dot = document.createElement('div');
      dot.className = 'dot';
      dot.tabIndex = 0;
      dot.style.left = (pt.x * 100) + '%';
      dot.style.top = (pt.y * 100) + '%';
      dot.style.background = state.colours[i];
      dot.setAttribute('role', 'slider');
      dot.setAttribute('aria-label', 'Colour ' + (i + 1) + ' position');
      dot.setAttribute('aria-valuemin', '0');
      dot.setAttribute('aria-valuemax', '100');
      dot.setAttribute('aria-valuenow', String(Math.round(pt.x * 100)));
      dot.setAttribute('aria-valuetext', Math.round(pt.x * 100) + '% across, ' + Math.round(pt.y * 100) + '% down');
      dot.setAttribute('aria-orientation', 'horizontal');
      dot.addEventListener('pointerdown', function (e) {
        e.preventDefault();
        try { dot.setPointerCapture(e.pointerId); } catch (err) {}
        var box = document.getElementById('points').getBoundingClientRect();
        function move(ev) {
          pt.x = Math.max(0, Math.min(1, (ev.clientX - box.left) / box.width));
          pt.y = Math.max(0, Math.min(1, (ev.clientY - box.top) / box.height));
          dot.style.left = (pt.x * 100) + '%';
          dot.style.top = (pt.y * 100) + '%';
          dot.setAttribute('aria-valuenow', String(Math.round(pt.x * 100)));
          dot.setAttribute('aria-valuetext', Math.round(pt.x * 100) + '% across, ' + Math.round(pt.y * 100) + '% down');
          state.pointsTouched = true;
          schedulePreview();
        }
        function up(ev) {
          dot.removeEventListener('pointermove', move);
          dot.removeEventListener('pointerup', up);
          dot.removeEventListener('pointercancel', up);
          try { dot.releasePointerCapture(ev.pointerId); } catch (err) {}
        }
        dot.addEventListener('pointermove', move);
        dot.addEventListener('pointerup', up);
        dot.addEventListener('pointercancel', up);
      });
      dot.addEventListener('keydown', function (e) {
        var step = e.shiftKey ? 0.1 : 0.02, used = true;
        if (e.key === 'ArrowLeft') pt.x = Math.max(0, pt.x - step);
        else if (e.key === 'ArrowRight') pt.x = Math.min(1, pt.x + step);
        else if (e.key === 'ArrowUp') pt.y = Math.max(0, pt.y - step);
        else if (e.key === 'ArrowDown') pt.y = Math.min(1, pt.y + step);
        else used = false;
        if (used) {
          e.preventDefault();
          dot.style.left = (pt.x * 100) + '%';
          dot.style.top = (pt.y * 100) + '%';
          dot.setAttribute('aria-valuenow', String(Math.round(pt.x * 100)));
          dot.setAttribute('aria-valuetext', Math.round(pt.x * 100) + '% across, ' + Math.round(pt.y * 100) + '% down');
          state.pointsTouched = true;
          schedulePreview();
        }
      });
      layer.appendChild(dot);
    });
  }

  /* ---------------- photo ---------------- */
  function loadImageFile(file) {
    if (!file || !/^image\//.test(file.type)) return;
    var reader = new FileReader();
    reader.onload = function () {
      var img = new Image();
      img.onload = function () {
        state.image = img;
        state.imageName = file.name || 'pasted image';
        document.getElementById('thumb').src = img.src;
        document.getElementById('thumbName').textContent = state.imageName;
        document.querySelector('.drop-empty').hidden = true;
        document.querySelector('.drop-filled').hidden = false;
        document.getElementById('pointsPhoto').src = img.src;
        document.getElementById('pointsPhoto').hidden = false;
        document.getElementById('pointsEmpty').hidden = true;
        applyPaletteFromImage();
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  function applyPaletteFromImage() {
    if (!state.image) return;
    var pal = extractPalette(state.image, 6);
    if (!pal || !pal.length) {
      document.getElementById('thumbPal').textContent = 'no colours readable in this file';
      return;
    }
    state.colours = pal.slice(0, MAX_COLOURS);
    state.seed = Math.floor(Math.random() * 100000);
    resetPoints();
    var read = pal.read || pal.length;
    document.getElementById('thumbPal').textContent = read === 1
      ? '1 colour read, shaded to ' + pal.length
      : read + ' colours read' + (pal.length > read ? ', shaded to ' + pal.length : '');
    drawColourList();
    drawPoints();
    schedulePreview();
  }

  /* ---------------- export ---------------- */
  function openExport() {
    document.getElementById('exportWidth').value = String(state.width);
    document.getElementById('exportHeight').value = String(state.height);
    document.getElementById('exportScale').value = String(state.scale);
    updateExportNote();
    document.getElementById('exportModal').hidden = false;
    document.getElementById('exportWidth').focus();
  }
  function closeExport() { document.getElementById('exportModal').hidden = true; }

  function exportPixels() {
    var w = Math.max(1, Math.min(10000, parseInt(document.getElementById('exportWidth').value, 10) || state.width));
    var h = Math.max(1, Math.min(10000, parseInt(document.getElementById('exportHeight').value, 10) || state.height));
    var s = parseInt(document.getElementById('exportScale').value, 10) || 1;
    return { w: w, h: h, s: s, W: w * s, H: h * s };
  }
  function updateExportNote() {
    var p = exportPixels();
    var cw = Math.min(p.W, MAX_EXPORT), ch = Math.min(p.H, MAX_EXPORT);
    var note = document.getElementById('exportNote');
    note.textContent = cw + ' × ' + ch + ' px PNG' + (cw !== p.W || ch !== p.H ? ' (capped at ' + MAX_EXPORT + ' px a side)' : '');
  }

  function doExport() {
    var p = exportPixels();
    var W = Math.min(p.W, MAX_EXPORT), H = Math.min(p.H, MAX_EXPORT);
    state.width = p.w; state.height = p.h; state.scale = p.s;
    document.getElementById('widthInput').value = String(p.w);
    document.getElementById('heightInput').value = String(p.h);
    var out = document.createElement('canvas');
    out.width = W; out.height = H;
    var go = document.getElementById('exportGo');
    go.disabled = true; go.textContent = 'Rendering…';
    setTimeout(function () {
      renderTo(out, W, H);
      out.toBlob(function (blob) {
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'image-mesh-gradient.png';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
        go.disabled = false; go.textContent = 'Download';
        closeExport();
        renderPreview();
      }, 'image/png');
    }, 20);
  }

  /* ---------------- theme ---------------- */
  var themes = ['system', 'light', 'dark'];
  var themeLabels = { system: 'Auto', light: 'Light', dark: 'Dark' };
  function applyTheme(t) {
    document.documentElement.setAttribute('data-theme', t);
    document.getElementById('themeIcon').textContent = themeLabels[t];
    document.getElementById('themeBtn').setAttribute('aria-label', 'Theme: ' + t);
    try { localStorage.setItem('meshsmith-theme', t); } catch (e) {}
  }

  /* ---------------- wiring ---------------- */
  function init() {
    var saved = 'system';
    try { saved = localStorage.getItem('meshsmith-theme') || 'system'; } catch (e) {}
    applyTheme(themes.indexOf(saved) >= 0 ? saved : 'system');

    var mobile = window.innerWidth <= 768;
    state.width = mobile ? 376 : 648;
    state.height = mobile ? 812 : 648;

    state.colours = PRESETS[Math.floor(Math.random() * PRESETS.length)].slice();
    resetPoints();

    var styleSel = document.getElementById('styleSelect');
    STYLES.forEach(function (s, i) {
      var o = document.createElement('option');
      o.value = String(i); o.textContent = s.name; styleSel.appendChild(o);
    });
    styleSel.value = String(state.styleIndex);

    var warpSel = document.getElementById('warpSelect');
    WARPS.forEach(function (w, i) {
      var o = document.createElement('option');
      o.value = String(i); o.textContent = w; warpSel.appendChild(o);
    });
    warpSel.value = String(state.warpIndex);

    styleSel.addEventListener('change', function () {
      state.styleIndex = Number(styleSel.value);
      if (!state.pointsTouched) resetPoints();
      drawPoints();
      schedulePreview();
    });
    warpSel.addEventListener('change', function () {
      state.warpIndex = Number(warpSel.value);
      schedulePreview();
    });

    function bindSlider(id, key, digits) {
      var el = document.getElementById(id);
      var out = document.getElementById(id + 'Out');
      el.value = String(state[key]);
      out.textContent = Number(state[key]).toFixed(digits);
      el.addEventListener('input', function () {
        state[key] = Number(el.value);
        out.textContent = Number(el.value).toFixed(digits);
        schedulePreview();
      });
    }
    bindSlider('warp', 'warp', 2);
    bindSlider('warpSize', 'warpSize', 2);
    bindSlider('noise', 'noise', 3);

    var wIn = document.getElementById('widthInput');
    var hIn = document.getElementById('heightInput');
    wIn.value = String(state.width);
    hIn.value = String(state.height);
    function readSize() {
      state.width = Math.max(1, Math.min(10000, parseInt(wIn.value, 10) || state.width));
      state.height = Math.max(1, Math.min(10000, parseInt(hIn.value, 10) || state.height));
      schedulePreview();
    }
    wIn.addEventListener('change', readSize);
    hIn.addEventListener('change', readSize);

    document.getElementById('themeBtn').addEventListener('click', function () {
      var cur = document.documentElement.getAttribute('data-theme');
      applyTheme(themes[(themes.indexOf(cur) + 1) % themes.length]);
    });

    document.getElementById('addColour').addEventListener('click', addColour);
    document.getElementById('addPoint').addEventListener('click', addColour);
    document.getElementById('removePoint').addEventListener('click', function () {
      if (state.colours.length > 1) removeColour(state.colours.length - 1);
    });
    document.getElementById('randomiseColours').addEventListener('click', function () {
      state.seed = Math.floor(Math.random() * 100000);
      state.points = state.colours.map(function () {
        return { x: 0.1 + Math.random() * 0.8, y: 0.1 + Math.random() * 0.8 };
      });
      state.pointsTouched = true;
      drawPoints();
      schedulePreview();
    });

    var drop = document.getElementById('drop');
    var input = document.getElementById('fileInput');
    drop.addEventListener('click', function (e) {
      if (e.target.tagName === 'BUTTON' || e.target.tagName === 'INPUT') return;
      input.click();
    });
    drop.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); }
    });
    input.addEventListener('change', function (e) {
      if (e.target.files && e.target.files[0]) loadImageFile(e.target.files[0]);
    });
    ['dragenter', 'dragover'].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('dragover'); });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('dragover'); });
    });
    drop.addEventListener('drop', function (e) {
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) loadImageFile(e.dataTransfer.files[0]);
    });
    document.getElementById('reExtract').addEventListener('click', function (e) {
      e.stopPropagation();
      applyPaletteFromImage();
    });
    window.addEventListener('paste', function (e) {
      var items = (e.clipboardData && e.clipboardData.items) || [];
      for (var i = 0; i < items.length; i++) {
        if (items[i].type && items[i].type.indexOf('image/') === 0) {
          var file = items[i].getAsFile();
          if (file) { e.preventDefault(); loadImageFile(file); return; }
        }
      }
    });

    document.getElementById('downloadBtn').addEventListener('click', openExport);
    document.getElementById('exportClose').addEventListener('click', closeExport);
    document.getElementById('exportGo').addEventListener('click', doExport);
    document.getElementById('exportModal').addEventListener('click', function (e) {
      if (e.target.id === 'exportModal') closeExport();
    });
    ['exportWidth', 'exportHeight', 'exportScale'].forEach(function (id) {
      document.getElementById(id).addEventListener('input', updateExportNote);
      document.getElementById(id).addEventListener('change', updateExportNote);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !document.getElementById('exportModal').hidden) closeExport();
    });

    drawColourList();
    drawPoints();
    renderPreview();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
