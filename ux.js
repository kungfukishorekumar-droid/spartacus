/* ============================================================
   SPARTACUS — UX / INTERACTION ENGINE
   Loads last on every page. Powers the motion defined in ux.css.

     00  One clock for the scroll (window.SPScroll)
     01  Guards + helpers
     02  Button ripple (event-delegated)
     04  Card 3D tilt
     05  Scroll: progress bar, header state, back-to-top
     06  Reveal on scroll (+ watches injected content)
     07  Count-up stats
     08  Blog TOC scroll-spy
     09  Skip link + smooth anchors
     10  Next page fetched before the click

   Every effect is pointer/motion-aware: on touch devices and when the
   OS "reduce motion" setting is on, decorative effects never run.
   ============================================================ */
(function () {
  "use strict";

  /* ---------- 01 · GUARDS + HELPERS ---------- */
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };
  var bound = new WeakSet();

  /* ---------- 00 · ONE CLOCK FOR THE SCROLL ---------- */
  /* Everything that follows the scroll hangs on this one listener. The
     position is read once, at the start of the frame, and the page is measured
     only when its size changes. The rule for every painter: write styles, never
     ask the browser where something is. One such question in the middle of a
     frame makes it lay the whole page out again, and a few of those per frame
     are what made ordinary phones stutter. */
  var root = document.documentElement, asked = 0, lastT = 0, prevY = window.scrollY || 0;
  var SP = window.SPScroll = {
    y: prevY, v: 0, vw: innerWidth, vh: innerHeight, max: 1, range: 0, base: 17, touched: performance.now(), jobs: [], sized: [],
    wake: [],                                                    // called when somebody is back after a pause
    follow: function (fn) { SP.jobs.push(fn); ask(); },          // fn(now) runs once per frame while the page scrolls
    at: function () { return (SP.y = where()); },                // the position in this very frame, for loops of their own
    onsize: function (fn) { SP.sized.push(fn); },                // fn() runs after the page or the window changed size
    fast: function () { return Math.abs(SP.v) > 1.3 && performance.now() - lastT < 150; },   // flicking past, px per ms
    /* show an element that has arrived; at speed it is simply there, nobody waits for an animation */
    reveal: function (el) {
      if (SP.fast()) { el.classList.add("sp-now"); setTimeout(function () { el.classList.remove("sp-now"); }, 500); }
      el.classList.add("in");
    },
    /* did this change bring new page content, or only a ripple, a spark, a number counting up? */
    brings: function (list) {
      return list.some(function (m) {
        return Array.prototype.some.call(m.addedNodes, function (n) { return n.nodeType === 1 && !/^(SCRIPT|STYLE|LINK|CANVAS)$/.test(n.nodeName) && !/\b(rippl|sprk)\b/.test(n.getAttribute("class") || ""); });
      });
    }
  };
  /* Where the page is. Asking for scrollY makes the browser finish all its layout work on the spot, a second
     time in the same frame; its scroll timeline already holds the answer (in %) and costs nothing. */
  var glass = null; try { glass = new window.ScrollTimeline({ source: root }); } catch (_) {}
  function where() {
    var p = glass && glass.currentTime;
    return Math.max(0, p && p.unit === "percent" && SP.range > 1 ? p.value / 100 * SP.range : window.scrollY);
  }
  function frame(now) {
    asked = 0; SP.at(); var dt = now - lastT; lastT = now;
    SP.v = dt > 0 && dt < 200 ? (SP.y - prevY) / dt : 0; prevY = SP.y;
    for (var i = 0; i < SP.jobs.length; i++) SP.jobs[i](now);
  }
  function ask() { if (!asked) asked = requestAnimationFrame(frame); }
  addEventListener("scroll", ask, { passive: true });
  ["scroll", "pointermove", "touchstart", "keydown"].forEach(function (n) {
    addEventListener(n, function () { var was = SP.touched; SP.touched = performance.now(); if (SP.touched - was > 1000) SP.wake.forEach(function (f) { f(); }); }, { passive: true });
  });
  var sizeT;
  function measure() { SP.vw = innerWidth; SP.vh = innerHeight; SP.max = Math.max(1, root.scrollHeight - innerHeight); SP.range = root.scrollHeight - root.clientHeight; }
  function resized() { clearTimeout(sizeT); sizeT = setTimeout(function () { measure(); SP.sized.forEach(function (f) { f(); }); ask(); }, 120); }
  addEventListener("resize", resized, { passive: true });
  /* how many ms this browser takes per frame by itself, before any 3D runs (a phone or laptop
     saving battery may allow only 30 frames a second): the 3D scripts judge themselves against it */
  function learnPace() {
    var d = [], l = 0;
    requestAnimationFrame(function f(n) { if (l) d.push(n - l); l = n; if (d.length < 14) return requestAnimationFrame(f); d.sort(function (a, b) { return a - b; }); SP.base = Math.min(50, Math.max(7, d[2])); });   // the page is still busy loading: its better frames count
  }
  function watchSize() { measure(); if ("ResizeObserver" in window) new ResizeObserver(resized).observe(document.body); }

  /* ---------- 02 · BUTTON RIPPLE ---------- */
  /* Delegated, so buttons injected later (chrome, blog cards) work too. */
  if (!reduced) {
    document.addEventListener("pointerdown", function (e) {
      var btn = e.target.closest && e.target.closest(".btn, .blog-chip, .blog-subchip");
      if (!btn) return;
      var r = btn.getBoundingClientRect();
      var size = Math.max(r.width, r.height);
      var s = document.createElement("span");
      s.className = "rippl";
      s.style.width = s.style.height = size + "px";
      s.style.left = (e.clientX - r.left - size / 2) + "px";
      s.style.top = (e.clientY - r.top - size / 2) + "px";
      if (getComputedStyle(btn).position === "static") btn.style.position = "relative";
      btn.appendChild(s);
      setTimeout(function () { s.remove(); }, 640);
    }, { passive: true });
  }

  /* ---------- 04 · CARD 3D TILT ---------- */
  function tiltify(el) {
    if (bound.has(el)) return;
    bound.add(el);
    var max = 6; // degrees — subtle, never disorienting
    el.addEventListener("pointermove", function (e) {
      var r = el.getBoundingClientRect();
      var px = (e.clientX - r.left) / r.width - 0.5;
      var py = (e.clientY - r.top) / r.height - 0.5;
      el.classList.add("is-tilting");                  // ux.css: a short transition, so it does not trail the pointer
      el.style.transform = "perspective(900px) rotateX(" + (-py * max).toFixed(2) +
        "deg) rotateY(" + (px * max).toFixed(2) + "deg) translateY(-7px)";
    }, { passive: true });
    el.addEventListener("pointerleave", function () { el.classList.remove("is-tilting"); el.style.transform = ""; });
  }

  /* ---------- 05 · SCROLL UI ---------- */
  var bar = document.createElement("div"); bar.id = "sp-progress";
  var top = document.createElement("button");
  top.id = "sp-top"; top.type = "button";
  top.setAttribute("aria-label", "Back to top");
  top.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5 12l7-7 7 7"/></svg>';
  top.addEventListener("click", function () {
    window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
  });

  /* the bar follows the scroll in CSS where the browser can (ux.css); classes change only when they must */
  var cssBar = !!(window.CSS && CSS.supports && CSS.supports("animation-timeline: scroll()"));
  var hdr = null, lastY = SP.y, is = {};
  function flag(el, cls, on) { if (el && is[cls] !== on) { is[cls] = on; el.classList.toggle(cls, on); } }
  function onScroll() {
    var y = SP.y; hdr = hdr || $("header#top");
    if (!cssBar) bar.style.transform = "scaleX(" + Math.min(1, y / SP.max).toFixed(4) + ")";
    flag(hdr, "sp-scrolled", y > 20);
    // hide when scrolling down past the fold, reveal on any scroll up
    if (!reduced && Math.abs(y - lastY) > 1) flag(hdr, "sp-hide", y > lastY && y > 420);
    flag(top, "show", y > 640);
    lastY = y;
  }

  /* ---------- 06 · REVEAL ON SCROLL ---------- */
  var io = null;
  if ("IntersectionObserver" in window) {
    io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        SP.reveal(en.target);
        io.unobserve(en.target);
      });
    }, { rootMargin: "0px 0px 5% 0px" });              // starts as the element reaches the screen, not after it is inside
  }

  function scan() {
    // reveal targets
    $$("[data-anim]:not(.in), .reveal:not(.in)").forEach(function (el) {
      if (bound.has(el)) return;
      bound.add(el);
      if (reduced || !io) { el.classList.add("in"); return; }
      io.observe(el);
    });
    if (reduced || !fine) return;
    // pointer-driven effects — desktop only
    $$(".prog-card, .auth-card, .join-card, .fees-card").forEach(tiltify);
  }

  /* ---------- 07 · COUNT-UP STATS ---------- */
  function countUp(el) {
    var target = parseFloat(el.dataset.count);
    if (isNaN(target)) return;
    var suffix = el.dataset.suffix || "";
    if (reduced) { el.textContent = target + suffix; return; }
    var dur = 1400, t0 = performance.now();
    (function step(now) {
      var p = Math.min((now - t0) / dur, 1);
      var eased = 1 - Math.pow(1 - p, 3);           // ease-out cubic
      el.textContent = Math.round(target * eased) + suffix;
      if (p < 1) requestAnimationFrame(step);
    })(t0);
  }
  function watchCounters() {
    var els = $$("[data-count]");
    if (!els.length || !("IntersectionObserver" in window)) { els.forEach(countUp); return; }
    var cio = new IntersectionObserver(function (es) {
      es.forEach(function (en) {
        if (!en.isIntersecting) return;
        countUp(en.target); cio.unobserve(en.target);
      });
    }, { threshold: 0.5 });
    els.forEach(function (el) { cio.observe(el); });
  }

  /* ---------- 08 · BLOG TOC SCROLL-SPY ---------- */
  function tocSpy() {
    var links = $$(".toc a");
    if (!links.length) return;
    var map = links.map(function (a) {
      return { a: a, el: document.getElementById(decodeURIComponent(a.hash.slice(1))) };
    }).filter(function (x) { return x.el; });
    if (!map.length) return;
    var now = null;                                    // headings' positions are kept, not asked for on every frame
    function place() { map.forEach(function (m) { m.y = m.el.getBoundingClientRect().top + window.scrollY; }); }
    place(); SP.onsize(place);
    SP.follow(function () {
      var y = SP.y + 140, cur = map[0];
      map.forEach(function (m) { if (m.y <= y) cur = m; });
      if (cur === now) return; now = cur;
      links.forEach(function (a) { a.classList.toggle("toc-on", a === cur.a); });
    });
  }

  /* ---------- 09 · SKIP LINK ---------- */
  function skipLink() {
    if ($(".sp-skip")) return;
    var main = $("main") || $("section");
    if (!main) return;
    if (!main.id) main.id = "sp-main";
    var a = document.createElement("a");
    a.className = "sp-skip"; a.href = "#" + main.id; a.textContent = "Skip to content";
    document.body.insertAdjacentElement("afterbegin", a);
  }

  /* ---------- 10 · THE NEXT PAGE, FETCHED EARLY ---------- */
  /* The menu's pages are small, so they are fetched once this page is quiet;
     any other link of this site the moment a pointer rests on it or a finger
     touches it. The click then has nothing to wait for. Only the page itself is
     fetched: none of its scripts run, so no visit is counted. Not on slow or
     data-saving connections. */
  function quickLinks() {
    var c = navigator.connection;
    if (c && (c.saveData || /2g/.test(c.effectiveType || ""))) return;
    var here = location.pathname.split("/").pop() || "index.html";
    if (window.HTMLScriptElement && HTMLScriptElement.supports && HTMLScriptElement.supports("speculationrules")) {
      var menu = $$(".nav-links a").map(function (a) { return a.getAttribute("href"); })
        .filter(function (h) { return h && !/^https?:|^#/.test(h) && h !== here && h !== "/"; });
      var rules = { prefetch: [{ where: { and: [{ href_matches: "/*" }, { not: { selector_matches: "[target=_blank],.js-wa" } }] }, eagerness: "moderate" }] };
      if (menu.length) rules.prefetch.unshift({ urls: menu, eagerness: "immediate" });
      var s = document.createElement("script"); s.type = "speculationrules"; s.textContent = JSON.stringify(rules);
      document.head.appendChild(s); return;
    }
    var got = {};                                      // Safari, Firefox: a plain early request lands in the browser's cache
    function early(e) {
      var a = e.target.closest && e.target.closest("a[href]");
      if (!a || a.origin !== location.origin || a.target === "_blank" || a.classList.contains("js-wa") || a.pathname === location.pathname || got[a.pathname]) return;
      got[a.pathname] = 1; try { fetch(a.href, { credentials: "same-origin", priority: "low" })["catch"](function () {}); } catch (_) {}
    }
    document.addEventListener("pointerover", early, { passive: true });
    document.addEventListener("touchstart", early, { passive: true });
  }

  /* ---------- INIT ---------- */
  function init() {
    document.body.appendChild(bar);
    document.body.appendChild(top);
    skipLink();
    scan();
    watchCounters();
    tocSpy();
    watchSize();
    SP.follow(onScroll);
    learnPace();
    if (document.readyState === "complete") setTimeout(quickLinks, 600); else addEventListener("load", function () { setTimeout(quickLinks, 600); });

    // Chrome/blog content is injected by app.js and blog.js — re-scan when
    // the DOM changes so late elements still animate. Debounced.
    if ("MutationObserver" in window) {
      var t;
      new MutationObserver(function (list) {
        if (!SP.brings(list)) return;
        clearTimeout(t);
        t = setTimeout(function () { scan(); skipLink(); }, 120);
      }).observe(document.body, { childList: true, subtree: true });
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
