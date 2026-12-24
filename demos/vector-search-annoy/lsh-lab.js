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
  function gauss(rng) {
    var u = Math.max(1e-9, rng()), v = rng();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }
  function pct(x) { return (x * 100).toFixed(2) + '%'; }
  function fmt2(x) { return Number(x).toFixed(2); }

  // ---------- Experiment A: SimHash in 2D ----------
  var simTheta = document.getElementById('sim-theta');
  var simSvg = document.getElementById('sim-svg');
  if (simTheta && simSvg) {
    var simOut = document.getElementById('sim-theta-out');
    var simTheo = document.getElementById('sim-theo');
    var simEmp = document.getElementById('sim-emp');
    var simDiff = document.getElementById('sim-diff');
    var simHam = document.getElementById('sim-ham');
    var simNote = document.getElementById('sim-note');

    function simRender() {
      var deg = Number(simTheta.value);
      var theta = deg * Math.PI / 180;
      simOut.textContent = deg + '°';
      var theo = 1 - theta / Math.PI;

      // empirical over 4000 random Gaussian hyperplanes (deterministic per theta)
      var rng = mulberry32(20261224 + deg * 97);
      var trials = 4000, hit = 0;
      var cth = Math.cos(theta), sth = Math.sin(theta);
      for (var t = 0; t < trials; t++) {
        var w1 = gauss(rng), w2 = gauss(rng);
        var s1 = w1;
        var s2 = w1 * cth + w2 * sth;
        if ((s1 >= 0) === (s2 >= 0)) hit++;
      }
      var emp = hit / trials;
      simTheo.textContent = pct(theo) + '（1 − ' + deg + '°/180°）';
      simEmp.textContent = hit + ' / ' + trials + ' = ' + pct(emp);
      simDiff.textContent = pct(Math.abs(emp - theo));
      simHam.textContent = fmt2(16 * theta / Math.PI) + ' 位（期望 kθ/π）';
      simNote.textContent = 'θ = 0° 时两个向量重合，碰撞概率 100%；θ = 180° 时方向相反，碰撞概率 0%。经验值与 1−θ/π 的误差来自 4000 次有限采样。';

      var cx = 280, cy = 172, R = 128;
      var rngL = mulberry32(777);
      var lines = '';
      for (var k = 0; k < 18; k++) {
        var phi = rngL() * Math.PI;                 // hyperplane normal (w) angle
        var w1a = Math.cos(phi), w2a = Math.sin(phi);
        var a1 = w1a, a2 = w1a * cth + w2a * sth;
        var col = '128,5,5';                        // fallback
        var same = (a1 >= 0) === (a2 >= 0);
        var stroke = same ? '#12805f' : '#b42318';
        var op = same ? 0.42 : 0.3;
        var dx = -w2a, dy = w1a;                    // direction along hyperplane
        var ext = R * 1.18;
        lines += '<line x1="' + (cx - dx * ext).toFixed(1) + '" y1="' + (cy - dy * ext).toFixed(1) + '" x2="' + (cx + dx * ext).toFixed(1) + '" y2="' + (cy + dy * ext).toFixed(1) + '" stroke="' + stroke + '" stroke-opacity="' + op + '" stroke-width="1.6"/>';
      }
      var yx = cx + R * cth, yy = cy - R * sth;
      var html = '';
      html += '<circle cx="' + cx + '" cy="' + cy + '" r="' + R + '" fill="none" stroke="#c4cce4" stroke-width="1.6"/>';
      html += '<line x1="' + (cx - R - 18) + '" y1="' + cy + '" x2="' + (cx + R + 18) + '" y2="' + cy + '" stroke="#dbe1e8" stroke-width="1"/>';
      html += '<line x1="' + cx + '" y1="' + (cy - R - 18) + '" x2="' + cx + '" y2="' + (cy + R + 18) + '" stroke="#dbe1e8" stroke-width="1"/>';
      html += lines;
      html += '<line x1="' + cx + '" y1="' + cy + '" x2="' + (cx + R) + '" y2="' + cy + '" stroke="#4338ca" stroke-width="3.2" stroke-linecap="round"/>';
      html += '<circle cx="' + (cx + R) + '" cy="' + cy + '" r="5.5" fill="#4338ca"/>';
      html += '<line x1="' + cx + '" y1="' + cy + '" x2="' + yx.toFixed(1) + '" y2="' + yy.toFixed(1) + '" stroke="#0e7490" stroke-width="3.2" stroke-linecap="round"/>';
      html += '<circle cx="' + yx.toFixed(1) + '" cy="' + yy.toFixed(1) + '" r="5.5" fill="#0e7490"/>';
      html += '<circle cx="' + cx + '" cy="' + cy + '" r="3.5" fill="var(--fg)"/>';
      html += '<text x="' + (cx + R - 4) + '" y="' + (cy - 12) + '" font-size="14" font-weight="700" fill="#4338ca">x</text>';
      html += '<text x="' + (yx + 10).toFixed(1) + '" y="' + (yy - 8).toFixed(1) + '" font-size="14" font-weight="700" fill="#0e7490">y</text>';
      html += '<text x="14" y="24" font-size="12.5" fill="var(--mut)">随机高斯超平面过原点；绿线：x、y 同侧（碰撞）；红线：异侧</text>';
      html += '<text x="14" y="344" font-size="12" font-family="var(--mono)" fill="var(--mut)">θ = ' + deg + '°   Pr[同一侧] = 1 − θ/π = ' + fmt2(theo) + '</text>';
      simSvg.innerHTML = html;
    }
    simTheta.addEventListener('input', simRender);
    simRender();
  }

  // ---------- Experiment B: Banding S-curve + MinHash sampling ----------
  var scR = document.getElementById('sc-r');
  var scSvg = document.getElementById('sc-svg');
  if (scR && scSvg) {
    var scB = document.getElementById('sc-b');
    var scS = document.getElementById('sc-s');
    var scROut = document.getElementById('sc-r-out');
    var scBOut = document.getElementById('sc-b-out');
    var scSOut = document.getElementById('sc-s-out');
    var scP = document.getElementById('sc-p');
    var scThr = document.getElementById('sc-thr');
    var scP05 = document.getElementById('sc-p05');
    var scNote = document.getElementById('sc-note');
    var mhJ = document.getElementById('mh-j');
    var mhHit = document.getElementById('mh-hit');
    var mhRun = document.getElementById('mh-run');
    var mhSeed = 12345;

    function prob(s, r, b) {
      return 1 - Math.pow(1 - Math.pow(s, r), b);
    }
    function threshold(r, b) {
      var lo = 0, hi = 1;
      for (var i = 0; i < 40; i++) {
        var mid = (lo + hi) / 2;
        if (prob(mid, r, b) < 0.5) lo = mid; else hi = mid;
      }
      return (lo + hi) / 2;
    }

    function drawCurve(r, b, s) {
      var W = 560, H = 300, L = 54, Rm = 18, T = 22, B = 42;
      var baseY = H - B, plotW = W - L - Rm, plotH = baseY - T;
      function px(x) { return L + x * plotW; }
      function py(y) { return baseY - y * plotH; }
      var html = '';
      for (var g = 0; g <= 5; g++) {
        var val = g / 5, yy = py(val);
        html += '<line x1="' + L + '" y1="' + yy.toFixed(1) + '" x2="' + (W - Rm) + '" y2="' + yy.toFixed(1) + '" stroke="var(--line)" stroke-width="1"/>';
        html += '<text x="' + (L - 8) + '" y="' + (yy + 4).toFixed(1) + '" text-anchor="end" font-size="12" font-family="var(--mono)" fill="var(--mut)">' + val.toFixed(1) + '</text>';
      }
      for (var x = 0; x <= 5; x++) {
        var xx = px(x / 5);
        html += '<text x="' + xx.toFixed(1) + '" y="' + (baseY + 18) + '" text-anchor="middle" font-size="12" font-family="var(--mono)" fill="var(--mut)">' + (x / 5).toFixed(1) + '</text>';
      }
      html += '<line x1="' + L + '" y1="' + baseY + '" x2="' + (W - Rm) + '" y2="' + baseY + '" stroke="var(--line-strong)" stroke-width="1.5"/>';
      html += '<line x1="' + L + '" y1="' + T + '" x2="' + L + '" y2="' + baseY + '" stroke="var(--line-strong)" stroke-width="1.5"/>';
      html += '<text x="' + L + '" y="15" font-size="12" fill="var(--mut)">候选概率 P(s)</text>';
      html += '<text x="' + (W - Rm) + '" y="' + (H - 8) + '" text-anchor="end" font-size="12" fill="var(--mut)">相似度 s</text>';
      // P=0.5 reference
      html += '<line x1="' + L + '" y1="' + py(0.5) + '" x2="' + (W - Rm) + '" y2="' + py(0.5) + '" stroke="#b45309" stroke-width="1.3" stroke-dasharray="5 4" opacity=".85"/>';
      var pts = [];
      for (var i = 0; i <= 240; i++) {
        var sv = i / 240;
        pts.push(px(sv).toFixed(1) + ',' + py(prob(sv, r, b)).toFixed(1));
      }
      html += '<polyline points="' + pts.join(' ') + '" fill="none" stroke="#4338ca" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>';
      // current s
      html += '<line x1="' + px(s).toFixed(1) + '" y1="' + T + '" x2="' + px(s).toFixed(1) + '" y2="' + baseY + '" stroke="#12805f" stroke-width="1.4" stroke-dasharray="4 4"/>';
      html += '<circle cx="' + px(s).toFixed(1) + '" cy="' + py(prob(s, r, b)).toFixed(1) + '" r="5" fill="#12805f" stroke="var(--panel)" stroke-width="2"/>';
      html += '<text x="' + (W - Rm) + '" y="15" text-anchor="end" font-size="11.5" font-family="var(--mono)" fill="var(--mut)">r=' + r + ', b=' + b + '</text>';
      scSvg.innerHTML = html;
    }

    function renderSc() {
      var r = Number(scR.value), b = Number(scB.value), s = Number(scS.value);
      scROut.textContent = String(r);
      scBOut.textContent = String(b);
      scSOut.textContent = fmt2(s);
      var p = prob(s, r, b);
      scP.textContent = pct(p);
      scThr.textContent = fmt2(threshold(r, b));
      scP05.textContent = pct(prob(0.5, r, b)) + ' / ' + pct(prob(0.8, r, b));

      // MinHash sampling: universe 120, |A|=|B|=60, intersection k
      var k = Math.round(120 * s / (1 + s));
      var union = 120 - k;
      var J = k / union;
      var rng = mulberry32(mhSeed);
      var trials = 3000, hit = 0;
      for (var t = 0; t < trials; t++) if (Math.floor(rng() * union) < k) hit++;
      mhJ.textContent = fmt2(J) + '（k=' + k + ', |A∪B|=' + union + '）';
      mhHit.textContent = hit + ' / ' + trials + ' = ' + pct(hit / trials);

      scNote.textContent = r + ' 行 AND、' + b + ' 个 band OR：当前相似度 s=' + fmt2(s) + ' 时成为候选的概率为 ' + pct(p) + '。想提高召回就增大 b 或减小 r（候选变多）；想压低误召就增大 r。MinHash 理论 J=' + fmt2(J) + '，经验碰撞率 ' + pct(hit / trials) + '，差 ' + pct(Math.abs(hit / trials - J)) + '。';
      drawCurve(r, b, s);
    }

    scR.addEventListener('input', renderSc);
    scB.addEventListener('input', renderSc);
    scS.addEventListener('input', renderSc);
    mhRun.addEventListener('click', function () { mhSeed = (mhSeed * 1664525 + 1013904223) | 0; renderSc(); });
    renderSc();
  }
})();
