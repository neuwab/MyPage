(function () {
  'use strict';
  var MB = window.MB;
  if (!MB) return;

  var X = [[1.0, 0.5], [-0.4, 0.8]];
  var W = [[0.6, -0.3], [0.2, 0.9]];
  var Y = [[0.4, 0.1], [-0.2, 0.7]];

  function mul(A, B) {
    var m = A.length, n = B[0].length, p = B.length, C = [];
    for (var i = 0; i < m; i++) {
      C.push([]);
      for (var j = 0; j < n; j++) {
        var s = 0;
        for (var k = 0; k < p; k++) s += A[i][k] * B[k][j];
        C[i].push(s);
      }
    }
    return C;
  }
  function transpose(A) { return A[0].map(function (_, j) { return A.map(function (r) { return r[j]; }); }); }
  function sub(A, B) { return A.map(function (r, i) { return r.map(function (v, j) { return v - B[i][j]; }); }); }
  function scale(A, s) { return A.map(function (r) { return r.map(function (v) { return v * s; }); }); }
  function f(Wm) {
    // f(W) = sum_ij log(1 + (XW - Y)_ij^2)
    var R = sub(mul(X, Wm), Y), s = 0;
    R.forEach(function (r) { r.forEach(function (v) { s += Math.log(1 + v * v); }); });
    return s;
  }
  function analyticGrad(Wm) {
    // R = XW - Y; G = 2 X^T ( R / (1 + R^2) )
    var R = sub(mul(X, Wm), Y);
    var S = R.map(function (r) { return r.map(function (v) { return v / (1 + v * v); }); });
    return scale(mul(transpose(X), S), 2);
  }

  function numericGrad(Wm, eps) {
    var G = [[0, 0], [0, 0]];
    for (var i = 0; i < 2; i++) {
      for (var j = 0; j < 2; j++) {
        var Wp = Wm.map(function (r) { return r.slice(); });
        var Wm2 = Wm.map(function (r) { return r.slice(); });
        Wp[i][j] += eps;
        Wm2[i][j] -= eps;
        G[i][j] = (f(Wp) - f(Wm2)) / (2 * eps);
      }
    }
    return G;
  }

  function maxAbsDiff(A, B) {
    var m = 0;
    for (var i = 0; i < 2; i++) for (var j = 0; j < 2; j++) m = Math.max(m, Math.abs(A[i][j] - B[i][j]));
    return m;
  }
  function maxAbs2(A) {
    var m = 0;
    for (var i = 0; i < 2; i++) for (var j = 0; j < 2; j++) m = Math.max(m, Math.abs(A[i][j]));
    return m;
  }

  var G0 = analyticGrad(W);
  var errs = [];
  for (var e = -10; e <= -1 + 1e-9; e += 0.5) {
    var eps = Math.pow(10, e);
    errs.push({ e: e, err: maxAbsDiff(G0, numericGrad(W, eps)) });
  }

  var els = {
    slider: document.getElementById('g-eps'),
    out: document.getElementById('g-eps-out'),
    e: document.getElementById('g-e'),
    cur: document.getElementById('g-cur'),
    maxerr: document.getElementById('g-maxerr'),
    note: document.getElementById('g-note'),
    chart: document.getElementById('g-chart')
  };
  if (!els.slider) return;

  function log10(x) { return Math.log(Math.max(x, 1e-300)) / Math.LN10; }

  function drawChart(currentE) {
    var CW = 560, CH = 280, L = 56, R = 18, T = 22, B = 42;
    var vals = errs.map(function (p) { return log10(p.err); });
    var ymin = Math.floor(Math.min.apply(null, vals) - 0.4);
    var ymax = Math.ceil(Math.max.apply(null, vals) + 0.4);
    function sx(e) { return L + (e + 10) / 9 * (CW - L - R); }
    function sy(v) { return T + (ymax - v) / (ymax - ymin) * (CH - T - B); }

    var html = '';
    // horizontal grid & y labels
    for (var y = ymin; y <= ymax; y++) {
      var yy = sy(y);
      html += '<line x1="' + L + '" y1="' + yy.toFixed(1) + '" x2="' + (CW - R) + '" y2="' + yy.toFixed(1) + '" stroke="var(--line)" stroke-width="1"/>';
      html += '<text x="' + (L - 8) + '" y="' + (yy + 4).toFixed(1) + '" text-anchor="end" font-size="12" fill="var(--mut)" font-family="var(--mono)">10^' + y + '</text>';
    }
    // x ticks
    for (var xe = -10; xe <= -1; xe += 1) {
      var xx = sx(xe);
      html += '<line x1="' + xx.toFixed(1) + '" y1="' + T + '" x2="' + xx.toFixed(1) + '" y2="' + (CH - B) + '" stroke="var(--line)" stroke-opacity=".55" stroke-width="1"/>';
      if (xe % 2 === 0) html += '<text x="' + xx.toFixed(1) + '" y="' + (CH - B + 18) + '" text-anchor="middle" font-size="12" fill="var(--mut)" font-family="var(--mono)">' + xe + '</text>';
    }
    // axes
    html += '<line x1="' + L + '" y1="' + (CH - B) + '" x2="' + (CW - R) + '" y2="' + (CH - B) + '" stroke="var(--line-strong)" stroke-width="1.5"/>';
    html += '<line x1="' + L + '" y1="' + T + '" x2="' + L + '" y2="' + (CH - B) + '" stroke="var(--line-strong)" stroke-width="1.5"/>';
    html += '<text x="' + (CW - R) + '" y="' + (CH - 8) + '" text-anchor="end" font-size="12" fill="var(--mut)">log₁₀ ε</text>';
    html += '<text x="' + L + '" y="14" font-size="12" fill="var(--mut)">最大绝对误差（对数刻度）</text>';
    // curve
    var pts = errs.map(function (p) { return sx(p.e).toFixed(1) + ',' + sy(log10(p.err)).toFixed(1); }).join(' ');
    html += '<polyline points="' + pts + '" fill="none" stroke="var(--violet)" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>';
    // current marker
    var curErr = maxAbsDiff(G0, numericGrad(W, Math.pow(10, currentE)));
    var cx = sx(currentE), cy = sy(log10(curErr));
    html += '<line x1="' + cx.toFixed(1) + '" y1="' + T + '" x2="' + cx.toFixed(1) + '" y2="' + (CH - B) + '" stroke="var(--rose)" stroke-width="1.4" stroke-dasharray="4 4"/>';
    html += '<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="5" fill="var(--rose)" stroke="var(--panel)" stroke-width="2"/>';
    els.chart.innerHTML = html;
  }

  function render() {
    var exponent = Number(els.slider.value);
    var eps = Math.pow(10, exponent);
    var Gn = numericGrad(W, eps);
    var curErr = maxAbsDiff(G0, Gn);
    var best = errs.reduce(function (a, b) { return b.err < a.err ? b : a; }, errs[0]);

    els.out.textContent = MB.fmt(exponent, 2).replace('-0.00', '0.00');
    els.e.textContent = eps.toExponential(2).replace('e+', 'e');
    els.cur.textContent = curErr.toExponential(2);
    els.maxerr.textContent = best.err.toExponential(2) + ' @ ε=10^' + MB.fmt(best.e, 1);
    els.note.textContent = '解析梯度 = 2Xᵀ(R/(1+R²))，R = XW−Y。随着 ε 从 10⁻¹ 减到 10⁻⁵ 左右，差分误差迅速下降；继续减小到 10⁻¹⁰ 时，浮点舍入误差开始抬头。';

    var mG = Math.max(maxAbs2(G0), maxAbs2(Gn), 1e-6);
    MB.renderMatrix(document.getElementById('g-analytic'), G0, null, null, { digits: 4, color: MB.matrixNormColor(mG) });
    MB.renderMatrix(document.getElementById('g-numeric'), Gn, null, null, { digits: 4, color: MB.matrixNormColor(mG) });
    drawChart(exponent);
  }

  els.slider.addEventListener('input', render);
  render();
})();
