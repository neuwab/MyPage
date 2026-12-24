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

  // docs: features [BM25, CTR, freshness] normalized, relevance grade 0..3
  var DOCS = [
    { id: 'dA', f: [0.90, 0.80, 0.30], y: 3 },
    { id: 'dB', f: [0.80, 0.55, 0.50], y: 2 },
    { id: 'dC', f: [0.65, 0.90, 0.20], y: 1 },
    { id: 'dD', f: [0.50, 0.20, 0.60], y: 0 },
    { id: 'dE', f: [0.40, 0.10, 0.90], y: 0 },
    { id: 'dF', f: [0.75, 0.50, 0.80], y: 2 }
  ];
  var state = { w: [1, 1, 1], initW: [1, 1, 1] };
  var sliders = [document.getElementById('lw-bm25'), document.getElementById('lw-ctr'), document.getElementById('lw-fresh')];
  var outs = [document.getElementById('lw-bm25-out'), document.getElementById('lw-ctr-out'), document.getElementById('lw-fresh-out')];
  if (!sliders[0]) return;

  function score(doc) { return state.w[0] * doc.f[0] + state.w[1] * doc.f[1] + state.w[2] * doc.f[2]; }

  function ndcg(sorted, k) {
    var dcg = 0;
    for (var i = 0; i < Math.min(k, sorted.length); i++) dcg += (Math.pow(2, sorted[i].y) - 1) / Math.log2(i + 2);
    var ideal = DOCS.slice().sort(function (a, b) { return b.y - a.y; });
    var idcg = 0;
    for (var j = 0; j < Math.min(k, ideal.length); j++) idcg += (Math.pow(2, ideal[j].y) - 1) / Math.log2(j + 2);
    return idcg > 0 ? dcg / idcg : 0;
  }

  function pairsList() {
    var pairs = [];
    for (var i = 0; i < DOCS.length; i++) for (var j = 0; j < DOCS.length; j++) {
      if (DOCS[i].y > DOCS[j].y) pairs.push([i, j]);
    }
    return pairs;
  }
  var PAIRS = pairsList();

  function pairwiseLoss() {
    var s = DOCS.map(score);
    var loss = 0;
    PAIRS.forEach(function (p) {
      var d = s[p[0]] - s[p[1]];
      loss += Math.log(1 + Math.exp(-Math.max(-30, Math.min(30, d))));
    });
    return loss;
  }

  function render() {
    sliders.forEach(function (sl, i) { sl.value = String(state.w[i]); outs[i].textContent = Number(state.w[i]).toFixed(2); });
    var scored = DOCS.map(function (d, i) { return { d: d, i: i, s: score(d) }; });
    scored.sort(function (a, b) { return b.s - a.s || a.i - b.i; });
    var nd = ndcg(scored.map(function (o) { return o.d; }), 5);
    document.getElementById('ltr-ndcg').textContent = (nd * 100).toFixed(2) + '%';
    document.getElementById('ltr-loss').textContent = pairwiseLoss().toFixed(4);
    document.getElementById('ltr-pairs').textContent = String(PAIRS.length);
    document.getElementById('ltr-w').textContent = state.w.map(function (v) { return Number(v).toFixed(2); }).join(', ');

    document.getElementById('ltr-rank').innerHTML = scored.map(function (o, rank) {
      var d = o.d;
      var feat = 'BM25 ' + d.f[0].toFixed(2) + ' · CTR ' + d.f[1].toFixed(2) + ' · 新鲜 ' + d.f[2].toFixed(2);
      return '<div class="rankrow"><span><span class="rname">#' + (rank + 1) + ' ' + d.id + '</span><span class="rsub">' + feat + '</span><span class="grade">y=' + d.y + '</span></span><span class="rscore">' + o.s.toFixed(3) + '</span></div>';
    }).join('');
    document.getElementById('ltr-note').textContent = 'NDCG@5 = ' + (nd * 100).toFixed(2) + '%。理想排序是 dA(3) 在前、dE/dD(0) 在后；调整权重让高相关文档（y=3/2）排到前面。';
  }

  function train() {
    var w = state.w.slice();
    var lr = 0.8, reg = 0.002;
    for (var step = 0; step < 400; step++) {
      var s = DOCS.map(function (d) { return w[0] * d.f[0] + w[1] * d.f[1] + w[2] * d.f[2]; });
      var grad = [0, 0, 0];
      PAIRS.forEach(function (p) {
        var diff = s[p[0]] - s[p[1]];
        if (diff > 30) diff = 30; if (diff < -30) diff = -30;
        var prob = 1 / (1 + Math.exp(-diff));
        var lam = 1 - prob;                       // -dL/d(s_i - s_j)
        for (var f = 0; f < 3; f++) {
          grad[f] += -lam * DOCS[p[0]].f[f] + lam * DOCS[p[1]].f[f];
        }
      });
      for (var k = 0; k < 3; k++) {
        grad[k] += reg * w[k];
        w[k] = Math.max(-0.5, Math.min(2, w[k] - lr * grad[k]));
      }
    }
    state.w = w;
    sliders.forEach(function (sl, i) { sl.value = String(state.w[i]); });
    render();
    var note = document.getElementById('ltr-train-note');
    note.textContent = '训练完成：权重变成 (' + w.map(function (v) { return v.toFixed(2); }).join(', ') + ')。RankNet 拟合的是「y 更高的文档分数更高」这一组相对偏好，因此学到的权重不一定等于人工直觉，但通常能把高相关文档推到前面。';
  }

  sliders.forEach(function (sl, i) {
    sl.addEventListener('input', function () { state.w[i] = Number(this.value); document.getElementById('ltr-train-note').textContent = '手动调权重中：点「用 RankNet 训练 400 步」看梯度下降学到的权重。'; render(); });
  });
  document.getElementById('ltr-train').addEventListener('click', train);
  document.getElementById('ltr-reset').addEventListener('click', function () {
    state.w = state.initW.slice();
    document.getElementById('ltr-train-note').textContent = '已重置为初始权重 (1, 1, 1)。';
    render();
  });
  render();
})();
