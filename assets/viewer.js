/* 少年游 · 阅读器：按 ?slug= 加载对应展品，并把站点主题同步进 iframe */
(function () {
  "use strict";

  const data = window.__ALGO_DATA__;
  const $ = (id) => document.getElementById(id);
  const frame = $("demo-frame");
  const errorBox = $("viewer-error");

  function fail(title, desc) {
    frame.hidden = true;
    errorBox.hidden = false;
    $("error-title").textContent = title;
    $("error-desc").textContent = desc;
    const siteTitle = data && data.site && data.site.title ? " · " + data.site.title : "";
    document.title = "出错了" + siteTitle;
  }

  function syncThemeToFrame() {
    if (!frame || frame.hidden) return;
    try {
      const doc = frame.contentDocument;
      if (!doc || !doc.documentElement) return;
      const theme =
        document.documentElement.dataset.theme ||
        (window.AlgoTheme ? window.AlgoTheme.current() : "");
      if (theme === "light" || theme === "dark") {
        doc.documentElement.dataset.theme = theme;
      }
    } catch (_) {
      /* file:// 下可能无法访问 iframe 文档，忽略即可 */
    }
  }

  function init() {
    if (!data || !Array.isArray(data.items)) {
      fail(
        "目录数据未生成",
        "请先在项目根目录运行 python scripts/build_catalog.py，然后刷新本页。"
      );
      return;
    }

    let slug = "";
    try {
      slug = (new URLSearchParams(window.location.search).get("slug") || "").trim();
    } catch (_) {
      slug = "";
    }
    if (!slug) {
      fail("缺少展品参数", "请从主页点击一个展品进入。");
      return;
    }

    const item = data.items.find((entry) => entry.slug === slug);
    if (!item) {
      fail("没有找到这个展品", `slug = “${slug}” 不在目录中。请返回主页重新选择。`);
      return;
    }

    const site = data.site || {};
    const category = (data.categories || []).find((cat) => cat.id === item.category);

    document.title = item.title + (site.title ? " · " + site.title : "");
    $("v-title").textContent = item.title;

    const catPill = $("v-cat");
    if (category) {
      catPill.textContent = category.name;
      catPill.style.setProperty("--cat", category.color || "#2563a8");
      catPill.hidden = false;
    }

    $("v-open").href = item.entry;

    const paper = item.paper || {};
    if (paper.url) {
      const paperLink = $("v-paper");
      paperLink.href = paper.url;
      paperLink.hidden = false;
    }

    errorBox.hidden = true;
    frame.hidden = false;
    frame.title = item.title + " 交互演示";
    frame.addEventListener("load", syncThemeToFrame);
    document.addEventListener("algo-theme-change", syncThemeToFrame);
    frame.src = item.entry;
    syncThemeToFrame();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
