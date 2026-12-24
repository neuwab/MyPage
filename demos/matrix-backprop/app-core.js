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

  // render all <span class="math"> / <div class="math display"> with local KaTeX
  function renderMath(root) {
    if (typeof window.katex === 'undefined') return;
    var list = (root || document).querySelectorAll('.math:not([data-rendered])');
    Array.prototype.forEach.call(list, function (el) {
      var tex = el.textContent.trim();
      if (!tex) return;
      try {
        window.katex.render(tex, el, {
          displayMode: el.classList.contains('display'),
          throwOnError: false,
          strict: 'ignore'
        });
      } catch (err) {
        el.textContent = tex;
      }
      el.setAttribute('data-rendered', '1');
    });
  }
  renderMath(document);

  // Convert inline $...$ inside prose into KaTeX spans, then render.
  function autoInlineMath(root) {
    if (typeof window.katex === 'undefined') return;
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: function (node) {
        if (node.nodeValue.indexOf('$') === -1) return NodeFilter.FILTER_REJECT;
        var p = node.parentElement;
        if (!p) return NodeFilter.FILTER_REJECT;
        if (p.closest('.math,script,style,code,pre,.katex')) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    var nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(function (node) {
      var text = node.nodeValue;
      var re = /\$([^$\n]+)\$/g;
      var m, last = 0, parts = [];
      while ((m = re.exec(text))) {
        if (m.index > last) parts.push(document.createTextNode(text.slice(last, m.index)));
        var span = document.createElement('span');
        span.className = 'math';
        span.textContent = m[1];
        parts.push(span);
        last = re.lastIndex;
      }
      if (!parts.length) return;
      if (last < text.length) parts.push(document.createTextNode(text.slice(last)));
      var frag = document.createDocumentFragment();
      parts.forEach(function (p) { frag.appendChild(p); });
      node.parentNode.replaceChild(frag, node);
    });
    renderMath(root);
  }
  autoInlineMath(document);

  function fmt(x, d) {
    if (d === undefined) d = 2;
    if (!isFinite(x)) return String(x);
    var v = Number(x).toFixed(d);
    return v === '-0.00' || v === '-0.0' || v === '-0' ? v.slice(1) : v;
  }

  function fmtSci(x) {
    if (!isFinite(x)) return String(x);
    var ax = Math.abs(x);
    if (ax !== 0 && (ax < 1e-3 || ax >= 1e4)) return x.toExponential(2).replace('e+', 'e');
    return fmt(x, 4);
  }

  function varName(i, j) {
    return 'x' + (i + 1) + (j + 1);
  }

  // Render an array matrix as an HTML table.
  function renderMatrix(el, M, caption, shape, opts) {
    if (!el) return;
    opts = opts || {};
    var html = '<table class="mat">';
    if (caption) html += '<caption>' + caption + (shape ? ' <span style="float:right;font-family:var(--mono);font-weight:400">' + shape + '</span>' : '') + '</caption>';
    M.forEach(function (row, i) {
      html += '<tr>';
      row.forEach(function (val, j) {
        var cls = '';
        if (opts.color) cls = opts.color(val, i, j) || '';
        var shown = typeof val === 'number' ? fmt(val, opts.digits === undefined ? 2 : opts.digits) : val;
        html += '<td class="' + cls + '">' + shown + '</td>';
      });
      html += '</tr>';
    });
    html += '</table>';
    el.innerHTML = html;
  }

  function matrixNormColor(maxAbs) {
    return function (val) {
      if (maxAbs <= 0) return '';
      var r = Math.abs(val) / maxAbs;
      if (r > 0.72) return 'hot';
      if (val < -1e-9) return 'neg';
      return '';
    };
  }

  window.MB = {
    renderMath: renderMath,
    fmt: fmt,
    fmtSci: fmtSci,
    renderMatrix: renderMatrix,
    matrixNormColor: matrixNormColor,
    varName: varName
  };
})();
