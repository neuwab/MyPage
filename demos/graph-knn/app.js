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
  function dist(ax, ay, bx, by) { var dx = ax - bx, dy = ay - by; return Math.sqrt(dx * dx + dy * dy); }
  function pdist(i, j) { return dist(pts[i].x, pts[i].y, pts[j].x, pts[j].y); }

  var N = 120, K = 5, M = 4, M0 = 8, EFC = 16, MAXL = 4;
  var CENTERS = [[0.24, 0.27], [0.73, 0.27], [0.31, 0.73], [0.75, 0.72]];
  var svg = document.getElementById('hnsw-svg');
  var els = {
    ef: document.getElementById('hnsw-ef'),
    out: document.getElementById('hnsw-ef-out'),
    layers: document.getElementById('hnsw-layers'),
    entry: document.getElementById('hnsw-entry'),
    visited: document.getElementById('hnsw-visited'),
    recall: document.getElementById('hnsw-recall'),
    exact: document.getElementById('hnsw-exact'),
    ret: document.getElementById('hnsw-ret'),
    note: document.getElementById('hnsw-note')
  };
  if (!svg || !els.ef) return;

  var state = { seed: 20261224, ef: 8, edge: 'all', q: { x: 0.54, y: 0.5 }, defaultQ: { x: 0.54, y: 0.5 } };
  var pts = [], levels = [], layerNbr = [], maxLevel = 0, entry = 0;

  function makePoints(seed) {
    var rng = mulberry32(seed);
    var arr = [];
    for (var i = 0; i < N; i++) {
      var c = CENTERS[i % CENTERS.length];
      var u1 = Math.max(1e-6, rng()), u2 = rng();
      var g1 = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
      var u3 = Math.max(1e-6, rng()), u4 = rng();
      var g2 = Math.sqrt(-2 * Math.log(u3)) * Math.cos(2 * Math.PI * u4);
      arr.push({ x: clamp(c[0] + 0.085 * g1, 0.03, 0.97), y: clamp(c[1] + 0.085 * g2, 0.03, 0.97) });
    }
    pts = arr;
  }

  function maxDeg(layer) { return layer === 0 ? M0 : M; }

  function greedySearch(qx, qy, ep, layer) {
    var cur = ep, cd = dist(qx, qy, pts[cur].x, pts[cur].y);
    var moved = true, guard = 0;
    while (moved && guard++ < 200) {
      moved = false;
      var list = layerNbr[layer][cur] || [];
      for (var k = 0; k < list.length; k++) {
        var nb = list[k], d = dist(qx, qy, pts[nb].x, pts[nb].y);
        if (d < cd - 1e-12) { cur = nb; cd = d; moved = true; }
      }
    }
    return { id: cur, d: cd };
  }

  function searchLayer(qx, qy, ep, ef, layer, wantVisited) {
    var visited = {}, visCount = 1;
    visited[ep] = true;
    var cand = [{ id: ep, d: dist(qx, qy, pts[ep].x, pts[ep].y) }];
    var res = [{ id: ep, d: cand[0].d }];
    var edges = {};
    function worstIdx() {
      var wi = 0;
      for (var i = 1; i < res.length; i++) if (res[i].d > res[wi].d) wi = i;
      return wi;
    }
    while (cand.length) {
      var bi = 0;
      for (var i = 1; i < cand.length; i++) if (cand[i].d < cand[bi].d) bi = i;
      var item = cand.splice(bi, 1)[0];
      if (res.length >= ef) {
        var wi = worstIdx();
        if (item.d > res[wi].d) break;
      }
      var nbrs = layerNbr[layer][item.id] || [];
      for (var k = 0; k < nbrs.length; k++) {
        var nb = nbrs[k];
        if (visited[nb]) continue;
        visited[nb] = true; visCount++;
        var d = dist(qx, qy, pts[nb].x, pts[nb].y);
        var wi2 = res.length >= ef ? worstIdx() : -1;
        if (res.length < ef || d < res[wi2].d) {
          cand.push({ id: nb, d: d });
          res.push({ id: nb, d: d });
          if (res.length > ef) res.splice(worstIdx(), 1);
          if (wantVisited) edges[Math.min(item.id, nb) + '-' + Math.max(item.id, nb)] = true;
        }
      }
    }
    res.sort(function (a, b) { return a.d - b.d || a.id - b.id; });
    return { res: res, visited: visited, visCount: visCount, edges: edges };
  }

  // heuristic neighbor selection; optionally fill remaining slots with nearest skipped candidates
  function selectNeighbors(nodeId, cands, maxM, allowFill) {
    var sorted = cands.slice().sort(function (a, b) { return a.d - b.d || a.id - b.id; });
    var selected = [];
    var skipped = [];
    for (var i = 0; i < sorted.length && selected.length < maxM; i++) {
      var c = sorted[i];
      if (c.id === nodeId) continue;
      var ok = true;
      for (var j = 0; j < selected.length; j++) {
        if (pdist(c.id, selected[j]) < c.d - 1e-12) { ok = false; break; }
      }
      if (ok) selected.push(c.id); else skipped.push(c);
    }
    if (allowFill) {
      for (var s = 0; s < skipped.length && selected.length < maxM; s++) {
        if (selected.indexOf(skipped[s].id) === -1) selected.push(skipped[s].id);
      }
    }
    if (!selected.length && sorted.length) {
      for (var z = 0; z < sorted.length && selected.length < 1; z++) if (sorted[z].id !== nodeId) selected.push(sorted[z].id);
    }
    return selected;
  }

  function buildHNSW(seed) {
    var rng = mulberry32((seed ^ 0x9e3779b9) | 0);
    var mL = 1 / Math.log(M);
    levels = [];
    for (var i = 0; i < N; i++) {
      var u = Math.max(1e-9, rng());
      levels.push(Math.min(MAXL, Math.floor(-Math.log(u) * mL)));
    }
    layerNbr = [];
    for (var l = 0; l <= MAXL; l++) {
      var arr = [];
      for (var v = 0; v < N; v++) arr.push([]);
      layerNbr.push(arr);
    }
    var order = [];
    for (var j = 0; j < N; j++) order.push(j);
    for (var t = order.length - 1; t > 0; t--) {
      var r = Math.floor(rng() * (t + 1));
      var tmp = order[t]; order[t] = order[r]; order[r] = tmp;
    }
    entry = order[0];
    maxLevel = levels[entry];
    for (var oi = 1; oi < order.length; oi++) {
      var q = order[oi], ql = levels[q];
      var ep = entry;
      for (var lc = maxLevel; lc > ql; lc--) {
        var g = greedySearch(pts[q].x, pts[q].y, ep, lc);
        ep = g.id;
      }
      for (var layer = Math.min(ql, maxLevel); layer >= 0; layer--) {
        var found = searchLayer(pts[q].x, pts[q].y, ep, EFC, layer, false);
        var md = maxDeg(layer);
        var cands = found.res.filter(function (c) { return c.id !== q; });
        var selected = selectNeighbors(q, cands, md, true);
        layerNbr[layer][q] = selected.slice();
        selected.forEach(function (s) {
          var list = layerNbr[layer][s];
          if (list.indexOf(q) === -1) list.push(q);
          if (list.length > md) {
            var recl = list.map(function (nb) { return { id: nb, d: pdist(s, nb) }; });
            layerNbr[layer][s] = selectNeighbors(s, recl, md, true);
          }
        });
        if (cands.length) ep = cands[0].id;
      }
      if (ql > maxLevel) { entry = q; maxLevel = ql; }
    }
  }

  function queryHNSW(qx, qy, ef) {
    var ep = entry;
    var upRoute = [ep];
    for (var lc = maxLevel; lc >= 1; lc--) {
      var g = greedySearch(qx, qy, ep, lc);
      ep = g.id;
      if (upRoute[upRoute.length - 1] !== ep) upRoute.push(ep);
    }
    var found = searchLayer(qx, qy, ep, ef, 0, true);
    return { top: found.res.slice(0, K), visited: found.visited, visCount: found.visCount, edges: found.edges, upRoute: upRoute, entryLayer0: ep };
  }

  var PADX = 22, PADY = 22, BOXW = 516, BOXH = 336;
  function sx(x) { return PADX + x * BOXW; }
  function sy(y) { return PADY + y * BOXH; }
  function idOf(i) { return 'p' + String(i + 1).padStart(3, '0'); }

  function render() {
    els.ef.value = String(state.ef);
    els.out.textContent = String(state.ef);
    document.querySelectorAll('#hnsw-edge button').forEach(function (b) { b.classList.toggle('on', b.dataset.edge === state.edge); });

    var q = state.q;
    var exact = pts.map(function (p, i) { return { i: i, d: dist(q.x, q.y, p.x, p.y) }; }).sort(function (a, b) { return a.d - b.d || a.i - b.i; }).slice(0, K);
    var exactIds = exact.map(function (o) { return o.i; });
    var res = queryHNSW(q.x, q.y, state.ef);
    var retIds = res.top.map(function (o) { return o.id; });
    var hit = retIds.filter(function (i) { return exactIds.indexOf(i) !== -1; }).length;

    var layerCounts = [];
    for (var l = 0; l <= maxLevel; l++) {
      var c = 0;
      for (var v = 0; v < N; v++) if (levels[v] >= l) c++;
      layerCounts.push('L' + l + ':' + c);
    }
    els.layers.textContent = (maxLevel + 1) + ' 层 · ' + layerCounts.join(' ');
    els.entry.textContent = idOf(entry);
    els.visited.textContent = res.visCount + ' / ' + N;
    els.recall.textContent = hit + ' / ' + K + ' (' + Math.round(hit / K * 100) + '%)';
    els.exact.textContent = exactIds.map(idOf).join(' · ');
    els.ret.textContent = retIds.length ? retIds.map(idOf).join(' · ') : '—';

    var html = '';
    html += '<rect x="' + PADX + '" y="' + PADY + '" width="' + BOXW + '" height="' + BOXH + '" rx="8" fill="var(--panel2)" stroke="var(--line)"/>';

    // edge sets
    var drawn = {};
    if (state.edge !== 'up') {
      for (var a = 0; a < N; a++) {
        var nb0 = layerNbr[0][a] || [];
        for (var b = 0; b < nb0.length; b++) {
          var bb = nb0[b], key = Math.min(a, bb) + '-' + Math.max(a, bb);
          if (drawn[key]) continue; drawn[key] = true;
          var hi = res.edges[key] && state.edge === 'all';
          html += '<line x1="' + sx(pts[a].x).toFixed(1) + '" y1="' + sy(pts[a].y).toFixed(1) + '" x2="' + sx(pts[bb].x).toFixed(1) + '" y2="' + sy(pts[bb].y).toFixed(1) + '" stroke="' + (hi ? '#2563a8' : '#9aa9c4') + '" stroke-opacity="' + (hi ? '.65' : '.24') + '" stroke-width="' + (hi ? '1.8' : '1') + '"/>';
        }
      }
    }
    if (state.edge !== 'base') {
      for (var ll = 1; ll <= maxLevel; ll++) {
        var seen = {};
        for (var a2 = 0; a2 < N; a2++) {
          var nl = layerNbr[ll][a2] || [];
          for (var b2 = 0; b2 < nl.length; b2++) {
            var n2 = nl[b2], k2 = Math.min(a2, n2) + '-' + Math.max(a2, n2);
            if (seen[k2]) continue; seen[k2] = true;
            html += '<line x1="' + sx(pts[a2].x).toFixed(1) + '" y1="' + sy(pts[a2].y).toFixed(1) + '" x2="' + sx(pts[n2].x).toFixed(1) + '" y2="' + sy(pts[n2].y).toFixed(1) + '" stroke="#4338ca" stroke-opacity=".32" stroke-width="1.25"/>';
          }
        }
      }
    }
    // upper route
    if (res.upRoute.length > 1) {
      var rp = res.upRoute.map(function (id) { return sx(pts[id].x).toFixed(1) + ',' + sy(pts[id].y).toFixed(1); }).join(' ');
      html += '<polyline points="' + rp + '" fill="none" stroke="#4338ca" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" opacity=".9"/>';
    }
    // base points
    pts.forEach(function (p, i) {
      if (res.visited[i] || exactIds.indexOf(i) !== -1 || retIds.indexOf(i) !== -1 || i === entry) return;
      html += '<circle cx="' + sx(p.x).toFixed(1) + '" cy="' + sy(p.y).toFixed(1) + '" r="2.4" fill="#9aa9c4" opacity=".8"/>';
    });
    // visited
    Object.keys(res.visited).forEach(function (key) {
      var i = Number(key);
      if (retIds.indexOf(i) !== -1 || exactIds.indexOf(i) !== -1) return;
      html += '<circle cx="' + sx(pts[i].x).toFixed(1) + '" cy="' + sy(pts[i].y).toFixed(1) + '" r="3.4" fill="#b45309"/>';
    });
    // exact rings
    exactIds.forEach(function (i) {
      html += '<circle cx="' + sx(pts[i].x).toFixed(1) + '" cy="' + sy(pts[i].y).toFixed(1) + '" r="8" fill="none" stroke="#12805f" stroke-width="2.2"/>';
    });
    // returned
    retIds.forEach(function (i) {
      html += '<circle cx="' + sx(pts[i].x).toFixed(1) + '" cy="' + sy(pts[i].y).toFixed(1) + '" r="4.6" fill="#2563a8"/>';
    });
    // entry marker
    html += '<circle cx="' + sx(pts[entry].x).toFixed(1) + '" cy="' + sy(pts[entry].y).toFixed(1) + '" r="9" fill="none" stroke="#4338ca" stroke-width="2" stroke-dasharray="3 2"/>';
    // query
    html += '<circle cx="' + sx(q.x).toFixed(1) + '" cy="' + sy(q.y).toFixed(1) + '" r="13" fill="#4338ca" fill-opacity=".16"/>';
    html += '<circle cx="' + sx(q.x).toFixed(1) + '" cy="' + sy(q.y).toFixed(1) + '" r="5.6" fill="#4338ca" stroke="#fff" stroke-width="2"/>';
    html += '<text x="' + (PADX + 10) + '" y="' + (PADY + BOXH - 10) + '" font-size="11.5" fill="var(--mut)">虚线紫圈：入口点 · 紫折线：上层贪心路径 · 蓝边：Layer 0 搜索经过的边</text>';
    svg.innerHTML = html;

    if (hit === K) {
      els.note.textContent = 'efSearch = ' + state.ef + '：在 Layer 0 访问了 ' + res.visCount + ' / ' + N + ' 个节点就找回了全部 ' + K + ' 个精确近邻（暴力 kNN 要算 ' + N + ' 次距离）。把 efSearch 调小试试何时漏掉近邻。';
    } else {
      els.note.textContent = 'efSearch = ' + state.ef + '：访问了 ' + res.visCount + ' / ' + N + ' 个节点，漏掉 ' + (K - hit) + ' 个精确近邻（recall ' + Math.round(hit / K * 100) + '%）。增大 efSearch 通常能把它们找回来，代价是访问更多节点。';
    }
  }

  els.ef.addEventListener('input', function () { state.ef = Number(this.value); render(); });
  document.getElementById('hnsw-edge').addEventListener('click', function (ev) {
    var b = ev.target.closest('button[data-edge]');
    if (!b) return;
    state.edge = b.dataset.edge;
    render();
  });
  document.getElementById('hnsw-randq').addEventListener('click', function () {
    state.q = { x: 0.08 + Math.random() * 0.84, y: 0.08 + Math.random() * 0.84 };
    render();
  });
  document.getElementById('hnsw-same').addEventListener('click', function () {
    state.q = { x: state.defaultQ.x, y: state.defaultQ.y };
    render();
  });
  document.getElementById('hnsw-regen').addEventListener('click', function () {
    state.seed = (Math.floor(Math.random() * 1e9) + 1) | 0;
    makePoints(state.seed);
    buildHNSW(state.seed);
    render();
  });
  svg.addEventListener('click', function (ev) {
    var rect = svg.getBoundingClientRect();
    var vx = (ev.clientX - rect.left) / rect.width * 560;
    var vy = (ev.clientY - rect.top) / rect.height * 380;
    state.q = { x: clamp((vx - PADX) / BOXW, 0.02, 0.98), y: clamp((vy - PADY) / BOXH, 0.02, 0.98) };
    render();
  });

  makePoints(state.seed);
  buildHNSW(state.seed);
  render();
})();
