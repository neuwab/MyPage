/* 少年游 · 阅读器笔记抽屉：本地笔记 + 可提交到 GitHub Issue 的修改反馈 */
(function () {
  "use strict";

  const data = window.__ALGO_DATA__;
  const STORAGE_KEY = "algo-notes-v1";
  const REPO_URL = "https://github.com/neuwab/MyPage";
  const TYPES = {
    insight: { label: "心得", hint: "仅保存在当前浏览器本地，不会提交到 GitHub。" },
    suggestion: { label: "建议", hint: "可提交到 GitHub Issue，供模型后续评估和修改。" },
    bug: { label: "问题", hint: "可提交到 GitHub Issue，便于模型核查和修复。" }
  };
  const PLACEHOLDERS = {
    insight: "记录一条心得或想法…",
    suggestion: "写下希望怎样改进，例如内容、公式、交互或排版…",
    bug: "描述遇到的问题或错误现象，最好能说清在哪个小节…"
  };

  const state = {
    filter: "all",
    openOnly: false,
    allExhibits: false,
    type: "insight",
    editingId: null,
    linkingId: null
  };

  let notes = [];
  let storageOk = true;
  let ctx = { slug: "", exhibitTitle: "", sectionId: "", sectionTitle: "" };
  let els = {};

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.prototype.slice.call((root || document).querySelectorAll(sel));

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function nowIso() {
    return new Date().toISOString();
  }

  function newId() {
    return "n-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7);
  }

  function formatTime(iso) {
    const date = new Date(iso);
    if (isNaN(date.getTime())) return String(iso || "");
    const pad = function (n) { return String(n).padStart(2, "0"); };
    return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate()) +
      " " + pad(date.getHours()) + ":" + pad(date.getMinutes());
  }

  function normalizeIssueUrl(value) {
    const url = typeof value === "string" ? value.trim() : "";
    if (!url || !/^https?:\/\//i.test(url)) return "";
    return url;
  }

  function issueNumberFromUrl(url) {
    const match = /\/issues\/(\d+)/.exec(url || "");
    return match ? match[1] : "";
  }

  function normalizeNote(raw) {
    if (!raw || typeof raw !== "object") return null;
    const type = Object.prototype.hasOwnProperty.call(TYPES, raw.type) ? raw.type : "insight";
    const body = typeof raw.body === "string" ? raw.body.trim() : "";
    if (!body) return null;
    const issueUrl = normalizeIssueUrl(raw.issueUrl);
    const createdAt = typeof raw.createdAt === "string" && raw.createdAt ? raw.createdAt : nowIso();
    return {
      id: typeof raw.id === "string" && raw.id ? raw.id : newId(),
      slug: typeof raw.slug === "string" ? raw.slug.trim() : "",
      exhibitTitle: typeof raw.exhibitTitle === "string" ? raw.exhibitTitle.trim() : "",
      sectionId: typeof raw.sectionId === "string" ? raw.sectionId.trim() : "",
      sectionTitle: typeof raw.sectionTitle === "string" ? raw.sectionTitle.trim() : "",
      type: type,
      status: raw.status === "resolved" ? "resolved" : "open",
      body: body,
      createdAt: createdAt,
      updatedAt: typeof raw.updatedAt === "string" && raw.updatedAt ? raw.updatedAt : createdAt,
      submittedAt: typeof raw.submittedAt === "string" ? raw.submittedAt : "",
      issueUrl: issueUrl,
      issueNumber: issueUrl
        ? (typeof raw.issueNumber === "string" && raw.issueNumber ? raw.issueNumber : issueNumberFromUrl(issueUrl))
        : ""
    };
  }

  function loadNotes() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      const list = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.notes) ? parsed.notes : []);
      return list.map(normalizeNote).filter(Boolean);
    } catch (_) {
      try {
        window.localStorage.setItem("__algo_notes_test__", "1");
        window.localStorage.removeItem("__algo_notes_test__");
      } catch (__) {
        storageOk = false;
      }
      return [];
    }
  }

  function saveNotes() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, notes: notes }));
      storageOk = true;
      return true;
    } catch (_) {
      storageOk = false;
      return false;
    }
  }

  function currentSlug() {
    try {
      return (new URLSearchParams(window.location.search).get("slug") || "").trim();
    } catch (_) {
      return "";
    }
  }

  function currentItem() {
    if (!data || !Array.isArray(data.items)) return null;
    return data.items.find(function (item) { return item.slug === ctx.slug; }) || null;
  }

  function cleanText(value, max) {
    const text = String(value == null ? "" : value).replace(/\s+/g, " ").trim();
    return text.length > max ? text.slice(0, max - 1) + "…" : text;
  }

  function readContext() {
    const slug = currentSlug();
    const item = data && Array.isArray(data.items)
      ? data.items.find(function (entry) { return entry.slug === slug; })
      : null;
    const result = {
      slug: slug,
      exhibitTitle: item && item.title ? item.title : slug,
      sectionId: "",
      sectionTitle: ""
    };

    const frame = document.getElementById("demo-frame");
    if (!frame || frame.hidden) return result;
    try {
      const doc = frame.contentDocument;
      if (!doc || !doc.documentElement) return result;
      const win = doc.defaultView || window;
      const scrollTop = win.scrollY || doc.documentElement.scrollTop || 0;
      const probe = scrollTop + (win.innerHeight || 0) * 0.28;
      const nodes = $$("section[id], article[id], [id].step, [id].lesson, [id].card", doc);
      const seen = {};
      let best = null;
      nodes.forEach(function (el) {
        if (!el.id || seen[el.id]) return;
        seen[el.id] = true;
        const rect = el.getBoundingClientRect();
        const top = rect.top + scrollTop;
        if (top <= probe) best = el;
      });
      if (best) {
        result.sectionId = best.id;
        const heading = $("h1, h2, h3, .step-head, .card-title", best);
        result.sectionTitle = cleanText(heading ? heading.textContent : best.getAttribute("aria-label") || "", 64);
      } else {
        const active = $('.topnav a.active, .toc a.active, [aria-current="location"]', doc);
        const href = active ? active.getAttribute("href") || "" : "";
        if (href.charAt(0) === "#" && href.length > 1) {
          result.sectionId = href.slice(1);
          const target = doc.getElementById(result.sectionId);
          if (target) {
            const heading = $("h1, h2, h3, .step-head, .card-title", target);
            result.sectionTitle = cleanText(heading ? heading.textContent : "", 64);
          }
        }
      }
    } catch (_) {
      /* file:// 或其他跨源场景下读取不到 iframe，退化为只记录展品 */
    }
    return result;
  }

  function refreshContext() {
    ctx = readContext();
    updateContextText();
  }

  function formatContext(info) {
    if (!info) return "";
    const exhibit = info.exhibitTitle || info.slug || "未命名展品";
    if (info.sectionTitle) return exhibit + " · " + info.sectionTitle;
    if (info.sectionId) return exhibit + " · #" + info.sectionId;
    return exhibit;
  }

  function noteContextText(note) {
    const exhibit = note.exhibitTitle || note.slug || "未命名展品";
    if (note.sectionId && note.sectionTitle) return exhibit + " · " + note.sectionTitle;
    if (note.sectionId) return exhibit + " · #" + note.sectionId;
    return exhibit;
  }

  function findNote(id) {
    return notes.find(function (note) { return note.id === id; }) || null;
  }

  function pageUrl(slug) {
    try {
      const url = new URL(window.location.href);
      const isLocal = url.protocol === "file:" || /^(localhost|127\.0\.0\.1|\[::1\])$/i.test(url.hostname);
      if (!isLocal) return url.origin + url.pathname + "?slug=" + encodeURIComponent(slug);
    } catch (_) {}
    return "https://neuwab.github.io/MyPage/view.html?slug=" + encodeURIComponent(slug);
  }

  function buildIssueUrl(note) {
    const snippet = cleanText(note.body, 36);
    const title = "[note][" + note.type + "] " + note.slug +
      (note.sectionTitle ? " · " + note.sectionTitle : "") +
      " · " + snippet;
    const section = note.sectionId
      ? note.sectionId + (note.sectionTitle ? " — " + note.sectionTitle : "")
      : "未指定";
    const lines = [
      "类型: " + note.type,
      "展品: " + note.slug + (note.exhibitTitle && note.exhibitTitle !== note.slug ? " — " + note.exhibitTitle : ""),
      "小节: " + section,
      "页面: " + pageUrl(note.slug),
      "时间: " + (note.createdAt || nowIso()),
      "",
      "正文:",
      note.body
    ];
    return REPO_URL + "/issues/new?title=" + encodeURIComponent(title) +
      "&body=" + encodeURIComponent(lines.join("\n"));
  }

  function statusLabel(note) {
    if (note.status === "resolved") return "已解决";
    return note.type === "insight" ? "记录" : "待处理";
  }

  function setSaved(text, isError) {
    if (!els.saved) return;
    els.saved.textContent = text || (storageOk ? "已保存在浏览器本地" : "浏览器本地存储不可用，请及时导出");
    els.saved.classList.toggle("error", !!isError || !storageOk);
  }

  function setFormHint(text, isError) {
    if (!els.formHint) return;
    els.formHint.textContent = text || "";
    els.formHint.classList.toggle("error", !!isError);
  }

  function buildShell() {
    const root = document.getElementById("notes-root");
    if (!root) return null;
    root.innerHTML =
      '<button class="notes-fab" id="notes-fab" type="button" aria-label="打开笔记与反馈" aria-controls="notes-drawer" aria-expanded="false">' +
        '<span class="notes-fab-icon" aria-hidden="true">✎</span>' +
        '<span>笔记</span>' +
        '<span class="notes-badge" id="notes-badge" hidden></span>' +
      '</button>' +
      '<div class="notes-backdrop" id="notes-backdrop" hidden></div>' +
      '<aside class="notes-drawer" id="notes-drawer" role="dialog" aria-modal="true" aria-labelledby="notes-title" hidden>' +
        '<header class="notes-head">' +
          '<div>' +
            '<h2 id="notes-title">笔记与反馈</h2>' +
            '<p id="notes-subtitle"></p>' +
          '</div>' +
          '<button class="notes-close" id="notes-close" type="button" aria-label="关闭笔记">×</button>' +
        '</header>' +
        '<div class="notes-toolbar">' +
          '<div class="notes-filters" role="group" aria-label="按类型筛选">' +
            '<button class="notes-filter" type="button" data-filter="all" aria-pressed="true">全部 <small data-count="all">0</small></button>' +
            '<button class="notes-filter" type="button" data-filter="insight" aria-pressed="false">心得 <small data-count="insight">0</small></button>' +
            '<button class="notes-filter" type="button" data-filter="suggestion" aria-pressed="false">建议 <small data-count="suggestion">0</small></button>' +
            '<button class="notes-filter" type="button" data-filter="bug" aria-pressed="false">问题 <small data-count="bug">0</small></button>' +
          '</div>' +
          '<label class="notes-check"><input type="checkbox" id="notes-open-only"> 只看未解决</label>' +
          '<label class="notes-check"><input type="checkbox" id="notes-all-exhibits"> 查看全部展品</label>' +
        '</div>' +
        '<form class="notes-form" id="notes-form" novalidate>' +
          '<div class="notes-form-top">' +
            '<strong id="notes-form-title">新建笔记</strong>' +
            '<span class="notes-context" id="notes-context"></span>' +
          '</div>' +
          '<div class="notes-types" role="group" aria-label="笔记类型">' +
            '<button class="notes-type" type="button" data-type="insight" aria-pressed="true" title="个人心得，仅存本地">心得</button>' +
            '<button class="notes-type" type="button" data-type="suggestion" aria-pressed="false" title="改进建议，可提交到 GitHub">建议</button>' +
            '<button class="notes-type" type="button" data-type="bug" aria-pressed="false" title="问题反馈，可提交到 GitHub">问题</button>' +
          '</div>' +
          '<label class="sr-only" for="notes-body">笔记内容</label>' +
          '<textarea class="notes-textarea" id="notes-body" rows="3" placeholder="记录一条心得或想法…"></textarea>' +
          '<div class="notes-form-actions">' +
            '<span class="notes-hint" id="notes-form-hint"></span>' +
            '<div class="notes-actions">' +
              '<button class="notes-btn ghost" id="notes-cancel-edit" type="button" hidden>取消</button>' +
              '<button class="notes-btn primary" id="notes-save" type="submit">保存笔记</button>' +
            '</div>' +
          '</div>' +
        '</form>' +
        '<div class="notes-list" id="notes-list"></div>' +
        '<footer class="notes-foot">' +
          '<button class="notes-linkbtn" id="notes-export" type="button">导出 JSON</button>' +
          '<button class="notes-linkbtn" id="notes-import" type="button">导入 JSON</button>' +
          '<input id="notes-import-file" type="file" accept="application/json,.json" hidden>' +
          '<span class="notes-saved" id="notes-saved" aria-live="polite"></span>' +
        '</footer>' +
      '</aside>';

    els = {
      root: root,
      fab: $("#notes-fab", root),
      badge: $("#notes-badge", root),
      backdrop: $("#notes-backdrop", root),
      drawer: $("#notes-drawer", root),
      close: $("#notes-close", root),
      subtitle: $("#notes-subtitle", root),
      filters: $(".notes-filters", root),
      openOnly: $("#notes-open-only", root),
      allExhibits: $("#notes-all-exhibits", root),
      form: $("#notes-form", root),
      formTitle: $("#notes-form-title", root),
      context: $("#notes-context", root),
      types: $(".notes-types", root),
      textarea: $("#notes-body", root),
      formHint: $("#notes-form-hint", root),
      cancelEdit: $("#notes-cancel-edit", root),
      saveBtn: $("#notes-save", root),
      list: $("#notes-list", root),
      exportBtn: $("#notes-export", root),
      importBtn: $("#notes-import", root),
      importFile: $("#notes-import-file", root),
      saved: $("#notes-saved", root)
    };
    return els;
  }

  function updateContextText() {
    if (!els.context) return;
    if (state.editingId) {
      const note = findNote(state.editingId);
      els.context.textContent = note ? "原笔记：" + noteContextText(note) : formatContext(ctx);
    } else {
      els.context.textContent = "新笔记：" + formatContext(ctx);
    }
    els.subtitle.textContent = ctx.exhibitTitle ? ctx.exhibitTitle : "";
  }

  function updateForm() {
    if (!els.form) return;
    const editing = !!state.editingId;
    els.formTitle.textContent = editing ? "编辑笔记" : "新建笔记";
    els.saveBtn.textContent = editing ? "保存修改" : "保存笔记";
    els.cancelEdit.hidden = !editing;
    $$(".notes-type", els.types).forEach(function (btn) {
      btn.setAttribute("aria-pressed", String(btn.getAttribute("data-type") === state.type));
    });
    els.textarea.placeholder = PLACEHOLDERS[state.type] || PLACEHOLDERS.insight;
    if (editing) {
      setFormHint("只有在点击“保存修改”后才会更新笔记。");
    } else {
      setFormHint(TYPES[state.type] ? TYPES[state.type].hint : "");
    }
    updateContextText();
  }

  function resetForm() {
    state.editingId = null;
    state.linkingId = null;
    if (els.textarea) els.textarea.value = "";
    updateForm();
  }

  function filteredNotes() {
    const scoped = notes.filter(function (note) {
      return state.allExhibits || note.slug === ctx.slug;
    });
    const list = scoped.filter(function (note) {
      if (state.filter !== "all" && note.type !== state.filter) return false;
      if (state.openOnly && note.status !== "open") return false;
      return true;
    });
    list.sort(function (a, b) {
      return String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt));
    });
    return list;
  }

  function renderNote(note) {
    const isEditing = state.editingId === note.id;
    const actions = [];
    let issueHtml = "";
    if (note.type !== "insight") {
      if (note.issueUrl) {
        issueHtml += '<a class="notes-issue-link" href="' + esc(note.issueUrl) + '" target="_blank" rel="noopener">Issue' +
          (note.issueNumber ? " #" + esc(note.issueNumber) : "") + " ↗</a>";
        actions.push('<button class="notes-linkbtn" type="button" data-action="link-issue">改关联</button>');
      } else {
        actions.push('<button class="notes-linkbtn accent" type="button" data-action="submit">提交到 GitHub</button>');
        if (note.submittedAt) {
          actions.push('<button class="notes-linkbtn" type="button" data-action="link-issue">关联 Issue</button>');
        }
      }
    }
    actions.push('<button class="notes-linkbtn" type="button" data-action="edit">' + (isEditing ? "编辑中" : "编辑") + "</button>");
    actions.push('<button class="notes-linkbtn" type="button" data-action="toggle">' +
      (note.status === "resolved" ? "重新打开" : (note.type === "insight" ? "归档" : "标为已解决")) + "</button>");
    actions.push('<button class="notes-linkbtn danger" type="button" data-action="delete">删除</button>');

    const contextParts = [];
    if (state.allExhibits) contextParts.push(esc(note.exhibitTitle || note.slug || "未命名展品"));
    if (note.sectionTitle || note.sectionId) {
      contextParts.push("小节：" + esc(note.sectionTitle || "#" + note.sectionId));
    }
    const contextHtml = contextParts.length
      ? '<p class="notes-item-context">' + contextParts.join(" · ") + "</p>"
      : "";
    const linkingHtml = state.linkingId === note.id
      ? '<form class="notes-issue-form" data-issue-form="' + esc(note.id) + '">' +
          '<input type="url" name="issueUrl" value="' + esc(note.issueUrl || "") + '" placeholder="粘贴 Issue 链接…" aria-label="Issue 链接">' +
          '<button class="notes-btn" type="submit">保存</button>' +
          '<button class="notes-btn ghost" type="button" data-action="cancel-link">取消</button>' +
        "</form>"
      : "";

    return '<article class="notes-item' + (note.status === "resolved" ? " is-resolved" : "") +
      (isEditing ? " is-editing" : "") + '" data-id="' + esc(note.id) + '">' +
      '<div class="notes-item-meta">' +
        '<span class="notes-tag ' + note.type + '">' + esc(TYPES[note.type] ? TYPES[note.type].label : note.type) + "</span>" +
        '<span class="notes-status ' + note.status + (note.type === "insight" && note.status === "open" ? " insight-open" : "") + '">' + esc(statusLabel(note)) + "</span>" +
        issueHtml +
      "</div>" +
      contextHtml +
      '<p class="notes-item-body">' + esc(note.body) + "</p>" +
      '<div class="notes-item-foot">' +
        '<span class="notes-item-time">' + esc(formatTime(note.updatedAt || note.createdAt)) + "</span>" +
        actions.join("") +
      "</div>" +
      linkingHtml +
      "</article>";
  }

  function render() {
    if (!els.drawer) return;

    const currentNotes = notes.filter(function (note) { return note.slug === ctx.slug; });
    const actionableOpen = currentNotes.filter(function (note) {
      return note.type !== "insight" && note.status === "open";
    }).length;
    els.badge.hidden = actionableOpen === 0;
    els.badge.textContent = String(actionableOpen);

    const scoped = notes.filter(function (note) {
      return state.allExhibits || note.slug === ctx.slug;
    });
    const counts = { all: scoped.length, insight: 0, suggestion: 0, bug: 0 };
    scoped.forEach(function (note) { counts[note.type] = (counts[note.type] || 0) + 1; });
    $$("[data-filter]", els.filters).forEach(function (btn) {
      const value = btn.getAttribute("data-filter");
      btn.setAttribute("aria-pressed", String(state.filter === value));
      const countEl = $("[data-count]", btn);
      if (countEl) countEl.textContent = String(counts[value] || 0);
    });
    els.openOnly.checked = state.openOnly;
    els.allExhibits.checked = state.allExhibits;

    const list = filteredNotes();
    if (!list.length) {
      let strong = "这里还没有笔记";
      let text = "在上方写一条心得、建议或问题，保存后会出现在这里。";
      if (scoped.length && (state.filter !== "all" || state.openOnly)) {
        strong = "当前筛选下没有笔记";
        text = "换一个类型筛选，或取消“只看未解决”试试。";
      } else if (scoped.length) {
        strong = "这个展品还没有笔记";
        text = "在上方写一条，或勾选“查看全部展品”查看其他展品的笔记。";
      }
      els.list.innerHTML = '<div class="notes-empty"><strong>' + esc(strong) + "</strong>" + esc(text) + "</div>";
    } else {
      els.list.innerHTML = list.map(renderNote).join("");
    }

    updateForm();
    if (!storageOk) {
      setSaved("浏览器本地存储不可用，请及时导出", true);
    } else if (!els.saved.textContent || els.saved.classList.contains("error")) {
      setSaved("已保存在浏览器本地");
    }
  }

  function openDrawer() {
    refreshContext();
    els.backdrop.hidden = false;
    els.drawer.hidden = false;
    els.fab.setAttribute("aria-expanded", "true");
    render();
    setSaved(storageOk ? "已保存在浏览器本地" : "浏览器本地存储不可用，请及时导出", !storageOk);
    window.setTimeout(function () {
      if (els.textarea && !els.drawer.hidden) els.textarea.focus();
    }, 30);
  }

  function closeDrawer() {
    if (!els.drawer || els.drawer.hidden) return;
    if (state.editingId) resetForm();
    state.linkingId = null;
    els.drawer.hidden = true;
    els.backdrop.hidden = true;
    els.fab.setAttribute("aria-expanded", "false");
    els.fab.focus();
  }

  function cancelEdit() {
    resetForm();
    render();
    setSaved("已取消编辑");
  }

  function submitForm(event) {
    event.preventDefault();
    const body = els.textarea.value.trim();
    if (!body) {
      setFormHint("请先写点内容再保存。", true);
      els.textarea.focus();
      return;
    }
    const timestamp = nowIso();
    if (state.editingId) {
      const note = findNote(state.editingId);
      if (!note) {
        resetForm();
        render();
        return;
      }
      note.body = body;
      note.type = state.type;
      note.updatedAt = timestamp;
      saveNotes();
      resetForm();
      render();
      setSaved(storageOk ? "已更新笔记" : "浏览器本地存储不可用，请及时导出", !storageOk);
    } else {
      refreshContext();
      notes.push({
        id: newId(),
        slug: ctx.slug,
        exhibitTitle: ctx.exhibitTitle,
        sectionId: ctx.sectionId,
        sectionTitle: ctx.sectionTitle,
        type: state.type,
        status: "open",
        body: body,
        createdAt: timestamp,
        updatedAt: timestamp,
        submittedAt: "",
        issueUrl: "",
        issueNumber: ""
      });
      saveNotes();
      els.textarea.value = "";
      updateForm();
      render();
      setSaved(storageOk ? "已保存到浏览器本地" : "浏览器本地存储不可用，请及时导出", !storageOk);
    }
  }

  function handleListClick(event) {
    const actionBtn = event.target.closest("[data-action]");
    if (!actionBtn) return;
    const article = actionBtn.closest(".notes-item");
    const id = article ? article.getAttribute("data-id") : "";
    const note = findNote(id);
    const action = actionBtn.getAttribute("data-action");

    if (action === "cancel-link") {
      state.linkingId = null;
      render();
      return;
    }
    if (!note) return;

    if (action === "edit") {
      state.editingId = note.id;
      state.linkingId = null;
      state.type = note.type;
      els.textarea.value = note.body;
      updateForm();
      render();
      els.textarea.focus();
      try { els.textarea.setSelectionRange(els.textarea.value.length, els.textarea.value.length); } catch (_) {}
      return;
    }
    if (action === "toggle") {
      note.status = note.status === "open" ? "resolved" : "open";
      note.updatedAt = nowIso();
      saveNotes();
      render();
      setSaved(storageOk ? "已更新状态" : "浏览器本地存储不可用，请及时导出", !storageOk);
      return;
    }
    if (action === "delete") {
      if (!window.confirm("确定删除这条笔记吗？删除后无法恢复。")) return;
      notes = notes.filter(function (item) { return item.id !== note.id; });
      if (state.editingId === note.id) resetForm();
      if (state.linkingId === note.id) state.linkingId = null;
      saveNotes();
      render();
      setSaved(storageOk ? "已删除笔记" : "浏览器本地存储不可用，请及时导出", !storageOk);
      return;
    }
    if (action === "submit") {
      const url = buildIssueUrl(note);
      note.submittedAt = nowIso();
      saveNotes();
      window.open(url, "_blank", "noopener");
      render();
      setSaved("已打开 GitHub 新建 Issue 页面");
      return;
    }
    if (action === "link-issue") {
      state.linkingId = note.id;
      render();
      const form = els.list.querySelector('[data-issue-form="' + String(note.id).replace(/"/g, '\\"') + '"]');
      const input = form ? form.querySelector("input") : null;
      if (input) input.focus();
    }
  }

  function handleListSubmit(event) {
    const form = event.target.closest("[data-issue-form]");
    if (!form) return;
    event.preventDefault();
    const id = form.getAttribute("data-issue-form");
    const note = findNote(id);
    if (!note) return;
    const input = form.querySelector('input[name="issueUrl"]');
    const value = input ? input.value.trim() : "";
    if (value && !/^https?:\/\//i.test(value)) {
      if (input) {
        input.setCustomValidity("请输入有效的 http(s) 链接");
        input.reportValidity();
      }
      return;
    }
    if (input) input.setCustomValidity("");
    note.issueUrl = value;
    note.issueNumber = issueNumberFromUrl(value);
    note.updatedAt = nowIso();
    state.linkingId = null;
    saveNotes();
    render();
    setSaved(value ? "已关联 Issue" : "已移除 Issue 关联");
  }

  function handleIssueInput(event) {
    const input = event.target.closest && event.target.closest('input[name="issueUrl"]');
    if (input) input.setCustomValidity("");
  }

  function exportNotes() {
    const payload = {
      version: 1,
      exportedAt: nowIso(),
      notes: notes
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "my-page-notes-" + new Date().toISOString().slice(0, 10) + ".json";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    setSaved("已导出 " + notes.length + " 条笔记");
  }

  function importNotesFromFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function () {
      try {
        const parsed = JSON.parse(String(reader.result));
        const raw = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.notes) ? parsed.notes : null);
        if (!raw) throw new Error("bad format");
        const incoming = raw.map(normalizeNote).filter(Boolean);
        let added = 0;
        let updated = 0;
        incoming.forEach(function (incomingNote) {
          const index = notes.findIndex(function (item) { return item.id === incomingNote.id; });
          if (index >= 0) {
            notes[index] = incomingNote;
            updated += 1;
          } else {
            notes.push(incomingNote);
            added += 1;
          }
        });
        saveNotes();
        render();
        setSaved(storageOk
          ? "已导入 " + incoming.length + " 条（新增 " + added + "，更新 " + updated + "）"
          : "已导入到当前页面，但浏览器本地存储不可用", !storageOk);
      } catch (_) {
        setSaved("导入失败：文件格式不正确", true);
      }
      els.importFile.value = "";
    };
    reader.onerror = function () {
      setSaved("导入失败：无法读取文件", true);
      els.importFile.value = "";
    };
    reader.readAsText(file);
  }

  function bindEvents() {
    els.fab.addEventListener("click", openDrawer);
    els.close.addEventListener("click", closeDrawer);
    els.backdrop.addEventListener("click", closeDrawer);

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && els.drawer && !els.drawer.hidden) {
        event.preventDefault();
        closeDrawer();
      }
    });

    els.filters.addEventListener("click", function (event) {
      const btn = event.target.closest("[data-filter]");
      if (!btn) return;
      state.filter = btn.getAttribute("data-filter") || "all";
      render();
    });
    els.openOnly.addEventListener("change", function () {
      state.openOnly = els.openOnly.checked;
      render();
    });
    els.allExhibits.addEventListener("change", function () {
      state.allExhibits = els.allExhibits.checked;
      render();
    });
    els.types.addEventListener("click", function (event) {
      const btn = event.target.closest("[data-type]");
      if (!btn) return;
      const type = btn.getAttribute("data-type");
      if (!TYPES[type]) return;
      state.type = type;
      updateForm();
    });
    els.form.addEventListener("submit", submitForm);
    els.cancelEdit.addEventListener("click", cancelEdit);
    els.textarea.addEventListener("input", function () {
      if (els.formHint && els.formHint.classList.contains("error")) setFormHint(TYPES[state.type] ? TYPES[state.type].hint : "");
    });

    els.list.addEventListener("click", handleListClick);
    els.list.addEventListener("submit", handleListSubmit);
    els.list.addEventListener("input", handleIssueInput);

    els.exportBtn.addEventListener("click", exportNotes);
    els.importBtn.addEventListener("click", function () { els.importFile.click(); });
    els.importFile.addEventListener("change", function () {
      importNotesFromFile(els.importFile.files && els.importFile.files[0]);
    });

    const frame = document.getElementById("demo-frame");
    if (frame) {
      frame.addEventListener("load", function () {
        refreshContext();
        if (els.drawer && !els.drawer.hidden) render();
        else render();
      });
    }
  }

  function init() {
    if (!data || !Array.isArray(data.items)) return;
    const slug = currentSlug();
    if (!slug || !data.items.some(function (item) { return item.slug === slug; })) return;
    if (!buildShell()) return;
    notes = loadNotes();
    ctx = readContext();
    bindEvents();
    render();
    setSaved(storageOk ? "已保存在浏览器本地" : "浏览器本地存储不可用，请及时导出", !storageOk);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
