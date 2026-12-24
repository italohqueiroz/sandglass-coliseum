// One renderer for the whole cast, nomads and enemies. Kessa's render.js (which already covers You and Odo) plus: the fox's outline and washes and on(ctx) (enemy-gilded), the scorpion's white and ice copies (enemy-ember), and the armadillo's texture name (enemy-sand). The colossus needs nothing of its own.
// Two back ends with the same calls: WebGL2, and Canvas 2D for phones without it or after a lost context.
// A figure is drawn whole into its own layer first. Its line is painted into every part, thin and in that part's own dark colour; WebGL2 adds a hairline round the assembled layer and the runtime rim light, so no part shows a seam.

const VS = `#version 300 es
in vec2 p; in vec2 t; in vec4 c; uniform vec4 m; out vec2 uv; out vec4 k; void main(){ uv = t; k = c; gl_Position = vec4(p * m.xy + m.zw, 0., 1.); }`;
const FS = `#version 300 es
precision mediump float; in vec2 uv; in vec4 k; uniform sampler2D s; uniform float flash; uniform float bias; out vec4 o;
void main(){ vec4 c = texture(s, uv, bias); c.rgb = mix(c.rgb, vec3(c.a), flash); o = c * k; }`;
const FX = `#version 300 es
precision highp float; in vec2 uv; in vec4 k; uniform sampler2D s; uniform vec2 px; uniform float ink; uniform vec3 inkCol; uniform vec2 light; uniform vec4 rim; uniform vec2 glow; uniform vec3 glowCol; uniform float al; out vec4 o;
void main(){
  vec4 c = texture(s, uv), n = c; float a = c.a;
  if (a < .995) for (int i = 0; i < 12; i++) { float q = float(i) * .5235988; vec2 e = vec2(cos(q), sin(q)); vec4 t = texture(s, uv + e * px * ink * (1. - .46 * dot(e, light))); if (t.a > n.a) n = t; }   // finer where the light falls, fuller underneath
  float near = n.a; vec3 line = mix(inkCol, n.rgb / max(near, .01) * .8, .72);              // the line takes its colour from what it surrounds
  if (a > .01) {
    vec2 d = light * px * rim.w; float lit = (texture(s, uv + d * .5).a + texture(s, uv + d * .95).a + texture(s, uv + d * 1.4).a) / 3., back = (texture(s, uv - d * .45).a + texture(s, uv - d * 1.05).a) / 2.;      // several steps out, not one: a single step prints a hard copy of the outline, and of every small gap in it
    float y = dot(c.rgb, vec3(.3, .59, .11)); c.rgb += rim.rgb * a * smoothstep(.95, .05, lit) * .85 * y;     // moonlight catches the side that faces it, whichever way she turns
    c.rgb += glowCol * a * smoothstep(.95, .05, back) * glow.x * (.06 + 1.1 * y);                             // her own wind lights the other side
    c.rgb = min(c.rgb, vec3(a));
  }
  o = (c + vec4(line, 1.) * near * (1. - a)) * al;
}`;

const GH = `#version 300 es
precision highp float; in vec2 uv; in vec4 k; uniform sampler2D s; uniform vec2 px; uniform float al; uniform float age; uniform float sz; out vec4 o;
float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1., 0.)), f.x), mix(h(i + vec2(0., 1.)), h(i + 1.), f.x), f.y); }
void main(){
  vec2 q = uv / px / sz; float w = n(q * vec2(.07, .16) + 3.), g = w * .62 + n(q * vec2(.34, .7)) * .38;              // it blows away like sand: long soft drifts, with grain in them
  vec4 c = texture(s, uv + vec2((w - .5) * age * 26. * sz * px.x, 0.)); if (c.a < .02) discard; float y = dot(c.rgb, vec3(.3, .59, .11)) / c.a, e = 1. - texture(s, uv + vec2(px.x, px.y) * sz * 1.1).a, a = c.a * al * smoothstep(age * .95 - .12, age * .95 + .2, g);
  vec3 col = mix(vec3(.42, .22, .86), vec3(.96, .88, 1.), smoothstep(.06, .7, y)) + e * .4; o = vec4(col * a, a * .62);
}`;

function program(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); }
  gl.bindAttribLocation(p, 0, 'p'); gl.bindAttribLocation(p, 1, 't'); gl.bindAttribLocation(p, 2, 'c'); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); }
  return { p, u };
}

export const INK = [0.075, 0.045, 0.14], INK_W = 0.2;    // the hairline, in world units; the painted line inside every part is about as wide again
export const CAST = new Set(['zahra', 'you', 'odo', 'kessa', 'ember', 'glassback', 'fox']);     // atlases that hold a nomad, whether or not the caller says so
const SHADOW = [0.07, 0.04, 0.16], ONE = [1, 1, 1], GLOW = [0.35, 0.72, 1.0];
const MAXV = 6000, MAXI = 18000;

export class GLRenderer {
  constructor(cv) {
    const gl = this.gl = cv.getContext('webgl2', { alpha: false, antialias: false, premultipliedAlpha: true, powerPreference: 'high-performance' });
    if (!gl) throw new Error('no webgl2');
    this.kind = 'WebGL2'; this.cv = cv; this.tex = {}; this.stat = { tris: 0, calls: 0 };
    this.main = program(gl, VS, FS); this.fx = program(gl, VS, FX); this.gh = program(gl, VS, GH);
    // everything of one texture goes to the card in one upload and one call
    this.v = new Float32Array(MAXV * 8); this.i = new Uint16Array(MAXI); this.nv = this.ni = 0; this.key = null; this.q = new Float32Array(16);
    this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao);
    this.vb = gl.createBuffer(); this.ib = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.vb); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ib);
    for (const [k, n, o] of [[0, 2, 0], [1, 2, 8], [2, 4, 16]]) { gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, n, gl.FLOAT, false, 32, o); }
    gl.enable(gl.BLEND); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    this.layer = null;
  }
  texture(name, img, mip = true, fig = CAST.has(name)) {     // fig: a painted figure. It gets a sharper mip level here, and shaded copies in Canvas 2D
    if (this.small && img.width >= 2048) { const c = document.createElement('canvas'); c.width = img.width >> 1; c.height = img.height >> 1; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, c.width, c.height); img = c; }     // R.small = true before upload: a nomad's atlas goes up at half its size, a quarter of the memory (4 x 21 MB become 4 x 5). At a phone's size the full one is never seen
    const gl = this.gl, t = gl.createTexture(); if (this.tex[name]) gl.deleteTexture(this.tex[name].t); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    if (mip) { gl.generateMipmap(gl.TEXTURE_2D); const e = gl.getExtension('EXT_texture_filter_anisotropic'); if (e) gl.texParameteri(gl.TEXTURE_2D, e.TEXTURE_MAX_ANISOTROPY_EXT, 2); }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.tex[name] = { t, w: img.width, h: img.height, bias: fig ? -0.9 : 0 };   // a figure has to read at 50 px
  }
  begin(view, clear = [0.62, 0.62, 0.64]) {     // view: { s: device px per unit, x, y: device px of the world origin }
    const gl = this.gl, W = this.cv.width, H = this.cv.height; this.view = view; this.stat.tris = this.stat.calls = 0; this.nv = this.ni = 0; this.key = null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); gl.clearColor(...clear, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    this.m = [2 * view.s / W, -2 * view.s / H, 2 * view.x / W - 1, 1 - 2 * view.y / H];
  }
  // o: tint, alpha, add (light), flash (to white), cast: [dx, dy] draws the piece as a shadow on whatever is already in the layer
  mesh(name, V, I, n, o) {
    const T = this.tex[name]; if (!T || !n) return; const nv = V.length >> 2, cast = o && o.cast, fl = cast ? 1 : (o && o.flash) || 0, key = name + (cast ? '#' : '') + fl;
    if (key !== this.key || this.nv + nv > MAXV || this.ni + n > MAXI) { this.flush(); this.key = key; this.kT = T; this.kF = fl; this.kC = !!cast; }
    const al = !o || o.alpha === undefined ? 1 : o.alpha, c = cast ? SHADOW : (o && o.tint) || ONE, dx = cast ? cast[0] : 0, dy = cast ? cast[1] : 0, r = c[0] * al, g = c[1] * al, b = c[2] * al, a = o && o.add ? 0 : al, v = this.v, ix = this.i, base = this.nv; let k = base * 8;
    for (let j = 0; j < V.length; j += 4) { v[k++] = V[j] + dx; v[k++] = V[j + 1] + dy; v[k++] = V[j + 2]; v[k++] = V[j + 3]; v[k++] = r; v[k++] = g; v[k++] = b; v[k++] = a; }
    let q = this.ni; for (let j = 0; j < n; j++) ix[q++] = I[j] + base; this.ni = q; this.nv += nv;
  }
  flush() {
    if (!this.ni) return; const gl = this.gl, u = this.main.u; gl.useProgram(this.main.p); gl.bindTexture(gl.TEXTURE_2D, this.kT.t); gl.uniform4f(u.m, ...this.m); gl.uniform1f(u.flash, this.kF); gl.uniform1f(u.bias, this.kT.bias);
    if (this.kC) gl.blendFuncSeparate(gl.DST_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE); else gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);      // premultiplied; alpha 0 in the tint makes it additive. A cast shadow only falls where something is
    gl.bufferData(gl.ARRAY_BUFFER, this.v.subarray(0, this.nv * 8), gl.STREAM_DRAW); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, this.i.subarray(0, this.ni), gl.STREAM_DRAW);
    gl.drawElements(gl.TRIANGLES, this.ni, gl.UNSIGNED_SHORT, 0); this.stat.tris += this.ni / 3; this.stat.calls++; this.nv = this.ni = 0; this.key = null;
  }
  quad(name, x, y, w, h, u0 = 0, v0 = 0, u1 = 1, v1 = 1, o) {
    const q = this.q; q[0] = x; q[1] = y; q[2] = u0; q[3] = v0; q[4] = x + w; q[5] = y; q[6] = u1; q[7] = v0; q[8] = x + w; q[9] = y + h; q[10] = u1; q[11] = v1; q[12] = x; q[13] = y + h; q[14] = u0; q[15] = v1; this.mesh(name, q, Q, 6, o);
  }
  beginFigure(x, y, w, h) {                       // world box that holds the figure
    this.flush(); const gl = this.gl, s = this.view.s, pw = Math.min(2048, Math.ceil(w * s / 32) * 32), ph = Math.min(2048, Math.ceil(h * s / 32) * 32);
    const key = pw * 4096 + ph, pool = this.pool || (this.pool = new Map()); this.layer = pool.get(key) || null;      // one layer for each size in use. With several figures on screen a single one was thrown away and made again for every figure, every frame
    if (!this.layer) {
      if (pool.size >= 6) { const [k, o] = pool.entries().next().value; gl.deleteTexture(o.t); gl.deleteFramebuffer(o.f); pool.delete(k); } this.made = (this.made || 0) + 1;
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, pw, ph, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); this.layer = { t, f, w: pw, h: ph }; pool.set(key, this.layer);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.layer.f); gl.viewport(0, 0, pw, ph); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    x = (Math.round(x * s + this.view.x) - this.view.x) / s; y = (Math.round(y * s + this.view.y) - this.view.y) / s;        // the layer sits exactly on the screen's pixels: laid between them it would come out soft
    const ww = pw / s, hh = ph / s; this.box = { x, y, w: ww, h: hh }; this.keep = this.m; this.m = [2 / ww, -2 / hh, -2 * x / ww - 1, 1 + 2 * y / hh];
  }
  endFigure(o = {}) {
    this.flush(); const gl = this.gl, L = this.layer, b = this.box; this.m = this.keep; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.cv.width, this.cv.height);
    gl.useProgram(this.fx.p); gl.bindTexture(gl.TEXTURE_2D, L.t); const u = this.fx.u, s = this.view.s;
    gl.uniform4f(u.m, ...this.m); gl.uniform2f(u.px, 1 / L.w, 1 / L.h); gl.uniform1f(u.ink, Math.max(0.6, (o.ink === undefined ? INK_W : o.ink) * s)); gl.uniform3f(u.inkCol, ...INK);
    gl.uniform2f(u.light, 0.62, 0.785); gl.uniform4f(u.rim, 0.72, 0.62, 0.45, (o.rim === undefined ? 0.95 : o.rim) * s); gl.uniform2f(u.glow, o.glow || 0, 0); gl.uniform3f(u.glowCol, ...(o.glowCol || GLOW)); gl.uniform1f(u.al, o.alpha === undefined ? 1 : o.alpha);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); const v = this.v; [b.x, b.y, 0, 1, b.x + b.w, b.y, 1, 1, b.x + b.w, b.y + b.h, 1, 0, b.x, b.y + b.h, 0, 0].forEach((q, k) => { v[(k >> 2) * 8 + (k & 3)] = q; });
    gl.bufferData(gl.ARRAY_BUFFER, v.subarray(0, 32), gl.STREAM_DRAW); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, Q, gl.STREAM_DRAW);
    gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0); this.stat.calls++;
  }
  // a copy of the figure just assembled, kept in the world where it stood. One small texture copy, nothing is drawn again
  keepFigure(id) {
    const gl = this.gl, L = this.layer, S = this.kept || (this.kept = {}); let k = S[id]; if (!k || k.w !== L.w || k.h !== L.h) { if (k) gl.deleteTexture(k.t); const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, L.w, L.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); for (const [a, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, v); k = S[id] = { t, w: L.w, h: L.h }; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, L.f); gl.bindTexture(gl.TEXTURE_2D, k.t); gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, L.w, L.h); gl.bindFramebuffer(gl.FRAMEBUFFER, null); k.x = this.box.x; k.y = this.box.y; k.ww = this.box.w; k.hh = this.box.h;
  }
  ghostFigure(id, alpha, age) {                     // the copy again, as lilac light that comes apart in grains as it ages (0..1)
    const k = this.kept && this.kept[id]; if (!k || alpha <= 0.01) return; this.flush(); const gl = this.gl, g = this.gh, v = this.v; gl.useProgram(g.p); gl.bindTexture(gl.TEXTURE_2D, k.t); gl.uniform4f(g.u.m, ...this.m); gl.uniform2f(g.u.px, 1 / k.w, 1 / k.h); gl.uniform1f(g.u.al, alpha); gl.uniform1f(g.u.age, age); gl.uniform1f(g.u.sz, Math.max(1, this.view.s * 0.5));
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); [k.x, k.y, 0, 1, k.x + k.ww, k.y, 1, 1, k.x + k.ww, k.y + k.hh, 1, 0, k.x, k.y + k.hh, 0, 0].forEach((q, i) => { v[(i >> 2) * 8 + (i & 3)] = q; }); gl.bufferData(gl.ARRAY_BUFFER, v.subarray(0, 32), gl.STREAM_DRAW); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, Q, gl.STREAM_DRAW); gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0); this.stat.calls++;
  }
  end() { this.flush(); }
  info() { const e = this.gl.getExtension('WEBGL_debug_renderer_info'); return 'WebGL2 · ' + this.gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : this.gl.RENDERER); }
}
const Q = new Uint16Array([0, 1, 2, 0, 2, 3]);

// Canvas 2D: nothing but blits from the atlas. No clip, no path, no gradient, no shadowBlur, no copies of the whole figure.
// A bent piece is cut into the fewest straight bands that stay within half a pixel of the real bend, and each band is one drawImage.
export class C2Renderer {
  constructor(cv) { this.kind = 'Canvas 2D'; this.cv = cv; this.c = this.top = cv.getContext('2d', { alpha: false }); this.tex = {}; this.stat = { tris: 0, calls: 0 }; this.lay = document.createElement('canvas'); this.lc = this.lay.getContext('2d'); }
  texture(name, img, mip = true, fig = CAST.has(name)) {                              // shrunk copies stand in for mipmaps; the shaded and the all-dark copies are made here once, because Canvas 2D cannot tint while it draws
    const mk = (src, k, f) => { const c = document.createElement('canvas'); c.width = Math.max(1, src.width * k | 0); c.height = Math.max(1, src.height * k | 0); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, c.width, c.height); if (f) f(x, c); return c; };
    const fill = (mode, col) => (x, c) => { const keep = mode === 'multiply' && mk(c, 1); x.globalCompositeOperation = mode; x.fillStyle = col; x.fillRect(0, 0, c.width, c.height); if (keep) { x.globalCompositeOperation = 'destination-in'; x.drawImage(keep, 0, 0); } };
    const half = fig || img.width >= 1024 ? mk(img, 0.5) : null, T = this.tex[name] = { w: img.width, h: img.height, lv: half ? [img, half, mk(half, 0.5)] : [img] };
    if (fig) { T.sh = [null, mk(half, 1, fill('multiply', 'rgb(189,186,224)')), mk(T.lv[2], 1, fill('multiply', 'rgb(189,186,224)'))]; T.dk = mk(T.lv[2], 1, fill('source-in', 'rgb(18,10,41)')); }
    if (name === 'ember') { T.wh = mk(T.lv[2], 1, fill('source-in', '#fff')); T.ice = mk(half, 1, fill('multiply', 'rgb(140,205,255)')); }     // the hit flash and the Frost Fan's chill, which Canvas 2D cannot mix while it draws
  }
  begin(view, clear = [0.62, 0.62, 0.64]) { this.view = view; this.stat.tris = this.stat.calls = 0; const c = this.c = this.top; c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.fillStyle = `rgb(${clear.map(v => v * 255 | 0)})`; c.fillRect(0, 0, this.cv.width, this.cv.height); this.off = view; }
  mesh(name, V, I, n, o, nx = 1, ny = 1) {
    const T = this.tex[name]; if (!T || !n) return; if (o && o.add && nx * ny > 1) return;                   // light laid over a ribbon that is already drawn: left out here
    const cast = o && o.cast, s = this.off.s, ox = this.off.x + (cast ? cast[0] * s : 0), oy = this.off.y + (cast ? cast[1] * s : 0), c = this.c, col = nx > ny, m = col ? nx : ny, st = col ? 1 : nx + 1, a = col ? 0 : 0, b = col ? ny * (nx + 1) : nx;
    // which copy: the one whose texels are closest to the screen
    const e = b * 4, f = (m * st) * 4, d0 = (Math.hypot(V[e] - V[0], V[e + 1] - V[1]) + Math.hypot(V[f] - V[0], V[f + 1] - V[1])) * s, t0 = Math.hypot((V[e + 2] - V[2]) * T.w, (V[e + 3] - V[3]) * T.h) + Math.hypot((V[f + 2] - V[2]) * T.w, (V[f + 3] - V[3]) * T.h);
    let lv = Math.min(T.lv.length - 1, Math.max(0, Math.round(Math.log2(Math.max(1, t0 / Math.max(0.5, d0))) - 0.25))), im = T.lv[lv]; if (cast) { im = T.dk || im; } else if (o && o.ice && T.ice) im = T.ice; else if (o && o.tint && T.sh) { lv = Math.max(1, lv); im = T.sh[lv]; } const iw = im.width, ih = im.height;
    c.globalAlpha = !o || o.alpha === undefined ? 1 : o.alpha; c.globalCompositeOperation = cast ? 'source-atop' : o && o.add ? 'lighter' : 'source-over'; const white = o && o.flash > 0.02 && T.wh && !cast ? T.wh : null;
    const X = k => V[k * 4] * s + ox, Y = k => V[k * 4 + 1] * s + oy;
    let j0 = 0; while (j0 < m) {
      let j1 = m; const A = j0 * st + a, B = j0 * st + b; if (m > 1) { j1 = j0 + 1; for (let t = j0 + 2; t <= m; t++) { const C = t * st + a, D = t * st + b; let bad = 0; for (let i = j0 + 1; i < t && !bad; i++) { const q = (i - j0) / (t - j0), E = i * st + a, F = i * st + b; if (Math.abs(X(A) + (X(C) - X(A)) * q - X(E)) + Math.abs(Y(A) + (Y(C) - Y(A)) * q - Y(E)) > 0.8 || Math.abs(X(B) + (X(D) - X(B)) * q - X(F)) + Math.abs(Y(B) + (Y(D) - Y(B)) * q - Y(F)) > 0.8) bad = 1; } if (bad || Math.abs(X(D) - X(C) - X(B) + X(A)) + Math.abs(Y(D) - Y(C) - Y(B) + Y(A)) > 3) break; j1 = t; } }
      const C = j1 * st + a, D = j1 * st + b;
      // best parallelogram through the four corners: e along the band's width, g along its length
      const ex = (X(B) - X(A) + X(D) - X(C)) / 2, ey = (Y(B) - Y(A) + Y(D) - Y(C)) / 2, gx = (X(C) - X(A) + X(D) - X(B)) / 2, gy = (Y(C) - Y(A) + Y(D) - Y(B)) / 2, mx = (X(A) + X(B) + X(C) + X(D)) / 4, my = (Y(A) + Y(B) + Y(C) + Y(D)) / 4;
      const gl = Math.hypot(gx, gy) || 1e-6, open = m > 1 ? Math.min(4, 0.7 + (Math.abs(X(D) - X(C) - X(B) + X(A)) + Math.abs(Y(D) - Y(C) - Y(B) + Y(A))) * 0.3) : 0, p0 = j0 ? open / gl : 0, p1 = j1 < m ? open / gl : 0;      // bands overlap a little, more on a sharp bend, so no gap opens on its outside
      const ua = V[A * 4 + 2], va = V[A * 4 + 3], ud = V[D * 4 + 2], vd = V[D * 4 + 3], sx0 = (col ? ua - (ud - ua) * p0 : ua) * iw, sy0 = (col ? va : va - (vd - va) * p0) * ih, sx1 = (col ? ud + (ud - ua) * p1 : ud) * iw, sy1 = (col ? vd : vd + (vd - va) * p1) * ih, w = sx1 - sx0, h = sy1 - sy0;
      if (Math.abs(w) > 0.5 && Math.abs(h) > 0.5) {
        const du = (ud - ua) * iw, dv = (vd - va) * ih, ux = (col ? gx : ex) / du, uy = (col ? gy : ey) / du, vx = (col ? ex : gx) / dv, vy = (col ? ey : gy) / dv, cu = (ua + ud) / 2 * iw, cv = (va + vd) / 2 * ih;
        c.setTransform(ux, uy, vx, vy, mx - ux * cu - vx * cv, my - uy * cu - vy * cv); c.drawImage(im, Math.min(sx0, sx1), Math.min(sy0, sy1), Math.abs(w), Math.abs(h), Math.min(sx0, sx1), Math.min(sy0, sy1), Math.abs(w), Math.abs(h)); this.stat.calls++;
        if (white) { const q = white.width / iw, x = Math.min(sx0, sx1), y = Math.min(sy0, sy1), al = c.globalAlpha; c.globalAlpha = al * o.flash; c.drawImage(white, x * q, y * q, Math.abs(w) * q, Math.abs(h) * q, x, y, Math.abs(w), Math.abs(h)); c.globalAlpha = al; this.stat.calls++; }
      }
      j0 = j1;
    }
  }
  quad(name, x, y, w, h, u0 = 0, v0 = 0, u1 = 1, v1 = 1, o) {
    const T = this.tex[name]; if (!T) return; const c = this.c, s = this.off.s; c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = !o || o.alpha === undefined ? 1 : o.alpha; c.globalCompositeOperation = o && o.add ? 'lighter' : 'source-over';
    const lv = Math.min(T.lv.length - 1, Math.max(0, Math.round(Math.log2(Math.max(1, (u1 - u0) * T.w / (w * s)))))), im = T.lv[lv], iw = im.width, ih = im.height; let sx = u0 * iw, sy = v0 * ih, sw = (u1 - u0) * iw, sh = (v1 - v0) * ih, dx = x * s + this.off.x, dy = y * s + this.off.y, dw = w * s, dh = h * s;
    { const W = c.canvas.width, H = c.canvas.height, kx = sw / dw, ky = sh / dh, a = Math.max(0, -dx), b = Math.max(0, -dy), e = Math.max(0, dx + dw - W), f = Math.max(0, dy + dh - H); if (a + e >= dw || b + f >= dh) return; sx += a * kx; sy += b * ky; sw -= (a + e) * kx; sh -= (b + f) * ky; dx += a; dy += b; dw -= a + e; dh -= b + f; }     // only the part that is on the screen
    c.drawImage(im, sx, sy, sw, sh, dx, dy, dw, dh); this.stat.calls++;
  }
  beginFigure(x, y, w, h) {
    const s = this.view.s, pw = Math.ceil(w * s / 32) * 32, ph = Math.ceil(h * s / 32) * 32; x = (Math.round(x * s + this.view.x) - this.view.x) / s; y = (Math.round(y * s + this.view.y) - this.view.y) / s; if (this.lay.width < pw || this.lay.height < ph) { this.lay.width = pw; this.lay.height = ph; }
    this.c = this.lc; this.pw = pw; this.ph = ph; this.lc.setTransform(1, 0, 0, 1, 0, 0); this.lc.clearRect(0, 0, pw, ph); this.box = { x, y }; this.off = { s, x: -x * s, y: -y * s };
  }
  endFigure(o = {}) {                               // the assembled figure is one more blit
    if (o.wash) { const l = this.lc; l.setTransform(1, 0, 0, 1, 0, 0); l.globalCompositeOperation = 'source-atop'; l.globalAlpha = o.wash[1]; l.fillStyle = o.wash[0]; l.fillRect(0, 0, this.pw, this.ph); l.globalAlpha = 1; l.globalCompositeOperation = 'source-over'; }     // a blow or frost over the whole figure at once: one fill, only while it lasts
    if (o.ink) {                                    // the hairline WebGL2 adds round the assembled figure: a dark copy of it slipped underneath four times. Asked for by small figures that have to stand out on a bright hour
      if (!this.dk) { this.dk = document.createElement('canvas'); this.dc = this.dk.getContext('2d'); } if (this.dk.width < this.pw || this.dk.height < this.ph) { this.dk.width = this.pw; this.dk.height = this.ph; }
      const d = this.dc, l = this.lc, w = Math.max(0.7, o.ink * this.view.s) * 0.78; d.globalCompositeOperation = 'copy'; d.drawImage(this.lay, 0, 0, this.pw, this.ph, 0, 0, this.pw, this.ph); d.globalCompositeOperation = 'source-in'; d.fillStyle = 'rgb(24,12,34)'; d.fillRect(0, 0, this.pw, this.ph);
      l.setTransform(1, 0, 0, 1, 0, 0); l.globalAlpha = 1; l.globalCompositeOperation = 'destination-over'; for (const [x, y] of [[-w, -w], [w, -w], [-w, w], [w, w]]) l.drawImage(this.dk, 0, 0, this.pw, this.ph, x, y, this.pw, this.ph); l.globalCompositeOperation = 'source-over'; this.stat.calls += 5;
    }
    const s = this.view.s, out = this.c = this.top; this.off = this.view; out.setTransform(1, 0, 0, 1, 0, 0); out.globalAlpha = o.alpha === undefined ? 1 : o.alpha; out.globalCompositeOperation = 'source-over';
    out.drawImage(this.lay, 0, 0, this.pw, this.ph, this.box.x * s + this.view.x, this.box.y * s + this.view.y, this.pw, this.ph); out.globalAlpha = 1; this.stat.calls++;
  }
  keepFigure(id) {                                  // half size, already dyed lilac: drawing it later is one blit
    const S = this.kept || (this.kept = {}), w = Math.max(1, this.pw >> 1), h = Math.max(1, this.ph >> 1); let k = S[id]; if (!k) { const c = document.createElement('canvas'); k = S[id] = { c, g: c.getContext('2d') }; } if (k.c.width !== w || k.c.height !== h) { k.c.width = w; k.c.height = h; } const g = k.g; g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.clearRect(0, 0, w, h); g.drawImage(this.lay, 0, 0, this.pw, this.ph, 0, 0, w, h); g.globalCompositeOperation = 'source-atop'; g.globalAlpha = 0.74; g.fillStyle = '#b48cff'; g.fillRect(0, 0, w, h);
    k.x = this.box.x; k.y = this.box.y; k.w = this.pw / this.view.s; k.h = this.ph / this.view.s;
  }
  ghostFigure(id, alpha) { const k = this.kept && this.kept[id]; if (!k || alpha <= 0.01) return; const c = this.c, s = this.view.s; c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = Math.min(1, alpha); c.globalCompositeOperation = 'source-over'; c.drawImage(k.c, k.x * s + this.view.x, k.y * s + this.view.y, k.w * s, k.h * s); c.globalAlpha = 1; this.stat.calls++; }
  end() { this.c.globalAlpha = 1; this.c.globalCompositeOperation = 'source-over'; }
  on(ctx, fn) { const t = ctx.getTransform(), a = ctx.globalAlpha, b = ctx.globalCompositeOperation, k = [this.c, this.top, this.view, this.off]; this.c = this.top = ctx; this.view = this.off = { s: t.a, x: t.e, y: t.f }; try { fn(this); } finally { [this.c, this.top, this.view, this.off] = k; ctx.setTransform(t); ctx.globalAlpha = a; ctx.globalCompositeOperation = b; } }
  info() { return 'Canvas 2D'; }
}

export function createRenderer(cv, force2d) {
  if (!force2d) try { return new GLRenderer(cv); } catch (e) { console.warn('WebGL2 unavailable, using Canvas 2D:', e.message); const n = cv.cloneNode(); cv.replaceWith(n); cv = n; }
  return new C2Renderer(cv);
}
