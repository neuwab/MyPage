/* 少年游 · JEPA：公式渲染 + 掩码采样实验室 + 阅读进度 */
(function () {
  "use strict";

  /* ---------- KaTeX ---------- */
  function renderMath(root) {
    if (typeof window.katex === "undefined") return;
    var list = (root || document).querySelectorAll(".math:not([data-rendered])");
    Array.prototype.forEach.call(list, function (el) {
      var tex = el.textContent;
      el.setAttribute("data-rendered", "1");
      try {
        if (el.classList.contains("display")) {
          el.innerHTML = window.katex.renderToString(tex, { displayMode: true, throwOnError: false, strict: "ignore" });
        } else {
          window.katex.render(tex, el, { displayMode: false, throwOnError: false, strict: "ignore" });
        }
      } catch (e) {
        el.textContent = tex;
      }
    });
  }

  /* ---------- 阅读进度条 ---------- */
  var progress = document.getElementById("progress");
  function updateProgress() {
    if (!progress) return;
    var doc = document.documentElement;
    var max = doc.scrollHeight - window.innerHeight;
    var ratio = max > 0 ? Math.min(1, Math.max(0, (window.scrollY || doc.scrollTop || 0) / max)) : 0;
    progress.style.width = (ratio * 100).toFixed(1) + "%";
  }
  window.addEventListener("scroll", updateProgress, { passive: true });
  window.addEventListener("resize", updateProgress);

  /* ---------- 交互实验室：I-JEPA 多块掩码采样 ---------- */
  function initMaskLab() {
    var canvas = document.getElementById("mask-canvas");
    if (!canvas || !canvas.getContext) return;
    var ctx = canvas.getContext("2d");
    var SIZE = 360, N = 16, CELL = SIZE / N;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = SIZE * dpr;
    canvas.height = SIZE * dpr;
    ctx.scale(dpr, dpr);

    /* 固定的程序化图像（无外链资源） */
    var img = document.createElement("canvas");
    img.width = SIZE;
    img.height = SIZE;
    var g = img.getContext("2d");
    (function () {
      var grad = g.createLinearGradient(0, 0, SIZE, SIZE);
      grad.addColorStop(0, "#bcd8ff");
      grad.addColorStop(0.55, "#ffe8c4");
      grad.addColorStop(1, "#ffd5c2");
      g.fillStyle = grad;
      g.fillRect(0, 0, SIZE, SIZE);

      g.fillStyle = "#ffb454";
      g.beginPath();
      g.arc(285, 76, 38, 0, Math.PI * 2);
      g.fill();

      g.fillStyle = "#a8cdb2";
      g.beginPath();
      g.moveTo(0, 278);
      g.quadraticCurveTo(90, 200, 193, 258);
      g.quadraticCurveTo(277, 296, 360, 240);
      g.lineTo(360, 360);
      g.lineTo(0, 360);
      g.closePath();
      g.fill();

      g.fillStyle = "#79b18d";
      g.beginPath();
      g.moveTo(0, 326);
      g.quadraticCurveTo(128, 278, 244, 318);
      g.quadraticCurveTo(309, 336, 360, 302);
      g.lineTo(360, 360);
      g.lineTo(0, 360);
      g.closePath();
      g.fill();

      g.fillStyle = "#7a5a3c";
      g.fillRect(76, 212, 17, 60);
      g.fillStyle = "#4f8f63";
      g.beginPath();
      g.moveTo(84, 158);
      g.lineTo(50, 224);
      g.lineTo(118, 224);
      g.closePath();
      g.fill();

      g.fillStyle = "#efe9db";
      g.fillRect(215, 246, 60, 44);
      g.fillStyle = "#b3452f";
      g.beginPath();
      g.moveTo(206, 247);
      g.lineTo(245, 213);
      g.lineTo(284, 247);
      g.closePath();
      g.fill();
      g.fillStyle = "#5a4636";
      g.fillRect(237, 266, 15, 23);
    })();

    function rand(a, b) { return a + Math.random() * (b - a); }

    /* 面积占比 scale + 长宽比 ratio = h / w（与官方实现一致） */
    function sampleBlock(scMin, scMax, rMin, rMax) {
      var area = N * N;
      var scale = rand(scMin, scMax);
      var ratio = rand(rMin, rMax);
      var h = Math.round(Math.sqrt(scale * area / ratio));
      var w = Math.round(Math.sqrt(scale * area * ratio));
      h = Math.max(1, Math.min(N, h));
      w = Math.max(1, Math.min(N, w));
      while (h >= N) h--;
      while (w >= N) w--;
      var top = Math.floor(Math.random() * (N - h + 1));
      var left = Math.floor(Math.random() * (N - w + 1));
      return { top: top, left: left, h: h, w: w };
    }

    function sampleAll() {
      var targets = [];
      for (var i = 0; i < 4; i++) targets.push(sampleBlock(0.15, 0.20, 0.75, 1.5));
      var cblock = sampleBlock(0.85, 1.0, 1, 1);

      var tgtMask = new Uint8Array(N * N);
      targets.forEach(function (b) {
        for (var r = b.top; r < b.top + b.h; r++)
          for (var c = b.left; c < b.left + b.w; c++) tgtMask[r * N + c] = 1;
      });

      var ctxMask = new Uint8Array(N * N);
      var removed = 0;
      for (var r = cblock.top; r < cblock.top + cblock.h; r++) {
        for (var c = cblock.left; c < cblock.left + cblock.w; c++) {
          if (tgtMask[r * N + c]) removed++;
          else ctxMask[r * N + c] = 1;
        }
      }
      return { targets: targets, tgtMask: tgtMask, ctxMask: ctxMask, removed: removed };
    }

    function render(s) {
      ctx.clearRect(0, 0, SIZE, SIZE);
      ctx.drawImage(img, 0, 0, SIZE, SIZE);

      /* 遮住非 context 的 patch */
      for (var r = 0; r < N; r++) {
        for (var c = 0; c < N; c++) {
          if (!s.ctxMask[r * N + c]) {
            ctx.fillStyle = "rgba(13, 18, 34, 0.82)";
            ctx.fillRect(c * CELL, r * CELL, CELL, CELL);
          }
        }
      }

      /* patch 网格线 */
      ctx.strokeStyle = "rgba(255,255,255,0.12)";
      ctx.lineWidth = 1;
      for (var i = 1; i < N; i++) {
        ctx.beginPath(); ctx.moveTo(i * CELL, 0); ctx.lineTo(i * CELL, SIZE); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, i * CELL); ctx.lineTo(SIZE, i * CELL); ctx.stroke();
      }

      /* target block 轮廓与编号 */
      s.targets.forEach(function (b, idx) {
        var x = b.left * CELL, y = b.top * CELL, w = b.w * CELL, h = b.h * CELL;
        ctx.fillStyle = "rgba(52, 211, 153, 0.13)";
        ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = "#34d399";
        ctx.lineWidth = 2.5;
        ctx.setLineDash([6, 4]);
        ctx.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
        ctx.setLineDash([]);

        ctx.fillStyle = "rgba(4, 40, 22, 0.92)";
        ctx.fillRect(x + 5, y + 5, 27, 20);
        ctx.fillStyle = "#a7f3d0";
        ctx.font = '700 15px "JetBrains Mono", ui-monospace, Menlo, monospace';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("T" + (idx + 1), x + 18.5, y + 15.5);
      });

      var visible = 0, tgt = 0;
      for (var k = 0; k < N * N; k++) { visible += s.ctxMask[k]; tgt += s.tgtMask[k]; }
      var elCtx = document.getElementById("stat-ctx");
      var elTgt = document.getElementById("stat-tgt");
      var elRem = document.getElementById("stat-rem");
      if (elCtx) elCtx.textContent = visible + " / 256 · " + Math.round(visible / 256 * 100) + "%";
      if (elTgt) elTgt.textContent = tgt + " / 256 · " + Math.round(tgt / 256 * 100) + "%";
      if (elRem) elRem.textContent = s.removed + " patches";
    }

    var btn = document.getElementById("mask-resample");
    if (btn) btn.addEventListener("click", function () { render(sampleAll()); });
    render(sampleAll());
  }

  function init() {
    renderMath(document);
    updateProgress();
    initMaskLab();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
