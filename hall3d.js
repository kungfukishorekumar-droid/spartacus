/* ============================================================
   SPARTACUS — THE HALL
   The whole page stands inside one 3D place: a night training hall.
   Scrolling walks the camera down it, past lanterns, pillars and
   training gear, to a red sun behind the gate at the end of the page.

   - Own WebGL2 renderer. No library, model file or image.
   - A fixed canvas behind the content: text, links and forms are ordinary
     HTML in front of it, so reading, search engines and the lead path
     do not depend on it.
   - Starts after load, when idle. Full rate while scrolling, half rate at
     rest, nothing in a hidden tab. A slow device gets fewer pixels, then
     a hall that only moves with the scroll.
   - No WebGL2, Save-Data, 2g or any error: the flat background stays.
   - Reduced motion: one still picture.
   Styles: hall3d.css
   ============================================================ */
(function () {
  "use strict";
  var conn = navigator.connection || {};
  if (conn.saveData || /(^|-)2g$/.test(conn.effectiveType || "")) return;
  var reduced = matchMedia("(prefers-reduced-motion: reduce)").matches, small = matchMedia("(max-width: 899px)").matches,
      fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
  var PI = Math.PI, sin = Math.sin, cos = Math.cos, max = Math.max, min = Math.min;
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  /* ---------- geometry: pos3 nrm3 col3 mat1 ----------
     mat: 0 matt · 1 glowing · 2 paper screen · 3 wood · 4 metal · 5+ cloth, weight in the fraction */
  function hex(h) { return [16, 8, 0].map(function (s) { return Math.pow(((h >> s) & 255) / 255, 2.2); }); }
  function Mesh() { this.v = []; this.i = []; this.n = 0; }
  Mesh.prototype.p = function (p, n, c, m) { this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2], m); return this.n++; };
  Mesh.prototype.quad = function (a, b, c, d, n, col, m) {
    var q = this.p(a, n, col, m); this.p(b, n, col, m); this.p(c, n, col, m); this.p(d, n, col, m); this.i.push(q, q + 1, q + 2, q, q + 2, q + 3);
  };
  Mesh.prototype.box = function (x, y, z, w, h, d, col, m) {
    var X = [x - w / 2, x + w / 2], Y = [y - h / 2, y + h / 2], Z = [z - d / 2, z + d / 2], g = this;
    [0, 1].forEach(function (s) {
      var k = s * 2 - 1;
      g.quad([X[s], Y[0], Z[0]], [X[s], Y[0], Z[1]], [X[s], Y[1], Z[1]], [X[s], Y[1], Z[0]], [k, 0, 0], col, m);
      g.quad([X[0], Y[s], Z[0]], [X[1], Y[s], Z[0]], [X[1], Y[s], Z[1]], [X[0], Y[s], Z[1]], [0, k, 0], col, m);
      g.quad([X[0], Y[0], Z[s]], [X[1], Y[0], Z[s]], [X[1], Y[1], Z[s]], [X[0], Y[1], Z[s]], [0, 0, k], col, m);
    });
    return this;
  };
  /* turned shape: prof [[radius, along]…]; axis "y" (default), "x" or "z" */
  Mesh.prototype.turn = function (x, y, z, prof, col, m, seg, axis) {
    seg = seg || 20;
    var put = function (r, a, t) { var c = cos(t) * r, s = sin(t) * r; return axis === "x" ? [a, c, s] : axis === "z" ? [c, s, a] : [c, a, s]; };
    for (var k = 0; k < prof.length - 1; k++) {
      var A = prof[k], B = prof[k + 1], dr = B[0] - A[0], da = B[1] - A[1], l = Math.sqrt(dr * dr + da * da) || 1, base = this.n;
      for (var j = 0; j <= seg; j++) {
        var t = j / seg * PI * 2, n = put(da / l, -dr / l, t), a = put(A[0], A[1], t), b = put(B[0], B[1], t);
        this.p([x + a[0], y + a[1], z + a[2]], n, col, m); this.p([x + b[0], y + b[1], z + b[2]], n, col, m);
        if (j < seg) { var q = base + j * 2; this.i.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
      }
    }
    return this;
  };

  var L = 6, H = 5.4, WX = 5.3;                          // bay length, ceiling height, half width
  var LAC = hex(0x9c1019), GOLD = hex(0xd8a044), WOOD = hex(0x5a3520), DARK = hex(0x2a1912), PALE = hex(0xb98a55), RED = hex(0xc2141f),
      INK = hex(0x141316), STONE = hex(0x4b4642), STEEL = hex(0xc4c9d2), SKIN = hex(0xd9c6a0);

  function frame() {                                      // what every bay shares; pillars at z=0, lanterns at z=-L/2
    var g = new Mesh();
    [-1, 1].forEach(function (s) {
      var x = s * 4.3;
      g.turn(x, 0, 0, [[0.42, 0], [0.42, 0.16], [0.33, 0.24], [0.28, 0.3]], STONE, 0, 24);
      g.turn(x, 0, 0, [[0.25, 0.3], [0.235, 4.5]], LAC, 0.4, 24);
      [0.42, 4.1].forEach(function (y) { g.turn(x, 0, 0, [[0.25, y], [0.27, y + 0.02], [0.27, y + 0.14], [0.25, y + 0.16]], GOLD, 4, 24); });
      g.box(x, 4.62, 0, 1.1, 0.16, 0.3, LAC, 0.3).box(x, 4.8, 0, 1.6, 0.16, 0.34, DARK, 3);
      g.box(x, 4.34, -L / 2, 0.16, 0.24, L, DARK, 3);
      // paper screens between the pillars
      g.quad([s * WX, 0.5, 0], [s * WX, 0.5, -L], [s * WX, 4.3, -L], [s * WX, 4.3, 0], [-s, 0, 0], hex(0xffc27a), 2);
      g.box(s * WX, 0.25, -L / 2, 0.1, 0.5, L, WOOD, 3).box(s * WX, 4.86, -L / 2, 0.12, 1.12, L, DARK, 3);
      // lantern
      var lx = s * 2.9, ly = 3.95, lz = -L / 2;
      g.box(lx, (ly + H) / 2 + 0.2, lz, 0.015, H - ly - 0.4, 0.015, INK, 0);
      g.turn(lx, ly, lz, [[0.12, 0.32], [0.25, 0.22], [0.31, 0.06], [0.31, -0.08], [0.24, -0.24], [0.12, -0.33]], hex(0xff5a2c), 1, 20);
      g.turn(lx, ly, lz, [[0.02, 0.42], [0.14, 0.38], [0.14, 0.3]], GOLD, 4, 16); g.turn(lx, ly, lz, [[0.14, -0.31], [0.14, -0.38], [0.02, -0.41]], GOLD, 4, 16);
      g.turn(lx, ly, lz, [[0.03, -0.4], [0.05, -0.85]], RED, 5.3, 8);
    });
    g.box(0, 4.95, 0, 9.6, 0.26, 0.3, DARK, 3);
    g.box(0, 4.98, -L / 2, 9.6, 0.18, 0.2, DARK, 3);
    [-1.6, 1.6].forEach(function (x) { g.box(x, 5.16, -L / 2, 0.16, 0.16, L, DARK, 3); });
    g.quad([-WX, H, 0], [WX, H, 0], [WX, H, -L], [-WX, H, -L], [0, -1, 0], hex(0x20130d), 3);
    return g;
  }
  function banner(g, x) {
    var nx = 5, ny = 14, w = 0.95, h = 2.9, top = 4.1, z = -L / 2, base = g.n;
    g.box(x, top + 0.04, z, w + 0.22, 0.06, 0.06, GOLD, 4);
    for (var i = 0; i <= ny; i++) for (var j = 0; j <= nx; j++) {
      var v = i / ny, u = j / nx, lit = v > 0.9 ? GOLD : hex(0xa50f19);
      g.p([x + (u - 0.5) * w, top - v * h, z], [0, 0, 1], lit, 5 + v * 0.9);
      if (i < ny && j < nx) { var q = base + 24 + i * (nx + 1) + j; g.i.push(q, q + 1, q + nx + 1, q + 1, q + nx + 2, q + nx + 1); }
    }
  }
  function seal(g, x) {                                   // plain gold ring and disc on the cloth, no lettering
    var c = [x, 2.95, -L / 2 + 0.03], m = function (y) { return 5 + (4.1 - y) / 2.9 * 0.9; };
    [[0, 0.13], [0.2, 0.25]].forEach(function (R) {
      for (var j = 0, b = g.n; j <= 28; j++) { var t = j / 28 * PI * 2; R.forEach(function (r) { var y = c[1] + sin(t) * r; g.p([x + cos(t) * r, y, c[2]], [0, 0, 1], GOLD, m(y)); }); if (j < 28) { var q = b + j * 2; g.i.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } }
    });
  }
  function rack(g, x, s) {
    var z = -L / 2;
    [-0.9, 0.9].forEach(function (d) { g.box(x, 0.75, z + d, 0.1, 1.5, 0.1, LAC, 0.3).box(x, 0.05, z + d, 0.7, 0.1, 0.14, WOOD, 3); });
    [0.45, 1.25].forEach(function (y) { g.box(x, y, z, 0.12, 0.09, 2, LAC, 0.3); });
    for (var i = 0; i < 6; i++) {
      var d = z - 0.72 + i * 0.29, X = x - s * 0.1, tall = 2.35 + (i % 3) * 0.16;
      g.turn(X, 0, d, [[0.02, 0.1], [0.02, tall]], i % 2 ? WOOD : PALE, 3, 8);
      if (i % 3 === 2) continue;                                                   // a plain staff
      g.turn(X, 0, d, [[0.02, tall], [0.06, tall + 0.08], [0, tall + 0.36]], STEEL, 4, 6);
      g.turn(X, 0, d, [[0.025, tall], [0.075, tall - 0.2]], RED, 5.15, 10);
    }
  }
  function bag(g, x) {
    var z = -L / 2, P = [[0, 0.95], [0.27, 0.97], [0.3, 1.02]];
    g.turn(x, 0, z, P.concat([[0.3, 1.25]]), INK, 0.4, 24); g.turn(x, 0, z, [[0.3, 1.25], [0.3, 1.75]], RED, 0.4, 24);
    g.turn(x, 0, z, [[0.3, 1.75], [0.3, 1.95]], INK, 0.4, 24); g.turn(x, 0, z, [[0.3, 1.95], [0.3, 2.35]], RED, 0.4, 24);
    g.turn(x, 0, z, [[0.3, 2.35], [0.3, 2.5], [0.26, 2.56], [0, 2.57]], INK, 0.4, 24);
    [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(function (q) { for (var i = 0; i < 9; i++) { var f = 1 - i / 9; g.box(x + q[0] * 0.18 * f, 2.6 + i * 0.075, z + q[1] * 0.18 * f, 0.025, 0.06, 0.025, STEEL, 4); } });
    g.box(x, 4.1, z, 0.03, 1.7, 0.03, STEEL, 4);
  }
  function dummy(g, x, s) {
    var z = -L / 2;
    g.turn(x, 0, z, [[0, 2.1], [0.16, 2.1], [0.18, 2.06], [0.18, 0.25], [0, 0.25]], PALE, 3, 24);
    [[1.62, 0.16], [1.48, -0.16], [1.12, 0]].forEach(function (a) { g.turn(x, a[0], z + a[1], [[0.05, -s * 0.15], [0.045, -s * 0.5], [0.025, -s * 0.72], [0, -s * 0.73]], PALE, 3, 12, "x"); });
    g.turn(x, 0.72, z, [[0.055, -s * 0.15], [0.05, -s * 0.5], [0, -s * 0.52]], PALE, 3, 12, "x"); g.box(x - s * 0.48, 0.5, z, 0.09, 0.5, 0.09, PALE, 3);
    [-0.7, 0.7].forEach(function (d) { g.box(x + s * 0.22, 1.2, z + d, 0.09, 2.4, 0.09, WOOD, 3); });
    [0.6, 1.85].forEach(function (y) { g.box(x + s * 0.2, y, z, 0.07, 0.09, 1.6, WOOD, 3); });
  }
  function drum(g, x, s) {
    var z = -L / 2, y = 1.45;
    g.turn(x, y, z, [[0.72, -0.5], [0.86, -0.25], [0.9, 0], [0.86, 0.25], [0.72, 0.5]], LAC, 0.4, 32, "x");
    [-1, 1].forEach(function (q) {
      g.turn(x, y, z, [[0.7, q * 0.505], [0, q * 0.52]], SKIN, 0, 32, "x");
      for (var i = 0; i < 20; i++) { var t = i / 20 * PI * 2; g.box(x + q * 0.44, y + cos(t) * 0.77, z + sin(t) * 0.77, 0.06, 0.05, 0.05, GOLD, 4); }
      g.box(x + q * 0.35, 0.32, z, 0.1, 0.64, 1.3, WOOD, 3);
    });
  }
  function bay(t) {
    var g = frame(), X = 3.75;
    if (t === 0) { rack(g, -X, -1); banner(g, X); seal(g, X); }
    if (t === 1) { bag(g, -X + 0.2); dummy(g, X, 1); }
    if (t === 2) { banner(g, -X); seal(g, -X); drum(g, X + 0.1, 1); }
    if (t === 3) { dummy(g, -X, -1); rack(g, X, 1); }
    return g;
  }
  function gate() {                                       // local origin on the floor under the gate
    var g = new Mesh();
    [-1, 1].forEach(function (s) {
      g.turn(s * 2.7, 0, 0, [[0.5, 0], [0.5, 0.3], [0.36, 0.4]], STONE, 0, 24); g.turn(s * 2.7, 0, 0, [[0.3, 0.4], [0.26, 5]], LAC, 0.4, 28);
      g.turn(s * 2.7, 0, 0, [[0.32, 0.5], [0.32, 0.7]], GOLD, 4, 28);
    });
    g.box(0, 3.95, 0, 6.6, 0.3, 0.26, LAC, 0.3).box(0, 4.4, 0, 0.5, 0.65, 0.2, GOLD, 4).box(0, 4.95, 0, 7.6, 0.3, 0.42, LAC, 0.3);
    for (var i = -6; i < 6; i++) {                         // upswept top beam
      var a = i / 6, b = (i + 1) / 6, f = function (t) { return 5.12 + 0.5 * t * t; }, w = 4.4;
      [0, 1].forEach(function (k) { var o = k * 0.24; g.quad([a * w, f(a) + o, 0.34], [b * w, f(b) + o, 0.34], [b * w, f(b) + o, -0.34], [a * w, f(a) + o, -0.34], [0, k ? 1 : -1, 0], INK, 0); });
      g.quad([a * w, f(a), 0.34], [b * w, f(b), 0.34], [b * w, f(b) + 0.24, 0.34], [a * w, f(a) + 0.24, 0.34], [0, 0, 1], INK, 0);
    }
    for (var k = 0; k < 3; k++) g.box(0, 0.06 + k * 0.12, -2.2 - k * 0.45, 9 - k, 0.12, 0.5, STONE, 0);
    g.quad([-40, -0.5, -12], [40, -0.5, -12], [40, 26, -12], [-40, 26, -12], [0, 0, 1], RED, 1.5);   // the sun and the sky round it
    return g;
  }

  /* ---------- shaders ---------- */
  var LIGHT = "1.6";   // how brightly the lamps light the room; the lanterns themselves stay put, text crosses them
  var VS = "#version 300 es\nlayout(location=0)in vec3 aP;layout(location=1)in vec3 aN;layout(location=2)in vec3 aC;layout(location=3)in float aM;" +
    "uniform mat4 uV;uniform float uZ,uF,uT,uW;out vec3 vP,vN,vC;out float vM;" +
    "void main(){vec3 p=aP;p.z+=uZ;if(aM>=5.){float w=aM-5.;p.z+=w*(sin(uT*1.3+aP.y*2.4+uZ)*.13+uW*.5);p.x+=w*sin(uT*.9+aP.y*1.7+uZ)*.05;}" +
    "vP=p;vN=aN;vC=aC;vM=aM;p.y*=uF;gl_Position=uV*vec4(p,1.);}";
  var FS = "#version 300 es\nprecision highp float;in vec3 vP,vN,vC;in float vM;uniform vec3 uE;uniform float uT,uF,uEnd,uX;out vec4 o;" +
    "float h(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);}" +
    "float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}" +
    // warm lanterns repeat every bay, so the nearest pair is found by arithmetic, not a light list
    "vec3 lamp(vec3 n,vec3 v,float gl){float a=3.14159*(vP.z+3.)/6.;float dz=1.9*abs(sin(a)),sz=-.95*sin(2.*a);vec3 s=vec3(0);" +
    "for(int k=0;k<2;k++){vec3 d=vec3(k==0?-2.9:2.9,3.95,0.)-vP;d.z=sz;float r2=d.x*d.x+d.y*d.y+dz*dz;vec3 l=normalize(d);" +
    "float fl=.93+.07*sin(uT*5.+floor(vP.z/6.)*9.+float(k)*4.);float at=fl*3.4/(.5+r2);" +
    "s+=vec3(1.,.52,.22)*at*(max(dot(n,l)*.8+.2,0.)*vC+gl*vec3(1.,.8,.6)*pow(max(dot(n,normalize(l+v)),0.),mix(18.,60.,gl)));}return s;}" +
    "void main(){vec3 n=normalize(vN),v=normalize(uE-vP);if(dot(n,v)<0.)n=-n;float d=length(uE-vP);vec3 c;float al=1.;" +
    "if(vM>.99&&vM<1.2){float f=.6+.4*abs(dot(n,v));float rib=.8+.2*sin(vP.y*70.);c=vec3(1.,.17,.035)*1.25*f*rib+vec3(1.,.42,.1)*.75*f*f*f;c*=.95/" + LIGHT + ";}" +
    "else if(vM>1.2&&vM<1.9){float r=length(vP.xy-vec2(0.,4.3))/4.2;vec3 sky=vec3(.30,.022,.016)*exp(-max(r-1.,0.)*1.1)+vec3(.012,.005,.008);sky*=.75+.5*ns(vec2(vP.x*.16,vP.y*.9));float e=fwidth(r)+.004;c=mix(mix(vec3(.95,.13,.05),vec3(.70,.02,.018),r*r),sky,smoothstep(1.-e,1.+e,r))*uX;o=vec4(pow(c/(1.+c*.12),vec3(.4545)),1.);if(uF<0.)o.rgb*=.4;return;}" +
    "else if(vM>1.9&&vM<2.1){vec2 q=vec2(vP.z,vP.y-.5);vec2 g=abs(fract(q/vec2(.5,.475))-.5);float w=max(fwidth(q.x)*2.,.03);float bar=max(smoothstep(.46-w,.46,g.x),smoothstep(.46-w,.46,g.y));" +
    "float big=step(.485,abs(fract(vP.z/2.)-.5));vec3 pap=vec3(1.,.55,.26)*(.045+.085*exp(-pow((vP.y-2.6)*.6,2.)))*(.8+.35*ns(q*1.3));c=mix(pap,vec3(.012,.006,.004),max(bar,big))+lamp(n,v,0.)*.05;}" +
    "else{vec3 ex=vec3(0);float gl=vM<1.?vM:vM>3.9&&vM<4.1?1.:0.;vec3 k=lamp(n,v,gl);" +
    "if(vM>2.9&&vM<3.1){float g=ns(vec2(vP.x+vP.z,vP.y)*vec2(3.,26.))*.5+ns(vec2(vP.y*2.,(vP.x+vP.z)*14.))*.5;k*=.7+.5*g;}" +
    "c=k+vC*vec3(.06,.05,.075);if(vM>3.9&&vM<4.1)c+=vC*(.25+.5*pow(1.-max(dot(n,v),0.),3.));" +
    "float bk=max(0.,1.-abs(uEnd-vP.z)/16.)*uX;c+=vC*vec3(1.,.12,.06)*bk*max(-vN.z*.6+.4,.0)*.9+vec3(1.,.13,.06)*bk*.35*pow(1.-abs(dot(n,v)),3.);" +
    "if(vM>=5.)c+=vC*.12;}" +
    "vec3 fog=mix(vec3(.010,.006,.008),vec3(.13,.018,.014),smoothstep(-30.,-4.,-abs(uEnd-vP.z))*uX);c=mix(fog,c,exp(-pow(d*.052,1.7)));" +
    "if(uF<0.)c*=exp(-vP.y*.45)*.55;c*=" + LIGHT + ";c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);o=vec4(pow(clamp(c,0.,1.),vec3(.4545)),1.);}";
  var FF = "#version 300 es\nprecision highp float;in vec3 vP,vN,vC;in float vM;uniform vec3 uE;uniform float uT,uF,uEnd,uX;out vec4 o;" +
    "float h(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);}" +
    "float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}" +
    "void main(){vec3 e=uE-vP;float d=length(e),fr=pow(1.-e.y/d,3.);float w=fwidth(vP.x)+.004,px=fract(vP.x/.42);float id=floor(vP.x/.42);" +
    "float g=ns(vec2(vP.x*22.+id*7.,vP.z*.9))*.6+ns(vec2(vP.x*60.,vP.z*2.5+id))*.4;float seam=smoothstep(0.,w*2.5,px*.42)*smoothstep(0.,w*2.5,(1.-px)*.42);" +
    "float a=3.14159*(vP.z+3.)/6.;float dz=1.9*abs(sin(a));vec3 s=vec3(0);for(int k=0;k<2;k++){float dx=vP.x-(k==0?-2.9:2.9);s+=vec3(1.,.5,.2)*7./(3.+dx*dx*2.+dz*dz*2.+6.);}" +
    "vec3 c=vec3(.075,.034,.018)*(.55+.9*g)*(.7+.3*h(vec2(id,3.)))*s*mix(.3,1.,seam);" +
    "float bk=max(0.,1.-abs(uEnd-vP.z)/18.)*uX;c+=vec3(.5,.03,.015)*bk*.16*exp(-abs(vP.x)*.35);" +
    "vec3 fog=mix(vec3(.010,.006,.008),vec3(.13,.018,.014),smoothstep(-30.,-4.,-abs(uEnd-vP.z))*uX);float f=exp(-pow(d*.052,1.7));c=mix(fog,c,f);" +
    "c*=" + LIGHT + ";c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);float al=mix(.88,.42,clamp(fr+.08*g,0.,1.));o=vec4(pow(c,vec3(.4545))*al,al);}";
  /* soft halo round every lantern */
  var VG = "#version 300 es\nlayout(location=0)in vec3 aP;uniform mat4 uV;uniform vec3 uC;uniform vec2 uS;out vec2 q;void main(){q=aP.xy;vec4 c=uV*vec4(uC,1.);c.xy+=aP.xy*uS;gl_Position=c;}";
  var FG = "#version 300 es\nprecision mediump float;in vec2 q;uniform float uA;out vec4 o;void main(){float r=max(0.,1.-length(q));o=vec4(vec3(1.,.36,.12)*r*r*r*uA,0.);}";

  var cv, gl, P = {}, geos = [], N, END, raf = 0, last = 0, slow = 0, calm = false, res, odd = 0;
  var cam = { p: 0, x: 0, y: 0, v: 0, tx: 0, ty: 0, k: 0 }, W = 0, Hh = 0, live = false, born = 0, walk = false;

  function prog(vs, fs) {
    var p = gl.createProgram();
    [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(function (q) { var s = gl.createShader(q[0]); gl.shaderSource(s, q[1]); gl.compileShader(s); gl.attachShader(p, s); });
    gl.linkProgram(p); return p;
  }
  function names(p) {
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error("hall3d link: " + gl.getProgramInfoLog(p));
    var u = { p: p }; ["uV", "uZ", "uF", "uT", "uW", "uE", "uEnd", "uX", "uC", "uS", "uA"].forEach(function (n) { u[n] = gl.getUniformLocation(p, n); }); return u;
  }
  function up(g) {
    var a = gl.createVertexArray(); gl.bindVertexArray(a);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(g.v), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(g.i), gl.STATIC_DRAW);
    [[3, 0], [3, 12], [3, 24], [1, 36]].forEach(function (q, i) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, q[0], gl.FLOAT, false, 40, q[1]); });
    return { a: a, n: g.i.length };
  }
  function draw(g) { gl.bindVertexArray(g.a); gl.drawElements(gl.TRIANGLES, g.n, gl.UNSIGNED_INT, 0); }

  function size() {
    W = innerWidth; Hh = cv.clientHeight || innerHeight;
    var q = min(res, 1700 / max(W, Hh)); var w = Math.round(W * q), h = Math.round(Hh * q);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  }
  function view(ex, ey, ez, yaw, pitch, roll) {            // projection × view, column-major
    var asp = W / Hh, f = 1 / Math.tan((asp < 0.8 ? 1.22 : 0.98) / 2), n = 0.1, z = 90, A = f / asp, C = (z + n) / (n - z), D = 2 * z * n / (n - z);
    var cy = cos(yaw), sy = sin(yaw), cp = cos(pitch), sp = sin(pitch), cr = cos(roll), sr = sin(roll);
    var R = [cy, 0, -sy, sy * sp, cp, cy * sp, sy * cp, -sp, cy * cp];      // camera right, up, back
    var r = [R[0] * cr + R[3] * sr, R[4] * sr, R[2] * cr + R[5] * sr], u = [R[3] * cr - R[0] * sr, R[4] * cr, R[5] * cr - R[2] * sr], b = [R[6], R[7], R[8]];
    var dot = function (q) { return -(q[0] * ex + q[1] * ey + q[2] * ez); };
    return new Float32Array([r[0] * A, u[0] * f, b[0] * C, -b[0], r[1] * A, u[1] * f, b[1] * C, -b[1], r[2] * A, u[2] * f, b[2] * C, -b[2], dot(r) * A, dot(u) * f, dot(b) * C + D, -dot(b)]);
  }

  var foot = document.querySelector("footer");
  // the walk ends where the footer begins, so the gate stands behind the last call to action
  function progress() { if (!foot) foot = document.querySelector("footer"); var m = document.documentElement.scrollHeight - innerHeight - (foot ? foot.offsetHeight : 0); return m > 0 ? clamp(scrollY / m, 0, 1) : 0; }
  function render(t) {
    size();
    var p = cam.p, ez = 2.2 - p * (-END - 6.8 + 2.2), sway = sin(p * PI * (N - 1) * 0.5) * (1 - p), i, k;
    var ex = sway * 0.75 + cam.x * 0.35, ey = 1.72 + cam.y * -0.12 + sin(p * PI) * 0.15;
    var V = view(ex, ey, ez, sway * -0.1 - cam.x * 0.07, 0.03 + p * p * 0.07 - cam.y * 0.03, cam.v * 0.02);
    var glow = 0.35 + 0.65 * p * p;
    gl.viewport(0, 0, cv.width, cv.height); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.disable(gl.BLEND);
    var from = max(0, Math.floor(-ez / L)), to = min(N - 1, from + 6), S = P.solid;
    var set = function (u, f) { gl.useProgram(u.p); gl.uniformMatrix4fv(u.uV, false, V); gl.uniform1f(u.uF, f); gl.uniform1f(u.uT, t); gl.uniform1f(u.uW, clamp(cam.v, -1, 1)); gl.uniform3f(u.uE, ex, ey, ez); gl.uniform1f(u.uEnd, END); gl.uniform1f(u.uX, glow); };
    var scene = function (f) {
      set(S, f); if (f < 0) gl.uniform3f(S.uE, ex, -ey, ez);
      for (i = from; i <= to; i++) { gl.uniform1f(S.uZ, -i * L); draw(geos[i % 4]); }
      gl.uniform1f(S.uZ, END); draw(P.gate);
    };
    scene(-1);                                             // the hall upside down, seen through the polished floor
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); set(P.floor, 1); gl.uniform1f(P.floor.uZ, 0); draw(P.ground); gl.disable(gl.BLEND);
    scene(1);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
    var G = P.halo; gl.useProgram(G.p); gl.uniformMatrix4fv(G.uV, false, V); gl.uniform2f(G.uS, V[0] * 1.5 * (Hh / W > 0 ? 1 : 1), V[5] * 1.5);
    for (i = from; i <= to; i++) for (k = -1; k < 2; k += 2) {
      var z = -i * L - L / 2, d = Math.abs(ez - z); gl.uniform3f(G.uC, k * 2.9, 3.95, z);
      gl.uniform1f(G.uA, 0.42 * Math.exp(-Math.pow(d * 0.05, 1.7)) * clamp((ez - z) / 3, 0, 1)); draw(P.quad);
    }
  }

  function tick(now) {
    raf = 0; var t = now / 1000, dt = clamp(t - last, 0.001, 0.1), tp = progress();
    var moving = Math.abs(tp - cam.p) > 0.0004 || Math.abs(cam.tx - cam.x) + Math.abs(cam.ty - cam.y) > 0.01;
    if (!moving && (odd = !odd)) { go(); return; }         // at rest: every other frame is enough
    last = t;
    var old = cam.p; cam.p += (tp - cam.p) * (1 - Math.pow(0.004, dt)); cam.v += (clamp((cam.p - old) / dt * 6, -1, 1) - cam.v) * 0.12;
    cam.x += (cam.tx - cam.x) * 0.05; cam.y += (cam.ty - cam.y) * 0.05;
    try { render(t); } catch (e) { stop(e); return; }
    if (!live) { live = true; born = t; cv.classList.add("on"); document.documentElement.classList.add("hall-on"); }
    if (moving && t - born > 1.5 && dt < 0.1) {            // struggling: fewer pixels first, then only move with the scroll
      slow = dt > 0.028 ? slow + 1 : max(0, slow - 0.5);
      if (slow > 30) { slow = 0; if (res > 0.6) res = max(0.55, res * 0.75); else calm = true; }
    }
    // bright while walking, dimmer once the visitor stops to read
    var w = Math.abs(cam.v) > 0.06; if (w !== walk) { walk = w; cv.classList.toggle("walk", w); }
    if (!calm || moving) go();
  }
  function go() { if (!raf && !document.hidden && cv) raf = requestAnimationFrame(tick); }
  function stop(e) { cancelAnimationFrame(raf); if (cv) cv.remove(); cv = null; document.documentElement.classList.remove("hall-on"); if (e && window.console) console.warn(e); }

  function start() {
    try {
      cv = document.createElement("canvas"); cv.id = "hall3d"; cv.setAttribute("aria-hidden", "true");
      cv.style.cssText = "position:fixed;left:0;top:0;width:100%;height:100vh;height:100lvh;z-index:-1;pointer-events:none;visibility:hidden";   // hall3d.css shows it; if that never arrives, nothing moves and nothing shows
      gl = cv.getContext("webgl2", { alpha: false, antialias: true, powerPreference: "low-power", failIfMajorPerformanceCaveat: true });
      if (!gl) { cv = null; return; }
      res = min(window.devicePixelRatio || 1, small ? 1.1 : 1.25);
      N = clamp(Math.round(document.documentElement.scrollHeight / innerHeight * 1.1), 6, 13); END = -N * L - 1.5;
      var a = prog(VS, FS), b = prog(VS, FF), c = prog(VG, FG), ext = gl.getExtension("KHR_parallel_shader_compile"), n = 0, step = 0;
      var jobs = [0, 1, 2, 3].map(function (k) { return function () { geos[k] = up(bay(k)); }; }).concat(function () {
        P.gate = up(gate()); var g = new Mesh(), z0 = 6, z1 = END - 30; g.quad([-14, 0, z0], [14, 0, z0], [14, 0, z1], [-14, 0, z1], [0, 1, 0], WOOD, 0); P.ground = up(g);
        g = new Mesh(); g.quad([-1, -1, 0], [1, -1, 0], [1, 1, 0], [-1, 1, 0], [0, 0, 1], WOOD, 0); P.quad = up(g);
      });
      (function wait() {                                   // small steps, so the page never stalls
        try {
          if (step < jobs.length) { jobs[step++](); return setTimeout(wait, 16); }
          if (ext && n++ < 200 && ![a, b, c].every(function (p) { return gl.getProgramParameter(p, ext.COMPLETION_STATUS_KHR); })) return setTimeout(wait, 50);
          P.solid = names(a); P.floor = names(b); P.halo = names(c); run();
        } catch (e) { stop(e); }
      })();
    } catch (e) { stop(e); }
  }
  function run() {
    gl.enable(gl.DEPTH_TEST); gl.clearColor(0.03, 0.02, 0.024, 1);
    cv.addEventListener("webglcontextlost", function (e) { e.preventDefault(); stop(); });
    document.body.insertBefore(cv, document.body.firstChild); cam.p = progress();
    if (reduced) {
      var still = function () { if (!cv) return; cam.p = 0.12; try { render(1); } catch (e) { return stop(e); } cv.classList.add("on"); document.documentElement.classList.add("hall-on"); };
      still(); addEventListener("resize", function () { requestAnimationFrame(still); }, { passive: true }); return;
    }
    addEventListener("scroll", go, { passive: true }); addEventListener("resize", go, { passive: true });
    if (fine) addEventListener("pointermove", function (e) { cam.tx = e.clientX / innerWidth * 2 - 1; cam.ty = e.clientY / innerHeight * 2 - 1; go(); }, { passive: true });
    document.addEventListener("visibilitychange", function () { last = performance.now() / 1000; go(); });
    go();
  }
  function idle() { (window.requestIdleCallback || function (f) { setTimeout(f, 300); })(start, { timeout: 2500 }); }
  if (document.readyState === "complete") idle(); else addEventListener("load", idle);
})();
