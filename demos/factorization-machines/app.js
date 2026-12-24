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

  function renderMath(root) {
    if (typeof window.katex === 'undefined') return;
    var list = (root || document).querySelectorAll('.math:not([data-rendered])');
    Array.prototype.forEach.call(list, function (el) {
      var tex = el.textContent.trim();
      if (!tex) return;
      try {
        window.katex.render(tex, el, { displayMode: el.classList.contains('display'), throwOnError: false, strict: 'ignore' });
      } catch (e) { el.textContent = tex; }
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
    return v === '-0.000' || v === '-0.00' ? v.slice(1) : v.replace('-', '−');
  }

  // ---------- toy feature space: 3 users + 4 items + 3 genres + 2 time buckets = 12 ----------
  var FIELDS = [
    { key: 'user', name: '用户', items: [{ id: 0, label: 'u₁' }, { id: 1, label: 'u₂' }, { id: 2, label: 'u₃' }] },
    { key: 'item', name: '物品', items: [{ id: 3, label: 'i₁' }, { id: 4, label: 'i₂' }, { id: 5, label: 'i₃' }, { id: 6, label: 'i₄' }] },
    { key: 'genre', name: '品类', items: [{ id: 7, label: '动作' }, { id: 8, label: '喜剧' }, { id: 9, label: '纪录' }] },
    { key: 'time', name: '时段', items: [{ id: 10, label: '早' }, { id: 11, label: '晚' }] }
  ];
  var N = 12, KMAX = 4;
  var LABELS = [];
  FIELDS.forEach(function (f) { f.items.forEach(function (it) { LABELS[it.id] = it.label; }); });
  var rng = mulberry32(20261224);
  var w = [];
  for (var i = 0; i < N; i++) w.push(Math.round((rng() * 1.2 - 0.6) * 100) / 100);
  var V = [];
  for (var a = 0; a < N; a++) {
    V.push([]);
    for (var f = 0; f < KMAX; f++) V[a].push(Math.round((rng() * 1.7 - 0.85) * 100) / 100);
  }
  var W0 = 0.2;

  var state = { k: 3, sel: { user: 0, item: 5, genre: 8, time: 11 } };

  function activeIds() {
    return FIELDS.map(function (f) { return state.sel[f.key]; });
  }

  function compute() {
    var ids = activeIds();
    var k = state.k;
    var linear = W0;
    ids.forEach(function (idx) { linear += w[idx]; });
    var pairs = [];
    for (var x = 0; x < ids.length; x++) {
      for (var y = x + 1; y < ids.length; y++) {
        var i0 = ids[x], j0 = ids[y], dot = 0;
        for (var f = 0; f < k; f++) dot += V[i0][f] * V[j0][f];
        pairs.push({ i: i0, j: j0, val: dot });
      }
    }
    var inter = pairs.reduce(function (s, p) { return s + p.val; }, 0);
    return { ids: ids, linear: linear, pairs: pairs, inter: inter, score: linear + inter };
  }

  var fieldsEl = document.getElementById('fm-fields');
  var pairsEl = document.getElementById('fm-pairs');
  var slider = document.getElementById('fm-k');
  if (!fieldsEl || !slider) return;

  function buildFields() {
    fieldsEl.innerHTML = FIELDS.map(function (f) {
      return '<div class="fieldrow"><span class="fieldlabel">' + f.name + '</span>' +
        f.items.map(function (it) {
          return '<button type="button" class="btn small' + (state.sel[f.key] === it.id ? ' on' : '') + '" data-field="' + f.key + '" data-id="' + it.id + '">' + it.label + '</button>';
        }).join('') + '</div>';
    }).join('');
  }

  function update() {
    var r = compute();
    var k = state.k;
    var n = N;
    var paramsLinear = n + 1;
    var paramsPoly = n + 1 + n * (n - 1) / 2;
    var paramsFM = n + 1 + n * k;

    document.getElementById('fm-k-out').textContent = String(k);
    document.getElementById('fm-active').textContent = r.ids.map(function (idx) { return LABELS[idx]; }).join(' · ');
    document.getElementById('fm-linear').textContent = fmt(r.linear, 3);
    document.getElementById('fm-inter').textContent = fmt(r.inter, 3);
    document.getElementById('fm-score').textContent = fmt(r.score, 3);
    document.getElementById('fm-params').textContent = paramsLinear + ' / ' + paramsPoly + ' / ' + paramsFM;
    document.getElementById('fm-ops').textContent = (n * (n - 1) / 2) + ' 对 / 12×' + k + ' = ' + (n * k) + ' 次';
    document.getElementById('fm-paircount').textContent = String(r.pairs.length);

    var sorted = r.pairs.slice().sort(function (A, B) { return Math.abs(B.val) - Math.abs(A.val); });
    pairsEl.innerHTML = sorted.map(function (p, idx) {
      return '<div class="pairrow' + (idx === 0 ? ' top' : '') + '"><span>' + LABELS[p.i] + ' × ' + LABELS[p.j] + '</span><b>' + (p.val >= 0 ? '+' : '') + fmt(p.val, 3) + '</b></div>';
    }).join('');

    // dynamic formula
    var formulaEl = document.getElementById('fm-formula');
    var tex = 'k=' + k + ':\\quad \\hat y = \\underbrace{' + fmt(r.linear, 3) + '}_{\\text{线性}} + \\underbrace{(' + fmt(r.inter, 3) + ')}_{\\text{二阶交叉}} = ' + fmt(r.score, 3);
    if (typeof window.katex !== 'undefined') {
      formulaEl.innerHTML = '<span class="math display"></span>';
      var span = formulaEl.querySelector('.math');
      try { window.katex.render(tex, span, { displayMode: true, throwOnError: false, strict: 'ignore' }); } catch (e) { span.textContent = tex; }
    }

    var note = document.getElementById('fm-note');
    note.textContent = 'n = 12，k = ' + k + '：FM 只需要 n+1+nk = ' + paramsFM + ' 个参数，而完整二阶多项式要 ' + paramsPoly + ' 个独立交叉权重。当前 4 个激活特征产生 6 对交叉，FM 用隐向量内积一次给出全部分数；k 越大，交叉表达越细，但参数量和计算按 O(nk) 线性增长。';
  }

  fieldsEl.addEventListener('click', function (ev) {
    var btn = ev.target.closest('button[data-field]');
    if (!btn) return;
    state.sel[btn.dataset.field] = Number(btn.dataset.id);
    buildFields();
    update();
  });
  slider.addEventListener('input', function () {
    state.k = Number(this.value);
    update();
  });

  buildFields();
  update();
})();
