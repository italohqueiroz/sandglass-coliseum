// Two back ends with the same five calls: WebGL2, and Canvas 2D for phones without it or after a lost context.
// A figure is drawn whole into its own layer first; the thick ink line and the runtime rim light are made from the assembled layer, so no part shows a seam.

const VS = `#version 300 es
in vec2 p; in vec2 t; uniform vec4 m; out vec2 uv; void main(){ uv = t; gl_Position = vec4(p * m.xy + m.zw, 0., 1.); }`;
const FS = `#version 300 es
precision mediump float; in vec2 uv; uniform sampler2D s; uniform vec4 tint; uniform float flash; uniform float bias; out vec4 o;
void main(){ vec4 c = texture(s, uv, bias); c.rgb = mix(c.rgb, vec3(c.a), flash); o = c * tint; }`;
const FX = `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D s; uniform vec2 px; uniform float ink; uniform vec3 inkCol; uniform vec2 light; uniform vec4 rim; uniform vec2 glow; uniform vec3 glowCol; uniform float al; out vec4 o;
void main(){
  vec4 c = texture(s, uv), n = c; float a = c.a;
  for (int i = 0; i < 24; i++) { float k = float(i) * .2617994; vec2 d = vec2(cos(k), sin(k)) * px * ink * (1. - .34 * dot(vec2(cos(k), sin(k)), light)); vec4 q = texture(s, uv + d); if (q.a > n.a) n = q; if ((i & 1) == 0) { q = texture(s, uv + d * .55); if (q.a > n.a) n = q; } }
  float near = n.a; vec3 line = mix(inkCol, n.rgb / max(near, .01) * .3, .55);              // the line takes its colour from what it surrounds
  float lit = texture(s, uv + light * px * rim.w).a, back = texture(s, uv - light * px * rim.w * .8).a;
  float r = a * smoothstep(.75, .1, lit);
  c.rgb += rim.rgb * r * (.16 + .5 * dot(c.rgb, vec3(.3, .59, .11)));                    // moonlight catches the side that faces it, whichever way she turns
  c.rgb += glowCol * a * smoothstep(.75, .1, back) * glow.x * .7;                             // her own wind lights the other side
  c.rgb = min(c.rgb, vec3(a));
  o = (c + vec4(line, 1.) * near * (1. - a)) * al;
}`;

function program(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); }
  gl.bindAttribLocation(p, 0, 'p'); gl.bindAttribLocation(p, 1, 't'); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); }
  return { p, u };
}

export const INK = [0.086, 0.051, 0.149], INK_W = 0.7;   // #160d26; width in world units, about 1% of her height each side

export class GLRenderer {
  constructor(cv) {
    const gl = this.gl = cv.getContext('webgl2', { alpha: false, antialias: false, premultipliedAlpha: true, powerPreference: 'high-performance' });
    if (!gl) throw new Error('no webgl2');
    this.kind = 'WebGL2'; this.cv = cv; this.tex = {}; this.stat = { tris: 0, calls: 0 };
    this.main = program(gl, VS, FS); this.fx = program(gl, VS, FX);
    this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao);
    this.vb = gl.createBuffer(); this.ib = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.vb); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ib);
    gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 16, 8);
    gl.enable(gl.BLEND); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    this.layer = null;
  }
  texture(name, img, mip = true) {
    const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    if (mip) { gl.generateMipmap(gl.TEXTURE_2D); const e = gl.getExtension('EXT_texture_filter_anisotropic'); if (e) gl.texParameteri(gl.TEXTURE_2D, e.TEXTURE_MAX_ANISOTROPY_EXT, 2); }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.tex[name] = { t, w: img.width, h: img.height };
  }
  begin(view, clear = [0.62, 0.62, 0.64]) {     // view: { s: device px per unit, x, y: device px of the world origin }
    const gl = this.gl, W = this.cv.width, H = this.cv.height; this.view = view; this.stat.tris = this.stat.calls = 0;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); gl.clearColor(...clear, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    this.m = [2 * view.s / W, -2 * view.s / H, 2 * view.x / W - 1, 1 - 2 * view.y / H];
  }
  mesh(name, V, I, n, o = {}) {
    const gl = this.gl, T = this.tex[name]; if (!T || !n) return;
    gl.useProgram(this.main.p); gl.bindTexture(gl.TEXTURE_2D, T.t);
    const al = o.alpha === undefined ? 1 : o.alpha, c = o.tint || [1, 1, 1];
    gl.uniform4f(this.main.u.m, ...this.m); gl.uniform4f(this.main.u.tint, c[0] * al, c[1] * al, c[2] * al, o.add ? 0 : al); gl.uniform1f(this.main.u.flash, o.flash || 0); gl.uniform1f(this.main.u.bias, name === 'zahra' ? -0.9 : 0);   // a sharper mip level: she has to read at 50 px
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);                      // premultiplied; alpha 0 in the tint makes it additive
    gl.bufferData(gl.ARRAY_BUFFER, V, gl.STREAM_DRAW); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, I, gl.STREAM_DRAW);
    gl.drawElements(gl.TRIANGLES, n, gl.UNSIGNED_SHORT, 0); this.stat.tris += n / 3; this.stat.calls++;
  }
  quad(name, x, y, w, h, u0 = 0, v0 = 0, u1 = 1, v1 = 1, o) {
    this.mesh(name, new Float32Array([x, y, u0, v0, x + w, y, u1, v0, x + w, y + h, u1, v1, x, y + h, u0, v1]), Q, 6, o);
  }
  beginFigure(x, y, w, h) {                       // world box that holds the figure
    const gl = this.gl, s = this.view.s, pw = Math.min(2048, Math.ceil(w * s / 32) * 32), ph = Math.min(2048, Math.ceil(h * s / 32) * 32);
    if (!this.layer || this.layer.w !== pw || this.layer.h !== ph) {
      if (this.layer) { gl.deleteTexture(this.layer.t); gl.deleteFramebuffer(this.layer.f); }
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, pw, ph, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); this.layer = { t, f, w: pw, h: ph };
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.layer.f); gl.viewport(0, 0, pw, ph); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    const ww = pw / s, hh = ph / s; this.box = { x, y, w: ww, h: hh }; this.keep = this.m; this.m = [2 / ww, -2 / hh, -2 * x / ww - 1, 1 + 2 * y / hh];
  }
  endFigure(o = {}) {
    const gl = this.gl, L = this.layer, b = this.box; this.m = this.keep; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.cv.width, this.cv.height);
    gl.useProgram(this.fx.p); gl.bindTexture(gl.TEXTURE_2D, L.t); const u = this.fx.u, s = this.view.s;
    gl.uniform4f(u.m, ...this.m); gl.uniform2f(u.px, 1 / L.w, 1 / L.h); gl.uniform1f(u.ink, (o.ink === undefined ? INK_W : o.ink) * s); gl.uniform3f(u.inkCol, ...INK);
    gl.uniform2f(u.light, 0.62, 0.785); gl.uniform4f(u.rim, 0.72, 0.62, 0.45, (o.rim === undefined ? 1.15 : o.rim) * s); gl.uniform2f(u.glow, o.glow || 0, 0); gl.uniform3f(u.glowCol, 0.35, 0.72, 1.0); gl.uniform1f(u.al, o.alpha === undefined ? 1 : o.alpha);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([b.x, b.y, 0, 1, b.x + b.w, b.y, 1, 1, b.x + b.w, b.y + b.h, 1, 0, b.x, b.y + b.h, 0, 0]), gl.STREAM_DRAW); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, Q, gl.STREAM_DRAW);
    gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0); this.stat.calls++;
  }
  end() {}
  info() { const e = this.gl.getExtension('WEBGL_debug_renderer_info'); return 'WebGL2 · ' + this.gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : this.gl.RENDERER); }
}
const Q = new Uint16Array([0, 1, 2, 0, 2, 3]);

export class C2Renderer {
  constructor(cv) { this.kind = 'Canvas 2D'; this.cv = cv; this.c = this.top = cv.getContext('2d', { alpha: false }); this.tex = {}; this.stat = { tris: 0, calls: 0 }; this.lay = document.createElement('canvas'); this.tmp = document.createElement('canvas'); }
  texture(name, img, mip = true) {                 // a shrunk copy stands in for mipmaps
    const mk = k => { const c = document.createElement('canvas'); c.width = Math.max(1, img.width * k | 0); c.height = Math.max(1, img.height * k | 0); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, c.width, c.height); return c; };
    this.tex[name] = { w: img.width, h: img.height, lv: mip && img.width >= 1024 ? [img, mk(0.5), mk(0.25)] : [img] };
  }
  shade(T, lv, k) {                               // a tinted copy of the atlas, made once per level: Canvas 2D cannot tint while it draws
    const S = T.sh || (T.sh = []); if (S[lv]) return S[lv]; const im = T.lv[lv], c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0); x.globalCompositeOperation = 'multiply'; x.fillStyle = `rgb(${k.map(v => v * 255 | 0)})`; x.fillRect(0, 0, c.width, c.height); x.globalCompositeOperation = 'destination-in'; x.drawImage(im, 0, 0); return S[lv] = c;
  }
  begin(view, clear = [0.62, 0.62, 0.64]) { this.view = view; this.stat.tris = this.stat.calls = 0; const c = this.c = this.top; c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.fillStyle = `rgb(${clear.map(v => v * 255 | 0)})`; c.fillRect(0, 0, this.cv.width, this.cv.height); this.off = view; }
  mesh(name, V, I, n, o = {}) {
    const T = this.tex[name]; if (!T || !n) return; const c = this.c, s = this.off.s, ox = this.off.x, oy = this.off.y;
    // pick the level whose texels are closest to the screen size
    const a0 = I[0] * 4, b0 = I[1] * 4, d0 = Math.hypot(V[a0] - V[b0], V[a0 + 1] - V[b0 + 1]) * s, t0 = Math.hypot((V[a0 + 2] - V[b0 + 2]) * T.w, (V[a0 + 3] - V[b0 + 3]) * T.h);
    const lv = Math.min(T.lv.length - 1, Math.max(0, Math.round(Math.log2(Math.max(1, t0 / Math.max(0.5, d0)))))), im = o.tint && T.w >= 1024 ? this.shade(T, lv, o.tint) : T.lv[lv], iw = im.width, ih = im.height;
    c.globalAlpha = o.alpha === undefined ? 1 : o.alpha; c.globalCompositeOperation = o.add ? 'lighter' : 'source-over';
    for (let i = 0; i < n; i += 3) {
      const A = I[i] * 4, B = I[i + 1] * 4, C = I[i + 2] * 4;
      const x0 = V[A] * s + ox, y0 = V[A + 1] * s + oy, x1 = V[B] * s + ox, y1 = V[B + 1] * s + oy, x2 = V[C] * s + ox, y2 = V[C + 1] * s + oy;
      const u0 = V[A + 2] * iw, v0 = V[A + 3] * ih, u1 = V[B + 2] * iw, v1 = V[B + 3] * ih, u2 = V[C + 2] * iw, v2 = V[C + 3] * ih;
      const D = (u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0); if (Math.abs(D) < 1e-6) continue;
      const a = ((x1 - x0) * (v2 - v0) - (x2 - x0) * (v1 - v0)) / D, cc = ((x2 - x0) * (u1 - u0) - (x1 - x0) * (u2 - u0)) / D, b = ((y1 - y0) * (v2 - v0) - (y2 - y0) * (v1 - v0)) / D, d = ((y2 - y0) * (u1 - u0) - (y1 - y0) * (u2 - u0)) / D;
      const mx = (x0 + x1 + x2) / 3, my = (y0 + y1 + y2) / 3, g = (x, y) => { const dx = x - mx, dy = y - my, q = 1 + 0.7 / Math.max(1, Math.hypot(dx, dy)); return [mx + dx * q, my + dy * q]; };   // grown by under a pixel, so neighbours overlap instead of leaving hairlines
      const p0 = g(x0, y0), p1 = g(x1, y1), p2 = g(x2, y2);
      c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.beginPath(); c.moveTo(p0[0], p0[1]); c.lineTo(p1[0], p1[1]); c.lineTo(p2[0], p2[1]); c.closePath(); c.clip();
      c.setTransform(a, b, cc, d, x0 - a * u0 - cc * v0, y0 - b * u0 - d * v0);
      const ux = Math.max(0, Math.floor(Math.min(u0, u1, u2)) - 1), vy = Math.max(0, Math.floor(Math.min(v0, v1, v2)) - 1), uw = Math.min(iw - ux, Math.ceil(Math.max(u0, u1, u2)) - ux + 2), vh = Math.min(ih - vy, Math.ceil(Math.max(v0, v1, v2)) - vy + 2);
      if (uw > 0 && vh > 0) c.drawImage(im, ux, vy, uw, vh, ux, vy, uw, vh); c.restore();
    }
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; this.stat.tris += n / 3; this.stat.calls++;
  }
  quad(name, x, y, w, h, u0 = 0, v0 = 0, u1 = 1, v1 = 1, o = {}) {
    const T = this.tex[name]; if (!T) return; const c = this.c, s = this.off.s; c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = o.alpha === undefined ? 1 : o.alpha; c.globalCompositeOperation = o.add ? 'lighter' : 'source-over';
    const im = T.lv[0]; c.drawImage(im, u0 * T.w, v0 * T.h, (u1 - u0) * T.w, (v1 - v0) * T.h, x * s + this.off.x, y * s + this.off.y, w * s, h * s); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; this.stat.calls++;
  }
  beginFigure(x, y, w, h) {
    const s = this.view.s, pw = Math.ceil(w * s), ph = Math.ceil(h * s); for (const k of [this.lay, this.tmp]) if (k.width !== pw || k.height !== ph) { k.width = pw; k.height = ph; }
    this.c = this.lay.getContext('2d'); this.c.setTransform(1, 0, 0, 1, 0, 0); this.c.clearRect(0, 0, pw, ph); this.box = { x, y }; this.off = { s, x: -x * s, y: -y * s };
  }
  endFigure(o = {}) {
    const s = this.view.s, L = this.lay, t = this.tmp, tc = t.getContext('2d'), out = this.top, X = this.box.x * s + this.view.x, Y = this.box.y * s + this.view.y; this.c = out; this.off = this.view;
    const paint = (col, cut, px, py) => { tc.setTransform(1, 0, 0, 1, 0, 0); tc.globalCompositeOperation = 'copy'; tc.drawImage(L, 0, 0); tc.globalCompositeOperation = 'source-in'; tc.fillStyle = col; tc.fillRect(0, 0, t.width, t.height); if (cut) { tc.globalCompositeOperation = 'destination-out'; tc.drawImage(L, px, py); } };
    out.setTransform(1, 0, 0, 1, 0, 0); out.globalAlpha = o.alpha === undefined ? 1 : o.alpha;
    paint('#1a1233'); const r = (o.ink === undefined ? INK_W : o.ink) * s; for (let i = 0; i < 12; i++) { const k = i * Math.PI / 6, dx = Math.cos(k), dy = Math.sin(k), q = r * (1 - 0.34 * (dx * 0.62 - dy * 0.785)); out.drawImage(t, X + dx * q, Y + dy * q); }
    out.drawImage(L, X, Y);
    const m = (o.rim === undefined ? 1.15 : o.rim) * s; out.globalCompositeOperation = 'lighter'; out.globalAlpha *= 0.3; paint('rgb(255,219,158)', true, -0.62 * m, 0.785 * m); out.drawImage(t, X, Y);
    if (o.glow) { out.globalAlpha *= o.glow; paint('rgb(90,184,255)', true, 0.5 * m, -0.63 * m); out.drawImage(t, X, Y); }
    out.globalCompositeOperation = 'source-over'; out.globalAlpha = 1;
  }
  end() {}
  info() { return 'Canvas 2D'; }
}

export function createRenderer(cv, force2d) {
  if (!force2d) try { return new GLRenderer(cv); } catch (e) { console.warn('WebGL2 unavailable, using Canvas 2D:', e.message); const n = cv.cloneNode(); cv.replaceWith(n); cv = n; }
  return new C2Renderer(cv);
}
