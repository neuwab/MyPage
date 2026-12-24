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
  function fmt(x, d) {
    if (d === undefined) d = 3;
    var v = Number(x).toFixed(d);
    return (v === '-0.000' || v === '-0.00' ? v.slice(1) : v).replace('-', '−');
  }

  var USERS = ['u₁', 'u₂', 'u₃', 'u₄', 'u₅', 'u₆'];
  var ITEMS = [
    { short: 'i₁', name: '科幻' }, { short: 'i₂', name: '动作' }, { short: 'i₃', name: '喜剧' },
    { short: 'i₄', name: '爱情' }, { short: 'i₅', name: '悬疑' }, { short: 'i₆', name: '动画' }, { short: 'i₇', name: '纪录' }
  ];
  var M = USERS.length, I = ITEMS.length;
  var R = [
    [5, 4, 0, 1, 4, 2, 0],
    [5, 0, 2, 0, 5, 1, 0],
    [4, 5, 0, 2, 4, 0, 1],
    [1, 0, 5, 4, 0, 5, 0],
    [0, 2, 4, 5, 0, 4, 1],
    [2, 0, 5, 4, 1, 0, 0]
  ];
  var OBS = [];
  var sum = 0;
  for (var u = 0; u < M; u++) for (var i = 0; i < I; i++) if (R[u][i] > 0) { OBS.push({ u: u, i: i, r: R[u][i] }); sum += R[u][i]; }
  var GLOBAL = sum / OBS.length;

  var LR = 0.012, REG = 0.04;
  var state = { k: 2, user: 0, epochs: 0, history: [], model: null, rng: null, userEl: document.getElementById('mf-users') };
  var slider = document.getElementById('mf-k');
  if (!slider) return;

  function initModel(seed) {
    var rng = mulberry32(seed);
    state.rng = rng;
    var P = [], Q = [], bu = [], bi = [];
    for (var a = 0; a < M; a++) { bu.push(0); P.push([]); for (var f = 0; f < state.k; f++) P[a].push((rng() * 2 - 1) * 0.1); }
    for (var b = 0; b < I; b++) { bi.push(0); Q.push([]); for (var g = 0; g < state.k; g++) Q[b].push((rng() * 2 - 1) * 0.1); }
    state.model = { mu: GLOBAL, bu: bu, bi: bi, P: P, Q: Q };
    state.epochs = 0;
    state.history = [];
  }

  function predict(u, i) {
    var m = state.model, dot = 0;
    for (var f = 0; f < state.k; f++) dot += m.P[u][f] * m.Q[i][f];
    return m.mu + m.bu[u] + m.bi[i] + dot;
  }

  function train(epochs) {
    var m = state.model, k = state.k;
    for (var ep = 0; ep < epochs; ep++) {
      var order = OBS.map(function (_, idx) { return idx; });
      for (var t = order.length - 1; t > 0; t--) {
        var j = Math.floor(state.rng() * (t + 1));
        var tmp = order[t]; order[t] = order[j]; order[j] = tmp;
      }
      for (var s = 0; s < order.length; s++) {
        var o = OBS[order[s]];
        var pred = predict(o.u, o.i);
        var e = o.r - pred;
        m.mu += LR * e;
        m.bu[o.u] += LR * (e - REG * m.bu[o.u]);
        m.bi[o.i] += LR * (e - REG * m.bi[o.i]);
        for (var f = 0; f < k; f++) {
          var pu = m.P[o.u][f], qi = m.Q[o.i][f];
          m.P[o.u][f] += LR * (e * qi - REG * pu);
          m.Q[o.i][f] += LR * (e * pu - REG * qi);
        }
      }
      state.epochs++;
      var se = 0;
      for (var q = 0; q < OBS.length; q++) {
        var oo = OBS[q], d = oo.r - predict(oo.u, oo.i);
        se += d * d;
      }
      state.history.push(Math.sqrt(se / OBS.length));
    }
  }

  function drawChart() {
    var hist = state.history;
    var W = 560, H = 250, L = 52, Rm = 18, T = 22, B = 36;
    var svg = document.getElementById('mf-chart');
    if (!hist.length) { svg.innerHTML = ''; return; }
    var maxV = Math.max.apply(null, hist), minV = Math.min.apply(null, hist);
    var ymax = Math.ceil(maxV * 10 + 0.2) / 10;
    var ymin = Math.max(0, Math.floor(minV * 10 - 0.2) / 10);
    if (ymax - ymin < 0.2) ymax = ymin + 0.2;
    var nMax = hist.length;
    function sx(ep) { return L + (nMax <= 1 ? 0 : ep / (nMax - 1)) * (W - L - Rm); }
    function sy(v) { return T + (ymax - v) / (ymax - ymin) * (H - T - B); }
    var html = '';
    for (var g = 0; g <= 4; g++) {
      var val = ymin + (ymax - ymin) * g / 4;
      var yy = sy(val);
      html += '<line x1="' + L + '" y1="' + yy.toFixed(1) + '" x2="' + (W - Rm) + '" y2="' + yy.toFixed(1) + '" stroke="var(--line)" stroke-width="1"/>';
      html += '<text x="' + (L - 8) + '" y="' + (yy + 4).toFixed(1) + '" text-anchor="end" font-size="12" font-family="var(--mono)" fill="var(--mut)">' + val.toFixed(2) + '</text>';
    }
    // x ticks
    var xStep = Math.max(1, Math.ceil(nMax / 6));
    for (var ep = 1; ep <= nMax; ep += xStep) {
      var xx = sx(ep - 1);
      html += '<text x="' + xx.toFixed(1) + '" y="' + (H - B + 18) + '" text-anchor="middle" font-size="12" font-family="var(--mono)" fill="var(--mut)">' + ep + '</text>';
    }
    html += '<line x1="' + L + '" y1="' + (H - B) + '" x2="' + (W - Rm) + '" y2="' + (H - B) + '" stroke="var(--line-strong)" stroke-width="1.5"/>';
    html += '<line x1="' + L + '" y1="' + T + '" x2="' + L + '" y2="' + (H - B) + '" stroke="var(--line-strong)" stroke-width="1.5"/>';
    html += '<text x="' + L + '" y="15" font-size="12" fill="var(--mut)">训练 RMSE</text>';
    html += '<text x="' + (W - Rm) + '" y="15" text-anchor="end" font-size="12" fill="var(--mut)">横轴：epoch（累计训练轮数）</text>';
    var pts = hist.map(function (v, idx) { return sx(idx).toFixed(1) + ',' + sy(v).toFixed(1); }).join(' ');
    html += '<polyline points="' + pts + '" fill="none" stroke="#c2410c" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>';
    var lx = sx(nMax - 1), ly = sy(hist[nMax - 1]);
    html += '<circle cx="' + lx.toFixed(1) + '" cy="' + ly.toFixed(1) + '" r="4.5" fill="var(--rose)" stroke="var(--panel)" stroke-width="2"/>';
    svg.innerHTML = html;
  }

  function renderUsers() {
    state.userEl.innerHTML = USERS.map(function (name, idx) {
      return '<button type="button" class="btn small' + (state.user === idx ? ' on' : '') + '" data-user="' + idx + '">' + name + '</button>';
    }).join('');
  }

  function render() {
    renderUsers();
    drawChart();
    var hist = state.history;
    var last = hist.length ? hist[hist.length - 1] : NaN;
    document.getElementById('mf-k-out').textContent = String(state.k);
    document.getElementById('mf-rmse').textContent = fmt(last, 4);
    document.getElementById('mf-epochs').textContent = String(state.epochs);
    document.getElementById('mf-params').textContent = String(1 + M + I + state.k * (M + I));
    document.getElementById('mf-mu').textContent = fmt(state.model.mu, 3);

    var u = state.user;
    var recs = [];
    for (var i = 0; i < I; i++) {
      if (R[u][i] > 0) continue;
      recs.push({ i: i, score: predict(u, i) });
    }
    recs.sort(function (a, b) { return b.score - a.score || a.i - b.i; });
    document.getElementById('mf-recs').innerHTML = recs.map(function (r, idx) {
      return '<div class="row"' + (idx === 0 ? ' style="font-weight:700"' : '') + '><span>#' + (idx + 1) + ' ' + ITEMS[r.i].short + ' · ' + ITEMS[r.i].name + (idx === 0 ? '（首推）' : '') + '</span><b>' + fmt(r.score, 2) + '</b></div>';
    }).join('');

    var first = hist[0], note = document.getElementById('mf-note');
    note.textContent = 'k = ' + state.k + '，共 ' + state.epochs + ' 轮：训练 RMSE 从 ' + fmt(first, 3) + ' 降到 ' + fmt(last, 3) + '。曲线前几十轮下降最快，之后收益递减；k 增大能拟合更细的结构（参数也更多），但训练误差低不等于测试集泛化好——真实评测要留出验证集。';
  }

  function restart(seed) {
    initModel(seed);
    train(200);
    render();
  }

  state.userEl.addEventListener('click', function (ev) {
    var btn = ev.target.closest('button[data-user]');
    if (!btn) return;
    state.user = Number(btn.dataset.user);
    render();
  });
  slider.addEventListener('input', function () {
    state.k = Number(this.value);
    restart(20261224 + state.k * 7);
  });
  document.getElementById('mf-more').addEventListener('click', function () {
    train(100);
    render();
  });
  document.getElementById('mf-reset').addEventListener('click', function () {
    restart(20261224 + state.k * 7);
  });

  restart(20261224 + state.k * 7);
})();
