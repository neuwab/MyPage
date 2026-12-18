/* 少年游 · 门户首页逻辑：分类筛选、搜索、排序、卡片渲染 */
(function () {
  "use strict";

  const data = window.__ALGO_DATA__;
  const state = { query: "", category: "all", sort: "newest" };

  let site = {};
  let categories = [];
  let items = [];
  let catMap = new Map();
  let els = {};

  const $ = (id) => document.getElementById(id);

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, (ch) => {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function catColor(cat) {
    return cat && /^#[0-9a-fA-F]{6}$/.test(cat.color || "") ? cat.color : "#6b7280";
  }

  function tokenize(query) {
    const terms = [];
    const re = /"([^"]+)"|([^\s"]+)/g;
    let match;
    while ((match = re.exec(query))) {
      const term = (match[1] || match[2] || "").trim().toLowerCase();
      if (term) terms.push(term);
    }
    return terms;
  }

  function compareTitle(a, b) {
    return String(a.title || "").localeCompare(String(b.title || ""), "zh-Hans-CN");
  }

  function isEditable(target) {
    if (!target || !target.tagName) return false;
    const tag = target.tagName;
    return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
  }

  function showFatal(message) {
    const hide = document.querySelectorAll(".toolbar, .category-bar, .category-hint, .result-count");
    hide.forEach((el) => {
      el.hidden = true;
    });
    els.empty.hidden = false;
    els.emptyTitle.textContent = "目录数据尚未生成";
    els.emptyDesc.textContent = message;
    els.emptyClear.hidden = true;
  }

  function hydrateHeader() {
    if (site.title) {
      document.title = site.title;
      els.siteTitle.textContent = site.title;
    }
    if (site.tagline) els.siteTagline.textContent = site.tagline;
    if (site.subtitle) els.heroTitle.textContent = site.subtitle;
    if (site.description) els.heroDesc.textContent = site.description;

    const tagCount = Array.isArray(data.tags)
      ? data.tags.length
      : new Set(items.flatMap((item) => item.tags || [])).size;
    const statHtml = [
      `<span class="stat"><strong>${items.length}</strong> 个展品</span>`,
      `<span class="stat"><strong>${categories.length}</strong> 个分类</span>`,
      `<span class="stat"><strong>${tagCount}</strong> 个标签</span>`,
    ];
    if (data.stats && data.stats.lastUpdated) {
      statHtml.push(`<span class="stat">最近更新 <strong>${esc(data.stats.lastUpdated)}</strong></span>`);
    }
    els.stats.innerHTML = statHtml.join("");
  }

  function readInitialState() {
    try {
      const params = new URLSearchParams(window.location.search);
      const cat = params.get("category");
      if (cat && categories.some((c) => c.id === cat)) state.category = cat;
      const q = params.get("q");
      if (q) state.query = q;
      const sort = params.get("sort");
      if (sort === "newest" || sort === "oldest" || sort === "title") state.sort = sort;
    } catch (_) {
      /* 忽略异常的 URL 参数 */
    }
    els.search.value = state.query;
    els.sort.value = state.sort;
  }

  function syncUrl() {
    if (window.location.protocol === "file:") return;
    try {
      const params = new URLSearchParams();
      if (state.query.trim()) params.set("q", state.query.trim());
      if (state.category !== "all") params.set("category", state.category);
      if (state.sort !== "newest") params.set("sort", state.sort);
      const qs = params.toString();
      const next = window.location.pathname + (qs ? "?" + qs : "") + window.location.hash;
      window.history.replaceState(null, "", next);
    } catch (_) {
      /* 无法更新地址栏时不影响使用 */
    }
  }

  function renderCategories() {
    const allActive = state.category === "all";
    let html =
      `<button type="button" class="cat-btn${allActive ? " is-active" : ""}" data-cat="all" ` +
      `style="--cat: var(--cat-all)" aria-pressed="${allActive}">` +
      `<span class="cat-dot" aria-hidden="true"></span>全部` +
      `<span class="cat-count">${items.length}</span></button>`;

    categories.forEach((cat) => {
      const active = state.category === cat.id;
      const count =
        typeof cat.count === "number"
          ? cat.count
          : items.filter((item) => item.category === cat.id).length;
      html +=
        `<button type="button" class="cat-btn${active ? " is-active" : ""}" ` +
        `data-cat="${esc(cat.id)}" style="--cat:${esc(catColor(cat))}" aria-pressed="${active}">` +
        `<span class="cat-dot" aria-hidden="true"></span>${esc(cat.name)}` +
        `<span class="cat-count">${count}</span></button>`;
    });

    els.categoryBar.innerHTML = html;
    const activeCat = catMap.get(state.category);
    els.categoryHint.textContent = activeCat ? activeCat.description || "" : "";
  }

  function searchTextOf(item) {
    if (item.searchText) return item.searchText;
    return [
      item.slug,
      item.title,
      item.subtitle,
      item.summary,
      item.categoryName,
      ...(item.tags || []),
      ...(item.keywords || []),
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
  }

  function filteredItems() {
    const terms = tokenize(state.query);
    const list = items.filter((item) => {
      if (state.category !== "all" && item.category !== state.category) return false;
      if (!terms.length) return true;
      const haystack = searchTextOf(item);
      return terms.every((term) => haystack.includes(term));
    });

    const sorted = list.slice();
    if (state.sort === "newest") {
      sorted.sort(
        (a, b) =>
          String(b.date || "").localeCompare(String(a.date || "")) || compareTitle(a, b)
      );
    } else if (state.sort === "oldest") {
      sorted.sort(
        (a, b) =>
          String(a.date || "").localeCompare(String(b.date || "")) || compareTitle(a, b)
      );
    } else {
      sorted.sort(compareTitle);
    }
    return sorted;
  }

  function paperSummary(item) {
    const paper = item.paper || {};
    const bits = [];
    if (Array.isArray(paper.authors) && paper.authors.length) {
      bits.push(
        paper.authors.length > 2
          ? paper.authors.slice(0, 2).join(", ") + " et al."
          : paper.authors.join(", ")
      );
    }
    if (paper.venue) bits.push(paper.venue);
    else if (paper.year) bits.push(String(paper.year));
    return bits.join(" · ");
  }

  function paperTooltip(item) {
    const paper = item.paper || {};
    return [paper.title, Array.isArray(paper.authors) ? paper.authors.join(", ") : "", paper.year, paper.venue]
      .filter(Boolean)
      .join(" — ");
  }

  function renderCard(item) {
    const cat = catMap.get(item.category) || {
      name: item.categoryName || item.category,
      color: "#6b7280",
    };
    const color = catColor(cat);
    const viewHref = "view.html?slug=" + encodeURIComponent(item.slug);
    const tagsHtml = (item.tags || [])
      .map(
        (tag) =>
          `<button type="button" class="tag" data-tag="${esc(tag)}" title="按标签搜索：${esc(tag)}">#${esc(tag)}</button>`
      )
      .join("");
    const paperLine = paperSummary(item);
    const paperTitle = paperTooltip(item);
    const date = item.date || "";
    const subtitle = item.subtitle
      ? `<p class="card-subtitle">${esc(item.subtitle)}</p>`
      : "";

    const coverHtml = item.cover
      ? `<div class="card-cover"><img src="${esc(item.cover)}" alt="${esc(item.title)} 封面" loading="lazy"></div>`
      : "";

    return (
      `<article class="card">` +
      coverHtml +
      `<div class="card-body">` +
      `<div class="card-top">` +
      `<span class="pill" style="--cat:${esc(color)}">${esc(cat.name || item.category)}</span>` +
      `<time${date ? ` datetime="${esc(date)}"` : ""}>${esc(date || "未注明日期")}</time>` +
      `</div>` +
      `<h2><a href="${viewHref}">${esc(item.title)}</a></h2>` +
      subtitle +
      `<p class="card-summary">${esc(item.summary)}</p>` +
      (tagsHtml ? `<div class="card-tags">${tagsHtml}</div>` : "") +
      `<div class="card-foot">` +
      (paperLine
        ? `<span class="paper" title="${esc(paperTitle)}">${esc(paperLine)}</span>`
        : `<span class="paper"></span>`) +
      `<div class="card-actions">` +
      `<a class="btn primary" href="${viewHref}">进入演示</a>` +
      `<a class="btn" href="${esc(item.entry)}" target="_blank" rel="noopener">新标签 ↗</a>` +
      `</div>` +
      `</div>` +
      `</div>` +
      `</article>`
    );
  }

  function render() {
    renderCategories();
    const list = filteredItems();
    const query = state.query.trim();
    els.searchClear.hidden = !query;

    if (query) {
      els.resultCount.textContent = `“${query}” 的搜索结果：${list.length} 个`;
    } else {
      els.resultCount.textContent = `共 ${list.length} 个展品`;
    }

    els.cards.innerHTML = list.map(renderCard).join("");

    const isEmpty = list.length === 0;
    els.empty.hidden = !isEmpty;
    if (isEmpty) {
      const activeCat = catMap.get(state.category);
      if (items.length === 0) {
        els.emptyTitle.textContent = "还没有展品";
        els.emptyDesc.textContent =
          "在 demos/<slug>/ 放入演示和 meta.json，再运行 python scripts/build_catalog.py。";
        els.emptyClear.hidden = true;
      } else if (!query && activeCat && activeCat.count === 0) {
        els.emptyTitle.textContent = `“${activeCat.name}” 分类还是空的`;
        els.emptyDesc.textContent = "把这个分类的第一件展品加进来，或者先看看其他分类。";
        els.emptyClear.hidden = false;
      } else {
        els.emptyTitle.textContent = "没有找到匹配的展品";
        els.emptyDesc.textContent = "换个关键词，或者清除当前筛选条件。";
        els.emptyClear.hidden = false;
      }
    }

    syncUrl();
  }

  function clearFilters() {
    state.query = "";
    state.category = "all";
    state.sort = "newest";
    els.search.value = "";
    els.sort.value = "newest";
    render();
    els.search.focus();
  }

  function bindEvents() {
    els.search.addEventListener("input", () => {
      state.query = els.search.value;
      render();
    });

    els.searchClear.addEventListener("click", () => {
      state.query = "";
      els.search.value = "";
      render();
      els.search.focus();
    });

    els.sort.addEventListener("change", () => {
      state.sort = els.sort.value;
      render();
    });

    els.categoryBar.addEventListener("click", (event) => {
      const button = event.target.closest("[data-cat]");
      if (!button) return;
      state.category = button.dataset.cat;
      render();
    });

    els.cards.addEventListener("click", (event) => {
      const button = event.target.closest("[data-tag]");
      if (!button) return;
      state.query = button.dataset.tag || "";
      els.search.value = state.query;
      render();
      els.search.focus();
    });

    els.emptyClear.addEventListener("click", clearFilters);

    document.addEventListener("keydown", (event) => {
      if (event.key === "/" && !isEditable(event.target)) {
        event.preventDefault();
        els.search.focus();
        els.search.select();
        return;
      }
      if (event.key === "Escape" && event.target === els.search && els.search.value) {
        state.query = "";
        els.search.value = "";
        render();
      }
    });
  }

  function init() {
    els = {
      siteTitle: $("site-title"),
      siteTagline: $("site-tagline"),
      heroTitle: $("hero-title"),
      heroDesc: $("hero-desc"),
      stats: $("stats"),
      search: $("search"),
      searchClear: $("search-clear"),
      sort: $("sort"),
      categoryBar: $("category-bar"),
      categoryHint: $("category-hint"),
      resultCount: $("result-count"),
      cards: $("cards"),
      empty: $("empty"),
      emptyTitle: $("empty-title"),
      emptyDesc: $("empty-desc"),
      emptyClear: $("empty-clear"),
    };

    if (!data || !Array.isArray(data.items)) {
      showFatal("找不到 data/catalog.js。请先在项目根目录运行：python scripts/build_catalog.py");
      return;
    }

    site = data.site || {};
    categories = Array.isArray(data.categories) ? data.categories : [];
    items = data.items;
    catMap = new Map(categories.map((cat) => [cat.id, cat]));

    hydrateHeader();
    readInitialState();
    bindEvents();
    render();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
