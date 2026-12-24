/* ============================================================
   SPARTACUS — ARENA 3D
   Real 3D objects for every element marked  data-a3="<model>".
   Styles: arena3d.css. No library, no model files, no textures.

     A  Guards            E  Models (sword, sabre, dummy, boards, belt,
     B  Maths                bag, gloves, helmet)
     C  Geometry          F  Renderer
     D  Shader            G  Stages, input, frame loop

   How it works
   - ONE hidden WebGL2 canvas draws every object on screen side by side, then
     one picture of it is shared out to a small 2D canvas inside each stage.
     One GPU context for the page, normal stacking and scrolling, nothing to
     keep in sync.
   - 30 pictures a second; as many as the screen shows while an object is
     being touched, none while the reader flicks past.
   - Starts after load, when the browser is idle. A model is built in a
     Web Worker the first time its stage comes near the screen.
   - Only on-screen stages are drawn. Hidden tab, or nobody there for a
     while: nothing runs.
   - If a frame is slow, resolution drops; if it stays slow, the objects
     hold still. If WebGL2 is missing or anything throws,
     the flat icon that was already there simply stays.
   - Reduced motion: each object is drawn once, as a still.
   ============================================================ */
(function () {
  "use strict";

  /* ---------- A · GUARDS ---------- */
  // This same file also runs as a Web Worker that only models the geometry (see F)
  var WORKER = typeof document === "undefined", hosts, reduced, fine, small, src, SP;
  if (!WORKER) {
    hosts = Array.prototype.slice.call(document.querySelectorAll("[data-a3]"));
    SP = window.SPScroll;                                   // ux.js: the one clock for the scroll
    if (!hosts.length || !SP) return;
    reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
    small = matchMedia("(max-width: 899px)").matches;
    src = document.currentScript && document.currentScript.src;
  }

  /* ---------- B · MATHS ---------- */
  var sin = Math.sin, cos = Math.cos, PI = Math.PI, abs = Math.abs, max = Math.max, min = Math.min, sqrt = Math.sqrt;
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function mix(a, b, t) { return a + (b - a) * t; }
  function sstep(a, b, x) { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }
  function len(x, y, z) { return sqrt(x * x + y * y + z * z); }
  function mul(a, b) {                                   // column-major 4×4
    var o = new Float32Array(16);
    for (var c = 0; c < 4; c++) for (var r = 0; r < 4; r++)
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    return o;
  }
  function all() { var m = arguments[0]; for (var i = 1; i < arguments.length; i++) m = mul(m, arguments[i]); return m; }
  function T(x, y, z) { return [1,0,0,0, 0,1,0,0, 0,0,1,0, x,y,z,1]; }
  function S(s) { return [s,0,0,0, 0,s,0,0, 0,0,s,0, 0,0,0,1]; }
  function RX(a) { var c = cos(a), s = sin(a); return [1,0,0,0, 0,c,s,0, 0,-s,c,0, 0,0,0,1]; }
  function RY(a) { var c = cos(a), s = sin(a); return [c,0,-s,0, 0,1,0,0, s,0,c,0, 0,0,0,1]; }
  function RZ(a) { var c = cos(a), s = sin(a); return [c,s,0,0, -s,c,0,0, 0,0,1,0, 0,0,0,1]; }
  function pt(m, p) {
    return [m[0]*p[0] + m[4]*p[1] + m[8]*p[2] + m[12], m[1]*p[0] + m[5]*p[1] + m[9]*p[2] + m[13], m[2]*p[0] + m[6]*p[1] + m[10]*p[2] + m[14]];
  }

  /* ---------- C · GEOMETRY ---------- */
  /* Material: colour (hex), metal, rough, pattern, sway.
     Patterns: 0 plain · 1 wood · 2 woven cloth · 3 leather · 4 brushed steel · 9 glowing */
  function M(hex, metal, rough, pat, sway) {
    var f = function (s) { return Math.pow(((hex >> s) & 255) / 255, 2.2); };
    return { c: [f(16), f(8), f(0)], m: metal || 0, r: rough === undefined ? 0.5 : rough, p: pat || 0, s: sway || 0 };
  }
  var GOLD = M(0xdca24a, 1, 0.24), GOLDW = M(0xb98236, 1, 0.38), STEEL = M(0xd9dde4, 1, 0.16, 4), DARKST = M(0x55585f, 1, 0.34),
      RED = M(0xc0141f, 0, 0.36, 3), REDCL = M(0xc8121f, 0, 0.85, 2, 1), BLACK = M(0x17171a, 0, 0.34, 3),
      WOOD = M(0xb57a42, 0, 0.5, 1), PINE = M(0xdcae72, 0, 0.62, 1), DWOOD = M(0x5b2f1a, 0, 0.42, 1), BONE = M(0xeae3d4, 0, 0.8, 2);

  function Geo() { this.v = []; this.i = []; this.n = 0; }
  var STRIDE = 15;                                       // pos3 nrm3 col3 metal rough pat sway uv2
  Geo.prototype.vert = function (p, n, m, sway, u, v) {
    this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], m.c[0], m.c[1], m.c[2], m.m, m.r, m.p, sway, u, v);
    return this.n++;
  };
  /* parametric surface f(u,v)→[x,y,z], u,v in 0…1. sway(u) weights the cloth motion */
  Geo.prototype.surf = function (f, nu, nv, mat, tu, tv, sway) {
    var base = this.n, e = 1e-3, i, j;
    for (i = 0; i <= nu; i++) for (j = 0; j <= nv; j++) {
      var u = i / nu, v = j / nv, uc = clamp(u, e, 1 - e), vc = clamp(v, e, 1 - e);
      var a = f(uc - e, vc), b = f(uc + e, vc), c = f(uc, vc - e), d = f(uc, vc + e);
      var ax = b[0]-a[0], ay = b[1]-a[1], az = b[2]-a[2], bx = d[0]-c[0], by = d[1]-c[1], bz = d[2]-c[2];
      var nx = ay*bz - az*by, ny = az*bx - ax*bz, nz = ax*by - ay*bx, l = len(nx, ny, nz) || 1;
      this.vert(f(u, v), [nx/l, ny/l, nz/l], typeof mat === "function" ? mat(u, v) : mat, sway ? sway(u, v) : 0, u * (tu || 1), v * (tv || 1));
    }
    for (i = 0; i < nu; i++) for (j = 0; j < nv; j++) {
      var q = base + i * (nv + 1) + j;
      this.i.push(q, q + 1, q + nv + 1, q + 1, q + nv + 2, q + nv + 1);
    }
    return this;
  };
  /* turned profile around Y: [[r,y],…]; every segment keeps a crisp edge */
  Geo.prototype.lathe = function (prof, mat, m, seg) {
    for (var k = 0; k < prof.length - 1; k++) (function (g, a, b) {
      g.surf(function (u, v) {
        var r = mix(a[0], b[0], u), t = v * PI * 2, p = [r * cos(t), mix(a[1], b[1], u), r * sin(t)];
        return m ? pt(m, p) : p;
      }, 1, seg || 40, mat, abs(b[1] - a[1]) * 2, 6);
    })(this, prof[k], prof[k + 1]);
    return this;
  };
  /* smooth turned shape, r(u) and y(u) */
  Geo.prototype.turn = function (r, y, nu, mat, m, seg) {
    return this.surf(function (u, v) {
      var t = v * PI * 2, p = [r(u) * cos(t), y(u), r(u) * sin(t)]; return m ? pt(m, p) : p;
    }, nu, seg || 36, mat, 2, 6);
  };
  /* box with bevelled edges */
  Geo.prototype.box = function (w, h, d, r, mat, m) {
    var H = [w / 2, h / 2, d / 2], g = this;
    for (var f = 0; f < 6; f++) (function (ax, sg) {
      var a = (ax + 1) % 3, b = (ax + 2) % 3, base = g.n, i, j;
      var grid = function (L) { return [-L, -L + r * 0.3, -L + r, L - r, L - r * 0.3, L]; }, A = grid(H[a]), B = grid(H[b]);
      for (i = 0; i < 6; i++) for (j = 0; j < 6; j++) {
        var p = [0, 0, 0], q = [0, 0, 0], n = [0, 0, 0], k;
        p[ax] = sg * H[ax]; p[a] = A[i]; p[b] = B[j];
        for (k = 0; k < 3; k++) { q[k] = clamp(p[k], -H[k] + r, H[k] - r); n[k] = p[k] - q[k]; }
        var l = len(n[0], n[1], n[2]) || 1;
        for (k = 0; k < 3; k++) { n[k] /= l; p[k] = q[k] + n[k] * r; }
        if (m) { var o = pt(m, [0, 0, 0]), z = pt(m, n); p = pt(m, p); n = [z[0]-o[0], z[1]-o[1], z[2]-o[2]]; }
        g.vert(p, n, mat, 0, A[i] * 2, B[j] * 2);
      }
      for (i = 0; i < 5; i++) for (j = 0; j < 5; j++) { var s = base + i * 6 + j; g.i.push(s, s + 1, s + 6, s + 1, s + 7, s + 6); }
    })(f >> 1, f & 1 ? 1 : -1);
    return this;
  };
  /* flat strap / tube swept along path(u); w,t = half width and thickness; `up` sets the width direction */
  Geo.prototype.sweep = function (path, up, w, t, nu, nv, mat, tu, sway) {
    var W = typeof w === "function" ? w : function () { return w; }, H = typeof t === "function" ? t : function () { return t; };
    return this.surf(function (u, v) {
      var p = path(u), q = path(u + 0.002), dx = q[0]-p[0], dy = q[1]-p[1], dz = q[2]-p[2], l = len(dx, dy, dz) || 1;
      dx /= l; dy /= l; dz /= l;
      var U = typeof up === "function" ? up(u) : up, k = U[0]*dx + U[1]*dy + U[2]*dz;
      var ux = U[0]-k*dx, uy = U[1]-k*dy, uz = U[2]-k*dz; l = len(ux, uy, uz) || 1; ux /= l; uy /= l; uz /= l;
      var nx = dy*uz - dz*uy, ny = dz*ux - dx*uz, nz = dx*uy - dy*ux;
      var a = v * PI * 2, c = cos(a), s = sin(a), sq = 0.45;           // super-ellipse: a strap with soft edges
      var cw = (c < 0 ? -1 : 1) * Math.pow(abs(c), sq) * W(u), ch = (s < 0 ? -1 : 1) * Math.pow(abs(s), sq) * H(u);
      return [p[0] + ux*cw + nx*ch, p[1] + uy*cw + ny*ch, p[2] + uz*cw + nz*ch];
    }, nu, nv || 16, mat, tu || 8, 4, sway);
  };
  /* skin of a distance field (surface nets), evaluated only near the surface */
  Geo.prototype.net = function (sdf, lo, hi, s, matAt) {
    var N = [0, 1, 2].map(function (k) { return Math.ceil((hi[k] - lo[k]) / s) + 1; });
    var nx = N[0], ny = N[1], nz = N[2], F = new Float32Array(nx * ny * nz).fill(9), B = 4, x, y, z, i;
    for (z = 0; z < nz; z += B) for (y = 0; y < ny; y += B) for (x = 0; x < nx; x += B) {
      var h = B / 2, d0 = sdf(lo[0] + (x + h) * s, lo[1] + (y + h) * s, lo[2] + (z + h) * s);
      if (abs(d0) > B * s * 1.7) { if (d0 < 0) d0 = -9; else continue; } else d0 = null;
      for (var c = z; c < min(z + B, nz); c++) for (var b = y; b < min(y + B, ny); b++) for (var a = x; a < min(x + B, nx); a++)
        F[a + nx * (b + ny * c)] = d0 === null ? sdf(lo[0] + a * s, lo[1] + b * s, lo[2] + c * s) : d0;
    }
    var id = new Int32Array(nx * ny * nz).fill(-1), sx = 1, sy = nx, sz = nx * ny, E = s * 0.95;
    for (z = 0; z < nz - 1; z++) for (y = 0; y < ny - 1; y++) for (x = 0; x < nx - 1; x++) {
      i = x + sy * y + sz * z;
      var px = 0, py = 0, pz = 0, n = 0, neg = 0;
      for (var k = 0; k < 8; k++) if (F[i + (k & 1) + (k >> 1 & 1) * sy + (k >> 2) * sz] < 0) neg++;
      if (!neg || neg === 8) continue;
      for (var e = 0; e < 12; e++) {
        var ax = e >> 2, lo1 = e & 1, lo2 = e >> 1 & 1, o = [0, 0, 0];
        o[(ax + 1) % 3] = lo1; o[(ax + 2) % 3] = lo2;
        var ia = i + o[0] + o[1] * sy + o[2] * sz, ib = ia + [sx, sy, sz][ax], fa = F[ia], fb = F[ib];
        if ((fa < 0) === (fb < 0)) continue;
        o[ax] = clamp(fa / (fa - fb), 0, 1); px += o[0]; py += o[1]; pz += o[2]; n++;
      }
      var P = [lo[0] + (x + px / n) * s, lo[1] + (y + py / n) * s, lo[2] + (z + pz / n) * s];
      var gx = sdf(P[0]+E, P[1], P[2]) - sdf(P[0]-E, P[1], P[2]), gy = sdf(P[0], P[1]+E, P[2]) - sdf(P[0], P[1]-E, P[2]),
          gz = sdf(P[0], P[1], P[2]+E) - sdf(P[0], P[1], P[2]-E), l = len(gx, gy, gz) || 1, Q = [gx/l, gy/l, gz/l];
      // darken creases: how much open space is there just above the surface?
      var ao = clamp(sdf(P[0] + Q[0]*0.1, P[1] + Q[1]*0.1, P[2] + Q[2]*0.1) / 0.1, 0.12, 1), m0 = matAt(P, Q);
      id[i] = this.vert(P, Q, { c: [m0.c[0]*ao, m0.c[1]*ao, m0.c[2]*ao], m: m0.m, r: m0.r, p: m0.p }, 0, P[0] * 2, P[1] * 2);
    }
    for (z = 1; z < nz - 1; z++) for (y = 1; y < ny - 1; y++) for (x = 1; x < nx - 1; x++) {
      i = x + sy * y + sz * z;
      var st = [sx, sy, sz];
      for (var q = 0; q < 3; q++) {
        if ((F[i] < 0) === (F[i + st[q]] < 0)) continue;
        var u = st[(q + 1) % 3], v = st[(q + 2) % 3], A = id[i - u - v], Bq = id[i - v], C = id[i], D = id[i - u];
        if (A < 0 || Bq < 0 || C < 0 || D < 0) continue;
        this.i.push(A, Bq, C, A, C, D);
      }
    }
    return this;
  };

  /* ---------- D · SHADER ---------- */
  /* Lit by a small procedural "photo studio": warm softbox overhead, lacquer-red
     strip behind left, cool strip right. Reflections read it directly, so metal
     looks like metal without an image file. */
  var VS = "#version 300 es\n" +
    "layout(location=0) in vec3 aP;layout(location=1) in vec3 aN;layout(location=2) in vec3 aC;layout(location=3) in vec4 aM;layout(location=4) in vec2 aU;" +
    "uniform mat4 uM,uV;uniform float uT,uW;out vec3 vP,vN,vC,vO;out vec4 vM;out vec2 vU;" +
    "void main(){vec3 p=aP;float s=aM.w;" +
    "p.x+=s*(sin(uT*1.9+p.y*3.2+p.z*2.)*.055+uW*.22);p.z+=s*sin(uT*1.4+p.y*4.1+p.x*2.)*.05;" +
    "vec4 w=uM*vec4(p,1.);vP=w.xyz;vN=mat3(uM)*aN;vC=aC;vM=aM;vU=aU;vO=aP;gl_Position=uV*w;}";
  var FS = "#version 300 es\nprecision highp float;" +
    "in vec3 vP,vN,vC,vO;in vec4 vM;in vec2 vU;uniform vec3 uE;uniform float uK;out vec4 o;" +
    "float h1(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}" +
    "float ns(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);" +
    "return mix(mix(mix(h1(i),h1(i+vec3(1,0,0)),f.x),mix(h1(i+vec3(0,1,0)),h1(i+vec3(1,1,0)),f.x),f.y)," +
    "mix(mix(h1(i+vec3(0,0,1)),h1(i+vec3(1,0,1)),f.x),mix(h1(i+vec3(0,1,1)),h1(i+vec3(1,1,1)),f.x),f.y),f.z);}" +
    "vec3 env(vec3 d,float r){" +
    "vec3 c=mix(vec3(.010,.009,.012),vec3(.075,.068,.07),smoothstep(-.5,1.,d.y));" +
    "float b=.10+r*.75,g=1./(1.+r*2.4);" +
    "c+=vec3(1.,.90,.74)*5.2*g*smoothstep(.80-b,.80+b*.35,dot(d,normalize(vec3(.35,.85,.45))));" +
    "c+=vec3(1.,.07,.09)*4.2*g*smoothstep(.72-b,.72+b*.4,dot(d,normalize(vec3(-.92,.12,-.18))));" +
    "float st=1.-smoothstep(.07,.07+b,abs(d.x-.74));c+=vec3(.74,.84,1.)*2.4*g*st*smoothstep(-.5,.3,d.z+.35);" +
    "c+=vec3(1.,.62,.28)*.42*smoothstep(.1,-1.,d.y);" +
    "return c;}" +
    "void main(){vec3 V=normalize(uE-vP),N=normalize(vN);if(dot(N,V)<0.)N=-N;" +
    "float me=vM.x,ro=vM.y,pt=vM.z;vec3 al=vC;float h=0.;" +
    "if(pt>8.5){o=vec4(al*uK*3.,1.);o.rgb=pow(o.rgb/(1.+o.rgb),vec3(1./2.2));return;}" +
    "if((pt>.5&&pt<1.5)||pt>4.5){vec3 q=pt>4.5?vO.yxz*vec3(1.6,1.,1.):vO;float g=ns(q*vec3(7.,.9,7.)+3.)*.62+ns(q*vec3(30.,1.6,30.))*.38;" +
    "float l=.5+.5*sin(g*26.);al*=mix(.78,1.08,l);ro+=.08*l;h=g*.006;}" +
    "else if(pt>1.5&&pt<2.5){vec2 q=vU*vec2(9.,5.);float fd=1.-smoothstep(.12,.42,max(fwidth(q.x),fwidth(q.y)));float w=sin(q.x*6.283)*.5+sin(q.y*6.283)*.5;h=w*.0022*fd;al*=(.86+.14*ns(vO*9.))*(1.+.07*w*fd);}" +
    "else if(pt>2.5&&pt<3.5){h=ns(vO*46.)*.0022+ns(vO*5.)*.004;al*=.92+.14*ns(vO*6.);}" +
    "else if(pt>3.5&&pt<4.5){ro+=.10*ns(vec3(vO.x*90.,vO.y*3.,vO.z*90.));}" +
    "if(h!=0.){vec3 dx=dFdx(vP),dy=dFdy(vP),r1=cross(dy,N),r2=cross(N,dx);float dt=dot(dx,r1);" +
    "vec3 g=sign(dt)*(dFdx(h)*r1+dFdy(h)*r2);N=normalize(abs(dt)*N-g);}" +
    "vec3 R=reflect(-V,N);float nv=max(dot(N,V),.0);" +
    "vec3 f0=mix(vec3(.045),al,me),F=f0+(max(vec3(1.-ro),f0)-f0)*pow(1.-nv,5.);" +
    "vec3 df=vec3(1.,.92,.8)*1.75*max(dot(N,normalize(vec3(.35,.8,.5)))*.8+.2,0.)" +
    "+vec3(1.,.1,.1)*1.1*pow(max(dot(N,normalize(vec3(-.9,.1,-.25))),0.),1.4)" +
    "+vec3(.7,.82,1.)*.5*max(dot(N,normalize(vec3(.85,.0,.3))),0.)+vec3(.10,.09,.095);" +
    "vec3 c=al*(1.-me)*df*.62+env(R,ro)*F;" +
    "c+=vec3(1.,.16,.14)*pow(1.-nv,3.5)*.35*max(-N.x*.7+.3,0.);" +
    "c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);o=vec4(pow(clamp(c,0.,1.),vec3(1./2.2)),1.);}";

  /* ---------- E · MODELS ---------- */
  /* build() → list of Geo (one per moving part).
     pose(s) → { root, parts:[matrix…], glow }.  s: t time · c 1 when the stage is centred,
     0 at the edge · k signed offset −1…1 · h hover 0…1 · v scroll speed · in arrival 0…1 */
  var I = S(1);
  function bladeFacets(g, L, hw, th, ridge, bend, mat) {      // 4 flat facets, spine → edges → point
    var W = function (u) { return hw(u) * sqrt(max(0, 1 - Math.pow(max(0, (u - 0.93) / 0.07), 2))); };
    [[-1, 1], [1, 1], [-1, -1], [1, -1]].forEach(function (q) {
      g.surf(function (u, v) {
        var w = W(u), r = ridge(u);
        return [bend(u) + mix(r * w, q[0] * w, v), u * L, q[1] * th * (1 - v) * (0.35 + 0.65 * w / hw(0))];
      }, 48, 1, mat, 1, 1);
    });
  }
  function tassel(g, x, y, z, n, L, mat) {
    for (var i = 0; i < n; i++) (function (a, r, l) {
      g.sweep(function (u) { return [x + cos(a) * r * (0.35 + u * 0.65), y - u * l, z + sin(a) * r * (0.35 + u * 0.65)]; },
        [1, 0, 0.01], 0.009, 0.009, 10, 5, mat, 1, function (u) { return u * u * 1.4; });
    })(i * 2.4, 0.075 * sqrt((i + 1) / n), L * (0.86 + 0.14 * sin(i * 7.3)));
  }

  var MODELS = {
    /* Wushu straight sword: double edge, gold guard and pommel, red tassel */
    jian: {
      fit: 1.72, slim: 2.2,             // slim: how much narrower than tall its stage may be
      build: function () {
        var g = new Geo(), t = new Geo();
        bladeFacets(g, 1.95, function (u) { return 0.064 - 0.016 * u; }, 0.017, function () { return 0; }, function () { return 0; }, STEEL);
        // winged guard
        g.surf(function (u, v) {
          var a = v * PI * 2, s = u * 2 - 1, w = s * 0.2, e = sqrt(max(0, 1 - s * s * s * s));
          return [w, -0.035 + 0.075 * s * s + cos(a) * (0.05 + 0.02 * abs(s)) * e, sin(a) * 0.05 * e];
        }, 26, 20, GOLD);
        g.lathe([[0.034, -0.08], [0.04, -0.11], [0.036, -0.14]], GOLD);
        g.turn(function (u) { return 0.034 + 0.008 * sin(u * PI) + 0.0035 * abs(sin(u * PI * 13)); }, function (u) { return -0.14 - u * 0.36; }, 78, DWOOD, null, 24);
        g.lathe([[0.034, -0.5], [0.05, -0.525], [0.05, -0.545], [0.036, -0.565]], GOLD);
        g.turn(function (u) { return 0.062 * sqrt(max(0, sin(u * PI))); }, function (u) { return -0.56 - u * 0.1; }, 14, GOLD, null, 24);
        t.sweep(function (u) { return [0.0, -0.655 - u * 0.12, 0]; }, [1, 0, 0], 0.008, 0.008, 6, 6, REDCL, 1);
        t.turn(function (u) { return 0.026 * sqrt(max(0, sin(u * PI))) + 0.012; }, function (u) { return -0.77 - u * 0.06; }, 8, GOLD, null, 16);
        tassel(t, 0, -0.82, 0, 44, 0.42, REDCL);
        return [g, t];
      },
      pose: function (s) {
        var d = 1 - s.in;
        return { root: all(T(0, -0.42 + d * 2.2, 0), RZ(-0.2 + s.px * 0.05), RY(0.5 + sin(s.t * 0.45) * 0.42 + s.px * 0.7 + d * 5 + s.drag), RX(s.py * 0.12)), parts: [I, all(T(0, -0.655, 0), RZ(0.2 - s.px * 0.05 + sin(s.t * 1.3) * 0.05), T(0, 0.655, 0))] };
      }
    },
    /* Broadsword: one curved edge, disc guard, red scarf */
    dao: {
      fit: 1.2,
      build: function () {
        var g = new Geo(), c = new Geo(), bend = function (u) { return 0.05 * u - 0.24 * u * u; };
        var hw = function (u) { return 0.082 + 0.052 * sstep(0.25, 0.8, u) - 0.05 * sstep(0.84, 1, u); };
        bladeFacets(g, 1.42, hw, 0.02, function () { return -0.55; }, bend, STEEL);
        g.turn(function (u) { return mix(0.03, 0.165, sin(u * PI)); }, function (u) { return -0.045 + u * 0.05; }, 12, GOLD, null, 40);
        g.turn(function (u) { return 0.036 + 0.004 * abs(sin(u * PI * 9)); }, function (u) { return -0.04 - u * 0.36; }, 60, M(0x7d0c14, 0, 0.7, 2), all(T(0, 0, 0), RZ(0.06)), 22);
        g.turn(function (u) { return 0.056 * sqrt(max(0, sin(u * PI))); }, function (u) { return -0.39 - u * 0.1; }, 14, GOLD, all(T(0, 0, 0), RZ(0.06)), 22);
        [-1, 1].forEach(function (q) {
          c.surf(function (u, v) {
            var w = (0.05 + 0.13 * u) * (v - 0.5) * 2, f = sin(u * 7 + v * 5 + q) * 0.05 * u;
            return [0.03 + q * (0.05 + u * 0.12) + w * 0.8, -0.47 - u * 0.56 - abs(v - 0.5) * 0.06 * u, f + w * 0.4 * q];
          }, 26, 14, REDCL, 5, 2, function (u) { return u * 1.5; });
        });
        return [g, c];
      },
      pose: function (s) {
        var cut = s.k * 1.15;                              // the card's travel swings the blade through an arc
        return { root: all(RZ(-0.62 + cut * 0.8 - s.h * 0.35), RY(0.45 + sin(s.t * 0.5) * 0.28 + s.px * 0.5 + s.h * 0.8 + s.drag), RX(0.05 + s.py * 0.2), T(0.06, -0.22, 0)), parts: [I, I], wind: cut * 0.6 + s.v };
      }
    },
    /* Wooden dummy: trunk, three arms, bent leg, frame */
    dummy: {
      fit: 1.4,
      build: function () {
        var g = new Geo(), arm = function (y, yaw, tilt, L) {
          var m = all(T(0, y, 0), RY(yaw), RX(PI / 2 + tilt));
          g.lathe([[0.062, 0], [0.058, L * 0.45], [0.036, L - 0.02], [0.022, L], [0, L]], WOOD, m, 22);
        };
        g.lathe([[0, 1.1], [0.2, 1.1], [0.225, 1.075], [0.225, 0.62], [0.205, 0.6], [0.205, 0.5], [0.225, 0.48], [0.225, -0.93], [0.2, -0.95], [0, -0.95]], WOOD, null, 44);
        arm(0.4, 0.36, -0.03, 0.74); arm(0.28, -0.36, -0.03, 0.74); arm(-0.06, 0, 0.0, 0.7);
        // leg: thigh out and down, shin straight down
        g.lathe([[0.068, 0], [0.068, 0.5], [0, 0.5]], WOOD, all(T(0, -0.36, 0.08), RX(PI / 2 + 0.62)), 22);
        g.lathe([[0, 0], [0.066, 0.01], [0.05, 0.42], [0, 0.43]], WOOD, all(T(0, -0.6, 0.47), RX(PI - 0.12)), 22);
        // frame
        [0.78, -0.72].forEach(function (y) { g.box(1.36, 0.075, 0.1, 0.014, DWOOD, T(0, y, -0.17)); });
        [-0.62, 0.62].forEach(function (x) { g.box(0.1, 2.16, 0.1, 0.014, DWOOD, T(x, 0.03, -0.26)); });
        [0.55, -0.88].forEach(function (y) { g.lathe([[0.229, y], [0.229, y + 0.035]], GOLDW, null, 44); });
        return [g];
      },
      pose: function (s) { return { root: all(T(0, -0.05, 0), RX(0.1 + s.py * 0.1), RY(-0.55 + s.k * 0.7 + sin(s.t * 0.4) * 0.22 + s.px * 0.5 + s.h * 0.45 + s.drag)), parts: [I] }; }
    },
    /* Three pine boards across two blocks. They break as the card reaches the centre */
    boards: {
      fit: 1.06,
      build: function () {
        var parts = [], W = 0.72, D = 0.4, th = 0.06;
        var jag = function (z, y, q) { return 0.045 * sin(z * 23 + q * 2) + 0.03 * sin(z * 51 + y * 40 + q) + 0.05 * sin(y * 34 + q * 4); };
        for (var b = 0; b < 3; b++) [-1, 1].forEach(function (sd) {
          var g = new Geo(), wood = M([0xdcae72, 0xd2a064, 0xe3b981][b], 0, 0.6, 5), core = M(0xf0cf98, 0, 0.85, 5);
          var x = function (u, z, y) { return mix(sd * W, jag(z, y, b), u); };
          var put = function (f, nu, nv, m) { g.surf(f, nu, nv, m, 1, 1); };
          put(function (u, v) { var z = mix(-D, D, v); return [x(u, z, th), th, z]; }, 10, 40, wood);
          put(function (u, v) { var z = mix(-D, D, v); return [x(u, z, -th), -th, z]; }, 10, 40, wood);
          put(function (u, v) { return [x(u, D, mix(-th, th, v)), mix(-th, th, v), D]; }, 10, 4, wood);
          put(function (u, v) { return [x(u, -D, mix(-th, th, v)), mix(-th, th, v), -D]; }, 10, 4, wood);
          put(function (u, v) { return [sd * W, mix(-th, th, u), mix(-D, D, v)]; }, 2, 6, wood);
          put(function (u, v) { var y = mix(-th, th, u), z = mix(-D, D, v); return [jag(z, y, b), y, z]; }, 5, 44, core);
          parts.push(g);
        });
        var f = new Geo(), stone = M(0x54535a, 0, 0.92, 3);
        [-1, 1].forEach(function (q) { f.box(0.24, 0.46, 0.84, 0.03, stone, T(q * 0.62, -0.42, 0)); });
        parts.push(f);
        for (var i = 0; i < 9; i++) { var c = new Geo(); c.box(0.13 - i * 0.006, 0.016, 0.03, 0.005, PINE); parts.push(c); }
        return parts;
      },
      pose: function (s) {
        var hit = clamp(sstep(0.62, 0.93, s.c) + s.h * 0.9, 0, 1), parts = [], b, i;
        for (b = 0; b < 3; b++) [-1, 1].forEach(function (q) {
          var y = -0.12 + b * 0.135, a = -q * hit * (0.62 - b * 0.07);       // each half hinges on its block
          parts.push(all(T(q * 0.6, y - 0.02 * hit, 0), RZ(-a), T(-q * 0.6, 0, 0), T(q * hit * 0.03, 0, 0)));
        });
        parts.push(I);
        for (i = 0; i < 9; i++) {
          var an = i * 2.4, e = 1 - Math.pow(1 - hit, 2);
          parts.push(hit < 0.02 ? S(0) : all(T(cos(an) * 0.5 * e, 0.2 + (0.32 + 0.3 * sin(i * 5)) * e + sin(s.t * 1.1 + i) * 0.02, sin(an) * 0.45 * e), RZ(an + e * 4), RX(an * 2 + s.t * 0.4)));
        }
        return { root: all(T(0, 0.12, 0), RX(0.42 + s.py * 0.15), RY(0.5 + s.k * 0.35 + s.px * 0.4 + sin(s.t * 0.4) * 0.08 + s.drag)), parts: parts };
      }
    },
    /* Knotted belt */
    belt: {
      fit: 1.14,
      build: function () {
        var g = new Geo(), L = new Geo(), R = new Geo(), C = M(0xf1ece0, 0, 0.82, 2), B = M(0x141416, 0, 0.6, 2);
        // round the waist, two layers, crossing slightly at the front
        [0, 1].forEach(function (k) {
          g.sweep(function (u) { var a = PI * 0.5 + 0.1 + u * (PI * 2 - 0.2), r = 1 + k * 0.05;
            return [cos(a) * 0.84 * r, 0.3 + (k ? 0.03 : -0.02) + 0.05 * sin(a * 2 + k) , sin(a) * 0.5 * r - 0.06]; }, [0, 1, 0], 0.105, 0.017, 90, 18, C, 9);
        });
        // the knot: two wraps pulled through each other
        g.sweep(function (u) { var a = u * PI * 2; return [0.03 + cos(a) * 0.05, 0.31 + sin(a) * 0.15, 0.5 + cos(a) * 0.075]; }, [1, 0.35, 0], 0.115, 0.026, 40, 18, C, 2);
        g.sweep(function (u) { return [mix(-0.2, 0.2, u), 0.29 + 0.1 * (u - 0.5), 0.55 + 0.055 * sin(u * PI)]; }, [0.1, 1, 0], function (u) { return 0.085 + 0.02 * cos(u * PI * 2); }, 0.032, 20, 18, C, 1);
        [[L, -1], [R, 1]].forEach(function (q) {
          var d = q[1], path = function (u) { return [d * (0.08 + 0.36 * u + 0.1 * sin(u * PI)), 0.26 - u * 0.98, 0.52 + 0.16 * sin(u * 2.6) - 0.06 * u]; };
          q[0].sweep(path, [1, 0.3 * d, 0.15 * d], 0.1, 0.018, 60, 18, function (u) { return u > 0.86 && u < 0.955 ? B : C; }, 5, function (u) { return u * u * 0.9; });
          q[0].surf(function (u, v) {                                      // closed end of the strap
            var p = path(1), a = v * PI * 2; return [p[0] + cos(a) * 0.09 * u, p[1] + 0.03 * d * cos(a) * u, p[2] + sin(a) * 0.015 * u]; }, 2, 14, C, 1, 1, function () { return 0.9; });
        });
        return [g, L, R];
      },
      pose: function (s) { var w = sin(s.t * 1.1) * 0.04 + s.v * 0.4; return { root: all(T(0, 0.12, 0), RX(0.3 + s.py * 0.12), RY(s.k * 0.6 + sin(s.t * 0.45) * 0.22 + s.px * 0.45 + s.h * 0.35 + s.drag)), parts: [I, all(T(0, 0.26, 0), RZ(-w - s.h * 0.14), T(0, -0.26, 0)), all(T(0, 0.26, 0), RZ(w + s.h * 0.14), T(0, -0.26, 0))], wind: s.v }; }
    },
    /* Heavy bag on four chains */
    bag: {
      fit: 1.3, slim: 2.3,
      build: function () {
        var g = new Geo(), r = 0.33;
        g.turn(function (u) { return r + 0.008 * sin(u * PI * 5) - 0.055 * (Math.pow(1 - u, 22) + Math.pow(u, 22)); }, function (u) { return 0.5 - u * 1.5; }, 60, function (u) {
          return u < 0.11 || (u > 0.47 && u < 0.6) || u > 0.9 ? BLACK : RED; }, null, 48);
        g.lathe([[r - 0.055, 0.5], [0, 0.515]], BLACK, null, 40); g.lathe([[r - 0.055, -1], [0, -1.02]], BLACK, null, 40);
        [0.325, -0.21, -0.405, -0.85].forEach(function (y) { g.turn(function (u) { return r + 0.006 + 0.006 * sin(u * PI); }, function (u) { return y + 0.012 - u * 0.024; }, 4, GOLDW, null, 48); });
        // seam lacing down the front
        for (var i = 0; i < 9; i++) g.box(0.07, 0.012, 0.012, 0.004, BONE, all(RY(0.5), T(0, 0.23 - i * 0.045, r + 0.008), RZ(i % 2 ? 0.5 : -0.5)));
        for (var k = 0; k < 4; k++) (function (a) {
          var A = [cos(a) * 0.27, 0.49, sin(a) * 0.27], Z = [0, 1.02, 0], n = 9;
          for (var j = 0; j < n; j++) {
            var f = (j + 0.5) / n, c = [mix(A[0], Z[0], f), mix(A[1], Z[1], f), mix(A[2], Z[2], f)];
            g.surf(function (u, v) {                                       // one link
              var p = u * PI * 2, q = v * PI * 2, R = 0.024 + 0.008 * cos(q), y = sin(p) * (R + 0.018), x = cos(p) * R, z = 0.008 * sin(q);
              return pt(all(T(c[0], c[1], c[2]), RY(-a), RZ(0.47), RY(j % 2 ? PI / 2 : 0)), [x, y, z]);
            }, 14, 7, STEEL);
          }
        })(k * PI / 2 + PI / 4);
        g.surf(function (u, v) { var p = u * PI * 2, q = v * PI * 2, R = 0.05 + 0.014 * cos(q); return [cos(p) * R, 1.08 + sin(p) * R, 0.014 * sin(q)]; }, 26, 10, GOLD);
        return [g];
      },
      pose: function (s) {
        var sw = sin(s.t * 1.25) * 0.05 + s.v * 0.55 + s.k * 0.12 + s.jolt * sin(s.t * 6) * 0.2;
        return { root: all(T(0, 1.1, 0), RZ(sw), RX(0.05 + s.jolt * cos(s.t * 6) * 0.1), T(0, -1.1, 0), RY(0.1 + s.k * 0.9 + s.px * 0.5 + sin(s.t * 0.3) * 0.2 + s.drag)), parts: [I] };
      }
    },
    /* Pair of boxing gloves */
    gloves: {
      fit: 1.02,
      build: function () {
        var g = new Geo();
        var el = function (x, y, z, a, b, c) { var k = len(x / a, y / b, z / c); return (k - 1) * min(a, b, c) * (k < 1 ? 1 : 1 / max(1, k * 0.55)); };
        var smin = function (a, b, k) { var h = clamp(0.5 + 0.5 * (b - a) / k, 0, 1); return mix(b, a, h) - k * h * (1 - h); };
        var cap = function (x, y, z, A, B, r) { var bx = B[0]-A[0], by = B[1]-A[1], bz = B[2]-A[2], h = clamp(((x-A[0])*bx + (y-A[1])*by + (z-A[2])*bz) / (bx*bx + by*by + bz*bz), 0, 1); return len(x-A[0]-bx*h, y-A[1]-by*h, z-A[2]-bz*h) - r; };
        var sdf = function (x, y, z) {
          var d = el(x, y - 0.3, z - 0.02, 0.36, 0.4, 0.3);                       // padded fist
          d = smin(d, el(x + 0.01, y - 0.44, z - 0.18, 0.34, 0.27, 0.25), 0.09);     // knuckle roll
          d = smin(d, cap(x, y, z, [0, -0.32, -0.02], [0, 0.1, -0.02], 0.225), 0.16);  // wrist
          d = max(d, -(cap(x, y, z, [-0.26, 0.1, 0.32], [0.26, 0.1, 0.32], 0.035)));  // palm fold
          var th = cap(x, y, z, [0.29, -0.06, 0.08], [0.33, 0.27, 0.25], 0.12);         // thumb
          return smin(d, th, 0.035);
        };
        g.net(sdf, [-0.5, -0.62, -0.42], [0.52, 0.78, 0.5], 0.024, function (p) { return p[1] < -0.2 ? BLACK : RED; });
        g.lathe([[0.232, -0.24], [0.245, -0.25], [0.262, -0.62], [0.25, -0.64], [0.2, -0.64], [0.19, -0.5]], BONE, T(0, 0, -0.02), 44);
        g.lathe([[0.25, -0.235], [0.262, -0.25], [0.262, -0.275], [0.25, -0.29]], GOLD, T(0, 0, -0.02), 44);
        g.lathe([[0.264, -0.585], [0.274, -0.595], [0.274, -0.625], [0.262, -0.635]], GOLD, T(0, 0, -0.02), 44);
        return [g, g];
      },
      pose: function (s) {
        var a = Math.pow(max(0, sin(s.t * 1.5)), 6), b = Math.pow(max(0, sin(s.t * 1.5 + PI)), 6), hv = s.h * 0.2;
        var m = function (q, j) { return all(T(q * (0.4 - j * 0.05), q * 0.09 + j * 0.05, (j - 0.1) * 0.5 + hv), RZ(q * (0.26 - j * 0.12)), RY(q * 0.55), RX(0.5 + j * 0.3), q < 0 ? I : [-1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1], S(0.84)); };
        return { root: all(RX(0.08 + s.py * 0.15), RY(s.k * 0.7 + s.px * 0.5 + sin(s.t * 0.5) * 0.12 + s.drag)), parts: [m(-1, a), m(1, b)] };
      }
    },
    /* The Spartan helmet from the academy logo: gold, slit eyes, tall crest */
    helmet: {
      fit: 1.3,
      build: function () {
        var g = new Geo(), c = new Geo(), th = 0.05;
        var head = function (x, y, z) {
          var yy = y > 0 ? y / 0.8 : y / 1.5, w = 0.6 - 0.05 * sstep(0, -0.9, y), zz = z > 0 ? 0.72 : 0.7;
          var k = len(x / w, yy, z / zz), pinch = 0.07 * sstep(-0.05, 0.7, z) * sstep(0.12, 0, abs(x));      // centre ridge
          return (k - 1) * 0.6 - pinch * sstep(-0.9, 0.3, y);
        };
        var hole = function (x, y, z) {
          if (z < 0) return 1;
          var ax = abs(x), ex = ax - 0.25, ey = y - 0.02 - ex * 0.42;                                       // slanted eye
          var eye = max(abs(ex) - 0.17, abs(ey + 0.02) - 0.075 + ex * 0.12);
          var slit = max(ax - (0.045 + 0.1 * sstep(-0.35, -1, y)), y + 0.27);                              // mouth opening
          return min(eye, slit);
        };
        var hem = function (y, z) { return (z > 0 ? mix(-0.62, -1.02, sstep(0, 0.6, z)) : mix(-0.62, -0.74, sstep(0, -0.6, z))) - y; };
        var smax = function (a, b, k) { var h = clamp(0.5 - 0.5 * (b - a) / k, 0, 1); return mix(b, a, h) + k * h * (1 - h); };
        var sdf = function (x, y, z) {
          var h = hole(x, y, z), b = hem(y, z), o = head(x, y, z);
          var lift = max(1 - sstep(0.035, 0.075, h), 1 - sstep(0.04, 0.08, -b)) * 0.03;                      // rolled border
          if (z > 0) lift = max(lift, 0.034 * (1 - sstep(0.018, 0.05, abs(y - 0.25 - 0.12 * abs(x)))) * (1 - sstep(0.42, 0.52, abs(x))));   // brow
          return smax(smax(max(o - lift, -(o + th)), -h, 0.022), b, 0.022);
        };
        var inside = M(0x0a090b, 0, 0.9);
        g.net(sdf, [-0.74, -1.14, -0.82], [0.74, 0.92, 0.9], 0.021, function (p) {
          var d = head(p[0], p[1], p[2]); return d < -th * 0.72 ? inside : d > 0.014 ? GOLD : GOLDW; });
        // darkness inside, and two embers where the eyes are
        g.surf(function (u, v) { var a = u * PI, b = v * PI * 2; return [sin(a) * cos(b) * 0.47, cos(a) * 0.72 - 0.1, sin(a) * sin(b) * 0.54]; }, 20, 28, M(0x050506, 0, 1));
        [-1, 1].forEach(function (q) { g.surf(function (u, v) { var a = u * PI, b = v * PI * 2; return [q * 0.24 + sin(a) * cos(b) * 0.075, 0.015 + cos(a) * 0.022 + sin(a) * cos(b) * q * 0.03, 0.5 + sin(a) * sin(b) * 0.03]; }, 10, 14, M(0xff1a16, 0, 1, 9)); });
        // crest: gold rail, then a bristle plume, red with a dark blue edge as in the logo
        var base = function (a) { return [0, 0.77 * cos(a), 0.7 * sin(a)]; }, A0 = 0.95, A1 = -2.05;
        c.sweep(function (u) { var a = mix(A0, A1, u), p = base(a); return [0, p[1] * 1.03, p[2] * 1.03]; }, [1, 0, 0], 0.05, 0.05, 60, 14, GOLD, 4);
        [-1, 1].forEach(function (q) {
          c.surf(function (u, v) {
            var a = mix(A0, A1, u), p = base(a), H = 0.16 + 0.34 * sstep(0, 0.3, u) - 0.05 * sstep(0.55, 1, u);
            var h = v * H * (1 + 0.05 * sin(u * 150)), t = (0.045 + 0.035 * sin(v * PI * 0.85)) * (1 - 0.25 * abs(sin(u * 95))) * (v > 0.97 ? 0.2 : 1);
            var lean = -0.35 * v * v * H;                                      // bristles sweep back
            return [q * t, p[1] * 1.05 + cos(a) * h - sin(a) * lean * 1, p[2] * 1.05 + sin(a) * h + cos(a) * lean];
          }, 240, 12, function (u, v) { return v > 0.8 ? M(0x1c3f9e, 0, 0.75) : v > 0.62 ? M(0x7a1230, 0, 0.75) : M(0xc4121e, 0, 0.72); }, 1, 1, function (u, v) { return v * v * 0.22; });
        });
        return [g, c];
      },
      pose: function (s) {
        // looks away, then turns to face the visitor as the section arrives
        return { root: all(T(0, -0.13, 0), RX(0.06 + s.py * 0.16), RY(-0.5 + (1 - s.c) * -1.1 + s.px * 0.75 + sin(s.t * 0.5) * 0.1 + s.drag), RZ(-0.03)), parts: [I, I], glow: 0.55 + 0.45 * s.c, wind: s.v * 0.5 };
      }
    }
  };

  /* ---------- F · RENDERER ---------- */
  /* → { map: part index per moving piece, geos: [{v,i}] } — a pair shares one mesh */
  function build(name) {
    var parts = MODELS[name].build(), uniq = parts.filter(function (g, i) { return parts.indexOf(g) === i; });
    return { name: name, map: parts.map(function (g) { return uniq.indexOf(g); }),
      geos: uniq.map(function (g) { return { v: new Float32Array(g.v), i: new Uint32Array(g.i) }; }) };
  }
  if (WORKER) {
    self.onmessage = function (e) {
      var m = build(e.data), t = []; m.geos.forEach(function (g) { t.push(g.v.buffer, g.i.buffer); });
      self.postMessage(m, t);
    };
    return;
  }
  var gl, glc, prog, U = {}, cache = {};
  function initGL() {
    var how = { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: "low-power", failIfMajorPerformanceCaveat: true };
    // an off-screen canvas hands its picture over without copying it; older browsers get a hidden one
    try { glc = new OffscreenCanvas(16, 16); gl = glc.transferToImageBitmap && glc.getContext("webgl2", how); } catch (_) {}
    if (!gl) { glc = document.createElement("canvas"); glc.width = glc.height = 16; gl = glc.getContext("webgl2", how); }
    if (!gl) return false;
    prog = gl.createProgram();
    [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]].forEach(function (q) {
      var sh = gl.createShader(q[0]); gl.shaderSource(sh, q[1]); gl.compileShader(sh); gl.attachShader(prog, sh);
    });
    gl.linkProgram(prog);
    return true;
  }
  /* The driver compiles on its own thread; asking for the result early would block the page */
  function whenLinked(fn) {
    var ext = gl.getExtension("KHR_parallel_shader_compile"), n = 0;
    (function poll() {
      if (ext && n++ < 200 && !gl.getProgramParameter(prog, ext.COMPLETION_STATUS_KHR)) return setTimeout(poll, 50);
      try { useProgram(); fn(); } catch (e) { shutdown(e); }
    })();
  }
  function useProgram() {
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error("arena3d link: " + gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    ["uM", "uV", "uT", "uW", "uE", "uK"].forEach(function (n) { U[n] = gl.getUniformLocation(prog, n); });
    gl.enable(gl.DEPTH_TEST); gl.clearColor(0, 0, 0, 0);
  }
  function upload(geo) {
    var vao = gl.createVertexArray(), off = 0;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, geo.v, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geo.i, gl.STATIC_DRAW);
    [3, 3, 3, 4, 2].forEach(function (n, i) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, STRIDE * 4, off * 4); off += n; });
    return { vao: vao, n: geo.i.length };
  }
  function accept(m) { var h = m.geos.map(upload); cache[m.name] = m.map.map(function (i) { return h[i]; }); }
  /* modelled off the main thread so scrolling never waits; without a worker, one per frame */
  var worker = null, asked = {};
  function request(name) {
    if (cache[name]) return true;
    if (worker) { if (!asked[name]) { asked[name] = 1; worker.postMessage(name); } return false; }
    if (built) return false;
    built = true; accept(build(name)); return false;
  }
  function openWorker() {
    try {
      worker = new Worker(src);
      worker.onmessage = function (e) { try { accept(e.data); ready(); } catch (err) { shutdown(err); } };
      worker.onerror = function (e) { if (e.preventDefault) e.preventDefault(); worker = null; asked = {}; ready(); };
    } catch (_) { worker = null; }
  }
  /* the sheet: every object of this frame gets its own rectangle, next to one another */
  function sheet(list) {
    var x = 0, y = 0, row = 0, W = 0;
    list.forEach(function (st) {
      var w = st.cv.width, h = st.cv.height; if (x && x + w > 4096) { x = 0; y += row; row = 0; }
      st.x = x; st.y = y; x += w; row = max(row, h); W = max(W, x);
    });
    var H = y + row, a = glc.width * glc.height;
    if (glc.width < W || glc.height < H || a > 2.5 * W * H) { glc.width = W; glc.height = H; }
    gl.disable(gl.SCISSOR_TEST); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.SCISSOR_TEST);
  }
  function render(st, s) {
    var w = st.cv.width, h = st.cv.height, def = MODELS[st.name], parts = cache[st.name], p = def.pose(s);
    gl.viewport(st.x, st.y, w, h); gl.scissor(st.x, st.y, w, h);
    // the model's height fills the stage; a narrow stage backs the camera off instead of cropping
    var fov = 0.46, asp = w / h, D = def.fit / Math.tan(fov / 2) / min(1, asp * (def.slim || 1.15)) / (st.zoom || 1), f = 1 / Math.tan(fov / 2), n = 0.1, z = 40;
    var P = [f / asp,0,0,0, 0,f,0,0, 0,0,(z + n) / (n - z),-1, 0,0,2 * z * n / (n - z),0];
    gl.uniformMatrix4fv(U.uV, false, mul(P, T(0, 0, -D)));
    gl.uniform3f(U.uE, 0, 0, D); gl.uniform1f(U.uT, s.t); gl.uniform1f(U.uW, p.wind || 0); gl.uniform1f(U.uK, p.glow || 1);
    for (var i = 0; i < parts.length; i++) {
      gl.uniformMatrix4fv(U.uM, false, mul(p.root, p.parts[i] || I));
      gl.bindVertexArray(parts[i].vao); gl.drawElements(gl.TRIANGLES, parts[i].n, gl.UNSIGNED_INT, 0);
    }
  }
  function share(list) {
    var H = glc.height, pic = glc.transferToImageBitmap ? glc.transferToImageBitmap() : glc;
    list.forEach(function (st) {
      var w = st.cv.width, h = st.cv.height;
      st.ctx.clearRect(0, 0, w, h); st.ctx.drawImage(pic, st.x, H - st.y - h, w, h, 0, 0, w, h);
      if (!st.live) { st.live = true; st.host.classList.add("a3-live"); }
    });
    if (pic.close) pic.close();
  }

  /* ---------- G · STAGES, INPUT, FRAME LOOP ---------- */
  var stages = [], quality = min(window.devicePixelRatio || 1, 1.5), raf = 0, t0 = 0, last = 0, seen = 0, lag = 0, slow = 0, frozen = false;
  var ptr = { x: 0, y: 0, tx: 0, ty: 0 }, vel = 0, lastY = 0, built = false;
  function ease(t, tau) { return 1 - Math.exp(-t / tau); }  // how far to move in t seconds: the same pace at any frame rate

  function Stage(host) {
    var st = this; st.host = host; st.name = host.getAttribute("data-a3"); st.zoom = parseFloat(host.getAttribute("data-a3-zoom")) || 1;
    st.on = false; st.live = false; st.hover = 0; st.hoverT = 0; st.drag = 0; st.dragV = 0; st.c = 0; st.jolt = 0; st.born = 0; st.seed = stages.length * 1.7;
    var cv = st.cv = document.createElement("canvas"); cv.className = "a3-cv"; cv.setAttribute("aria-hidden", "true");
    st.ctx = cv.getContext("2d"); host.appendChild(cv); st.fresh = false; st.across = !!host.closest(".hx-art");
    var card = host.closest(".hx-art,.ink-prog,.hx-final-card,.blog-cta") || host;
    if (fine) {
      card.addEventListener("pointerenter", function () { st.hoverT = 1; st.jolt = 1; });
      card.addEventListener("pointerleave", function () { st.hoverT = 0; });
    }
    if (host.hasAttribute("data-a3-drag") && !reduced) {
      var x0 = null;
      host.addEventListener("pointerdown", function (e) { if (e.button) return; x0 = e.clientX; try { host.setPointerCapture(e.pointerId); } catch (_) {} host.classList.add("is-drag"); });
      host.addEventListener("pointermove", function (e) { if (x0 === null) return; st.dragV = (e.clientX - x0) * 0.011; st.drag += st.dragV; x0 = e.clientX; });
      ["pointerup", "pointercancel", "lostpointercapture"].forEach(function (n) { host.addEventListener(n, function () { x0 = null; host.classList.remove("is-drag"); }); });
    }
  }
  /* measured when it first appears and when the page changes size, never while it scrolls */
  Stage.prototype.size = function () {
    if (this.fresh) return true;
    var w = this.cv.clientWidth, h = this.cv.clientHeight; if (!w || !h) return false;
    var q = min(quality, 1400 / max(w, h)), W = Math.round(w * q), H = Math.round(h * q);
    if (this.cv.width !== W || this.cv.height !== H) { this.cv.width = W; this.cv.height = H; }
    return (this.fresh = true);
  };
  /* where it stands on screen; false: nothing of it can be seen */
  Stage.prototype.look = function () {
    var b = this.box = this.cv.getBoundingClientRect();
    return reduced || !(b.right < 0 || b.left > SP.vw || b.bottom < 0 || b.top > SP.vh);
  };
  Stage.prototype.draw = function (t, dt) {
    var b = this.box, kx = clamp(((b.left + b.width / 2) / SP.vw - 0.5) * 2, -1, 1), ky = clamp(((b.top + b.height / 2) / SP.vh - 0.5) * 2, -1, 1);
    var k = this.across ? kx : ky, c = 1 - Math.pow(abs(k), 1.3), e = 1 - Math.pow(0.002, dt);
    if (!this.live) { this.born = t; this.c = 0; }
    this.c += ((reduced ? 1 : c) - this.c) * (reduced ? 1 : 1 - Math.pow(0.02, dt));
    this.hover += (this.hoverT - this.hover) * e; this.jolt *= Math.pow(0.25, dt);
    if (!this.host.classList.contains("is-drag")) { this.drag += this.dragV * min(1.8, dt * 54); this.dragV *= Math.pow(0.05, dt); }
    var a = reduced ? 1 : clamp((t - this.born) / 1.1, 0, 1);
    render(this, { t: reduced ? 0.6 : t + this.seed, c: this.c, k: reduced ? 0 : k, h: this.hover, v: vel, px: ptr.x, py: ptr.y, drag: this.drag, jolt: this.jolt, "in": 1 - Math.pow(1 - a, 4) });
  };
  function paint(list, t, dt) {
    list = list.filter(function (st) { return st.size() && st.look(); });       // all the measuring first, then all the drawing
    if (!list.length) return;
    sheet(list); list.forEach(function (st) { st.draw(t, dt); }); share(list);
  }

  function tick(now) {
    raf = 0;
    var t = (now - t0) / 1000, ms = now - seen, list = stages.filter(function (s) { return s.on; }); seen = now;
    if (!list.length || now - SP.touched > 45000) return;
    var hot = list.some(function (s) { return s.hoverT || s.hover > 0.05 || abs(s.dragV) > 0.002; });
    // slow device: draw fewer pixels first, then hold still. Compared with what this browser gave before (SP.base)
    lag = ms > 99 || built ? 0 : lag ? lag + (ms - lag) * 0.08 : ms; slow = lag > max(24, SP.base * 1.6) ? slow + 1 : max(0, slow - 0.5);
    if (slow > 45) { slow = 0; if (quality > 1) { quality = max(1, quality - 0.3); restage(); } else if (lag > SP.base * 2.4) { frozen = true; return; } }
    if (t - last < (hot ? 0 : 0.031) - 0.005 || (SP.fast() && list.every(function (s) { return s.live; }))) return go();
    var dt = clamp(t - last, 0.001, 0.1), y = SP.y; last = t; built = false;
    ptr.x += (ptr.tx - ptr.x) * ease(dt, 0.26); ptr.y += (ptr.ty - ptr.y) * ease(dt, 0.26);
    vel += (clamp((y - lastY) / dt / 3600, -1, 1) - vel) * ease(dt, 0.13); lastY = y;
    try { paint(list.filter(function (s) { return request(s.name); }), t, dt); } catch (err) { shutdown(err); return; }
    go();
  }
  function restage() { stages.forEach(function (s) { s.fresh = false; }); }
  function go() { if (!raf && !frozen && !document.hidden) raf = requestAnimationFrame(tick); }
  var ready = go;
  function shutdown(err) {
    frozen = true; stages.forEach(function (s) { s.host.classList.remove("a3-live"); s.cv.remove(); });
    if (err && window.console) console.warn(err);
  }

  function start() {
    try { if (!initGL()) return; } catch (e) { if (window.console) console.warn(e); return; }
    whenLinked(run);
  }
  function run() {
    glc.addEventListener("webglcontextlost", function (e) { e.preventDefault(); shutdown(); });
    SP.onsize(function () { restage(); go(); }); SP.wake.push(go); lastY = SP.y;
    hosts.forEach(function (h) { if (MODELS[h.getAttribute("data-a3")]) stages.push(new Stage(h)); });
    t0 = performance.now(); last = 0; if (src) openWorker();
    if (reduced) {                                         // stills: drawn once, again on resize
      var stills = function () { try { stages.forEach(function (s) { built = false; request(s.name); if (cache[s.name]) paint([s], 1, 1); }); } catch (e) { shutdown(e); } };
      ready = stills; stills(); SP.onsize(function () { restage(); stills(); });
      return;
    }
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (en) { stages.forEach(function (s) { if (s.host === en.target) s.on = en.isIntersecting; }); });
      go();
    }, { rootMargin: "150px" });
    stages.forEach(function (s) { io.observe(s.host); });
    if (fine) addEventListener("pointermove", function (e) { ptr.tx = clamp(e.clientX / innerWidth * 2 - 1, -1, 1) * 0.6; ptr.ty = clamp(e.clientY / innerHeight * 2 - 1, -1, 1) * 0.6; }, { passive: true });
    document.addEventListener("visibilitychange", function () { last = (performance.now() - t0) / 1000; go(); });
  }
  function whenIdle() { (window.requestIdleCallback || function (f) { setTimeout(f, 300); })(start, { timeout: 2500 }); }
  if (document.readyState === "complete") whenIdle(); else addEventListener("load", whenIdle);
})();
