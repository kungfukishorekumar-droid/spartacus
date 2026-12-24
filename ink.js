/* ============================================================
   SPARTACUS — "INK & IRON" MOTION (every main-site page)
   Pairs with ink.css + home.css. Deferred. Each feature checks that its
   elements exist, so pages only run what they contain.

     A  Disciplines rail — pinned horizontal scroll on wide screens,
        3D carousel tilt on every screen
     B  Word wall — words light up as the reader reaches them
     C  Training method — big numeral follows the step in view
     D  Staggered reveals ([data-stagger])
     (the drift of the 武 glyph and the outline type is CSS: ink.css)
     F  Ink brush strokes under the gold phrase of each heading

   Positions are measured once, when the page is laid out, never during a
   scroll; what can run without this script on each frame (the rail, its
   cards) is handed to the browser as a scroll-driven animation. Reduced motion: nothing moves; every
   word is lit, every step shown, the rail is a plain swipe row.
   ============================================================ */
(function () {
  "use strict";
  if (!document.body.classList.contains("ink")) return;

  var reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };
  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  var SP = window.SPScroll;                        // ux.js: one clock for everything that follows the scroll
  if (!SP) { $$("[data-stagger]").forEach(function (g) { g.classList.add("in"); }); return; }

  /* ---------- A · DISCIPLINES RAIL ---------- */
  var arts = $(".hx-arts"), track = arts && $(".hx-arts-track", arts);
  if (arts && track) {
    var cards = $$(".hx-art", track), meter = $(".hx-arts-meter i", arts);
    var wide = matchMedia("(min-width: 1000px) and (hover: hover) and (pointer: fine)");
    var auto = "ViewTimeline" in window && "ScrollTimeline" in window && !reduced;   // the browser can run it by itself
    var pinned = false, dist = 0, topY = 0, travel = 1, mids = [], runs = [];

    // 3D carousel: t = how far a card stands from the middle (-1 left … 1 right); it turns away as it leaves
    function pose(t) { t = clamp(t, -1, 1); return "rotateY(" + (t * -16).toFixed(2) + "deg) scale(" + (1 - Math.abs(t) * 0.07).toFixed(3) + ")"; }

    function layout() {
      runs.forEach(function (a) { a.cancel(); }); runs = [];
      pinned = wide.matches && !reduced;
      arts.classList.toggle("is-pinned", pinned);
      track.style.transform = ""; cards.forEach(function (c) { c.style.transform = "none"; });
      dist = Math.max(0, track.scrollWidth - track.clientWidth);
      if (pinned) arts.style.setProperty("--dist", dist + "px");
      var x0 = track.scrollLeft, box = arts.getBoundingClientRect(), reach = innerWidth * 0.75;
      topY = box.top + window.scrollY; travel = Math.max(1, box.height - innerHeight);
      mids = cards.map(function (c) { var b = c.getBoundingClientRect(); return (b.left + b.width / 2 + x0 - innerWidth / 2) / reach; });
      cards.forEach(function (c) { c.style.transform = ""; });
      if (reduced) return;
      if (!auto) return paint(pinned ? SP.y : x0);
      var along = pinned
        ? { timeline: new ViewTimeline({ subject: arts, axis: "block" }), rangeStart: "contain 0%", rangeEnd: "contain 100%", fill: "both" }
        : { timeline: new ScrollTimeline({ source: track, axis: "inline" }), fill: "both" };
      if (pinned) runs.push(track.animate({ transform: ["translate3d(0,0,0)", "translate3d(" + -dist + "px,0,0)"] }, along));
      if (meter) runs.push(meter.animate({ transform: ["scaleX(0)", "scaleX(1)"] }, along));
      cards.forEach(function (c, i) {
        var a = mids[i], b = a - dist / reach, keys = [0, 1];
        [-1, 0, 1].forEach(function (t) { var p = (a - t) / (a - b); if (p > 0 && p < 1) keys.push(p); });   // the corners of its path
        keys.sort(function (p, q) { return p - q; });
        runs.push(c.animate(keys.map(function (p) { return { offset: p, transform: pose(a + (b - a) * p) }; }), along));
      });
    }

    // browsers without scroll-driven animations: the same poses, from the same measurements
    function paint(at) {
      var p = pinned ? clamp((at - topY) / travel, 0, 1) : dist ? at / dist : 0;
      if (pinned) track.style.transform = "translate3d(" + (-p * dist).toFixed(1) + "px,0,0)";
      if (meter) meter.style.transform = "scaleX(" + p.toFixed(3) + ")";
      cards.forEach(function (c, i) { c.style.transform = pose(mids[i] - p * dist / (SP.vw * 0.75)); });
    }

    // keyboard: tabbing to an off-screen card scrolls the page so it slides in
    track.addEventListener("focusin", function (e) {
      if (!pinned) return;
      var card = e.target.closest(".hx-art"); if (!card) return;
      var idx = cards.indexOf(card), p = cards.length > 1 ? idx / (cards.length - 1) : 0;
      scrollTo({ top: topY + p * travel, behavior: reduced ? "auto" : "smooth" });
    });

    layout();
    var was = "";
    SP.onsize(function () {                        // laid out again only when something it depends on moved
      var b = arts.getBoundingClientRect(), now = [innerWidth, innerHeight, Math.round(b.top + window.scrollY), Math.round(b.height)].join();
      if (now !== was) { layout(); b = arts.getBoundingClientRect(); was = [innerWidth, innerHeight, Math.round(b.top + window.scrollY), Math.round(b.height)].join(); }
    });
    if (wide.addEventListener) wide.addEventListener("change", layout);
    if (!auto && !reduced) {
      SP.follow(function () { if (pinned && SP.y > topY - SP.vh && SP.y < topY + travel + SP.vh) paint(SP.y); });
      track.addEventListener("scroll", function () { if (!pinned) paint(track.scrollLeft); }, { passive: true });
    }
  }

  /* ---------- B · WORD WALL ---------- */
  var wall = $(".hx-wall");
  if (wall && !reduced) {
    var words = $$(".hx-w", wall), tops = [], lit = 0;
    wall.classList.add("is-live");
    var place = function () { var y = window.scrollY; tops = words.map(function (w) { return w.getBoundingClientRect().top + y; }); };
    place(); SP.onsize(place);
    SP.follow(function () {
      var line = SP.y + SP.vh * 0.72;              // a word lights once it rises above this line
      while (lit < words.length && tops[lit] < line) words[lit++].classList.add("lit");
      while (lit > 0 && tops[lit - 1] >= line) words[--lit].classList.remove("lit");
    });
  }

  /* ---------- C · TRAINING METHOD ---------- */
  var steps = $$(".hx-step"), digit = $(".hx-bignum-d"), rail = $(".hx-method-rail");
  if (steps.length) {
    var current = 0;
    function setStep(n) {
      if (n === current) return;
      current = n;
      steps.forEach(function (s, i) { s.classList.toggle("on", i + 1 === n); });
      if (digit) {
        digit.textContent = n;
        digit.classList.remove("flip"); void digit.offsetWidth; digit.classList.add("flip");
      }
      if (rail) rail.style.setProperty("--mp", (n / steps.length).toFixed(3));
    }
    setStep(1);
    if ("IntersectionObserver" in window && !reduced) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (en.isIntersecting) setStep(parseInt(en.target.getAttribute("data-step"), 10) || 1);
        });
      }, { rootMargin: "-45% 0px -45% 0px" });     // the step crossing the middle band wins
      steps.forEach(function (s) { io.observe(s); });
    } else {
      steps.forEach(function (s) { s.classList.add("on"); });
    }
  }

  /* ---------- D · STAGGERED REVEALS ---------- */
  var groups = $$("[data-stagger]");
  groups.forEach(function (g) {
    Array.prototype.forEach.call(g.children, function (c, i) {
      if (!c.style.getPropertyValue("--i")) c.style.setProperty("--i", i);
    });
  });
  if ("IntersectionObserver" in window && !reduced) {
    var gio = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { if (en.isIntersecting) { SP.reveal(en.target); gio.unobserve(en.target); } });
    }, { rootMargin: "0px 0px 4% 0px" });
    groups.forEach(function (g) { gio.observe(g); });
    // never leave a group hidden if the observer is throttled or skipped
    setTimeout(function () {
      groups.forEach(function (g) { if (g.getBoundingClientRect().top < innerHeight) g.classList.add("in"); });
    }, 2500);
  } else {
    groups.forEach(function (g) { g.classList.add("in"); });
  }

  /* ---------- F · INK BRUSH STROKES ---------- */
  /* A red brush stroke paints itself under the gold phrase of each heading
     as it arrives. Measured against the phrase's LAST line box, so a phrase
     that wraps gets its stroke under the line where it ends — not stretched
     across the whole heading. */
  var BRUSH = '<svg class="ink-brush" viewBox="0 0 300 30" preserveAspectRatio="none" aria-hidden="true" focusable="false">' +
    '<path d="M4 18C40 9 92 6 150 8S252 10 297 5L295 13C262 18 214 20 156 20C100 20 54 23 9 27Q1 25 4 18Z"/>' +
    '<path class="b2" d="M22 21C80 17 170 15 282 12L281 15C170 19 82 21 24 24Z"/></svg>';
  var heads = $$(".hx-h2, .ink-h1, .hx-title").filter(function (h) { return h.querySelector(".gold-text"); });
  function placeBrushes(list) {
    list.forEach(function (h) {
      if (h.__brush) return;
      h.insertAdjacentHTML("beforeend", BRUSH);
      h.__brush = h.lastElementChild; h.classList.add("has-brush");
    });
    // measure every heading first, then write: mixed, each one would lay the page out again
    var set = list.map(function (h) {
      var g = h.querySelector(".gold-text"), rs = g ? g.getClientRects() : []; if (!rs.length) return null;
      var last = rs[rs.length - 1], hb = h.getBoundingClientRect(), ht = last.height * 0.34;
      // the phrase is an inline-block in page titles, so its box is as wide as
      // its longest line: take the ends from the text of the last line itself
      var rg = document.createRange(), L = Infinity, R = -Infinity, low = -Infinity; rg.selectNodeContents(g);
      var tr = Array.prototype.filter.call(rg.getClientRects(), function (r) { return r.width > 1; });
      tr.forEach(function (r) { low = Math.max(low, r.bottom); });
      tr.forEach(function (r) { if (r.bottom > low - 6) { L = Math.min(L, r.left); R = Math.max(R, r.right); } });
      if (R < L) { L = last.left; R = last.right; }
      ht = Math.min(ht, parseFloat(getComputedStyle(g).fontSize) * 0.34);
      return "left:" + (L - hb.left - 6) + "px;top:" + (last.bottom - hb.top - ht * 0.92) + "px;width:" + (R - L + 12) + "px;height:" + ht + "px";
    });
    list.forEach(function (h, i) { if (set[i]) h.__brush.style.cssText = set[i]; });
  }
  function atRest(h, fn) {
    var run = h.getAnimations ? h.getAnimations({ subtree: true }).filter(function (a) { return a.animationName === "hxRise" && a.playState !== "finished"; }) : [];
    if (!run.length) return fn();
    Promise.all(run.map(function (a) { return a.finished; })).then(fn, fn);
  }
  if (heads.length) {
    var all = function () { placeBrushes(heads); };
    all();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(all);
    SP.onsize(all);
    if ("IntersectionObserver" in window && !reduced) {
      var bio = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (!en.isIntersecting) return;
          bio.unobserve(en.target);
          // measure once the lines have finished rising: mid-animation they sit
          // a full line lower, which painted the stroke across the text below
          atRest(en.target, function () { placeBrushes([en.target]); if (SP.fast()) en.target.__brush.classList.add("sp-now"); en.target.__brush.classList.add("drawn"); });
        });
      }, { threshold: 0.6 });
      heads.forEach(function (h) { bio.observe(h); });
    } else {
      heads.forEach(function (h) { h.__brush.classList.add("drawn"); });
    }
  }
})();
