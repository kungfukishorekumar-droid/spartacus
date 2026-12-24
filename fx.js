/* ============================================================
   SPARTACUS — FX ENGINE
   Loads after ux.js. Powers fx.css.

     A  Guards + shared helpers
     C  Sparkle burst on click
     D  Auto-tagging (no HTML edits needed)
     E  Heading animation (word reveal)
     F  Cursor spotlight on cards
     H  Reveal observer for fx elements
     I  3D photo stage (lean, floating badges, arena ring) — home + about
     I2 Page-header depth planes + arena ring (opt-in: data-fx="stage")
     J  Kinetic marquee (answers scroll speed + direction)
     K  3D buttons (tilt toward pointer, moving highlight)
     L  Belt-rank scroll progress
     M  Nav magic line · O  Footer wordmark ink fill

   Design notes:
   - Everything is transform/opacity only, so it stays on the GPU.
   - Scroll-linked work hangs on the one clock in ux.js (SPScroll) and never
     measures the page. The gold dust is drawn by belt3d.js with the belt.
   - Word-splitting is skipped on headings containing markup (e.g.
     .gold-text) so the gradient-clipped text is never broken.
   ============================================================ */
(function () {
  "use strict";

  /* Page transitions (styles.css) are skipped by the browser when a tab is
     hidden or navigates mid-transition; unobserved, that surfaces as an
     "Uncaught (in promise) AbortError" in the console. It's harmless, so
     observe the promises and let it pass silently. */
  addEventListener("pagereveal", function (e) {
    var vt = e.viewTransition;
    if (vt) { vt.ready["catch"](function () {}); vt.finished["catch"](function () {}); }
  });

  /* ---------- A · GUARDS + HELPERS ---------- */
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };

  var SP = window.SPScroll;           // ux.js: one clock for everything that follows the scroll
  if (!SP) return;

  /* ---------- C · SPARKLE BURST ---------- */
  function sparkles() {
    if (reduced) return;
    document.addEventListener("pointerdown", function (e) {
      var t = e.target.closest && e.target.closest(".btn, .blog-chip, .wa-float");
      if (!t) return;
      var n = 10;
      for (var i = 0; i < n; i++) {
        var s = document.createElement("span");
        s.className = "sprk";
        var ang = (Math.PI * 2 * i) / n + Math.random() * 0.5;
        var dist = 26 + Math.random() * 40;
        s.style.left = e.clientX + "px";
        s.style.top = e.clientY + "px";
        s.style.setProperty("--dx", Math.cos(ang) * dist + "px");
        s.style.setProperty("--dy", Math.sin(ang) * dist + "px");
        s.style.setProperty("--sd", (0.55 + Math.random() * 0.4) + "s");
        document.body.appendChild(s);
        setTimeout(function (el) { return function () { el.remove(); }; }(s), 1000);
      }
    }, { passive: true });
  }

  /* ---------- D · AUTO-TAGGING ---------- */
  /* Adds the fx hooks to existing markup so no HTML file needs editing,
     and late-injected content (chrome, blog cards) is picked up too. */
  function tag() {
    $$("section").forEach(function (el) { el.classList.add("fx-sec"); });
    if (fine) $$(".card,.prog-card,.blog-card,.auth-card,.join-card,.fees-card,.review")
      .forEach(function (el) { el.classList.add("fx-spot"); });
    $$(".section-title,.page-title,.hero-copy h1").forEach(function (el) {
      if (el.hasAttribute("data-nosplit")) return;   // runs its own reveal (home.css)
      splitWords(el);
    });
    $$(".prog-card img,.g-item img").forEach(function (el) { el.classList.add("fx-wipe"); });
    /* staggered groups: each child gets its index for the CSS delay */
    [["#method .grid", "fx-steps"], ["#benefitGrid", "fx-strike"]].forEach(function (g) {
      $$(g[0]).forEach(function (el) {
        if (!el.children.length) return;           // benefitGrid is filled by app.js
        el.classList.add(g[1]);
        Array.prototype.forEach.call(el.children, function (c, i) { c.style.setProperty("--i", i); });
      });
    });
    $$("#coach .hl-row").forEach(function (el) {
      el.classList.add("fx-strike");
      Array.prototype.forEach.call(el.children, function (c, i) { c.style.setProperty("--i", i); });
    });
    /* program cards swing in one by one as each reaches the viewport;
       --c staggers the cards of one row on wide screens */
    $$("#programGrid > .prog-card").forEach(function (el, i) {
      el.classList.add("fx-deal"); el.style.setProperty("--c", i % 3);
    });
    $$(".fees-card,.final-cta").forEach(function (el) {     // not .form-card: the booking form stays instantly visible
      el.classList.add("fx-rise");
      if (el.parentElement) el.parentElement.classList.add("fx-rise-host");
    });
    /* other card grids deal in the same way as the program cards */
    $$(".gallery-grid > .tile,.qa-grid > *").forEach(function (el, i) {
      if (el.classList.contains("fx-deal")) return;
      el.classList.add("fx-deal"); el.style.setProperty("--c", i % 3);
      if (el.parentElement) el.parentElement.classList.add("fx-rise-host");
    });
    $$(".parent-points").forEach(function (el) {
      el.classList.add("fx-strike");
      Array.prototype.forEach.call(el.children, function (c, i) { c.style.setProperty("--i", i); });
    });
    $$(".auth-card .icon-tile").forEach(function (el, i) {
      el.classList.add("fx-medal"); el.style.setProperty("--i", i % 3);
    });
    observe();
  }

  /* ---------- E · HEADING WORD REVEAL ---------- */
  /* Splits plain text into per-word units, but treats any child ELEMENT
     (e.g. <span class="gold-text">) as ONE unit and moves it across intact —
     splitting inside it would break its background-clip:text gradient. */
  function splitWords(el) {
    if (reduced) return;
    /* Guard on the RESULT, not a flag: app.js's content engine rewrites
       these headings from content.json after we run, wiping the split. A
       flag would block re-applying; checking for .w children lets the
       MutationObserver rebuild it, and no-ops once it's there. */
    if (el.querySelector(".w")) return;

    var units = [];                                  // each = a Node to wrap
    Array.prototype.forEach.call(el.childNodes, function (n) {
      if (n.nodeType === 3) {                        // text → one unit per word
        n.textContent.split(/\s+/).forEach(function (w) {
          if (w) units.push(document.createTextNode(w));
        });
      } else if (n.nodeType === 1) {
        units.push(n.cloneNode(true));               // element → keep whole
      }
    });
    if (units.length < 2 || units.length > 16) return;

    var frag = document.createDocumentFragment();
    units.forEach(function (node, i) {
      var w = document.createElement("span");
      w.className = "w"; w.style.setProperty("--i", i);
      var inner = document.createElement("i");
      inner.appendChild(node);
      w.appendChild(inner);
      frag.appendChild(w);
      frag.appendChild(document.createTextNode(" "));
    });
    el.innerHTML = "";
    el.appendChild(frag);
    el.classList.add("fx-words");
  }

  /* ---------- F · CURSOR SPOTLIGHT ---------- */
  function spotlight() {
    if (!fine || reduced) return;
    document.addEventListener("pointermove", function (e) {
      var c = e.target.closest && e.target.closest(".fx-spot");
      if (!c) return;
      var r = c.getBoundingClientRect();
      c.style.setProperty("--mx", ((e.clientX - r.left) / r.width * 100).toFixed(1) + "%");
      c.style.setProperty("--my", ((e.clientY - r.top) / r.height * 100).toFixed(1) + "%");
    }, { passive: true });
  }

  /* ---------- H · REVEAL OBSERVER ---------- */
  var io = null;
  function observe() {
    var targets = $$(".fx-sec:not(.in),.fx-words:not(.in),.fx-wipe:not(.in)," +
                     ".fx-steps:not(.in),.fx-strike:not(.in),.fx-medal:not(.in),.fx-deal:not(.in),.fx-rise:not(.in)");
    if (reduced || !("IntersectionObserver" in window)) {
      targets.forEach(function (el) { el.classList.add("in"); });
      return;
    }
    if (!io) {
      io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (!en.isIntersecting) return;
          SP.reveal(en.target);
          io.unobserve(en.target);
        });
      }, { rootMargin: "0px 0px 4% 0px" });
    }
    targets.forEach(function (el) { io.observe(el); });   // re-observing is a no-op
  }

  /* ---------- I · HERO 3D STAGE ---------- */
  /* The coach portrait becomes a small 3D set: it leans toward the pointer,
     three credential badges float in front of it at different depths (so
     they slide past each other as it turns), and a gold arena ring turns
     beneath it. The badge text is read from the hero's own trust row, so it
     can never drift from the verified credentials on the page. Everything
     is added after the portrait has painted, and is absolutely positioned,
     so neither LCP nor layout is touched. */
  function heroStage() {
    // [photo block, where its credential text lives]
    stage(document.querySelector(".hero-portrait"), ".hero-trust span");
    stage(document.querySelector("#coach .split-media"), "#coach .hl-row span");
  }
  function stage(el, credSel) {
    if (!el || !el.querySelector("picture") || el.querySelector(".fx-badges")) return;
    el.classList.add("fx-stage");

    var ring = document.createElement("div");
    ring.className = "fx-arena"; ring.setAttribute("aria-hidden", "true");
    el.appendChild(ring);

    var creds = $$(credSel).slice(0, 3).map(function (s) { return s.textContent.trim(); });
    if (creds.length) {
      var box = document.createElement("div");
      box.className = "fx-badges"; box.setAttribute("aria-hidden", "true");
      creds.forEach(function (t, i) {
        var b = document.createElement("span");
        b.className = "fx-badge fx-badge-" + (i + 1);
        b.textContent = t;
        box.appendChild(b);
      });
      el.appendChild(box);
    }

    if ("IntersectionObserver" in window) new IntersectionObserver(function (en) { el.classList.toggle("off", !en[en.length - 1].isIntersecting); }).observe(el);
    if (!fine || reduced) return;
    var area = el.closest("section") || el;
    follow(area, function (nx, ny) {
      el.style.setProperty("--rx", (-ny * 9).toFixed(2) + "deg");          // max ~5°
      el.style.setProperty("--ry", (nx * 11).toFixed(2) + "deg");
    }, el);
  }

  /* Eased pointer-follow shared by the stages and the page-header depth.
     Reports the pointer as -0.5…0.5 relative to `ref`'s centre (scaled by
     the viewport), and eases back to 0 when the pointer leaves `area`. */
  function follow(area, apply, ref) {
    var x = 0, y = 0, tx = 0, ty = 0, raf = null, last = 0;
    function step(now) {
      var k = 1 - Math.exp(-Math.min(50, now - last || 16) / 70); last = now;   // same pace at any frame rate
      x += (tx - x) * k; y += (ty - y) * k;
      apply(x, y);
      raf = (Math.abs(tx - x) + Math.abs(ty - y) > 0.002) ? requestAnimationFrame(step) : null;
    }
    function aim(a, b) { tx = a; ty = b; if (!raf) { last = performance.now(); raf = requestAnimationFrame(step); } }
    area.addEventListener("pointermove", function (e) {
      var r = (ref || area).getBoundingClientRect();
      aim((e.clientX - (r.left + r.width / 2)) / innerWidth,
          (e.clientY - (r.top + r.height / 2)) / innerHeight);
    }, { passive: true });
    area.addEventListener("pointerleave", function () { aim(0, 0); });
  }

  /* ---------- I2 · PAGE-HEADER DEPTH (pages that opt in) ---------- */
  /* <section class="page-hero" data-fx="stage">: the arena ring turns
     behind the title, and eyebrow / title / subtitle sit on separate depth
     planes that drift by different amounts with the pointer. */
  function pageStage() {
    var ph = document.querySelector('.page-hero[data-fx="stage"]');
    if (!ph || ph.classList.contains("fx-depth")) return;
    ph.classList.add("fx-depth");
    var ring = document.createElement("div");
    ring.className = "fx-arena"; ring.setAttribute("aria-hidden", "true");
    ph.insertBefore(ring, ph.firstChild);
    if (!fine || reduced) return;
    follow(ph, function (nx, ny) {
      ph.style.setProperty("--dx", nx.toFixed(3));
      ph.style.setProperty("--dy", ny.toFixed(3));
    });
  }

  /* ---------- K · 3D BUTTONS ---------- */
  /* Tilts each button toward the pointer and moves its highlight (fx.css
     §25 turns those into a transform + a radial gloss). Buttons are bound
     the first time the pointer reaches them, so buttons injected later
     (header, drawer, blog) are covered without scanning the page. */
  function buttons3d() {
    if (!fine || reduced) return;
    var seen = new WeakSet(), props = ["--btx", "--bty", "--bx", "--by"];
    document.addEventListener("pointerover", function (e) {
      var b = e.target.closest && e.target.closest(".btn:not(.burger)");
      if (!b || seen.has(b)) return;
      seen.add(b);
      b.addEventListener("pointermove", function (ev) {
        var r = b.getBoundingClientRect();
        var x = (ev.clientX - r.left) / r.width, y = (ev.clientY - r.top) / r.height;
        b.style.setProperty("--bty", ((x - 0.5) * 14).toFixed(1) + "deg");
        b.style.setProperty("--btx", ((0.5 - y) * 18).toFixed(1) + "deg");
        b.style.setProperty("--bx", (x * 100).toFixed(0) + "%");
        b.style.setProperty("--by", (y * 100).toFixed(0) + "%");
      }, { passive: true });
      b.addEventListener("pointerleave", function () {
        props.forEach(function (p) { b.style.removeProperty(p); });
      });
    }, { passive: true });
  }

  /* ---------- J · KINETIC MARQUEE ---------- */
  /* The disciplines strip answers the scroll: faster when the page moves
     fast, and backwards while you scroll up. The browser runs the strip by
     itself; it is only told a new speed when that speed has really changed,
     and only while the strip is on screen. */
  function kineticMarquee() {
    var m = document.querySelector(".marquee");
    if (reduced || !m || !m.getAnimations || !("IntersectionObserver" in window)) return;
    var run = null, told = 1, seen = false, back = 0;
    function tell(r) {
      run = run || m.getAnimations()[0]; if (!run || Math.abs(r - told) < 0.6) return;
      told = r; run.updatePlaybackRate(r);
    }
    new IntersectionObserver(function (en) {
      seen = en[en.length - 1].isIntersecting;
      if (run) { if (seen) run.play(); else run.pause(); }
    }).observe(m);
    SP.follow(function () {
      if (!seen) return;
      tell((SP.v < 0 ? -1 : 1) * (1 + Math.min(4, Math.round(Math.abs(SP.v) * 1.4))));
      clearTimeout(back); back = setTimeout(function () { told = 9; tell(1); }, 260);   // the page has stopped: resting speed
    });
  }

  /* ---------- L · BELT-RANK PROGRESS ---------- */
  /* The scroll-progress bar (ux.js #sp-progress) wears the belt the reader
     has earned: white at the top of the page, black belt at the end. */
  function beltProgress() {
    var ranks = ["white", "yellow", "orange", "green", "blue", "brown", "black"];
    var bar = null, last = -1;
    SP.follow(function () {
      bar = bar || document.getElementById("sp-progress");
      if (!bar) return;
      var r = Math.max(0, Math.min(ranks.length - 1, Math.floor(SP.y / SP.max * ranks.length)));
      if (r !== last) { last = r; bar.setAttribute("data-belt", ranks[r]); }
    });
  }

  /* ---------- M · NAV MAGIC LINE ---------- */
  /* One gold line under the desktop nav glides to whichever link the pointer
     is on, and settles back under the current page's link. */
  function navLine() {
    var nav = document.querySelector(".nav-links");
    if (!nav || nav.querySelector(".nav-line")) return;
    var line = document.createElement("span");
    line.className = "nav-line"; line.setAttribute("aria-hidden", "true");
    nav.appendChild(line);
    function to(a) {
      if (!a) { line.style.setProperty("--o", 0); return; }
      line.style.setProperty("--x", a.offsetLeft + "px");
      line.style.setProperty("--w", a.offsetWidth + "px");
      line.style.setProperty("--o", 1);
    }
    var home = function () { to(nav.querySelector("a.active")); };
    $$("a", nav).forEach(function (a) {
      a.addEventListener("mouseenter", function () { to(a); });
      a.addEventListener("focus", function () { to(a); });
    });
    nav.addEventListener("mouseleave", home);
    SP.onsize(home);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(home);
    home();
  }

  /* ---------- O · FOOTER WORDMARK ---------- */
  /* "We Born to Win" fills with gold-to-red ink when the footer arrives. */
  function footerWord() {
    var w = document.querySelector(".ft-word");
    if (!w) return;
    if (reduced || !("IntersectionObserver" in window)) { w.classList.add("in"); return; }
    var io2 = new IntersectionObserver(function (en) {
      if (en[0].isIntersecting) { w.classList.add("in"); io2.disconnect(); }
    }, { threshold: 0.5 });
    io2.observe(w);
  }

  /* ---------- SAFETY NET ---------- */
  /* Word-reveal starts at opacity:0 and waits for IntersectionObserver.
     If IO is throttled, blocked, or never fires, a headline would stay
     invisible — unacceptable for the hero. So anything already at or above
     the fold is forced visible shortly after load; below-fold items keep
     their scroll animation. */
  function safetyNet() {
    setTimeout(function () {
      $$(".fx-words:not(.in),.fx-shine:not(.in),.fx-wipe:not(.in),.fx-steps:not(.in),.fx-strike:not(.in),.fx-medal:not(.in),.fx-deal:not(.in),.fx-rise:not(.in)").forEach(function (el) {
        if (el.getBoundingClientRect().top < innerHeight) el.classList.add("in");
      });
    }, 1600);
  }

  /* ---------- INIT ---------- */
  function init() {
    sparkles();
    tag();
    spotlight();
    heroStage();
    pageStage();
    kineticMarquee();
    buttons3d();
    beltProgress();
    navLine();
    footerWord();
    safetyNet();
    if ("MutationObserver" in window) {
      var t;
      new MutationObserver(function (list) {
        if (!SP.brings(list)) return;
        clearTimeout(t);
        t = setTimeout(function () { tag(); safetyNet(); }, 150);   // re-tag injected/rewritten content
      }).observe(document.body, { childList: true, subtree: true });
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
