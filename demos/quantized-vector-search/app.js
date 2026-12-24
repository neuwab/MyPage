(function () {
  'use strict';

  var progress = document.getElementById('progress');
  function onScroll() {
    if (!progress) return;
    var h = document.documentElement;
    var max = h.scrollHeight - h.clientHeight;
    progress.style.width = (max > 0 ? Math.min(100, (h.scrollTop || window.scrollY) / max * 100) : 0) + '%';
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);
  onScroll();

  function renderMath(root) {
    if (typeof window.katex === 'undefined') return;
    var list = (root || document).querySelectorAll('.math:not([data-rendered])');
    Array.prototype.forEach.call(list, function (el) {
      var tex = el.textContent.trim();
      if (!tex) return;
      try { window.katex.render(tex, el, { displayMode: el.classList.contains('display'), throwOnError: false, strict: 'ignore' }); } catch (e) { el.textContent = tex; }
      el.setAttribute('data-rendered', '1');
    });
  }
  renderMath(document);

  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function sq(x) { return x * x; }
  function fmt(x, d) { if (d === undefined) d = 4; var v = Number(x).toFixed(d); return v === '-0.0000' ? v.slice(1) : v; }

  var N = 360, K = 5, NLIST = 8, M = 2;
  var CENTERS = [[0.24, 0.25], [0.72, 0.24], [0.52, 0.48], [0.27, 0.74], [0.76, 0.74]];
  var svg = document.getElementById('pq-svg');
  var state = { seed: 20261224, nprobe: 2, nbits: 4, q: { x: 0.55, y: 0.47 }, defaultQ: { x: 0.55, y: 0.47 } };
  var pts = [], ivfCenters = [], clusterOf = [], clusters = [];
  var pqX = [], pqY = [], codeX = [], codeY = [];
  if (!svg) return;

  function makePoints(seed) {
    var rng = mulberry32(seed);
    var arr = [];
    for (var i = 0; i < N; i++) {
      var c = CENTERS[i % CENTERS.length];
      var u1 = Math.max(1e-6, rng()), u2 = rng();
      var g1 = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
      var u3 = Math.max(1e-6, rng()), u4 = rng();
      var g2 = Math.sqrt(-2 * Math.log(u3)) * Math.cos(2 * Math.PI * u4);
      arr.push({ x: clamp(c[0] + 0.1 * g1, 0.02, 0.98), y: clamp(c[1] + 0.1 * g2, 0.02, 0.98) });
    }
    pts = arr;
  }

  // generic k-means on arrays of vectors; distFn(a,b)
  function kmeans(data, Kc, maxIter, rng, distFn, meanFn) {
    var n = data.length;
    if (Kc >= n) return { centers: data.map(function (d) { return d.slice ? d.slice() : d; }), assign: data.map(function (_, i) { return i; }) };
    var centers = [meanFn(data[Math.floor(rng() * n)])];
    var assign = new Array(n);
    for (var c = 1; c < Kc; c++) {
      var d2 = new Array(n), sum = 0;
      for (var i = 0; i < n; i++) {
        var best = Infinity;
        for (var j = 0; j < centers.length; j++) best = Math.min(best, sq(distFn(data[i], centers[j])));
        d2[i] = best; sum += best;
      }
      var pick = Math.floor(rng() * n), acc = 0, target = rng() * sum;
      for (var z = 0; z < n; z++) { acc += d2[z]; if (acc >= target) { pick = z; break; } }
      centers.push(meanFn(data[pick]));
    }
    for (var it = 0; it < maxIter; it++) {
      var changed = false;
      for (var p = 0; p < n; p++) {
        var bi = 0, bd = Infinity;
        for (var cc = 0; cc < centers.length; cc++) {
          var dd = sq(distFn(data[p], centers[cc]));
          if (dd < bd) { bd = dd; bi = cc; }
        }
        if (assign[p] !== bi) { assign[p] = bi; changed = true; }
      }
      var sums = [], counts = [];
      for (var s = 0; s < centers.length; s++) { sums.push(new Array(centers[s].length ? centers[s].length : 1).fill(0)); counts.push(0); }
      for (var q = 0; q < n; q++) {
        var a = assign[q];
        var v = data[q];
        if (v.length === undefined) { sums[a][0] += v; } else { for (var t = 0; t < v.length; t++) sums[a][t] += v[t]; }
        counts[a]++;
      }
      for (var r = 0; r < centers.length; r++) {
        if (counts[r] === 0) { var ri = Math.floor(rng() * n); centers[r] = meanFn(data[ri]); continue; }
        for (var t2 = 0; t2 < sums[r].length; t2++) centers[r][t2] = sums[r][t2] / counts[r];
      }
      if (!changed && it > 2) break;
    }
    return { centers: centers, assign: assign };
  }

  function buildIVF(seed) {
    var rng = mulberry32((seed ^ 0x51ed270b) | 0);
    var vecs = pts.map(function (p) { return [p.x, p.y]; });
    var res = kmeans(vecs, NLIST, 14, rng, function (p, c) { return Math.hypot(p[0] - c[0], p[1] - c[1]); }, function (p) { return p.slice(); });
    ivfCenters = res.centers;
    clusterOf = res.assign;
    clusters = [];
    for (var c = 0; c < NLIST; c++) clusters.push([]);
    clusterOf.forEach(function (c, i) { clusters[c].push(i); });
  }

  function trainPQ(nbits) {
    var Ksub = Math.pow(2, nbits);
    var rng = mulberry32((state.seed ^ (0x1234 + nbits * 97)) | 0);
    var xs = pts.map(function (p) { return [p.x]; });
    var ys = pts.map(function (p) { return [p.y]; });
    var rx = kmeans(xs, Ksub, 18, rng, function (a, b) { return Math.abs(a[0] - b[0]); }, function (p) { return p.slice(); });
    var ry = kmeans(ys, Ksub, 18, rng, function (a, b) { return Math.abs(a[0] - b[0]); }, function (p) { return p.slice(); });
    pqX = rx.centers.map(function (c) { return c[0]; }).sort(function (a, b) { return a - b; });
    pqY = ry.centers.map(function (c) { return c[0]; }).sort(function (a, b) { return a - b; });
    codeX = []; codeY = [];
    pts.forEach(function (p) {
      var bx = 0, bdx = Infinity, by = 0, bdy = Infinity;
      for (var i = 0; i < pqX.length; i++) { var dx = Math.abs(p.x - pqX[i]); if (dx < bdx) { bdx = dx; bx = i; } }
      for (var j = 0; j < pqY.length; j++) { var dy = Math.abs(p.y - pqY[j]); if (dy < bdy) { bdy = dy; by = j; } }
      codeX.push(bx); codeY.push(by);
    });
  }

  function search(q) {
    var centerOrder = ivfCenters.map(function (c, i) { return { i: i, d: sq(q.x - c[0]) + sq(q.y - c[1]) }; }).sort(function (a, b) { return a.d - b.d; });
    var probed = {};
    centerOrder.slice(0, state.nprobe).forEach(function (o) { probed[o.i] = true; });
    var tx = pqX.map(function (c) { return sq(q.x - c); });
    var ty = pqY.map(function (c) { return sq(q.y - c); });
    var scanned = [], res = [];
    for (var c = 0; c < NLIST; c++) {
      if (!probed[c]) continue;
      clusters[c].forEach(function (pi) {
        scanned.push(pi);
        var adc = tx[codeX[pi]] + ty[codeY[pi]];
        res.push({ i: pi, adc: adc });
      });
    }
    res.sort(function (a, b) { return a.adc - b.adc || a.i - b.i; });
    return { probed: probed, probedOrder: centerOrder.slice(0, state.nprobe), scanned: scanned, top: res.slice(0, K) };
  }

  var PADX = 22, PADY = 22, BOXW = 516, BOXH = 336;
  function sx(x) { return PADX + x * BOXW; }
  function sy(y) { return PADY + y * BOXH; }
  function idOf(i) { return 'p' + String(i + 1).padStart(3, '0'); }

  function render() {
    var q = state.q;
    document.getElementById('pq-nprobe').value = String(state.nprobe);
    document.getElementById('pq-nbits').value = String(state.nbits);
    document.getElementById('pq-nprobe-out').textContent = String(state.nprobe);
    document.getElementById('pq-nbits-out').textContent = String(state.nbits);

    var exact = pts.map(function (p, i) { return { i: i, d: sq(q.x - p.x) + sq(q.y - p.y) }; }).sort(function (a, b) { return a.d - b.d || a.i - b.i; }).slice(0, K);
    var exactIds = exact.map(function (o) { return o.i; });
    var res = search(q);
    var retIds = res.top.map(function (o) { return o.i; });
    var hit = retIds.filter(function (i) { return exactIds.indexOf(i) !== -1; }).length;

    var bits = M * state.nbits;
    var rawBits = 2 * 32;
    document.getElementById('pq-bits').textContent = bits + ' bits（' + (bits / 8) + ' bytes）';
    document.getElementById('pq-comp').textContent = (rawBits / bits).toFixed(1) + '×（' + rawBits + ' → ' + bits + ' bits）';
    document.getElementById('pq-scan').textContent = res.scanned.length + ' / ' + N + '（' + res.probedOrder.length + ' 个簇）';
    document.getElementById('pq-recall').textContent = hit + ' / ' + K + ' (' + Math.round(hit / K * 100) + '%)';
    document.getElementById('pq-exact').textContent = exactIds.map(idOf).join(' · ');
    document.getElementById('pq-ret').textContent = retIds.length ? retIds.map(idOf).join(' · ') : '—';
    var topAdc = res.top.length ? res.top[0].adc : NaN;
    document.getElementById('pq-dist').textContent = fmt(exact[0].d, 4) + ' / ' + fmt(topAdc, 4);

    // drawing
    var html = '';
    html += '<rect x="' + PADX + '" y="' + PADY + '" width="' + BOXW + '" height="' + BOXH + '" rx="8" fill="var(--panel2)" stroke="var(--line)"/>';
    // PQ cell boundaries
    for (var i = 0; i < pqX.length - 1; i++) {
      var bx = sx((pqX[i] + pqX[i + 1]) / 2);
      html += '<line x1="' + bx.toFixed(1) + '" y1="' + PADY + '" x2="' + bx.toFixed(1) + '" y2="' + (PADY + BOXH) + '" stroke="#4338ca" stroke-opacity=".22" stroke-width="1.1" stroke-dasharray="4 4"/>';
    }
    for (var j = 0; j < pqY.length - 1; j++) {
      var by = sy((pqY[j] + pqY[j + 1]) / 2);
      html += '<line x1="' + PADX + '" y1="' + by.toFixed(1) + '" x2="' + (PADX + BOXW) + '" y2="' + by.toFixed(1) + '" stroke="#4338ca" stroke-opacity=".22" stroke-width="1.1" stroke-dasharray="4 4"/>';
    }
    // IVF centers (diamonds)
    ivfCenters.forEach(function (c, ci) {
      var cx = sx(c[0]), cy = sy(c[1]), probed = res.probed[ci];
      html += '<path d="M' + cx.toFixed(1) + ' ' + (cy - 6).toFixed(1) + ' L' + (cx + 6).toFixed(1) + ' ' + cy.toFixed(1) + ' L' + cx.toFixed(1) + ' ' + (cy + 6).toFixed(1) + ' L' + (cx - 6).toFixed(1) + ' ' + cy.toFixed(1) + ' Z" fill="' + (probed ? '#0e7490' : 'none') + '" stroke="#0e7490" stroke-width="1.8"/>';
    });
    var scannedSet = {};
    res.scanned.forEach(function (i) { scannedSet[i] = true; });
    pts.forEach(function (p, i) {
      if (scannedSet[i] || exactIds.indexOf(i) !== -1 || retIds.indexOf(i) !== -1) return;
      html += '<circle cx="' + sx(p.x).toFixed(1) + '" cy="' + sy(p.y).toFixed(1) + '" r="2.2" fill="#9aa9c4" opacity=".55"/>';
    });
    res.scanned.forEach(function (i) {
      if (retIds.indexOf(i) !== -1 || exactIds.indexOf(i) !== -1) return;
      html += '<circle cx="' + sx(pts[i].x).toFixed(1) + '" cy="' + sy(pts[i].y).toFixed(1) + '" r="2.8" fill="#b45309" opacity=".8"/>';
    });
    exactIds.forEach(function (i) {
      html += '<circle cx="' + sx(pts[i].x).toFixed(1) + '" cy="' + sy(pts[i].y).toFixed(1) + '" r="8" fill="none" stroke="#12805f" stroke-width="2.2"/>';
    });
    retIds.forEach(function (i) {
      html += '<circle cx="' + sx(pts[i].x).toFixed(1) + '" cy="' + sy(pts[i].y).toFixed(1) + '" r="4.6" fill="#2563a8"/>';
    });
    html += '<circle cx="' + sx(q.x).toFixed(1) + '" cy="' + sy(q.y).toFixed(1) + '" r="13" fill="#4338ca" fill-opacity=".16"/>';
    html += '<circle cx="' + sx(q.x).toFixed(1) + '" cy="' + sy(q.y).toFixed(1) + '" r="5.6" fill="#4338ca" stroke="#fff" stroke-width="2"/>';
    html += '<text x="' + (PADX + 10) + '" y="' + (PADY + BOXH - 10) + '" font-size="11.5" fill="var(--mut)">虚线：PQ 码本单元边界（b=' + state.nbits + ' → 每个子空间 ' + pqX.length + ' 个码字） · 实心菱形：被探测的 IVF 簇</text>';
    svg.innerHTML = html;

    var note = document.getElementById('pq-note');
    if (hit === K) {
      note.textContent = 'nprobe=' + state.nprobe + '、b=' + state.nbits + '：只扫描 ' + res.scanned.length + ' / ' + N + ' 个向量（ADC 查表）就找回了全部 ' + K + ' 个精确近邻；每向量仅 ' + bits + ' bits，压缩 ' + (rawBits / bits).toFixed(1) + '×。把 nprobe 或 b 调小试试召回何时下降。';
    } else {
      note.textContent = 'nprobe=' + state.nprobe + '、b=' + state.nbits + '：扫描 ' + res.scanned.length + ' / ' + N + ' 个向量，但漏了 ' + (K - hit) + ' 个精确近邻（recall ' + Math.round(hit / K * 100) + '%）。原因可能是 nprobe 太少（近邻在没探测的簇）或 b 太小（ADC 估距误差大）；分别增大它们试试。';
    }
  }

  document.getElementById('pq-nprobe').addEventListener('input', function () { state.nprobe = Number(this.value); render(); });
  document.getElementById('pq-nbits').addEventListener('input', function () { state.nbits = Number(this.value); trainPQ(state.nbits); render(); });
  document.getElementById('pq-randq').addEventListener('click', function () {
    state.q = { x: 0.08 + Math.random() * 0.84, y: 0.08 + Math.random() * 0.84 };
    render();
  });
  document.getElementById('pq-same').addEventListener('click', function () { state.q = { x: state.defaultQ.x, y: state.defaultQ.y }; render(); });
  document.getElementById('pq-regen').addEventListener('click', function () {
    state.seed = (Math.floor(Math.random() * 1e9) + 1) | 0;
    makePoints(state.seed); buildIVF(state.seed); trainPQ(state.nbits); render();
  });
  svg.addEventListener('click', function (ev) {
    var rect = svg.getBoundingClientRect();
    var vx = (ev.clientX - rect.left) / rect.width * 560;
    var vy = (ev.clientY - rect.top) / rect.height * 380;
    state.q = { x: clamp((vx - PADX) / BOXW, 0.02, 0.98), y: clamp((vy - PADY) / BOXH, 0.02, 0.98) };
    render();
  });

  makePoints(state.seed);
  buildIVF(state.seed);
  trainPQ(state.nbits);
  render();
})();
