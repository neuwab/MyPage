(function () {
  'use strict';
  var MB = window.MB;
  if (!MB) return;

  var X0 = [[1.0, 0.4], [-0.3, 0.8]];
  var W = [[0.7, -0.2], [0.4, 0.6]];
  var Y = [[0.8, 0.1], [-0.1, 0.9]];

  function clone(M) { return M.map(function (r) { return r.slice(); }); }
  function add(A, B) { return A.map(function (r, i) { return r.map(function (v, j) { return v + B[i][j]; }); }); }
  function sub(A, B) { return A.map(function (r, i) { return r.map(function (v, j) { return v - B[i][j]; }); }); }
  function scale(A, s) { return A.map(function (r) { return r.map(function (v) { return v * s; }); }); }
  function mul(A, B) {
    var m = A.length, n = B[0].length, p = B.length;
    var C = [];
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
  function frob2(A) {
    var s = 0;
    A.forEach(function (r) { r.forEach(function (v) { s += v * v; }); });
    return s;
  }
  function f(X) { return frob2(sub(mul(X, W), Y)); }
  function grad(X) {
    // f = ||XW - Y||_F^2  =>  G = 2 (XW - Y) W^T
    return scale(mul(sub(mul(X, W), Y), transpose(W)), 2);
  }
  function inner(A, B) {
    var s = 0;
    for (var i = 0; i < A.length; i++) for (var j = 0; j < A[0].length; j++) s += A[i][j] * B[i][j];
    return s;
  }
  function randomDir() {
    var D = [];
    for (var i = 0; i < 2; i++) {
      D.push([]);
      for (var j = 0; j < 2; j++) D[i].push((Math.random() * 2 - 1) || 0.1);
    }
    return D;
  }

  var state = { X: clone(X0), D: [[1, -0.5], [0.4, 1]], s: 0.001 };
  var els = {
    slider: document.getElementById('a-s'),
    out: document.getElementById('a-s-out'),
    note: document.getElementById('a-note'),
    real: document.getElementById('a-real'),
    pred: document.getElementById('a-pred'),
    res: document.getElementById('a-res'),
    ratio: document.getElementById('a-ratio')
  };
  if (!els.slider) return;

  function render() {
    var dX = scale(state.D, state.s);
    var G = grad(state.X);
    var f0 = f(state.X);
    var f1 = f(add(state.X, dX));
    var real = f1 - f0;
    var pred = inner(G, dX);
    var res = Math.abs(real - pred);
    var ratio = Math.abs(real) > 1e-12 ? res / Math.abs(real) : 0;

    MB.renderMatrix(document.getElementById('a-X'), state.X, null, null, { digits: 3 });
    MB.renderMatrix(document.getElementById('a-dX'), dX, null, null, { digits: 4 });
    MB.renderMatrix(document.getElementById('a-W'), W, null, null, { digits: 2 });
    var maxG = Math.max.apply(null, G.map(function (r) { return Math.max.apply(null, r.map(Math.abs)); }));
    MB.renderMatrix(document.getElementById('a-G'), G, null, null, { digits: 3, color: MB.matrixNormColor(maxG) });

    els.slider.value = String(state.s);
    els.out.textContent = MB.fmt(state.s, 3);
    els.real.textContent = MB.fmtSci(real);
    els.pred.textContent = MB.fmtSci(pred);
    els.res.textContent = MB.fmtSci(res);
    els.ratio.textContent = MB.fmt(ratio * 100, 2) + '%';
    els.note.textContent = '固定：W = [[' + W[0].map(function (v) { return MB.fmt(v, 1); }).join(', ') + '], [' + W[1].map(function (v) { return MB.fmt(v, 1); }).join(', ') + ']]，Y 同理。当前 f(X) = ' + MB.fmt(f0, 4) + '，s 越接近 0，右侧残差比例越小。';
  }

  els.slider.addEventListener('input', function () {
    state.s = Number(this.value);
    render();
  });
  document.getElementById('a-dir').addEventListener('click', function () {
    state.D = randomDir();
    render();
  });
  document.getElementById('a-resetX').addEventListener('click', function () {
    state.X = clone(X0);
    state.s = 0.001;
    render();
  });

  render();
})();
