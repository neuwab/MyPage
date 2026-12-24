(function () {
  'use strict';
  var MB = window.MB;
  if (!MB) return;

  // tiny fixed network: 3 -> 4 -> 2, ReLU, softmax + cross-entropy
  var X = [[1.0, 0.5, -1.0]];
  var W1 = [
    [0.6, -0.4, 0.3, 0.2],
    [0.5, 0.7, -0.2, 0.4],
    [-0.3, 0.2, 0.8, -0.5]
  ];
  var b1 = [0.1, -0.1, 0.05, 0.0];
  var W2 = [
    [0.7, -0.5],
    [-0.3, 0.8],
    [0.4, 0.2],
    [0.5, -0.6]
  ];
  var b2 = [0.0, 0.1];

  function zeros(r, c) { var M = []; for (var i = 0; i < r; i++) { M.push([]); for (var j = 0; j < c; j++) M[i].push(0); } return M; }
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
  function addRow(Z, b) { return Z.map(function (r) { return r.map(function (v, j) { return v + b[j]; }); }); }
  function relu(Z) { return Z.map(function (r) { return r.map(function (v) { return v > 0 ? v : 0; }); }); }
  function softmaxRow(Z) {
    return Z.map(function (r) {
      var mx = Math.max.apply(null, r);
      var ex = r.map(function (v) { return Math.exp(v - mx); });
      var s = ex.reduce(function (a, b) { return a + b; }, 0);
      return ex.map(function (v) { return v / s; });
    });
  }
  function elementwise(A, B) { return A.map(function (r, i) { return r.map(function (v, j) { return v * B[i][j]; }); }); }
  function scale(A, s) { return A.map(function (r) { return r.map(function (v) { return v * s; }); }); }

  // forward
  var Z1 = addRow(mul(X, W1), b1);
  var A1 = relu(Z1);
  var Z2 = addRow(mul(A1, W2), b2);
  var P = softmaxRow(Z2);
  var Y = [[0, 1]];
  var loss = -(Y[0][0] * Math.log(P[0][0]) + Y[0][1] * Math.log(P[0][1]));

  // backward
  var GP = P.map(function (r, i) { return r.map(function (v, j) { return -Y[i][j] / v; }); });
  var J = [[P[0][0] * (1 - P[0][0]), -P[0][0] * P[0][1]], [-P[0][1] * P[0][0], P[0][1] * (1 - P[0][1])]];
  var GZ2 = P.map(function (r, i) { return r.map(function (v, j) { return v - Y[i][j]; }); });
  var GW2 = mul(transpose(A1), GZ2);
  var Gb2 = zeros(1, 2);
  GZ2.forEach(function (r) { r.forEach(function (v, j) { Gb2[0][j] += v; }); });
  var GA1 = mul(GZ2, transpose(W2));
  var mask = Z1.map(function (r) { return r.map(function (v) { return v > 0 ? 1 : 0; }); });
  var GZ1 = elementwise(GA1, mask);
  var GW1 = mul(transpose(X), GZ1);
  var Gb1 = zeros(1, 4);
  GZ1.forEach(function (r) { r.forEach(function (v, j) { Gb1[0][j] += v; }); });
  var GX = mul(GZ1, transpose(W1));

  function maxAbs(M) { var m = 0; M.forEach(function (r) { r.forEach(function (v) { m = Math.max(m, Math.abs(v)); }); }); return m; }

  var steps = [
    {
      title: '前向：存下中间量',
      from: 'X (1×3)', to: 'P (1×2)',
      rule: '\\begin{aligned}Z_1&=XW_1+b_1,\\quad A_1=\\mathrm{ReLU}(Z_1)\\\\ Z_2&=A_1W_2+b_2,\\quad P=\\mathrm{softmax}(Z_2)\\end{aligned}',
      explain: '前向算一遍并缓存 Z₁、A₁、Z₂、P；反向时不需要重算，直接拿这些中间量。样本只有 1 行，y = [0, 1]，所以 L = −log p₂ = ' + MB.fmt(loss, 4) + '。',
      mats: [
        { name: 'X', M: X, shape: '1×3', digits: 2 },
        { name: 'Z₁ = XW₁ + b₁', M: Z1, shape: '1×4', digits: 3 },
        { name: 'A₁ = ReLU(Z₁)', M: A1, shape: '1×4', digits: 3 },
        { name: 'Z₂ = A₁W₂ + b₂', M: Z2, shape: '1×2', digits: 3 },
        { name: 'P = softmax(Z₂)', M: P, shape: '1×2', digits: 3, hot: true },
        { name: 'y（one-hot）', M: Y, shape: '1×2', digits: 0 }
      ]
    },
    {
      title: 'Softmax + CE：雅可比与塌缩',
      from: 'G_P (1×2)', to: 'G_Z₂ (1×2)',
      rule: '\\begin{aligned}G_P&=-\\frac{Y}{P},\\quad J=\\operatorname{diag}(P)-PP^\\top\\\\ G_{Z_2}&=J^\\top G_P=P-Y\\end{aligned}',
      explain: '先算 dL/dP = −y/P（逐元素），再经过 softmax 的雅可比 J。两项相消之后直接得到 G_Z₂ = P − Y，正是 p − y 的塌缩。',
      mats: [
        { name: 'G_P = −Y/P', M: GP, shape: '1×2', digits: 3, digitsForce: 3 },
        { name: 'J = diag(P) − PPᵀ', M: J, shape: '2×2', digits: 3, hot: true },
        { name: 'G_Z₂ = P − Y', M: GZ2, shape: '1×2', digits: 3, hot: true }
      ]
    },
    {
      title: '第二层权重与偏置',
      from: 'G_Z₂ (1×2)', to: 'G_W₂ (4×2), G_b₂ (1×2)',
      rule: 'G_{W_2}=A_1^\\top G_{Z_2},\\qquad G_{b_2}=\\mathrm{colsum}(G_{Z_2})',
      explain: 'Z₂ = A₁W₂ + b₂。乘法规则把 A₁ 放到左边转置、G_Z₂ 放右边；偏置 b₂ 对每个样本相加，所以梯度是沿样本维求和（这里只有 1 行样本，就是 G_Z₂ 本身）。',
      mats: [
        { name: 'A₁', M: A1, shape: '1×4', digits: 3 },
        { name: 'G_Z₂', M: GZ2, shape: '1×2', digits: 3 },
        { name: 'G_W₂ = A₁ᵀ G_Z₂', M: GW2, shape: '4×2', digits: 3, hot: true },
        { name: 'G_b₂ = colsum(G_Z₂)', M: Gb2, shape: '1×2', digits: 3, hot: true }
      ]
    },
    {
      title: '传回第一层激活',
      from: 'G_Z₂ (1×2)', to: 'G_A₁ (1×4)',
      rule: 'G_{A_1}=G_{Z_2}W_2^\\top',
      explain: '从 Z₂ = A₁W₂ + b₂ 对 A₁ 求梯度：G_A₁ = G_Z₂ W₂ᵀ。形状检查：(1×2)(2×4) = (1×4)，与 A₁ 同形。',
      mats: [
        { name: 'G_Z₂', M: GZ2, shape: '1×2', digits: 3 },
        { name: 'W₂', M: W2, shape: '4×2', digits: 2 },
        { name: 'G_A₁ = G_Z₂W₂ᵀ', M: GA1, shape: '1×4', digits: 3, hot: true }
      ]
    },
    {
      title: '穿过 ReLU',
      from: 'G_A₁ (1×4)', to: 'G_Z₁ (1×4)',
      rule: 'G_{Z_1}=G_{A_1}\\odot\\mathbf{1}[Z_1&gt;0]',
      explain: 'ReLU 的导数就是“正数保留、负数截断”的 mask。逐元素乘上 mask；注意形状不变，只是某些位置的梯度被清零。',
      mats: [
        { name: 'Z₁', M: Z1, shape: '1×4', digits: 3 },
        { name: 'mask 1[Z₁ > 0]', M: mask, shape: '1×4', digits: 0, hot: true },
        { name: 'G_A₁', M: GA1, shape: '1×4', digits: 3 },
        { name: 'G_Z₁ = G_A₁ ⊙ mask', M: GZ1, shape: '1×4', digits: 3, hot: true }
      ]
    },
    {
      title: '第一层权重与偏置',
      from: 'G_Z₁ (1×4)', to: 'G_W₁ (3×4), G_b₁ (1×4)',
      rule: 'G_{W_1}=X^\\top G_{Z_1},\\qquad G_{b_1}=\\mathrm{colsum}(G_{Z_1})',
      explain: '和线性层完全一样：G_W₁ = Xᵀ G_Z₁，形状 (3×1)(1×4) = (3×4)，正好与 W₁ 同形；G_b₁ 是把 G_Z₁ 沿样本维求和。',
      mats: [
        { name: 'X', M: X, shape: '1×3', digits: 2 },
        { name: 'G_Z₁', M: GZ1, shape: '1×4', digits: 3 },
        { name: 'G_W₁ = Xᵀ G_Z₁', M: GW1, shape: '3×4', digits: 3, hot: true },
        { name: 'G_b₁ = colsum(G_Z₁)', M: Gb1, shape: '1×4', digits: 3, hot: true }
      ]
    },
    {
      title: '如果还要继续往前传',
      from: 'G_Z₁ (1×4)', to: 'G_X (1×3)',
      rule: 'G_X=G_{Z_1}W_1^\\top',
      explain: '如果这一层前面还有网络，就把 G_Z₁ 继续传给 X：G_X = G_Z₁ W₁ᵀ，形状 (1×4)(4×3) = (1×3)。到这里一次完整的反向传播就结束了。',
      mats: [
        { name: 'G_Z₁', M: GZ1, shape: '1×4', digits: 3 },
        { name: 'W₁', M: W1, shape: '3×4', digits: 2 },
        { name: 'G_X = G_Z₁W₁ᵀ', M: GX, shape: '1×3', digits: 3, hot: true }
      ]
    }
  ];

  var cur = 0, ready = false;
  var els = {
    prev: document.getElementById('m-prev'),
    next: document.getElementById('m-next'),
    reset: document.getElementById('m-reset'),
    step: document.getElementById('m-step'),
    mats: document.getElementById('m-mats'),
    shape: document.getElementById('m-shape'),
    title: document.getElementById('m-title'),
    from: document.getElementById('m-from'),
    to: document.getElementById('m-to'),
    rule: document.getElementById('m-rule'),
    explain: document.getElementById('m-explain'),
    p: document.getElementById('m-p'),
    j: document.getElementById('m-j')
  };
  if (!els.prev) return;
  ready = true;

  function render() {
    var st = steps[cur];
    els.step.textContent = '第 ' + cur + ' / ' + (steps.length - 1) + ' 步 · ' + st.title;
    els.title.textContent = st.title;
    els.from.textContent = st.from;
    els.to.textContent = st.to;
    els.explain.textContent = st.explain;
    els.prev.disabled = cur === 0;
    els.next.disabled = cur === steps.length - 1;

    els.rule.innerHTML = '<span class="math display">' + st.rule + '</span>';
    MB.renderMath(els.rule);

    els.mats.innerHTML = st.mats.map(function (m, idx) {
      return '<div class="matbox"><h4>' + m.name + '<span class="shape">' + m.shape + '</span></h4><div class="matwrap" id="m-mat-' + idx + '"></div></div>';
    }).join('');
    st.mats.forEach(function (m, idx) {
      var opts = { digits: m.digits === undefined ? 3 : m.digits };
      if (m.hot) opts.color = function (v) { return Math.abs(v) > 1e-9 ? 'hot' : ''; };
      MB.renderMatrix(document.getElementById('m-mat-' + idx), m.M, null, null, opts);
    });

    els.shape.textContent = '形状演练：' + st.from + ' → ' + st.to + '，每个梯度都和它对应的前向量同形。';
    els.p.textContent = 'P = [' + P[0].map(function (v) { return MB.fmt(v, 4); }).join(', ') + ']，Y = [0, 1]，L = ' + MB.fmt(loss, 4) + '。';
    els.j.textContent = 'Softmax 雅可比 J 的每行/列和为 0；它与 G_P 相乘后就是 G_Z₂ = P − Y。';
  }

  els.prev.addEventListener('click', function () { if (cur > 0) { cur--; render(); } });
  els.next.addEventListener('click', function () { if (cur < steps.length - 1) { cur++; render(); } });
  els.reset.addEventListener('click', function () { cur = 0; render(); });
  render();
})();
