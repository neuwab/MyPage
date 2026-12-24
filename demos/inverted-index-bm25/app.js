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

  var STOP = {};
  ('a an the and of to is with in for on at by from or as be are was were it its this that your you how new all not vs than can into through their there they we our').split(' ').forEach(function (w) { STOP[w] = true; });

  var DOCS = [
    { id: 'd1', title: 'Apple iPhone camera review', text: 'Apple iPhone camera review: the new phone camera is sharp in low light and the battery lasts all day.' },
    { id: 'd2', title: 'Apple orchard harvest', text: 'Apple orchard harvest: how to pick apples and store fresh fruit through winter.' },
    { id: 'd3', title: 'Best budget phone camera', text: 'Best budget phone camera: Android phone with a great camera and long battery life.' },
    { id: 'd4', title: 'Smartphone photography tips', text: 'Smartphone photography tips: compose better phone photos and edit camera shots.' },
    { id: 'd5', title: 'Apple stock analysis', text: 'Apple stock analysis: iPhone sales and services revenue drive the company.' },
    { id: 'd6', title: 'Baking apple pie', text: 'Baking apple pie recipe with cinnamon and fresh apple slices.' },
    { id: 'd7', title: 'Phone battery guide', text: 'Phone battery guide: how to keep your phone battery healthy and charge faster.' },
    { id: 'd8', title: 'Camera buying guide', text: 'Camera buying guide: mirrorless camera vs phone camera for travel photography.' }
  ];
  var N = DOCS.length;

  function tokenize(text) {
    return text.toLowerCase().split(/[^a-z0-9]+/).filter(function (w) { return w.length > 1 && !STOP[w]; });
  }

  var docTokens = [], docLen = [], index = {}, avgdl = 0;
  DOCS.forEach(function (doc, di) {
    var toks = tokenize(doc.title + ' ' + doc.text);
    docTokens.push(toks);
    docLen.push(toks.length);
    avgdl += toks.length;
    toks.forEach(function (t) {
      if (!index[t]) index[t] = { df: 0, postings: {} };
      if (!index[t].postings[di]) { index[t].postings[di] = 0; index[t].df++; }
      index[t].postings[di]++;
    });
  });
  avgdl /= N;

  var COLORS = ['#4338ca', '#0e7490', '#12805f', '#b45309', '#b42318'];
  var state = { model: 'bm25', k1: 1.5, b: 0.75 };

  var input = document.getElementById('ir-q');
  var sliderK1 = document.getElementById('ir-k1');
  var sliderB = document.getElementById('ir-b');
  if (!input) return;

  function idfTfidf(t) { var df = index[t] ? index[t].df : 0; return Math.log((1 + N) / (1 + df)); }
  function idfBM25(t) { var df = index[t] ? index[t].df : 0; return Math.log(1 + (N - df + 0.5) / (df + 0.5)); }

  function compute(terms) {
    var hits = [];
    for (var di = 0; di < N; di++) {
      var parts = [], total = 0, matched = false;
      terms.forEach(function (t, ti) {
        var entry = index[t];
        var f = entry && entry.postings[di] ? entry.postings[di] : 0;
        var val = 0;
        if (f > 0) {
          matched = true;
          if (state.model === 'tfidf') {
            val = (1 + Math.log(f)) * idfTfidf(t);
          } else {
            var norm = 1 - state.b + state.b * (docLen[di] / avgdl);
            val = idfBM25(t) * (f * (state.k1 + 1)) / (f + state.k1 * norm);
          }
        }
        parts.push({ term: t, val: val, tf: f, color: COLORS[ti % COLORS.length] });
        total += val;
      });
      if (matched) hits.push({ di: di, score: total, parts: parts });
    }
    hits.sort(function (a, b) { return b.score - a.score || a.di - b.di; });
    return hits;
  }

  function fmt(x) { return Number(x).toFixed(2); }

  function update() {
    var raw = tokenize(input.value);
    var seen = {}, terms = [];
    raw.forEach(function (t) { if (!seen[t]) { seen[t] = true; terms.push(t); } });

    document.getElementById('ir-tokens').textContent = terms.length
      ? '查询词（小写 + 去停用词）：' + terms.map(function (t) { return '[' + t + ']'; }).join(' ')
      : '请输入至少一个查询词';
    document.getElementById('ir-k1-out').textContent = fmt(state.k1);
    document.getElementById('ir-b-out').textContent = fmt(state.b);
    document.getElementById('ir-model-name').textContent = state.model === 'bm25' ? 'BM25' : 'TF-IDF（log tf）';
    document.querySelectorAll('#ir-model button').forEach(function (b) { b.classList.toggle('on', b.dataset.model === state.model); });

    var postEl = document.getElementById('ir-postings');
    if (!terms.length) {
      postEl.innerHTML = '<div class="hint">没有查询词。</div>';
      document.getElementById('ir-results').innerHTML = '';
      document.getElementById('ir-hits').textContent = '0';
      document.getElementById('ir-top').textContent = '—';
      document.getElementById('ir-note').textContent = '输入查询词后，这里会显示对应的倒排表和打分排名。';
      return;
    }

    postEl.innerHTML = terms.map(function (t) {
      var entry = index[t];
      if (!entry) return '<div class="termrow"><span class="term">' + t + '</span><span class="post" style="color:var(--rose)">未出现在语料中（df = 0）</span></div>';
      var ids = Object.keys(entry.postings).map(Number).sort(function (a, b) { return a - b; });
      return '<div class="termrow"><span class="term">' + t + '</span><span class="post">df = ' + entry.df + ' · ' + ids.map(function (di) { return DOCS[di].id + ' ×' + entry.postings[di]; }).join(' · ') + '</span></div>';
    }).join('');

    var hits = compute(terms);
    document.getElementById('ir-hits').textContent = hits.length + ' / ' + N;
    if (!hits.length) {
      document.getElementById('ir-top').textContent = '—';
      document.getElementById('ir-results').innerHTML = '<div class="hint">语料库中没有文档包含这些词，返回空结果。</div>';
      document.getElementById('ir-note').textContent = '换一个词试试，比如 apple、phone、camera、battery、pie、photography。';
      return;
    }
    document.getElementById('ir-top').textContent = DOCS[hits[0].di].id + ' / ' + fmt(hits[0].score);

    document.getElementById('ir-results').innerHTML = hits.map(function (h, rank) {
      var doc = DOCS[h.di];
      var bar = h.score > 0 ? h.parts.filter(function (p) { return p.val > 0; }).map(function (p) {
        return '<i style="width:' + (p.val / h.score * 100).toFixed(1) + '%;background:' + p.color + '"></i>';
      }).join('') : '';
      var detail = h.parts.filter(function (p) { return p.val > 0; }).map(function (p) {
        return '<span class="doc-tag" style="border-color:' + p.color + ';color:' + p.color + '">' + p.term + ' f=' + p.tf + ' · ' + fmt(p.val) + '</span>';
      }).join('');
      return '<div class="resultrow"><div class="head"><span><b>#' + (rank + 1) + ' ' + doc.id + '</b> · ' + doc.title + '</span><b>' + fmt(h.score) + '</b></div>' +
        '<p>' + doc.text + '</p>' +
        (detail ? '<div style="margin-bottom:4px">' + detail + '</div>' : '') +
        (bar ? '<div class="scorebar">' + bar + '</div>' : '') + '</div>';
    }).join('');

    var unknown = terms.filter(function (t) { return !index[t]; });
    var noteEl = document.getElementById('ir-note');
    if (state.model === 'tfidf') {
      noteEl.textContent = 'TF-IDF 下 k₁ / b 不生效：词频按 1+ln f 线性增长且没有文档长度归一，长文档或重复词更容易冲到前面。切回 BM25 并拖动 k₁、b 对比排名。' + (unknown.length ? ' 未收录：' + unknown.join(', ') : '');
    } else {
      noteEl.textContent = 'BM25：k₁ = ' + fmt(state.k1) + ' 控制词频饱和速度，b = ' + fmt(state.b) + ' 控制文档长度惩罚（avgdl = ' + fmt(avgdl) + ' 词）。' + (unknown.length ? '未收录词：' + unknown.join(', ') + '。' : '') + ' 试着把 b 拉到 0 或 1，看长文档 d8 的排名如何变化。';
    }
  }

  input.addEventListener('input', update);
  document.getElementById('ir-clear').addEventListener('click', function () { input.value = ''; update(); input.focus(); });
  document.getElementById('ir-model').addEventListener('click', function (ev) {
    var btn = ev.target.closest('button[data-model]');
    if (!btn) return;
    state.model = btn.dataset.model;
    update();
  });
  sliderK1.addEventListener('input', function () { state.k1 = Number(this.value); update(); });
  sliderB.addEventListener('input', function () { state.b = Number(this.value); update(); });

  update();
})();
