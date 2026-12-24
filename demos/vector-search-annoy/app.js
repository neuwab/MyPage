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
  function dist2(a, b) { var dx = a.x - b.x, dy = a.y - b.y; return dx * dx + dy * dy; }

  var N = 140, K = 3, LEAF = 5;
  var CENTERS = [[0.26, 0.28], [0.72, 0.28], [0.34, 0.72], [0.74, 0.73]];
  var state = { trees: 3, budget: 20, seed: 20261224, q: { x: 0.54, y: 0.47 }, points: [], forest: [], lines: [] };

  function makePoints(seed) {
    var rng = mulberry32(seed);
    var pts = [];
    for (var i = 0; i < N; i++) {
      var c = CENTERS[i % CENTERS.length];
      var u1 = Math.max(1e-6, rng()), u2 = rng();
      var g1 = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
      var u3 = Math.max(1e-6, rng()), u4 = rng();
      var g2 = Math.sqrt(-2 * Math.log(u3)) * Math.cos(2 * Math.PI * u4);
      pts.push({ x: clamp(c[0] + 0.09 * g1, 0.03, 0.97), y: clamp(c[1] + 0.09 * g2, 0.03, 0.97) });
    }
    return pts;
  }

  function buildTree(rng, idx, lines) {
    if (idx.length <= LEAF) return { leaf: true, idx: idx };
    var p1, p2;
    for (var tries = 0; tries < 8; tries++) {
      p1 = state.points[idx[Math.floor(rng() * idx.length)]];
      p2 = state.points[idx[Math.floor(rng() * idx.length)]];
      if (p1 !== p2) break;
    }
    var nx = p2.x - p1.x, ny = p2.y - p1.y;
    if (Math.hypot(nx, ny) < 1e-9) return { leaf: true, idx: idx };
    var c = nx * (p1.x + p2.x) / 2 + ny * (p1.y + p2.y) / 2;
    var left = [], right = [];
    idx.forEach(function (i) {
      var pt = state.points[i];
      if (nx * pt.x + ny * pt.y - c <= 0) left.push(i); else right.push(i);
    });
    if (!left.length || !right.length) return { leaf: true, idx: idx };
    lines.push({ nx: nx, ny: ny, c: c });
    return { leaf: false, nx: nx, ny: ny, c: c, left: buildTree(rng, left, lines), right: buildTree(rng, right, lines) };
  }

  function buildForest() {
    var rng = mulberry32((state.seed ^ 0x5bd1e995) | 0);
    var forest = [];
    state.lines = [];
    for (var t = 0; t < state.trees; t++) {
      var lines = [];
      var root = buildTree(rng, Array.from({ length: N }, function (_, i) { return i; }), lines);
      if (t === 0) state.lines = lines;
      forest.push(root);
    }
    state.forest = forest;
  }

  function search(q, budget) {
    var visited = {}, order = [], pq = [];
    state.forest.forEach(function (root) { pq.push({ node: root, pr: 0 }); });
    while (pq.length && order.length < budget) {
      var bi = 0;
      for (var i = 1; i < pq.length; i++) if (pq[i].pr < pq[bi].pr) bi = i;
      var item = pq.splice(bi, 1)[0];
      var node = item.node;
      if (node.leaf) {
        node.idx.forEach(function (pi) { if (!visited[pi]) { visited[pi] = true; order.push(pi); } });
      } else {
        var s = node.nx * q.x + node.ny * q.y - node.c;
        var margin = Math.abs(s) / (Math.hypot(node.nx, node.ny) || 1);
        var nearNode = s <= 0 ? node.left : node.right;
        var farNode = s <= 0 ? node.right : node.left;
        if (nearNode) pq.push({ node: nearNode, pr: 0 });
        if (farNode) pq.push({ node: farNode, pr: margin });
      }
    }
    var arr = order.map(function (i) { return { i: i, d: dist2(q, state.points[i]) }; });
    arr.sort(function (a, b) { return a.d - b.d || a.i - b.i; });
    return { visited: order, top: arr.slice(0, K) };
  }

  function clipLine(l) {
    var pts = [];
    function add(x, y) {
      if (x < -1e-9 || x > 1 + 1e-9 || y < -1e-9 || y > 1 + 1e-9) return;
      for (var k = 0; k < pts.length; k++) if (Math.hypot(pts[k][0] - x, pts[k][1] - y) < 1e-6) return;
      pts.push([clamp(x, 0, 1), clamp(y, 0, 1)]);
    }
    if (Math.abs(l.ny) > 1e-9) {
      [0, 1].forEach(function (x) { add(x, (l.c - l.nx * x) / l.ny); });
    }
    if (Math.abs(l.nx) > 1e-9) {
      [0, 1].forEach(function (y) { add((l.c - l.ny * y) / l.nx, y); });
    }
    if (pts.length < 2) return null;
    var best = [pts[0], pts[1]], bd = -1;
    for (var i = 0; i < pts.length; i++) for (var j = i + 1; j < pts.length; j++) {
      var d = dist2({ x: pts[i][0], y: pts[i][1] }, { x: pts[j][0], y: pts[j][1] });
      if (d > bd) { bd = d; best = [pts[i], pts[j]]; }
    }
    return best;
  }

  var svg = document.getElementById('ann-cloud');
  var els = {
    trees: document.getElementById('ann-trees'),
    budget: document.getElementById('ann-budget'),
    visited: document.getElementById('ann-visited'),
    budgetRead: document.getElementById('ann-budget-read'),
    recall: document.getElementById('ann-recall'),
    exact: document.getElementById('ann-exact'),
    ret: document.getElementById('ann-ret'),
    note: document.getElementById('ann-note')
  };
  if (!svg || !els.trees) return;

  var PADX = 22, PADY = 22, BOXW = 516, BOXH = 336;
  function sx(x) { return PADX + x * BOXW; }
  function sy(y) { return PADY + y * BOXH; }

  function idOf(i) { return 'p' + String(i + 1).padStart(3, '0'); }

  function render() {
    els.trees.value = String(state.trees);
    els.budget.value = String(state.budget);
    document.getElementById('ann-trees-out').textContent = String(state.trees);
    document.getElementById('ann-budget-out').textContent = String(state.budget);
    els.budgetRead.textContent = String(state.budget) + ' 个点（去重）';

    var q = state.q, pts = state.points;
    var exact = pts.map(function (p, i) { return { i: i, d: dist2(q, p) }; }).sort(function (a, b) { return a.d - b.d || a.i - b.i; }).slice(0, K);
    var result = search(q, state.budget);
    var exactIds = exact.map(function (o) { return o.i; });
    var retIds = result.top.map(function (o) { return o.i; });
    var hit = retIds.filter(function (i) { return exactIds.indexOf(i) !== -1; }).length;
    var recall = hit / K;

    els.visited.textContent = result.visited.length + ' / ' + N;
    els.recall.textContent = hit + ' / ' + K + ' (' + Math.round(recall * 100) + '%)';
    els.exact.textContent = exactIds.map(idOf).join(' · ');
    els.ret.textContent = retIds.length ? retIds.map(idOf).join(' · ') : '—';

    var html = '';
    // grid box
    html += '<rect x="' + PADX + '" y="' + PADY + '" width="' + BOXW + '" height="' + BOXH + '" rx="8" fill="var(--panel2)" stroke="var(--line)"/>';
    // tree 0 split lines
    state.lines.forEach(function (l) {
      var seg = clipLine(l);
      if (!seg) return;
      html += '<line x1="' + sx(seg[0][0]).toFixed(1) + '" y1="' + sy(seg[0][1]).toFixed(1) + '" x2="' + sx(seg[1][0]).toFixed(1) + '" y2="' + sy(seg[1][1]).toFixed(1) + '" stroke="#4338ca" stroke-opacity=".2" stroke-width="1.2"/>';
    });
    // base points
    pts.forEach(function (p, i) {
      if (result.visited.indexOf(i) === -1 && exactIds.indexOf(i) === -1 && retIds.indexOf(i) === -1) {
        html += '<circle cx="' + sx(p.x).toFixed(1) + '" cy="' + sy(p.y).toFixed(1) + '" r="2.6" fill="#9aa9c4" opacity=".85"/>';
      }
    });
    // visited
    result.visited.forEach(function (i) {
      if (retIds.indexOf(i) !== -1) return;
      html += '<circle cx="' + sx(pts[i].x).toFixed(1) + '" cy="' + sy(pts[i].y).toFixed(1) + '" r="3.6" fill="#b45309"/>';
    });
    // exact rings
    exactIds.forEach(function (i) {
      html += '<circle cx="' + sx(pts[i].x).toFixed(1) + '" cy="' + sy(pts[i].y).toFixed(1) + '" r="8" fill="none" stroke="#12805f" stroke-width="2.2"/>';
    });
    // returned top-k
    retIds.forEach(function (i) {
      html += '<circle cx="' + sx(pts[i].x).toFixed(1) + '" cy="' + sy(pts[i].y).toFixed(1) + '" r="4.8" fill="#2563a8"/>';
    });
    // query
    html += '<circle cx="' + sx(q.x).toFixed(1) + '" cy="' + sy(q.y).toFixed(1) + '" r="13" fill="#4338ca" fill-opacity=".16"/>';
    html += '<circle cx="' + sx(q.x).toFixed(1) + '" cy="' + sy(q.y).toFixed(1) + '" r="5.6" fill="#4338ca" stroke="#fff" stroke-width="2"/>';
    html += '<text x="' + (PADX + 10) + '" y="' + (PADY + BOXH - 10) + '" font-size="11.5" fill="var(--mut)">浅色斜线：第 1 棵树的随机超平面切分</text>';
    svg.innerHTML = html;

    if (recall >= 1) {
      els.note.textContent = 'trees = ' + state.trees + '，search_k = ' + state.budget + '：只访问了 ' + result.visited.length + ' / ' + N + ' 个点（暴力 kNN 需要算 ' + N + ' 次距离），已找回全部 ' + K + ' 个精确近邻。把 search_k 调小试试 recall 何时下降。';
    } else {
      els.note.textContent = 'trees = ' + state.trees + '，search_k = ' + state.budget + '：访问了 ' + result.visited.length + ' / ' + N + ' 个点，但漏掉 ' + (K - hit) + ' 个精确近邻（recall ' + Math.round(recall * 100) + '%）。调大 search_k 或增加树的数量可以补回来。';
    }
  }

  function regen(seed) {
    state.seed = seed;
    state.points = makePoints(seed);
    buildForest();
    render();
  }

  els.trees.addEventListener('input', function () {
    state.trees = Number(this.value);
    buildForest();
    render();
  });
  els.budget.addEventListener('input', function () {
    state.budget = Number(this.value);
    render();
  });
  document.getElementById('ann-randq').addEventListener('click', function () {
    state.q = { x: 0.1 + Math.random() * 0.8, y: 0.1 + Math.random() * 0.8 };
    render();
  });
  document.getElementById('ann-regen').addEventListener('click', function () {
    regen((Math.floor(Math.random() * 1e9) + 1) | 0);
  });
  document.getElementById('ann-same').addEventListener('click', function () {
    state.q = { x: 0.54, y: 0.47 };
    render();
  });
  svg.addEventListener('click', function (ev) {
    var rect = svg.getBoundingClientRect();
    var vx = (ev.clientX - rect.left) / rect.width * 560;
    var vy = (ev.clientY - rect.top) / rect.height * 380;
    state.q = { x: clamp((vx - PADX) / BOXW, 0.02, 0.98), y: clamp((vy - PADY) / BOXH, 0.02, 0.98) };
    render();
  });

  state.points = makePoints(state.seed);
  buildForest();
  render();
})();
