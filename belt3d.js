/* ============================================================
   SPARTACUS — THE BELT
   One martial-arts belt runs down the whole page in 3D: white at the
   top, black at the bottom. Behind it moves the cape from the logo: red
   and royal blue silk, sewn together on the diagonal with gold cord.
   Styles: belt3d.css. No library, no model files, no image files.

     A  Guards            E  Shaders (cape, belt, shadow)
     B  Ranks             F  Renderer
     C  Words             G  Frame loop, input, start
     D  Route

   How it works
   - The belt is anchored to the page, so it scrolls with the content and
     its near and far parts drift apart in depth.
   - Before drawing, it reads where the words are and plans a route round
     them (C, D). Where it still has to pass behind text, a soft "quiet
     map" lets it sink into the cape, so every page stays readable.
   - body[data-belt] / body[data-belt-m] (phones) set the route through the
     first screen by hand, so each page opens with its own composition.
   - Starts after load, when the browser is idle, in small steps.
   - At rest it draws every other frame. If a phone struggles it draws
     fewer pixels, then only moves with the scroll. Hidden tab: nothing runs.
   - No WebGL2, an error or a lost context: the still red background in
     styles.css is what the visitor sees. A slow connection changes nothing:
     everything is drawn on the device and no further file is downloaded.
   - Reduced motion: one still belt that follows the scroll, nothing waves.
   ============================================================ */
(function () {
  "use strict";

  /* ---------- A · GUARDS ---------- */
  var reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  var fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
  var small = matchMedia("(max-width: 899px)").matches;
  var main = document.querySelector("main") || document.body;
  var root = document.documentElement;
  var max = Math.max, min = Math.min, abs = Math.abs, sin = Math.sin, PI = Math.PI;
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function mix(a, b, t) { return a + (b - a) * t; }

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
  var CAPE = [0xc4141f, 0x173fa8, 0xc4141f].map(rgb), CUT = [2, 4], DRIFT = 1.05;
  var WORDS = document.body.getAttribute("data-belt-words") || "SPARTACUS MARTIAL ARTS*WE BORN TO WIN*";

  /* ---------- C · WORDS ---------- */
  /* Every block of text that stands on the cape, as tight boxes (headings: one per line), each kept
     relative to its element so it can move. Found by walking the page's own text, so nothing has to be
     listed by hand. Text inside a solid card needs nothing: there the card itself is noted, because a
     belt behind it cannot be seen. */
  var texts = [], cards = [], seen = null;
  function readWords() {
    var rg = document.createRange(), y = scrollY, looks = new Map(), solids = new Map(), blocks = new Map(), n;
    function look(e) {                                         // 0 nothing behind the text · 1 a tint · 2 a surface you cannot see through; and is it inline?
      var k = looks.get(e); if (k) return k;
      var c = getComputedStyle(e), im = c.backgroundImage, g = im.lastIndexOf("linear-gradient("), m = /^rgba\(.*, ([\d.]+)\)$/.exec(c.backgroundColor), v = m ? +m[1] : 1;
      k = { bg: c.backgroundClip === "text" || c.webkitBackgroundClip === "text" ? 0 : v > 0.85 || (g >= 0 && !/rgba\(/.test(im.slice(g))) ? 2 : v > 0.05 || im !== "none" ? 1 : 0, inline: c.display === "inline" };
      looks.set(e, k); return k;
    }
    function solid(e) {
      if (!e || e === main) return null;
      if (!solids.has(e)) solids.set(e, look(e).bg === 2 ? e : solid(e.parentElement)); return solids.get(e);
    }
    var walk = document.createTreeWalker(main, 5, function (e) {
      if (e.nodeType === 3) return /\S/.test(e.data) ? 1 : 3;
      return e.getAttribute("aria-hidden") === "true" || /^(script|style|svg|noscript|template)$/i.test(e.nodeName) ? 2 : /^(INPUT|SELECT|TEXTAREA)$/.test(e.nodeName) ? 1 : 3;
    });
    while ((n = walk.nextNode())) {
      var el = n.nodeType === 1 ? n : n.parentElement; while (el !== main && look(el).inline) el = el.parentElement;
      var card = solid(el), b = blocks.get(card || el);
      if (!b) blocks.set(card || el, b = { card: !!card, box: [] });
      if (card) continue;
      if (n.nodeType === 1 || look(el).bg) { if (!b.box.length) b.whole = true; continue; }   // a tinted pill or box: all of it counts
      rg.selectNodeContents(n); var lines = /^H\d$/.test(el.tagName), rs = rg.getClientRects();
      for (var i = 0; i < rs.length; i++) {
        var r = rs[i], q = b.box[b.box.length - 1]; if (r.width < 2) continue;
        if (q && (!lines || abs(r.top - q[1]) < r.height / 2)) { q[0] = min(q[0], r.left); q[1] = min(q[1], r.top); q[2] = max(q[2], r.right); q[3] = max(q[3], r.bottom); }
        else b.box.push([r.left, r.top, r.right, r.bottom]);
      }
    }
    if (seen) seen.disconnect();
    seen = new IntersectionObserver(function (es) { es.forEach(function (e) { (e.target.__belt || []).forEach(function (t) { t.on = e.isIntersecting; }); }); }, { rootMargin: "15%" });
    texts = []; cards = [];
    blocks.forEach(function (b, e) {
      var a = e.getBoundingClientRect(); if (a.width < 8 || a.height < 6) return;
      if (b.card) { if (a.width > 60 && a.height > 60) cards.push({ l: a.left, t: a.top + y, w: a.width, h: a.height }); return; }
      if (b.whole) b.box = [[a.left, a.top, a.right, a.bottom]];
      if (!b.box.length) return;
      e.__belt = b.box.map(function (q) { return { el: e, dl: q[0] - a.left, dt: q[1] - a.top, w: q[2] - q[0], h: q[3] - q[1], l: q[0], t: q[1] + y, on: false }; });
      texts = texts.concat(e.__belt); seen.observe(e);
    });
  }

  /* the quiet map: a tiny picture of where text is on screen right now. Red channel: wide and blurred, it
     shades the cape, so its shape is never a box. Green channel: close to the words, it hides the belt. */
  var QX = 56, QY = 36, quiet = new Uint8Array(QX * QY * 2), wide = new Float32Array(QX * QY), near = new Float32Array(QX * QY), blur = new Float32Array(QX);
  function readQuiet() {
    measure(); var vw = VW, vh = VH, cx = vw / QX, cy = vh / QY, pad = small ? 14 : 30, soft = small ? 30 : 60, i, j, k;
    wide.fill(0); near.fill(0);
    for (k = 0; k < texts.length; k++) {
      var t = texts[k]; if (!t.on) continue;
      var r = t.el.getBoundingClientRect(), l = r.left + t.dl, u = r.top + t.dt, R = l + t.w, B = u + t.h, m = pad + soft;
      if (B < -m || u > vh + m || R < -m || l > vw + m) continue;
      var i0 = max(0, Math.floor((l - m) / cx)), i1 = min(QX - 1, Math.ceil((R + m) / cx)), j0 = max(0, Math.floor((u - m) / cy)), j1 = min(QY - 1, Math.ceil((B + m) / cy));
      for (j = j0; j <= j1; j++) for (i = i0; i <= i1; i++) {
        var px = (i + 0.5) * cx, py = (j + 0.5) * cy, dx = max(l - px, 0, px - R), dy = max(u - py, 0, py - B), d = Math.sqrt(dx * dx + dy * dy), o = (QY - 1 - j) * QX + i;
        var q = 1 - max(0, d - pad) / soft; if (q > wide[o]) wide[o] = q;
        q = 1 - max(0, d - (small ? 5 : 10)) / (small ? 30 : 62); if (q > near[o]) near[o] = q;
      }
    }
    for (k = 0; k < 2; k++) { smear(QY, QX, 1, QX); smear(QX, QY, QX, 1); }
    for (k = 0; k < wide.length; k++) { quiet[k * 2] = wide[k] * 255; quiet[k * 2 + 1] = near[k] * 255; }
  }
  /* box blur, five wide, along one direction */
  function smear(rows, n, step, line) {
    for (var j = 0; j < rows; j++) {
      for (var i = 0; i < n; i++) blur[i] = wide[j * line + i * step];
      for (i = 0; i < n; i++) wide[j * line + i * step] = (blur[max(0, i - 2)] + blur[max(0, i - 1)] + blur[i] + blur[min(n - 1, i + 1)] + blur[min(n - 1, i + 2)]) / 5;
    }
  }

  /* ---------- D · ROUTE ---------- */
  /* The page is cut into rows and 13 lanes. Each cell costs as much as the text it covers (and a little
     for being hidden by a card); the cheapest way from top to bottom is the belt's route. In open space
     it swings from side to side. */
  var LANES = 13, K = 14, rowPx = 300, route = [], lens = [], pageH = 1, clothH = 1, halfW = 0.17;
  /* the canvas is as tall as the screen without the browser's address bar. Everything is measured
     against that, never innerHeight, or the cloth would jump whenever the bar slides away */
  var VW = innerWidth, VH = innerHeight;
  function measure() { VW = cv.clientWidth || innerWidth; VH = cv.clientHeight || innerHeight; }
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
  function plan() {
    measure(); var vw = VW, vh = VH, asp = vw / vh, H = root.scrollHeight, i, j, k;
    pageH = H; rowPx = vh * 0.4; halfW = 0.185 * clamp(asp / 1.35, 0.5, 1);
    var n = Math.ceil(H / rowPx) + 7, bw = halfW * vh / 2, cost = [], best = [], from = [];
    for (i = 0; i < n; i++) {
      var y0 = (i - 3) * rowPx - rowPx * 0.5, y1 = y0 + rowPx, row = cost[i] = [];
      var words = cover(texts, y0, y1, bw, vw, 14, 26), walls = cover(cards, y0, y1, bw, vw, 0, 0);
      var want = 0.9 * sin(i * 1.15 + 0.9);                    // phones have no free lane beside the text: swing freely, the quiet map keeps the words clear
      for (j = 0; j < LANES; j++) row[j] = min(1.5 * words[j], 1) * (small ? 1.2 : 9) + min(walls[j], 1) * (small ? 0.6 : 2.2) + 0.8 * Math.pow(lane(j) - want, 2) + (abs(lane(j)) > 0.95 ? 0.5 : 0);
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
      var y = (i - 3) * rowPx, turn = 0;                       // the belt rolls over once, slowly, at every new colour
      for (k = 1; k < 7; k++) { var e = clamp((y - seamY(k)) / (vh * 1.5) + 0.5, 0, 1); turn += PI * 2 * e * e * (3 - 2 * e); }
      pts.push([lanes[i], y, -0.42 + 0.62 * sin(i * 1.35 + 0.4), turn + 0.42 * sin(i * 0.9 + 1.1)]);
    }
    route = pts;
    // length along the belt, four marks per span, so weave and lettering never stretch
    lens = [0]; var p0 = null, L = 0;
    for (i = 0; i < n - 3; i++) for (k = 0; k < 4; k++) for (var m = 0; m < 3; m++) {
      var p = at(i, (k + m / 3) / 4, asp, vh); if (p0) L += Math.sqrt(Math.pow(p[0] - p0[0], 2) + Math.pow(p[1] - p0[1], 2) + Math.pow(p[2] - p0[2], 2)); p0 = p;
      if (m === 0) lens[i * 4 + k] = L;
    }
    lens.push(L);
  }
  function world(q, asp, vh, y) { var z = q[2], f = (D - z) / D; return [q[0] * asp * f, (y - q[1]) / (vh / 2), z, q[3]]; }
  function at(i, t, asp, vh) {
    var a = (1 - t) * (1 - t) * (1 - t) / 6, d = t * t * t / 6, b = (4 - 6 * t * t + 3 * t * t * t) / 6, c = 1 - a - b - d, o = [0, 0, 0], w = [a, b, c, d];
    for (var k = 0; k < 4; k++) { var q = world(route[i + k], asp, vh, 0); for (var j = 0; j < 3; j++) o[j] += q[j] * w[k]; }
    return o;
  }
  /* page height at which colour k begins; the middle of the screen always agrees with the progress bar */
  function seamY(k) { return VH / 2 + k / 7 * max(1, pageH - VH); }

  /* ---------- E · SHADERS ---------- */
  var D = 2.7, HEAD = "#version 300 es\nprecision highp float;";
  var VQ = HEAD + "in vec2 aA;out vec2 vQ;void main(){vQ=aA;gl_Position=vec4(aA,0.,1.);}";
  /* the cape: heavy silk, big slow folds, lit from the upper left */
  var FC = HEAD + "in vec2 vQ;uniform float uT,uA,uY;uniform vec2 uZ;uniform vec3 uCp[3];uniform sampler2D uSh;out vec4 o;" +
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
    "c*=mix(1.18,.50,smoothstep(.25,1.6,length((vQ-vec2(.20,.15))*vec2(.85,1.))));" +
    // the belt's shadow, blurred
    "vec2 u=vQ*.5+.5,t=1.6/vec2(textureSize(uSh,0));float z=0.;for(int i=-1;i<2;i++)for(int j=-1;j<2;j++)z+=texture(uSh,u+t*vec2(float(i),float(j))).r;" +
    "c*=1.-.62*z/9.;o=vec4(sqrt(clamp(c,0.,1.)),h);}";
  /* on screen: the cape, a twisted gold cord along its seams, then the quiet map and a little dither against banding */
  var FS2 = HEAD + "in vec2 vQ;uniform sampler2D uX,uQ,uSh;uniform float uA,uY;uniform vec2 uZ;out vec4 o;" +
    "float n(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}" +
    "void main(){vec2 u=vQ*.5+.5;vec4 x=texture(uX,u);vec3 c=x.rgb*x.rgb;vec2 p=vec2(vQ.x*uA,vQ.y)*1.05-vec2(0.,uY);float s=p.y+p.x*.40+.15*x.a,z=1.-.6*texture(uSh,u).r,k0=smoothstep(.04,.75,texture(uQ,u).r);" +
    "for(int i=0;i<2;i++){float d=(s-uZ[i])/1.077,a=abs(d);if(a>.075)continue;float l=p.x*.93-p.y*.37,e=fwidth(d)*.8+.0004,t=clamp(d/.0135,-1.,1.),q=sqrt(1.-t*t);" +
    "c*=1.-.55*smoothstep(.040,.012,a);" +                                                                     // the cloth dips into the seam
    "float st=smoothstep(.0030+e,.0030-e*.3,abs(a-.044))*smoothstep(.30,.36,fract(l*17.));c=mix(c,vec3(.62,.36,.09)*z,st*.8);" +   // a row of stitches each side
    "float tw=.5+.5*sin(l*150.+t*2.4),k=max(dot(normalize(vec3(t*.35,t*.92,q)),normalize(vec3(-.4,.6,.68))),0.);" +
    "vec3 g=vec3(.80,.47,.12)*(.16+1.05*k)*mix(.55,1.1,tw)+vec3(1.,.82,.5)*pow(k,18.)*tw*.75;c=mix(c,g*z*mix(.6,1.1,x.a),smoothstep(.0135+e,.0135-e,a)*mix(1.,.5,k0));}" +
    "c*=mix(1.,.42,k0);" +
    "o=vec4(pow(c,vec3(1./2.2))+(n(gl_FragCoord.xy)-.5)/170.,1.);}";

  /* the belt: a B-spline with twist; every point knows its length along the belt */
  var VB = HEAD + "const int K=" + K + ";in vec4 aA;in float aH;uniform vec4 uC[K],uL[12];uniform float uT,uA,uW,uH,uF,uD,uS;uniform vec2 uM;" +
    "out vec3 vP,vN,vS,vG;out vec4 vU;" +
    "float ln(float s){float f=clamp(s*4.,0.,43.99);int i=int(f);float a=uL[i>>2][i&3];i++;return mix(a,uL[i>>2][i&3],fract(f));}" +
    "vec3 F(float s,float v,out float tx){float f=clamp(s,0.,float(K-3)-.0001);int i=int(f);float t=f-float(i),a=t*t,b=a*t;" +
    "vec4 w=vec4(1.-3.*t+3.*a-b,4.-6.*a+3.*b,1.+3.*t+3.*a-3.*b,b)/6.,e=vec4(-1.+2.*t-a,-4.*t+3.*a,1.+2.*t-3.*a,a)*.5;" +
    "vec4 c=uC[i]*w.x+uC[i+1]*w.y+uC[i+2]*w.z+uC[i+3]*w.w;vec3 T=normalize(uC[i].xyz*e.x+uC[i+1].xyz*e.y+uC[i+2].xyz*e.z+uC[i+3].xyz*e.w);" +
    "vec3 A=normalize(vec3(-T.y,T.x,1e-4)),B=cross(T,A);float l=ln(s);tx=T.x;" +
    "float r=c.w+.12*sin(l*1.1-uT*.7)+uF*.30*sin(l*2.1-uT*3.2);vec3 S=A*cos(r)+B*sin(r),N=cross(T,S);" +
    "return c.xyz+S*v*uW+N*(.05*sin(l*1.7-uT*.9)+.02*sin(l*3.3-uT*1.6+v*1.3)+uF*.05*sin(l*4.1-uT*6.+v)+.032*(v*v-.33));}" +
    "void main(){float s=aA.x,v=aA.y,x,q;vec3 p=F(s,v,x),a=F(s+.02,v,q)-F(s-.02,v,q),b=F(s,v+.08,q)-F(s,v-.08,q);" +
    "vec3 S=normalize(b),N=normalize(cross(a,b));p+=N*aH*uH;vP=p;vN=S*aA.z+N*aA.w;vS=S;vG=normalize(a);vU=vec4(ln(s),v,aA.w,x);" +
    "if(uS>0.)p=vec3(p.xy+(p.z+1.7)*vec2(.30,-.42),-1.7);" +
    "p.xy+=uM*p.z*.12;float w=uD-p.z;gl_Position=vec4(p.x*uD/uA,p.y*uD,w*1.0741-.6222,w);}";
  var FSH = HEAD + "in vec4 vU;uniform float uK,uG0;out vec4 o;void main(){if(vU.x>uG0)discard;float e=1.-abs(vU.y);o=vec4(uK*smoothstep(0.,.7,e));}";
  /* cotton: rows of stitching, a fine weave, embroidered lettering, gold bars where the colour changes */
  var FB = HEAD + "in vec3 vP,vN,vS,vG;in vec4 vU;uniform sampler2D uQ,uX;uniform vec2 uR;uniform float uD,uW,uO,uE[8],uP,uG0,uV;uniform vec3 uB[7],uG[7],uCa;out vec4 o;" +
    "float h1(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}" +
    "float ns(vec2 x){vec2 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}" +
    "float aa(float x){return 1.-smoothstep(.18,.55,fwidth(x));}" +
    "void main(){vec3 V=normalize(vec3(0.,0.,uD)-vP),N=normalize(vN),S=normalize(vS),T=normalize(vG);float l=vU.x,v=vU.y,W=uW;" +
    // which rank are we on? diagonal seam, a gold bar on each side of it
    "if(l>uG0)discard;vec2 qm=texture(uQ,gl_FragCoord.xy/uR).rg;float m=l+v*W*.8;int k=0;float ed=uG0-l;for(int i=1;i<7;i++){if(m>uE[i])k=i;ed=min(ed,abs(m-uE[i]));}" +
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

  /* ---------- F · RENDERER ---------- */
  var cv, gl, P = {}, V = {}, X = {}, fb, fs, sw = 0, sh = 0, zw = 0, zh = 0, res = 1, period = 5;
  function prog(vs, fs, names) {
    var p = gl.createProgram();
    [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(function (q) { var s = gl.createShader(q[0]); gl.shaderSource(s, q[1]); gl.compileShader(s); gl.attachShader(p, s); p["s" + q[0]] = s; });
    gl.bindAttribLocation(p, 0, "aA"); gl.bindAttribLocation(p, 1, "aH"); gl.linkProgram(p); p.names = names; return p;
  }
  function names(p) {
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error("belt3d: " + (gl.getShaderInfoLog(p["s" + gl.VERTEX_SHADER]) || "") + (gl.getShaderInfoLog(p["s" + gl.FRAGMENT_SHADER]) || "") + gl.getProgramInfoLog(p));
    var u = { p: p }; p.names.split(",").forEach(function (n) { u[n] = gl.getUniformLocation(p, n); }); return u;
  }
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
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, QX, QY, 0, gl.RG, gl.UNSIGNED_BYTE, null);
  }
  function size() {
    measure();
    var w = Math.round(cv.clientWidth * res), h = Math.round(cv.clientHeight * res);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    var a = Math.round(cv.clientWidth * 0.5), b = Math.round(cv.clientHeight * 0.5);
    if (a !== sw || b !== sh) {
      sw = a; sh = b; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, X.cape); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, sw, sh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, X.cape, 0);
      zw = Math.round(sw / 4); zh = Math.round(sh / 4); gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, X.shade); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, zw, zh, 0, gl.RED, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fs); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, X.shade, 0);
    }
  }
  var cam = { y: 0, v: 0, x: 0, my: 0, tx: 0, ty: 0 }, C = new Float32Array(K * 4), Lf = new Float32Array(48), colB, colG, colC, seams = new Float32Array(8);
  function bend(u, t, shadow) {
    gl.uniform4fv(u.uC, C); gl.uniform4fv(u.uL, Lf); gl.uniform1f(u.uT, t); gl.uniform1f(u.uA, cv.width / cv.height);
    gl.uniform1f(u.uW, halfW * (shadow ? 1.5 : 1)); gl.uniform1f(u.uH, shadow ? 0 : 0.016); gl.uniform1f(u.uF, abs(cam.v) + whip); gl.uniform1f(u.uD, D); gl.uniform1f(u.uS, shadow ? 1 : 0); gl.uniform2f(u.uM, cam.x, -cam.my); gl.uniform1f(u.uG0, tip);
  }
  function render(t) {
    size();
    var vh = VH, asp = cv.width / cv.height, y = cam.y + vh / 2, i, k;
    // the piece of route on screen: K control points, starting well above the fold
    var i0 = clamp(Math.floor((cam.y - vh * 0.9) / rowPx) + 1, 0, max(0, route.length - K));
    for (i = 0; i < K; i++) { var q = world(route[min(i0 + i, route.length - 1)], asp, vh, y); for (k = 0; k < 4; k++) C[i * 4 + k] = q[k]; }
    for (i = 0; i < 48; i++) Lf[i] = lens[min(i0 * 4 + i, lens.length - 1)];
    var drift = cam.y / vh * DRIFT, past = CUT.map(function (c) { var e = clamp((cutAt(c) + drift) * 0.8 + 0.5, 0, 1); return e * e * (3 - 2 * e); });   // how far each seam has risen past mid-screen
    var cape = [0, 1, 2].map(function (j) { return mix(mix(CAPE[0][j], CAPE[1][j], past[0]), CAPE[2][j], past[1]); });

    // 1 · the belt's shadow, tiny, then the cape under it at half size: both are soft anyway
    gl.disable(gl.DEPTH_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, fs); gl.viewport(0, 0, zw, zh); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendEquation(gl.MAX); gl.useProgram(P.shade.p); bend(P.shade, t, true); gl.uniform1f(P.shade.uK, 1); gl.bindVertexArray(V.belt); gl.drawElements(gl.TRIANGLES, V.n, gl.UNSIGNED_SHORT, 0);
    gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, sw, sh);
    gl.useProgram(P.cape.p); gl.uniform1f(P.cape.uT, t); gl.uniform1f(P.cape.uA, asp); gl.uniform1f(P.cape.uY, drift); gl.uniform2f(P.cape.uZ, cutAt(CUT[0]), cutAt(CUT[1])); gl.uniform3fv(P.cape.uCp, colC); gl.uniform1i(P.cape.uSh, 3);
    gl.bindVertexArray(V.quad); gl.drawArrays(gl.TRIANGLES, 0, 3);

    // 2 · on screen, dimmed where there is text
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, cv.width, cv.height); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(P.show.p); gl.uniform1i(P.show.uX, 0); gl.uniform1i(P.show.uQ, 1); gl.uniform1i(P.show.uSh, 3); gl.uniform1f(P.show.uA, asp); gl.uniform1f(P.show.uY, drift); gl.uniform2f(P.show.uZ, cutAt(CUT[0]), cutAt(CUT[1])); gl.bindVertexArray(V.quad); gl.drawArrays(gl.TRIANGLES, 0, 3);

    // 3 · the belt
    var b = P.belt; gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.useProgram(b.p); bend(b, t, false); gl.uniform1f(b.uV, small ? 0.13 : 0.09);
    gl.uniform1i(b.uQ, 1); gl.uniform1i(b.uX, 2); gl.uniform2f(b.uR, cv.width, cv.height); gl.uniform1f(b.uO, t * 0.05); gl.uniform1f(b.uP, period * halfW * 1.39);
    gl.uniform3fv(b.uB, colB); gl.uniform3fv(b.uG, colG); gl.uniform3fv(b.uCa, cape); gl.uniform1fv(b.uE, seams);
    gl.bindVertexArray(V.belt); gl.drawElements(gl.TRIANGLES, V.n, gl.UNSIGNED_SHORT, 0); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
  }
  /* a seam of the cape sits where belt colour k begins, on cloth that moves at half the speed of the page */
  function cutAt(k) { return -k / 7 * max(1, clothH - VH) / VH * DRIFT; }
  /* where along the belt each colour starts */
  function sew() {
    for (var k = 0; k < 8; k++) {
      var f = clamp((seamY(k) / rowPx + 2) * 4, 0, lens.length - 1.001), i = Math.floor(f);
      seams[k] = mix(lens[i], lens[i + 1], f - i);
    }
  }
  /* when the page changes height (an answer opens, more guides load) the belt glides to its new route */
  var glide = 1, was, next;
  function snap() { return { r: route, l: lens, s: [].slice.call(seams), h: clothH }; }
  function blend(e) {
    route = next.r.map(function (p, i) { var o = was.r[i] || p; return p.map(function (v, k) { return mix(o[k], v, e); }); });
    lens = next.l.map(function (v, i) { return i < was.l.length ? mix(was.l[i], v, e) : v; });
    for (var k = 0; k < 8; k++) seams[k] = mix(was.s[k], next.s[k], e);
    clothH = mix(was.h, next.h, e);
  }
  function loadQuiet() { readQuiet(); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, X.quiet); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, QX, QY, gl.RG, gl.UNSIGNED_BYTE, quiet); }

  /* ---------- G · FRAME LOOP, INPUT, START ---------- */
  var tip = 1e4, whip = 0;                                     // length drawn so far, extra flutter: only used while the belt flies in
  var raf = 0, last = 0, odd = false, live = false, slow = 0, calm = false, born = 0, count = 0;
  function tick(now) {
    raf = 0; var t = now / 1000, dt = clamp(t - last, 0.001, 0.1), y = max(0, scrollY), moving = tip < 1e4 || glide < 1 || abs(y - cam.y) > 0.4 || abs(cam.v) > 0.02 || abs(cam.tx - cam.x) + abs(cam.ty - cam.my) > 0.01;
    if (!moving && live && (odd = !odd)) { go(); return; }   // at rest: every other frame is enough
    last = t; cam.v += (clamp((y - cam.y) / dt / 3000, -1, 1) - cam.v) * 0.10; cam.y = y;
    cam.x += (cam.tx - cam.x) * 0.05; cam.my += (cam.ty - cam.my) * 0.05;
    if (tip < 1e4) {                                          // arrival: it whips down through the first screen, then the full length is there
      var a = clamp((t - (born || t)) / 1.7, 0, 1), e = 1 - Math.pow(1 - a, 3), s0 = max(0, cam.y / rowPx + 0.6) * 4 | 0, s1 = s0 + 20;
      tip = a < 1 ? mix(lens[min(s0, lens.length - 1)], lens[min(s1, lens.length - 1)], e) : 1e4; whip = 1.4 * (1 - e);
    }
    if (glide < 1) { glide = min(1, glide + dt / 0.9); blend(glide * glide * (3 - 2 * glide)); }
    try { if (moving || !(count++ % 12)) loadQuiet(); render(t); } catch (e) { stop(e); return; }
    if (!live) show(t);
    if (moving && t - born > 1.5 && dt < 0.1) {               // struggling: fewer pixels first, then only move with the scroll
      slow = dt > 0.028 ? slow + 1 : max(0, slow - 0.5);
      if (slow > 30) { slow = 0; if (res > 0.7) res = max(0.65, res * 0.75); else calm = true; }
    }
    if (!calm || moving) go();
  }
  function show(t) { live = true; born = t; setTimeout(function () { if (cv) { readWords(); if (reduced) still(); else go(); } }, 1600); cv.classList.add("on"); root.classList.add("belt-on"); }
  function go() { if (!raf && !document.hidden && cv) raf = requestAnimationFrame(tick); }
  function stop(e) { cancelAnimationFrame(raf); if (cv) cv.remove(); cv = null; if (seen) seen.disconnect(); root.classList.remove("belt-on"); if (e && window.console) console.warn(e); }
  function replan() {
    if (!cv) return; var a = snap(); readWords(); plan(); sew(); clothH = pageH;
    if (reduced) return still(); next = snap(); was = a; glide = 0; blend(0); go();
  }

  function start() {
    try {
      cv = document.createElement("canvas"); cv.id = "belt3d"; cv.setAttribute("aria-hidden", "true");
      cv.style.cssText = "position:fixed;left:0;top:0;width:100%;height:100vh;height:100lvh;z-index:-1;pointer-events:none;visibility:hidden";   // belt3d.css shows it; if that never arrives, nothing moves and nothing shows
      gl = cv.getContext("webgl2", { alpha: false, antialias: true, powerPreference: "low-power", failIfMajorPerformanceCaveat: true });
      if (!gl) { cv = null; return; }
      document.body.insertBefore(cv, document.body.firstChild);
      res = min(window.devicePixelRatio || 1, small ? 1.6 : 1.5);
      var bend = "uC,uL,uT,uA,uW,uH,uF,uD,uS,uM,uG0,", n = 0, step = 0;
      var ps = [prog(VQ, FC, "uT,uA,uY,uZ,uCp,uSh"), prog(VB, FSH, bend + "uK"), prog(VQ, FS2, "uX,uQ,uSh,uA,uY,uZ"), prog(VB, FB, bend + "uQ,uX,uR,uO,uE,uP,uV,uB,uG,uCa")];
      var ext = gl.getExtension("KHR_parallel_shader_compile"), jobs = [mesh, targets, lettering, readWords, plan, sew];
      colB = new Float32Array([].concat.apply([], RANKS.map(function (r) { return r[0]; }))); colG = new Float32Array([].concat.apply([], RANKS.map(function (r) { return r[1]; }))); colC = new Float32Array([].concat.apply([], CAPE));
      (function wait() {                                       // small steps, so the page never stalls
        try {
          if (step < jobs.length) { jobs[step++](); return setTimeout(wait, 16); }
          if (ext && n++ < 200 && !ps.every(function (p) { return gl.getProgramParameter(p, ext.COMPLETION_STATUS_KHR); })) return setTimeout(wait, 50);
          P.cape = names(ps[0]); P.shade = names(ps[1]); P.show = names(ps[2]); P.belt = names(ps[3]); run();
        } catch (e) { stop(e); }
      })();
    } catch (e) { stop(e); }
  }
  function still() { if (!cv) return; cam.y = max(0, scrollY); cam.v = 0; try { loadQuiet(); render(3); } catch (e) { return stop(e); } if (!live) show(0); }
  function run() {
    gl.clearColor(0, 0, 0, 1); gl.cullFace(gl.FRONT); cv.addEventListener("webglcontextlost", function (e) { e.preventDefault(); stop(); });
    cam.y = max(0, scrollY); clothH = pageH;
    var rt, w0 = innerWidth, h0 = root.scrollHeight;
    addEventListener("resize", function () { if (innerWidth === w0 && small) return go(); w0 = innerWidth; clearTimeout(rt); rt = setTimeout(replan, 200); }, { passive: true });
    if ("ResizeObserver" in window) new ResizeObserver(function () { if (abs(root.scrollHeight - h0) < 24) return; h0 = root.scrollHeight; clearTimeout(rt); rt = setTimeout(replan, 250); }).observe(document.body);
    if (reduced) { var q = 0; addEventListener("scroll", function () { if (!q) q = requestAnimationFrame(function () { q = 0; still(); }); }, { passive: true }); return still(); }
    tip = 0; addEventListener("scroll", go, { passive: true });
    if (fine) addEventListener("pointermove", function (e) { cam.tx = e.clientX / innerWidth * 2 - 1; cam.ty = e.clientY / innerHeight * 2 - 1; go(); }, { passive: true });
    document.addEventListener("visibilitychange", function () { last = performance.now() / 1000; go(); });
    go();
  }
  function idle() { (window.requestIdleCallback || function (f) { setTimeout(f, 300); })(start, { timeout: 2500 }); }
  if (document.readyState === "complete") idle(); else addEventListener("load", idle);
})();
