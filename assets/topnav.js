/* 少年游 · 顶部章节导航：滚动高亮 + 横向滚动跟随 */
(function () {
  "use strict";

  function init() {
    var nav = document.querySelector(".topnav");
    if (!nav) return;

    var links = Array.prototype.slice.call(nav.querySelectorAll('a[href^="#"]'));
    if (!links.length) return;

    var map = {};
    links.forEach(function (a) {
      var id = a.getAttribute("href").slice(1);
      var el = document.getElementById(id);
      if (el) map[id] = a;
    });
    var targets = Object.keys(map);

    var reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var currentId = null;

    function setActive(id) {
      if (id === currentId) return;
      currentId = id;
      links.forEach(function (a) {
        var on = a === map[id];
        a.classList.toggle("active", on);
        if (on) a.setAttribute("aria-current", "location");
        else a.removeAttribute("aria-current");
      });
      var active = map[id];
      if (active && nav.scrollWidth > nav.clientWidth) {
        var target = active.offsetLeft - nav.clientWidth / 2 + active.clientWidth / 2;
        if (nav.scrollTo) {
          nav.scrollTo({ left: Math.max(0, target), behavior: reducedMotion ? "auto" : "smooth" });
        } else {
          nav.scrollLeft = Math.max(0, target);
        }
      }
    }

    function updateFromScroll() {
      if (!targets.length) return;
      var probe = (window.scrollY || document.documentElement.scrollTop || 0) + window.innerHeight * 0.24;
      var current = targets[0];
      for (var i = 0; i < targets.length; i++) {
        var el = document.getElementById(targets[i]);
        if (!el) continue;
        var top = el.getBoundingClientRect().top + (window.scrollY || document.documentElement.scrollTop || 0);
        if (top <= probe) current = targets[i];
      }
      if (window.innerHeight + (window.scrollY || 0) >= document.documentElement.scrollHeight - 4) {
        current = targets[targets.length - 1];
      }
      setActive(current);
    }

    window.addEventListener("scroll", updateFromScroll, { passive: true });
    window.addEventListener("resize", updateFromScroll);

    // 点击时立即高亮，避免等待滚动观察器
    nav.addEventListener("click", function (event) {
      var a = event.target.closest('a[href^="#"]');
      if (!a) return;
      var id = a.getAttribute("href").slice(1);
      if (map[id]) setActive(id);
    });

    // 首次加载时按 URL hash 或当前滚动位置设置
    if (location.hash && map[location.hash.slice(1)]) {
      setActive(location.hash.slice(1));
    } else {
      updateFromScroll();
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
