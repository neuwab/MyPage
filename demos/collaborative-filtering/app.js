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

  var USERS = ['u₁', 'u₂', 'u₃', 'u₄', 'u₅', 'u₆'];
  var ITEMS = [
    { short: 'i₁', name: '科幻' }, { short: 'i₂', name: '动作' }, { short: 'i₃', name: '喜剧' },
    { short: 'i₄', name: '爱情' }, { short: 'i₅', name: '悬疑' }, { short: 'i₆', name: '动画' }, { short: 'i₇', name: '纪录' }
  ];
  var M = USERS.length, I = ITEMS.length;
  // 0 = 未评分
  var R = [
    [5, 4, 0, 1, 4, 2, 0],
    [5, 0, 2, 0, 5, 1, 0],
    [4, 5, 0, 2, 4, 0, 1],
    [1, 0, 5, 4, 0, 5, 0],
    [0, 2, 4, 5, 0, 4, 1],
    [2, 0, 5, 4, 1, 0, 0]
  ];

  function fmt(x) { var s = Number(x).toFixed(2); return s === '-0.00' ? '0.00' : s; }

  var sum = 0, cnt = 0;
  for (var u = 0; u < M; u++) for (var i = 0; i < I; i++) if (R[u][i] > 0) { sum += R[u][i]; cnt++; }
  var globalMean = sum / cnt;

  var userMean = [], itemMean = [], itemCnt = [];
  for (u = 0; u < M; u++) {
    var s = 0, c = 0;
    for (i = 0; i < I; i++) if (R[u][i] > 0) { s += R[u][i]; c++; }
    userMean[u] = c ? s / c : globalMean;
  }
  for (i = 0; i < I; i++) {
    var si = 0, ci = 0;
    for (u = 0; u < M; u++) if (R[u][i] > 0) { si += R[u][i]; ci++; }
    itemMean[i] = ci ? si / ci : globalMean;
    itemCnt[i] = ci;
  }
  function itemBaseline(i) {
    // Bayesian / smoothed item mean
    return (itemMean[i] * itemCnt[i] + 3 * globalMean) / (itemCnt[i] + 3);
  }

  // adjusted cosine similarity between users
  function userSim(a, b) {
    var num = 0, da = 0, db = 0;
    for (var k = 0; k < I; k++) {
      if (R[a][k] > 0 && R[b][k] > 0) {
        var xa = R[a][k] - userMean[a], xb = R[b][k] - userMean[b];
        num += xa * xb; da += xa * xa; db += xb * xb;
      }
    }
    if (da <= 1e-12 || db <= 1e-12) return 0;
    return num / Math.sqrt(da * db);
  }
  // adjusted cosine similarity between items
  function itemSim(a, b) {
    var num = 0, da = 0, db = 0;
    for (var k = 0; k < M; k++) {
      if (R[k][a] > 0 && R[k][b] > 0) {
        var xa = R[k][a] - userMean[k], xb = R[k][b] - userMean[k];
        num += xa * xb; da += xa * xa; db += xb * xb;
      }
    }
    if (da <= 1e-12 || db <= 1e-12) return 0;
    return num / Math.sqrt(da * db);
  }

  var state = { user: 0, method: 'usercf', k: 2 };
  var usersEl = document.getElementById('cf-users');
  var methodsEl = document.getElementById('cf-methods');
  var slider = document.getElementById('cf-k');
  if (!usersEl || !slider) return;

  var METHOD_LABELS = { usercf: 'UserCF', itemcf: 'ItemCF', baseline: '基线（平滑物品均值）' };

  function predictUserCF(u, i, k) {
    if (R[u][i] > 0) return null;
    var sims = [];
    for (var v = 0; v < M; v++) if (v !== u) {
      var s = userSim(u, v);
      if (s > 0 && R[v][i] > 0) sims.push({ v: v, s: s });
    }
    sims.sort(function (a, b) { return b.s - a.s; });
    var chosen = sims.slice(0, k);
    if (!chosen.length) return { score: itemBaseline(i), used: [], fallback: true };
    var num = 0, den = 0;
    chosen.forEach(function (o) { num += o.s * (R[o.v][i] - userMean[o.v]); den += Math.abs(o.s); });
    return { score: userMean[u] + num / den, used: chosen, fallback: false };
  }
  function predictItemCF(u, i, k) {
    if (R[u][i] > 0) return null;
    var sims = [];
    for (var j = 0; j < I; j++) {
      if (j === i || R[u][j] <= 0) continue;
      var s = itemSim(i, j);
      if (s > 0) sims.push({ j: j, s: s });
    }
    sims.sort(function (a, b) { return b.s - a.s; });
    var chosen = sims.slice(0, k);
    if (!chosen.length) return { score: itemBaseline(i), used: [], fallback: true };
    var num = 0, den = 0;
    chosen.forEach(function (o) { num += o.s * R[u][o.j]; den += Math.abs(o.s); });
    return { score: num / den, used: chosen, fallback: false };
  }

  function buildControls() {
    usersEl.innerHTML = USERS.map(function (name, idx) {
      return '<button type="button" class="btn small' + (state.user === idx ? ' on' : '') + '" data-user="' + idx + '">' + name + '</button>';
    }).join('');
    methodsEl.innerHTML = Object.keys(METHOD_LABELS).map(function (key) {
      return '<button type="button" class="btn small' + (state.method === key ? ' on' : '') + '" data-method="' + key + '">' + METHOD_LABELS[key] + '</button>';
    }).join('');
  }

  function buildMatrix() {
    var head = '<thead><tr><th>用户</th>' + ITEMS.map(function (it) { return '<th>' + it.short + '<br><span style="font-weight:400">' + it.name + '</span></th>'; }).join('') + '</tr></thead>';
    var body = '<tbody>' + USERS.map(function (name, u) {
      return '<tr style="' + (u === state.user ? 'background:rgba(37,99,168,.08)' : '') + '">' +
        '<td style="font-weight:700;' + (u === state.user ? 'color:var(--blue)' : '') + '">' + name + '</td>' +
        ITEMS.map(function (_, i) {
          var v = R[u][i];
          if (v > 0) {
            var a = 0.06 + 0.3 * (v / 5);
            return '<td style="background:rgba(37,99,168,' + a.toFixed(2) + ');text-align:center;font-family:var(--mono)">' + v + '</td>';
          }
          return '<td style="text-align:center;color:var(--mut)">·</td>';
        }).join('') + '</tr>';
    }).join('') + '</tbody>';
    document.getElementById('cf-matrix').innerHTML = head + body;
  }

  function update() {
    buildControls();
    buildMatrix();
    var u = state.user, k = state.k;
    document.getElementById('cf-k-out').textContent = String(k);

    var recs = [];
    for (var i = 0; i < I; i++) {
      if (R[u][i] > 0) continue;
      var pred;
      if (state.method === 'usercf') pred = predictUserCF(u, i, k);
      else if (state.method === 'itemcf') pred = predictItemCF(u, i, k);
      else pred = { score: itemBaseline(i), used: [], fallback: false };
      recs.push({ i: i, score: pred.score, used: pred.used, fallback: pred.fallback });
    }
    recs.sort(function (a, b) { return b.score - a.score || a.i - b.i; });
    document.getElementById('cf-recs').innerHTML = recs.map(function (r, idx) {
      return '<div class="row"' + (idx === 0 ? ' style="font-weight:700"' : '') + '><span>#' + (idx + 1) + ' ' + ITEMS[r.i].short + ' · ' + ITEMS[r.i].name + (idx === 0 ? '（首推）' : '') + '</span><b>' + fmt(r.score) + '</b></div>';
    }).join('');

    // explanation note
    var simEl = document.getElementById('cf-similar');
    var noteEl = document.getElementById('cf-note');
    if (state.method === 'usercf') {
      var allSims = [];
      for (var v = 0; v < M; v++) if (v !== u) allSims.push({ v: v, s: userSim(u, v) });
      allSims.sort(function (a, b) { return b.s - a.s; });
      simEl.textContent = USERS[u] + ' 的相似用户（调整余弦）：' + allSims.map(function (o) { return USERS[o.v] + ' ' + fmt(o.s); }).join(' · ');
      var topR = recs[0];
      if (topR && topR.used.length) {
        noteEl.textContent = '首推 ' + ITEMS[topR.i].short + ' 的预测：邻居 ' + topR.used.map(function (o) { return USERS[o.v] + '（sim ' + fmt(o.s) + '，评分 ' + R[o.v][topR.i] + '）'; }).join('、') + ' 按相似度加权，再加回 ' + USERS[u] + ' 的均值 ' + fmt(userMean[u]) + '。';
      } else {
        noteEl.textContent = '没有邻居评过 ' + ITEMS[topR.i].short + '，回退到平滑物品均值。K 增大或换一个用户再试试。';
      }
    } else if (state.method === 'itemcf') {
      var topI = recs[0];
      var simsList = [];
      if (topI) {
        for (var j = 0; j < I; j++) if (R[u][j] > 0) simsList.push({ j: j, s: itemSim(topI.i, j) });
        simsList.sort(function (a, b) { return b.s - a.s; });
      }
      simEl.textContent = topI ? ('与首推 ' + ITEMS[topI.i].short + '（' + ITEMS[topI.i].name + '）最相似的已看电影：' + simsList.slice(0, 4).map(function (o) { return ITEMS[o.j].short + ' ' + fmt(o.s); }).join(' · ')) : '—';
      if (topI && topI.used.length) {
        noteEl.textContent = '首推 ' + ITEMS[topI.i].short + ' 的预测：用 ' + USERS[u] + ' 看过的相似物品 ' + topI.used.map(function (o) { return ITEMS[o.j].short + '（sim ' + fmt(o.s) + '，评分 ' + R[u][o.j] + '）'; }).join('、') + ' 按相似度加权。';
      } else {
        noteEl.textContent = '目标用户看过的物品与 ' + (topI ? ITEMS[topI.i].short : '候选') + ' 没有正相似度，回退到平滑物品均值。';
      }
    } else {
      simEl.textContent = '基线：每个物品的平滑均值 = (Σ评分 + 3·全局均值) / (评分数 + 3)，全局均值 = ' + fmt(globalMean) + '。';
      noteEl.textContent = '基线不做个性化：' + USERS[u] + ' 和任何用户看到的排序都一样。它只用于证明 UserCF / ItemCF 真的带来提升。';
    }
  }

  usersEl.addEventListener('click', function (ev) {
    var btn = ev.target.closest('button[data-user]');
    if (!btn) return;
    state.user = Number(btn.dataset.user);
    update();
  });
  methodsEl.addEventListener('click', function (ev) {
    var btn = ev.target.closest('button[data-method]');
    if (!btn) return;
    state.method = btn.dataset.method;
    update();
  });
  slider.addEventListener('input', function () {
    state.k = Number(this.value);
    update();
  });

  update();
})();
