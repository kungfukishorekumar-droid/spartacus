/* ============================================================
   SPARTACUS — THE BELT
   One martial-arts belt runs down the whole page in 3D: white at the
   top, black at the bottom. Behind it moves the cape from the logo: red
   and royal blue silk, sewn together on the diagonal with gold cord.
   Styles: belt3d.css. No library, no model files, no image files.

     A  Guards            E  Shaders (cape, belt, shadow, dust)
     B  Ranks             F  Renderer
     C  Words             G  Frame loop, input, start
     D  Route

   How it works
   - The canvas hangs in the page and scrolls with it, a little taller than
     the screen. The browser moves belt, cape and words as one piece, so they
     cannot slip or stutter against each other, whatever the script is doing.
     When an edge comes near, the canvas moves on and draws the next stretch.
   - In between only the waving is redrawn, about 30 times a second.
     Fast computers also let near and far parts drift apart in depth.
   - Once per layout it reads where the words are and plans a route round them
     (C, D). Where it still has to pass behind text, a soft "quiet map" of the
     whole page lets it sink into the cape, so every page stays readable.
     Nothing on the page is measured while it scrolls.
   - body[data-belt] / body[data-belt-m] (phones) set the route through the
     first screen by hand, so each page opens with its own composition.
   - Starts after load, when the browser is idle, in slices of a few
     milliseconds. Three trial pictures tell it how much detail the device can
     draw. If scrolling still suffers it draws less. Hidden tab, or nobody
     there for a while: nothing runs.
   - No WebGL2, an error or a lost context: the still red background in
     styles.css is what the visitor sees. A slow connection changes nothing:
     everything is drawn on the device and no further file is downloaded.
   - Reduced motion: one still belt that scrolls with the page, nothing waves.
   ============================================================ */
(function () {
  "use strict";

  /* ---------- A · GUARDS ---------- */
  var reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  var fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
  var small = matchMedia("(max-width: 899px)").matches;
  var main = document.querySelector("main") || document.body;
  var root = document.documentElement, SP = window.SPScroll;   // ux.js: the one clock for the scroll
  if (!SP) return;
  var max = Math.max, min = Math.min, abs = Math.abs, sin = Math.sin, PI = Math.PI;
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function mix(a, b, t) { return a + (b - a) * t; }
  function ease(t, tau) { return 1 - Math.exp(-t / tau); }     // how far to move in t seconds: the same pace at any frame rate

  /* long jobs run in slices, so the page never waits for the belt; a newer job replaces an older one */
  var ticket = 0;
  function slice(job, done) {
    var my = ++ticket;
    (function on() {
      if (my !== ticket || !cv) return;
      var t = performance.now(), r;
      try { do { r = job.next(); } while (!r.done && performance.now() - t < 5); if (r.done) return done(r.value); } catch (e) { return stop(e); }
      setTimeout(on, 10);
    })();
  }

  /* ---------- B · RANKS ---------- */
  /* belt · embroidery thread */
  function rgb(h) { return [16, 8, 0].map(function (s) { return Math.pow(((h >> s) & 255) / 255, 2.2); }); }
  var RANKS = [
    [0xf3f1ea, 0xb80f1d],   // white
    [0xf0ab16, 0x1a1210],   // yellow
    [0xee6a10, 0x1a1210],   // orange
    [0x1f9a4e, 0xf2c45a],   // green
    [0x1f62d8, 0xf2c45a],   // blue
    [0x7c451f, 0xf2c45a],   // brown
    [0x121115, 0xf2c45a]    // black
  ].map(function (r) { return r.map(rgb); });
  /* the cape's panels: red, blue from the orange belt, red again from the blue belt */
  var CAPE = [0xc4141f, 0x173fa8, 0xc4141f].map(rgb), CUT = [2, 4];
  var WORDS = document.body.getAttribute("data-belt-words") || "SPARTACUS MARTIAL ARTS*WE BORN TO WIN*";

  /* ---------- C · WORDS ---------- */
  /* Every block of text that stands on the cape, as tight boxes (headings: one per line) at its place on
     the page. Found by walking the page's own text, so nothing has to be listed by hand. Text inside a
     solid card needs nothing: there the card itself is noted, because a belt behind it cannot be seen.
     Places come from the layout, not from the screen, so a reveal in mid-flight does not fool it. */
  function* readWords() {
    var rg = document.createRange(), looks = new Map(), solids = new Map(), pins = new Map(), spots = new Map(), blocks = new Map(), texts = [], cards = [], n, i;
    function look(e) {                                         // 0 nothing behind the text · 1 a tint · 2 a surface you cannot see through; and is it inline?
      var k = looks.get(e); if (k) return k;
      var c = getComputedStyle(e), im = c.backgroundImage, g = im.lastIndexOf("linear-gradient("), m = /^rgba\(.*, ([\d.]+)\)$/.exec(c.backgroundColor), v = m ? +m[1] : 1;
      k = { bg: c.backgroundClip === "text" || c.webkitBackgroundClip === "text" ? 0 : v > 0.85 || (g >= 0 && !/rgba\(/.test(im.slice(g))) ? 2 : v > 0.05 || im !== "none" ? 1 : 0, inline: c.display === "inline", pin: c.position === "sticky" };
      looks.set(e, k); return k;
    }
    function solid(e) {
      if (!e || e === main) return null;
      if (!solids.has(e)) solids.set(e, look(e).bg === 2 ? e : solid(e.parentElement)); return solids.get(e);
    }
    function pin(e) {                                          // the part of the page that holds it still while the rest scrolls, if any
      if (!e || e === main) return null;
      if (!pins.has(e)) pins.set(e, look(e).pin ? e : pin(e.parentElement)); return pins.get(e);
    }
    function spot(e) {
      var s = spots.get(e); if (s) return s;
      var p = e.offsetParent, o = p && p !== document.body ? spot(p) : { l: 0, t: 0 };
      s = { l: o.l + e.offsetLeft + (p ? p.clientLeft : 0), t: o.t + e.offsetTop + (p ? p.clientTop : 0) }; spots.set(e, s); return s;
    }
    var walk = document.createTreeWalker(main, 5, function (e) {
      if (e.nodeType === 3) return /\S/.test(e.data) ? 1 : 3;
      return e.getAttribute("aria-hidden") === "true" || /^(script|style|svg|noscript|template)$/i.test(e.nodeName) ? 2 : /^(INPUT|SELECT|TEXTAREA)$/.test(e.nodeName) ? 1 : 3;
    });
    while ((n = walk.nextNode())) {
      yield;
      var el = n.nodeType === 1 ? n : n.parentElement; while (el && el !== main && look(el).inline) el = el.parentElement;
      if (!el) continue;                                       // taken off the page in the meantime
      var card = solid(el), b = blocks.get(card || el);
      if (!b) blocks.set(card || el, b = { card: !!card, box: [] });
      if (card) continue;
      if (n.nodeType === 1 || look(el).bg) { if (!b.box.length) b.whole = true; continue; }   // a tinted pill or box: all of it counts
      rg.selectNodeContents(n); var lines = /^H\d$/.test(el.tagName), a = el.getBoundingClientRect(), rs = rg.getClientRects();
      for (i = 0; i < rs.length; i++) {
        var r = rs[i], l = r.left - a.left, u = r.top - a.top, q = b.box[b.box.length - 1]; if (r.width < 2) continue;
        if (q && (!lines || abs(u - q[1]) < r.height / 2)) { q[0] = min(q[0], l); q[1] = min(q[1], u); q[2] = max(q[2], l + r.width); q[3] = max(q[3], u + r.height); }
        else b.box.push([l, u, l + r.width, u + r.height]);
      }
    }
    var all = Array.from(blocks);
    for (i = 0; i < all.length; i++) {
      yield;
      var e = all[i][0], w = e.offsetWidth, h = e.offsetHeight, k = all[i][1]; if (w < 8 || h < 6) continue;
      var p = spot(e), y = p.t, more = 0, s = pin(e);
      if (s) {                                                 // it travels down its section while the page scrolls: all of that way counts
        var box = s.parentElement, c = getComputedStyle(box), pt = parseFloat(c.paddingTop) || 0;
        more = max(0, box.clientHeight - pt - (parseFloat(c.paddingBottom) || 0) - s.offsetHeight); y = spot(box).t + pt + p.t - spot(s).t;
      }
      if (k.card) { if (w > 60 && h > 60) cards.push({ l: p.l, t: y, w: w, h: h + more }); continue; }
      if (k.whole) k.box = [[0, 0, w, h]];
      k.box.forEach(function (q) { texts.push({ l: p.l + q[0], t: y + q[1], w: q[2] - q[0], h: q[3] - q[1] + more }); });
    }
    return { texts: texts, cards: cards };
  }

  /* the quiet map: a tiny picture of where text stands on the whole page, 56 cells across. Red channel: wide
     and blurred, it shades the cape, so its shape is never a box. Green: close to the words, it hides the belt. */
  var QX = 56;
  function* drawQuiet(texts, H) {
    var vw = VW, cell = max(24, H / 1900), rows = Math.ceil(H / cell) + 3, wide = new Float32Array(QX * rows), near = new Float32Array(QX * rows), d = new Uint8Array(QX * rows * 2);
    var cx = vw / QX, pad = small ? 14 : 30, soft = small ? 30 : 60, m = pad + soft, line = new Float32Array(max(QX, rows)), i, j, k, q;
    for (k = 0; k < texts.length; k++) {
      if (!(k % 6)) yield;
      var t = texts[k], l = t.l, u = t.t, R = l + t.w, B = u + t.h; if (R < -m || l > vw + m) continue;
      var i0 = max(0, Math.floor((l - m) / cx)), i1 = min(QX - 1, Math.ceil((R + m) / cx)), j0 = max(0, Math.floor((u - m) / cell)), j1 = min(rows - 1, Math.ceil((B + m) / cell));
      for (j = j0; j <= j1; j++) for (i = i0; i <= i1; i++) {
        var px = (i + 0.5) * cx, py = (j + 0.5) * cell, dx = max(l - px, 0, px - R), dy = max(u - py, 0, py - B), far = Math.sqrt(dx * dx + dy * dy), o = j * QX + i;
        q = 1 - max(0, far - pad) / soft; if (q > wide[o]) wide[o] = q;
        q = 1 - max(0, far - (small ? 5 : 10)) / (small ? 30 : 62); if (q > near[o]) near[o] = q;
      }
    }
    function smear(at, n, step) {                              // box blur, five wide, along one line
      for (var a = 0; a < n; a++) line[a] = wide[at + a * step];
      for (a = 0; a < n; a++) wide[at + a * step] = (line[max(0, a - 2)] + line[max(0, a - 1)] + line[a] + line[min(n - 1, a + 1)] + line[min(n - 1, a + 2)]) / 5;
    }
    for (k = 0; k < 2; k++) {
      for (i = 0; i < QX; i++) { smear(i, rows, QX); if (i % 8 === 7) yield; }
      for (j = 0; j < rows; j++) { smear(j * QX, QX, 1); if (j % 64 === 63) yield; }
    }
    for (k = 0; k < wide.length; k++) { d[k * 2] = wide[k] * 255; d[k * 2 + 1] = near[k] * 255; }
    return { cell: cell, rows: rows, d: d };
  }

  /* ---------- D · ROUTE ---------- */
  /* The page is cut into rows and 13 lanes. Each cell costs as much as the text it covers (and a little
     for being hidden by a card); the cheapest way from top to bottom is the belt's route. In open space
     it swings from side to side. */
  var LANES = 13, K = 14, rowPx = 300, halfW = 0.17;
  /* one layout of the page: r route · l length along it · s where each colour starts · q quiet map · h page height · row */
  var lay = null;
  /* VH is the screen without the browser's address bar, HC the canvas, top its place on the page. Everything is
     measured against VH, never innerHeight, or the cloth would jump whenever the bar slides away */
  var VW = innerWidth, VH = innerHeight, HC = VH, SPARE = 0, top = 0;
  function measure() {
    cv.style.height = "100vh"; cv.style.height = "100lvh"; VW = cv.clientWidth || innerWidth; VH = cv.clientHeight || innerHeight;
    SPARE = Math.round(small ? VH * 0.5 : min(260, VH * 0.3)); HC = VH + SPARE; cv.style.height = HC + "px";
    rowPx = VH * 0.4; halfW = 0.185 * clamp(VW / VH / 1.35, 0.5, 1);
  }
  function lane(j) { return (j / (LANES - 1) * 2 - 1) * 1.06; }
  /* how much of each lane is covered by these boxes between two heights */
  function cover(boxes, y0, y1, bw, vw, py, px) {
    var out = []; for (var j = 0; j < LANES; j++) out[j] = 0;
    for (var k = 0; k < boxes.length; k++) {
      var t = boxes[k], oy = min(y1, t.t + t.h + py) - max(y0, t.t - py); if (oy <= 0) continue;
      for (j = 0; j < LANES; j++) { var cx = (lane(j) + 1) / 2 * vw, ox = min(cx + bw, t.l + t.w + px) - max(cx - bw, t.l - px); if (ox > 0) out[j] += ox * oy / (2 * bw * (y1 - y0)); }
    }
    return out;
  }
  function* plan(texts, cards, H) {
    var vw = VW, vh = VH, row = rowPx, asp = vw / vh, i, j, k;
    var n = Math.ceil(H / row) + 7, bw = halfW * vh / 2, cost = [], best = [], from = [];
    for (i = 0; i < n; i++) {
      yield;
      var y0 = (i - 3) * row - row * 0.5, y1 = y0 + row, line = cost[i] = [];
      var words = cover(texts, y0, y1, bw, vw, 14, 26), walls = cover(cards, y0, y1, bw, vw, 0, 0);
      var want = 0.9 * sin(i * 1.15 + 0.9);                    // phones have no free lane beside the text: swing freely, the quiet map keeps the words clear
      for (j = 0; j < LANES; j++) line[j] = min(1.5 * words[j], 1) * (small ? 1.2 : 9) + min(walls[j], 1) * (small ? 0.6 : 2.2) + 0.8 * Math.pow(lane(j) - want, 2) + (abs(lane(j)) > 0.95 ? 0.5 : 0);
    }
    for (i = 0; i < n; i++) {
      best[i] = []; from[i] = [];
      for (j = 0; j < LANES; j++) {
        var b = i ? 1e9 : 0, f = 0;
        if (i) for (k = 0; k < LANES; k++) { var c = best[i - 1][k] + 0.5 * Math.pow(lane(j) - lane(k), 2); if (c < b) { b = c; f = k; } }
        best[i][j] = b + cost[i][j]; from[i][j] = f;
      }
    }
    k = 0; for (j = 1; j < LANES; j++) if (best[n - 1][j] < best[n - 1][k]) k = j;
    var lanes = []; for (i = n - 1; i >= 0; i--) { lanes[i] = lane(k); k = from[i][k]; }
    // page-specific opening: body[data-belt="x,x,x"] sets the first rows by hand
    (document.body.getAttribute(small ? "data-belt-m" : "data-belt") || "").split(",").forEach(function (s, q) { if (s !== "") lanes[q] = +s; });
    var pts = [];
    for (i = 0; i < n; i++) {
      var y = (i - 3) * row, turn = 0;                         // the belt rolls over once, slowly, at every new colour
      for (k = 1; k < 7; k++) { var e = clamp((y - seamY(k, H)) / (vh * 1.5) + 0.5, 0, 1); turn += PI * 2 * e * e * (3 - 2 * e); }
      pts.push([lanes[i], y, -0.42 + 0.62 * sin(i * 1.35 + 0.4), turn + 0.42 * sin(i * 0.9 + 1.1)]);
    }
    yield;
    // length along the belt, four marks per span, so weave and lettering never stretch
    var lens = [0], p0 = null, L = 0;
    for (i = 0; i < n - 3; i++) for (k = 0; k < 4; k++) for (var m = 0; m < 3; m++) {
      var p = at(pts, i, (k + m / 3) / 4, asp, vh); if (p0) L += Math.sqrt(Math.pow(p[0] - p0[0], 2) + Math.pow(p[1] - p0[1], 2) + Math.pow(p[2] - p0[2], 2)); p0 = p;
      if (m === 0) lens[i * 4 + k] = L;
    }
    lens.push(L);
    // where along the belt each colour starts
    var seams = []; for (k = 0; k < 8; k++) { var g = clamp((seamY(k, H) / row + 2) * 4, 0, lens.length - 1.001); i = Math.floor(g); seams[k] = mix(lens[i], lens[i + 1], g - i); }
    return { r: pts, l: lens, s: seams, h: H, row: row };
  }
  function world(q, asp, vh, y) { var z = q[2], f = (D - z) / D; return [q[0] * asp * f, (y - q[1]) / (vh / 2), z, q[3]]; }
  function at(pts, i, t, asp, vh) {
    var a = (1 - t) * (1 - t) * (1 - t) / 6, d = t * t * t / 6, b = (4 - 6 * t * t + 3 * t * t * t) / 6, c = 1 - a - b - d, o = [0, 0, 0], w = [a, b, c, d];
    for (var k = 0; k < 4; k++) { var q = world(pts[i + k], asp, vh, 0); for (var j = 0; j < 3; j++) o[j] += q[j] * w[k]; }
    return o;
  }
  /* page height at which colour k begins; the middle of the screen always agrees with the progress bar */
  function seamY(k, H) { return VH / 2 + k / 7 * max(1, H - VH); }
  /* read the page, plan the route, draw the quiet map */
  function* layOut() {
    var H = root.scrollHeight, w = yield* readWords(), p = yield* plan(w.texts, w.cards, H);
    p.q = yield* drawQuiet(w.texts, H); return p;
  }

  /* ---------- E · SHADERS ---------- */
  var D = 2.7, HEAD = "#version 300 es\nprecision highp float;";
  /* the canvas is taller than the screen and hangs in the page: uJ turns canvas heights into screen heights
     (vQ: -1…1 is what is on screen), vT is the place on the canvas, uI finds the row of the quiet map */
  var VQ = HEAD + "in vec2 aA;uniform vec2 uJ;out vec2 vQ,vT;void main(){vQ=vec2(aA.x,(aA.y-uJ.y)/uJ.x);vT=aA*.5+.5;gl_Position=vec4(aA,0.,1.);}";
  /* the cape: heavy silk, big slow folds, lit from the upper left */
  var FC = HEAD + "in vec2 vQ,vT;uniform float uT,uA,uY;uniform vec2 uZ;uniform vec3 uCp[3];uniform sampler2D uSh;out vec4 o;" +
    "float H(vec2 p){vec2 q=vec2(p.x*.78+p.y*.63,p.y*.78-p.x*.63);" +
    "float w=q.x+.46*sin(q.y*.72+uT*.10)+.17*sin(q.y*1.7-uT*.13+q.x*1.2)+.045*sin(q.y*4.1+q.x*2.3+uT*.2);" +
    "float a=.5+.5*sin(w*2.3),b=abs(sin(w*2.9+1.1*sin(q.y*.62-uT*.06)+.6)),c=abs(sin(w*6.3+2.*sin(q.y*1.15+uT*.07)));" +
    "return .56*a*a*(3.-2.*a)+.34*pow(b,.75)+.085*c*(.4+.6*a);}" +
    "void main(){vec2 p=vec2(vQ.x*uA,vQ.y)*1.05-vec2(0.,uY);float e=.016,h=H(p);" +
    "vec2 g=vec2(H(p+vec2(e,0.))-H(p-vec2(e,0.)),H(p+vec2(0.,e))-H(p-vec2(0.,e)))/(2.*e);vec3 n=normalize(vec3(-g*.60,1.));" +
    "vec3 V=normalize(vec3(-vQ.x*uA*.3,-vQ.y*.3,1.)),L=normalize(vec3(-.50,.56,.66)),R=normalize(L+V);" +
    "float d=max(dot(n,L),0.),k=max(dot(n,R),0.),ao=mix(.42,1.,smoothstep(.05,.75,h)),b=max(dot(n,normalize(vec3(.90,-.30,.32))),0.);" +
    // panels: which side of each seam are we on?
    "float s=p.y+p.x*.40+.15*h;vec3 uC=mix(uCp[2],mix(uCp[1],uCp[0],smoothstep(-.004,.004,s-uZ.x)),smoothstep(-.004,.004,s-uZ.y));" +
    // deep in the folds, full colour on the slopes, a thin hot line on the ridges
    "vec3 c=mix(uC*uC*.35+uC*vec3(.05,.03,.05),uC*1.12,smoothstep(.18,.98,d))*ao;" +
    "c+=(uC*1.1+vec3(.10,.03,.02))*pow(k,26.)*.50+(uC*.8+vec3(.55,.34,.26))*pow(k,140.)*.22+uC*vec3(1.25,.7,.8)*b*b*.42;" +
    "c*=mix(1.18,.50,smoothstep(.25,1.6,length((vQ-vec2(.20,.15))*vec2(.85,.7))));" +
    // the belt's shadow, blurred
    "vec2 u=vT,t=1.6/vec2(textureSize(uSh,0));float z=0.;for(int i=-1;i<2;i++)for(int j=-1;j<2;j++)z+=texture(uSh,u+t*vec2(float(i),float(j))).r;" +
    "c*=1.-.62*z/9.;o=vec4(sqrt(clamp(c,0.,1.)),h);}";
  /* on screen: the cape, a twisted gold cord along its seams, then the quiet map and a little dither against banding */
  var FS2 = HEAD + "in vec2 vQ,vT;uniform sampler2D uX,uQ,uSh;uniform float uA,uY;uniform vec2 uZ,uI;out vec4 o;" +
    "float n(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}" +
    "void main(){vec2 u=vT;vec4 x=texture(uX,u);vec3 c=x.rgb*x.rgb;vec2 p=vec2(vQ.x*uA,vQ.y)*1.05-vec2(0.,uY);float s=p.y+p.x*.40+.15*x.a,z=1.-.6*texture(uSh,u).r,k0=smoothstep(.04,.75,texture(uQ,vec2(u.x,u.y*uI.x+uI.y)).r);" +
    "for(int i=0;i<2;i++){float d=(s-uZ[i])/1.077,a=abs(d);if(a>.075)continue;float l=p.x*.93-p.y*.37,e=fwidth(d)*.8+.0004,t=clamp(d/.0135,-1.,1.),q=sqrt(1.-t*t);" +
    "c*=1.-.55*smoothstep(.040,.012,a);" +                                                                     // the cloth dips into the seam
    "float st=smoothstep(.0030+e,.0030-e*.3,abs(a-.044))*smoothstep(.30,.36,fract(l*17.));c=mix(c,vec3(.62,.36,.09)*z,st*.8);" +   // a row of stitches each side
    "float tw=.5+.5*sin(l*150.+t*2.4),k=max(dot(normalize(vec3(t*.35,t*.92,q)),normalize(vec3(-.4,.6,.68))),0.);" +
    "vec3 g=vec3(.80,.47,.12)*(.16+1.05*k)*mix(.55,1.1,tw)+vec3(1.,.82,.5)*pow(k,18.)*tw*.75;c=mix(c,g*z*mix(.6,1.1,x.a),smoothstep(.0135+e,.0135-e,a)*mix(1.,.5,k0));}" +
    "c*=mix(1.,.42,k0);" +
    "o=vec4(pow(c,vec3(1./2.2))+(n(gl_FragCoord.xy)-.5)/170.,1.);}";

  /* the belt: a B-spline with twist; every point knows its length along the belt */
  var VB = HEAD + "const int K=" + K + ";in vec4 aA;in float aH;uniform vec4 uC[K],uL[12];uniform float uT,uA,uW,uH,uF,uD,uS,uPx;uniform vec2 uM,uJ;float gY;" +
    "out vec3 vP,vN,vS,vG;out vec4 vU;" +
    "float ln(float s){float f=clamp(s*4.,0.,43.99);int i=int(f);float a=uL[i>>2][i&3];i++;return mix(a,uL[i>>2][i&3],fract(f));}" +
    "vec3 F(float s,float v,out float tx){float f=clamp(s,0.,float(K-3)-.0001);int i=int(f);float t=f-float(i),a=t*t,b=a*t;" +
    "vec4 w=vec4(1.-3.*t+3.*a-b,4.-6.*a+3.*b,1.+3.*t+3.*a-3.*b,b)/6.,e=vec4(-1.+2.*t-a,-4.*t+3.*a,1.+2.*t-3.*a,a)*.5;" +
    "vec4 c=uC[i]*w.x+uC[i+1]*w.y+uC[i+2]*w.z+uC[i+3]*w.w;gY=c.y;vec3 T=normalize(uC[i].xyz*e.x+uC[i+1].xyz*e.y+uC[i+2].xyz*e.z+uC[i+3].xyz*e.w);" +
    "vec3 A=normalize(vec3(-T.y,T.x,1e-4)),B=cross(T,A);float l=ln(s);tx=T.x;" +
    "float r=c.w+.12*sin(l*1.1-uT*.7)+uF*.30*sin(l*2.1-uT*3.2);vec3 S=A*cos(r)+B*sin(r),N=cross(T,S);" +
    "return c.xyz+S*v*uW+N*(.05*sin(l*1.7-uT*.9)+.02*sin(l*3.3-uT*1.6+v*1.3)+uF*.05*sin(l*4.1-uT*6.+v)+.032*(v*v-.33));}" +
    "void main(){float s=aA.x,v=aA.y,x,q;vec3 p=F(s,v,x);float cy=gY;vec3 a=F(s+.02,v,q)-F(s-.02,v,q),b=F(s,v+.08,q)-F(s,v-.08,q);" +
    "vec3 S=normalize(b),N=normalize(cross(a,b));p+=N*aH*uH;vP=p;vN=S*aA.z+N*aA.w;vS=S;vG=normalize(a);vU=vec4(ln(s),v,aA.w,x);" +
    "if(uS>0.)p=vec3(p.xy+(p.z+1.7)*vec2(.30,-.42),-1.7);" +
    // uPx 0: every point keeps its place on the page while it scrolls; 1: near and far parts drift apart
    "p.xy+=uM*p.z*.12;float w=uD-p.z,r=uD/w;gl_Position=vec4(p.x*uD/uA,((cy*mix(1.,r,uPx)+(p.y-cy)*r)*uJ.x+uJ.y)*w,w*1.0741-.6222,w);}";
  var FSH = HEAD + "in vec4 vU;uniform float uK,uG0;out vec4 o;void main(){if(vU.x>uG0)discard;float e=1.-abs(vU.y);o=vec4(uK*smoothstep(0.,.7,e));}";
  /* cotton: rows of stitching, a fine weave, embroidered lettering, gold bars where the colour changes */
  var FB = HEAD + "in vec3 vP,vN,vS,vG;in vec4 vU;uniform sampler2D uQ,uX;uniform vec2 uR,uI;uniform float uD,uW,uO,uE[8],uP,uG0,uV;uniform vec3 uB[7],uG[7],uCa;out vec4 o;" +
    "float h1(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}" +
    "float ns(vec2 x){vec2 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}" +
    "float aa(float x){return 1.-smoothstep(.18,.55,fwidth(x));}" +
    "void main(){vec3 V=normalize(vec3(0.,0.,uD)-vP),N=normalize(vN),S=normalize(vS),T=normalize(vG);float l=vU.x,v=vU.y,W=uW;" +
    // which rank are we on? diagonal seam, a gold bar on each side of it
    "if(l>uG0)discard;vec2 sc=gl_FragCoord.xy/uR,qm=texture(uQ,vec2(sc.x,sc.y*uI.x+uI.y)).rg;float m=l+v*W*.8;int k=0;float ed=uG0-l;for(int i=1;i<7;i++){if(m>uE[i])k=i;ed=min(ed,abs(m-uE[i]));}" +
    "vec3 al=uB[k],th=uG[k];" +
    // stitching: nine long rows, the cloth puffs up between them
    "float r=v*4.5,ro=fract(r)-.5,ra=aa(r);float puff=cos(ro*6.2832);" +
    "vec2 bump=vec2(0.,sin(ro*6.2832)*.34*ra);float st=(1.-smoothstep(.05,.13,abs(abs(ro)-.5)))*ra;float da=l*26.+floor(r+.5)*.37;" +
    "st*=mix(.55,smoothstep(.10,.22,abs(fract(da)-.5)),aa(da));al*=1.-.30*st;" +
    // weave
    "float w1=l*150.+v*W*90.,w2=v*W*150.;float wv=sin(w1*2.)*aa(w1*.32)*.5+sin(w2*6.2832*.5)*aa(w2*.5)*.5;al*=1.+.07*wv;al*=.92+.16*ns(vec2(l*7.,v*2.));" +
    // embroidery on the front only, and only where it would read left to right
    "float em=0.;if(vU.z>.5){vec2 u=vec2((l-uO)/uP,.5+v*.72);if(abs(v)<.69){em=texture(uX,u).r;float e=.004;vec2 g=vec2(texture(uX,u+vec2(e*.35,0.)).r-em,texture(uX,u+vec2(0.,e*6.)).r-em);" +
    "em*=smoothstep(-.35,-.05,vU.w)*(1.-smoothstep(.15,.75,qm.g));bump+=g*1.1*em;float sa=l*110.+v*W*70.;al=mix(al,th*(.86+.28*sin(sa*2.)*aa(sa*.32)),em);}}" +
    "float bar=smoothstep(.032,.028,abs(ed-.07));al=mix(al,vec3(.80,.46,.10),bar);" +
    "if(abs(vU.z)<.5)al*=.72;" +
    "N=normalize(N-S*bump.y*vU.z-T*bump.x*vU.z);" +
    // light: warm key from the upper left, the cape's colour bouncing back, a cool rim
    "vec3 L=normalize(vec3(-.45,.62,.66));float nl=dot(N,L),nv=max(dot(N,V),0.);" +
    "vec3 li=vec3(1.,.95,.88)*(1.55*max(nl*.82+.18,0.))+uCa*1.5*max(-N.y*.5+.35,0.)+vec3(.55,.68,1.)*.34*max(dot(N,normalize(vec3(.95,.05,.25))),0.)+vec3(.075,.065,.07);" +
    "vec3 c=al*li;c+=al*.22*max(-nl,0.);" +
    "float gd=max(em*step(.4,th.x),bar);vec3 R=normalize(L+V);c+=mix(vec3(.05),al*1.5,gd)*pow(max(dot(N,R),0.),mix(14.,40.,gd))*mix(.6,1.5,gd);" +
    "c+=(al*.5+vec3(.030,.026,.030)+uCa*.10)*pow(1.-nv,3.)*.9;" +
    "c=mix(c,uCa*.30,smoothstep(-.7,-2.2,vP.z)*.55);" +
    // towards text it slides into shade, and behind it only a breath of it stays
    "float q=mix(1.,uV,smoothstep(.05,.95,qm.g));c*=mix(1.,.42,smoothstep(.15,.85,qm.r));" +
    "c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);o=vec4(pow(clamp(c,0.,1.),vec3(1./2.2))*q,q);}";
  /* gold dust in the air: a handful of points, each at its own depth, rising slowly, fainter near text */
  var VD = HEAD + "in vec2 aA;in float aH;uniform float uT;uniform vec4 uW;uniform vec2 uI,uM;uniform sampler2D uQ;out float vA;" +
    "void main(){float z=.25+.75*pow(aH,1.6),d=mod(aA.y*uW.x-uT*(3.+z*15.)-uW.y,uW.x);vec2 c=vec2(aA.x*2.1-1.05+.03*sin(uT*.2+aA.y*50.)-uM.x*z*.03,1.-2.*d/uW.z);" +
    "vA=(.3+.7*abs(sin(uT*(.35+aH)+aA.x*40.)))*(.25+z*.6)*(1.-.8*texture(uQ,vec2(c.x*.5+.5,(c.y*.5+.5)*uI.x+uI.y)).r);gl_PointSize=(3.+z*8.)*uW.w;gl_Position=vec4(c,0.,1.);}";
  var FD = HEAD + "in float vA;out vec4 o;void main(){vec2 q=gl_PointCoord*2.-1.;float g=max(0.,1.-dot(q,q));o=vec4(vec3(1.,.80,.44)*g*g*g*vA,0.);}";

  /* ---------- F · RENDERER ---------- */
  var cv, box, gl, P = {}, V = {}, X = {}, fb, fs, sw = 0, sh = 0, zw = 0, zh = 0, res = 1, period = 5;
  function prog(vs, fs, names) {
    var p = gl.createProgram();
    [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(function (q) { var s = gl.createShader(q[0]); gl.shaderSource(s, q[1]); gl.compileShader(s); gl.attachShader(p, s); p["s" + q[0]] = s; });
    gl.bindAttribLocation(p, 0, "aA"); gl.bindAttribLocation(p, 1, "aH"); gl.linkProgram(p); p.names = names; return p;
  }
  function names(p) {
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error("belt3d: " + (gl.getShaderInfoLog(p["s" + gl.VERTEX_SHADER]) || "") + (gl.getShaderInfoLog(p["s" + gl.FRAGMENT_SHADER]) || "") + gl.getProgramInfoLog(p));
    var u = { p: p }; p.names.split(",").forEach(function (n) { u[n] = gl.getUniformLocation(p, n); }); return u;
  }
  var DUST = small ? 22 : 44;
  function mesh() {
    // cross-section of the strap: two flat faces, rounded edges. [v, across-normal, up-normal, thickness]
    var sec = [], i, j, a;
    for (i = 0; i <= 8; i++) sec.push([-0.97 + 1.94 * i / 8, 0, 1, 1]);
    sec.push([1, 0.9, 0.45, 0.6], [1.012, 1, 0, 0], [1, 0.9, -0.45, -0.6]);
    for (i = 8; i >= 0; i--) sec.push([-0.97 + 1.94 * i / 8, 0, -1, -1]);
    sec.push([-1, -0.9, -0.45, -0.6], [-1.012, -1, 0, 0], [-1, -0.9, 0.45, 0.6]); sec.push(sec[0]);
    var ns = (K - 3) * 20, m = sec.length, v = [], ix = [];
    for (i = 0; i <= ns; i++) for (j = 0; j < m; j++) v.push(i / 20, sec[j][0], sec[j][1], sec[j][2], sec[j][3]);
    for (i = 0; i < ns; i++) for (j = 0; j < m - 1; j++) { a = i * m + j; ix.push(a, a + 1, a + m, a + 1, a + m + 1, a + m); }
    V.belt = gl.createVertexArray(); gl.bindVertexArray(V.belt);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(ix), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 20, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 20, 16);
    V.n = ix.length;
    V.quad = gl.createVertexArray(); gl.bindVertexArray(V.quad);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    var d = new Float32Array(DUST * 3); for (i = 0; i < d.length; i++) d[i] = Math.random();
    V.dust = gl.createVertexArray(); gl.bindVertexArray(V.dust);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 12, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 12, 8);
  }
  function tex(unit, filter, wrap) {
    var t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t;
  }
  /* the lettering, drawn once with the site's own display face; * becomes a four-point star */
  function lettering() {
    var c = document.createElement("canvas"), x = c.getContext("2d"), h = 128, f = "400 104px Anton, Impact, sans-serif", w = 0;
    x.font = f; var parts = WORDS.split("*").filter(Boolean), gap = 60, star = 34;
    parts.forEach(function (s) { w += x.measureText(s).width + gap * 2 + star * 2; });
    c.width = min(4096, Math.ceil(w)); c.height = h; var k = c.width / w;
    x.fillStyle = "#000"; x.fillRect(0, 0, c.width, h); x.scale(k, 1); x.fillStyle = "#fff"; x.font = f; x.textBaseline = "alphabetic";
    var p = gap; parts.forEach(function (s) {
      x.fillText(s, p, 110); p += x.measureText(s).width + gap + star;
      x.beginPath(); for (var i = 0; i < 8; i++) { var r = i % 2 ? star * 0.3 : star, a = i * PI / 4; x[i ? "lineTo" : "moveTo"](p + r * Math.sin(a), h / 2 - r * Math.cos(a)); } x.fill(); p += star + gap;
    });
    X.words = tex(2, gl.LINEAR_MIPMAP_LINEAR, gl.REPEAT); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, c); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.generateMipmap(gl.TEXTURE_2D);
    var an = gl.getExtension("EXT_texture_filter_anisotropic"); if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    period = w / h;                                          // belt lengths per repeat, in lettering heights
  }
  function targets() {
    X.cape = tex(0, gl.LINEAR, gl.CLAMP_TO_EDGE); fb = gl.createFramebuffer();
    X.shade = tex(3, gl.LINEAR, gl.CLAMP_TO_EDGE); fs = gl.createFramebuffer();
    X.quiet = tex(1, gl.LINEAR, gl.CLAMP_TO_EDGE); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    fit();
  }
  /* pictures of the right size: only when the window or the level of detail changes */
  function fit() {
    var w = Math.round(VW * res), h = Math.round(HC * res), a = Math.round(VW * 0.5), b = Math.round(HC * 0.5);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    if (a === sw && b === sh) return;
    sw = a; sh = b; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, X.cape); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, sw, sh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, X.cape, 0);
    zw = Math.round(sw / 4); zh = Math.round(sh / 4); gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, X.shade); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, zw, zh, 0, gl.RED, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fs); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, X.shade, 0);
  }
  var qRows = 0;
  function loadQuiet(q) {
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, X.quiet);
    if (qRows !== q.rows) { qRows = q.rows; gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, QX, q.rows, 0, gl.RG, gl.UNSIGNED_BYTE, q.d); }
    else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, QX, q.rows, gl.RG, gl.UNSIGNED_BYTE, q.d);
  }
  var cam = { y: 0, v: 0, x: 0, my: 0, tx: 0, ty: 0 }, depth = 0, C = new Float32Array(K * 4), Lf = new Float32Array(48), colB, colG, colC;
  var J = [1, 0], I = [1, 0];
  function bend(u, t, shadow) {
    gl.uniform4fv(u.uC, C); gl.uniform4fv(u.uL, Lf); gl.uniform1f(u.uT, t); gl.uniform1f(u.uA, VW / VH); gl.uniform2fv(u.uJ, J); gl.uniform1f(u.uPx, depth);
    gl.uniform1f(u.uW, halfW * (shadow ? 1.5 : 1)); gl.uniform1f(u.uH, shadow ? 0 : 0.016); gl.uniform1f(u.uF, abs(cam.v) + whip); gl.uniform1f(u.uD, D); gl.uniform1f(u.uS, shadow ? 1 : 0); gl.uniform2f(u.uM, cam.x, -cam.my); gl.uniform1f(u.uG0, tip);
  }
  /* a seam of the cape sits where belt colour k begins. The cape stands still on the page; with depth it lags behind it */
  function sway() { return 2.1 * (1 - depth / 2); }
  function cutAt(k) { return -k / 7 * max(1, lay.h - VH) / VH * sway(); }
  function render(t) {
    var vh = VH, asp = VW / VH, y = cam.y + vh / 2, i, k, qh = lay.q.rows * lay.q.cell, r = lay.r, l = lay.l;
    J[0] = vh / HC; J[1] = 1 - 2 * (y - top) / HC; I[0] = -HC / qh; I[1] = (top + HC) / qh;
    // the piece of route on the canvas: K control points, starting well above it
    var i0 = clamp(Math.floor((top - vh * 0.6) / lay.row) + 1, 0, max(0, r.length - K));
    for (i = 0; i < K; i++) { var q = world(r[min(i0 + i, r.length - 1)], asp, vh, y); for (k = 0; k < 4; k++) C[i * 4 + k] = q[k]; }
    for (i = 0; i < 48; i++) Lf[i] = l[min(i0 * 4 + i, l.length - 1)];
    var drift = cam.y / vh * sway(), cuts = CUT.map(cutAt), past = cuts.map(function (c) { var e = clamp((c + drift) * 0.8 + 0.5, 0, 1); return e * e * (3 - 2 * e); });   // how far each seam has risen past mid-screen
    var cape = [0, 1, 2].map(function (j) { return mix(mix(CAPE[0][j], CAPE[1][j], past[0]), CAPE[2][j], past[1]); }), u;

    // 1 · the belt's shadow, tiny, then the cape under it at half size: both are soft anyway
    gl.disable(gl.DEPTH_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, fs); gl.viewport(0, 0, zw, zh); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendEquation(gl.MAX); gl.useProgram(P.shade.p); bend(P.shade, t, true); gl.uniform1f(P.shade.uK, 1); gl.bindVertexArray(V.belt); gl.drawElements(gl.TRIANGLES, V.n, gl.UNSIGNED_SHORT, 0);
    gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, sw, sh);
    u = P.cape; gl.useProgram(u.p); gl.uniform1f(u.uT, t); gl.uniform1f(u.uA, asp); gl.uniform1f(u.uY, drift); gl.uniform2fv(u.uZ, cuts); gl.uniform3fv(u.uCp, colC); gl.uniform1i(u.uSh, 3); gl.uniform2fv(u.uJ, J);
    gl.bindVertexArray(V.quad); gl.drawArrays(gl.TRIANGLES, 0, 3);

    // 2 · on screen, dimmed where there is text
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, cv.width, cv.height); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    u = P.show; gl.useProgram(u.p); gl.uniform1i(u.uX, 0); gl.uniform1i(u.uQ, 1); gl.uniform1i(u.uSh, 3); gl.uniform1f(u.uA, asp); gl.uniform1f(u.uY, drift); gl.uniform2fv(u.uZ, cuts); gl.uniform2fv(u.uJ, J); gl.uniform2fv(u.uI, I);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // 3 · the belt
    u = P.belt; gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.useProgram(u.p); bend(u, t, false); gl.uniform1f(u.uV, small ? 0.13 : 0.09);
    gl.uniform1i(u.uQ, 1); gl.uniform1i(u.uX, 2); gl.uniform2f(u.uR, cv.width, cv.height); gl.uniform2fv(u.uI, I); gl.uniform1f(u.uO, t * 0.05); gl.uniform1f(u.uP, period * halfW * 1.39);
    gl.uniform3fv(u.uB, colB); gl.uniform3fv(u.uG, colG); gl.uniform3fv(u.uCa, cape); gl.uniform1fv(u.uE, lay.s);
    gl.bindVertexArray(V.belt); gl.drawElements(gl.TRIANGLES, V.n, gl.UNSIGNED_SHORT, 0); gl.disable(gl.CULL_FACE); gl.disable(gl.DEPTH_TEST);

    // 4 · dust
    u = P.dust; gl.blendFunc(gl.ONE, gl.ONE); gl.useProgram(u.p); gl.uniform1f(u.uT, t); gl.uniform4f(u.uW, HC * 1.08, top, HC, res); gl.uniform2fv(u.uI, I); gl.uniform2f(u.uM, cam.x, 0); gl.uniform1i(u.uQ, 1);
    gl.bindVertexArray(V.dust); gl.drawArrays(gl.POINTS, 0, DUST); gl.disable(gl.BLEND);
  }
  /* when the page changes height (an answer opens, more guides load) the belt glides to its new route */
  var glide = 1, was, next;
  function blend(e) {
    var q = next.q, d = q.d, o = was.q.d;
    if (e < 1 && q.cell === was.q.cell) { d = new Uint8Array(q.d.length); for (var i = 0; i < d.length; i++) d[i] = i < o.length ? mix(o[i], q.d[i], e) : q.d[i]; }
    lay = e === 1 ? next : { r: next.r.map(function (p, i) { var a = was.r[i] || p; return p.map(function (v, k) { return mix(a[k], v, e); }); }),
      l: next.l.map(function (v, i) { return i < was.l.length ? mix(was.l[i], v, e) : v; }), s: next.s.map(function (v, i) { return mix(was.s[i], v, e); }),
      h: mix(was.h, next.h, e), row: next.row, q: { cell: q.cell, rows: q.rows, d: d } };
    loadQuiet(lay.q);
  }
  function adopt(p) {
    var same = lay && lay.r.length === p.r.length && p.r.every(function (q, i) { return abs(q[0] - lay.r[i][0]) + abs(q[1] - lay.r[i][1]) < 1e-3; });
    if (!lay || !live || reduced || same || lay.row !== p.row) { lay = next = p; glide = 1; loadQuiet(p.q); }
    else { was = lay; next = p; glide = 0; blend(0); }
    if (live) under();
  }
  /* under the canvas, in case a hard flick outruns it: the cape's plain colours */
  function under() {
    var a = seamY(2, next.h) / next.h * 100, b = seamY(4, next.h) / next.h * 100;
    box.style.background = "linear-gradient(#70101a " + a + "%,#122a66 " + a + "% " + b + "%,#70101a " + b + "%)";
  }

  /* ---------- G · FRAME LOOP, INPUT, START ---------- */
  var tip = 1e4, whip = 0;                                     // length drawn so far, extra flutter: only used while the belt flies in
  var raf = 0, nap = 0, last = 0, drawn = 0, rolled = 0, lastY = 0, speed = 0, clock = 3, pulse = 1, born = 0, live = false;
  var lazy = false, lag = 0, hard = 0;

  /* keep the canvas over the screen: it moves on only when its edge comes near, sooner at speed */
  function seat(y) {
    var up = y - top, down = top + HC - y - VH, near = min(SPARE * 0.6, abs(speed) * 0.06 + SPARE * 0.25);   // never less than a sliding address bar
    if (up >= 0 && down >= 0 && (speed < 0 ? up : down) > near) return false;
    var to = Math.round(clamp(y - SPARE * (speed > 60 ? 0.1 : speed < -60 ? 0.9 : 0.5), 0, max(0, lay.h - HC)));
    if (to === top) return false; top = to; return true;
  }
  function place() { cv.style.transform = "translate3d(0," + top + "px,0)"; }

  function tick(now) {
    var t = now / 1000; if (!cv || !lay || document.hidden || t === last) return;   // the scroll clock and the loop may both call in one frame
    if (raf) { cancelAnimationFrame(raf); raf = 0; } clearTimeout(nap);
    var dt = clamp(t - last, 0.001, 0.1), y = SP.at(), step; last = t;
    speed += ((y - lastY) / dt - speed) * ease(dt, 0.07); if (abs(y - lastY) > 0.4) rolled = t;
    var rolling = t - rolled < 0.15 && abs(speed) > 8, flying = tip < 1e4 || glide < 1; lastY = y;
    watch(rolling, dt * 1000);
    var moved = seat(y), gap = flying || (rolling && depth) ? 0 : lazy ? (rolling ? 9 : 0.09) : rolling || !small ? 0.031 : 0.046;
    if (!moved && t - drawn < gap - 0.005) return again(rolling || flying, gap - t + drawn);
    step = min(t - drawn, 0.1); drawn = t;
    // nobody there for a while: the cloth comes to rest, and then nothing runs at all
    var awake = now - SP.touched < 45000; pulse += ((awake ? 1 : 0) - pulse) * ease(step, 0.7); clock += step * pulse;
    cam.v += (clamp(speed / 3000, -1, 1) - cam.v) * ease(step, 0.16); cam.y = y;
    cam.x += (cam.tx - cam.x) * ease(step, 0.3); cam.my += (cam.ty - cam.my) * ease(step, 0.3);
    if (tip < 1e4) {                                          // arrival: it whips down through the first screen, then the full length is there
      var a = clamp((t - born) / 1.2, 0, 1), e = 1 - Math.pow(1 - a, 3), s0 = max(0, cam.y / lay.row + 0.6) * 4 | 0, l = lay.l;
      tip = a < 1 ? mix(l[min(s0, l.length - 1)], l[min(s0 + 20, l.length - 1)], e) : 1e4; whip = 1.4 * (1 - e);
    }
    try {
      if (glide < 1) { glide = min(1, glide + step / 0.8); blend(glide * glide * (3 - 2 * glide)); }
      if (moved) place(); render(clock);
    } catch (e2) { return stop(e2); }
    if (awake || pulse > 0.02) again(rolling || flying, gap);
  }
  function again(now, wait) { if (now) go(); else nap = setTimeout(go, max(0, wait * 1000 - 10)); }
  function go() { if (!raf && cv && !document.hidden) raf = requestAnimationFrame(function (now) { raf = 0; tick(now); }); }

  /* is the page still smooth? compared with what this browser gave before the belt was there (SP.base) */
  function watch(rolling, ms) {
    if (!rolling || ms > 99) { lag = 0; return; }
    lag = lag ? lag + (ms - lag) * 0.08 : ms;
    hard = lag > max(24, SP.base * 1.6) ? hard + 1 : max(0, hard - 0.5); if (hard < 25) return;
    hard = 0; lag = 0;
    if (depth) depth = 0; else if (res > 0.75) { res = max(0.7, res * 0.8); fit(); } else lazy = true;
    keep();
  }
  function keep() { try { sessionStorage.setItem("sp_belt", [res.toFixed(2), depth, lazy ? 1 : 0, small ? 1 : 0].join()); } catch (_) {} }

  /* three trial pictures, timed to the last pixel, before anything is shown: as much detail as this device draws
     with ease. The answer is kept for the visit, so the next page starts with it. */
  function trial(done) {
    var most = min(window.devicePixelRatio || 1, 1.5), old = null, n = 0, ms = 1e3;
    try { old = (sessionStorage.getItem("sp_belt") || "").split(",").map(Number); } catch (_) {}
    if (old && old.length === 4 && old[0] >= 0.5 && old[3] === (small ? 1 : 0)) { res = min(most, old[0]); depth = old[1]; lazy = !!old[2]; fit(); return done(); }
    (function one() {
      if (!cv) return;
      var t = performance.now(); try { render(3); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); } catch (e) { return stop(e); }
      if (n) ms = min(ms, performance.now() - t); if (++n < 4) return setTimeout(one, 24);        // the first one also builds the pipeline
      res = clamp(Math.sqrt((small ? 8 : 5) / ms), 0.75, most); depth = fine && !small && !reduced && ms * res * res < 5.5 ? 0.45 : 0;
      fit(); keep(); done();
    })();
  }

  function show() {
    live = true; born = last = drawn = performance.now() / 1000; lastY = cam.y;
    cv.classList.add("on"); setTimeout(function () { if (cv) { under(); root.classList.add("belt-on"); } }, 500);   // the still cape stays until this one has faded in over it
    setTimeout(replan, 2400);                                  // once more when late fonts and pictures are in
    if (!reduced) go();
  }
  function stop(e) { cancelAnimationFrame(raf); clearTimeout(nap); if (box) box.remove(); cv = null; root.classList.remove("belt-on"); if (e && window.console) console.warn(e); }
  function replan() { if (cv) slice(layOut(), function (p) { adopt(p); if (reduced) still(true); else go(); }); }
  function still(force) { if (!cv || !lay) return; speed = 0; var m = seat(SP.y); if (!m && !force) return; cam.y = SP.y; place(); try { render(3); } catch (e) { stop(e); } }

  function start() {
    try {
      box = document.createElement("div"); box.id = "belt-box"; box.setAttribute("aria-hidden", "true");
      box.style.cssText = "position:absolute;left:0;top:0;right:0;bottom:0;z-index:-1;overflow:hidden;overflow:clip;pointer-events:none";
      cv = document.createElement("canvas"); cv.id = "belt3d";
      cv.style.cssText = "position:absolute;left:0;top:0;width:100%;visibility:hidden;will-change:transform";   // belt3d.css shows it; if that never arrives, nothing moves and nothing shows
      gl = cv.getContext("webgl2", { alpha: false, antialias: true, powerPreference: "low-power", failIfMajorPerformanceCaveat: true });
      if (!gl) { cv = box = null; return; }
      box.appendChild(cv); document.body.insertBefore(box, document.body.firstChild);
      cv.addEventListener("webglcontextlost", function (e) { e.preventDefault(); stop(); });
      measure(); res = min(window.devicePixelRatio || 1, 1);
      var bend = "uC,uL,uT,uA,uW,uH,uF,uD,uS,uM,uG0,uPx,uJ,", n = 0;
      var ps = [prog(VQ, FC, "uT,uA,uY,uZ,uCp,uSh,uJ"), prog(VB, FSH, bend + "uK"), prog(VQ, FS2, "uX,uQ,uSh,uA,uY,uZ,uJ,uI"), prog(VB, FB, bend + "uQ,uX,uR,uO,uE,uP,uV,uB,uG,uCa,uI"), prog(VD, FD, "uT,uW,uI,uM,uQ")];
      var ext = gl.getExtension("KHR_parallel_shader_compile");
      colB = new Float32Array([].concat.apply([], RANKS.map(function (r) { return r[0]; }))); colG = new Float32Array([].concat.apply([], RANKS.map(function (r) { return r[1]; }))); colC = new Float32Array([].concat.apply([], CAPE));
      gl.clearColor(0, 0, 0, 1); gl.cullFace(gl.FRONT);
      slice((function* () { mesh(); yield; targets(); yield; lettering(); yield; return yield* layOut(); })(), function wait(p) {
        if (!cv) return;
        if (ext && n++ < 200 && !ps.every(function (q) { return gl.getProgramParameter(q, ext.COMPLETION_STATUS_KHR); })) return setTimeout(wait, 50, p);
        try {
          ["cape", "shade", "show", "belt", "dust"].forEach(function (k, i) { P[k] = names(ps[i]); });
          adopt(p); cam.y = SP.y; seat(SP.y); place(); trial(run);
        } catch (e) { stop(e); }
      });
    } catch (e) { stop(e); }
  }
  function run() {
    var w0 = innerWidth, h0 = innerHeight;
    SP.onsize(function () {
      if (!cv) return;
      var turned = innerWidth !== w0 || (fine && innerHeight !== h0);   // on a phone only the address bar changes the height
      if (turned) { w0 = innerWidth; h0 = innerHeight; measure(); fit(); if (!reduced) go(); }
      if (turned || abs(root.scrollHeight - (next || lay).h) >= 24) replan();
    });
    if (reduced) { SP.follow(function () { still(); }); show(); return still(true); }
    if (!once("sp_belt_in")) tip = 0;               // the first page of a visit: the belt flies in. After that it is simply there
    SP.follow(tick);
    if (fine) addEventListener("pointermove", function (e) { cam.tx = e.clientX / innerWidth * 2 - 1; cam.ty = e.clientY / innerHeight * 2 - 1; }, { passive: true });
    SP.wake.push(go);
    document.addEventListener("visibilitychange", function () { if (!document.hidden) { last = performance.now() / 1000; go(); } });
    show();
  }
  function once(k) { try { var v = sessionStorage.getItem(k); sessionStorage.setItem(k, "1"); return v; } catch (_) { return null; } }
  function idle() { (window.requestIdleCallback || function (f) { setTimeout(f, 300); })(start, { timeout: 2500 }); }
  if (document.readyState === "complete") idle(); else addEventListener("load", idle);
})();
