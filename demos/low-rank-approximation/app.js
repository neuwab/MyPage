(function () {
  'use strict';

  // progress bar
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

  // local KaTeX
  function renderMath(root) {
    if (typeof window.katex === 'undefined') return;
    var list = (root || document).querySelectorAll('.math:not([data-rendered])');
    Array.prototype.forEach.call(list, function (el) {
      var tex = el.textContent.trim();
      if (!tex) return;
      try {
        window.katex.render(tex, el, { displayMode: el.classList.contains('display'), throwOnError: false, strict: 'ignore' });
      } catch (err) { el.textContent = tex; }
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
  function fmt(x, d) {
    if (d === undefined) d = 2;
    if (!isFinite(x)) return String(x);
    var v = Number(x).toFixed(d);
    return v === '-0.00' || v === '-0.0' ? v.slice(1) : v;
  }

  // ---------- construct a deterministic 12×12 matrix with known SVD ----------
  var M = 12, R = 12;
  var SIGMA = [10, 6.2, 3.8, 2.2, 1.3, 0.8, 0.5, 0.3, 0.18, 0.1, 0.05, 0.02];

  function randomOrthogonal(rng, dim) {
    // columns are orthonormal: build rows as vectors, Gram-Schmidt, then transpose to columns
    var cols = [];
    for (var k = 0; k < dim; k++) {
      var v = [];
      for (var i = 0; i < dim; i++) v.push(rng() * 2 - 1);
      for (var pass = 0; pass < 2; pass++) {
        for (var j = 0; j < cols.length; j++) {
          var dot = 0;
          for (var i2 = 0; i2 < dim; i2++) dot += v[i2] * cols[j][i2];
          for (var i3 = 0; i3 < dim; i3++) v[i3] -= dot * cols[j][i3];
        }
      }
      var nrm = 0;
      for (var i4 = 0; i4 < dim; i4++) nrm += v[i4] * v[i4];
      nrm = Math.sqrt(nrm) || 1;
      for (var i5 = 0; i5 < dim; i5++) v[i5] /= nrm;
      cols.push(v);
    }
    // cols[k][i] = U[i][k]
    return cols;
  }

  var rng = mulberry32(20261224);
  var Ucols = randomOrthogonal(rng, M);
  var Vcols = randomOrthogonal(rng, R);

  function termMatrix(k) {
    // s_k * u_k v_k^T
    var A = [];
    var s = SIGMA[k];
    for (var i = 0; i < M; i++) {
      A.push([]);
      for (var j = 0; j < R; j++) A[i].push(s * Ucols[k][i] * Vcols[k][j]);
    }
    return A;
  }
  var terms = [], prefixes = [];
  var zero = [];
  for (var i = 0; i < M; i++) { zero.push([]); for (var j = 0; j < R; j++) zero[i].push(0); }
  prefixes.push(zero);
  for (var k = 0; k < R; k++) {
    terms.push(termMatrix(k));
    var prev = prefixes[k], cur = [];
    for (var r = 0; r < M; r++) {
      cur.push([]);
      for (var c = 0; c < R; c++) cur[r].push(prev[r][c] + terms[k][r][c]);
    }
    prefixes.push(cur);
  }
  var A = prefixes[R];
  var sumSq = SIGMA.map(function (s) { return s * s; });
  var totalEnergy = sumSq.reduce(function (a, b) { return a + b; }, 0);
  var maxAbsA = 0;
  A.forEach(function (row) { row.forEach(function (v) { maxAbsA = Math.max(maxAbsA, Math.abs(v)); }); });

  // ---------- render heatmaps ----------
  function heatHTML(mat, scaleMax) {
    var html = '';
    for (var i = 0; i < M; i++) {
      for (var j = 0; j < R; j++) {
        var t = scaleMax > 0 ? mat[i][j] / scaleMax : 0;
        var a = Math.min(1, Math.abs(t));
        a = 0.06 + 0.86 * a;
        var col = t >= 0 ? '194,59,85' : '37,99,168';
        html += '<i style="background:rgba(' + col + ',' + a.toFixed(3) + ')"></i>';
      }
    }
    return html;
  }
  function fillHeat(el, mat) {
    el.style.gridTemplateColumns = 'repeat(12, 1fr)';
    el.style.gridTemplateRows = 'repeat(12, 1fr)';
    el.innerHTML = heatHTML(mat, maxAbsA);
  }
  fillHeat(document.getElementById('heat-A'), A);

  // ---------- spectrum chart ----------
  function renderSpectrum(r) {
    var W = 560, H = 210, L = 40, Rm = 14, T = 22, B = 34;
    var baseY = H - B;
    var plotH = baseY - T;
    var bw = 26, gap = (W - L - Rm - 12 * bw) / 11;
    var labelStep = 10.5;
    var html = '';
    // baseline and light grid
    html += '<line x1="' + L + '" y1="' + baseY + '" x2="' + (W - Rm) + '" y2="' + baseY + '" stroke="var(--line-strong)" stroke-width="1.5"/>';
    html += '<text x="' + L + '" y="' + (T - 6) + '" font-size="12" fill="var(--mut)">柱：奇异值 σᵢ</text>';
    for (var i = 0; i < R; i++) {
      var s = SIGMA[i];
      var h = Math.max(2, s / SIGMA[0] * plotH * 0.86);
      var x = L + i * (bw + gap);
      var y = baseY - h;
      var on = i < r;
      html += '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + bw + '" height="' + h.toFixed(1) + '" rx="5" fill="' + (on ? 'var(--green)' : 'var(--line-strong)') + '" opacity="' + (on ? '.92' : '.72') + '"/>';
      if (r > 0 && i === r - 1) {
        html += '<text x="' + (x + bw / 2).toFixed(1) + '" y="' + Math.max(T + 8, y - 5).toFixed(1) + '" text-anchor="middle" font-size="11.5" font-family="var(--mono)" fill="var(--green)" font-weight="700">σ' + (i + 1) + '</text>';
      }
      html += '<text x="' + (x + bw / 2).toFixed(1) + '" y="' + (baseY + 16) + '" text-anchor="middle" font-size="11.5" font-family="var(--mono)" fill="var(--mut)">' + (i + 1) + '</text>';
      if (i === 0 || i === R - 1) {
        // no extra
      }
    }
    // energy line (cumulative)
    var pts = [], run = 0;
    for (var k = 0; k < R; k++) {
      run += sumSq[k];
      var xx = L + k * (bw + gap) + bw / 2;
      var yy = baseY - (run / totalEnergy) * plotH * 0.86;
      pts.push(xx.toFixed(1) + ',' + yy.toFixed(1));
    }
    html += '<polyline points="' + pts.join(' ') + '" fill="none" stroke="var(--blue)" stroke-width="1.8" stroke-dasharray="5 4" opacity=".85"/>';
    html += '<text x="' + (W - Rm) + '" y="' + (T - 6) + '" text-anchor="end" font-size="12" fill="var(--blue)">虚线：累计能量</text>';
    document.getElementById('spectrum').innerHTML = html;
  }

  // ---------- slider & readout ----------
  var slider = document.getElementById('rk');
  var outR = document.getElementById('rk-out');
  var lblRank = document.getElementById('lbl-rank');
  var formulaEl = document.getElementById('s-formula');
  if (!slider) return;

  function fmtSci(x) {
    if (!isFinite(x)) return String(x);
    if (x === 0) return '0';
    if (Math.abs(x) < 1e-3 || Math.abs(x) >= 1e5) return x.toExponential(2).replace('e+', 'e');
    return fmt(x, 3);
  }

  function update() {
    var r = Number(slider.value);
    outR.textContent = String(r);
    lblRank.textContent = 'r = ' + r;
    fillHeat(document.getElementById('heat-R'), prefixes[r]);
    renderSpectrum(r);

    var kept = sumSq.slice(0, r).reduce(function (a, b) { return a + b; }, 0);
    var energy = totalEnergy > 0 ? kept / totalEnergy : 0;
    var err = Math.sqrt(Math.max(0, totalEnergy - kept));
    var rel = Math.sqrt(totalEnergy) > 0 ? err / Math.sqrt(totalEnergy) : 0;
    var store = (r * (M + R + 1)) / (M * R);

    document.getElementById('s-ratio').textContent = (SIGMA[0] / SIGMA[R - 1]).toFixed(0) + '×';
    document.getElementById('s-energy').textContent = fmt(energy * 100, 2) + '%';
    document.getElementById('s-err').textContent = fmtSci(err);
    document.getElementById('s-rel').textContent = fmt(rel * 100, 2) + '%';
    document.getElementById('s-store').textContent = fmt(store * 100, 1) + '% (' + (r * (M + R + 1)) + ' / ' + (M * R) + ')';

    var tex;
    if (r === 0) tex = 'A_0=0,\\qquad \\|A-A_0\\|_F=\\|A\\|_F=' + fmtSci(Math.sqrt(totalEnergy));
    else if (r === R) tex = 'A_{12}=A,\\qquad \\|A-A_{12}\\|_F=0';
    else tex = 'A_{' + r + '}=\\sum_{i=1}^{' + r + '}\\sigma_i u_i v_i^\\top,\\qquad \\|A-A_{' + r + '}\\|_F=\\sqrt{\\sum_{i=' + (r + 1) + '}^{12}\\sigma_i^2}=' + fmtSci(err);
    if (typeof window.katex !== 'undefined') {
      formulaEl.innerHTML = '<span class="math display"></span>';
      var span = formulaEl.querySelector('.math');
      try { window.katex.render(tex, span, { displayMode: true, throwOnError: false, strict: 'ignore' }); } catch (e) { span.textContent = tex; }
    }

    var note = document.getElementById('s-note');
    if (r === 0) note.textContent = 'A₀ 是全零矩阵：没有保留任何方向，能量 0%，误差就是原矩阵的 Frobenius 范数。';
    else if (r === R) note.textContent = 'r = 12 时 12 个方向全部保留，A₁₂ = A，误差为 0；但存储反而膨胀到原来的 208%，所以低秩的意义在于「用很小的 r 保住大部分能量」。';
    else if (r <= 2) note.textContent = '秩 ' + r + ' 已经保留了 ' + fmt(energy * 100, 1) + '% 的能量：矩阵最粗的骨架通常只由前 1–2 个奇异方向决定。';
    else if (r <= 4) note.textContent = '秩 ' + r + ' 保留 ' + fmt(energy * 100, 1) + '% 能量，相对误差 ' + fmt(rel * 100, 2) + '%。矩阵的奇异值下降很快，所以主干可以压得很小。';
    else note.textContent = '再增大 r 带来的能量提升越来越小（边际收益递减）；这段尾巴正是 Frobenius 误差的平方和来源。';
  }
  slider.addEventListener('input', update);
  update();
})();
