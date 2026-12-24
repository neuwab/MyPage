(function () {
  'use strict';

  var NAMES = ['A', 'B', 'C', 'D', 'E', 'F'];
  var EDGES = [[0, 1], [0, 2], [1, 2], [1, 3], [2, 0], [2, 4], [3, 4], [4, 2], [4, 5], [5, 0], [5, 3]];
  var POS = [[318, 82], [138, 142], [284, 192], [168, 286], [402, 274], [462, 132]];
  var N = NAMES.length;
  var OUT = [];
  for (var i = 0; i < N; i++) OUT.push([]);
  EDGES.forEach(function (e) { OUT[e[0]].push(e[1]); });
  var HAS = {};
  EDGES.forEach(function (e) { HAS[e[0] + '>' + e[1]] = true; });

  var svg = document.getElementById('pr-svg');
  var slider = document.getElementById('pr-d');
  if (!svg || !slider) return;
  var state = { d: 0.85, walk: null };

  function pageRank(d) {
    var p = [], nxt = [], it = 0;
    for (var i = 0; i < N; i++) p.push(1 / N);
    for (var t = 0; t < 500; t++) {
      nxt = [];
      for (var u = 0; u < N; u++) nxt.push((1 - d) / N);
      for (var v = 0; v < N; v++) {
        var share = d * p[v] / OUT[v].length;
        for (var k = 0; k < OUT[v].length; k++) nxt[OUT[v][k]] += share;
      }
      var diff = 0;
      for (var z = 0; z < N; z++) diff += Math.abs(nxt[z] - p[z]);
      p = nxt; it++;
      if (diff < 1e-12) break;
    }
    return { p: p, iters: it };
  }

  function randomWalk(d, steps, rng) {
    var counts = [], cur = Math.floor(rng() * N);
    for (var i = 0; i < N; i++) counts.push(0);
    for (var s = 0; s < steps; s++) {
      counts[cur]++;
      if (rng() < d) {
        var out = OUT[cur];
        cur = out[Math.floor(rng() * out.length)];
      } else {
        cur = Math.floor(rng() * N);
      }
    }
    var freq = counts.map(function (c) { return c / steps; });
    var top = 0;
    for (var j = 1; j < N; j++) if (freq[j] > freq[top]) top = j;
    return { freq: freq, top: top };
  }

  var seed = 777;
  function lcg() {
    seed = (seed * 1664525 + 1013904223) | 0;
    return ((seed >>> 0) / 4294967296);
  }

  function edgeD(s, t, rs, rt) {
    var x1 = POS[s][0], y1 = POS[s][1], x2 = POS[t][0], y2 = POS[t][1];
    var dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
    var ux = dx / len, uy = dy / len, px = -uy, py = ux;
    if (!HAS[t + '>' + s]) {
      return 'M' + (x1 + ux * (rs + 2)).toFixed(1) + ' ' + (y1 + uy * (rs + 2)).toFixed(1) + ' L' + (x2 - ux * (rt + 4)).toFixed(1) + ' ' + (y2 - uy * (rt + 4)).toFixed(1);
    }
    var bend = 18, mx = (x1 + x2) / 2 + px * bend, my = (y1 + y2) / 2 + py * bend;
    function trim(cx, cy, rr) {
      var vx = mx - cx, vy = my - cy, l = Math.hypot(vx, vy) || 1;
      return [cx + vx / l * rr, cy + vy / l * rr];
    }
    var a = trim(x1, y1, rs + 2), b = trim(x2, y2, rt + 4);
    return 'M' + a[0].toFixed(1) + ' ' + a[1].toFixed(1) + ' Q' + mx.toFixed(1) + ' ' + my.toFixed(1) + ' ' + b[0].toFixed(1) + ' ' + b[1].toFixed(1);
  }

  function render() {
    slider.value = String(state.d);
    document.getElementById('pr-d-out').textContent = Number(state.d).toFixed(2);
    var res = pageRank(state.d);
    var p = res.p;
    var maxP = Math.max.apply(null, p);
    var top = 0;
    for (var i = 1; i < N; i++) if (p[i] > p[top]) top = i;

    document.getElementById('pr-iters').textContent = res.iters + ' 轮';
    document.getElementById('pr-top').textContent = NAMES[top] + ' · ' + (p[top] * 100).toFixed(2) + '%';
    document.getElementById('pr-sum').textContent = p.reduce(function (a, b) { return a + b; }, 0).toFixed(6);
    if (state.walk) {
      document.getElementById('pr-walktop').textContent = NAMES[state.walk.top] + ' · ' + (state.walk.freq[state.walk.top] * 100).toFixed(1) + '%';
    } else {
      document.getElementById('pr-walktop').textContent = '—（点上方按钮）';
    }

    // bars
    document.getElementById('pr-bars').innerHTML = NAMES.map(function (name, k) {
      var w = (p[k] / maxP * 100).toFixed(1);
      return '<div class="prrow"><span class="prlabel">' + name + '</span><span class="prbar"><i style="width:' + w + '%"></i></span><span class="prval">' + (p[k] * 100).toFixed(2) + '%</span></div>';
    }).join('');

    // graph
    var radii = p.map(function (v) { return 11 + 22 * (v / maxP); });
    var html = '';
    html += '<defs><marker id="prar" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto"><path d="M0 0 L10 5 L0 10 z" fill="#8b9bb5"/></marker></defs>';
    html += '<rect x="18" y="16" width="524" height="348" rx="10" fill="var(--panel2)" stroke="var(--line)"/>';
    EDGES.forEach(function (e) {
      html += '<path d="' + edgeD(e[0], e[1], radii[e[0]], radii[e[1]]) + '" fill="none" stroke="#9aa9c4" stroke-width="1.7" stroke-opacity=".8" marker-end="url(#prar)"/>';
    });
    NAMES.forEach(function (name, k) {
      var x = POS[k][0], y = POS[k][1], r = radii[k];
      var fill = k === top ? 'rgba(18,128,95,.26)' : 'rgba(18,128,95,.13)';
      html += '<circle cx="' + x + '" cy="' + y + '" r="' + r.toFixed(1) + '" fill="' + fill + '" stroke="#12805f" stroke-width="2.2"/>';
      html += '<text x="' + x + '" y="' + (y + 4.5) + '" text-anchor="middle" font-size="14" font-weight="700" fill="#0e6a4f">' + name + '</text>';
      html += '<text x="' + x + '" y="' + (y + r + 16) + '" text-anchor="middle" font-size="11.5" font-family="ui-monospace,Menlo,Consolas,monospace" fill="var(--mut)">' + (p[k] * 100).toFixed(1) + '%</text>';
    });
    svg.innerHTML = html;

    var note = document.getElementById('pr-note');
    var base = 'd = ' + state.d.toFixed(2) + '：幂迭代 ' + res.iters + ' 轮收敛，当前最高 PageRank 是 ' + NAMES[top] + '（' + (p[top] * 100).toFixed(2) + '%）。';
    if (state.d < 0.3) base += '阻尼很小，分布被拉向均匀（各节点约 1/6 ≈ 16.7%），收敛很快。';
    else base += 'C 是中心节点（被 A、B、E 指向）；阻尼越大越由链接结构主导、收敛也越慢。';
    if (state.walk) {
      var walk = state.walk;
      base += ' 随机游走 5000 步访问频率最高的是 ' + NAMES[walk.top] + '（' + (walk.freq[walk.top] * 100).toFixed(1) + '%），与理论值 ' + (p[walk.top] * 100).toFixed(1) + '% 吻合。';
    }
    note.textContent = base;
  }

  slider.addEventListener('input', function () {
    state.d = Number(this.value);
    state.walk = null;
    render();
  });
  document.getElementById('pr-walk').addEventListener('click', function () {
    seed = (seed * 22695477 + 1) | 0;
    state.walk = randomWalk(state.d, 5000, lcg);
    render();
  });
  render();
})();
