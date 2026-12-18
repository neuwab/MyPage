/* 主题初始化与切换：在 <head> 中尽早加载，避免深色模式闪烁。 */
(function () {
  "use strict";

  var STORAGE_KEY = "algo-theme";
  var root = document.documentElement;

  function readStored() {
    try {
      var value = localStorage.getItem(STORAGE_KEY);
      return value === "light" || value === "dark" ? value : null;
    } catch (_) {
      return null;
    }
  }

  function systemTheme() {
    return window.matchMedia &&
      window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  }

  function currentTheme() {
    return root.dataset.theme || systemTheme();
  }

  function updateButtons(theme) {
    var buttons = document.querySelectorAll("[data-theme-toggle]");
    for (var i = 0; i < buttons.length; i++) {
      var button = buttons[i];
      var icon = button.querySelector(".theme-icon");
      var nextLabel = theme === "dark" ? "切换到浅色主题" : "切换到深色主题";
      if (icon) icon.textContent = theme === "dark" ? "☀" : "☾";
      button.setAttribute("aria-label", nextLabel);
      button.setAttribute("title", nextLabel);
    }
  }

  function applyTheme(theme, persist) {
    if (theme !== "light" && theme !== "dark") return;
    root.dataset.theme = theme;
    if (persist) {
      try {
        localStorage.setItem(STORAGE_KEY, theme);
      } catch (_) {
        /* 本地文件或隐私模式下不可写时忽略 */
      }
    }
    updateButtons(theme);
    document.dispatchEvent(
      new CustomEvent("algo-theme-change", { detail: { theme: theme } })
    );
  }

  function toggleTheme() {
    applyTheme(currentTheme() === "dark" ? "light" : "dark", true);
  }

  var stored = readStored();
  if (stored) root.dataset.theme = stored;

  window.AlgoTheme = {
    current: currentTheme,
    apply: applyTheme,
    toggle: toggleTheme
  };

  document.addEventListener("DOMContentLoaded", function () {
    updateButtons(currentTheme());
    var buttons = document.querySelectorAll("[data-theme-toggle]");
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].addEventListener("click", toggleTheme);
    }
  });
})();
