/* Sandglass Coliseum: the sound bank. Every sound in the game starts here, computed from scratch in plain arithmetic: no samples, no downloads.
   bankCode() is self-contained on purpose. Its source text is what the Worker in audio.js runs, so nothing here ever takes time from a frame.
   An ATOM is one short mono recording in several VARIANTS (a different throw of the dice each). The game never plays an atom as it is:
   audio.js stacks two to four of them per event and shifts pitch, level and timing every time. */
(function (root) {
  'use strict';
  function bankCode() {
    const TAU = Math.PI * 2;
    let SR = 32000;   // set per atom: dull sounds are stored at a lower rate to save memory
    const Rng = s => {   // private generator. The game's Math.random is never touched: the simulation owns it
      const m = new Int32Array(1); m[0] = Math.imul(s | 0, 2654435761) ^ 0x9e3779b9 || 7;   // in a typed array: a plain variable would be boxed on every throw
      const f = () => { let a = m[0]; a ^= a << 13; a ^= a >>> 17; a ^= a << 5; m[0] = a; return (a >>> 0) * 2.3283064365386963e-10; };
      for (let i = 0; i < 6; i++) f();
      f.r = (lo, hi) => lo + f() * (hi - lo); f.n = () => { let a = m[0]; a ^= a << 13; a ^= a >>> 17; a ^= a << 5; m[0] = a; return a * 4.656612873077393e-10; }; f.x = (lo, hi) => lo * Math.pow(hi / lo, f()); return f;
    };
    // ---- shapes over time
    const ad = (a, d) => t => t < a ? t / a : Math.exp(-(t - a) / d);                                            // snap in, ring out
    const bell = (p, k) => (t, D) => { const u = t / D, x = u < p ? u / p : 1 - (u - p) / (1 - p); return x <= 0 ? 0 : Math.pow(x * x * (3 - 2 * x), k || 1); };   // swell and pass: whooshes
    const rise = k => (t, D) => Math.pow(Math.min(1, t / D), k || 3);                                             // the reversed kind: something being drawn in
    const flat = (a, r) => (t, D) => Math.min(1, t / a, Math.max(0, (D - t) / r));
    const at = (f, u) => {   // a number, or [f0, f1, ...] evenly spaced and glided through by ratio
      if (typeof f === 'number') return f; const n = f.length - 1, x = Math.min(0.99999, Math.max(0, u)) * n, i = x | 0;
      return f[i] * Math.pow(f[i + 1] / f[i], x - i);
    };
    // ---- generators. All of them ADD into o
    function noise(o, R, t0, D, f, q, g, env, type) {   // white noise through a state-variable filter whose cutoff may move
      const i0 = t0 * SR | 0, n = Math.min(D * SR | 0, o.length - i0), k = 1 / q; let c1 = 0, c2 = 0, a1 = 0, a2 = 0, a3 = 0, e0 = env(0, D) * g, e1 = e0, ty = type === 'lp' ? 1 : type === 'hp' ? 2 : 0;
      for (let i = 0; i < n; i++) {
        const j = i & 15;
        if (!j) { const G = Math.tan(Math.PI * Math.min(at(f, i / n), SR * 0.46) / SR); a1 = 1 / (1 + G * (G + k)); a2 = G * a1; a3 = G * a2; e0 = e1; e1 = env((i + 16) / SR, D) * g; }
        const v0 = R.n(), v3 = v0 - c2, v1 = a1 * c1 + a2 * v3, v2 = c2 + a2 * c1 + a3 * v3; c1 = 2 * v1 - c1; c2 = 2 * v2 - c2;
        o[i0 + i] += (ty === 0 ? k * v1 : ty === 1 ? v2 : v0 - k * v1 - v2) * (e0 + (e1 - e0) * j / 16);
      }
    }
    function tone(o, t0, D, f, g, env, w) {   // w: { wave, fm: [ratio, index], vib: [Hz, depth, delay], ph }
      w = w || {}; const i0 = t0 * SR | 0, n = Math.min(D * SR | 0, o.length - i0), wave = w.wave || 'sin'; let p = w.ph || 0, p2 = 0, inc = 0, e0 = 0, e1 = env(0, D) * g, ix = 0;
      for (let i = 0; i < n; i++) {
        const j = i & 15, t = i / SR;
        if (!j) { let F = at(f, i / n); if (w.vib) F *= 1 + w.vib[1] * Math.sin(TAU * w.vib[0] * t) * Math.min(1, t / (w.vib[2] || 0.001)); inc = F / SR; e0 = e1; e1 = env((i + 16) / SR, D) * g; if (w.fm) ix = w.fm[1] * (w.fm[2] ? Math.exp(-t / w.fm[2]) : 1); }
        p += inc; if (p >= 1) p -= 1; let y;
        if (wave === 'sin') { if (w.fm) { p2 += inc * w.fm[0]; y = Math.sin(TAU * p + ix * Math.sin(TAU * p2)); } else y = Math.sin(TAU * p); }
        else if (wave === 'tri') y = p < 0.5 ? 4 * p - 1 : 3 - 4 * p;
        else {   // saw or pulse, with the corner rounded so it does not alias
          const saw = q => { let v = 2 * q - 1; if (q < inc) { const z = q / inc; v -= z + z - z * z - 1; } else if (q > 1 - inc) { const z = (q - 1) / inc; v -= z * z + z + z + 1; } return v; };
          y = wave === 'saw' ? saw(p) : 0.5 * (saw(p) - saw((p + (w.pw || 0.3)) % 1));
        }
        o[i0 + i] += y * (e0 + (e1 - e0) * j / 16);
      }
    }
    function modes(o, t0, L, g, hit) {   // things that ring: each [hz, level, decay seconds]. hit: seconds the strike takes to build
      const i0 = t0 * SR | 0; hit = (hit || 0.0006) * SR;
      for (const [f, a, d, ph] of L) {
        if (f > SR * 0.47 || a === 0) continue; const w = TAU * f / SR, r = Math.exp(-1 / (d * SR)), n = Math.min(o.length - i0, d * SR * 8 | 0), c = 2 * r * Math.cos(w), r2 = r * r;
        let y1 = Math.sin((ph || 0) - w) / r, y2 = Math.sin((ph || 0) - 2 * w) / r2;
        for (let i = 0; i < n; i++) { const y = c * y1 - r2 * y2; y2 = y1; y1 = y; o[i0 + i] += y * a * g * (i < hit ? i / hit : 1); }
      }
    }
    function grains(o, R, t0, D, n, lo, hi, d0, d1, g, spread) {   // sand, gravel, sparks: a crowd of tiny rings. spread(u) maps a dice throw to a time
      for (let i = 0; i < n; i++) { const u = R(), t = t0 + (spread ? spread(u) : u) * D; if (t * SR >= o.length - 4) continue; const f = typeof lo === 'function' ? lo(t - t0) * R.r(0.7, 1.4) : R.x(lo, hi); modes(o, t, [[f, R.r(0.15, 1) * (R() < 0.12 ? 1.8 : 1), R.x(d0, d1), R() * TAU]], g, 0.0001); }
    }
    function pluck(o, R, t0, f, D, g, bright, damp, pick) {   // a plucked string: a delay line that loses its highs on every trip
      const i0 = t0 * SR | 0, n = Math.min(D * SR | 0, o.length - i0), P = SR / f - 0.5, N = P | 0, fr = P - N, C = (1 - fr) / (1 + fr), b = new Float32Array(N); let lp = 0, m = 0;
      for (let i = 0; i < N; i++) { lp += (R.n() - lp) * bright; b[i] = lp; m += lp; } m /= N; const K = Math.max(1, N * (pick || 0.18) | 0), c = b.slice(); for (let i = 0; i < N; i++) b[i] = c[i] - m - (c[(i + N - K) % N] - m) * 0.85;
      let k = 0, z = 0, ax = 0, ay = 0; const fb = Math.pow(0.001, 1 / (f * damp));
      for (let i = 0; i < n; i++) { const x = b[k], y = (x + z) * 0.5; z = x; const s = C * y + ax - C * ay; ax = y; ay = s; b[k] = s * fb; if (++k >= N) k = 0; o[i0 + i] += x * g * Math.min(1, (n - i) / (0.02 * SR)); }
    }
    // ---- treatments, in place
    function form(o, L, dry) {   // a throat or a body: parallel resonances [hz or glide, q, level]
      const x = o.slice(); for (let i = 0; i < o.length; i++) o[i] *= dry || 0;
      for (const [f, q, g] of L) { let c1 = 0, c2 = 0, a1 = 0, a2 = 0, a3 = 0; const k = 1 / q; for (let i = 0; i < x.length; i++) { if (!(i & 31)) { const G = Math.tan(Math.PI * Math.min(at(f, i / x.length), SR * 0.46) / SR); a1 = 1 / (1 + G * (G + k)); a2 = G * a1; a3 = G * a2; } const v3 = x[i] - c2, v1 = a1 * c1 + a2 * v3, v2 = c2 + a2 * c1 + a3 * v3; c1 = 2 * v1 - c1; c2 = 2 * v2 - c2; o[i] += k * v1 * g; } }
      return o;
    }
    const sat = (o, d) => { const n = Math.tanh(d); for (let i = 0; i < o.length; i++) o[i] = Math.tanh(o[i] * d) / n; return o; };
    const lp = (o, f, two) => { const k = 1 - Math.exp(-TAU * f / SR); for (let r = 0; r < (two ? 2 : 1); r++) { let y = 0; for (let i = 0; i < o.length; i++) o[i] = y += (o[i] - y) * k; } return o; };
    const hp = (o, f) => { const k = 1 - Math.exp(-TAU * f / SR); let y = 0; for (let i = 0; i < o.length; i++) { y += (o[i] - y) * k; o[i] -= y; } return o; };
    const am = (o, fn) => { for (let i = 0; i < o.length; i++) o[i] *= fn(i / SR); return o; };
    const mix = (o, x, g, t0) => { const i0 = (t0 || 0) * SR | 0; for (let i = 0; i < x.length && i0 + i < o.length; i++) o[i0 + i] += x[i] * g; return o; };
    const tmp = s => new Float32Array(s * SR | 0);
    const norm1 = o => { let p = 1e-6; for (let i = 0; i < o.length; i++) p = Math.max(p, Math.abs(o[i])); for (let i = 0; i < o.length; i++) o[i] /= p; return o; };
    function hall(o, sec, wet, dark) {   // stone all round: four combs and two all-passes, baked into the few sounds that deserve a tail of their own
      const x = o.slice(), y = new Float32Array(o.length);
      for (const d of [0.0311, 0.0373, 0.0427, 0.0479]) { const N = d * SR | 0, b = new Float32Array(N), g = Math.pow(0.001, d / sec); let k = 0, s = 0; for (let i = 0; i < o.length; i++) { const v = b[k]; s += (v - s) * dark; b[k] = x[i] + s * g; y[i] += v * 0.3; if (++k >= N) k = 0; } }
      for (const d of [0.0051, 0.0017]) { const N = d * SR | 0, b = new Float32Array(N); let k = 0; for (let i = 0; i < o.length; i++) { const v = b[k], z = y[i] - 0.6 * v; b[k] = z; y[i] = v + 0.6 * z; if (++k >= N) k = 0; } }
      for (let i = 0; i < o.length; i++) o[i] = x[i] + y[i] * wet; return o;
    }
    const D6 = 1174.66, scale = [0, 2, 3, 6, 7, 9, 10], deg = n => Math.pow(2, (scale[((n % 7) + 7) % 7] + 12 * Math.floor(n / 7)) / 12);   // the arena's own mode on D: a minor third with a raised fourth
    const ring = (f, R, L, k) => L.map(([m, a, d], i) => [f * m * (1 + R.n() * (k || 0.01)), a * (i ? R.x(0.5, 1.7) : R.r(0.9, 1.1)), d * R.x(0.72, 1.32), R() * TAU]);   // a different spot is struck each time: the pitch stays, the colour moves
    const WOOD = [[1, 1, 0.045], [2.31, 0.6, 0.028], [3.92, 0.35, 0.016], [5.7, 0.2, 0.009]], IRON = [[1, 1, 0.16], [1.51, 0.7, 0.12], [2.32, 0.6, 0.09], [3.17, 0.45, 0.06], [4.61, 0.3, 0.04], [6.2, 0.2, 0.025]];
    const GLASS = [[1, 1, 0.5], [2.76, 0.42, 0.26], [5.4, 0.22, 0.12], [8.93, 0.1, 0.06]], CRYSTAL = [[1, 1, 0.13], [2.02, 0.38, 0.08], [3.01, 0.3, 0.05], [5.23, 0.16, 0.025]];
    const bark = (o, R, t0, D, f, g, forms, rough, breath, wave) => {   // a creature's throat: a rough source, some breath, resonances
      const x = tmp(D + 0.05); tone(x, 0, D, f, 1, flat(0.012, D * 0.45), { wave: wave || 'pulse', pw: 0.22, vib: [R.r(30, 44), rough, 0.01] }); if (breath) noise(x, R, 0, D, [2400, 1500], 0.6, breath, flat(0.01, D * 0.5));
      form(x, forms, 0.05); mix(o, norm1(x), g, t0);
    };
    const boomer = (o, R, big) => {   // crack, punch, roar, rumble, falling stone
      const x = tmp(0.9); noise(x, R, 0, 0.03, 4200, 0.6, 1.5, ad(0.0004, 0.006), 'lp'); tone(x, 0, 0.75, [210 * R.r(0.92, 1.08), 88, 52, 40, 36], 1.5, ad(0.002, 0.2 * big)); noise(x, R, 0, 0.8, [3400, 1300, 560, 300], 0.7, 1.5, ad(0.003, 0.16 * big), 'lp'); sat(x, 2.6);
      mix(o, x, 0.9); { const m = tmp(0.9); noise(m, R, 0, 0.9, [2900, 1500, 820, 520], 0.8, 1.6, ad(0.003, 0.13)); am(m, t => 0.75 + 0.25 * Math.sin(TAU * 47 * t + 3 * Math.sin(TAU * 13 * t))); mix(o, sat(m, 3), 0.62, 0.004); } const y = tmp(1.7); noise(y, R, 0, 1.7, [260, 150, 90], 0.8, 1, ad(0.05, 0.5), 'lp'); am(y, t => 0.65 + 0.35 * Math.sin(t * 31 + 2 * Math.sin(t * 9))); mix(o, sat(y, 2), 0.62 * big, 0.04);
      grains(o, R, 0.1, 1.3, 90, 500, 3800, 0.002, 0.012, 0.09, u => u * u);
    };

    /* ---- the atoms: name: [variants, seconds, sample rate, paint(o, R, v), { loop }] ---- */
    const A = {
      // feet
      'sand': [6, 0.2, 32000, (o, R) => { const b = R.r(0.055, 0.075); noise(o, R, 0, 0.07, [900, 520], 0.7, 0.5, bell(0.25, 1), 'lp'); grains(o, R, 0, 0.055, 70, 1700, 6500, 0.0003, 0.0011, 0.2, u => Math.sqrt(u)); grains(o, R, b, 0.09, 60, 2600, 8500, 0.0002, 0.0008, 0.13, u => u * u); noise(o, R, b, 0.08, [3000, 4600], 0.8, 0.13, bell(0.3, 1)); }],
      'stone': [6, 0.13, 24000, (o, R) => { const f = R.r(165, 215); modes(o, 0, [[f, 0.8, 0.02], [f * 2.5, 0.5, 0.011], [f * 5.2, 0.34, 0.006], [f * 9.5, 0.3, 0.004]], 0.5, 0.0008); noise(o, R, 0, 0.03, R.r(1700, 2700), 1.1, 1.15, ad(0.0006, 0.006)); noise(o, R, 0.02, 0.09, [4200, 2800], 0.8, 0.12, bell(0.3, 1)); }],
      'plank': [6, 0.18, 32000, (o, R) => { modes(o, 0, ring(R.r(205, 250), R, WOOD, 0.04), 0.7, 0.001); noise(o, R, 0, 0.03, 1300, 0.9, 0.9, ad(0.0006, 0.007)); if (R() < 0.35) grains(o, R, 0.03, 0.09, 14, 600, 1500, 0.002, 0.006, 0.05); }],
      'creak': [4, 0.3, 24000, (o, R) => { let t = 0.01, r = R.r(0.018, 0.026); while (t < 0.26) { const e = Math.sin(Math.PI * t / 0.27); modes(o, t, [[430 * R.r(0.97, 1.03), 1, 0.006], [980, 0.7, 0.004], [1850, 0.45, 0.003]], 0.35 * e); r *= R.r(0.86, 1.06); t += Math.max(0.006, r); } noise(o, R, 0, 0.26, [1600, 2600], 0.9, 0.09, bell(0.5, 1)); }],
      'cloth': [4, 0.22, 24000, (o, R) => { noise(o, R, 0, 0.2, [900, 2200, 1100], 0.7, 0.8, bell(0.22, 1.4)); const f = R.r(24, 29); am(o, t => 0.6 + 0.4 * Math.sin(TAU * f * t)); }],
      'thud': [4, 0.3, 16000, (o, R) => { tone(o, 0, 0.26, [165 * R.r(0.92, 1.08), 72, 55], 1, ad(0.002, 0.06)); noise(o, R, 0, 0.09, [1100, 420], 0.7, 0.8, ad(0.001, 0.018), 'lp'); sat(o, 2.2); noise(o, R, 0, 0.06, R.r(700, 1000), 0.9, 0.7, ad(0.001, 0.016)); }],
      'spray': [4, 0.5, 32000, (o, R) => { grains(o, R, 0, 0.42, 210, t => 5200 - 6500 * t, 0, 0.0002, 0.0012, 0.16, u => u * u); noise(o, R, 0, 0.36, [3600, 2200], 0.6, 0.22, ad(0.006, 0.08)); }],
      // things that cut the air
      'air.s': [5, 0.17, 32000, (o, R) => { const c = R.r(0.9, 1.1); noise(o, R, 0, 0.15, [1200 * c, 3600 * c, 1900 * c], 1.5, 1, bell(0.42, 1.6)); noise(o, R, 0.02, 0.12, [4200, 7600, 5200], 0.9, 0.3, bell(0.4, 1.5)); }],
      'air.m': [5, 0.27, 32000, (o, R) => { const c = R.r(0.9, 1.1); noise(o, R, 0, 0.25, [480 * c, 1500 * c, 720 * c], 1.5, 1, bell(0.45, 1.6)); noise(o, R, 0.03, 0.2, [2400, 4400, 2600], 0.9, 0.24, bell(0.4, 1.6)); }],
      'air.l': [4, 0.42, 16000, (o, R) => { const c = R.r(0.92, 1.08); noise(o, R, 0, 0.4, [190 * c, 620 * c, 300 * c], 1.4, 1, bell(0.52, 1.5)); noise(o, R, 0.06, 0.3, [900, 2100, 1000], 0.8, 0.34, bell(0.5, 1.7)); tone(o, 0.05, 0.32, [62, 105, 70], 0.3, bell(0.5, 1.4)); }],
      'crack': [4, 0.26, 32000, (o, R) => { noise(o, R, 0, 0.075, [700, 5200], 1.2, 0.5, rise(2.5)); for (const [t, g] of [[0.075, 1.6], [0.086 + R.r(0, 0.004), 0.5], [0.104, 0.28], [0.135, 0.14]]) { noise(o, R, t, 0.03, R.r(3400, 4600), 0.6, g, ad(0.0002, 0.0045)); } modes(o, 0.075, [[1450, 0.7, 0.007], [2900, 0.6, 0.005]], 0.8, 0.0002); noise(o, R, 0.08, 0.15, [2600, 900], 0.7, 0.14, ad(0.002, 0.04)); }],
      'twang': [4, 0.42, 24000, (o, R) => { pluck(o, R, 0.004, R.r(142, 156), 0.4, 0.9, 0.75, 0.22, 0.08); noise(o, R, 0, 0.02, 2900, 1, 0.7, ad(0.0004, 0.004)); modes(o, 0, [[205, 0.8, 0.02], [410, 0.4, 0.012]], 0.5); }],
      'whirr': [1, 0.63, 16000, (o, R) => { noise(o, R, 0, 0.63, 980, 1.3, 1, () => 1); noise(o, R, 0, 0.63, 2700, 1, 0.3, () => 1); am(o, t => { const s = Math.sin(Math.PI * t / 0.1); return 0.08 + 0.92 * Math.pow(s * s, 2.2); }); }, { loop: 0.03 }],
      'flutter': [4, 0.34, 32000, (o, R) => { noise(o, R, 0, 0.3, [2400, 4600, 3000], 0.9, 1, bell(0.3, 1.2)); const f = R.r(34, 42); am(o, t => 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(TAU * f * t), 2)); }],
      'spark': [5, 0.34, 32000, (o, R) => { const x = tmp(0.3); tone(x, 0, 0.28, [118, 96], 0.8, ad(0.001, 0.09), { wave: 'saw' }); let g = 1, nx = 0; for (let i = 0; i < x.length; i++) { if (i >= nx) { g = R() < 0.42 ? 0 : R.r(0.3, 1.3); nx = i + R.x(0.0008, 0.011) * SR; } x[i] = (x[i] + R.n() * 0.5 * Math.exp(-i / SR / 0.07)) * g; } hp(x, 900); mix(o, sat(x, 2.5), 0.8); grains(o, R, 0, 0.3, 46, 3000, 11000, 0.0002, 0.0009, 0.5, u => u * u); noise(o, R, 0, 0.012, 5200, 0.7, 1, ad(0.0002, 0.0025)); }],
      // things that are struck
      'body': [6, 0.16, 24000, (o, R) => { tone(o, 0, 0.13, [330 * R.r(0.9, 1.1), 150, 105], 0.95, ad(0.0008, 0.028)); noise(o, R, 0, 0.06, [2100, 750], 0.8, 0.95, ad(0.0006, 0.011)); sat(o, 2); }],
      'knock': [5, 0.17, 24000, (o, R) => { modes(o, 0, ring(R.r(420, 500), R, [[1, 1, 0.032], [2.42, 0.7, 0.02], [4.1, 0.45, 0.011], [6.6, 0.25, 0.006]], 0.03), 0.8, 0.0005); noise(o, R, 0, 0.02, 2300, 1, 0.5, ad(0.0004, 0.0035)); }],
      'slice': [5, 0.17, 32000, (o, R) => { noise(o, R, 0, 0.08, [8200, 2600], 1.1, 1, ad(0.003, 0.02)); modes(o, 0.004, ring(R.r(2900, 3500), R, [[1, 0.5, 0.05], [1.53, 0.42, 0.036], [2.17, 0.3, 0.024]], 0.02), 0.32); }],
      'maul': [4, 0.6, 24000, (o, R) => { const c = R.r(0.94, 1.06); modes(o, 0, [[84, 1, 0.2], [133, 0.85, 0.15], [251, 0.75, 0.1], [398, 0.7, 0.085], [617, 0.95, 0.075], [993, 0.9, 0.055], [1510, 0.75, 0.04], [2260, 0.5, 0.024]].map(m => [m[0] * c * (1 + R.n() * 0.012), m[1], m[2], R() * TAU]), 0.5, 0.0005); tone(o, 0, 0.22, [185, 60, 44], 1, ad(0.001, 0.06)); noise(o, R, 0, 0.09, [3600, 900], 0.7, 1.3, ad(0.0005, 0.018), 'lp'); sat(o, 2.8); grains(o, R, 0.03, 0.4, 50, 900, 4200, 0.0008, 0.004, 0.08, u => u * u); }],
      'tink': [5, 0.3, 24000, (o, R) => { modes(o, 0, ring(R.r(1580, 1820), R, IRON, 0.015), 0.42, 0.0003); noise(o, R, 0, 0.012, 5200, 0.8, 0.5, ad(0.0002, 0.0022)); }],
      'mercy': [4, 0.45, 24000, (o, R) => { modes(o, 0, ring(R.r(436, 444), R, [[1, 1, 0.17], [2, 0.55, 0.13], [2.76, 0.42, 0.09], [5.4, 0.2, 0.04]], 0.004), 0.6, 0.002); noise(o, R, 0, 0.04, 700, 0.8, 0.5, ad(0.001, 0.01)); }],
      'chain': [4, 0.26, 24000, (o, R) => { let t = 0; for (let i = 0; i < 6; i++) { modes(o, t, ring(R.r(1900, 3300), R, [[1, 0.7, 0.022], [1.62, 0.5, 0.016], [2.7, 0.3, 0.009]], 0.03), 0.42 * Math.pow(0.86, i), 0.0002); t += R.r(0.012, 0.032); } }],
      'frost': [5, 0.4, 32000, (o, R) => { for (let i = 0; i < 9; i++) modes(o, R() * R() * 0.09, ring(R.x(2300, 6800), R, [[1, 0.7, 0.07], [1.47, 0.4, 0.04], [2.09, 0.25, 0.02]], 0.02), 0.2, 0.0002); noise(o, R, 0, 0.2, [6800, 4200], 0.8, 0.3, ad(0.002, 0.045)); }],
      'shell': [5, 0.13, 24000, (o, R) => { const f = R.r(820, 1080); for (const t of [0, R.r(0.016, 0.028)]) modes(o, t, [[f * (t ? 1.18 : 1), 1, 0.009], [f * 2.63, 0.6, 0.006], [f * 4.4, 0.3, 0.003]], t ? 0.4 : 0.7, 0.0003); }],
      // the four beasts. Each keeps one voice for biting and hurting, so they are told apart with the eyes shut
      'glassy.hurt': [4, 0.3, 32000, (o, R) => { const c = R.r(0.93, 1.07); tone(o, 0, 0.13, [1250 * c, 1980 * c, 1100 * c], 0.55, bell(0.2, 1), { fm: [2.71, 1.3] }); for (let i = 0; i < 4; i++) modes(o, 0.02 + R() * 0.07, ring(R.r(2100, 3600), R, CRYSTAL, 0.02), 0.2); }],
      'glassy.bite': [3, 0.28, 32000, (o, R) => { for (let i = 0; i < 6; i++) modes(o, 0.018 * i * R.r(0.9, 1.1), ring(1300 * Math.pow(1.13, i), R, [[1, 0.8, 0.018], [2.76, 0.5, 0.01]], 0.02), 0.5); tone(o, 0.08, 0.12, [900, 1500], 0.3, bell(0.5, 1), { fm: [2.71, 1] }); }],
      'ember.hurt': [4, 0.28, 32000, (o, R) => { bark(o, R, 0, 0.17, [560 * R.r(0.92, 1.08), 380, 250], 0.8, [[[1100, 760], 5, 1], [2500, 6, 0.7], [3900, 5, 0.3]], 0.09, 0.8); grains(o, R, 0.02, 0.24, 26, 1800, 7000, 0.0004, 0.002, 0.3, u => u * u); }],
      'ember.bite': [4, 0.34, 32000, (o, R) => { noise(o, R, 0, 0.16, [2600, 5200], 1.6, 0.6, rise(1.6)); bark(o, R, 0.1, 0.16, [210, 300 * R.r(0.94, 1.06), 190], 0.9, [[[640, 900], 4, 1], [1800, 5, 0.8], [3300, 5, 0.35]], 0.12, 0.7); grains(o, R, 0.1, 0.2, 24, 2000, 7000, 0.0004, 0.002, 0.3); }],
      'obsid.hurt': [4, 0.46, 16000, (o, R) => { bark(o, R, 0, 0.32, [96 * R.r(0.94, 1.06), 74, 58], 0.95, [[[420, 260], 3.5, 1], [760, 5, 0.75], [1450, 6, 0.4]], 0.22, 0.5); modes(o, 0.01, ring(R.r(610, 680), R, [[1, 0.6, 0.12], [1.49, 0.5, 0.09], [2.37, 0.3, 0.06]], 0.02), 0.22); sat(o, 1.6); }],
      'obsid.bite': [3, 0.62, 16000, (o, R) => { bark(o, R, 0, 0.5, [54, 88 * R.r(0.95, 1.05), 62], 1, [[[300, 640, 330], 3, 1], [[900, 1300], 4, 0.7], [2300, 5, 0.25]], 0.26, 0.6); sat(o, 2.2); }],
      'gilt.hurt': [3, 0.4, 24000, (o, R) => { bark(o, R, 0, 0.12, [700, 1180 * R.r(0.95, 1.05), 620], 0.8, [[[1250, 1700], 4, 1], [2900, 5, 0.6]], 0.02, 0.2, 'saw'); for (const n of [0, 2, 4]) modes(o, 0.03 + n * 0.018, ring(D6 * 2 * deg(n), R, CRYSTAL, 0.003), 0.18); }],
      'gilt.bite': [3, 0.3, 24000, (o, R) => { bark(o, R, 0, 0.07, [820, 1240], 0.7, [[1500, 4, 1], [3000, 5, 0.6]], 0.02, 0.2, 'saw'); bark(o, R, 0.1, 0.09, [900, 1420 * R.r(0.95, 1.05), 800], 0.9, [[1700, 4, 1], [3200, 5, 0.6]], 0.02, 0.2, 'saw'); }],
      'oof': [3, 0.24, 16000, (o, R, v) => { const f = R.r(188, 214); bark(o, R, 0, 0.16, [f * 1.1, f * 1.24, f * 0.82], 0.9, [[[620, 760, 520], 5, 1], [[1080, 1250, 960], 7, 0.6], [2500, 6, 0.2]], 0.025, 0.55, 'pulse'); }],   // a nomad losing their breath. Each plays it at their own pitch
      // snare, capture, jewels
      'lasso': [4, 0.32, 24000, (o, R) => { noise(o, R, 0, 0.3, [900, 2400, 3600], 1.6, 0.8, bell(0.35, 1.4)); am(o, t => 0.55 + 0.45 * Math.sin(TAU * (18 + 60 * t) * t)); for (let i = 0; i < 3; i++) modes(o, 0.03 + i * 0.045, ring(D6 * deg(i * 2), R, CRYSTAL, 0.004), 0.12); }],
      'cinch': [3, 0.34, 32000, (o, R) => { let t = 0, r = 0.02; while (t < 0.17) { noise(o, R, t, 0.012, 1500 + 9000 * t, 1.5, 0.45 + t * 2, ad(0.0005, 0.003)); t += r; r = Math.max(0.0032, r * 0.86); } modes(o, 0.175, ring(330, R, WOOD, 0.03), 0.9); noise(o, R, 0.175, 0.05, 2400, 0.8, 1, ad(0.0005, 0.009)); }],
      'flop': [3, 0.26, 16000, (o, R) => { for (const t of [0, R.r(0.07, 0.09), R.r(0.13, 0.15)]) noise(o, R, t, 0.07, [900, 420], 0.8, t ? 0.4 : 0.9, ad(0.003, 0.016), 'lp'); noise(o, R, 0, 0.2, [2200, 1400], 0.7, 0.14, ad(0.004, 0.05)); }],
      'nope': [4, 0.26, 24000, (o, R) => { for (const [t, f] of [[0, 440], [0.095, 329.6]]) { modes(o, t, [[f, 0.8, 0.034], [f * 2.4, 0.85, 0.024], [f * 4.3, 0.5, 0.012]], 0.7, 0.001); noise(o, R, t, 0.02, 1100, 0.8, 0.3, ad(0.0008, 0.005)); } }],
      'jewel': [6, 0.42, 24000, (o, R, v) => { modes(o, 0, ring(D6, R, CRYSTAL.map(m => [m[0], m[1], m[2] * 1.35]), 0.0016), 0.6, 0.0004); modes(o, 0.028 + v * 0.002, ring(D6 * 2, R, CRYSTAL, 0.002), 0.2, 0.0003); noise(o, R, 0, 0.008, 7200, 0.8, 0.28, ad(0.0002, 0.0014)); }],
      'glass': [4, 1.1, 24000, (o, R) => { modes(o, 0, ring(587.33, R, GLASS, 0.0009), 0.55, 0.0012); modes(o, 0, ring(587.33 * 1.0021, R, [[1, 0.5, 0.42], [2.76, 0.2, 0.2]], 0.0006), 0.5, 0.0012); }],
      'spill': [3, 1.05, 24000, (o, R) => { for (let i = 0; i < 26; i++) { const t0 = R() * R() * 0.55, n = (R() * 12 | 0) - 3; let t = t0, g = R.r(0.12, 0.34), gap = R.r(0.07, 0.15); for (let b = 0; b < 3 && t < 0.95; b++) { modes(o, t, ring(D6 * deg(n), R, [[1, 1, 0.055], [2.02, 0.5, 0.035], [5.2, 0.25, 0.012]], 0.004), g, 0.0002); t += gap; gap *= 0.62; g *= 0.5; } } }],
      'crumble': [3, 0.95, 24000, (o, R) => { for (let i = 0; i < 7; i++) modes(o, R() * 0.05, [[R.x(500, 2400), 1, 0.009, R() * 6], [R.x(1500, 4200), 0.6, 0.005, R() * 6]], 0.5, 0.0003); grains(o, R, 0.02, 0.85, 460, t => 4300 * Math.exp(-t * 1.9), 0, 0.0003, 0.0022, 0.15, u => u * Math.sqrt(u)); noise(o, R, 0.01, 0.8, [2300, 900, 450], 0.6, 0.34, ad(0.02, 0.2)); tone(o, 0, 0.2, [130, 60], 0.4, ad(0.003, 0.05)); }],
      // bombs
      'clunk': [3, 0.26, 24000, (o, R) => { modes(o, 0, ring(R.r(228, 246), R, [[1, 1, 0.055], [2.2, 0.7, 0.035], [3.6, 0.5, 0.02], [6.1, 0.3, 0.01]], 0.02), 0.7, 0.0008); modes(o, 0.05, ring(R.r(228, 246) * 1.3, R, WOOD, 0.03), 0.3); noise(o, R, 0.08, 0.16, [5200, 7400], 0.8, 0.3, bell(0.3, 1.2)); }],
      'fuse.up': [2, 0.46, 24000, (o, R) => { noise(o, R, 0, 0.42, [1700, 3000, 5200, 8200], 1.3, 0.8, rise(1.5)); grains(o, R, 0, 0.42, 90, 2600, 9500, 0.0003, 0.0014, 0.4, Math.sqrt); }],   // the same hiss, climbing
      'fuse': [1, 1.4, 24000, (o, R) => { noise(o, R, 0, 1.4, 5600, 0.7, 0.32, () => 1); noise(o, R, 0, 1.4, 1500, 1, 0.12, () => 1); let e = 0.6, tg = 0.6; for (let i = 0; i < o.length; i++) { if (!(i & 255)) tg = R.r(0.35, 1); e += (tg - e) * 0.01; o[i] *= e; } grains(o, R, 0, 1.38, 110, 2400, 9500, 0.0003, 0.0016, 0.42); }, { loop: 0.12 }],
      'plop': [3, 0.5, 24000, (o, R) => { tone(o, 0, 0.17, [1500, 820], 0.16, rise(1.4)); tone(o, 0.17, 0.2, [150, 66], 1, ad(0.002, 0.05)); noise(o, R, 0.17, 0.09, 950, 0.8, 1.3, ad(0.001, 0.018)); grains(o, R, 0.18, 0.28, 90, 1800, 6500, 0.0003, 0.001, 0.12, u => u * u); }],
      'boom': [3, 1.6, 24000, (o, R) => boomer(o, R, 1)],
      'boom.far': [2, 1.6, 12000, (o, R) => { boomer(o, R, 1.15); lp(o, 900, true); }],
      'stones': [3, 1.2, 24000, (o, R) => { for (let i = 0; i < 24; i++) { const t = 0.05 + R() * R() * 1; modes(o, t, [[R.x(320, 1700), 1, R.x(0.006, 0.018), R() * 6], [R.x(900, 3600), 0.5, 0.005, R() * 6]], 0.45 * (1.1 - t) * R.r(0.3, 1)); } grains(o, R, 0, 1.1, 260, 1200, 6500, 0.0003, 0.0015, 0.1, u => u * Math.sqrt(u)); }],
      'ring': [1, 1.6, 24000, (o, R) => { tone(o, 0, 1.55, 3520, 0.25, t => Math.min(1, t / 0.06) * Math.exp(-t / 0.45)); tone(o, 0, 1.55, 3533, 0.22, t => Math.min(1, t / 0.06) * Math.exp(-t / 0.4)); }],
      'glasscrack': [4, 0.7, 32000, (o, R) => { let t = 0; for (let i = 0; i < 16; i++) { modes(o, t, ring(R.x(1700, 5600), R, [[1, 0.8, 0.03], [1.71, 0.5, 0.016], [2.6, 0.3, 0.008]], 0.03), 0.35 * Math.pow(0.9, i), 0.0002); t += R.x(0.006, 0.05); if (t > 0.55) break; } noise(o, R, 0, 0.02, 4500, 0.7, 0.7, ad(0.0002, 0.003)); }],
      // gates and shoes
      'gate.out': [3, 0.62, 24000, (o, R) => { for (const n of [0, 4, 7, 10]) tone(o, 0, 0.46, [293.66 * deg(n), 293.66 * deg(n) * 1.5], 0.2, rise(2.2), { vib: [R.r(5, 8), 0.006, 0.1] }); noise(o, R, 0, 0.46, [500, 5200], 1.5, 0.7, rise(3)); noise(o, R, 0.46, 0.1, [2600, 600], 0.8, 0.3, ad(0.001, 0.02)); }],
      'gate.in': [3, 1.1, 24000, (o, R) => { tone(o, 0, 0.3, [90, 58], 0.6, ad(0.004, 0.08)); for (const n of [0, 4, 7, 8, 11]) modes(o, 0.012 * n * 0.5, ring(293.66 * deg(n), R, [[1, 1, 0.26], [2.76, 0.3, 0.12], [5.4, 0.15, 0.05]], 0.002), 0.2, 0.004); noise(o, R, 0, 0.45, [4800, 1200], 0.8, 0.45, ad(0.004, 0.09)); }],
      'blink': [3, 0.42, 24000, (o, R) => { noise(o, R, 0, 0.07, [700, 6200], 1.2, 0.9, rise(2)); tone(o, 0.07, 0.05, [1500, 420], 0.8, ad(0.0006, 0.011)); for (const n of [7, 11]) modes(o, 0.075, ring(587.33 * deg(n), R, [[1, 1, 0.09], [2.76, 0.3, 0.04]], 0.003), 0.26); noise(o, R, 0.072, 0.09, [6500, 2600], 0.8, 0.4, ad(0.0006, 0.016)); }],
      'veil': [2, 1.0, 16000, (o, R) => { const x = tmp(1); noise(x, R, 0, 0.98, [900, 1400, 900], 0.6, 1, bell(0.3, 1.1)); for (const n of [0, 4, 8]) tone(x, 0, 0.98, 220 * deg(n) * (1 + R.n() * 0.004), 0.16, bell(0.35, 1.2), { wave: 'tri', vib: [5.2 + n * 0.3, 0.012, 0.2] }); form(x, [[[380, 620], 5, 1], [[850, 1250], 7, 0.7], [2600, 6, 0.24]], 0.06); mix(o, norm1(x), 0.9); }],
      'boing': [4, 0.44, 24000, (o, R) => { const c = R.r(0.94, 1.06); tone(o, 0, 0.42, [150 * c, 300 * c, 390 * c, 420 * c], 0.8, ad(0.003, 0.1), { fm: [1.41, 2.4, 0.09], vib: [R.r(24, 30), 0.14, 0.001] }); modes(o, 0, ring(720 * c, R, [[1, 0.6, 0.07], [1.83, 0.4, 0.05], [2.9, 0.25, 0.03]], 0.02), 0.3); }],
      'puff': [4, 0.24, 24000, (o, R) => { noise(o, R, 0, 0.09, [650, 2300], 1.1, 1, bell(0.3, 1.3)); noise(o, R, 0.07, 0.13, [1500, 3200], 1, 0.55, bell(0.3, 1.4)); tone(o, 0, 0.14, [420, 780], 0.22, bell(0.4, 1.2)); }],
      'surge': [4, 0.4, 24000, (o, R) => { noise(o, R, 0, 0.34, [420, 3800, 1500, 700], 1.1, 1, bell(0.2, 1.3)); tone(o, 0, 0.24, [95, 190, 80], 0.5, bell(0.25, 1.2)); noise(o, R, 0, 0.012, 3000, 0.7, 0.7, ad(0.0003, 0.003)); am(o, t => 0.82 + 0.18 * Math.sin(TAU * 31 * t)); }],
      'dig': [3, 0.52, 24000, (o, R) => { noise(o, R, 0, 0.5, [1500, 480], 0.7, 0.9, bell(0.2, 1), 'lp'); am(o, t => 0.45 + 0.55 * Math.pow(Math.abs(Math.sin(Math.PI * 15 * t)), 0.7)); grains(o, R, 0, 0.45, 260, 1300, 6200, 0.0003, 0.0014, 0.16, u => u * Math.sqrt(u)); }],
      'under': [1, 1.3, 16000, (o, R) => { noise(o, R, 0, 1.3, 260, 0.8, 1, () => 1, 'lp'); noise(o, R, 0, 1.3, 900, 1, 0.34, () => 1); am(o, t => 0.6 + 0.4 * Math.sin(TAU * 10 * t / 1.0) * Math.sin(TAU * 3 * t)); grains(o, R, 0, 1.28, 260, 900, 4200, 0.0004, 0.002, 0.16); }, { loop: 0.1 }],
      'cross': [3, 0.5, 24000, (o, R) => { const a = 587.33; tone(o, 0, 0.26, [a, a * 1.5], 0.4, bell(0.6, 1), { fm: [2, 0.7] }); tone(o, 0, 0.26, [a * 2, a * 1.334], 0.34, bell(0.6, 1), { fm: [2, 0.7] }); noise(o, R, 0, 0.26, [900, 4200], 1.4, 0.5, rise(2)); for (const n of [4, 8]) modes(o, 0.25, ring(a * deg(n), R, CRYSTAL, 0.003), 0.35); noise(o, R, 0.25, 0.05, 1600, 0.8, 0.8, ad(0.0006, 0.01)); }],
      'dive': [2, 0.4, 24000, (o, R) => { tone(o, 0, 0.36, [1500, 760, 340], 0.4, bell(0.7, 0.9), { vib: [18, 0.02, 0.05] }); noise(o, R, 0, 0.36, [2600, 900], 1.4, 0.8, rise(1.4)); }],
      'silk': [1, 1.8, 16000, (o, R) => { noise(o, R, 0, 1.8, 1250, 0.8, 1, () => 1); noise(o, R, 0, 1.8, 3600, 0.8, 0.22, () => 1); am(o, t => 0.72 + 0.2 * Math.sin(TAU * 8.33 * t) + 0.08 * Math.sin(TAU * 3.33 * t)); }, { loop: 0.15 }],
      'clank': [4, 0.24, 24000, (o, R) => { modes(o, 0, ring(R.r(290, 330), R, [[1, 1, 0.05], [1.74, 0.8, 0.04], [3.96, 0.5, 0.028], [5.6, 0.3, 0.016]], 0.02), 0.6, 0.0005); noise(o, R, 0, 0.02, 1800, 0.8, 0.5, ad(0.0004, 0.004)); }],
      'studs': [5, 0.1, 32000, (o, R) => { for (let i = 0; i < 4; i++) modes(o, i * R.r(0.007, 0.013), [[R.r(3400, 5200), 1, 0.0022], [R.r(1700, 2300), 0.7, 0.003]], 0.5, 0.0002); }],
      'sucker': [5, 0.12, 32000, (o, R) => { tone(o, 0, 0.03, [320, 1150 * R.r(0.9, 1.1)], 0.9, bell(0.75, 1)); noise(o, R, 0.026, 0.012, 2500, 1, 0.6, ad(0.0004, 0.002)); tone(o, 0.03, 0.06, [620, 380], 0.3, ad(0.001, 0.012)); }],
      // menu, clock, ceremony
      'tap': [5, 0.12, 32000, (o, R) => { modes(o, 0, [[1760, 0.7, 0.018], [2637, 0.45, 0.013], [5274, 0.2, 0.006]].map(m => [m[0] * (1 + R.n() * 0.004), m[1], m[2]]), 0.6, 0.0005); modes(o, 0, [[440, 0.6, 0.016]], 0.5, 0.001); noise(o, R, 0, 0.006, 3600, 0.8, 0.3, ad(0.0003, 0.0014)); }],
      'tick': [3, 0.16, 24000, (o, R) => { modes(o, 0, [[1240 * (1 + R.n() * 0.006), 1, 0.017], [2890, 0.55, 0.009], [396, 0.8, 0.03]], 0.6, 0.0004); noise(o, R, 0, 0.008, 4200, 0.8, 0.4, ad(0.0002, 0.0016)); }],
      'horn': [1, 1.7, 16000, (o, R) => { const x = tmp(1.7); for (let k = 0; k < 3; k++) { const f0 = 146.83 * (1 + (k - 1) * 0.0042), t0 = k * 0.018; for (let h = 1; h <= 14; h++) tone(x, t0, 1.25, [f0 * h * 0.965, f0 * h, f0 * h, f0 * h, f0 * h * 0.992], 0.5 / Math.pow(h, 0.55), (t, D) => { const e = Math.min(1, t / 0.05) * Math.min(1, Math.max(0, (D - t) / 0.3)); return Math.pow(e, 1 + h * 0.16) * (0.82 + 0.18 * Math.min(1, t / 0.4)); }, { vib: [5.1 + k * 0.3, 0.004, 0.5] }); } noise(x, R, 0, 1.2, 700, 0.8, 0.12, flat(0.03, 0.3)); form(x, [[460, 1.4, 1], [1050, 1.8, 0.75], [2300, 2, 0.28]], 0.18); hall(x, 0.9, 0.5, 0.35); mix(o, norm1(x), 0.9); }],
      'gong': [1, 2.8, 16000, (o, R) => { const L = []; for (const [m, a, d] of [[1, 1, 1.1], [1.52, 0.8, 0.9], [2.01, 0.8, 0.8], [2.61, 0.6, 0.7], [3.18, 0.55, 0.6], [3.93, 0.5, 0.5], [4.71, 0.42, 0.42], [5.8, 0.36, 0.34], [7.2, 0.3, 0.26], [9.1, 0.22, 0.2], [11.7, 0.16, 0.13]]) L.push([73.42 * m, a, d, R() * TAU], [73.42 * m * 1.004, a * 0.5, d, R() * TAU]); modes(o, 0, L, 0.2, 0.004); const b = tmp(1.2); noise(b, R, 0, 1.2, [900, 2600, 1500], 1, 0.25, bell(0.18, 1.4)); mix(o, b, 0.6); noise(o, R, 0, 0.05, 420, 0.8, 0.8, ad(0.001, 0.014)); sat(o, 1.4); }],
      // the stands
      'crowd': [1, 6.4, 16000, (o, R) => crowd(o, R, 26, 0, 6.4, [95, 230], () => 0.55, 0.9), { loop: 0.9 }],
      'ooh': [2, 1.7, 16000, (o, R) => { crowd(o, R, 34, 0, 1.7, [110, 300], t => Math.min(1, t / 0.12) * Math.exp(-Math.max(0, t - 0.35) / 0.42), 0, t => 1 + 0.32 * Math.exp(-t / 0.22) - 0.1 * t, [[560, 1020], [500, 900]]); }],
      'cheer': [2, 2.6, 16000, (o, R) => { crowd(o, R, 40, 0, 2.6, [150, 420], t => Math.min(1, t / 0.18) * Math.exp(-Math.max(0, t - 0.7) / 0.62), 0.25, t => 1 + 0.16 * Math.sin(Math.min(1, t / 0.6) * Math.PI), [[720, 1240], [640, 1700]]); for (let i = 0; i < 90; i++) { const t = R() * R() * 2.3; noise(o, R, t, 0.02, R.r(1200, 2400), 1.2, 0.5 * Math.exp(-t), ad(0.0008, 0.004)); } }],
      // the night
      'wind': [2, 8.2, 8000, (o, R, v) => { const ph = R() * 6, f = v ? 0.366 : 0.244; const F = []; for (let i = 0; i <= 40; i++) F.push(300 + 150 * Math.sin(TAU * i / 40 * 2 + ph) + 90 * Math.sin(TAU * i / 40 * 3 + ph * 2)); noise(o, R, 0, 8.2, F, v ? 2.2 : 1.1, 1, () => 1); noise(o, R, 0, 8.2, F.map(x => x * 3.1), 3, 0.16, () => 1); am(o, t => 0.62 + 0.38 * Math.sin(TAU * f / 2 * t + ph)); }, { loop: 1.2 }],
      'torch': [1, 4.4, 20000, (o, R) => { noise(o, R, 0, 4.4, 150, 0.8, 0.5, () => 1, 'lp'); noise(o, R, 0, 4.4, 620, 0.7, 0.12, () => 1); let e = 0.7, tg = 0.7; for (let i = 0; i < o.length; i++) { if (!(i & 1023)) tg = R.r(0.4, 1); e += (tg - e) * 0.002; o[i] *= e; } for (let i = 0; i < 54; i++) { const t = R() * 4.3, n = 1 + (R() * 3 | 0); for (let k = 0; k < n; k++) grains(o, R, t + k * R.r(0.008, 0.03), 0.004, 3, 900, 5200, 0.0006, 0.004, 0.55 * R.r(0.3, 1)); } }, { loop: 0.3 }],
      'sandfall': [1, 2.3, 24000, (o, R) => { noise(o, R, 0, 2.3, 6200, 0.5, 0.34, () => 1); noise(o, R, 0, 2.3, 2600, 0.8, 0.12, () => 1); grains(o, R, 0, 2.28, 1100, 3200, 10500, 0.0001, 0.0006, 0.2); }, { loop: 0.25 }],
      'bird': [3, 1.5, 12000, (o, R, v) => { const f = [660, 590, 720][v]; for (const [t, d, a, b] of [[0, 0.2, 1, 1.06], [0.3, 0.42, 1.12, 0.94]]) { tone(o, t, d, [f * a, f * a * 1.03, f * b], 0.6, bell(0.35, 1.2), { vib: [6, 0.008, 0.05] }); noise(o, R, t, d, f * 2, 3, 0.05, bell(0.3, 1)); } hall(o, 1.1, 0.9, 0.3); }],
      'cricket': [2, 0.9, 24000, (o, R, v) => { const f = v ? 4350 : 3900; for (let k = 0; k < 3; k++) for (let j = 0; j < 5; j++) tone(o, k * 0.24 + j * 0.024, 0.018, f, 0.4 * (1 - k * 0.12), bell(0.4, 1)); hall(o, 0.6, 0.6, 0.5); }],
      'flag': [3, 0.6, 16000, (o, R) => { for (let k = 0; k < 4; k++) noise(o, R, k * R.r(0.1, 0.14), 0.13, [420, 900, 380], 0.8, R.r(0.4, 1), bell(0.25, 1.5)); }],
      // the band. One recording per instrument, tuned to D, played at other speeds for other notes
      'lyre': [2, 1.6, 24000, (o, R) => { pluck(o, R, 0, 293.66, 1.6, 0.8, 0.5, 1.5, 0.21); pluck(o, R, 0.001, 293.66 * 1.0016, 1.59, 0.45, 0.4, 1.3, 0.13); modes(o, 0, [[196, 0.3, 0.05], [392, 0.2, 0.03]], 0.5, 0.001); hp(o, 120); }],
      'gut': [2, 1.4, 16000, (o, R) => { pluck(o, R, 0, 73.42, 1.4, 1, 0.24, 1.2, 0.24); tone(o, 0, 1.2, 73.42, 0.4, ad(0.004, 0.32)); tone(o, 0, 0.5, 146.83, 0.22, ad(0.003, 0.12)); sat(o, 1.8); }],
      'pad': [1, 5.0, 12000, (o, R) => { for (const [h, a] of [[1, 1], [2, 0.42], [3, 0.24], [4, 0.1], [5, 0.07]]) for (const c of [-1, 0, 1]) { const f = Math.round(293.66 * h * (1 + c * 0.0034) * 4) / 4; tone(o, 0, 5, f, a * 0.3, () => 1, { ph: R() }); } noise(o, R, 0, 5, 587, 6, 0.1, () => 1); am(o, t => 0.86 + 0.14 * Math.sin(TAU * t / 5 * 2)); }, { loop: 1.0 }],
      'reed': [1, 2.2, 16000, (o, R) => { const f = 587.33, e = (t, D) => Math.min(1, t / 0.055) * Math.min(1, (D - t) / 0.12) * (0.88 + 0.12 * Math.exp(-t / 0.2)), v = { vib: [5.3, 0.009, 0.45] }; tone(o, 0, 2.15, [f * 0.985, f, f, f, f, f, f, f, f, f, f, f, f, f, f, f, f, f, f, f, f], 0.8, e, v); tone(o, 0, 2.15, f * 2, 0.16, e, v); tone(o, 0, 2.15, f * 3, 0.1, e, v); noise(o, R, 0, 2.15, f, 5, 0.3, e); noise(o, R, 0, 0.09, 2600, 1, 0.22, bell(0.3, 1)); noise(o, R, 0, 2.15, 2300, 1, 0.05, e); }],
      'doum': [3, 0.62, 24000, (o, R) => { tone(o, 0, 0.6, [112 * R.r(0.985, 1.015), 75, 71, 70], 1, ad(0.002, 0.15)); modes(o, 0, [[118, 0.5, 0.08], [166, 0.36, 0.06], [248, 0.2, 0.035]], 0.6, 0.001); noise(o, R, 0, 0.04, 520, 0.8, 0.6, ad(0.001, 0.009)); sat(o, 1.7); }],
      'tek': [4, 0.2, 32000, (o, R) => { modes(o, 0, ring(R.r(335, 350), R, [[1, 0.7, 0.05], [1.59, 0.7, 0.04], [2.3, 0.6, 0.03], [3.6, 0.4, 0.018], [5.4, 0.3, 0.01]], 0.01), 0.55, 0.0004); noise(o, R, 0, 0.05, 3300, 0.8, 0.7, ad(0.0004, 0.007)); }],
      'ka': [4, 0.11, 32000, (o, R) => { modes(o, 0, ring(R.r(860, 920), R, [[1, 0.8, 0.014], [1.74, 0.6, 0.01], [2.9, 0.4, 0.006]], 0.02), 0.6, 0.0003); noise(o, R, 0, 0.03, 4600, 0.8, 0.5, ad(0.0003, 0.004)); }],
      'shake': [4, 0.12, 32000, (o, R) => { noise(o, R, 0, 0.1, [6200, 7600], 0.8, 0.8, bell(0.3, 1.5)); grains(o, R, 0, 0.08, 40, 5000, 11000, 0.0002, 0.0006, 0.25, Math.sqrt); }],
      'pulse': [1, 0.5, 12000, (o, R) => { for (const [t, g] of [[0, 1], [0.17, 0.62]]) { tone(o, t, 0.28, [98, 58, 52], g, ad(0.004, 0.07)); noise(o, R, t, 0.05, 380, 0.8, 0.5 * g, ad(0.002, 0.012), 'lp'); } sat(o, 2.2); }],
    };
    // forty people who never say a word: each a rough voice through two drifting vowels, heard across an arena
    function crowd(o, R, n, t0, D, fr, env, murmur, bend, vowels) {
      const N = Math.min(o.length, D * SR | 0), V = vowels || [[560, 1050], [420, 900], [660, 1350], [350, 1900]];
      for (let k = 0; k < n; k++) {
        const f0 = R.x(fr[0], fr[1]), g = R.r(0.4, 1) / Math.sqrt(n), late = murmur ? 0 : R() * R() * 0.3, sp = R.r(2.2, 4.6), sh = R() * 9; let p = R(), y1 = 0, z1 = 0, y2 = 0, z2 = 0, a = V[R() * V.length | 0], b = V[R() * V.length | 0], c1 = 0, c2 = 0, r = 0.94, e = 0, s = 1, h = 0;
        for (let i = 0; i < N; i++) {
          const t = i / SR;
          if (!(i & 63)) { const u = 0.5 + 0.5 * Math.sin(t * sp + sh); c1 = 2 * r * Math.cos(TAU * (a[0] + (b[0] - a[0]) * u) / SR); c2 = 2 * r * Math.cos(TAU * (a[1] + (b[1] - a[1]) * u) / SR); s = murmur ? Math.max(0, Math.sin(t * sp * 2.3 + sh * 3) + Math.sin(t * sp * 0.61 + sh)) * murmur + (1 - murmur) * 0.7 : 1; h = t < late ? 0 : env(t - late); e = f0 * (bend ? bend(t) : 1 + 0.08 * Math.sin(t * sp * 1.7 + sh)) / SR; }
          p += e; if (p >= 1) p -= 1; const x = (p < 0.35 ? p / 0.35 : (1 - p) / 0.65) - 0.5 + R.n() * 0.1;
          const q1 = x + c1 * y1 - r * r * z1; z1 = y1; y1 = q1; const q2 = x + c2 * y2 - r * r * z2; z2 = y2; y2 = q2; o[i] += (q1 * 0.06 + q2 * 0.045) * g * s * h;
        }
      }
      hall(o, 1.2, 0.8, 0.28); hp(o, 160);
    }

    // ---- after the paint: no clicks, no DC, no dead air, and every variant equally loud to the ear
    function loud(o) {   // the loudest 50 ms, weighted roughly as an ear hears it: lows count for less, the presence band for more
      const k1 = 1 - Math.exp(-TAU * 90 / SR), k2 = 1 - Math.exp(-TAU * 1500 / SR), W = Math.max(8, SR * 0.05 | 0); let a = 0, b = 0, s = 0, best = 0; const q = new Float32Array(W);
      for (let i = 0; i < o.length; i++) { a += (o[i] - a) * k1; const x = o[i] - a; b += (x - b) * k2; const y = x + 0.55 * (x - b); const e = y * y; s += e - q[i % W]; q[i % W] = e; if (s > best) best = s; }
      return Math.sqrt(best / W);
    }
    function render(name, v) {
      const [n, sec, rate, paint, opt] = A[name]; SR = rate; let seed = 17 + v * 7919; for (let i = 0; i < name.length; i++) seed = Math.imul(seed ^ name.charCodeAt(i), 16777619);
      const R = Rng(seed), lo = opt && opt.loop; let o = new Float32Array(sec * SR | 0); paint(o, R, v % n); hp(o, 28);
      if (lo) { const X = lo * SR | 0, M = o.length - X, q = o.slice(0, M); for (let i = 0; i < X; i++) { const u = i / X; q[i] = o[i] * Math.sqrt(u) + o[M + i] * Math.sqrt(1 - u); } o = q; }   // the end is folded over the beginning
      else { let p = 0; for (let i = 0; i < o.length; i++) p = Math.max(p, Math.abs(o[i])); let e = o.length - 1; while (e > 200 && Math.abs(o[e]) < p * 0.0012) e--; o = o.slice(0, Math.min(o.length, e + 1)); const F = Math.min(o.length, 0.008 * SR | 0), B = Math.min(o.length, 24); for (let i = 0; i < F; i++) o[o.length - 1 - i] *= i / F; for (let i = 0; i < B; i++) o[i] *= i / B; }
      let g = 0.14 / Math.max(1e-6, loud(o)), p = 0; for (let i = 0; i < o.length; i++) p = Math.max(p, Math.abs(o[i])); if (p * g > 0.98) g = 0.98 / p; for (let i = 0; i < o.length; i++) o[i] *= g;
      return { name, v, sr: SR, data: o, loop: !!lo };
    }
    return { A, render, list: () => { const l = []; for (const k in A) for (let v = 0; v < A[k][0]; v++) l.push([k, v]); return l; } };
  }
  root.SandBank = { code: bankCode };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.SandBank;
})(typeof window !== 'undefined' ? window : globalThis);
