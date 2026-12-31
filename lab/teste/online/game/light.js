'use strict';
/* =========================================================
   Sandglass Coliseum: light compositor (WebGL2, no framework).
   Loaded after the game's own script. The simulation is not touched: this file only replaces what the loop draws.
   Canvas layers: #gl (this file) under #c (the game's canvas, now transparent: the cast, tags, callouts, HUD, pointer events).
   Built for a phone:
     - nothing painted by canvas 2D is sent to the GPU while you play. In Safari each such upload stalls the page (measured in
       WebKit: about 4 ms plus 3 ms a megapixel on an M3 Pro). The cast is painted straight on #c and lit there.
     - everything that stands still is lit once, when the screen size is known, and kept as finished pictures. A frame only adds the
       lights that move. The full lighting shader runs at load, not 60 times a second.
     - the picture has a pixel budget (see TIERS); tags and HUD stay on #c at the screen's own sharpness.
   No WebGL2, or the context is lost: #gl hides and the game's own drawWorld() paints #c exactly as before.
   The round's three minutes are told by the light (HOURS): gold, magenta, blue night, and an eclipse for the last ten seconds. G.time is all it reads. The finished pictures are never lit again:
   they are recoloured, and what fire lit in them keeps the colour of fire. Behind the arena, back to front: sky, sun or moon, the great hourglass (its sand is the clock), a town, three ranges of dunes,
   the wall with its crowd, a ruined colonnade; in front, under the walking line and in the top corners, shapes too near to be in focus. What hangs or stands loose has a spring (LOOSE).
   ========================================================= */
const LIGHT = (() => {
const glc = document.getElementById('gl'), QS = new URLSearchParams(location.search);

/* ---------- the look, in one place ---------- */
const LOOK = {
  // sky, top to horizon, then the mist that stands behind the arcade, then the dark at the foot of the screen
  sky: ['#04030c', '#0d0926', '#2a1c56', '#985888', '#734680', '#160b27'],
  moonDir: [0.52, -0.62, 0.58], moon: '#c4b2f4', moonK: 0.85,       // light that falls on the arena
  moonGlow: '#b48ad8', moonGlowK: 0.19, discK: 0.20,
  ambUp: '#6a4a98', ambDn: '#2c1740', ambK: 0.20,
  shaft: '#c890cc', shaftK: 0.20,
  torch: '#ff9a4a', blast: '#ff8076', lamp: '#ffb066', jewel: '#ff4f93', gate: '#8c9cff', fuse: '#ff7a3c', teal: '#3fe6cf',
  player: '#ffd3e2', playerK: 0.62, halo: '#ff86b8', haloK: 0,   // owner: no glow, halo, trail or motes around your own nomad (0 switches all of them off)
  exposure: 1.08, bloom: 0.42, key: 0.34, vignette: 0.58, grain: 0.014,
};
/* The light is the clock. LOOK above is the magenta hour, and every picture of the scenery is painted once under it; the hours recolour that picture, they never repaint it.
   key, far: what the hour does to stone near and far (1 = as painted); fire: how strongly the fires count; haze: the lit air between the ruins and the arena, which keeps the ruins behind and leaves the black to the plane you walk on; veil: the night that lies over the cast, from the head down; tone: the four scorpions in the order of NIGHT, on top of it: darker where the light is their own colour */
const HOURS = [
  { name: 'gold', pole: -3, gate: '#5474ff', haze: 0.16, sky: ['#180a14', '#421823', '#8f3f24', '#cf803a', '#c07e3c', '#26100f'], glow: ['#ffb45a', 0.17], key: [1.34, 0.70, 0.30], far: [1.28, 0.80, 0.33], shaft: ['#ffc878', 0.20], dust: ['#8a4030', 0.50], fire: 0.62, air: [0.12, 0.07, 0.035], star: 0.10, sand: '#f4bd6c', wind: 0.55, stone: ['#ffc878', 0.72], shade: ['#6a3220', 0.60],
    ramp: ['#14060e', '#6b3424', '#dd9748', '#fff1cc'], keyK: 0.54, keep: 0.75, exp: 0.82, bloom: 0.31, vig: 0.60, veil: [96, 44, 104, 0.28, 60, 22, 74, 0.54, 26, 8, 28, 1], rim: '#ffe0a0', tone: [1.45, 1.75, 2.10, 1.40, 0.55, 0.95, 1.0, 1.0, 1.1, 1.25, 1.2, 0.8] },
  { name: 'magenta', key: [1, 1, 1], far: [1, 1, 1], fire: 1, air: [0.075, 0.055, 0.10], star: 1, sand: '#f7cdd0', wind: 1, veil: [134, 44, 132, 0.30, 64, 14, 84, 0.58, 14, 4, 32, 1], rim: '#b9a4ee', tone: [1.2, 1.25, 0.95, 1.1, 1, 0.9, 1.1, 1.15, 1.1, 1.1, 1.1, 0.9] },
  { name: 'night', pole: 3.2, haze: 0.12, gate: '#7c9cff', sky: ['#01030b', '#051029', '#0f2c58', '#3f7cb0', '#2c5c8c', '#06111f'], glow: ['#86bcf0', 0.20], key: [0.31, 0.82, 1.02], far: [0.30, 0.95, 1.06], shaft: ['#8cc4f4', 0.17], dust: ['#23507c', 0.55], fire: 1.35, air: [0.03, 0.06, 0.11], star: 1.5, sand: '#cfe6ff', wind: 1.3, stone: ['#a8d2ff', 0.60], shade: ['#17396a', 0.62],
    ramp: ['#030813', '#123256', '#5c96c4', '#eef8ff'], keyK: 0.46, keep: 0.95, exp: 1.05, bloom: 0.46, vig: 0.88, veil: [96, 120, 170, 0.20, 30, 40, 84, 0.44, 4, 8, 26, 0.92], rim: '#d4ecff', tone: [1.15, 1.15, 0.95, 1.1, 1.0, 0.9, 1.1, 1.25, 1.1, 1.1, 1.1, 0.9] },
  { name: 'last', pole: -3, haze: 0.29, gate: '#5a86ff', sky: ['#0a0207', '#2c050d', '#841612', '#ee5a24', '#7e1c18', '#160306'], glow: ['#ff6a30', 0.20], key: [1.70, 0.36, 0.20], far: [0.95, 0.24, 0.20], shaft: ['#ff8a58', 0.30], dust: ['#8a2412', 0.74], fire: 1.0, air: [0.13, 0.03, 0.02], star: 0, sand: '#ffb074', wind: 1.7, stone: ['#ff7a4a', 0.50], shade: ['#4a0c0c', 0.60],
    ramp: ['#0b0207', '#560f16', '#e85a34', '#ffe9cc'], keyK: 0.60, keep: 0.75, exp: 1.16, bloom: 0.42, vig: 0.52, veil: [120, 14, 10, 0.46, 60, 4, 8, 0.74, 16, 0, 4, 1], rim: '#ff8a5c', tone: [1.35, 1.75, 2.30, 0.45, 0.40, 1.10, 0.90, 0.95, 1.0, 1.2, 1.2, 0.8] },
];
const hourAt = T => { const s = (a, b) => { const k = clamp((a - T) / (a - b), 0, 1); return k * k * (3 - 2 * k); }; return s(128, 112) + s(68, 52) + s(11, 9.7); };   // seconds left on the clock to a place in HOURS: 0 gold, 1 magenta, 2 night, 3 the last ten seconds
const timeLeft = () => G.mode === 'play' || G.mode === 'end' ? clamp(G.time, 0, ROUND_TIME) : ROUND_TIME;   // off stage it is the golden hour a round begins with
const PHONE = !!(window.matchMedia && matchMedia('(pointer: coarse)').matches) || Math.min(innerWidth, innerHeight) < 500;
// mp: megapixels of the lit picture, den: most pixels per CSS pixel, blooms: levels of glow, rim: moonlit outline on the cast, dpr: sharpness of the 2D layer, how many times a second is painted anew
// (all of them still move every frame): act: a rival, wild: a scorpion, you: you, hud: the panels at the top. back: the size of the backdrop, as a share of the picture, air: how many times a second it is painted anew. live: how much small life there is (0 springs and crowd only)
const TIERS = {
  high:   { mp: PHONE ? 1.35 : 2.6, den: 2, blooms: 4, rim: 1, motes: 2, dpr: 2.5, act: 30, wild: 30, you: 60, hud: 20, back: 0.75, air: 30, live: 2 },
  medium: { mp: 0.9, den: 1.75, blooms: 3, rim: 1, motes: 2, dpr: 2.5, act: 30, wild: 15, you: 60, hud: 20, back: 0.6, air: 30, live: 2 },
  low:    { mp: 0.5, den: 1.25, blooms: 3, rim: 1, motes: 1, dpr: 2, act: 30, wild: 15, you: 60, hud: 12, back: 0.5, air: 30, live: 1 },
  mini:   { mp: 0.3, den: 1, blooms: 3, rim: 0, motes: 1, dpr: 2, act: 30, wild: 10, you: 30, hud: 8.6, back: 0.5, air: 20, live: 0 },   // the governor's last step before the game's own canvas
};
const QQ = QS.get('q') || (QS.has('2d') ? '2d' : 'auto'), QN = parseFloat(QQ);   // ?q=auto|high|medium|low|2d, or a number: high at that share of two pixels per CSS pixel
const L = { ok: false, on: true, LOOK, TIERS, PHONE, stats: { draws: 0, sprites: 0, fx: 0, lights: 0, texMB: 0, rtMB: 0, cast: [0, 0] }, q: QN > 0 && QQ !== '2d' ? QN : 0, hideHud: false, hideTags: false, castGL: false,
  tier: TIERS[QQ] ? QQ : QN > 0 && QQ !== '2d' ? 'high' : PHONE ? 'low' : 'medium', auto: !TIERS[QQ] && QQ !== '2d' && !(QN > 0) };
const lin = h => { const c = scorpionsHex(h); return c.map(v => Math.pow(v / 255, 2.2)); };
const mulc = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

/* ---------- shaders ----------
   highp for places, time and hashes, mediump for colour */
const HEAD = `#version 300 es
precision highp float; precision highp int;
`, HEADM = `#version 300 es
precision mediump float; precision highp int;
`;
const NOISE = `
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*vn(p); p=p*2.03+vec2(17.1,9.2); a*=.5; } return s; }
`;
const NOISE_T = `
uniform sampler2D uNz;   // a tiling noise sheet made once: r = four octaves (8 cells a side), g = one octave (16 cells a side)
float vn(highp vec2 p){ return texture(uNz,p*.0625).g; }
float fbm(highp vec2 p){ return texture(uNz,p*.125).r; }
`;
const COMMON = `
uniform vec2 uCss; uniform vec4 uCam; uniform float uTime;
uniform vec3 uSky[6]; uniform float uHz; uniform vec2 uMoonAt; uniform vec3 uMoonGlow;
vec3 skyCol(vec2 p){
  float y=p.y/uHz; vec3 c;
  if(y<.45) c=mix(uSky[0],uSky[1],smoothstep(0.,.45,y)); else if(y<.78) c=mix(uSky[1],uSky[2],smoothstep(.45,.78,y)); else c=mix(uSky[2],uSky[3],smoothstep(.78,1.,y));
  if(y>1.) { float k=(p.y-uHz)/(uCss.y-uHz); c=mix(uSky[3],uSky[4],smoothstep(0.,.34,k)); c=mix(c,uSky[5],smoothstep(.30,.72,k)); }
  float d=length((p-uMoonAt)/min(uCss.x,uCss.y)); c+=uMoonGlow*(exp(-d*4.2)*.9+exp(-d*1.6)*.35)*(1.-smoothstep(1.,1.5,y)*.6);
  return c;
}
`;
// ---- the full lighting shader. BAKE: run once per picture, writes the picture as lit by the moon and the fires that never move, and beside it what a moving light would find there. Without BAKE: the cast on machines that upload canvases quickly
const SPR_VS = HEAD + `
layout(location=0) in vec2 aQ; layout(location=1) in vec4 i0; layout(location=2) in vec4 i1; layout(location=3) in vec4 i2; layout(location=4) in vec4 i3; layout(location=5) in vec4 i4; layout(location=6) in vec4 i5;
uniform vec2 uCss; uniform vec4 uCam; uniform float uFlip;
out vec2 vUv; out vec2 vW; flat out vec4 p2; flat out vec4 p3; flat out vec4 p4; flat out vec4 p5;
void main(){ vec2 p=i0.xy+aQ*i0.zw; vUv=mix(i1.xy,i1.zw,aQ); vW=(p-uCss*.5)/uCam.z+uCam.xy; p2=i2; p3=i3; p4=i4; p5=i5;
  gl_Position=vec4(p.x/uCss.x*2.-1.,(1.-p.y/uCss.y*2.)*uFlip,0,1); }`;
const sprFS = bake => HEAD + (bake ? '#define BAKE\n' : '') + NOISE_T + `
in vec2 vUv; in vec2 vW; flat in vec4 p2; flat in vec4 p3; flat in vec4 p4; flat in vec4 p5; layout(location=0) out vec4 o;
uniform vec3 uMoonDir,uMoonCol,uAmbUp,uAmbDn; uniform float uGround;
uniform sampler2D uAlb,uMat; uniform int uMode; uniform vec2 uTexel; uniform float uPx;   // uMode 0 scenery with a baked relief map, 1 cast (relief from the silhouette), 2 flat light
#ifdef BAKE
layout(location=1) out vec4 o1; uniform sampler2D uS0,uS1; uniform vec4 uMap;
void lights(out vec4 a,out vec4 b){ vec2 m=vW*uMap.zw+uMap.xy; a=texture(uS0,m); b=texture(uS1,m); }
#else
uniform sampler2D uL1,uL2; uniform vec2 uRes;
void lights(out vec4 a,out vec4 b){ vec2 s=gl_FragCoord.xy/uRes; a=texture(uL1,s); b=texture(uL2,s); }
#endif
void main(){
  vec4 a=texture(uAlb,vUv); if(a.a<.004) discard;
  vec3 c=a.rgb/a.a; vec3 alb=pow(c,vec3(2.2)); float al=a.a*p3.w;
  if(uMode==2){ o=vec4(alb*p2.x*al,al*p2.y); return; }
  const vec3 sat3=vec3(1.,.93,.98); vec3 n=vec3(0,0,1); float em=0.,ao=1.,edge=0.;
  if(uMode==0){ vec4 m=texture(uMat,vUv); n.xy=(m.xy*2.-1.)*p4.y; em=m.z; ao=m.w; }
  else {
    vec2 e=uTexel*uPx*1.4; float hx=0.,hy=0.;   // the silhouette as a soft pillow: height from the alpha two mips down, plus a little from the paint
    for(int k=0;k<2;k++){ float l=k==0?1.6:3.0, s=k==0?1.:2.4, w=k==0?.9:1.1; vec2 q=e*s;
      vec4 r=textureLod(uAlb,vUv+vec2(q.x,0),l),f=textureLod(uAlb,vUv-vec2(q.x,0),l),d=textureLod(uAlb,vUv+vec2(0,q.y),l),u=textureLod(uAlb,vUv-vec2(0,q.y),l);
      hx+=w*((f.a-r.a)*-1.+dot(r.rgb-f.rgb,vec3(.10))); hy+=w*((u.a-d.a)*-1.+dot(d.rgb-u.rgb,vec3(.10))); }
    n.xy=-vec2(hx,hy)*p4.y*1.5;
    float mx=max(c.r,max(c.g,c.b)),mn=min(c.r,min(c.g,c.b)); em=smoothstep(.70,.98,mx)*smoothstep(.30,.62,(mx-mn)/(mx+.001))*p5.x;
    vec2 md=normalize(uMoonDir.xy); edge=a.a*(1.-textureLod(uAlb,vUv+md*uTexel*uPx*2.0,.6).a);   // the lit side of the outline
  }
  float nl=length(n.xy); n=normalize(n);
  vec4 LL,L1; lights(LL,L1); LL*=p2.y; vec2 D=L1.xy*p2.y; float Y=dot(LL.rgb,vec3(.3,.59,.11))+1e-4; D/=Y+.002;
  bool arena=p4.w>.5; float sh=1.,uao=1.,sink=1.; if(arena){ sh=1.-min(L1.z,1.); uao=1.-min(L1.w,1.); float g=vW.y-uGround; if(g>0.) sink=exp(-g/88.)*.84+.16; }
  if(p5.z>.5) uao=1.;
  float ndl=max(dot(n,uMoonDir),0.);
  float lum=dot(alb,vec3(.3,.59,.11)); alb=mix(vec3(lum),alb,p4.x>8.?1.:p5.y)*p3.rgb;
  vec3 col=alb*(mix(uAmbDn,uAmbUp,.5-.5*n.y)*ao*uao*(uMode==1?1.9:1.) + uMoonCol*ndl*sh*p2.z*ao + LL.rgb*max(.42+n.z*.35+dot(n.xy,D)*1.1,0.)*ao)*sink;
  vec3 dyn=alb*(.42+n.z*.35)*ao*sink, hot=alb*LL.rgb*max(.42+n.z*.35+dot(n.xy,D)*1.1,0.)*ao*sink;   // hot: the part of it that comes from fire. The hours of the round recolour the moon's part and leave the fire's alone
  // rim: the moon and the nearest fire draw the silhouette
  if(p5.w>0.&&uMode==0){ float ly=vW.y-p5.w; float lip=smoothstep(6.5,.8,ly)*smoothstep(-2.5,-.2,ly)*(.22+.30*vn(vec2(vW.x*.16,3.))); vec3 li=uMoonCol*(.25+.75*sh)*p2.z+LL.rgb*.95; col+=li*lip*sat3; hot+=LL.rgb*.95*lip*sat3; dyn+=.95*lip*sat3; }
  float r=uMode==1?edge:smoothstep(.28,.85,nl)*pow(max(dot(n.xy/(nl+.001),normalize(uMoonDir.xy)),0.),1.5);
  float r2=smoothstep(.30,.95,nl)*max(dot(n.xy/(nl+.001),D/(length(D)+.001)),0.)*min(length(D)*1.4,1.);
  col+=(uMoonCol*r*(sh*.85+.15)*p4.x+LL.rgb*r2*p4.x*(uMode==1?.55:.35))*sink*(uMode==1?1.:(lum*1.6+.25));
  vec3 own=pow(c,vec3(2.2))*em*(uMode==0?(c.r>c.b?vec3(1.,.66,.36):vec3(1.))*p5.x:vec3(3.2)); col+=alb*p2.x+own; hot+=own+LL.rgb*r2*p4.x*.35*sink*(lum*1.6+.25);
#ifdef BAKE
  o=vec4(col*al*.5,al); o1=vec4(dyn*p2.y*al*.5,clamp(dot(hot,vec3(.3,.59,.11))/(dot(col,vec3(.3,.59,.11))+1e-4),0.,1.));   // half strength, so that glass and flame keep their glow in eight bits
#else
  o=vec4(col*al,al);
#endif
}`;
// ---- what runs every frame: finished pictures, mist, shafts
const PLA_VS = bend => HEAD + `
layout(location=0) in vec2 aQ; layout(location=1) in vec4 i0; layout(location=2) in vec4 i1; layout(location=3) in vec4 i2; layout(location=4) in vec4 i3;
uniform vec2 uCss;${/uTime/.test(bend) ? ' uniform float uTime;' : ''} out vec2 vUv; out vec2 vCss; flat out vec4 p2; flat out vec4 p3;   // i3.x moves the free end of the picture, i2.w runs a ripple down it. The quad has rows (ROWS), so cloth and rope really bend
void main(){ vec2 p=i0.xy+aQ*i0.zw; ${bend}vUv=mix(i1.xy,i1.zw,aQ); vCss=p; p2=i2; p3=i3; gl_Position=vec4(p.x/uCss.x*2.-1.,1.-p.y/uCss.y*2.,0,1); }`;
const PLA_IN = `in highp vec2 vUv; in highp vec2 vCss; flat in highp vec4 p2; flat in highp vec4 p3; out vec4 o; uniform highp vec2 uRes;
`;
const FAR_FS = HEADM + PLA_IN + `uniform sampler2D uT0,uL1,uSkyT;   // p2: alpha, fog, share of the arena's lights, ripple; p3: sway, the hour's tint (a lit window keeps its own colour)
void main(){ vec4 a=texture(uT0,vUv)*p2.x; highp vec2 s=gl_FragCoord.xy/uRes; vec3 c=a.rgb*2.; c*=mix(p3.yzw,vec3(1.),clamp((c.r-1.7*c.b)*14.,0.,1.)); if(p2.z>0.) c+=c*texture(uL1,s).rgb*p2.z; if(p2.y>0.) c=mix(c,texture(uSkyT,s).rgb*a.a,p2.y); o=vec4(c,a.a); }`;
const NEAR_FS = HEADM + PLA_IN + `uniform sampler2D uT0,uT1,uL0; uniform vec3 uKeyT,uFireT;   // the colour of the hour on what the moon lit, the strength of the fires on what they lit
void main(){ float soft=p2.x<1.?.7:0.; vec4 a=texture(uT0,vUv,soft),d=texture(uT1,vUv,soft); vec3 L=texture(uL0,gl_FragCoord.xy/uRes).rgb; o=vec4(a.rgb*mix(uKeyT,uFireT,d.a)*p2.x+d.rgb*L*2.+p3.yzw*a.a*(1.+L),a.a); }`;   // p2.x, p3.yzw: how much of the picture the air leaves, and the air itself, lit by whatever burns: only what stands behind the arena has any
const FOG_FS = HEADM + NOISE_T + PLA_IN + `uniform sampler2D uL1; uniform highp float uTime;   // p2: colour, strength; p3: sway, seed, speed, share of light
void main(){ float n=fbm(vec2(vCss.x*.006+p3.y+uTime*p3.z,vCss.y*.016+uTime*.012)),v=vUv.y,b=smoothstep(0.,.45,v)*(1.-smoothstep(.55,1.,v));
  float a=b*smoothstep(.28,.72,n)*p2.w; vec3 c=p2.rgb; if(p3.w>0.) c+=texture(uL1,gl_FragCoord.xy/uRes).rgb*p3.w; o=vec4(c*a,a); }`;
const SHAFT_FS = HEADM + NOISE_T + PLA_IN + `uniform highp float uTime;
void main(){ float u=vUv.x*2.-1.,v=vUv.y,e=.30+.38*v,side=smoothstep(1.,1.-e,abs(u));
  float st=vn(vec2(u*5.+p3.y*13.,uTime*.10+p3.y))*.6+vn(vec2(u*13.+p3.y*5.,uTime*.17))*.4,dust=.72+.5*fbm(vec2(vCss.x*.012+uTime*.05,vCss.y*.012-uTime*.03));
  float a=side*(.35+.95*st*st*1.7)*dust*smoothstep(0.,.24,v)*pow(1.-v,1.35)*p2.w; o=vec4(p2.rgb*a,a*.10); }`;
const SKY_VS = HEAD + `layout(location=0) in vec2 aQ; uniform vec2 uCss; out vec2 vCss; out vec2 vUv; void main(){ vUv=aQ; vCss=vec2(aQ.x,1.-aQ.y)*uCss; gl_Position=vec4(aQ*2.-1.,0,1); }`;
const SKY_FS = HEAD + NOISE_T + COMMON + `
in vec2 vCss; out vec4 o;
void main(){ vec2 p=vCss; vec3 c=skyCol(p); float y=p.y/uHz;
  // high cloud, combed by the wind, lit from the moon's side
  vec2 q=vec2(p.x*.0042+uTime*.006+uCam.x*.0002,p.y*.017); float w=fbm(q+vec2(fbm(q*1.7+3.)*.9,0.)); float cl=smoothstep(.46,.78,w)*smoothstep(.12,.5,y)*(1.-smoothstep(.86,1.05,y));
  float md=length(p-uMoonAt)/min(uCss.x,uCss.y); float lit=clamp((w-fbm(q+vec2(.10,-.16)+vec2(fbm(q*1.7+3.)*.9,0.)))*5.+.35,0.,1.); c=mix(c,mix(uSky[2]*.55,uSky[3]*.75+uMoonGlow*(1.4+exp(-md*3.)*5.),lit),cl*.60);
  vec2 rd=normalize(p-uMoonAt+.001); float ry=vn(rd*3.6+uTime*.03+5.)*.55+vn(rd*9.+vec2(7.,uTime*.05))*.45; c+=uMoonGlow*smoothstep(.42,.85,ry)*exp(-md*1.7)*smoothstep(.10,.42,md)*.62;
  o=vec4(c,cl); }`;
/* ---- things with a body: painted once by the graphics chip as lit solids, then recoloured by the hour. v runs down the picture ---- */
const ORB_BAKE = HEAD + NOISE + `
in vec2 vUv; out vec4 o;   // r: the moon, g: the sun, b: the ring of an eclipse, a: coverage
vec2 cell(vec2 p,float k){ vec2 g=floor(p),f=fract(p); float h=0.,s=0.; for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec2 c=vec2(i,j),q=g+c+k; float r=.16+.30*h21(q+7.7); if(h21(q+3.1)<.38) continue; float d=length(c+vec2(h21(q),h21(q+1.3))*.7+.15-f)/r; h+=d<1.?(d*d-1.)*.55:0.; h+=exp(-pow((d-1.05)*4.5,2.))*.42; s+=exp(-d*1.1)*.2*step(.8,h21(q+9.)); } return vec2(h,s); }
float H(vec2 q){ return cell(q*1.5,3.).x*1.0+cell(q*3.4,11.).x*.5+cell(q*7.5,23.).x*.22+fbm(q*3.)*.5; }
void main(){ vec2 p=(vUv*2.-1.)*1.05; p.y=-p.y; float r=length(p); vec3 n=vec3(p,sqrt(max(1.-r*r,0.0001))); vec2 q=n.xy/(1.+n.z)*2.1+vec2(.4,.1); float e=.03; vec2 g=vec2(H(q+vec2(e,0))-H(q-vec2(e,0)),H(q+vec2(0,e))-H(q-vec2(0,e)))/(2.*e);
  vec3 m=normalize(n-vec3(g*.042*(.35+.65*n.z),0.)); vec3 L=normalize(vec3(.56,.44,.66)); float d=dot(m,L),lit=smoothstep(-.12,.86,d)*smoothstep(-.30,.16,dot(n,L)); float sea=smoothstep(.40,.60,fbm(q*.95+3.7)); float ray=cell(q*1.5,3.).y;
  float moon=lit*(1.12-.40*sea)*(.86+.28*fbm(q*7.))+ray*lit*.35+.035*(1.-sea*.5); float sun=pow(max(1.-r*r,0.),.20)*(.90+.10*fbm(q*3.));
  float ring=exp(-pow((r-.955)*26.,2.))*(.55+.45*smoothstep(-.6,.9,dot(normalize(p),vec2(.8,.6))))+exp(-pow((r-.94)*44.,2.))*.6; o=vec4(moon*.62,sun*.7,ring*.7,1.-smoothstep(.965,.995,r)); }`;
const ORB_FS = HEADM + PLA_IN + `uniform sampler2D uT0,uSkyT; uniform vec3 uSandC;   // p2: how much moon, sun, eclipse; how much cloud lies over it. p3.yzw: tint
void main(){ vec4 a=texture(uT0,vUv),s=texture(uSkyT,gl_FragCoord.xy/uRes); vec3 c=p3.yzw*(a.r*1.6)*p2.x+uSandC*vec3(1.5,1.2,.9)*a.g*1.28*p2.y+uSandC*vec3(1.6,.8,.5)*a.b*2.4*p2.z; c=mix(c,s.rgb,min(s.a*p2.w,.85)*(1.-.6*p2.z)); o=vec4(c*a.a,a.a); }`;
const MON_BAKE = HEAD + NOISE + `
in vec2 vUv; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; uniform float uAsp;   // the great hourglass, turned on a lathe. o0: light, shade, shine (roots), solid; o1: inside of the bulbs, how cracked (1 = the middle of a crack), glass, glass coverage
const vec3 L=vec3(.700,.520,.489); float d3,sp,am;
float bulb(float y){ float t=abs(y-.5)/.366; if(t>=1.) return 0.; float s=t/.74; s=mix(min(s,1.),smoothstep(0.,1.,s),.62); return .028+.345*s-.085*smoothstep(.70,1.,t)*smoothstep(.70,1.,t); }
float cap(float y){   // half width of the crown, from its tip down
  if(y<.034){ float b=(y-.022)/.0125; return b>-1.&&b<1.?.030*sqrt(1.-b*b)+.004:max(.004,.012*smoothstep(0.,.02,y)); } if(y<.078) return .05+.355*sqrt(max(0.,1.-pow((.078-y)/.044,2.)));
  if(y<.090) return .452+.012*sqrt(max(0.,1.-pow((y-.084)/.006,2.))); if(y<.098) return .425; if(y<.120) return .474; if(y<.128) return .452; if(y<.137) return .412; return 0.; }
float foot(float y){ if(y<.864) return 0.; if(y<.872) return .412; if(y<.880) return .452; if(y<.902) return .474; if(y<.910) return .435; if(y<.930) return .462+.018*sqrt(max(0.,1.-pow((y-.920)/.010,2.))); if(y<.965) return .485; return .512; }
void shade(float nx,float sl,float gl,float ao){ vec3 n=normalize(vec3(nx,sl,sqrt(max(1.-nx*nx,.0004)))); d3=pow(max(dot(n,L),0.),1.5)*1.12*ao; float s=max(dot(reflect(-L,n),vec3(0,0,1)),0.); sp=pow(s,gl)*ao; am=(.40+.36*n.y)*ao*(.6+.4*n.z)+.10*pow(max(-nx,0.),3.); }
void main(){ float x=vUv.x-.5,y=vUv.y,g=fbm(vUv*vec2(34.,60.)),ed=.006,tx=fwidth(vUv.x); vec3 lit=vec3(0); float A=0.; vec4 B=vec4(0);
  // the two posts behind
  for(int k=0;k<2;k++){ float s=k==0?-1.:1.,q=(x-s*.235)/.013; if(abs(q)<1.&&y>.13&&y<.87){ shade(q,0.,12.,.5); lit=vec3(d3,am,0.)*.6; A=smoothstep(1.,.7,abs(q)); } }
  float R=bulb(y); if(R>0.){ float q=x/R,in1=1.-smoothstep(1.-ed/R,1.,abs(q)); float f=pow(min(abs(q),1.),3.2); B.r=1.-smoothstep(.93-ed/R,.93,abs(q)); B.b=f; B.a=in1; lit*=mix(1.,.45,in1);
    float t=abs(y-.5)/.366, w=smoothstep(.54,.60,q)*(1.-smoothstep(.70,.76,q))*smoothstep(.52,.62,t)*(1.-smoothstep(.80,.90,t)), w2=smoothstep(-.80,-.76,q)*(1.-smoothstep(-.74,-.70,q))*smoothstep(.62,.7,t)*(1.-smoothstep(.75,.85,t));
    lit.z=max(lit.z,w*(.42+.5*smoothstep(.55,.85,t))*step(.02,abs(t-.70))+w2*.30+in1*pow(min(abs(q),1.),16.)*(q>0.?.55:.22));
    vec2 c=vec2(x,(y-.5)/uAsp); float far=length(c)*1.05; for(int k=0;k<2;k++){ float sc=k==0?3.4:7.6,e=9.,b=9.; vec2 p=c*sc+vec2(fbm(c*7.),fbm(c*7.+9.))*(k==0?.42:.7)+float(k)*17.+3.1,gq=floor(p),fr=fract(p),mr=vec2(0),mg=vec2(0);
      for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec2 n=vec2(i,j),z=n+vec2(h21(gq+n),h21(gq+n+5.3))-fr; float q2=dot(z,z); if(q2<e){ e=q2; mr=z; mg=n; } }
      for(int j=-2;j<=2;j++) for(int i=-2;i<=2;i++){ vec2 n=mg+vec2(i,j),z=n+vec2(h21(gq+n),h21(gq+n+5.3))-fr,v=z-mr; if(dot(v,v)>1e-5) b=min(b,dot(.5*(mr+z),normalize(v))); }
      float w2=max((k==0?.0118:.0074)*(1.45-far),tx*(k==0?1.7:1.5)); B.g=max(B.g,(k==0?1.:.5)*(1.-smoothstep(0.,w2,b/sc))); } }
  // the brass hoop at the waist, seen a little from above
  { float e=length(vec2(x/.418,(y-.5)/.0165)),w=.0042/.0165; float h=1.-smoothstep(w*.6,w,abs(e-1.)); if(h>0.&&(y>.5||R<=0.||abs(x)>R)){ shade(clamp(x/.43,-.98,.98),.5,14.,y>.5?1.:.5); lit=mix(lit,vec3(d3*1.1,am,sp*.8),h); A=max(A,h); } }
  // the two posts in front: a swelling shaft, with rings
  for(int k=0;k<2;k++){ float s=k==0?-1.:1.,rg=exp(-pow((y-.5)*70.,2.))*.016+exp(-pow((abs(y-.5)-.17)*90.,2.))*.009+exp(-pow((abs(y-.5)-.345)*80.,2.))*.011,r=.0175+.004*sin(y*3.14159)+rg,q=(x-s*.418)/r; if(abs(q)<1.&&y>.12&&y<.88){ float fl=1.-.28*smoothstep(.2,.5,abs(fract(asin(q)*2.6)-.5))*step(rg,.003); shade(q,0.,16.,fl*(.86+.28*g)); float ao=smoothstep(.13,.19,y)*(1.-smoothstep(.83,.875,y))*.6+.4; lit=vec3(d3*ao,am*ao,sp*ao*.8); A=max(A,smoothstep(1.,.75,abs(q))); } }
  // the collar at the neck
  { float t=(y-.5)/.030; if(abs(t)<1.){ float r=.050+.026*sqrt(1.-t*t)+.010*step(abs(abs(t)-.62),.16),q=x/r; if(abs(q)<1.){ shade(q,-t*.55,20.,.9+.2*g); lit=vec3(d3,am,sp); A=smoothstep(1.,.9,abs(q)); } } }
  float C=y<.5?cap(y):foot(y); if(C>0.&&abs(x)<C){ float e=.0012,C2=y<.5?cap(y+e):foot(y+e),C1=y<.5?cap(y-e):foot(y-e),sl=clamp((C2-C1)/(2.*e)*uAsp,-2.2,2.2); if(C2<=0.||C1<=0.) sl=C2<=0.?-1.2:1.2; float q=x/C,an=asin(clamp(q,-1.,1.)),cv=1.;
    bool band=y>.098&&y<.120||y>.880&&y<.902; if(band){ float m=y<.5?(y-.109)/.011:(y-.891)/.011,u=(fract(an*6.2)-.5)*2.; cv=1.-.42*smoothstep(.10,.0,abs(abs(m)*.9-abs(u)*.9)-.02)*step(abs(m),.86)*step(abs(u),.9); }   // sandglasses carved round the rim
    else if(y>.045&&y<.078) cv=1.-.30*smoothstep(.36,.5,abs(fract(an*5.5)-.5)); else if(y>.932) cv=1.-.34*smoothstep(.012,.0,abs(fract(an*3.5+(y>.965?.5:0.))-.5)-.0)-.3*smoothstep(.0025,.0,abs(y-.965));
    shade(q,sl,18.,cv*(.80+.36*g)); float ao=y<.5?1.:smoothstep(.862,.872,y); lit=vec3(d3*ao,am*ao,sp*.55*ao); A=1.-smoothstep(1.-ed*.6/C,1.,abs(q)); B=vec4(0); }
  if(y>.137&&y<.20&&R>0.) lit*=mix(.45,1.,smoothstep(.137,.20,y)); o0=vec4(sqrt(clamp(lit,0.,1.)),A); o1=B; }`;
const MON_FS = HEADM + NOISE_T + PLA_IN + `uniform sampler2D uT0,uT1,uSkyT; uniform highp float uTime; uniform vec3 uKeyC,uAmbC,uSandC;   // p2: alpha, fog, share of the round still to run, cracks (0..1)
void main(){ vec4 A=texture(uT0,vUv),B=texture(uT1,vUv); vec3 k=A.rgb*A.rgb; highp vec2 px=fwidth(vUv); highp float x=vUv.x-.5,y=vUv.y; float u=p2.z,d=1.-u;
  float yT=mix(.462,.205,pow(u,.60))+.030*exp(-x*x*70.)*(1.-.5*u),yB=mix(.856,.655,pow(d,.72))+(sqrt(x*x+.0010)-.0316)*.40+.004*sin(x*60.); bool up=y<.5; float z=up?y-yT:y-yB,s=smoothstep(-px.y,px.y,z)*B.r;
  float gr=vn(vUv*vec2(64.,110.)); vec3 sc=uSandC*(.20+.42*smoothstep(-.32,.30,x+(up?0.:-.05))+.55*exp(-max(z,0.)*70.)*smoothstep(-.35,.25,x)+.10*(gr-.5));
  float fall=up?0.:(1.-smoothstep(.0022,max(.0062,px.x*1.3),abs(x+.0016*sin(y*70.-uTime*9.))))*step(y,yB+.004)*step(.02,u+.001)*(.75+.5*vn(vec2(3.,y*46.-uTime*22.))); float dust=up?0.:exp(-pow((y-yB)*26.,2.)-x*x*130.)*.5*step(.004,u);
  float al=B.a*(.20+.38*B.b); vec3 c=(uAmbC*(.30+.55*B.b)+uKeyC*B.b*(.10+.42*smoothstep(-.1,.4,x)))*al; c=mix(c,sc,s*.94); al=mix(al,1.,s*.94); c+=uSandC*(fall*1.5+dust*.55)*B.r;
  c=mix(c,uKeyC*k.r+uAmbC*k.g,A.a); al=mix(al,1.,A.a); c+=uKeyC*k.b*(A.a>.5?.75:.60);
  if(p2.w>0.){ float g=B.g,w=p2.w*1.25,at=length(vec2(x,(y-.5)*1.923))*1.18,cr=g*smoothstep(w,w-.12,at+(1.-g)*.22)*B.a; c+=vec3(1.75,.80,.30)*cr*(1.+.8*smoothstep(w-.16,w,at))+uSandC*vec3(1.,.55,.3)*B.a*p2.w*(.05+.34*B.b+.22*exp(-abs(y-.5)*9.)); }
  vec3 sky=texture(uSkyT,gl_FragCoord.xy/uRes).rgb; float f=p2.y+(.95-p2.y)*smoothstep(.70,1.02,y)*.72; c=mix(c,sky*al,f); o=vec4(c,al)*p2.x; }`;
const DUNE_BAKE = HEAD + NOISE + `
in vec2 vUv; out vec4 o; uniform vec2 uSize; uniform vec4 uD; uniform vec3 uLitC,uDimC;   // one range of dunes that repeats sideways. uD: how high (px), seed, how many, how wide
float tn(vec2 p,float w){ float f=fract(p.x/w); return mix(vn(vec2(f*w,p.y)),vn(vec2(f*w-w,p.y)),f); }
void main(){ float L=uSize.x,x=vUv.x*L,y=vUv.y*uSize.y,amp=uD.x; vec3 c=vec3(0); float al=0.;
  for(int i=0;i<9;i++){ float fi=float(i); if(fi>=uD.z) break; vec2 s=vec2(fi*1.7+uD.y,uD.y*3.1+fi); float ci=(fi*.618034+uD.y*.37+.08*h21(s))*L, h=amp*(.42+.58*h21(s+1.)),w=uD.w*(.75+.6*h21(s+2.)); float d=mod(x-ci+L*.5,L)-L*.5, t=abs(d)/(d<0.?w*1.12:w*.92), yi=9.+amp+fi*amp*.17;
    float p=max(1.-t,0.); p=p*p*(1.9-.9*p); p=mix(p,exp(-t*t*2.4),.35); float cr=yi-h*p+sin(x/L*6.28318*3.+fi*2.)*amp*.03, e=y-cr; float cov=smoothstep(-.7,.7,e); if(cov<=0.) continue;
    float k=max(y-(yi-h),0.)/h, rx=-w*(.50*k+.20*sin(k*3.6+fi*1.9)*min(k,1.)+.05*sin(k*11.+fi)); float soft=1.2+k*w*.16, lit=smoothstep(-soft,soft,d-rx)*(1.-smoothstep(.55,1.25,t)*.55);   // the knife edge that winds down from the top: sun on one side, shade on the other
    float rp=sin(y*2.1/(1.+k*.6)+tn(vec2(x*.05,y*.12),L*.05)*9.+d*.05)*.5+.5, gr=tn(vec2(x*.5,y*.9),L*.5); vec3 q=mix(uDimC*(.80+.22*gr),uLitC*(.80+.16*rp+.14*gr),lit); q*=1.-.42*smoothstep(0.,2.4,k); q+=uLitC*.55*exp(-max(e,0.)*.55)*lit; q+=uDimC*.5*exp(-max(e,0.)*.4);
    c=mix(c,q,cov); al=max(al,cov); }
  al*=1.-smoothstep(.50,.94,vUv.y); o=vec4(c*al*.5,al); }`;
// uSlide: how far the camera has gone since this picture was painted, as slid by the wall (xy) and by the horizon (zw); uTop: where the wall begins, 0 foot .. 1 top. The alpha of the picture is not coverage: it marks where a lit cast stands
const COPY_FS = HEADM + `in highp vec2 vUv; out vec4 o; uniform sampler2D uT; uniform highp vec4 uSlide; uniform float uTop; void main(){ highp vec2 d=mix(uSlide.xy,uSlide.zw,smoothstep(uTop-.03,uTop+.03,vUv.y)); o=vec4(texture(uT,vUv+d).rgb,0); }`;
const FX_VS = HEAD + `
layout(location=0) in vec2 aQ; layout(location=1) in vec4 i0; layout(location=2) in vec4 i1; layout(location=3) in vec4 i2;
uniform vec2 uCss; out vec2 vP; flat out vec4 vC; flat out vec4 vS; flat out vec2 vR;
void main(){ vec2 q=aQ*2.-1.; float c=cos(i2.x),s=sin(i2.x); vec2 r=q*i0.zw; vec2 p=i0.xy+vec2(r.x*c-r.y*s,r.x*s+r.y*c); vP=q; vC=i1; vS=i2; vR=i0.zw; gl_Position=vec4(p.x/uCss.x*2.-1.,1.-p.y/uCss.y*2.,0,1); }`;
const FX_IN = `in highp vec2 vP; flat in highp vec4 vC; flat in highp vec4 vS; flat in highp vec2 vR; out vec4 o; uniform sampler2D uL1; uniform highp vec2 uRes; uniform vec3 uAir;
`, FX_OUT = `a=max(a,0.)*vC.a; if(vS.w<.5){ if(k!=9) c=c*(uAir+texture(uL1,gl_FragCoord.xy/uRes).rgb*.8); a=min(a,1.); o=vec4(c*a,a); } else o=vec4(c*a,0.);
}`;
// vS: rotation, shape, parameter, additive (1) .. painted (0). The plain shapes are most of the picture and cost next to nothing; the ones that need noise are a program of their own
const FX_FS = HEADM + FX_IN + `
void main(){ int k=int(vS.y+.5); float r=length(vP),a; vec3 c=vC.rgb; highp float px=1.5/min(abs(vR.x),abs(vR.y));
  if(k==0) a=exp(-r*r*4.2)-.015;                                                                 // soft glow
  else if(k==1){ vec2 q=abs(vP); float s=q.x*q.y*vS.z+ (q.x+q.y)*.16; a=smoothstep(.17,.02,s)+exp(-r*r*18.)*.9; a*=1.-smoothstep(.82,1.,r); }   // four-point spark
  else if(k==2){ float w=vS.z, d=abs(r-(1.-w-px)); a=smoothstep(w,w*.15,d)+exp(-d*9.)*.22*(1.-smoothstep(.9,1.,r)); }                         // ring
  else if(k==3){ float d=abs(vP.x)*.62+abs(vP.y)*1.0; a=1.-smoothstep(.62-px*2.,.62,d); c*=.75+.6*step(vP.y,vP.x*.3); }                       // chip
  else if(k==5){ float d=abs(vP.y); a=(exp(-d*d*26.)+exp(-d*d*4.)*.28)*smoothstep(1.,.86,abs(vP.x)); a*=vS.z>0.?mix(1.,smoothstep(-1.,1.,vP.x),vS.z):1.; }   // beam, vS.z tapers the tail
  else { a=smoothstep(1.,.1,r); a*=a; }                                                                                                         // contact shadow
  ` + FX_OUT;
const FXN_FS = HEADM + NOISE_T + FX_IN + `uniform highp float uTime;
void main(){ int k=int(vS.y+.5); float r=length(vP),a; vec3 c=vC.rgb;
  if(k==4){ float n=fbm(vP*1.7+vS.z*7.); a=smoothstep(1.,.15,r+(n-.5)*.9)*.75*smoothstep(1.,.74,r); c*=.72+.7*n-.25*vP.y; }                                        // dust and smoke
  else if(k==6){ vec2 q=vP; float d=r, an=atan(q.y,q.x); float t=clamp((an+1.25)/2.5,0.,1.); float w=.30*sin(t*3.14159)*mix(.35,1.,t); float e=.92-d; a=smoothstep(0.,.05,e)*smoothstep(w,w*.12,e)*step(abs(an),1.25)*(.35+.65*t); }   // the arc of a blow
  else if(k==7){ highp vec2 q=vP; q.y=.62-q.y*.95; float n=vn(vec2(q.x*2.4+vS.z*9.,q.y*2.2+uTime*-5.2))+.5*vn(vec2(q.x*5.,q.y*4.6+uTime*-9.+vS.z)); q.x+=(n-.72)*.42*smoothstep(-.1,1.3,q.y); float w=.40*sqrt(max(1.-q.y/1.42,0.))*smoothstep(-.32,.12,q.y); float d=abs(q.x)/max(w,.001); a=smoothstep(1.,.25,d)*step(-.32,q.y); float h=smoothstep(.95,.0,d+q.y*.42); c=mix(vC.rgb,vec3(1.,.82,.45)*max(vC.r,max(vC.g,vC.b)),h); a*=.65+h*1.3; }   // flame
  else { highp float an=atan(vP.y,vP.x),sw=an*2.+log(r+.08)*5.*sign(vS.z)-uTime*1.9*sign(vS.z); float n=fbm(vec2(cos(sw),sin(sw))*1.3+r*3.+uTime*.12); float arm=pow(.5+.5*sin(sw+n*2.4),2.2); a=(1.-smoothstep(.86,1.,r))*(.10+arm*n*1.7*smoothstep(1.05,.2,r)+exp(-r*r*9.)*1.15+exp(-pow((r-.93)*14.,2.))*.35)*abs(vS.z); }   // mirage pane
  ` + FX_OUT;
// ---- light. The map of the fires that never move is drawn once over the whole arena; a frame copies its window of it and adds the lights that move
const OCC_FS = HEAD + `
in vec2 vCss; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; uniform vec2 uCss; uniform vec4 uCam; uniform vec3 uMoonDir; uniform vec4 uSlab[5];
float moonShadow(vec2 w){ float s=1.; vec2 d=uMoonDir.xy/uMoonDir.y;   // walk toward the moon: which slab is in the way?
  for(int i=0;i<5;i++){ vec4 b=uSlab[i]; float dy=w.y-(b.z+30.); if(dy<0.) continue; float x=w.x-d.x*dy, k=5.+dy*.16; s*=1.-smoothstep(b.x-k,b.x+k,x)*(1.-smoothstep(b.y-k,b.y+k,x))*exp(-dy/420.)*.92; } return s; }
float underAO(vec2 w){ float s=1.; for(int i=0;i<5;i++){ vec4 b=uSlab[i]; float dy=w.y-(b.z+24.); if(dy<-2.||w.x<b.x-20.||w.x>b.y+20.) continue; s*=1.-.62*exp(-max(dy,0.)/34.); } return s; }
void main(){ vec2 w=(vCss-uCss*.5)/uCam.z+uCam.xy; o0=vec4(0); o1=vec4(0,0,1.-moonShadow(w),1.-underAO(w)); }`;
const BASE_FS = HEAD + `
in vec2 vCss; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2; uniform vec2 uCss; uniform vec4 uCam,uMap; uniform float uFireK; uniform sampler2D uS0,uS1;
void main(){ vec2 m=((vCss-uCss*.5)/uCam.z+uCam.xy)*uMap.zw+uMap.xy; o0=vec4(0); o1=texture(uS0,m)*uFireK; o2=texture(uS1,m); }`;
const LIT_VS = HEAD + `
layout(location=0) in vec2 aQ; layout(location=1) in vec4 i0; layout(location=2) in vec4 i1;
uniform vec2 uCss; uniform vec4 uCam; out vec2 vW; flat out vec4 vL; flat out vec4 vC;
void main(){ vec2 q=(aQ*2.-1.)*i0.w; vW=i0.xy+q; vL=i0; vC=i1; vec2 p=uCss*.5+(vW-uCam.xy)*uCam.z; gl_Position=vec4(p.x/uCss.x*2.-1.,1.-p.y/uCss.y*2.,0,1); }`;
const litFS = still => HEAD + `
in vec2 vW; flat in vec4 vL; flat in vec4 vC; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;${still ? '' : ' layout(location=2) out vec4 o2;'} uniform vec4 uSlab[5];
void main(){ vec2 d=vL.xy-vW; float d2=dot(d,d),R=vL.w,x=d2/(R*R); if(x>=1.) discard; float f=(1.-x)*(1.-x)/(1.+d2/(vL.z*vL.z)*.55);
  float s=1.; for(int i=0;i<5;i++){ vec4 b=uSlab[i]; float y0=b.z,y1=b.z+30.;   // stone stops light: a torch under a tier does not light the top of it
    bool cut=(vL.y<=y0+2.&&vW.y>y1)||(vL.y>=y1&&vW.y<y0-1.); if(!cut) continue; float t=(b.z+14.-vL.y)/(vW.y-vL.y); float xh=mix(vL.x,vW.x,t); s*=1.-smoothstep(b.x-7.,b.x+7.,xh)*(1.-smoothstep(b.y-7.,b.y+7.,xh))*.94; }
  f*=s*vC.a; vec3 c=vC.rgb*f; float Y=dot(c,vec3(.3,.59,.11)); o0=vec4(c,Y); vec4 D=vec4(d/sqrt(d2+vL.z*vL.z)*Y,0,0); ${still ? 'o1=D;' : 'o1=vec4(c,Y); o2=D;'} }`;
const BAKE_FS = HEAD + NOISE + `
in vec2 vUv; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; uniform sampler2D uArt,uEm; uniform vec2 uSize; uniform float uK; uniform int uKind; uniform float uSeed;   // uSize world units, uK px per unit
float H(vec2 uv){ float h=textureLod(uArt,uv,1.).a*.5+textureLod(uArt,uv,2.2).a*.9+textureLod(uArt,uv,3.4).a*1.3; vec4 c=textureLod(uArt,uv,.6); h+=dot(c.rgb,vec3(.3,.59,.11))*(uKind==2?.55:.85);
  vec2 w=uv*uSize+uSeed; if(uKind==1){ h+=fbm(w*.23)*.55+vn(w*.9)*.16; float cr=abs(fbm(w*.045+7.)-.5); h-=smoothstep(.010,.0,cr)*.22*smoothstep(.50,.62,vn(w*.021+3.)); } if(uKind==2){ h+=sin(w.y*.55+fbm(w*.03)*9.+w.x*.03)*.10*exp(-w.y/60.)+vn(w*1.3)*.10; } return h; }
void main(){ vec2 e=1./(uSize*uK)*1.25; vec4 a=texture(uArt,vUv);
  float hx=H(vUv+vec2(e.x,0))-H(vUv-vec2(e.x,0)),hy=H(vUv+vec2(0,e.y))-H(vUv-vec2(0,e.y)); vec2 n=-vec2(hx,hy)*1.15; n/=sqrt(1.+dot(n,n));
  vec2 w=vUv*uSize+uSeed; vec3 c=a.rgb/max(a.a,.001);
  if(uKind>0){ float br=fbm(vec2(w.x*.06,w.y*.21)+fbm(w*.05)*2.); float gr=fbm(w*.55); c*=.74+.42*br+.16*(gr-.5);                 // dry brush over the flat fills
    if(uKind==1){ float cr=abs(fbm(w*.045+7.)-.5); c*=1.-smoothstep(.013,.0,cr)*.35*smoothstep(.50,.62,vn(w*.021+3.)); } }
  float ao=clamp(1.-(textureLod(uArt,vUv,4.).a*0.)-max(0.,dot(textureLod(uArt,vUv,3.).rgb-a.rgb,vec3(.33)))*1.2,.45,1.);
  o0=vec4(clamp(c,0.,1.)*a.a,a.a); o1=vec4(n*.5+.5,texture(uEm,vUv).r,ao); }`;
const PRE_FS = HEADM + `in highp vec2 vUv; out vec4 o; uniform sampler2D uT; uniform highp vec2 uTx; uniform float uPre;   // full size to a quarter in one step: four taps, each the mean of four pixels
vec3 t(highp vec2 d){ return min(texture(uT,vUv+uTx*d).rgb,vec3(40.)); }
void main(){ vec3 c=(t(vec2(-1,-1))+t(vec2(1,-1))+t(vec2(-1,1))+t(vec2(1,1)))*.25; if(uPre>0.){ float m=max(c.r,max(c.g,c.b)); c*=smoothstep(uPre*.55,uPre*1.7,m); c*=min(1.,2./(m+.001)); } o=vec4(c,1); }`;
const UP_FS = HEADM + `in highp vec2 vUv; out vec4 o; uniform sampler2D uT; uniform highp vec2 uTx; uniform float uK;
vec3 t(highp vec2 d){ return texture(uT,vUv+uTx*d).rgb; }   // eight taps in a ring, so that a small lamp glows round and not square: these pictures are a few thousand pixels
void main(){ o=vec4(((t(vec2(-1,0))+t(vec2(1,0))+t(vec2(0,-1))+t(vec2(0,1)))+(t(vec2(-.6,-.6))+t(vec2(.6,-.6))+t(vec2(-.6,.6))+t(vec2(.6,.6)))*2.)*uK*.0833333,1); }`;
const finalFS = marks => HEADM + (marks ? '#define MARKS\n' : '') + `in highp vec2 vUv; out vec4 o; uniform sampler2D uT,uB; uniform float uBloom,uExp,uKey,uVig,uGrain; uniform highp float uTime; uniform vec3 uRamp[4]; uniform float uKeep,uPole;
void main(){ vec4 T=texture(uT,vUv); vec3 g=texture(uB,vUv).rgb*uBloom;
#ifdef MARKS
  g*=1.-.72*clamp(T.a,0.,1.);   // bloom is air: it veils what is far, it does not bleach the ink of whoever stands in front
#endif
  vec3 c=T.rgb+g; highp vec2 q=(vUv-.5)*vec2(.92,1.);   // the edges fall off evenly: nobody carries a clearing of light with him
  c*=uExp*(1.-uVig*smoothstep(.0324,.6084,dot(q,q))); c=min(c,vec3(60.));
  c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14); c=pow(clamp(c,0.,1.),vec3(1./2.2));
  float Y=dot(c,vec3(.2126,.7152,.0722)); vec3 r=Y<.18?mix(uRamp[0],uRamp[1],Y/.18):Y<.5?mix(uRamp[1],uRamp[2],(Y-.18)/.32):mix(uRamp[2],uRamp[3],(Y-.5)/.5);   // one key colour runs through the picture
  float mx=max(c.r,max(c.g,c.b)),mn=min(c.r,min(c.g,c.b)),sat=(mx-mn)/(mx+.001); r*=(Y+.004)/(dot(r,vec3(.2126,.7152,.0722))+.004); c=mix(c,r,uKey*(1.-uKeep*smoothstep(.55,.9,sat)*smoothstep(.25,.6,mx))*(1.-clamp((c.r-c.b)*uPole,0.,.9)));   // uPole: a fire in a blue night, a blue gate in a golden evening keep a colour of their own
  highp float gn=fract(52.9829189*fract(dot(gl_FragCoord.xy+fract(uTime)*vec2(67.,41.),vec2(.06711056,.00583715)))); c+=(gn-.5)*uGrain; o=vec4(c,1); }`;

/* ---------- GL plumbing ---------- */
let gl = null, SCN = 'hdr', prog = {}, tex = {}, rt = {}, quad = null, quadR = null, quadV = null, plaB = null, sprB = null, fxB = null, fnB = null, litB = null, key = '', rkey = '', RW = 0, RH = 0, VW = 0, VH = 0, tick = 0;   // RW x RH: the lit picture; VW x VH: whatever is being painted right now
const PF = 16, SF = 24, FF = 12, LF = 8, plaA = new Float32Array(PF * 500), sprA = new Float32Array(SF * 200), fxA = new Float32Array(FF * 1600), fnA = new Float32Array(FF * 400), litA = new Float32Array(LF * 96);
let pn = 0, sn = 0, fn = 0, fm = 0, ln = 0, pass = 0, cut = 0, era = 0, unitNow = -1, bufNow = null, progNow = null; const sockets = [];   // what is plugged in already: Safari carries every WebGL call to a second process, so nothing is said twice
let noiseT = null, noiseA = null;
function noiseSheet() {
  if (noiseA) return noiseA; const N = 256, a = new Float32Array(N * N * 4), rnd = envRng(8191), sm = f => f * f * (3 - 2 * f), layer = c => { const g = Array.from({ length: c * c }, rnd); return (x, y) => { const u = x / N * c, v = y / N * c, i = u | 0, j = v | 0, fx = sm(u - i), fy = sm(v - j), q = (m, n) => g[(n % c) * c + (m % c)]; return (q(i, j) * (1 - fx) + q(i + 1, j) * fx) * (1 - fy) + (q(i, j + 1) * (1 - fx) + q(i + 1, j + 1) * fx) * fy; }; };
  const o = [layer(8), layer(16), layer(32), layer(64)], one = layer(16); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const k = (y * N + x) * 4; a[k] = o[0](x, y) * 0.5 + o[1](x, y) * 0.25 + o[2](x, y) * 0.125 + o[3](x, y) * 0.0625; a[k + 1] = one(x, y); a[k + 3] = 1; } return noiseA = a;
}
const UNIT = { uT0: 0, uAlb: 0, uT: 0, uArt: 0, uT1: 1, uMat: 1, uB: 1, uEm: 1, uL0: 2, uL1: 3, uNz: 4, uSkyT: 5, uS0: 6, uS1: 7, uL2: 8 };   // every picture has its own socket, so a program change never rebinds the shared ones
function sh(type, src) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; }
function mk(name, vs, fs) {
  const p = gl.createProgram(), a = sh(gl.VERTEX_SHADER, vs), b = sh(gl.FRAGMENT_SHADER, fs); gl.attachShader(p, a); gl.attachShader(p, b); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(name + ': ' + (gl.getShaderInfoLog(a) || '') + (gl.getShaderInfoLog(b) || '') + gl.getProgramInfoLog(p));
  const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const q = gl.getActiveUniform(p, i).name; u[q.replace('[0]', '')] = gl.getUniformLocation(p, q); }
  gl.useProgram(p); for (const k in u) if (k in UNIT) gl.uniform1i(u[k], UNIT[k]); progNow = p; return prog[name] = { p, u, seen: -1, era: -1, c: {} };
}
const ROWS = 18;   // vertices of a picture that bends; the plain four corners follow them in the same buffer
function vao(floats, slots, shape) {
  const v = gl.createVertexArray(), b = gl.createBuffer(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, shape || quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, floats.byteLength, gl.DYNAMIC_DRAW); const B = { v, b, slots, a: floats, at: -1 };
  for (let i = 0; i < slots; i++) { gl.enableVertexAttribArray(i + 1); gl.vertexAttribDivisor(i + 1, 1); } bufNow = b; from(B, 0); return B;
}
function from(B, first) {   // the vertex array is bound: start reading instances at `first`
  if (B.at === first) return; B.at = first; if (bufNow !== B.b) gl.bindBuffer(gl.ARRAY_BUFFER, bufNow = B.b); for (let i = 0; i < B.slots; i++) gl.vertexAttribPointer(i + 1, 4, gl.FLOAT, false, B.slots * 16, (first * B.slots + i) * 16);
}
function send(B, n) { if (n) { if (bufNow !== B.b) gl.bindBuffer(gl.ARRAY_BUFFER, bufNow = B.b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, B.a, 0, n * B.slots * 4); } }
function target(w, h, fmt, n) {
  const f = gl.createFramebuffer(), t = []; gl.bindFramebuffer(gl.FRAMEBUFFER, f); w = Math.max(1, w | 0); h = Math.max(1, h | 0); gl.activeTexture(gl.TEXTURE0); unitNow = 0; sockets[0] = null;
  const [i, e, ty, bpp] = { hdr: [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, 8], r11: [gl.R11F_G11F_B10F, gl.RGB, gl.UNSIGNED_INT_10F_11F_11F_REV, 4], ldr: [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, 4], srgb: [gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, 4] }[fmt];
  for (let k = 0; k < n; k++) { const x = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, x); gl.texImage2D(gl.TEXTURE_2D, 0, i, w, h, 0, e, ty, null); par(gl.LINEAR, gl.CLAMP_TO_EDGE); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + k, gl.TEXTURE_2D, x, 0); t.push(x); L.stats.texMB += w * h * bpp / 1048576; }
  const at = t.map((_, k) => gl.COLOR_ATTACHMENT0 + k); gl.drawBuffers(at); return { f, t, w, h, at };
}
function into(d) { gl.bindFramebuffer(gl.FRAMEBUFFER, d.f); gl.viewport(0, 0, d.w, d.h); }
function fresh(d) { into(d); gl.invalidateFramebuffer(gl.FRAMEBUFFER, d.at); }   // the pass covers all of it: a phone's GPU need not read the old picture back first
function par(f, wrap, min) { gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min || f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap); }
function bindT(unit, t) { if (unitNow !== unit) gl.activeTexture(gl.TEXTURE0 + (unitNow = unit)); gl.bindTexture(gl.TEXTURE_2D, sockets[unit] = t); }   // and leaves the socket open, for whoever goes on to fill the picture
function plug(unit, t) { if (sockets[unit] !== t) bindT(unit, t); }                   // while playing: only if something else is in it
function say(p, k, a, b) { const c = p.c[k]; if (c) { if (c[0] === a && c[1] === b) return; c[0] = a; c[1] = b; } else p.c[k] = [a, b]; if (b === undefined) gl.uniform1f(p.u[k], a); else gl.uniform2f(p.u[k], a, b); }
function use(name) { const p = prog[name]; if (progNow !== p.p) gl.useProgram(progNow = p.p); return p.u; }
function tri() { gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); L.stats.draws++; }

/* ---------- the game's painters as texture generators ----------
   Each painter runs twice through a hooked 2D context: once for colour, with the dark ink outlines left out,
   once for light, where only lamp glass, flames and lit windows are white and everything else covers them in black. */
const INKS = new Set(['#5a3140', '#7d4a22', '#43223f', '#241426', '#2c5546', '#6a2c30', '#8a3f4a']);
const BOLD = { '#7d4a22': '#a36a26', '#241426': '#6b4420', '#6a2c30': '#9a4638', '#5a3140': '#7a4a4c', '#43223f': '#5c3050' };   // strokes thick enough to be the shape itself keep it, in the colour of the material
const LAMP = new Set(['#1c5c57', '#4c6860', '#233f69', '#455768', '#ffd98a', '#fff4dc', '#f6ad72', '#fde2ae', '#48307a', '#6a4aa8']);
const FILLS = { '#241426': '#6b4420', '#5f3a3a': '#a9744a' };
const LIT = { any: false };   // did the painter use any lamp colour at all?
function hook(x, emis, o) {
  const P2 = CanvasRenderingContext2D.prototype; let skip = false;
  const fill = (name) => function (...a) {
    const s = this.fillStyle; if (skip) return;
    if (o.hole && s === o.hole) { this.globalCompositeOperation = 'destination-out'; this.fillStyle = '#000'; P2[name].apply(this, a); this.globalCompositeOperation = 'source-over'; this.fillStyle = s; skip = true; return; }   // the arches open onto the mist
    if (emis) { if (typeof s !== 'string' || s[0] !== '#') { if (typeof s === 'string') return; this.fillStyle = '#000'; } else { const on = LAMP.has(s); if (on) LIT.any = true; this.fillStyle = on ? '#fff' : '#000'; } }
    else if (typeof s === 'string' && FILLS[s] && !o.keepInk) this.fillStyle = FILLS[s];
    P2[name].apply(this, a); this.fillStyle = s;
  };
  const stroke = (name) => function (...a) {
    if (skip) return; const s = this.strokeStyle, w = this.lineWidth;
    if (!o.keepInk && typeof s === 'string' && INKS.has(s)) { if (w >= 1.5 && w < 2.35) return; if (w >= 2.35 && BOLD[s]) this.strokeStyle = BOLD[s]; }
    if (emis) { if (typeof s === 'string' && s[0] !== '#') { this.strokeStyle = s; return; } this.strokeStyle = '#000'; }
    P2[name].apply(this, a); this.strokeStyle = s;
  };
  x.fill = fill('fill'); x.fillRect = fill('fillRect'); x.stroke = stroke('stroke'); x.strokeRect = stroke('strokeRect');
  x.restore = function () { skip = false; P2.restore.call(this); };
}
function paint(w, h, k, draw, o, emis) {
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  const x = c.getContext('2d'), main = ctx; hook(x, emis, o); x.scale(c.width / w, c.height / h); x.lineJoin = x.lineCap = 'round'; ctx = x;
  try { draw(x); } finally { ctx = main; } return c;
}
function upload(c, mips) {
  const t = gl.createTexture(); bindT(0, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, c); L.stats.sent = (L.stats.sent || 0) + 1;
  if (mips) gl.generateMipmap(gl.TEXTURE_2D); par(gl.LINEAR, gl.CLAMP_TO_EDGE, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); return t;
}
// kind: 0 metal, cloth and glass, 1 stone, 2 sand. Returns { alb, mat }: colour and relief, before any light
function bake(w, h, k, kind, draw, o) {
  o = o || {}; const mb = L.stats.texMB, art = upload(paint(w, h, k, draw, o, false), true), W2 = Math.round(w * k), H2 = Math.round(h * k); LIT.any = !!o.em; const ec = o.noEm ? null : paint(w, h, k, draw, o, true), em = ec && LIT.any ? upload(ec, false) : null, t = target(W2, H2, 'ldr', 2);
  into(t); gl.disable(gl.BLEND); const u = use('bake'); bindT(0, art); bindT(1, em || tex.black.lit);
  gl.uniform2f(u.uSize, w, h); gl.uniform1f(u.uK, k); gl.uniform1i(u.uKind, kind); gl.uniform1f(u.uSeed, o.seed || 0); gl.bindVertexArray(quadV); gl.uniform2f(u.uCss, 1, 1); tri();
  for (const x of t.t) { bindT(0, x); gl.generateMipmap(gl.TEXTURE_2D); par(gl.LINEAR, o.tile ? gl.REPEAT : gl.CLAMP_TO_EDGE, gl.LINEAR_MIPMAP_LINEAR); }
  gl.deleteTexture(art); if (em) gl.deleteTexture(em); gl.deleteFramebuffer(t.f); L.stats.texMB = mb; return { alb: t.t[0], mat: t.t[1], w: W2, h: H2, uw: w, uh: h };
}
const drop = (...a) => { for (const s of a) { gl.deleteTexture(s.alb); if (s.mat) gl.deleteTexture(s.mat); } };
// o: emis self-light, recv share of the arena's lights, moon, tint, a, rim, relief, arena (casts and catches slab shadows), glow emission-map gain, sat, noao, lip
const DEF = { emis: 0, recv: 1, moon: 1, fog: 0, r: 1, g: 1, b: 1, a: 1, rim: 1, relief: 1, sway: 0, arena: 1, glow: 2.2, sat: 0.55, noao: 0, lip: 0 };
function put24(i, x, y, w, h, o, u0, v0, u1, v1) { const q = { ...DEF, ...o }; sprA.set([x, y, w, h, u0 || 0, v0 || 0, u1 === undefined ? 1 : u1, v1 === undefined ? 1 : v1, q.emis, q.recv, q.moon, q.fog, q.r, q.g, q.b, q.a, q.rim, q.relief, q.sway, q.arena, q.glow, q.sat, q.noao, q.lip], i * SF); }
// one picture, lit: a rectangle of the world (x, y, w, h) written into a cell of target t (px). The moon, the slabs' shadows and the fires that never move are in it for good
function expose(src, o, x, y, w, h, t, cx, cy, cw, ch) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, t.f); gl.viewport(cx, cy, cw, ch); gl.disable(gl.BLEND); const u = use('lay'); gl.uniform2f(u.uCss, w, h); gl.uniform4f(u.uCam, x + w / 2, y + h / 2, 1, 0); gl.uniform1f(u.uFlip, -1); moonlight(u, D0); gl.uniform4fv(u.uMap, MAP.uv); gl.uniform1f(u.uGround, GROUND);
  bindT(0, src.alb); if (src.mat) bindT(1, src.mat); bindT(4, noiseT); bindT(6, MAP.t[0]); bindT(7, MAP.t[1]); gl.uniform1i(u.uMode, src.mode || 0); gl.uniform2f(u.uTexel, 1 / src.w, 1 / src.h); gl.uniform1f(u.uPx, src.px || 1);
  put24(0, 0, 0, w, h, o); send(sprB, 1); gl.bindVertexArray(sprB.v); from(sprB, 0); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 1); L.stats.draws++;
}
function finish(name, t, more, wrap) { for (const x of t.t) { bindT(0, x); gl.generateMipmap(gl.TEXTURE_2D); par(gl.LINEAR, wrap || gl.CLAMP_TO_EDGE, gl.LINEAR_MIPMAP_LINEAR); } L.stats.texMB += t.w * t.h * 4 * t.t.length / 3 / 1048576; gl.deleteFramebuffer(t.f); return tex[name] = Object.assign({ lit: t.t[0], dyn: t.t[1] || null }, more); }
const far = (name, src, o, k, tile) => { const w = Math.round(src.w * (k || 1)), h = Math.round(src.h * (k || 1)), t = target(w, h, 'srgb', 1); expose(src, { ...o, arena: 0 }, 0, 0, src.uw, src.uh, t, 0, 0, w, h); return finish(name, t, {}, tile && gl.REPEAT); };   // a backdrop: only the mist in front of it changes
// a piece of the arena at its place in the world, cut to the part that can ever be on screen. `draw` paints with its origin at (x, y). They all end up on one sheet, so that a frame lays the whole arena in one go
const JOBS = [], SPOT = {}, PAD = 8;
function piece(name, x, y, w, h, k, kind, draw, o, light) {
  const x0 = Math.max(x, SEEN[0]), y0 = Math.max(y, SEEN[1]), x1 = Math.min(x + w, SEEN[2]), y1 = Math.min(y + h, SEEN[3]); if (x1 - x0 < 2 || y1 - y0 < 2) return; w = x1 - x0; h = y1 - y0;
  JOBS.push({ name, x: x0, y: y0, w, h, cw: Math.round(w * k), ch: Math.round(h * k), o: light, art: () => bake(w, h, k, kind, () => { ctx.translate(x - x0, y - y0); draw(); }, o) });
}
function pack(AW, MAX, f) {   // the tallest first, each into the highest gap it fits. Returns the height used, or 0 when somebody does not fit
  let gaps = [[0, 0, AW, MAX]], AH = 0;
  for (const q of [...JOBS].sort((a, b) => b.ch - a.ch || b.cw - a.cw)) {
    const cw = q.pw = Math.max(1, Math.floor(q.cw * f)), ch = q.ph = Math.max(1, Math.floor(q.ch * f)), w = cw + PAD, h = ch + PAD; let g = null; for (const e of gaps) if (e[2] >= w && e[3] >= h && (!g || e[1] < g[1] || e[1] === g[1] && e[0] < g[0])) g = e; if (!g) return 0; const [x, y] = g; q.cx = x + PAD / 2; q.cy = y + PAD / 2; AH = Math.max(AH, y + h);
    gaps = gaps.flatMap(e => { const [X, Y, W1, H1] = e; if (x >= X + W1 || x + w <= X || y >= Y + H1 || y + h <= Y) return [e]; const o = []; if (x > X) o.push([X, Y, x - X, H1]); if (x + w < X + W1) o.push([x + w, Y, X + W1 - x - w, H1]); if (y > Y) o.push([X, Y, W1, y - Y]); if (y + h < Y + H1) o.push([X, y + h, W1, Y + H1 - y - h]); return o; });
    gaps = gaps.filter((a, m) => !gaps.some((b, n) => n !== m && b[0] <= a[0] && b[1] <= a[1] && b[0] + b[2] >= a[0] + a[2] && b[1] + b[3] >= a[1] + a[3] && (n < m || b.some((v, e) => v !== a[e])))); }
  return Math.ceil(AH);
}
function* assemble() {   // a plan of the sheet, then each piece is painted, lit where it stands and put in its place. On a screen too big for one sheet all of it is kept a little coarser
  const MAX = Math.min(8192, gl.getParameter(gl.MAX_TEXTURE_SIZE)), src = {}; let f = 1, AW = 0, AH = 0; for (; !AH; f *= 0.85) { AW = Math.min(MAX, Math.max(2048, ...JOBS.map(q => Math.floor(q.cw * f) + PAD))); AH = pack(AW, MAX, f); }
  const t = target(AW, AH, 'srgb', 2); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.clearColor(0.004, 0.002, 0.006, 0);   // what the scene is wiped with, once and for all
  for (const q of JOBS) { const s = q.kind && src[q.kind] || q.art(); if (q.kind) src[q.kind] = s; if (q.back === 2 && SPOT[q.kind]) { RUINED.push({ ...SPOT[q.kind], x: q.x, y: q.y, ...q.more }); continue; } expose(s, q.o, q.x, q.y, q.w, q.h, t, q.cx, q.cy, q.pw, q.ph); if (!q.kind) drop(s); const c = { x: q.x, y: q.y, w: q.w, h: q.h, u0: q.cx / AW, v0: q.cy / AH, u1: (q.cx + q.pw) / AW, v1: (q.cy + q.ph) / AH, sway: q.sway }; if (q.back === 2) SPOT[q.kind] = c; if (q.kind) (q.back === 2 ? RUINED : q.back ? BEHIND : BEFORE).push(Object.assign(c, q.more)); else SPOT[q.name] = c; yield; }
  drop(...Object.values(src)); finish('arena', t, {}); L.stats.sheet = [AW, AH]; JOBS.length = 0;
}
function melt(w, h) { const g = ctx.createLinearGradient(0, h * 0.5, 0, h * 0.94); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,1)'); ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = g; CanvasRenderingContext2D.prototype.fillRect.call(ctx, 0, h * 0.5, w, h * 0.5); ctx.globalCompositeOperation = 'source-over'; }
function pennant(brass) {   // the shapes drawTiers draws inline, hanging still: the shader sways them
  envPoly(brass ? '#f5b93a' : '#7a4060', [1, 0, 19, 0, 10, 25]); envPoly(brass ? '#c9822a' : '#5c3050', [1, 0, 9, 0, 10, 25]); ctx.fillStyle = brass ? '#ffe9a8' : '#c9822a'; ctx.fillRect(2.6, 1.6, 14.8, 2.2);
}
function banner(brass) {
  const c0 = brass ? '#c9822a' : '#5c3050', c1 = brass ? '#a8631f' : '#472544', c2 = brass ? '#ffe9a8' : '#f5b93a';
  envPoly(c0, [2, 2.5, 22, 2.5, 22, 52, 12, 72, 2, 52]); envPoly(c1, [2, 2.5, 9, 2.5, 9, 58, 2, 52]); envGlass(12, 28, 8, 11, c2); ctx.fillStyle = c2; ctx.fillRect(0, 0, 24, 2.5);
}
// what is too near to be in focus. White is mist, black is whatever stands in it: the hour gives the mist its colour. Averaged over a disc, so no edge is ever a line
function outOfFocus(w, h, wrap, shapes, r0) { const P2 = CanvasRenderingContext2D.prototype, main = ctx, sh = document.createElement('canvas'), k = 0.5, m = 20; sh.width = (w + 2 * m) * k; sh.height = (h + 2 * m) * k; const x = sh.getContext('2d'); x.scale(k, k); x.translate(m, m); x.lineJoin = x.lineCap = 'round'; ctx = x; try { shapes(); } finally { ctx = main; }
  const N = 44; main.globalCompositeOperation = 'lighter'; main.globalAlpha = 1 / N; for (let i = 0; i < N; i++) { const r = r0 * Math.sqrt((i + 0.5) / N), a = i * 2.39996, dx = Math.cos(a) * r, dy = Math.sin(a) * r; for (const s of wrap ? [-w, 0, w] : [0]) if (s === 0 || (s < 0 ? dx > -m : dx < m)) P2.drawImage.call(main, sh, s - m + dx, dy - m, w + 2 * m, h + 2 * m); } main.globalAlpha = 1; main.globalCompositeOperation = 'source-over'; }
const blades = (rnd, list, base) => { for (const [gx, n, H1] of list) for (let i = 0; i < n; i++) { const x = gx + (i - n / 2) * 5.5, h = H1 * (0.45 + rnd() * 0.55), l = (i - n / 2) * 6 + (rnd() - 0.35) * 26; ctx.beginPath(); ctx.moveTo(x - 3.4, base); ctx.quadraticCurveTo(x + l * 0.1 - 3, base - h * 0.6, x + l * 1.5, base - h); ctx.quadraticCurveTo(x + l * 0.3 + 3.4, base - h * 0.5, x + 4, base); ctx.fill(); } };
function foreground() {   // 760 x 190, repeats sideways
  const P2 = CanvasRenderingContext2D.prototype, rnd = envRng(515), g = ctx.createLinearGradient(0, 0, 0, 190); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.45, 'rgba(255,255,255,.34)'); g.addColorStop(1, 'rgba(255,255,255,.10)'); ctx.fillStyle = g; P2.fillRect.call(ctx, 0, 0, 760, 190);
  for (let i = 0; i < 26; i++) { const x = rnd() * 760, y = 50 + rnd() * 80, rx = 60 + rnd() * 110, ry = 9 + rnd() * 16; for (const o of [-760, 0, 760]) { ctx.save(); ctx.translate(x + o, y); ctx.scale(rx, ry); const q = ctx.createRadialGradient(0, 0, 0, 0, 0, 1); q.addColorStop(0, 'rgba(255,255,255,.13)'); q.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = q; P2.fillRect.call(ctx, -1, -1, 2, 2); ctx.restore(); } }
  outOfFocus(760, 190, true, () => { const r = envRng(88), hill = (y0, amp, ph) => { ctx.beginPath(); ctx.moveTo(-20, 211); for (let x = -20; x <= 780; x += 8) { const u = x / 760 * TAU; ctx.lineTo(x, y0 - amp * (0.6 * Math.sin(u * 2 + ph) + 0.4 * Math.sin(u * 5 + ph * 2))); } ctx.lineTo(780, 211); ctx.fill(); }; ctx.fillStyle = '#000';
    const col = (x, y, w, h, a) => { ctx.save(); ctx.translate(x, y); ctx.rotate(a); envPoly('#000', [-w / 2, 10, -w * 0.44, -h, -w * 0.72, -h - 5, -w * 0.72, -h - 13, -w * 0.4, -h - 14, -w * 0.2, -h - 34, w * 0.18, -h - 40, w * 0.36, -h - 18, w * 0.72, -h - 13, w * 0.72, -h - 5, w * 0.44, -h, w / 2, 10]); ctx.restore(); }; col(176, 190, 44, 92, -0.22); col(590, 196, 50, 70, 0.30);
    ctx.save(); ctx.translate(398, 172); ctx.rotate(-0.42); ctx.beginPath(); ctx.ellipse(0, 0, 34, 27, 0, 0, TAU); ctx.fill(); ctx.fillRect(26, -11, 26, 22); ctx.fillRect(48, -16, 7, 32); ctx.restore();   // a jar on its side
    hill(150, 17, 0.6); blades(r, [[70, 9, 84], [300, 12, 96], [486, 7, 66], [706, 11, 92]], 168); hill(172, 11, 2.4); }, 7);
}
function curtainArt() {   // 230 x 250: the top corner of the picture, date palm fronds close to the eye
  outOfFocus(230, 250, false, () => { ctx.fillStyle = ctx.strokeStyle = '#000'; const r = envRng(29); blob('#000', -8, -6, 40, 30);
    for (const [ax, ay, ex, ey, n] of [[150, -26, 226, 44, 24], [120, 14, 176, 116, 26], [70, 30, 92, 176, 26], [24, 40, 14, 206, 24], [176, -40, 250, -4, 20]]) { ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(-6, -8); ctx.quadraticCurveTo(ax, ay, ex, ey); ctx.stroke();
      for (let i = 3; i <= n; i++) { const u = i / n, v = 1 - u, x = -6 * v * v + 2 * ax * u * v + ex * u * u, y = -8 * v * v + 2 * ay * u * v + ey * u * u, dx = 2 * v * (ax + 6) + 2 * u * (ex - ax), dy = 2 * v * (ay + 8) + 2 * u * (ey - ay), a = Math.atan2(dy, dx), l = (34 * Math.sin(Math.PI * Math.min(1, u * 0.86 + 0.14)) + 9) * (0.86 + r() * 0.28);
        for (const s of [1, -1]) { const b = a + s * (0.98 - u * 0.42), tx = x + Math.cos(b) * l, ty = y + Math.sin(b) * l + l * 0.22; ctx.beginPath(); ctx.moveTo(x - Math.cos(a) * 2.6, y - Math.sin(a) * 2.6); ctx.quadraticCurveTo((x + tx) / 2, (y + ty) / 2 - 3, tx, ty); ctx.quadraticCurveTo((x + tx) / 2 + 2, (y + ty) / 2 + 3, x + Math.cos(a) * 2.6, y + Math.sin(a) * 2.6); ctx.fill(); } } } }, 3.4);
}
/* ---------- what stands between the arena and the horizon ---------- */
const box = (c, x, y, w, h) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); }, blob = (c, x, y, rx, ry, a) => { ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, a || 0, 0, TAU); ctx.fill(); };
function cityArt(w, h) {   // the town under the hourglass: domes, wind towers and stairs of flat roofs. It repeats sideways
  const r = envRng(4207), base = h, L = '#8f78b8', M = '#6a5596', D = '#4d3c7a';
  for (let row = 0; row < 3; row++) for (let i = 0, x = -30 + row * 13; x < w + 30; i++) {
    const near = Math.exp(-Math.pow((x / w - 0.42) * 3.1, 2)) + 0.7 * Math.exp(-Math.pow((x / w - 0.93) * 5, 2)), bw = 9 + r() * 17, top = h * (0.12 + 0.30 * near * (0.45 + 0.55 * r())) * (1 - row * 0.22), q = r(), y = base - top;
    for (const o of [0, w, -w]) { const X0 = x + o; if (X0 > w + 40 || X0 < -60) continue; const c = row === 2 ? D : M;
      box(c, X0, y, bw, top + 2); box(L, X0 + bw * 0.62, y, bw * 0.38, top + 2); box(L, X0 - 0.8, y - 1.2, bw + 1.6, 1.6);
      if (q < 0.36) { const R = bw * 0.47, onion = (cl, k) => { ctx.fillStyle = cl; ctx.beginPath(); ctx.moveTo(X0 + bw / 2 - R * k, y + 1); ctx.bezierCurveTo(X0 + bw / 2 - R * 1.25 * k, y - R * 0.9, X0 + bw / 2 - R * 0.3 * k, y - R * 1.15, X0 + bw / 2, y - R * 1.75); ctx.bezierCurveTo(X0 + bw / 2 + R * 0.3, y - R * 1.15, X0 + bw / 2 + R * 1.25, y - R * 0.9, X0 + bw / 2 + R, y + 1); ctx.fill(); }; onion(c, 1); onion(L, -0.25); box(c, X0 + bw / 2 - 0.5, y - R * 1.75 - 4, 1, 6); }
      else if (q < 0.47) { const tw = 2.6 + bw * 0.05, th = 9 + r() * 24 * (0.25 + near); box(c, X0 + bw * 0.3, y - th, tw, th); box(L, X0 + bw * 0.3 + tw * 0.6, y - th, tw * 0.4, th); box(L, X0 + bw * 0.3 - 1, y - th - 1.4, tw + 2, 1.6); envPoly(c, [X0 + bw * 0.3, y - th - 1, X0 + bw * 0.3 + tw / 2, y - th - 7, X0 + bw * 0.3 + tw, y - th - 1]); }
      else if (q < 0.70) for (let m = 0; m < bw - 2; m += 4) box(c, X0 + m, y - 2.6, 2, 3); }
    for (let k = 0; k < 2; k++) if (r() < 0.30 && row) box('#ffd98a', x + 2 + r() * (bw - 5), y + 4 + r() * Math.max(2, top - 10), 1.5, 2.2);
    x += bw * (0.72 + r() * 0.5); }
}
function crowdArt(seat, w) {   // the people on the wall, one bench of three: heads, hoods, raised hands, a parasol. 30 high, feet out of sight
  const r = envRng(613 + seat * 91); for (let i = 0; i < 17; i++) { const x = (i + (seat / 3) + r() * 0.24) * w / 17, s = 0.86 + r() * 0.30, y = 17 + r() * 2.5, q = r(), c = ['#3b2a63', '#453070', '#32245a'][i % 3];
    for (const o of [0, -w, w]) { const X0 = x + o; if (X0 < -14 || X0 > w + 14) continue; ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(X0 - 6.4 * s, 34); ctx.quadraticCurveTo(X0 - 6 * s, y + 5 * s, X0, y + 3.6 * s); ctx.quadraticCurveTo(X0 + 6 * s, y + 5 * s, X0 + 6.4 * s, 34); ctx.fill(); blob(c, X0, y, 3.4 * s, 3.9 * s); blob('#8d76bd', X0 + 1.4 * s, y - 0.9 * s, 1.7 * s, 2.5 * s, 0.35);
      if (q < 0.22) envPoly(c, [X0 - 3.6 * s, y - 0.5, X0 - 0.4, y - 7.6 * s, X0 + 3.6 * s, y - 0.5]); else if (q < 0.36) blob(c, X0, y - 2.6 * s, 5.2 * s, 1.3 * s); else if (q < 0.48) { ctx.strokeStyle = c; ctx.lineWidth = 1.9; ctx.beginPath(); ctx.moveTo(X0 + 3.5 * s, y + 7); ctx.quadraticCurveTo(X0 + 7.4 * s, y + 1, X0 + 6 * s, y - 7 * s); ctx.stroke(); }
      else if (q > 0.93) { ctx.strokeStyle = c; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(X0 + 5, y + 8); ctx.lineTo(X0 + 5, y - 9); ctx.stroke(); ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(X0 - 5, y - 7); ctx.quadraticCurveTo(X0 + 5, y - 17, X0 + 15, y - 7); ctx.quadraticCurveTo(X0 + 5, y - 10, X0 - 5, y - 7); ctx.fill(); } } }
}
// the ruins: a broken colonnade between the wall and the arena, nearly black, so the light has something to come through. World units, feet at y = h
const RU = ['#8d76a8', '#6b5787', '#4c3c66', '#33274a'];
function shaftOf(x, y0, y1, w, broken) {   // one fluted column, thicker below; its top snapped off when broken
  const t = w * 0.86, pts = broken ? [x - t / 2, y0 + 12, x - t * 0.30, y0 + 2, x - t * 0.08, y0 + 9, x + t * 0.16, y0 - 5, x + t * 0.34, y0 + 4, x + t / 2, y0 + 1] : [x - t / 2, y0, x + t / 2, y0]; ctx.save(); envPoly(RU[2], [...pts, x + w / 2, y1, x - w / 2, y1]); ctx.clip();
  box(RU[3], x - w / 2, y0 - 8, w * 0.24, y1); box(RU[1], x + w * 0.16, y0 - 8, w * 0.36, y1); box(RU[0], x + w * 0.36, y0 - 8, w * 0.10, y1); ctx.strokeStyle = 'rgba(24,14,40,.55)'; ctx.lineWidth = Math.max(1.2, w * 0.045); for (let i = 1; i < 6; i++) { const u = i / 6 - 0.5, q = Math.sin(u * 2.9) * 0.53; ctx.beginPath(); ctx.moveTo(x + q * t, y0 - 8); ctx.lineTo(x + q * w, y1); ctx.stroke(); }
  const r = envRng(Math.round(x * 7 + y0)); for (let y = y0 + 40 + r() * 20; y < y1 - 20; y += 52 + r() * 26) { box('rgba(20,10,34,.6)', x - w / 2, y, w, 2); box('rgba(190,160,220,.16)', x - w / 2, y + 2, w, 1.2); if (r() < 0.5) envPoly(RU[3], [x + w * 0.5, y - 9, x + w * (0.30 - r() * 0.1), y + 1, x + w * 0.5, y + 8]); } ctx.restore();
}
function footOf(x, y, w) { box(RU[2], x - w * 0.62, y - 26, w * 1.24, 10); box(RU[0], x - w * 0.62, y - 26, w * 1.24, 2); box(RU[1], x + w * 0.2, y - 24, w * 0.42, 8); box(RU[2], x - w * 0.74, y - 16, w * 1.48, 190); box(RU[1], x - w * 0.74, y - 16, w * 1.48, 2.5); }
function crownOf(x, y, w) { envPoly(RU[2], [x - w * 0.44, y + 20, x - w * 0.74, y + 6, x + w * 0.74, y + 6, x + w * 0.44, y + 20]); envPoly(RU[1], [x + w * 0.1, y + 20, x + w * 0.24, y + 6, x + w * 0.74, y + 6, x + w * 0.44, y + 20]); box(RU[2], x - w * 0.80, y - 6, w * 1.60, 13); box(RU[0], x - w * 0.80, y - 6, w * 1.60, 2.4); envGlass(x, y + 13, w * 0.20, 10, RU[3]); }
const RUINS = {   // w, h: the picture; draw: feet at h - 160 (the rest is under the sand); q: where they stand, along their own plane
  arch: { w: 292, h: 520, draw() { const y = 360, r = envRng(88); shaftOf(46, 134, y - 16, 40); footOf(46, y, 40); shaftOf(238, 150, y - 16, 40); footOf(238, y, 40);
      const arc = (a0, a1, R0, R1) => { ctx.beginPath(); ctx.arc(142, 118, R1, a0, a1); ctx.arc(142, 118, R0, a1, a0, true); ctx.closePath(); }, brk = -0.62; ctx.save(); arc(Math.PI, TAU + brk, 74, 112); ctx.fillStyle = RU[2]; ctx.fill(); ctx.clip(); ctx.strokeStyle = 'rgba(20,10,34,.6)'; ctx.lineWidth = 2.2; for (let a = Math.PI; a < TAU; a += 0.262) { ctx.beginPath(); ctx.moveTo(142 + Math.cos(a) * 70, 118 + Math.sin(a) * 70); ctx.lineTo(142 + Math.cos(a) * 116, 118 + Math.sin(a) * 116); ctx.stroke(); } ctx.strokeStyle = RU[0]; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(142, 118, 111, -2.2, brk); ctx.stroke(); ctx.lineWidth = 2; ctx.strokeStyle = RU[1]; ctx.beginPath(); ctx.arc(142, 118, 75, -Math.PI, brk); ctx.stroke(); ctx.restore();
      box(RU[2], 14, 104, 60, 32); envPoly(RU[2], [6, 104, 14, 30, 52, 16, 96, 22, 70, 60, 58, 104]); envPoly(RU[1], [44, 104, 50, 40, 52, 16, 62, 18, 58, 60, 56, 104]); for (let i = 0; i < 7; i++) box('rgba(20,10,34,.5)', 10 + (i % 2) * 14, 34 + i * 12, 34, 1.8); crownOf(46, 122, 40); crownOf(238, 142, 40); envPoly(RU[2], [206, 139, 212, 114, 228, 124, 244, 103, 256, 122, 268, 139]); envPoly(RU[0], [244, 103, 256, 122, 268, 139, 262, 139, 252, 124, 241, 108]);
      envPoly(RU[2], [130, 2, 156, 0, 152, 48, 134, 48]); envGlass(143, 25, 13, 20, RU[0]); for (let i = 0; i < 5; i++) { const a = -2.9 + i * 0.52; blob(RU[3], 142 + Math.cos(a) * 113, 118 + Math.sin(a) * 113, 5 + r() * 4, 2.5 + r() * 2, a + 1.57); } } },
  column: { w: 96, h: 600, draw() { shaftOf(48, 58, 424, 46); crownOf(48, 40, 46); envPoly(RU[2], [16, 34, 22, 14, 50, 6, 62, 18, 80, 16, 84, 34]); envPoly(RU[0], [62, 18, 80, 16, 84, 34, 78, 34, 74, 21]); footOf(48, 440, 46); } },
  stump: { w: 150, h: 330, draw() { shaftOf(52, 46, 154, 44, true); footOf(52, 170, 44); ctx.save(); ctx.translate(112, 152); ctx.rotate(0.16); blob(RU[2], 0, 0, 30, 21); box(RU[2], -30, -21, 34, 42); blob(RU[1], 4, 0, 23, 20); blob(RU[3], 5, 1, 15, 13); blob(RU[1], 6, 2, 9, 7.5); ctx.restore(); box(RU[2], 74, 168, 76, 160); } },
  ring: { w: 250, h: 460, draw() {   // an old instrument for telling the hours: two great hoops on a stand, one of them cracked
      const hoop = (rx, ry, a, w, a0, a1) => { for (const [c, d, lw] of [[RU[3], 0, w], [RU[2], 0.6, w * 0.74], [RU[0], 1.6, w * 0.20]]) { ctx.strokeStyle = c; ctx.lineWidth = lw; ctx.lineCap = 'butt'; ctx.beginPath(); ctx.ellipse(125 + d, 118 - d, rx, ry, a, a0, a1); ctx.stroke(); } ctx.lineCap = 'round'; }; hoop(96, 36, -0.62, 8, 0, TAU); envPoly(RU[2], [36, 176, 210, 56, 214, 62, 42, 181]); envPoly(RU[0], [205, 52, 230, 42, 214, 64]); hoop(104, 104, 0, 13, -1.0, 4.9);
      for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; if (a > 4.85 && a < 5.35) continue; ctx.save(); ctx.translate(125 + Math.cos(a) * 104, 118 + Math.sin(a) * 104); ctx.rotate(a); box(RU[1], -9, -2.6, 18, 5.2); ctx.restore(); } blob(RU[2], 125, 118, 13, 13); blob(RU[0], 128, 114, 7, 8, 0.4);
      envPoly(RU[2], [104, 226, 146, 226, 158, 300, 92, 300]); envPoly(RU[1], [128, 226, 146, 226, 158, 300, 138, 300]); box(RU[2], 80, 284, 90, 170); box(RU[0], 80, 284, 90, 2.6); box(RU[2], 62, 300, 126, 160); box(RU[1], 62, 300, 126, 2.4); } },
  drape: { w: 46, h: 190, draw() { ctx.fillStyle = '#5a3a70'; ctx.beginPath(); ctx.moveTo(2, 0); ctx.lineTo(44, 0); ctx.quadraticCurveTo(40, 80, 43, 150); ctx.lineTo(36, 172); ctx.lineTo(31, 150); ctx.lineTo(24, 188); ctx.lineTo(17, 154); ctx.lineTo(10, 176); ctx.quadraticCurveTo(6, 80, 2, 0); ctx.fill(); ctx.save(); ctx.clip(); for (const [x, w, c] of [[4, 8, '#3d2654'], [18, 7, '#432a5c'], [33, 6, '#3d2654'], [12, 4, '#8a5f9e'], [26, 4, '#8a5f9e'], [40, 3, '#b48ac4']]) { ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(x, 0); ctx.quadraticCurveTo(x - 3, 90, x + 1, 190); ctx.lineTo(x + w, 190); ctx.quadraticCurveTo(x + w - 2, 90, x + w * 0.7, 0); ctx.fill(); } envGlass(23, 74, 16, 24, '#b48ac4'); ctx.restore(); box('#7a6038', 0, -1, 46, 4.5); } },
};
function wallDress() {   // over the painter's wall: half columns, carpets hung over the parapet for the games, wear. One repeat, 360 x 400
  const r = envRng(5150), C = ['#c56f7c', '#a85c78', '#7a4060', '#5c3050', '#43223f'], g = ctx.createLinearGradient(0, 16, 0, 200); g.addColorStop(0, 'rgba(255,214,190,.20)'); g.addColorStop(0.34, 'rgba(255,214,190,0)'); g.addColorStop(0.5, 'rgba(40,16,50,.10)'); g.addColorStop(1, 'rgba(40,16,50,.34)'); ctx.fillStyle = g; CanvasRenderingContext2D.prototype.fillRect.call(ctx, 0, 21, 360, 80);
  for (const x of [0, 90, 180, 270, 360]) { box(C[3], x - 10, 24, 20, 56); box(C[2], x - 7.5, 24, 15, 56); box(C[1], x - 1.5, 24, 7, 56); box(C[0], x + 3, 24, 2.2, 56); box(C[4], x - 10, 24, 2.5, 56); box(C[1], x - 11.5, 22, 23, 6); box(C[0], x - 11.5, 22, 23, 1.8); box(C[1], x - 11.5, 74, 23, 6); box(C[0], x - 11.5, 74, 23, 1.6); envGlass(x + 0.5, 34, 7, 9, C[3]); }
  for (const [x, w, h, a, b] of [[24, 30, 62, '#8a3c5c', '#e0a86a'], [204, 24, 50, '#4c3a78', '#b99ad8'], [292, 34, 70, '#7a4a30', '#f0c890']]) { ctx.save(); envPoly(a, [x, 17, x + w, 17, x + w - 1, 17 + h, x + w * 0.5, 17 + h + 7, x + 1, 17 + h]); ctx.clip(); box('rgba(20,8,30,.34)', x, 17, w * 0.24, h + 8); box('rgba(255,230,210,.14)', x + w * 0.62, 17, w * 0.16, h + 8); box(b, x + 2.5, 17, 1.3, h); box(b, x + w - 3.8, 17, 1.3, h); for (let y = 24; y < 17 + h - 6; y += 13) { envGlass(x + w / 2, y + 5, w * 0.34, 9, b); box(b, x + 5, y + 11.4, w - 10, 1); } ctx.restore(); for (let k = 1; k < w; k += 3.4) { ctx.strokeStyle = b; ctx.lineWidth = 0.9; const e = 17 + h + 7 * (1 - Math.abs(k / w - 0.5) * 2); ctx.beginPath(); ctx.moveTo(x + k, e - 1); ctx.lineTo(x + k + 0.4, e + 4); ctx.stroke(); } }
  for (let i = 0; i < 16; i++) { const x = r() * 350, y = 26 + r() * 130, w = 12 + r() * 20; if (r() < 0.55) { envPoly('rgba(30,12,40,.42)', [x, y, x + w * 0.7, y - 1, x + w, y + 5, x + w * 0.8, y + 10, x + w * 0.3, y + 9]); box('rgba(255,220,200,.16)', x + 2, y + 10, w * 0.7, 1.2); } else { ctx.strokeStyle = 'rgba(30,12,40,.5)'; ctx.lineWidth = 1.1; ctx.beginPath(); ctx.moveTo(x, y); let a = x, b = y; for (let k = 0; k < 4; k++) { a += (r() - 0.45) * 12; b += 5 + r() * 8; ctx.lineTo(a, b); } ctx.stroke(); } }
  for (const [cx, side] of [[18, 1], [162, -1], [198, 1], [342, -1]]) { ctx.save(); ctx.globalAlpha = 0.8; ctx.strokeStyle = C[2]; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(cx + side * 4, 124, 13, 0, TAU); ctx.stroke(); ctx.lineWidth = 0.9; ctx.strokeStyle = C[0]; ctx.beginPath(); ctx.arc(cx + side * 4 + 0.7, 123.4, 13, -1.6, 0.4); ctx.stroke(); envGlass(cx + side * 4, 124, 11, 15, C[2]); ctx.restore(); }   // roundels in the corners between the arches
}
// what of each picture is worth painting: a colonnade is mostly air
const CUTS = { arch: [[0, 0, 292, 137], [12, 134, 80, 331], [204, 134, 272, 331], [12, 328, 292, 520]], column: [[0, 0, 96, 65], [22, 62, 74, 411], [8, 408, 88, 600]], ring: [[4, 4, 246, 225], [60, 222, 190, 460]] };   // they overlap a little, so that no seam shows
const DEEP = 0.62, STANDS = [['column', 22], ['arch', 168], ['stump', 352], ['ring', 604], ['column', 446], ['stump', 826], ['arch', 1010], ['column', 1190]], HANG = [[166, 118], [1008, 118]];   // where the ruins stand
function hung(p) {   // what a tier has left hanging below it: broken masonry, thickest at the wall it grows from. Nothing where a rope comes through, and never lower than a jumping head
  const r = envRng(700 + p.i * 31), w = p.w, att = wallOf(p), free = x => { for (const q of ROPES) if (q.top === p && Math.abs(q.x - p.x - x) < 26) return 0; return 1; }, deep = x => { const u = att < 0 ? x / w : att > 0 ? 1 - x / w : Math.abs(x / w - 0.5) * 2; return p.start ? 40 + 17 * Math.pow(1 - u, 1.4) : 39 + 44 * Math.pow(1 - u, 1.25) * (0.86 + 0.14 * Math.sin(x * 0.045 + p.i)); };
  const top = [], bot = []; for (let x = p.start ? 16 : att < 0 ? 0 : 16; x <= (p.start ? w - 16 : att > 0 ? w : w - 16); x += 4) top.push(x); let y = 0, hold = 0; for (const x of top) { if (--hold < 0) { hold = 2 + r() * 6; y = (r() - 0.35) * 14; } y += (r() - 0.5) * 2.6; bot.push(free(x) ? Math.min(86, deep(x) + y * (p.start ? 0.5 : 1)) : 34); }
  const line = d => { ctx.beginPath(); ctx.moveTo(top[0], 30); top.forEach((x, i) => ctx.lineTo(x + (i % 3) * 0.8, Math.max(33, bot[i] - d))); ctx.lineTo(top[top.length - 1], 30); ctx.closePath(); };
  line(0); ctx.fillStyle = '#5a4050'; ctx.fill(); ctx.save(); ctx.clip(); for (let yy = 44, n = 0; yy < 90; yy += 12, n++) { box('rgba(20,10,24,.5)', 0, yy, w, 1.8); box('rgba(230,190,210,.10)', 0, yy + 1.8, w, 1.2); for (let x = (n % 2) * 17 + r() * 8; x < w; x += 30 + r() * 12) box('rgba(20,10,24,.45)', x, yy - 12, 1.6, 12); } box('rgba(20,8,26,.45)', 0, 30, w, 9); ctx.restore();
  ctx.strokeStyle = '#8a6a80'; ctx.lineWidth = 1.3; ctx.beginPath(); top.forEach((x, i) => { if (i && bot[i] > 36 && bot[i] < bot[i - 1] - 3) { ctx.moveTo(x - 4, bot[i - 1] - 1); ctx.lineTo(x, bot[i] - 0.8); } }); ctx.stroke();
  for (let k = 0; k < (p.start ? 2 : 4); k++) { const x = 40 + r() * (w - 80); if (!free(x)) continue; const y0 = deep(x) - 4, l = 8 + r() * 12; ctx.strokeStyle = '#4a3444'; ctx.lineWidth = 1.7; ctx.beginPath(); ctx.moveTo(x, y0); ctx.quadraticCurveTo(x + 3, y0 + l * 0.6, x - 1 + r() * 4, Math.min(96, y0 + l)); ctx.stroke(); }
}
const LANTERN = [0.27, 0.73];
function solid(name, program, w, h, fmt, n, set, wrap) { const t = target(w, h, fmt, n); into(t); gl.disable(gl.BLEND); gl.bindVertexArray(quadV); if (!prog[program]) mk(program, SKY_VS, { orbBake: ORB_BAKE, monBake: MON_BAKE, duneBake: DUNE_BAKE }[program]); const u = use(program); if (u.uCss) gl.uniform2f(u.uCss, 1, 1); set(u); tri(); return finish(name, t, {}, wrap); }   // these programs are only needed here, so they are compiled here, one beat of the title screen each
/* A game whose camera zooms has SCALE = BASE * ZOOM, moving all the time, and CAM.near / CAM.far as its ends. Pictures are then painted once, for the closest view (near), the backdrop keeps the screen's own scale (base), and
   nothing is painted anew because the camera breathes. Where there is no BASE the three are one and the same: SCALE */
const VIEW = { zooms: false, base: 1, near: 1, far: 1 }, base = () => VIEW.base, near = () => VIEW.near, wide = () => VIEW.far, zooms = () => VIEW.zooms, look = () => { const z = VIEW.zooms = typeof BASE === 'number', c = z && typeof CAM === 'object' ? CAM : null, b = VIEW.base = z ? BASE : SCALE; VIEW.near = c && c.near ? b * c.near : b; VIEW.far = c && c.far ? b * c.far : b; };   // look(): once a picture
let SEEN = [0, 0, 0, 0], MAP = null, baseH = 0; const BEHIND = [], BEFORE = [], RUINED = [];   // SEEN: the part of the world the camera can show. MAP: the light of the fires that never move, over all of it
const STONE = { r: 0.085, g: 0.064, b: 0.125, sat: 0.55, rim: 0.9, recv: 1.7 }, BR = { r: 0.24, g: 0.18, b: 0.22, sat: 0.8, rim: 1.3 }, PROP = { r: 0.80, g: 0.66, b: 0.80, sat: 0.7, rim: 1.0, noao: 1, glow: 0.62, recv: 1.0 };   // the plane you walk on is the dark one: its lip carries the light
const FAR = { recv: 0, moon: 0.4, arena: 0, rim: 0.15, noao: 1 };
const deviceDpr = () => Math.min(window.devicePixelRatio || 1, 2.5);
function basis() { look(); if (!baseH || Math.abs(H - baseH) > 170) baseH = H; return [W, baseH, deviceDpr(), near(), LAND.k].join('x'); }   // Safari's address bar comes and goes: that is not a new screen
function stillMap() {
  const m = SEEN, w = m[2] - m[0], h = m[3] - m[1], t = target(w * 0.36, h * 0.36, 'hdr', 2); t.uv = [-m[0] / w, 1 + m[1] / h, 1 / w, -1 / h]; into(t); gl.disable(gl.BLEND); gl.bindVertexArray(quadV);
  let u = use('occ'); const see = () => { gl.uniform2f(u.uCss, w, h); gl.uniform4f(u.uCam, m[0] + w / 2, m[1] + h / 2, 1, 0); gl.uniform4fv(u.uSlab, slabs); }; see(); gl.uniform3fv(u.uMoonDir, D0.dir); tri();
  ln = 0; stillLights(); u = use('still'); see(); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); send(litB, ln); gl.bindVertexArray(litB.v); from(litB, 0); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, ln); gl.disable(gl.BLEND); gl.deleteFramebuffer(t.f); return t;
}
const build = () => { warming = null; for (const _ of building()); }; let warming = null;
L.warm = () => {   // the first time, on the title screen: a few milliseconds of it on every beat, so that the title comes up smoothly on a phone that needs half a second for all of it; in one go if a round is already on (a lost context come back, a very quick thumb): play is never blank. True when there is something to show
  if (!L.ok || !L.on || key && !warming) return true; const t0 = performance.now(); if (!warming || key !== basis()) warming = building(); try { do if (warming.next().done) { warming = null; return true; } while (G.mode === 'play' && !G.paused || performance.now() - t0 < 6); } catch (e) { warming = null; key = ''; return true; } return false;   // on an error the ordinary road is taken, which knows how to fall back
};
function* building() {   // once per screen size
  if (TH !== themeNow()) parseLook(); era++; JOBS.length = 0; for (const k in SPOT) delete SPOT[k]; stoneNow(); SPRINGS.clear(); LIVE.near = null; delete HOOKS.lamps; delete HOOKS.chains;
  const t0 = performance.now(), hb = (key = basis(), baseH), dd = deviceDpr(), k2 = Math.min(dd, PHONE ? 1.75 : 2), ws = base() / 0.72; let sent = L.stats.sent || 0;
  for (const n in tex) for (const q of ['lit', 'dyn', 'alb']) if (tex[n][q]) gl.deleteTexture(tex[n][q]); if (MAP) MAP.t.forEach(x => gl.deleteTexture(x)); tex = {}; L.stats.texMB = 0;
  { const cam = zooms() && typeof CAM === 'object' ? CAM : {}, z = cam.least ? BASE * cam.least : wide(), past = cam.past ? cam.past() : [0, 0], vw = W / z / 2, vh = Math.max(H, hb) / z / 2 + 60, m = 16, cx = 2 * vw < WW ? [-past[0], WW + past[1]] : [Math.min(WW / 2 - vw, -past[0]), Math.max(WW / 2 + vw, WW + past[1])]; /* the game (sync-light.mjs): its title looks from farther than any round, and its camera goes past the arena wall */ SEEN = [cx[0] - m, Math.min(VIEW_TOP, 745 - vh) - m, cx[1] + m, Math.min(GROUND + 320, Math.max(VIEW_BOTTOM, 745 + vh) + m)]; }
  const k = Math.min(base() * k2 * Math.min(near() / base(), PHONE ? 1.12 : dd > 1.5 ? 1 : 1.35), (gl.getParameter(gl.MAX_TEXTURE_SIZE) - 64) / (SEEN[2] - SEEN[0]));   // no picture wider than the chip can hold; and under a zooming camera a little less than one to one at its closest: memory goes with the square of it
  { const c = document.createElement('canvas'); c.width = c.height = 1; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 1, 1); tex.black = { lit: upload(c, false) }; }
  {
    MAP = stillMap(); let s; yield;
    solid('orb', 'orbBake', Math.min(256, 92 * k2), Math.min(256, 92 * k2), 'ldr', 1, () => {}); yield;
    const mh = clamp(hb * 0.33, 110, 360), mw = mh * 0.52; L.mon = [mw, mh]; solid('mon', 'monBake', mw * k2, mh * k2, 'ldr', 2, u => gl.uniform1f(u.uAsp, mw / mh)); yield;
    const dl = Math.round(720 * ws), dh = Math.round(hb * 0.16 + 130); L.dune = [dl, dh]; DUNES.forEach((d, i) => solid('dune' + i, 'duneBake', dl * Math.min(k2, 1.5), dh * Math.min(k2, 1.5), 'srgb', 1, u => { gl.uniform2f(u.uSize, dl, dh); gl.uniform4f(u.uD, d[3] * ws, 1.3 + i * 4.7, 6 + i, d[6] * ws); gl.uniform3fv(u.uLitC, mulc(lin('#c79ae0'), 0.62)); gl.uniform3fv(u.uDimC, mulc(lin('#4c3088'), 0.62)); }, gl.REPEAT)); yield;
    const cw = L.city = [Math.round(620 * ws), Math.round(74 * ws)]; s = bake(cw[0], cw[1], Math.min(k2, 1.75), 0, () => TH.city(cw[0], cw[1]), { tile: true }); far('city', s, tone('city', { ...FAR, moon: 0.55, sat: 0.6, r: 0.55, g: 0.42, b: 0.85, relief: 0.4, glow: 1.6 }), 1, true); drop(s); yield;
    s = bake(360, 120, Math.min(k2 * ws, 2), 0, () => { for (let i = 0; i < 3; i++) { ctx.save(); ctx.translate(0, i * 40 + 3); ctx.beginPath(); ctx.rect(0, -3, 360, 37); ctx.clip(); crowdArt(i, 360); ctx.restore(); } }, { tile: true, noEm: true }); far('crowd', s, { ...FAR, moon: 0.7, sat: 0.6, r: 0.36, g: 0.26, b: 0.55, relief: 0.5, rim: 1.3 }, 1, true); drop(s); yield;   // three benches on one sheet
    s = bake(360, 400, Math.min(k2 * ws, 3), 1, () => TH.wall(), { tile: true, hole: '#643759', seed: 40 }); yield;
    far('wallF', s, tone('wallF', { ...FAR, sat: 0.2, r: 0.30, g: 0.21, b: 0.48, rim: 0.5, relief: 0.6, glow: 0.26 }), 0.6, true); far('wall', s, tone('wall', { ...FAR, moon: 0.36, sat: 0.24, r: 0.36, g: 0.27, b: 0.55, rim: 1.1, relief: 0.8, glow: 0.42 }), 1, true); drop(s); yield;
    { const o = { recv: 0, moon: 0, arena: 0, noao: 1, sat: 1, emis: 0.5, rim: 0, relief: 0 }; s = bake(760, 450, k2 * 0.42, 0, () => { ctx.save(); ctx.beginPath(); CanvasRenderingContext2D.prototype.rect.call(ctx, 0, 0, 760, 192); ctx.clip(); foreground(); ctx.restore(); ctx.save(); ctx.translate(20, 198); curtainArt(); ctx.restore(); }, { tile: true, keepInk: true, noEm: true }); far('fore', s, o, 1, true); drop(s); yield; }   // one sheet: the foreground above, the frond of the corners below
    s = bake(64, 74, k2 * ws, 0, () => { for (const b of [0, 1]) { ctx.save(); ctx.translate(4 + b * 32, 0); TH.banner(b); ctx.restore(); } }); far('bans', s, tone('bans', { ...FAR, sat: 0.35, r: 0.62, g: 0.42, b: 0.7, rim: 0.6 })); drop(s); yield;
    // the arena itself, each piece lit where it stands
    piece('floor', -560, GROUND - 4, WW + 1120, 324, k, 2, () => { ctx.translate(560, 4); envDrawFloor(-560, WW + 1120, 320); }, { noEm: true }, { r: 1.02, g: 0.84, b: 0.88, sat: 0.70, rim: 0.8, relief: 1.0, recv: 1.5, lip: GROUND });
    [1, -1].forEach((d, i) => piece('pil' + i, (i ? WW : -80) - 22, 56, 124, GROUND - 48, k, 1, () => { ctx.translate(22, 4); envDrawPillar(d); }, { seed: 90 + i * 50 }, tone('stone', { ...STONE, rim: 0.7, noao: 1, r: 0.09, g: 0.07, b: 0.135 })));
    for (const p of P) if (!p.ground) piece('tier' + p.i, p.x - 26, p.y - 14, p.w + 52, 118, k, 1, () => { ctx.translate(26, 14); hung(p); envDrawTier(p); if (TH.tier) TH.tier(p); if (p.start) for (const f of LANTERN) { ctx.globalCompositeOperation = 'destination-out'; CanvasRenderingContext2D.prototype.fillRect.call(ctx, p.w * f - 11, 45, 22, 34); ctx.globalCompositeOperation = 'source-over'; } }, { seed: p.i * 97, em: !!TH.tier }, tone('stone', { ...STONE, noao: 1, lip: p.y }));
    const dk = DECK; piece('chain', dk.x + 5.5, dk.y - 490, 12, 480, k, 0, () => envDrawChain(480), { noEm: true }, BR);
    small(k); yield* assemble();
  }
  // jewels: sixteen turns of one stone
  const jewels = () => { const kj = Math.min(near() * Math.min(dd, 2.2) * 1.12, 2.3), c = document.createElement('canvas'), n = Math.ceil(34 * kj); c.width = n * 16; c.height = n; const x = c.getContext('2d'), main = ctx; ctx = x; try { for (let i = 0; i < 16; i++) { x.setTransform(kj, 0, 0, kj, (i + 0.5) * n, n / 2); fxJewel(0, 0, 9.5, L.castGL ? fxJEWEL : ['#ffc0e2', '#ff58aa', '#cf3288'], i / 16 * Math.PI, -1); } } finally { ctx = main; }
    if (!L.castGL) { const r = document.createElement('canvas'), q = r.getContext('2d'), d = Math.max(1, Math.round(1.1 * kj / near())); r.width = c.width; r.height = n; q.drawImage(c, 0, 0); q.globalCompositeOperation = 'source-in'; q.fillStyle = '#ffd6ea'; q.fillRect(0, 0, r.width, n); x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'destination-over'; for (const [u, v] of [[d, -d], [d, 0], [0, -d]]) x.drawImage(r, u, v); x.globalCompositeOperation = 'source-over'; }   // their rim of light is painted once, here
    GEMS.cv = c; GEMS.n = n; GEMS.u = n / kj; if (L.castGL) { const s = { alb: upload(c, true), w: c.width, h: n, mode: 1, px: kj, uw: c.width / kj, uh: n / kj }, t = target(s.w, n, 'srgb', 1); expose(s, { arena: 0, recv: 0, emis: 1.0, sat: 1.05, rim: 0.3, glow: 0.7, noao: 1 }, 0, 0, s.uw, s.uh, t, 0, 0, s.w, n); drop(s); finish('gems', t, {}); } }; jewels(); L.regear = () => { HOOP.k = 0; inkKey = 0; if (!L.castGL) jewels(); };   // regear: the painted gear came in after this
  if (L.castGL) {   // the cast on a sheet: only where a canvas reaches the GPU in no time
    cast.k = Math.min(near() * Math.min(DPR, 2.2) * 1.12, 2.3); cast.H = cast.k > 1.75 ? 1536 : 1024; cast.cv.width = 2048; cast.cv.height = cast.H; cast.used = cast.prev = 0; tex.cast = { alb: emptyTex(2048, cast.H, true), w: 2048, h: cast.H, mode: 1 };
    under.k = Math.min(DPR, 1.5); under.cv.width = Math.round(W * under.k); under.cv.height = Math.round(H * under.k); tex.under = { alb: emptyTex(under.cv.width, under.cv.height, false), w: under.cv.width, h: under.cv.height, mode: 2 };
  }
  L.stats.buildMs = Math.round(performance.now() - t0); L.stats.built = (L.stats.sent || 0) - sent; skyAt = -9; if (L.settle) L.settle();
}
function small(k) {   // ropes, pennants, props and gates: a few pictures, every copy of them lit at its own place
  BEHIND.length = BEFORE.length = RUINED.length = 0; const add = (kind, x, y, w, h, o, back, more) => JOBS.push({ kind, x, y, w, h, o, back, cw: Math.ceil(w * k), ch: Math.ceil(h * k), art: art[kind], ...more });
  const art = { rope: () => bake(20, 178, k, 0, () => envDrawRope(172), { noEm: true }), pen0: () => bake(20, 26, k * 1.2, 0, () => pennant(0), { noEm: true }), pen1: () => bake(20, 26, k * 1.2, 0, () => pennant(1), { noEm: true }), gate: () => bake(72, 100, k, 0, () => { ctx.translate(36, 90); envDrawGate(); }) };
  for (const q of ['cactus', 'pot', 'lamp', 'rubble']) art[q] = () => bake(60, 70, k * 1.2, q === 'rubble' ? 1 : 0, () => { ctx.translate(30, 63); envDrawPropArt(q); });
  for (const n in TH.ruins) { const q = TH.ruins[n]; art['ru_' + n] = () => bake(q.w, q.h, k * 0.8, n === 'ring' ? 0 : 1, () => q.draw(), { noEm: true, seed: q.w }); }
  const ruin = (n, x, y, more) => { const q = TH.ruins[n]; JOBS.push({ kind: 'ru_' + n, x: x - q.w / 2, y, w: q.w, h: q.h, back: 2, more, ...{ more: { ...more, cuts: TH.cuts[n] && TH.cuts[n].map(([a, b, c, d]) => [a / q.w, b / q.h, c / q.w, d / q.h]) } }, o: n === 'drape' ? { recv: 0, arena: 0, moon: 0.5, noao: 1, sat: 0.7, rim: 1.2, r: 0.16, g: 0.10, b: 0.22 } : { recv: 0, arena: 0, moon: 0.62, noao: 1, sat: 0.5, rim: 1.5, r: 0.115, g: 0.082, b: 0.19 }, cw: Math.ceil(q.w * k * 0.8), ch: Math.ceil(q.h * k * 0.8), art: art['ru_' + n] }); };
  for (const [n, x, y] of TH.hang) if (typeof n === 'string') ruin(n, x, y, { s: spring('drape', x, y + 280), gale: 1.5 }); else ruin('drape', n, x + 640 + 110, { s: spring('drape', n, x + 930), gale: 5, ripple: 1 }); for (const [n, x] of TH.stands) ruin(n, x, GROUND - TH.ruins[n].h + 160);
  art.lantern = () => bake(24, 44, k * 1.2, 0, () => { ctx.translate(12 - DECK.w * LANTERN[0], -36); ctx.beginPath(); ctx.rect(DECK.w * LANTERN[0] - 12, 45, 24, 36); ctx.clip(); envDrawTier(DECK); }); for (const f of LANTERN) add('lantern', DECK.x + DECK.w * f - 12, DECK.y + 36, 24, 44, { ...STONE, noao: 1 }, 0, { more: { s: spring('lantern', DECK.x + DECK.w * f, DECK.y + 66), gale: 0.9 } });
  for (const n in LEG) art['leg_' + n] = () => bake(LEG[n][0], LEG[n][1], k, n === 'chain' ? 0 : 1, () => envDrawLeg(n), { noEm: true, seed: 31 }); for (const q of legsNow()) { const [w, h] = LEG[q[0]], [x, y] = legAt(q); add('leg_' + q[0], x, y, w, h, q[0] === 'chain' ? BR : tone('leg', tone('stone', { ...STONE, noao: 1 })), 1); }   // behind the ropes and the slabs, in the arena's own batch
  for (const r of ROPES) add('rope', r.x - 10, r.y1, 20, 178, { ...BR, noao: 1, sat: 0.6, r: 0.28, g: 0.21, b: 0.26 }, 1, { more: { s: spring('rope', r.x, r.y1 + 172), gale: 1.1 } });
  for (const p of P) { if (p.ground || p.start) continue; const att = wallOf(p); for (let x = p.x + 62, i = 0; x < p.x + p.w - 40; x += 118, i++) { const lx = x - p.x; if ((att < 0 && lx < 100) || (att > 0 && lx > p.w - 100) || ROPES.some(r => r.top === p && Math.abs(r.x - x) < 18)) continue; add('pen' + ((i + p.i) % 2 === 0 ? 1 : 0), x - 10, p.y + 33, 20, 26, { ...STONE, noao: 1 }, 1, { more: { s: spring('pen', x, p.y + 58), gale: 2.6 } }); } }
  for (const p of PROPS) add(p.kind, p.x - 30 * p.s, p.y - 63 * p.s, 60 * p.s, 70 * p.s, PROP, 0, LOOSE[p.kind] ? { more: { s: spring(p.kind, p.x, p.y - 40 * p.s), foot: 1, gale: p.kind === 'cactus' ? 0.5 : 0 } } : null); for (const g of GATES) add('gate', g.x - 36, g.y - 90, 72, 100, { sat: 0.8, rim: 1.3, noao: 1, glow: 0.35, r: 0.8, g: 0.92, b: 1.4 }, 0);
}
const scaleNow = () => { const T = TIERS[L.tier]; return L.q ? Math.min(deviceDpr(), 2) * L.q : Math.min(deviceDpr(), T.den, Math.sqrt(T.mp * 1e6 / (W * H))); };
function targets() {   // render targets of the current tier. Nothing else changes with the tier, so a change never costs more than this
  for (const n in rt) { gl.deleteFramebuffer(rt[n].f); rt[n].t.forEach(t => gl.deleteTexture(t)); } rt = {}; const m0 = L.stats.texMB, s = scaleNow(), T = TIERS[L.tier]; L.stats.texMB = 0; rkey = rtKey();
  glc.width = RW = Math.round(W * s); glc.height = RH = Math.round(H * s); rt.lit = target(RW / 8, RH / 8, 'hdr', L.castGL ? 3 : 2); rt.sky = target(RW / 4, RH / 4, 'hdr', 1); rt.scene = target(RW, RH, L.castGL ? 'hdr' : SCN, 1); rt.back = target(RW * T.back, RH * T.back, SCN, 1); for (let i = 0; i < T.blooms; i++) rt['b' + i] = target(RW >> (i + 2), RH >> (i + 2), SCN, 1);
  L.stats.rtMB = L.stats.texMB; L.stats.texMB = m0; L.stats.px = [RW, RH]; skyAt = BACK.at = -9;
}
const rtKey = () => [W, H, L.tier, L.q, L.castGL ? 1 : 0].join('/');
function emptyTex(w, h, mips) {
  const t = gl.createTexture(); bindT(0, t); gl.texStorage2D(gl.TEXTURE_2D, mips ? 5 : 1, gl.RGBA8, w, h); par(gl.LINEAR, gl.CLAMP_TO_EDGE, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); L.stats.texMB += w * h * 4 * (mips ? 1.33 : 1) / 1048576; return t;
}

/* ---------- one frame is written down first, then played back ----------
   Three instance buffers are sent once each, however many programs the picture goes through */
const over = () => gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);   // paint over; scenery and effects clear the cast mark
const LIST = Array.from({ length: 160 }, () => ({ p: '', t: null, at: 0, n: 0, add: false, bend: false })); let cn = 0;
function note(p, t, at, add) {   // a new entry, or one more of the same kind. Light only adds, so in a row of lights it does not matter who is first: a glow may join the glows before the flames before it
  const c = cn > cut && LIST[cn - 1]; if (c && c.p === p && c.t === t) { c.n++; c.add = c.add && add; return; } if (add && c && c.add && cn - 1 > cut) { const b = LIST[cn - 2]; if (b.p === p && b.t === t) { b.n++; return; } }
  if (cn >= 160) return; const q = LIST[cn++]; q.p = p; q.t = t; q.at = at; q.n = 1; q.add = !!add; q.bend = false;
}
function pic(p, t, x, y, w, h, a, b, c, d, sway, e, f, g, u0, v0, u1, v1) {   // screen px
  if (pn >= 500 || !t && p !== 'fog' && p !== 'shaft' || x > W || y > H || x + w < 0 || y + h < 0) return; const i = pn * PF, A = plaA; A[i] = x; A[i + 1] = y; A[i + 2] = w; A[i + 3] = h; A[i + 4] = u0 || 0; A[i + 5] = v0 || 0; A[i + 6] = u1 === undefined ? 1 : u1; A[i + 7] = v1 === undefined ? 1 : v1; A[i + 8] = a; A[i + 9] = b; A[i + 10] = c; A[i + 11] = d; A[i + 12] = sway; A[i + 13] = e; A[i + 14] = f; A[i + 15] = g; note(p, t, pn++); if (p === 'far' && (sway || d) || p === 'near' && (sway || c || d)) LIST[cn - 1].bend = true;
}
const ONE = [1, 1, 1]; let HUE = ONE;   // the tint of the hour on whatever is laid down next with back()
const back = (t, x, y, w, h, fog, recv, sway, u0, v0, u1, v1, a) => pic('far', t, x, y, w, h, a === undefined ? 1 : a, fog, recv || 0, sway ? sway * 0.35 : 0, sway || 0, HUE[0], HUE[1], HUE[2], u0, v0, u1, v1);
const stand = (q, dx, sway, dy, belly) => { if (q) pic('near', tex.arena, X(q.x + (dx || 0)), Y(q.y + (dy || 0)), q.w * SCALE, q.h * SCALE, 1, q.foot || 0, belly || 0, q.ripple ? 2.6 * SCALE * D2.windK : q.gale > 2 ? 0.7 * SCALE : 0, sway || 0, 0, 0, 0, q.u0, q.v0, q.u1, q.v1); };
const fogCard = (x, y, w, h, c, a, seed, speed, lit) => pic('fog', null, x, y, w, h, c[0], c[1], c[2], a, 0, seed, speed, lit);
function spr(t, x, y, w, h, o, u0, v0, u1, v1) { if (sn >= 200) return; put24(sn, x, y, w, h, o, u0, v0, u1, v1); note('spr', t, sn++); }
const S_GLOW = 0, S_STAR = 1, S_RING = 2, S_CHIP = 3, S_DUST = 4, S_BEAM = 5, S_ARC = 6, S_FLAME = 7, S_SHADE = 9, S_PANE = 10;
function fxq(x, y, rx, ry, c, a, rot, shape, prm, add) {   // screen px
  const m = Math.max(Math.abs(rx), Math.abs(ry)); if (x + m < 0 || y + m < 0 || x - m > W || y - m > H || a <= 0) return; const noisy = shape === S_DUST || shape === S_ARC || shape === S_FLAME || shape === S_PANE; if (noisy ? fm >= 400 : fn >= 1600) return;
  const A = noisy ? fnA : fxA, k = noisy ? fm++ : fn++, i = k * FF; A[i] = x; A[i + 1] = y; A[i + 2] = rx; A[i + 3] = ry; A[i + 4] = c[0]; A[i + 5] = c[1]; A[i + 6] = c[2]; A[i + 7] = a; A[i + 8] = rot; A[i + 9] = shape; A[i + 10] = prm; A[i + 11] = add; note(noisy ? 'fxn' : 'fx', null, k, add > 0.5);
}
function play(first, end) {   // the picture's list, or a part of it
  let cur = '', B = null; gl.enable(gl.BLEND); over();
  for (let i = first; i < end; i++) {
    const c = LIST[i]; if (c.p !== cur) { cur = c.p; shared(cur); } const b = cur === 'spr' ? sprB : cur === 'fx' ? fxB : cur === 'fxn' ? fnB : plaB; if (b !== B) { B = b; gl.bindVertexArray(b.v); } from(b, c.at);
    if (cur === 'near' || cur === 'mon') { plug(0, c.t.lit); plug(1, c.t.dyn); } else if (cur === 'far' || cur === 'orb') plug(0, c.t.lit);
    else if (cur === 'spr') { const t = c.t, u = prog.spr.u; plug(0, t.alb); gl.uniform1i(u.uMode, t.mode); gl.uniform2f(u.uTexel, 1 / t.w, 1 / t.h); gl.uniform1f(u.uPx, cast.k); if (t.mode === 1) gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, b === plaB && !c.bend ? ROWS : 0, c.bend ? ROWS : 4, c.n); if (cur === 'spr') over(); L.stats.draws++;
  }
  L.stats.sprites = pn + sn; L.stats.fx = fn + fm;
}
let ox = 0, oy = 0; const X = x => ox + x * SCALE, Y = y => oy + y * SCALE;   // world to screen, shake included
const wf = (x, y, rx, ry, c, a, rot, s, prm, add) => fxq(X(x), Y(y), rx * SCALE, ry * SCALE, c, a, rot || 0, s, prm === undefined ? 0 : prm, add === undefined ? 1 : add);
let still = false;   // while the map of the unmoving fires is drawn, nothing is off screen
function light(x, y, h, R, c, k) { if (ln >= 95 || k <= 0.003) return; const hw = W / SCALE / 2 + R, hh = H / SCALE / 2 + R; if (!still && (Math.abs(x - G.cam.x) > hw || Math.abs(y - G.cam.y) > hh)) return; const i = ln++ * LF; litA[i] = x; litA[i + 1] = y; litA[i + 2] = h; litA[i + 3] = R; litA[i + 4] = c[0]; litA[i + 5] = c[1]; litA[i + 6] = c[2]; litA[i + 7] = k; }
const colMemo = new Map(); const glc3 = s => { let v = colMemo.get(s); if (!v) { const c = fxParseCol(s); v = [Math.pow(c.r / 255, 2.2), Math.pow(c.g / 255, 2.2), Math.pow(c.b / 255, 2.2)]; if (colMemo.size > 400) colMemo.clear(); colMemo.set(s, v); } return v; };

/* ---------- the cast on a sheet for the GPU: computers only (L.castGL) ---------- */
const cast = { cv: document.createElement('canvas'), k: 1, x: 0, y: 0, row: 0, used: 0, prev: 1024 }; cast.x2 = cast.cv.getContext('2d');
const under = { cv: document.createElement('canvas'), k: 1, on: false }; under.x2 = under.cv.getContext('2d');
const noop = () => {}, missed = [];   // actors that found no room on the sheet: the overlay paints them, so nobody is ever invisible
function cellOpen() { cast.x = 4; cast.y = 4; cast.row = 0; const c = cast.x2; c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.clearRect(0, 0, 2048, cast.used + 8); cast.used = 0; }
function cell(wx, wy, l, r, t, b, draw) {   // paints one actor; returns where it sits, or null when the sheet is full
  const k = cast.k, w = Math.ceil((l + r) * k), h = Math.ceil((t + b) * k); if (cast.x + w + 12 > 2048) { cast.x = 4; cast.y += cast.row + 12; cast.row = 0; } if (cast.y + h + 4 > cast.H) { missed.push(draw); return null; }
  const c = cast.x2, x = cast.x, y = cast.y; c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.setTransform(k, 0, 0, k, x + (l - wx) * k, y + (t - wy) * k); c.globalAlpha = 1; c.lineJoin = c.lineCap = 'round';
  draw(); c.restore(); cast.x += w + 12; cast.row = Math.max(cast.row, h); cast.used = Math.max(cast.used, y + h);
  return { x: wx - l, y: wy - t, w: w / k, h: h / k, u0: x / 2048, v0: y / cast.H, u1: (x + w) / 2048, v1: (y + h) / cast.H };
}
const bent = (c, m) => { const b = c && struck(m); return b && b.k ? { x: m.x + (c.x - m.x) * b.sx, y: m.y + (c.y - m.y) * b.sy, w: c.w * b.sx, h: c.h * b.sy, u0: c.u0, v0: c.v0, u1: c.u1, v1: c.v1 } : c; };   // FEEL
const put = (c, o) => { if (c) spr(tex.cast, X(c.x), Y(c.y), c.w * SCALE, c.h * SCALE, o, c.u0, c.v0, c.u1, c.v1); };
const REACH = { whip: 176, staff: 92, hammer: 96, hook: 100, rod: 132, fan: 94, bow: 80 };
const CAST = { mon: [], pick: [], bomb: [], fight: [], fly: [], snare: [], shot: [], gemf: [] };
function paintCast() {
  const main = ctx, g0 = glow, s0 = shadow, half = W / SCALE / 2; for (const k in CAST) CAST[k].length = 0;
  cellOpen(); missed.length = 0; ctx = cast.x2; glow = noop; shadow = noop; drawPart = 1;   // light, halos and contact shadows are made on the GPU
  const seen = (x, m) => Math.abs(x - G.cam.x) < half + m;
  try {
    for (const f of G.fighters) { if (!seen(f.x, 110)) continue; const r = (f.swingT > 0 && REACH[f.weapon.id]) || 84; CAST.fight.push({ f, c: cell(f.x, f.y, r, r, f.bomb ? 134 : 124, f.swingT > 0 ? 40 : f.grounded ? 16 : 30, () => drawFighter(f)) }); }
    for (const m of beastCast()) { if (!seen(m.x, 60)) continue; const r = m.r * 1.5 + 26; CAST.mon.push({ m, c: cell(m.x, m.y, ...beastCell(m, r, m.r * 2 + 34, 14), () => drawMonster(m)) }); }   // BEASTS
    for (const b of G.bombs) if (seen(b.x, 50)) CAST.bomb.push({ b, c: cell(b.x, b.y, 48, 48, b.tele > 0 ? 142 : 62, 14, () => bombLit(b)) });
    for (const b of G.flying) CAST.fly.push({ b, c: cell(b.x, b.y, 28, 28, 28, 28, () => bombArt(b.x, b.y, 11.5, 2, b.spin)) });
    for (const s of G.snares) CAST.snare.push({ s, c: cell(s.x, s.y, 54, 54, 22, 22, () => fxDrawSnare(s)) });
    for (const s of G.shots) CAST.shot.push({ s, c: cell(s.x, s.y, 62, 62, 30, 30, () => fxDrawShot(s)) });
    for (const p of G.pickups) if (seen(p.x, 30)) CAST.pick.push(p);
    for (const p of G.parts) if (p.gem && !(p.delay > 0)) CAST.gemf.push({ p, c: cell(p.x, p.y, 38, 38, 38, 38, () => fxDrawFlyGem(p)) });
  } finally { ctx = main; glow = g0; shadow = s0; drawPart = 0; }
  bindT(0, tex.cast.alb); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); const h = Math.min(cast.H, Math.max(cast.used, cast.prev) + 8); cast.prev = cast.used;
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 2048, h, gl.RGBA, gl.UNSIGNED_BYTE, cast.cv); gl.generateMipmap(gl.TEXTURE_2D); L.stats.cast = [2048, h]; L.stats.missed = missed.length;
}
const INKLESS = function () { if (this.strokeStyle !== '#241426') CanvasRenderingContext2D.prototype.stroke.call(this); };
function trails() { ctx.stroke = INKLESS; try { gearDrawUnder(); if (L.castGL) for (const e of G.gateFx) {   // the figure drawn into a gate: only where bloom can swallow it
  const u = (G.clock - e.t) / 0.2; if (!e.out || u >= 1 || u < 0) continue; const g = GATES[e.i], q = 1 - fxOutCubic(u) * 0.85; ctx.save(); ctx.translate(e.x + (g.x - e.x) * u, g.y - GATE.cy); ctx.scale(q, q); ctx.globalAlpha = 0.85 * (1 - u * u); gearShape(0, GATE.cy, e.f.color, '#e3d6ff'); ctx.restore(); } } finally { delete ctx.stroke; } }
function paintUnder() {   // trails, wings and afterimages behind the nomads: the gear painters on their own sheet, only on frames that need it
  const S = gearS; let on = S.fx.some(e => !e.over) || G.gateFx.some(e => e.out && G.clock - e.t < 0.2);
  if (!on) for (const f of G.fighters) { const s = S.mem.get(f); if (f.slam || (s && (s.run > 0.03 || s.gk > 0.03)) || (!f.grounded && (f.shoe.id === 'twin' || (f === G.player && f.shoe.id === 'stomp')))) { on = true; break; } }
  under.on = on; if (!on) return;
  const main = ctx, c = under.x2, k = under.k; c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.clearRect(0, 0, under.cv.width, under.cv.height); c.setTransform(k * SCALE, 0, 0, k * SCALE, ox * k, oy * k);
  ctx = c; try { trails(); } finally { ctx = main; }
  bindT(0, tex.under.alb); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, under.cv);
}

/* ---------- what moves by itself, and what answers ----------
   Everything that hangs or stands loose has a spring: the wind of the hour plays on it, a blast throws it, whoever runs past drags it along. All of this is drawing: it reads the round and
   keeps its own books (nothing is ever written on G or on anybody in it), so the same round ends the same way with or without it. */
const SPRINGS = new Map(), LIVE = { at: -1, seen: new WeakSet(), who: new WeakMap(), gust: [], wall: { a: 0, v: 0 }, duck: 0, cheer: 0, near: null, live: 0, puffs: Array.from({ length: 48 }, () => ({ t: 9, life: 1, x: 0, y: 0, vx: 0, vy: 0, r: 0, k: 0 })), next: 0 };
// w: how fast it swings, z: how soon it is still, lim: how far its free end goes, give: how much a blast moves it, drag: how much a runner does
const LOOSE = { rope: { w: 3.0, z: 0.75, lim: 13, give: 34, drag: 0.30 }, pen: { w: 8.5, z: 1.9, lim: 11, give: 120, drag: 0.9 }, lantern: { w: 4.7, z: 0.50, lim: 13, give: 78, drag: 0.10 }, chain: { w: 9, z: 1.3, lim: 4, give: 34, drag: 0 }, drape: { w: 2.3, z: 0.7, lim: 26, give: 60, drag: 0.5 }, pot: { w: 15, z: 3.4, lim: 3.4, give: 44, drag: 0.10 }, cactus: { w: 9, z: 1.3, lim: 6, give: 58, drag: 0.34 }, lamp: { w: 11, z: 1.5, lim: 3.4, give: 40, drag: 0.10 } };
function spring(kind, x, y) { const k = kind + '|' + Math.round(x) + '|' + Math.round(y); let s = SPRINGS.get(k); if (!s) SPRINGS.set(k, s = { x, y, a: 0, v: 0, ph: x * 0.013 + y * 0.007, o: LOOSE[kind], held: false }); return s; }   // x, y: where its loose end is
const HOOKS = {}, deckLamps = () => HOOKS.lamps || (HOOKS.lamps = LANTERN.map(f => spring('lantern', DECK.x + DECK.w * f, DECK.y + 66))), deckChains = () => HOOKS.chains || (HOOKS.chains = [11, DECK.w - 12].map(x => spring('chain', DECK.x + x, DECK.y - 60)));
const breeze = (s, t) => (Math.sin(t * 1.3 + s.ph) * 0.6 + Math.sin(t * 2.9 + s.ph * 2.3) * 0.4);
function dust(x, y, vx, vy, r, life, k) { const p = LIVE.puffs[LIVE.next = (LIVE.next + 1) % 48]; p.t = 0; p.life = life; p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.r = r; p.k = k; LIVE.live = 0.7; }   // k: 0 a breath of dust, 1 a grain
function gustAt(x, y) { let g = 0; for (const b of LIVE.gust) { const u = b.t / 1.1; if (u < 1) g += Math.sign(x - b.x || 1) * Math.exp(-Math.hypot(x - b.x, y - b.y) / 280) * (1 - u) * (1 - u); } return g; }
function living(t) {
  const S = LIVE, raw = t - S.at, dt = raw > 0 && raw < 0.2 ? raw : 0, plenty = TIERS[L.tier].live; S.at = t; if (raw < 0 || raw > 1.5) { S.gust.length = 0; LIVE.near = null; for (const s of SPRINGS.values()) s.a = s.v = 0; for (const p of S.puffs) p.t = 9; }
  for (const b of S.gust) b.t += dt; while (S.gust.length && S.gust[0].t > 1.1) S.gust.shift();
  for (const p of G.parts) if (p.k === 'burst' && p.r > 60 && !(p.delay > 0) && !S.seen.has(p)) { S.seen.add(p); if (S.gust.length < 6) S.gust.push({ x: p.x, y: p.y, t: 0 }); S.duck = 1; if (!CALM) { for (const s of SPRINGS.values()) s.v += Math.sign(s.x - p.x || 1) * s.o.give * Math.exp(-Math.hypot(s.x - p.x, s.y - p.y) / 230) * 1.6; S.wall.v += Math.sign(G.cam.x - p.x || 1) * 50; } for (const b of FLOCK) startle(b, p.x, t); }
  for (const x of G.texts) if (x.text[0] === '+' && !S.seen.has(x)) { S.seen.add(x); S.cheer = Math.min(1, S.cheer + 0.30 + (parseInt(x.text.slice(1), 10) || 1) * 0.12); }
  const men = G.fighters; for (const f of men) {
    let w = S.who.get(f); if (!w) S.who.set(f, w = { x: f.x, y: f.y, g: true, vy: 0, vx: 0, d: 0 }); const dx = f.x - w.x, there = Math.abs(dx) < 60 && Math.abs(f.y - w.y) < 90 && f.burrowT <= 0; w.vx = dt > 0 && there ? dx / dt : 0; const sand = f.y > GROUND - 2;
    if (there && plenty && Math.abs(f.x - G.cam.x) < W / SCALE / 2 + 20) {
      if (f.grounded && !w.g && w.vy > 240) { const k = Math.min(1.5, w.vy / 520) * (sand ? 1.25 : 0.8); for (const d of [-1, 1]) { dust(f.x + d * 8, f.y - 3, d * 74 * k, -10, 10 * k, 0.55, 0); if (sand || plenty > 1) for (let i = 0; i < (sand ? 4 : 2); i++) dust(f.x + d * 6, f.y - 2, d * (40 + Math.random() * 110) * k, -(60 + Math.random() * 130) * k, 1.5 + Math.random(), 0.5, 1); } }
      if (f.grounded && Math.abs(w.vx) > 60) { w.d += Math.abs(dx); if (w.d > 34) { w.d = 0; const d = Math.sign(dx); dust(f.x - d * 7, f.y - 2, -d * 16, -9, sand ? 8 : 5.5, sand ? 0.55 : 0.40, 0); if (sand) dust(f.x - d * 7, f.y - 2, -d * (30 + Math.random() * 40), -40 - Math.random() * 60, 1.4, 0.36, 1); } } }
    if (!f.grounded) w.vy = f.vy; w.g = !!f.grounded; w.x = f.x; w.y = f.y;
  }
  const n = Math.min(6, Math.ceil(dt * 50)), h = n ? dt / n : 0; if (!S.near || tick % 8 === 0) { const sight = W / SCALE / 2 + 70; S.near = []; for (const s of SPRINGS.values()) if (Math.abs(s.x - G.cam.x) < sight) S.near.push(s); else s.a = s.v = 0; }   // the others are out of sight
  if (h) for (const s of S.near) {
    const o = s.o; let push = 0; s.held = false; if (o.drag) for (let i = 0; i < men.length; i++) { const f = men[i], q = s.x - f.x; if (q > 40 || q < -40) continue; if (f.y >= s.y - 14 && (f.y <= s.y + 130 || o === LOOSE.rope)) push += S.who.get(f).vx * o.drag * (1 - Math.abs(q) / 40) * 7; if (f.onRope && o === LOOSE.rope && q < 6 && q > -6 && f.y > s.y - 190 && f.y < s.y + 40) s.held = true; }
    const k = o.w * o.w, z = s.held ? 7 : 2 * o.z; for (let i = 0; i < n; i++) { s.v += (push - k * s.a - z * s.v) * h; s.a += s.v * h; } const m = s.held ? 1.5 : o.lim; if (s.a > m) { s.a = m; s.v *= -0.2; } else if (s.a < -m) { s.a = -m; s.v *= -0.2; } }
  { const w = S.wall; for (let i = 0; i < n; i++) { w.v += (-26 * w.a - 2.0 * w.v) * h; w.a += w.v * h; } w.a = clamp(w.a, -9, 9); }
  // the people on the wall: down when something blows up, up on their feet when somebody scores, and all of them at the very end
  S.duck = Math.max(0, S.duck - dt * 0.8); S.cheer = Math.max(0, S.cheer - dt * 0.7); const end = clamp((10.5 - timeLeft()) / 1, 0, 1) * (G.mode === 'play' ? 1 : 0); for (let i = 0; i < 3; i++) { const hop = Math.abs(Math.sin(t * (5.2 + i * 0.7) + i * 2)), want = CALM ? 0 : Math.min(1, S.duck * 1.6) * 13 - Math.max(S.cheer, end) * (3 + 6 * hop) * (1 - Math.min(1, S.duck * 1.6)) + Math.sin(t * 0.7 + i * 2.1) * 0.7; CROWD[i] += (want - CROWD[i]) * Math.min(1, dt * 14); }
  if (S.live > 0) S.live -= dt; if (S.live > 0) for (const p of S.puffs) if (p.t < p.life) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; if (p.k) p.vy += 620 * dt; else { p.vx *= 1 - 3.4 * dt; p.vy *= 1 - 2 * dt; } }
  // the fronds in the top corners draw back from whoever is up there
  if (plenty && W > 520 && tick % 3 === 0) { const q = Math.min(1, W / 520) * 1.08; for (let i = 0; i < 2; i++) { const near = (x, y) => { const sx = X(x), sy = Y(y); return sy < 236 * q + 16 && (i ? sx > W - 200 * q : sx < 200 * q) && sy > -20; }; let hide = false; for (const f of men) if (near(f.x, f.y - 90)) hide = true; for (const m of G.monsters) if (near(m.x, m.y - 30)) hide = true; for (const b of G.bombs) if (near(b.x, b.y - 40)) hide = true; for (const b of G.flying) if (near(b.x, b.y)) hide = true; VEILED[i] += ((hide ? 0 : 1) - VEILED[i]) * Math.min(1, dt * 15); } }
}
function breath() { if (LIVE.live > 0) for (const p of LIVE.puffs) if (!p.k && p.t < p.life) { const u = p.t / p.life; wf(p.x, p.y - u * 4, p.r * (0.7 + 1.5 * u) * 1.5, p.r * (0.7 + 1.1 * u), D2.grit, 0.40 * (1 - u) * (1 - u), 0, S_DUST, p.r + p.x * 0.01, 0); } }   // the dust of footsteps and landings
function shed(t) {   // grains, and sand on the wind
  if (LIVE.live > 0) for (const p of LIVE.puffs) if (p.k && p.t < p.life) { const u = p.t / p.life; wf(p.x, p.y, p.r * 1.5, p.r, D2.grit, 1 - u * u, p.t * 9, S_CHIP, 0, 0); }
  const n = [0, 5, 9][TIERS[L.tier].live], k = clamp(D2.windK - 0.6, 0, 1), half = W / SCALE / 2 + 80; if (k > 0) for (let i = 0; i < n; i++) { const sp = 210 + (i * 37 % 90), x = G.cam.x - half + (((i * 173 - t * sp - G.cam.x) % (2 * half)) + 2 * half) % (2 * half), y = GROUND - 3 - (i * 29 % 17) + Math.sin(t * 3 + i) * 2; wf(x, y, 34 + (i * 13 % 26), 1.5, D2.sand, 0.20 * k * (0.6 + 0.4 * Math.sin(t * 2.1 + i * 1.7)), 0.02, S_BEAM, 0, 1); }
}
/* six birds that sit on the ruins, watch, and are gone when something bursts. They come back when it is quiet */
const FLOCK = [[-1, 448, 567], [1, 476, 576], [1, 24, 567], [-1, 1192, 567], [-1, 543, 730], [1, 566, 713]].map(([d, x, y], i) => ({ d, x, y, i, gone: -99, back: -99, to: 0 }));
function startle(b, x, t) { if (t < b.back) return; b.to = Math.sign(b.x - x || 1) * (240 + b.i * 60); b.gone = t + 0.05 + b.i * 0.045; b.back = b.gone + 9 + b.i * 1.3; }
function birds(t, rx, ry) {
  if (!TIERS[L.tier].live) return; for (const b of FLOCK) { if (b.gone > t + 20) b.gone = b.back = -99; const out = (t - b.gone) / 2.6, home = (b.back - t) / 2.4; let x = b.x, y = b.y, fly = 0; if (out >= 0 && t < b.back) { const u = Math.min(1, Math.min(out, home)); if (u >= 1) continue; const e = u * u * (3 - 2 * u); x += b.to * e; y -= 330 * Math.pow(u, 0.8); fly = 1; } else if (Math.abs(x + rx - G.cam.x) > W / SCALE / 2 + 20) continue; else for (const f of G.fighters) if (Math.abs(f.x - x - rx) < 46 && Math.abs(f.y - y - ry) < 70) startle(b, f.x, t);
    x += rx; y += ry; if (Math.abs(x - G.cam.x) > W / SCALE / 2 + 20) continue; const c = fly ? INKY : D2.bird, c2 = D2.beak, dir = fly ? Math.sign(b.to) * (home < out ? -1 : 1) : b.d; if (fly) { const w = 0.30 + Math.sin(t * 19 + b.i * 2) * 0.72; wf(x, y, 9.5, 4.6, c, 1, dir * -0.22, S_SHADE, 0, 0); wf(x + dir * 6.4, y - 1.6, 5, 3.6, c, 1, 0, S_SHADE, 0, 0); for (let s = -1; s < 2; s += 2) { const cw = Math.cos(w), sw = Math.sin(w), o = w - 0.62; wf(x + s * 6 * cw, y - 1 - 6 * sw, 10.5, 5, c, 1.7, -s * w, S_SHADE, 0, 0); wf(x + s * (11 * cw + 6 * Math.cos(o)), y - 1 - 11 * sw - 6 * Math.sin(o), 11, 3.6, c, 1.7, -s * o, S_SHADE, 0, 0); } }   // an arm and a hand to each wing, soft, so they join into one tapering blade
    else { const peck = Math.max(0, Math.sin(t * 0.9 + b.i * 1.9) * 6 - 5) * 0.9, bob = Math.sin(t * 2 + b.i) * 0.3; wf(x, y - 5.5 + bob, 9.5, 7, c, 1, dir * -0.5, S_SHADE, 0, 0); wf(x, y - 5.5 + bob, 6.5, 4.6, c, 1, dir * -0.5, S_SHADE, 0, 0); wf(x + dir * (4.6 + peck), y - 10.6 + peck * 5 + bob, 5, 5, c, 1, 0, S_SHADE, 0, 0); wf(x + dir * (8.4 + peck), y - 10.2 + peck * 6 + bob, 3, 1.5, c2, 1, dir * 0.2, S_BEAM, 0, 0); wf(x - dir * 8, y - 2.4 + bob, 6, 2.6, c2, 1, dir * -0.35, S_BEAM, 0, 0); } }
}

/* ---------- one frame ---------- */
const CALM = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
const SANDY = new Set(['#e8cf9a', '#c99f5f', '#f0cf8f', '#fff0c4', '#d9a964', '#a9744a', '#ffd9b0', '#b98d56', '#5c3050', '#8f596c', ...fxSTONE]);
const trail = [];   // where the player has just been: drawing only
const flick = (t, ph) => Math.sin(t * 60 + ph) * 0.5 + Math.sin(t * 37 + ph * 1.7) * 0.5;
const D0 = {}, D2 = {}, RAW = [];   // D0: the look the scenery is painted under. RAW: the hours, parsed. D2: the look right now, a mix of two neighbours
function parseLook() {
  D0.moon = mulc(lin(LOOK.moon), LOOK.moonK); D0.up = mulc(lin(LOOK.ambUp), LOOK.ambK * 2.2); D0.dn = mulc(lin(LOOK.ambDn), LOOK.ambK * 2.2); const m = LOOK.moonDir, l = Math.hypot(...m); D0.dir = D2.dir = m.map(v => v / l);
  for (const k of ['torch', 'blast', 'lamp', 'jewel', 'fuse', 'teal', 'player', 'halo']) D2[k] = lin(LOOK[k]);
  const own = { pole: 0, haze: 0.23, gate: LOOK.gate, stone: ['#c4a4e6', 0.66], shade: ['#4c2f7c', 0.62], sky: LOOK.sky, glow: [LOOK.moonGlow, LOOK.moonGlowK], shaft: [LOOK.shaft, LOOK.shaftK], dust: ['#7a3f78', 0.62], ramp: ['#0a0618', '#3a1c52', '#a5608e', '#ffe6e0'], keyK: LOOK.key, keep: 0.55, exp: LOOK.exposure, bloom: LOOK.bloom, vig: LOOK.vignette }, rgb = h => scorpionsHex(h).map(v => v / 255);
  putOn(themeNow()); RAW.length = 0; for (const [i, h] of HOURS.entries()) { const q = { ...own, ...h, ...TH.hours[i] }; RAW.push({ sky: q.sky.flatMap(lin), moonGlow: mulc(lin(q.glow[0]), q.glow[1]), key: q.key, far: q.far, shaft: lin(q.shaft[0]), shaftK: [q.shaft[1]], dust: mulc(lin(q.dust[0]), q.dust[1]), air: q.air, sand: lin(q.sand), ramp: q.ramp.flatMap(rgb), rim: scorpionsHex(q.rim), veil: q.veil, tone: q.tone, one: [q.fire, q.star, q.wind, q.keyK, q.exp, q.bloom, q.vig, q.keep, q.pole, q.haze], gate: lin(q.gate), solid: [...lin(q.stone[0]).map(v => v * q.stone[1]), ...lin(q.shade[0]).map(v => v * q.shade[1])] }); }
  D2.step = -1; hour();
}
L.parseLook = parseLook; L.HOURS = HOURS;
const VIVID = ['sky', 'moonGlow', 'key', 'far', 'shaft', 'dust', 'air', 'sand', 'ramp', 'solid'], VIVIDK = 0.92;
function hour() {   // what time is it? The look moves in small steps, and only while one hour turns into the next: between them nothing is sent anywhere
  const p = L.hourLock === undefined ? hourAt(timeLeft()) : L.hourLock, n = Math.round(p * 48); D2.at = p; if (n === D2.step) return; D2.step = n; era++; const i = Math.min(2, Math.floor(n / 48)), f = n / 48 - i, A = RAW[i], B = RAW[i + 1];
  for (const k in A) { const a = A[k], b = B[k], o = D2[k] && D2[k].length === a.length ? D2[k] : (D2[k] = new Float32Array(a.length)); for (let j = 0; j < a.length; j++) o[j] = a[j] + (b[j] - a[j]) * f; }
  if (f > 0) for (const k of VIVID) { const a = A[k], b = B[k], o = D2[k], sat = (v, j) => { const m = Math.max(v[j], v[j + 1], v[j + 2]); return m > 0 ? 1 - Math.min(v[j], v[j + 1], v[j + 2]) / m : 0; }; for (let j = 0; j < a.length; j += 3) { const M = Math.max(o[j], o[j + 1], o[j + 2]), m = Math.min(o[j], o[j + 1], o[j + 2]), l = o[j] * 0.2126 + o[j + 1] * 0.7152 + o[j + 2] * 0.0722, S = (sat(a, j) + (sat(b, j) - sat(a, j)) * f) * VIVIDK, d = M - m - S * (M - l); if (M - m >= S * M || d <= 0) continue; const g = Math.min(2.4, S * l / d); for (let q = 0; q < 3; q++) o[j + q] = Math.max(0, l + (o[j + q] - l) * g); } }   // halfway between gold and purple a straight mix is a grey mauve: it keeps the light of the mix and the strength of colour of its two ends
  [D2.fireK, D2.starK, D2.windK, D2.keyK, D2.expK, D2.bloomK, D2.vigK, D2.keep, D2.pole, D2.hazeK] = D2.one; if (i === 0) { const q = Math.sin(Math.PI * f); D2.expK *= 1 + 0.42 * q; D2.tone[3] *= 1 - 0.55 * q; D2.tone[4] *= 1 - 0.5 * q; D2.tone[5] *= 1 - 0.3 * q; } /* at the rose hour the Ember Scorpion goes to dark garnet, or it sinks into the wall */ D2.keyC = D2.solid.subarray(0, 3); D2.ambC = D2.solid.subarray(3, 6); D2.fore = Array.from(D2.dust, v => v * 1.1); D2.cinder = [1, 0.22, 0.05]; D2.grit = Array.from(D2.sand, (v, i) => 0.10 + v * 1.5 * (i === 1 ? 0.92 : 1)); D2.mist1 = D2.sky.subarray(9, 12); D2.mist2 = D2.sky.subarray(12, 15); D2.haze = Array.from(D2.mist2, v => v * D2.hazeK); D2.bird = D2.haze.map(v => v * 0.45); D2.beak = D2.haze.map((v, i) => 0.45 * v / D2.air[i]); { const g = v => 1.12 + (v - 1) * 0.18; for (const k of ['moon', 'up', 'dn']) D2[k] = D0[k].map((v, j) => v * g(D2.key[j])); }   // the cast on its sheet takes only a breath of the hour: whoever took all of it would sink into the picture
  D2.rimS = 'rgb(' + [...D2.rim].map(Math.round).join() + ')'; D2.coarse = Math.round(p * 12);
}
const slabs = new Float32Array(20), stoneNow = () => { const up = P.filter(p => !p.ground); for (let i = 0; i < 5; i++) { const p = up[i]; slabs.set(p ? [p.x, p.x + p.w, p.y, 0] : [-9e3, -9e3, 9e4, 0], i * 4); } };   // five at most: the shaders count to five, once for every light of every frame. A place left over lies far under the world
function moonlight(u, D) { gl.uniform3fv(u.uMoonDir, D.dir); gl.uniform3fv(u.uMoonCol, D.moon); gl.uniform3fv(u.uAmbUp, D.up); gl.uniform3fv(u.uAmbDn, D.dn); }
function shared(name) {   // switch program; what the whole pass shares is told to each program once, what never changes once per build
  const p = prog[name], u = use(name); if (p.seen === pass) return u; p.seen = pass;
  say(p, 'uCss', W, H); if (u.uRes) say(p, 'uRes', VW, VH); if (u.uTime) say(p, 'uTime', G.clock % 1000); if (u.uCam) gl.uniform4f(u.uCam, (W / 2 - ox) / SCALE, (H / 2 - oy) / SCALE, SCALE, G.clock);
  if (u.uSky) { say(p, 'uHz', L.hz); say(p, 'uMoonAt', L.moonX, L.moonY); } if (p.era === era) return u; p.era = era;
  if (u.uSky) { gl.uniform3fv(u.uSky, D2.sky); gl.uniform3fv(u.uMoonGlow, D2.moonGlow); } if (u.uMoonDir) { moonlight(u, D2); gl.uniform1f(u.uGround, GROUND); gl.uniform1f(u.uFlip, 1); }
  if (u.uKeyT) { gl.uniform3f(u.uKeyT, D2.key[0] * 2, D2.key[1] * 2, D2.key[2] * 2); gl.uniform3f(u.uFireT, D2.fireK * 2, D2.fireK * 2, D2.fireK * 2); } if (u.uAir) gl.uniform3fv(u.uAir, D2.air); if (u.uKeyC) { gl.uniform3fv(u.uKeyC, D2.keyC); gl.uniform3fv(u.uAmbC, D2.ambC); } if (u.uSandC) gl.uniform3fv(u.uSandC, D2.sand); if (u.uFireK) gl.uniform1f(u.uFireK, D2.fireK);
  if (u.uSlab) gl.uniform4fv(u.uSlab, slabs); if (u.uMap) gl.uniform4fv(u.uMap, MAP.uv); return u;
}
const heaps = new Map();
function heapJewels() { heaps.clear(); for (const p of G.pickups) { const k = Math.round(p.x / 56) * 4096 + Math.round(p.y / 56); let h = heaps.get(k); if (!h) heaps.set(k, h = { x: 0, y: 0, n: 0, k: 0 }); h.x += p.x; h.y += p.y; h.n++; h.k += p.life < JEWEL_FADE ? 0.5 : 1; } }
const away = (x, y) => { const p = G.player; return p ? clamp(1.15 - Math.hypot(x - p.x, y - p.y) / 420, 0.32, 1) : 1; };   // other people's sparks shine less the farther they are from you
function stillLights() {
  still = true; for (const x of [11, WW - 11]) for (const y of [380, 680]) light(x, y - 18, 46, 310, D2.torch, 0.70);
  for (const p of PROPS) if (p.kind === 'lamp') light(p.x, p.y - 34 * p.s, 40, 200, D2.lamp, 0.55); for (const f of [0.27, 0.73]) light(DECK.x + DECK.w * f, DECK.y + 62, 34, 200, D2.lamp, 0.64); still = false; STILL.set(litA.subarray(0, ln * LF)); STILL.n = ln;
}
const STILL = new Float32Array(LF * 40);   // the same list, kept for the cast, which is lit on the 2D layer
function collectLights(t) {
  ln = 0; const pl = G.player; heapJewels();
  if (pl) light(pl.x, pl.y - 34, 54, 220, D2.player, 0);   // owner: no glow around your own nomad. The entry stays, at nothing: lightAt() skips the first one
  for (const x of [11, WW - 11]) for (const y of [380, 680]) light(x, y - 18, 46, 310, D2.torch, 0.10 + flick(t, y) * 0.10);   // the steady part of a fire is in the pictures already (stillLights): only its flicker is new every frame
  for (const p of PROPS) if (p.kind === 'lamp') light(p.x, p.y - 34 * p.s, 40, 200, D2.lamp, 0.07 + flick(t, p.ph) * 0.07);
  for (let i = 0; i < 2; i++) { const f = LANTERN[i], s = deckLamps()[i], a = Math.abs(s.a); light(DECK.x + DECK.w * f + s.a * 3, DECK.y + 62, 34, 200, D2.lamp, 0.08 + flick(t, f * 9) * 0.08 + Math.min(0.30, a * 0.03)); }
  for (const g of GATES) { const c = pl && pl.gateCd > 0 && G.mode === 'play' ? 0.3 : 1; let use = 0; for (const e of G.gateFx) if (e.i === g.i) use = Math.max(use, 1 - (t - e.t) / 0.45); light(g.x, g.y - GATE.cy, 32, 180 + use * 160, D2.gate, 0.62 * c + use * 1.8); }
  for (const b of G.bombs) if (b.tele <= 0) light(b.x + 10, b.y - 34, 28, 130, D2.fuse, 0.50 + 0.2 * Math.sin(t * 31));
  for (const b of G.flying) light(b.x, b.y - 14, 30, 210, D2.fuse, 1.5 + 0.3 * Math.sin(t * 31));
  for (const s of G.snares) light(s.x, s.y, 26, 130, D2.teal, 0.8);
  for (const s of G.shots) if (s.kind === 'rang') light(s.x, s.y, 24, 110, D2.lamp, 0.6);
  for (const b of G.bolts) light((b.x1 + b.x2) / 2, (b.y1 + b.y2) / 2, 40, 240, D2.lamp, 1.2 * b.life / 0.22);
  for (const m of G.monsters) { if (m.type === 'beetle') continue; const q = beastLight(m, m.type === 'imp' ? 26 : m.type === 'scarab' ? 18 : 24); if (m.type === 'imp') light(q.x, q.y, 22, 80, D2.fuse, 0.32 * q.k); if (m.type === 'scarab') light(q.x, q.y, 26, 130, D2.lamp, 0.8 * q.k); if (m.type === 'golem') light(q.x, q.y, 20, 70, beastOf(m) ? D2.lamp : D2.gate, 0.22 * q.k); }   // BEASTS
  for (const f of G.fighters) {
    if (f.bomb && f.burrowT <= 0) light(f.x + 8, f.y - 96, 28, 140, D2.fuse, 0.8 + 0.2 * Math.sin(t * 31));
    if (f.swingT > 0 && !tossing(f) && f.swingT / f.swingDur < 0.76) light(f.x + f.dir * 42, f.y - 30, 34, 170, f === pl ? D2.player : glc3(f.color), (f === pl ? 1.5 : 0.8) * f.swingT / f.swingDur);
  }
  for (const p of G.parts) {   // a burst lights the arena for as long as it is on screen
    if (p.delay > 0) continue; const a = clamp(p.life / p.max, 0, 1);
    if (p.k === 'burst' && p.r > 60) light(p.x, p.y - 20, 90, CALM || !shakeK() ? 300 : 460, D2.blast, (CALM ? 1.0 : 1.0 + shakeK()) * a * a * a); else if (p.k === 'flash' && p.r > 7) light(p.x, p.y, 30, 90 + p.r * 4, glc3('#ffe2c0'), 1.0 * a * away(p.x, p.y));
    else if (p.k === 'ring' && p.color !== '#241426' && p.r1 > 30 && !p.flat) light(p.x, p.y, 34, 150, glc3(p.color), 0.8 * a);
  }
  for (const h of heaps.values()) light(h.x / h.n, h.y / h.n - 14, 20 + h.n * 2, 74 + Math.min(h.n, 8) * 6, D2.jewel, 0.55 * Math.sqrt(h.k) / (1 + h.k * 0.06));
}
const BEAMS = Object.assign(Array.from({ length: 8 }, () => ({ x: 0, w: 0, y: 0, h: 1, lean: 0 })), { n: 0 }), lit = (x, y) => { for (let i = 0; i < BEAMS.n; i++) { const b = BEAMS[i], v = (y - b.y) / b.h; if (v > 0.04 && v < 0.9 && Math.abs(x - b.x - b.lean * v) < b.w * 0.7) return 1; } return 0; };   // where the light comes through the arches: dust shows there
const CROWD = [0, 0, 0];   // how far each bench has ducked (+) or jumped up (-)
const STARS = [], GRAINS = [];   // points of light with a place of their own: in the sky, and in the sand
{ const r = envRng(77); for (let i = 0; i < 46; i++) STARS.push({ u: r(), v: Math.pow(r(), 1.3) * 0.62, s: 0.55 + r() * 0.5, k: r() < 0.28 ? 0.95 : 0.42, ph: r() * 90, sp: 1 + r() * 3 }); for (let i = 0; i < 230; i++) GRAINS.push({ x: r() * WW, y: GROUND + 2 + r() * r() * 90, ph: r() * 900 }); }
L.orb = { r: 30, sun: 0, moon: 1, ring: 0 };
const beat = () => { const T = timeLeft(); return T > 10.2 || T <= 0 ? 0 : CALM ? 0.35 : Math.exp(-(1 - (T - Math.floor(T))) * 4.5) * (0.65 + 0.35 * (1 - T / 10.2)); };   // the last seconds beat, once a second, with the clock
function storm(t) {   // far lightning, once it is night: two or three flickers every nine seconds or so
  if (CALM) return 0; const k = clamp((D2.at - 1.6) * 3, 0, 1) * clamp((2.6 - D2.at) * 3, 0, 1); if (k <= 0) return 0; const u = (t + 3 * Math.sin(Math.floor(t / 9) * 12.9)) % 9; return k * (Math.max(0, 1 - Math.abs(u - 4) * 14) * 0.7 + Math.max(0, 1 - Math.abs(u - 4.22) * 9) + Math.max(0, 1 - Math.abs(u - 4.55) * 7) * 0.4);
}
function orbit(px, dy) {   // the sun goes down behind the dunes in the first minute, the moon comes up in the second, and in the last seconds something passes in front of it
  const T = timeLeft(), O = L.orb, k = L.hourLock === undefined ? T : [150, 90, 35, 5][Math.round(L.hourLock)], tall = H > W, x = W * (tall ? 0.80 : 0.66), top = tall ? 0.47 : 0.40, ease = u => 1 - (1 - u) * (1 - u);
  const down = clamp((ROUND_TIME - k) / 66, 0, 1), up = ease(clamp((117 - k) / 60, 0, 1)), day = k > 116; O.sun = day ? 1 : 0; O.ring = clamp((11 - k) / 1.4, 0, 1); O.moon = day ? 0 : 1 - O.ring; O.r = day ? 37 + down * 9 : 36 - up * 6 + O.ring * 9;
  L.moonX = x - px * 0.015 + (day ? -down * W * 0.03 : (1 - up) * W * 0.05); L.moonY = L.hz * (day ? top + 0.02 + (1.10 - top) * down * down : 1.08 - (1.08 - top) * up) - dy * 0.04;
}
function drawBack(t) {
  const px = G.cam.x, BS = base(), dy = (G.cam.y - 700) * BS, ws = BS / 0.72; HUE = D2.far;
  L.hz = H * 0.47 - dy * 0.15; orbit(px, dy);
  if (D2.starK > 0.12) for (let i = TIERS[L.tier].live > 1 ? 0 : 16; i < STARS.length; i++) { const s = STARS[i]; const y = s.v * L.hz; fxq(s.u * W, y, 2.1 * s.s, 2.1 * s.s, STAR, D2.starK * s.k * (0.6 + 0.4 * Math.sin(t * s.sp + s.ph)) * (1 - s.v * 1.3), 0, S_GLOW, 0, 1); }
  const O = L.orb, or = O.r * Math.min(1.25, Math.max(0.8, H / 844)); if (O.sun > 0.02) fxq(L.moonX, L.moonY, or * 3.4, or * 3.4, D2.sand, 0.24 * O.sun, 0, S_GLOW, 0, 1); const B = beat(), Z = storm(t); if (O.ring > 0.02) fxq(L.moonX, L.moonY, or * (3.6 + B * 1.4), or * (3.6 + B * 1.4), D2.cinder, (0.36 + 0.40 * B) * O.ring, 0, S_GLOW, 0, 1);
  if (Z > 0.01) { const i = Math.floor(t / 9), u = 0.12 + 0.76 * ((i * 0.618) % 1), y0 = L.hz * 0.46, tall = L.hz * 0.49, dice = q => { const v = Math.sin(i * 91.7 + q * 37.3) * 43758.5; return v - Math.floor(v); }, piece = (x1, y1, x2, y2, h, k) => fxq((x1 + x2) / 2, (y1 + y2) / 2, Math.hypot(x2 - x1, y2 - y1) * 0.54 + 0.3, h, D2.shaft, k, Math.atan2(y2 - y1, x2 - x1), S_BEAM, 0, 1);
    fxq(W * u, L.hz * 0.92, W * 0.62, H * 0.13, D2.shaft, Z * 1.25, 0, S_GLOW, 0, 1); const lean = (dice(40) - 0.5) * 5; let x = W * u, y = y0; for (let j = 0; j < 12; j++) { const nx = x + lean + (j % 2 ? 1 : -1) * (2 + 11 * dice(j)), ny = y0 + tall * (j + 1 + (j < 11 ? (dice(j + 20) - 0.5) * 0.9 : 0)) / 12; piece(x, y, nx, ny, 3.4 + 1.2 * j / 11, Z * Math.min(1, 0.2 + j * 0.2) * 1.9);
      if (j === 4 || j === 7) { const s = j === 4 ? -1 : 1, fx = nx + s * (9 + 7 * dice(j + 30)), fy = ny + tall * 0.10; piece(nx, ny, fx, fy, 2.8, Z * 1.0); piece(fx, fy, fx + s * 4, fy + tall * 0.11, 2.4, Z * 0.55); } x = nx; y = ny; } }
  pic('orb', tex.orb, L.moonX - or * 1.05, L.moonY - or * 1.05, or * 2.1, or * 2.1, O.moon, O.sun, O.ring, 0.75, 0, 0.35 + 0.95 * D2.keyC[0], 0.35 + 0.95 * D2.keyC[1], 0.35 + 0.95 * D2.keyC[2]);
  const [mw, mh] = L.mon, mx = W * 0.5 + (WW / 2 - px) * 0.06 * BS - mw / 2, mby = H * 0.418 - dy * 0.06, left = timeLeft();
  pic('mon', tex.mon, mx, mby - mh, mw, mh, 1, 0.22, left / ROUND_TIME, clamp((10.4 - left) / 9, 0, 1) * (0.92 + 0.10 * B), 0, 0, 0, 0); if (B > 0.02) fxq(mx + mw / 2, mby - mh * 0.5, mw * 0.9, mh * 0.62, D2.cinder, 0.24 * B, 0, S_GLOW, 0, 1);
  { const q = L.city, s = px * 0.05 * BS + 210 * ws; back(tex.city, 0, H * 0.378 - q[1] * 0.80 - dy * 0.05, W, q[1], 0.52, 0, 0, s / q[0], 0.004, (s + W) / q[0], 0.996); }
  const [dl, dh] = L.dune; for (let i = 0; i < 3; i++) { const d = DUNES[i], s = px * d[0] * BS + d[1]; back(tex['dune' + i], 0, H * d[2] - d[3] * ws - dy * d[4], W, dh, d[5], 0, 0, s / dl, 0.004, (s + W) / dl, 0.996); }
  // standing mist behind the arcade
  const w0 = H * 0.455 - dy * 0.34, tw = 360 * ws, th = 400 * ws, shift = px * 0.34 * BS; BACK.top = 1 - w0 / H;
  fogCard(0, w0 - 90 * ws, W, 230 * ws, D2.mist1, 0.55, 3.1, 0.010, 0);
  { const q = 0.60, s2 = px * 0.24 * BS + 70, y2 = H * 0.455 - dy * 0.24 + 92 * ws; back(tex.wallF, 0, y2, W, th * q, 0.50, 0, 0, s2 / (tw * q), 0.0012, (s2 + W) / (tw * q), 0.9988); fogCard(0, y2 + 20 * ws, W, 250 * ws, D2.mist2, 0.5, 5.7, -0.012, 0); }
  for (let i = 0; i < 3; i++) back(tex.crowd, 0, w0 - (17 - i * 1.5) * ws + CROWD[i] * ws, W, 34 * ws, 0.30 - i * 0.05, 0.5, 0, shift / tw + i * 0.31, (i * 40 + 3) / 120, (shift + W) / tw + i * 0.31, (i * 40 + 37) / 120);
  back(tex.wall, 0, w0, W, th, 0.24, 1.0, 0, shift / tw, 0.0012, (shift + W) / tw, 0.9988);
  const o = ((shift % tw) + tw) % tw;
  for (let x = -o - tw, n = 0; x < W + tw; x += tw / 2, n++) { const u = n % 2 === 0 ? 0.5 : 0; back(tex.bans, x - 12 * ws, w0 + 93.5 * ws, 24 * ws, 74 * ws, 0.10, 0.9, ((Math.sin(t * 1.4 + n * 1.9) * 3.2 + Math.sin(t * 2.3 + n) * 1.2) * (0.5 + 0.6 * D2.windK) + LIVE.wall.a) * ws, u + 0.0625, 0, u + 0.4375, 1); }
  for (let x = -o - tw, n = 0; x < W + tw; x += tw / 2, n++) fxq(x + 90 * ws, w0 + 146 * ws, 40 * ws, 40 * ws, D2.lamp, 0.13 + flick(t, n * 2.1) * 0.02, 0, S_GLOW, 0, 1);
  // shafts: moonlight comes through every arch and leans across the arena
  BEAMS.n = 0;
  for (let x = -o - tw, n = 0; x < W + tw * 1.5; x += tw / 2, n++) { const cx = x + 90 * ws, w = 112 * ws; if (cx < -200 * ws || cx > W + 280 * ws) continue; const c = D2.shaft; if (BEAMS.n < 8) { const b = BEAMS[BEAMS.n++]; b.x = cx; b.w = w / 2; b.y = w0 + 104 * ws; b.h = 330 * ws; b.lean = -150 * ws; } shaftCard(cx - w / 2, w0 + 104 * ws, w, 330 * ws, c, D2.shaftK[0] * (1 + 0.12 * Math.sin(t * 0.3 + n)), -150 * ws, (n * 0.37 + Math.floor(shift / tw) * 0.74) % 7); }
  fogCard(0, w0 + 215 * ws, W, 210 * ws, D2.mist2, 0.42, 9.4, 0.016, 0.10); HUE = ONE;
}
const STAR = [0.9, 0.82, 1], SAND = [0.95, 0.62, 0.62], DUNES = [[0.08, 0, 0.372, 40, 0.08, 0.60, 120], [0.13, 300, 0.402, 34, 0.13, 0.40, 105], [0.19, 90, 0.440, 26, 0.19, 0.22, 84]];   // slide, start, height on the screen, amplitude, slide up and down, mist, width of a dune
function shaftCard(x, y, w, h, c, a, lean, seed) { if (x + w < 0 || x + lean > W) return; const keep = pn; pic('shaft', null, Math.min(x, W), y, w, h, c[0], c[1], c[2], a, lean, seed, 0, 0); if (pn > keep) plaA[keep * PF] = x; }   // it leans to the left: judged by its foot, not by its box
/* ---------- how an arena looks ----------
   One theme for each, by the map's `theme`; only the present one is ever painted (building() lets go of every picture first). Same layers, same number, same speeds: a theme changes the painters, the places and the hours, never the cost of a frame.
   hours: the fields that differ from HOURS; the last ten seconds are the same red everywhere. dunes: as DUNES. city, wall, banner, ruins, cuts, stands, hang: what cityArt, envDrawWall + wallDress, banner, RUINS, CUTS, STANDS and HANG are for the first arena. birds: [facing, x, y] on the ruins.
   tone: how a layer takes the light, on top of its own. leg: the supports, far paler paint than the slabs, because they stand in the slab's shadow: their masonry has to show, or a pier looks like a wall you cannot pass. tier: what is carved into a slab after it is painted. Traps: outlines and lamps are known by their exact colour (INKS, LAMP); behind every arch at 90 and 270 of the wall falls a shaft of light, a lamp glows at 146 and banners hang at 0 and 180; the crowd sits on the ledge at 0 */
const mortar = (r, y0, y1, h, w, a) => { for (let y = y0, n = 0; y < y1; y += h, n++) { box('rgba(67,34,63,' + a + ')', 0, y, 360, 1.3); for (let x = (n % 2) * w * 0.5 + r() * 6; x < 360; x += w * (0.86 + r() * 0.3)) box('rgba(67,34,63,' + a + ')', x, y, 1.3, h); } };
const hole = pts => { ctx.save(); envPoly('#643759', pts); ctx.restore(); };      // open to the mist: the painter's hook cuts it out
function lampAt(x, y) { ctx.strokeStyle = '#43223f'; ctx.lineWidth = 1.1; ctx.beginPath(); ctx.moveTo(x, y - 32); ctx.lineTo(x, y - 9); ctx.stroke(); envPoly('#7d4a22', [x - 5.5, y - 5, x, y - 12, x + 5.5, y - 5]); box('#ffd98a', x - 4, y - 5, 8, 10); box('#fff4dc', x + 0.5, y - 4, 2.2, 7.6); box('#7d4a22', x - 5, y + 5, 10, 2.2); }

/* ---------- the Great Dial: a fallen sundial, bone and turquoise ---------- */
const DIAL_CITY = (w, h) => {   // terraces of flat white roofs, and round watch towers with a ring to walk on
  const r = envRng(2911), L = '#a996c8', M = '#7a679f', D = '#54457c';
  for (let row = 0; row < 3; row++) for (let x = -34 + row * 17; x < w + 34;) { const near = Math.exp(-Math.pow((x / w - 0.30) * 3, 2)) + 0.8 * Math.exp(-Math.pow((x / w - 0.80) * 4.4, 2)), bw = 16 + r() * 26, top = h * (0.10 + 0.24 * near * (0.5 + 0.5 * r())) * (1 - row * 0.2), q = r(), steps = 1 + (r() * 3 | 0), c = row === 2 ? D : M;
    for (const o of [0, w, -w]) { const X0 = x + o; if (X0 > w + 60 || X0 < -90) continue;
      if (q < 0.30) { const R = 4.6 + bw * 0.10, th = top + 16 + 20 * near, y = h - th; box(c, X0, y, R * 2, th); box(L, X0 + R * 1.25, y, R * 0.75, th); box(c, X0 - 2, y + 5, R * 2 + 4, 3.2); box(L, X0 - 2, y + 5, R * 2 + 4, 1); ctx.fillStyle = c; ctx.beginPath(); ctx.arc(X0 + R, y + 0.4, R, Math.PI, 0); ctx.fill(); ctx.fillStyle = L; ctx.beginPath(); ctx.arc(X0 + R, y + 0.4, R, -1.2, 0); ctx.lineTo(X0 + R * 1.3, y + 0.4); ctx.fill(); box(c, X0 + R - 0.5, y - R - 5, 1, 6); }
      else for (let s = 0; s < steps; s++) { const f = s / steps, hh = top * (1 - f * 0.55), x0 = X0 + bw * f * 0.5, ww = bw * (1 - f * 0.5); box(c, x0, h - hh - s * 5, ww, hh + s * 5); box(L, x0 + ww * 0.66, h - hh - s * 5, ww * 0.34, hh + s * 5); box(L, x0 - 0.6, h - hh - s * 5 - 1, ww + 1.2, 1.4); } }
    if (r() < 0.34 && row) box('#ffd98a', x + 3 + r() * bw * 0.6, h - top + 5 + r() * Math.max(2, top - 9), 1.5, 2.2); x += bw * (0.8 + r() * 0.5); }
};
const DIAL_WALL = () => {   // benches in shallow curves, a band of glazed tiles, and between half columns three slim doorways in each bay
  const r = envRng(1187), C = envPL, g = ctx.createLinearGradient(0, 6, 0, 400); g.addColorStop(0, C[1]); g.addColorStop(1, C[2]); ctx.fillStyle = g; ctx.fillRect(0, 9, 360, 391); const bow = x => 5.5 * Math.sin((x % 180) / 180 * Math.PI);
  for (let x = 0; x < 360; x += 30) { const big = x % 90 === 0; envPoly(C[1], [x - 4, 10, x - 3, big ? -1 : 3, x + 3, big ? -1 : 3, x + 4, 10]); envPoly(C[0], [x + 0.6, 10, x + 0.6, big ? -1 : 3, x + 3, big ? -1 : 3, x + 4, 10]); if (!x) { envPoly(C[1], [356, 10, 357, -1, 360, -1, 360, 10]); } }   // the hour pegs along the edge
  for (let n = 0; n < 5; n++) for (let x = 0; x < 360; x += 6) { const y = 9 + n * 14 + bow(x + 3); box([C[0], C[1], C[1], C[2], C[2]][n], x, y, 6.4, 3.6); box('rgba(67,34,63,' + (0.34 + n * 0.07) + ')', x, y + 3.6, 6.4, 5); if (x % 60 === 0 && n < 4) box('rgba(67,34,63,.4)', x, y, 1.6, 14); }
  box(C[3], 0, 82, 360, 16); for (let x = 0; x < 360; x += 12) { const k = (x / 12) % 3; box(k === 0 ? '#c9d7d2' : k === 1 ? '#4fb3aa' : '#2f8d88', x + 0.9, 84, 10.2, 12); box('rgba(255,255,255,.30)', x + 7.4, 84, 3.7, 12); envPoly(k === 0 ? '#4fb3aa' : '#1f6a68', [x + 6, 86, x + 9.4, 90, x + 6, 94, x + 2.6, 90]); } box(C[0], 0, 80.4, 360, 2.2); box('rgba(67,34,63,.4)', 0, 98, 360, 3);
  mortar(r, 104, 400, 24, 46, 0.26); for (let i = 0; i < 46; i++) box(r() < 0.5 ? 'rgba(255,236,190,.08)' : 'rgba(58,24,72,.12)', r() * 330, 104 + (r() * 12 | 0) * 24 + 1.5, 20 + r() * 26, 22);
  for (const cx of [90, 270]) {
    for (const [dx, w, y0] of [[0, 25, 134], [-46, 11.5, 170], [46, 11.5, 170]]) { const x = cx + dx, arc = (q, o) => { ctx.beginPath(); ctx.moveTo(x - q + o, 402); ctx.lineTo(x - q + o, y0); ctx.arc(x + o, y0, q, Math.PI, 0); ctx.lineTo(x + q + o, 402); ctx.closePath(); }; arc(w + 6, 0); ctx.fillStyle = '#b9687c'; ctx.fill(); arc(w, 0); ctx.fillStyle = '#8a4a6c'; ctx.fill(); ctx.save(); arc(w - (dx ? 1.6 : 4), dx ? 1.4 : 3); ctx.fillStyle = '#643759'; ctx.fill(); ctx.restore(); box(C[0], x - w - 8, 392, w * 2 + 16, 8); }
    ctx.strokeStyle = C[0]; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(cx, 134, 38, Math.PI * 1.06, Math.PI * 1.94); ctx.stroke(); for (let i = 0; i <= 8; i++) { const a = Math.PI * (1.08 + i * 0.105); ctx.lineWidth = i % 4 ? 1.4 : 2.6; ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * 34, 134 + Math.sin(a) * 34); ctx.lineTo(cx + Math.cos(a) * (i % 4 ? 39 : 42), 134 + Math.sin(a) * (i % 4 ? 39 : 42)); ctx.stroke(); } lampAt(cx, 146); }
  for (const x of [0, 180, 360]) { box(C[2], x - 13, 101, 26, 299); box(C[1], x - 3, 101, 9, 299); box(C[0], x + 6, 101, 3, 299); box(C[3], x - 13, 101, 5, 299); box(C[0], x - 17, 100, 34, 5); box(C[2], x - 17, 105, 34, 3); for (let n = 0; n < 3; n++) for (let q = 0; q <= n; q++) box('rgba(67,34,63,.6)', x - 6 + q * 4, 190 + n * 62, 1.8, 13); }
  for (let i = 0; i < 9; i++) { const x = 20 + r() * 320, y = 108 + r() * 200; ctx.strokeStyle = 'rgba(30,12,40,.42)'; ctx.lineWidth = 1.1; ctx.beginPath(); ctx.moveTo(x, y); let a = x, b = y; for (let k = 0; k < 5; k++) { a += (r() - 0.45) * 13; b += 6 + r() * 9; ctx.lineTo(a, b); } ctx.stroke(); }
};
const fold = (c0, c1, c2, mark) => { envPoly(c0, [1, 2.5, 23, 2.5, 22, 60, 12, 54, 2, 60]); envPoly(c1, [1, 2.5, 8, 2.5, 8, 56.4, 2, 60]); box(c2, 0, 0, 24, 2.6); mark(c2); };      // a hanging cloth with a notch cut into its foot
const DIAL_BANNER = b => fold(b ? '#3aa39b' : '#c9b9a4', b ? '#26807b' : '#a08f86', b ? '#f1e6cf' : '#2f8d88', c => { for (let i = 0; i < 5; i++) { const a = Math.PI * (1.1 + i * 0.2); ctx.strokeStyle = c; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(12 + Math.cos(a) * 4, 30 + Math.sin(a) * 4); ctx.lineTo(12 + Math.cos(a) * 8.6, 30 + Math.sin(a) * 8.6); ctx.stroke(); } box(c, 3, 33, 18, 1.8); });
const cracks = (r, x, y, w, h, n) => { for (let i = 0; i < n; i++) { ctx.strokeStyle = 'rgba(20,10,34,.55)'; ctx.lineWidth = 1 + r() * 1.4; let a = x + r() * w, b = y + r() * h; ctx.beginPath(); ctx.moveTo(a, b); for (let k = 0; k < 5; k++) { a += (r() - 0.5) * 26; b += 6 + r() * 15; ctx.lineTo(a, b); } ctx.stroke(); } };
const through = f => { ctx.save(); ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = ctx.strokeStyle = '#000'; f(); ctx.restore(); };      // cut out: the light behind it shows
const DIAL_RUINS = {
  pointer: { w: 300, h: 770, draw() {   // the landmark: the stone that threw the shadow, tall as a tower, leaning, its tip gone. Feet at 610
      const r = envRng(301), fin = [70, 612, 214, 612, 246, 60, 236, 46, 228, 58, 219, 40, 206, 66]; ctx.save(); envPoly(RU[2], fin); ctx.clip(); envPoly(RU[1], [150, 612, 214, 612, 246, 60, 236, 46, 222, 90]); envPoly(RU[0], [203, 612, 214, 612, 246, 60, 238, 50]); envPoly(RU[3], [70, 612, 100, 612, 214, 66, 206, 60]);
      for (let y = 96 + r() * 12; y < 600; y += 40 + r() * 12) { box('rgba(20,10,34,.6)', 60, y, 200, 2.2); box('rgba(190,160,220,.16)', 60, y + 2.2, 200, 1.2); const x = 236 - (y - 60) * 0.09 - r() * (30 + (y - 60) * 0.14); box('rgba(20,10,34,.5)', x, y + 2, 2, 42); if (r() < 0.5) envPoly(RU[3], [246 - (y - 60) * 0.058, y - 12, 226 - (y - 60) * 0.06 - r() * 8, y + 2, 245 - (y - 60) * 0.058, y + 11]); }
      cracks(r, 130, 120, 80, 380, 7); envPoly(RU[3], [150, 408, 166, 380, 182, 408]); envPoly(RU[3], [150, 446, 166, 418, 182, 446]); envGlass(192, 236, 20, 30, RU[3]); ctx.restore();
      through(() => { ctx.beginPath(); ctx.arc(203, 168, 13, 0, TAU); ctx.fill(); CanvasRenderingContext2D.prototype.fillRect.call(ctx, 166, 330, 9, 46); CanvasRenderingContext2D.prototype.fillRect.call(ctx, 184, 330, 9, 46); }); ctx.strokeStyle = RU[0]; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.arc(203, 168, 16, 0, TAU); ctx.stroke(); ctx.strokeStyle = RU[0]; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(207, 66); ctx.lineTo(74, 596); ctx.stroke();
      box(RU[2], 34, 588, 236, 22); box(RU[0], 34, 588, 236, 2.4); box(RU[1], 196, 590, 74, 20); box(RU[2], 14, 610, 276, 160); box(RU[1], 14, 610, 276, 2.4); for (let i = 0; i < 9; i++) box(RU[3], 34 + i * 27, 618, i % 3 ? 3 : 6, i % 3 ? 16 : 26);
      envPoly(RU[2], [4, 616, 12, 584, 30, 570, 52, 582, 60, 616]); envPoly(RU[1], [30, 570, 52, 582, 60, 616, 44, 616, 40, 588]); } },
  hours: { w: 430, h: 330, draw() {   // a third of the great ring of hours, on edge, half under the sand. Feet at 170
      const r = envRng(77), cx = 214, cy = 262, arc = (a0, a1, R0, R1) => { ctx.beginPath(); ctx.arc(cx, cy, R1, a0, a1); ctx.arc(cx, cy, R0, a1, a0, true); ctx.closePath(); }, a0 = Math.PI * 1.02, a1 = Math.PI * 1.80; ctx.save(); arc(a0, a1, 164, 212); ctx.fillStyle = RU[2]; ctx.fill(); ctx.clip(); arc(a0, a1, 200, 214); ctx.fillStyle = RU[1]; ctx.fill(); arc(a0 + 1.0, a1, 206, 214); ctx.fillStyle = RU[0]; ctx.fill(); arc(a0, a1, 162, 169); ctx.fillStyle = RU[3]; ctx.fill();
      for (let i = 0; i < 13; i++) { const a = a0 + 0.06 + i * 0.196, big = i % 3 === 0; through(() => { ctx.lineWidth = big ? 9 : 4; ctx.lineCap = 'butt'; ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * 173, cy + Math.sin(a) * 173); ctx.lineTo(cx + Math.cos(a) * (big ? 199 : 188), cy + Math.sin(a) * (big ? 199 : 188)); ctx.stroke(); }); ctx.strokeStyle = 'rgba(20,10,34,.6)'; ctx.lineWidth = 2; const b = a + 0.098; ctx.beginPath(); ctx.moveTo(cx + Math.cos(b) * 160, cy + Math.sin(b) * 160); ctx.lineTo(cx + Math.cos(b) * 216, cy + Math.sin(b) * 216); ctx.stroke(); } cracks(r, 40, 60, 330, 90, 6); ctx.restore(); ctx.lineCap = 'round';
      const e = [cx + Math.cos(a1) * 188, cy + Math.sin(a1) * 188]; envPoly(RU[2], [e[0] - 10, e[1] - 30, e[0] + 14, e[1] - 20, e[0] + 26, e[1] + 6, e[0] + 8, e[1] + 26, e[0] - 14, e[1] + 14]); ctx.save(); ctx.translate(404, 168); ctx.rotate(0.5); box(RU[2], -30, -22, 52, 40); box(RU[0], -30, -22, 52, 2.4); box(RU[3], -22, -12, 5, 20); ctx.restore(); } },
  mark: { w: 84, h: 330, draw() {   // an hour stone: how many cuts, so many hours
      const r = envRng(12); envPoly(RU[2], [18, 172, 22, 26, 34, 12, 52, 8, 62, 22, 66, 172]); ctx.save(); envPoly(null, [18, 172, 22, 26, 34, 12, 52, 8, 62, 22, 66, 172]); ctx.clip(); box(RU[1], 46, 0, 12, 172); box(RU[0], 56, 0, 5, 172); box(RU[3], 14, 0, 14, 172); for (let i = 0; i < 4; i++) box(RU[3], 34, 44 + i * 15, 17, 5); envGlass(42, 130, 15, 22, RU[3]); cracks(r, 24, 20, 30, 110, 3); ctx.restore(); box(RU[2], 8, 160, 68, 170); box(RU[0], 8, 160, 68, 2.2); box(RU[1], 50, 162, 26, 10); } },
  stump: RUINS.stump,
};
function glaze(p) {   // the rich tier's face: a row of small glazed tiles, and a cut for every hour. Lit from inside a little, so that they are there at night too
  for (let x = 34, i = 0; x < p.w - 26; x += 38, i++) { if (ROPES.some(q => q.top === p && Math.abs(q.x - p.x - x) < 15)) continue; envPoly(envST[4], [x - 8, 11.5, x, 4.6, x + 8, 11.5, x, 18.4]); envPoly(i % 3 ? '#1c5c57' : '#4c6860', [x - 5.6, 11.5, x, 6.8, x + 5.6, 11.5, x, 16.2]); }
}
/* ---------- the Quarry Stair: sawn rock, timber, chalk blue ---------- */
const QUARRY_CITY = (w, h) => {   // sheds with leaning roofs, scaffolds, a hoist here and there, small lamps
  const r = envRng(5023), L = '#9c8abf', M = '#6f5c97', D = '#4b3c74', beam = (x0, y0, x1, y1, c, lw) => { ctx.strokeStyle = c; ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); };
  for (let row = 0; row < 3; row++) for (let x = -34 + row * 15; x < w + 34;) { const near = Math.exp(-Math.pow((x / w - 0.62) * 2.8, 2)) + 0.7 * Math.exp(-Math.pow((x / w - 0.12) * 5, 2)), bw = 15 + r() * 22, top = h * (0.09 + 0.22 * near * (0.45 + 0.55 * r())) * (1 - row * 0.2), q = r(), c = row === 2 ? D : M, d = r() < 0.5 ? 1 : -1, sh = 4 + r() * 5;
    for (const o of [0, w, -w]) { const X0 = x + o; if (X0 > w + 60 || X0 < -90) continue; const y = h - top;
      if (q < 0.26) { const th = top + 14 + 16 * near, t = h - th, ww = bw * 0.62; for (const X of [X0, X0 + ww * 0.5, X0 + ww]) beam(X, t - 3, X, h, c, 1.7); for (let k = 0, Y = t; Y < h; Y += 9, k++) { beam(X0 - 2, Y, X0 + ww + 2, Y, c, 1.5); beam(X0 + (k % 2 ? 0 : ww * 0.5), Y, X0 + (k % 2 ? ww * 0.5 : ww), Y + 9, c, 1); } }
      else if (q < 0.34) { const t = h - top - 20 - 12 * near; beam(X0 + 5, h, X0 + 5, t, c, 2.4); beam(X0 + 5, t + 8, X0 + 5 + d * 17, t - 5, c, 1.9); beam(X0 + 5 + d * 16, t - 4, X0 + 5 + d * 16, t + 13, c, 0.9); box(c, X0 + 2.5 + d * 16, t + 13, 5, 4); }
      else { box(c, X0, y, bw, top + 2); box(L, X0 + bw * 0.7, y, bw * 0.3, top + 2); envPoly(c, [X0 - 2, y + 1, X0 - 2, y - (d > 0 ? sh : 0) - 1, X0 + bw + 2, y - (d > 0 ? 0 : sh) - 1, X0 + bw + 2, y + 1]); beam(X0 - 2, y - (d > 0 ? sh : 0) - 1, X0 + bw + 2, y - (d > 0 ? 0 : sh) - 1, L, 1.3); } }
    if (r() < 0.46 && row) box('#ffd98a', x + 3 + r() * (bw - 6), h - top + 4 + r() * Math.max(2, top - 9), 1.7, 2.1); x += bw * (0.85 + r() * 0.6); }
};
const QUARRY_WALL = () => {   // the cut face of the hill: ledges, the straight marks of the saw and the slanting ones of the wedge; two adits held open with timber
  const r = envRng(909), C = envPL, g = ctx.createLinearGradient(0, 6, 0, 400), edge = [[0, 8], [34, 8], [36, 1], [72, 1], [75, 11], [128, 11], [130, 5], [176, 5], [179, 14], [214, 14], [216, 3], [262, 3], [264, 10], [318, 10], [320, 4], [356, 4], [358, 8], [360, 8]]; g.addColorStop(0, C[1]); g.addColorStop(1, C[2]); envPoly(null, [...edge.flat(), 360, 400, 0, 400]); ctx.fillStyle = g; ctx.fill(); ctx.save(); envPoly(null, [...edge.flat(), 360, 400, 0, 400]); ctx.clip();
  for (let i = 1; i < edge.length; i++) if (edge[i][0] - edge[i - 1][0] > 10) box(C[0], edge[i - 1][0], edge[i][1], edge[i][0] - edge[i - 1][0], 3);
  // blocks as they were cut, each face a tone of its own, with the marks of its tool
  let y = 0; for (const h of [58, 46, 70, 54, 84, 92]) { let x = -r() * 40; while (x < 360) { const w = 46 + r() * 62, q = r(); for (const o of [0, 360]) { const X = x + o - (x + w > 360 ? 360 : 0) * (o ? 1 : 0); ctx.save(); ctx.beginPath(); ctx.rect(X, y, w, h); ctx.clip(); box(q < 0.3 ? 'rgba(255,236,190,.10)' : q < 0.55 ? 'rgba(58,24,72,.16)' : 'rgba(58,24,72,.05)', X, y, w, h); if (q < 0.62) for (let k = 5; k < w; k += 6.5) box(q < 0.31 ? 'rgba(67,34,63,.24)' : 'rgba(255,236,190,.09)', X + k, y + 4, 1.4, h - 8); else { ctx.strokeStyle = 'rgba(67,34,63,.26)'; ctx.lineWidth = 1.4; for (let k = -h; k < w; k += 9) { ctx.beginPath(); ctx.moveTo(X + k, y + h); ctx.lineTo(X + k + h * 0.55, y); ctx.stroke(); } } box('rgba(67,34,63,.46)', X, y, 1.8, h); box('rgba(255,236,190,.16)', X + 1.8, y, 1.2, h); ctx.restore(); if (x + w <= 360) break; } x += w; } box('rgba(67,34,63,.5)', 0, y + h - 2.4, 360, 2.4); box('rgba(255,236,190,.15)', 0, y, 360, 1.5); y += h; }
  ctx.restore();
  for (const [cx, lean] of [[90, -7], [270, 6]]) { const q = [cx - 53, 402, cx - 46 + lean, 176, cx - 32 + lean, 134, cx + 30 + lean, 128, cx + 47 + lean, 170, cx + 55, 402]; envPoly(C[3], [cx - 63, 402, cx - 57 + lean, 170, cx - 38 + lean, 122, cx + 36 + lean, 116, cx + 58 + lean, 164, cx + 65, 402]); hole(q);
    const wood = (x0, y0, x1, y1, w) => { const a = Math.atan2(y1 - y0, x1 - x0); ctx.save(); ctx.translate(x0, y0); ctx.rotate(a); const l = Math.hypot(x1 - x0, y1 - y0); box('#7d5a58', 0, -w / 2, l, w); box('#a8776a', 0, -w / 2, l, w * 0.28); box('rgba(36,20,38,.4)', 0, w * 0.22, l, w * 0.28); ctx.restore(); }; wood(cx - 46, 402, cx - 36 + lean, 140, 11); wood(cx + 48, 402, cx + 38 + lean, 138, 11); wood(cx - 50 + lean, 138, cx + 52 + lean, 132, 13); wood(cx - 39 + lean * 0.7, 190, cx - 14 + lean, 140, 6); wood(cx + 41 + lean * 0.7, 188, cx + 18 + lean, 138, 6); lampAt(cx, 146); }
  for (const [x, y0, l] of [[12, 18, 150], [196, 20, 118], [336, 14, 172]]) { ctx.strokeStyle = '#8a5f5e'; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.moveTo(x, y0); ctx.quadraticCurveTo(x + 5, y0 + l * 0.5, x - 1, y0 + l); ctx.stroke(); ctx.strokeStyle = 'rgba(255,236,190,.22)'; ctx.lineWidth = 0.9; ctx.stroke(); blob(C[3], x, y0, 6, 6); blob(C[1], x + 1, y0 - 0.6, 3.6, 3.6); envPoly(C[3], [x - 5, y0 + l, x + 4, y0 + l, x + 5, y0 + l + 11, x - 6, y0 + l + 11]); }   // ropes on their pulleys
};
const QUARRY_BANNER = b => fold(b ? '#5f8fc4' : '#8a6a58', b ? '#456d9e' : '#6a4e46', b ? '#eef2f4' : '#c9a884', c => { envPoly(c, [6, 40, 12, 20, 18, 40, 15, 40, 12, 29, 9, 40]); box(c, 8, 43, 8, 1.8); });
const plank = (x0, y0, x1, y1, w, c, l) => { const a = Math.atan2(y1 - y0, x1 - x0), n = Math.hypot(x1 - x0, y1 - y0); ctx.save(); ctx.translate(x0, y0); ctx.rotate(a); box(c, 0, -w / 2, n, w); box(l, 0, -w / 2, n, w * 0.22); box('rgba(20,10,34,.45)', 0, w * 0.24, n, w * 0.26); ctx.restore(); };
const cutStone = (x, y, w, h, r) => { box(RU[2], x, y, w, h); box(RU[1], x + w * 0.66, y, w * 0.34, h); box(RU[0], x, y, w, 2.6); box(RU[3], x, y, w * 0.10, h); for (let k = x + 8; k < x + w - 4; k += 7) box('rgba(20,10,34,.26)', k, y + 6, 1.4, h - 12); if (r() < 0.6) envPoly(RU[3], [x + w, y - 1, x + w - 10 - r() * 8, y, x + w, y + 12]); };
const QUARRY_RUINS = {
  crane: { w: 380, h: 800, draw() {   // the landmark: a hoist of whole trunks, taller than the deck, its boom out over the pit. Feet at 640
      const r = envRng(8), B1 = RU[2], B2 = RU[1]; plank(150, 648, 196, 70, 17, B1, B2); plank(262, 648, 208, 70, 17, B1, B2); plank(206, 660, 202, 44, 13, RU[3], B1); for (const [y, a, b] of [[560, 158, 253], [440, 167, 242], [310, 178, 230], [190, 187, 219]]) plank(a - 9, y, b + 9, y - 3, 10, B1, B2); for (const [y0, y1, x0, x1] of [[554, 446, 160, 240], [434, 316, 170, 228], [304, 196, 226, 188]]) plank(x0, y0, x1, y1, 6, RU[3], B1);
      plank(98, 250, 352, 34, 14, B1, B2); ctx.strokeStyle = RU[1]; ctx.lineWidth = 2; for (const [x0, y0, x1, y1] of [[202, 48, 340, 44], [202, 48, 106, 240], [340, 44, 254, 118]]) { ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); } blob(RU[2], 342, 44, 13, 13); blob(RU[1], 344, 42, 8, 8); blob(RU[3], 343, 43, 3, 3); blob(RU[2], 202, 48, 11, 11);
      cutStone(76, 244, 46, 40, r); ctx.strokeStyle = RU[2]; ctx.lineWidth = 8; ctx.beginPath(); ctx.ellipse(204, 516, 32, 32, 0, 0, TAU); ctx.stroke(); ctx.strokeStyle = RU[0]; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(204, 516, 35, -2.0, 0.1); ctx.stroke(); for (let i = 0; i < 6; i++) { const a = i * TAU / 6 + 0.3; plank(204, 516, 204 + Math.cos(a) * 42, 516 + Math.sin(a) * 42, 4, RU[2], RU[1]); } blob(RU[3], 204, 516, 9, 9);
      box(RU[2], 118, 636, 176, 164); box(RU[0], 118, 636, 176, 2.4); cutStone(40, 604, 74, 40, r); cutStone(284, 612, 58, 32, r); } },
  load: { w: 92, h: 300, draw() {   // the block it was lifting when the last man went home
      const r = envRng(5); ctx.strokeStyle = RU[1]; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.moveTo(46, 0); ctx.lineTo(46, 176); ctx.stroke(); blob(RU[2], 46, 178, 8, 8); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(12, 224); ctx.lineTo(46, 184); ctx.lineTo(80, 224); ctx.stroke(); cutStone(8, 222, 76, 58, r); ctx.strokeStyle = RU[1]; ctx.lineWidth = 2.4; for (const x of [22, 70]) { ctx.beginPath(); ctx.moveTo(x, 222); ctx.lineTo(x, 281); ctx.stroke(); } } },
  obelisk: { w: 470, h: 330, draw() {   // begun and never raised: it lies on its blocks, the point to the left, light under it. Feet at 170
      const r = envRng(41); envPoly(RU[2], [0, 184, 20, 160, 86, 152, 130, 162, 300, 158, 340, 146, 430, 140, 470, 176, 470, 330, 0, 330]); envPoly(RU[1], [300, 158, 340, 146, 430, 140, 452, 160, 430, 162, 340, 166]); cutStone(96, 118, 46, 40, r); cutStone(218, 100, 50, 60, r); cutStone(346, 74, 58, 74, r);
      ctx.save(); ctx.translate(18, 110); ctx.rotate(-0.17); envPoly(RU[2], [0, -4, 40, -25, 430, -42, 430, 22, 40, 13]); envPoly(RU[1], [40, -25, 430, -42, 430, -8, 40, -4]); envPoly('#b7a4cf', [0, -5, 40, -26, 430, -43, 430, -38, 42, -21]); envPoly(RU[0], [0, -4, 40, -25, 40, -5]); envPoly(RU[3], [0, -4, 40, -5, 40, 13]); through(() => { for (let i = 0; i < 6; i++) envGlass(92 + i * 52, -6 - i * 2.1, 15, 20, '#000'); }); for (let i = 0; i < 5; i++) box(RU[3], 116 + i * 52, -14 - i * 2.1, 4, 18); ctx.restore();
      plank(452, 178, 398, -2, 9, RU[2], RU[1]); plank(388, 178, 426, 2, 9, RU[2], RU[1]); ctx.strokeStyle = RU[1]; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(410, 12); ctx.lineTo(372, 60); ctx.moveTo(410, 12); ctx.lineTo(414, 48); ctx.stroke(); cracks(r, 40, 172, 380, 20, 4); } },
  stack: { w: 170, h: 330, draw() { const r = envRng(19); cutStone(18, 122, 66, 50, r); cutStone(88, 116, 68, 56, r); cutStone(40, 70, 74, 50, r); cutStone(60, 30, 48, 40, r); ctx.strokeStyle = RU[1]; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(62, 30); ctx.lineTo(60, 72); ctx.moveTo(102, 30); ctx.lineTo(104, 70); ctx.stroke(); box(RU[2], 6, 168, 160, 162); box(RU[1], 6, 168, 160, 2); } },
};
function pegs(p) {   // the rich tier's face: chalk-blue pegs, driven in where the next cut would have been. The other faces only show the teeth of the saw
  const best = LAND.best.includes(p.i); for (let x = 22; x < p.w - 18; x += 7) box('rgba(36,20,38,.34)', x, 4 + (x % 3), 1.6, 13); if (!best) return;
  for (let x = 40, i = 0; x < p.w - 30; x += 34, i++) { if (ROPES.some(q => q.top === p && Math.abs(q.x - p.x - x) < 14)) continue; blob(envST[4], x, 11.5, 5.4, 5.8); blob(i % 4 ? '#233f69' : '#455768', x, 11.2, 3.3, 3.7); }
}
// the hours of the two: day, dusk, night. Lightness was set first (lab/v12/arenas/tools/light.mjs): the picture behind you at most 56, the lit lip of a slab at least 2 above it. They are made of the same fields as HOURS
const HOURS_DIAL = [
  { name: 'glaze', pole: -2, gate: '#5474ff', haze: 0.17, sky: ['#04262f', '#075563', '#1698a8', '#8fd6c4', '#c79d58', '#1a1712'], glow: ['#f8e6b0', 0.17], key: [1.40, 1.12, 0.70], far: [1.16, 0.94, 0.56], shaft: ['#efe9c6', 0.19], dust: ['#4a7a74', 0.50], fire: 0.55, air: [0.06, 0.095, 0.085], star: 0.06, sand: '#f3e7c2', wind: 0.55, stone: ['#f2e4bc', 0.70], shade: ['#2a5c5e', 0.58], ramp: ['#041418', '#1c5a60', '#c2c498', '#fff3d6'], keyK: 0.34, keep: 0.75, exp: 0.86, bloom: 0.31, vig: 0.60, rim: '#fff0c8' },
  { name: 'coral', pole: 0, gate: '#6f8cff', haze: 0.20, sky: ['#0a0e20', '#1f2c5a', '#6c5688', '#ee7f5c', '#b0604c', '#1c1218'], glow: ['#ffa27c', 0.18], key: [1.34, 0.88, 0.70], far: [1.16, 0.74, 0.56], shaft: ['#ffc8a4', 0.18], dust: ['#8c5048', 0.55], fire: 1, air: [0.10, 0.052, 0.050], star: 0.8, sand: '#fbd9b8', wind: 1, stone: ['#ffd0ac', 0.66], shade: ['#34405e', 0.60], ramp: ['#0c0a1a', '#50405f', '#e58a6a', '#ffeeda'], keyK: 0.50, keep: 0.75, exp: 0.98, bloom: 0.40, vig: 0.62, rim: '#ffd8b8' },
  { name: 'silver', pole: 2.6, gate: '#7c9cff', haze: 0.13, sky: ['#010b0c', '#04231f', '#0c4e4a', '#3ba892', '#24766a', '#061514'], glow: ['#c8f0e4', 0.20], key: [0.58, 1.10, 1.02], far: [0.24, 0.96, 0.76], shaft: ['#b4f0e0', 0.17], dust: ['#2a5a58', 0.55], fire: 1.35, air: [0.035, 0.075, 0.075], star: 1.5, sand: '#e2f7ec', wind: 1.2, stone: ['#c0f0e2', 0.60], shade: ['#174a4c', 0.62], ramp: ['#02110e', '#0a4c48', '#5ec2aa', '#f0fff6'], keyK: 0.48, keep: 0.95, exp: 1.05, bloom: 0.46, vig: 0.80, rim: '#dcfff4' },
], HOURS_QUARRY = [
  { name: 'moss', pole: -1, gate: '#5474ff', haze: 0.19, sky: ['#0f1a0a', '#28421a', '#5f8638', '#ccbf6c', '#98944a', '#1b190e'], glow: ['#fff2b4', 0.18], key: [1.28, 1.18, 0.66], far: [0.94, 1.06, 0.44], shaft: ['#f4f0b8', 0.22], dust: ['#66744a', 0.52], fire: 0.55, air: [0.075, 0.09, 0.05], star: 0.06, sand: '#f2efc4', wind: 0.55, stone: ['#eeeab4', 0.70], shade: ['#44562e', 0.60], ramp: ['#0a0f06', '#40581e', '#bec064', '#fdf6d4'], keyK: 0.54, keep: 0.75, exp: 0.86, bloom: 0.31, vig: 0.60, rim: '#fbf6c4' },
  { name: 'chalk', pole: 0, gate: '#7088ff', haze: 0.22, sky: ['#0b0917', '#292046', '#6a5488', '#dba692', '#8e6a78', '#17111d'], glow: ['#f8d8b8', 0.17], key: [1.14, 1.04, 0.96], far: [1.06, 0.84, 0.74], shaft: ['#f0d8c0', 0.17], dust: ['#7c5f6c', 0.55], fire: 1, air: [0.084, 0.062, 0.070], star: 0.8, sand: '#f4e2cc', wind: 1, stone: ['#ecd8c8', 0.64], shade: ['#463c5c', 0.60], ramp: ['#0c0816', '#483a5e', '#cfa08e', '#fff1e4'], keyK: 0.50, keep: 0.75, exp: 1.0, bloom: 0.40, vig: 0.62, rim: '#f6e4d4' },
  { name: 'fern', pole: 2, gate: '#7c9cff', haze: 0.14, sky: ['#030903', '#0b1e10', '#244c2f', '#6f9466', '#41704a', '#08140a'], glow: ['#d8f4b8', 0.19], key: [0.64, 1.06, 0.76], far: [0.44, 0.96, 0.56], shaft: ['#d0f0b0', 0.17], dust: ['#345a3c', 0.55], fire: 1.35, air: [0.04, 0.075, 0.045], star: 1.5, sand: '#e8f6d0', wind: 1.2, stone: ['#ccf0b8', 0.58], shade: ['#1e4a30', 0.62], ramp: ['#040d06', '#1a4a2c', '#8cba80', '#f6ffec'], keyK: 0.48, keep: 0.95, exp: 1.05, bloom: 0.46, vig: 0.80, rim: '#e6ffd0' },
];
const THEMES = {
  court: { hours: HOURS, dunes: DUNES.map(d => [...d]), city: cityArt, wall() { envDrawWall(); wallDress(); }, banner, ruins: RUINS, cuts: CUTS, stands: STANDS, hang: HANG, birds: FLOCK.map(b => [b.d, b.x, b.y]), tone: {}, tier: null },
  dial: { hours: HOURS_DIAL, dunes: [[0.08, 0, 0.372, 24, 0.08, 0.60, 190], [0.13, 300, 0.402, 20, 0.13, 0.40, 160], [0.19, 90, 0.440, 16, 0.19, 0.22, 130]], city: DIAL_CITY, wall: DIAL_WALL, banner: DIAL_BANNER, ruins: DIAL_RUINS, cuts: { pointer: [[186, 34, 250, 180], [140, 176, 244, 360], [92, 356, 234, 560], [0, 556, 300, 770]], hours: [[0, 44, 430, 190]] },
    stands: [['mark', 96], ['pointer', 330], ['stump', 470], ['hours', 820], ['mark', 1062], ['stump', 1180]], hang: [], birds: [[1, 346, 436], [-1, 366, 440], [-1, 90, 676], [1, 800, 722], [-1, 852, 720], [1, 1056, 676]], tone: { wall: { sat: 0.42, r: 0.36, g: 0.33, b: 0.46 }, wallF: { sat: 0.30, r: 0.30, g: 0.26, b: 0.42 }, city: { r: 0.62, g: 0.54, b: 0.78 }, bans: { sat: 0.7, r: 0.6, g: 0.6, b: 0.6 }, stone: { r: 0.100, g: 0.086, b: 0.112 }, leg: { r: 1.30, g: 1.14, b: 1.32 } }, tier: p => { if (LAND.best.includes(p.i)) glaze(p); } },
  quarry: { hours: HOURS_QUARRY, dunes: [[0.08, 0, 0.372, 58, 0.08, 0.60, 96], [0.13, 300, 0.402, 46, 0.13, 0.40, 84], [0.19, 90, 0.440, 34, 0.19, 0.22, 70]], city: QUARRY_CITY, wall: QUARRY_WALL, banner: QUARRY_BANNER, ruins: QUARRY_RUINS, cuts: { crane: [[92, 26, 360, 260], [60, 226, 262, 420], [140, 416, 274, 606], [30, 598, 350, 800]] },
    stands: [['stack', 60], ['crane', 330], ['obelisk', 760], ['stack', 1130]], hang: [['load', 482, 246]], birds: [[1, 236, 454], [-1, 330, 404], [1, 700, 712], [-1, 820, 700], [1, 60, 860], [-1, 1140, 862]], tone: { wall: { sat: 0.30, r: 0.36, g: 0.32, b: 0.44 }, wallF: { sat: 0.24, r: 0.30, g: 0.25, b: 0.42 }, city: { r: 0.58, g: 0.50, b: 0.74 }, bans: { sat: 0.6, r: 0.6, g: 0.55, b: 0.62 }, stone: { r: 0.092, g: 0.082, b: 0.108 }, leg: { r: 0.52, g: 0.47, b: 0.57 } }, tier: pegs },
};
let TH = THEMES.court; const themeNow = () => THEMES[MAPS[LAND.k].theme] || THEMES.court, tone = (k, o) => TH.tone[k] ? { ...o, ...TH.tone[k] } : o;
function putOn(th) { TH = th; th.dunes.forEach((d, i) => { DUNES[i] = d; }); FLOCK.forEach((b, i) => { [b.d, b.x, b.y] = th.birds[i]; b.gone = b.back = -99; }); }      // the numbers the frame loop reads. The pictures follow in building()
const WHOLE = [[0, 0, 1, 1]], AIRY = 0.62;
const slices = q => (q.cuts || WHOLE).map(([a, b, c, d]) => { const U = q.u1 - q.u0, V = q.v1 - q.v0; return { x: q.x + a * q.w, w: (c - a) * q.w, y0: q.y + b * q.h, y1: q.y + d * q.h, u0: q.u0 + U * a, u1: q.u0 + U * c, v0: q.v0 + V * b, dv: V / q.h }; });
function ruins(rx, ry, swing) {   // what is under the sand is not drawn
  const h = D2.haze, foot = GROUND + 8 - ry; for (let i = 0; i < RUINED.length; i++) { const q = RUINED[i]; if (Math.abs(q.x + rx + q.w / 2 - G.cam.x) > (W / SCALE + q.w) / 2 + 30) continue; const cuts = q.parts || (q.parts = slices(q)), way = swing(q), rip = q.ripple ? 2.6 * SCALE * D2.windK : 0;
    for (let j = 0; j < cuts.length; j++) { const c = cuts[j], y1 = c.y1 < foot ? c.y1 : foot; if (y1 > c.y0) pic('near', tex.arena, X(c.x + rx), Y(c.y0 + ry), c.w * SCALE, (y1 - c.y0) * SCALE, AIRY, 0, 0, rip, way, h[0], h[1], h[2], c.u0, c.v0, c.u1, c.v0 + (y1 - c.y0) * c.dv); } }
}
function drawArena(t) {
  const half = W / SCALE / 2 + 60, vis = (x, m) => Math.abs(x - G.cam.x) < half + m, swing = q => q.s ? (q.s.a + (q.s.held ? 0 : breeze(q.s, t) * (q.gale || 0) * D2.windK)) * SCALE : 0, x0 = G.cam.x - half, x1 = G.cam.x + half, items = l => { for (let i = 0; i < l.length; i++) { const q = l[i]; if (q.x < x1 && q.x + q.w > x0) stand(q, 0, swing(q)); } };   // whatever is off the screen does not even swing
  const dk = DECK, rx = (G.cam.x - WW / 2) * (1 - DEEP), ry = (G.cam.y - 745) * (1 - DEEP);
  for (const g of GATES) if (vis(g.x, 60)) wf(g.x, g.y - GATE.cy, 84, 104, INKY, 0.92, 0, S_SHADE, 0, 0);   // a gate stands in a recess: the shade behind it is what draws its hoop, so it need not shine as brightly as you do. Before all the stone, so that the stone is one batch
  ruins(rx, ry, swing); stand(SPOT.pil0); stand(SPOT.pil1); deckChains().forEach((s, i) => stand(SPOT.chain, i * (dk.w - 23), 0, 0, s.a * SCALE)); items(BEHIND); for (const p of P) if (!p.ground) stand(SPOT['tier' + p.i]); stand(SPOT.floor);
  items(BEFORE); birds(t, rx, ry); breath();
  const pl = G.player, cool = G.mode === 'play' && pl && pl.gateCd > 0;
  if (TIERS[L.tier].motes > 1) for (const g of GRAINS) { if (!vis(g.x, 0)) continue; const k = Math.pow(0.5 + 0.5 * Math.sin(t * 1.7 + g.ph + G.cam.x * 0.05), 8); if (k < 0.06) continue; const d = LOOK.haloK > 0 && pl ? (g.x - pl.x) * (g.x - pl.x) / 16000 : 9; wf(g.x, g.y, 1.7, 1.7, D2.moon, k * (0.5 + 1.6 * Math.exp(-d)) * Math.exp(-(g.y - GROUND) / 60), 0, S_GLOW, 0, 1); }   // grains of the floor that catch the light
  for (const g of GATES) { if (!vis(g.x, 60)) continue; let use2 = 0; for (const e of G.gateFx) if (e.i === g.i) use2 = Math.max(use2, 1 - (t - e.t) / 0.45); const k = cool ? 0.28 : 1; wf(g.x, g.y - GATE.cy, GATE.rx, GATE.ry, D2.gate, (L.castGL ? 0.46 : 0.34) * k + use2 * 1.7, 0, S_PANE, g.dir * 0.9, 1); wf(g.x, g.y - GATE.cy, 74, 84, D2.gate, 0.10 * k + use2 * 0.3, 0, S_GLOW, 0, 1); }
  // fire
  const fire = (x, y, s, ph, k) => { wf(x, y - s * 1.0, s * 1.5, s * 2.0, D2.torch, 1.45 * k, clamp(gustAt(x, y) * 1.5, -1, 1) + Math.sin(t * 2.3 + ph) * 0.06 * D2.windK, S_FLAME, ph % 5, 1); wf(x, y - s, s * 7, s * 7, D2.torch, (0.12 + flick(t, ph) * 0.015) * k, 0, S_GLOW, 0, 1); };
  for (const x of [11, WW - 11]) for (const y of [380, 680]) if (vis(x, 60)) { fire(x, y - 7, 8.5, y, 0.72); for (let j = 0; j < 4; j++) { const q = (t * 0.45 + j / 4 + y * 0.37) % 1; wf(x + Math.sin(q * 7 + j * 2 + y) * 9 + q * q * 26 * gustAt(x, y - 60), y - 20 - q * 70, 2.2, 2.2, D2.torch, (1 - q) * 3, 0, S_GLOW, 0, 1); } }
  for (const p of PROPS) if (p.kind === 'lamp' && vis(p.x, 30)) fire(p.x, p.y - 31.5 * p.s, 4.6 * p.s, p.ph, 0.48);
  for (let i = 0; i < 2; i++) { const f = LANTERN[i], s = deckLamps()[i], a = s.a + breeze(s, t) * 0.9 * D2.windK; fire(dk.x + dk.w * f + a * 0.62, dk.y + 66.5, 4.4, f * 9, 0.9);
    if (TIERS[L.tier].live && D2.at > 1.2) for (let j = 0; j < 2; j++) { const an = t * (3.1 + j * 1.3) + j * 2.6 + f * 7, r = 13 + 6 * Math.sin(t * 1.7 + j * 4 + f * 5); wf(dk.x + dk.w * f + Math.cos(an) * r, dk.y + 62 + Math.sin(an * 1.31) * r * 0.7, 2, 2, D2.lamp, 1.5 * Math.min(1, (D2.at - 1.2) * 2) * (0.6 + 0.4 * Math.sin(t * 39 + j * 2)), 0, S_GLOW, 0, 1); } }   // moths, once it is dark
  // sand that never stops running
  for (const s of envTRICKLES) { const on = s.main ? 0.8 : clamp(Math.sin(t * 0.4 + s.x) * 3 - 0.9, 0, 1); if (on <= 0 || !vis(s.x, 0)) continue; const len = s.y1 - s.y0, n = Math.round(len / 40); wf(s.x, s.y0 + len / 2, len / 2, 2.2, SAND, 0.10 * on, Math.PI / 2, S_BEAM, 0, 1); for (let j = 0; j < n; j++) { const q = (t * 0.8 + j / n + s.x * 0.01) % 1; wf(s.x + Math.sin(j * 7.3) * 0.7, s.y0 + q * q * (len - 8), 5 + q * 7, 1.6, SAND, (0.55 - q * 0.2) * on, Math.PI / 2, S_BEAM, 0, 1); } wf(s.x, s.y1 - 2, 20, 5, SAND, 0.14 * on, 0, S_GLOW, 0, 1); }
}
const SMOKE = [0, 0, 0], INKY = [0.01, 0.0, 0.02], JEWEL = { sz: 0, y: 0, i: 0, a: 1 }, GEMS = { cv: null, n: 0, u: 0 };   // GEMS: sixteen turns of one stone, painted once
function turn(p) {   // where a loose jewel is in its spin
  const f = p.life < JEWEL_FADE ? clamp(p.life / JEWEL_FADE, 0, 1) : 1; JEWEL.a = f < 1 ? (0.4 + 0.6 * f) * (Math.sin(p.life * (10 + (1 - f) * 22)) > 0 ? 1 : 0.3) : 1; JEWEL.sz = (9.5 + Math.min(3, (p.v || 1) - 1) * 1.5) / 9.5 * GEMS.u;
  JEWEL.y = p.y - 14 + (p.grounded ? Math.sin(p.bob) * 3 : 0); JEWEL.i = Math.floor((((p.bob * TAU / 6 / Math.PI) % 1) + 1) % 1 * 16) & 15; return JEWEL;
}
function drawCast(t) {   // everything the GPU adds round the cast; the bodies themselves only when they are on its sheet
  const pl = G.player, half = W / SCALE / 2 + 40, foot = (x, y, r) => { if (Math.abs(x - G.cam.x) < half) wf(x, y + 2, r * 1.25, r * 0.34, INKY, 0.85, 0, S_SHADE, 0, 0); }, onGPU = L.castGL;
  for (const b of G.flying) wf(b.x, b.y, 44, 44, D2.fuse, 0.55, 0, S_GLOW, 0, 1);
  for (const m of G.monsters) foot(m.x, m.y, m.r * 1.5); for (const b of G.bombs) if (b.tele <= 0 && b.grounded) foot(b.x, b.y, 11); for (const p of G.pickups) if (p.grounded) foot(p.x, p.y, 8);
  for (const h of heaps.values()) wf(h.x / h.n, h.y / h.n - 14, 26 + Math.min(h.n, 8) * 3, 26 + Math.min(h.n, 8), D2.jewel, 0.11 * Math.min(1.7, Math.sqrt(h.k)), 0, S_GLOW, 0, 1);
  for (const f of G.fighters) if (f.grounded && f.burrowT <= 0) foot(f.x, f.y, 16);
  if (pl && LOOK.haloK > 0) { const cy = pl.y - 34, br = 0.94 + 0.06 * Math.sin(t * 2.6), low = pl.burrowT > 0 ? 0.4 : pl.inv > 0 && pl.stun <= 0 && Math.floor(t * 18) % 2 ? 0.5 : 1;   // (dimmer on the frames the painter blinks you out) your halo goes behind everybody: whoever stands next to you is drawn against it, not washed by it
    wf(pl.x, cy, 56, 62, D2.player, LOOK.haloK * 0.80 * br * low, 0, S_GLOW, 0, 1);
  }
  const haze = (x, y, rx, ry, k) => { if (Math.abs(x - G.cam.x) < half + 40) wf(x, y, rx, ry, D2.shaft, k, 0, S_GLOW, 0, 1); };   // a breath of lit mist behind the dark actors, so their outline always has something to stand against
  for (const m of G.monsters) if (m.type === 'golem' || m.type === 'beetle') haze(m.x, m.y - m.r, m.r * 2.6 + 14, m.r * 2 + 12, m.type === 'golem' ? 0.16 : 0.07); for (const f of G.fighters) if (f !== pl && f.burrowT <= 0) haze(f.x, f.y - 32, 66, 62, 0.13); for (const b of G.bombs) if (b.tele <= 0) haze(b.x, b.y - 14, 34, 32, 0.15);
  for (const m of G.monsters) if (m.type === 'scarab' && Math.abs(m.x - G.cam.x) < half + 60) {   // the rare one is gold: by day it glints, at night it is a light that runs
    const n = clamp(1.7 - Math.abs(D2.at - 2) * 1.3, 0.22, 1) * beastLight(m, 18).k /* BEASTS */; wf(m.x, m.y - 15, 74, 56, D2.lamp, 0.62 * n, 0, S_GLOW, 0, 1); wf(m.x, m.y - 15, 34, 28, D2.lamp, 0.9 * n, 0, S_GLOW, 0, 1);
    for (let j = 0; j < 7; j++) { const q = (t * 1.7 + j * 0.143) % 1; wf(m.x - m.dir * (12 + q * 70), m.y - 10 - Math.sin(j * 2.3 + q * 4) * 9 - q * 7, 3.4 * (1 - q * 0.6), 3.4 * (1 - q * 0.6), D2.torch, (1 - q) * 3.2 * n, 0, S_GLOW, 0, 1); }
  }
  for (const m of G.monsters) if (weakFor(pl, m)) wf(m.x, m.y - m.r, m.r * 1.5 + 26, m.r * 1.5 + 26, D2.teal, 0.10, 0, S_GLOW, 0, 1);
  const beast = q => { const m = q.m; put(bent(q.c, m), { recv: m.type === 'golem' ? 0.8 : 1.15, moon: m.type === 'golem' ? 0.5 : 0.75, sat: 0.95, r: m.type === 'golem' ? 0.72 : 1, b: m.type === 'golem' ? 1.1 : 1, rim: m.type === 'golem' ? 1.7 : 1.2, relief: 0.8, noao: 1, emis: (m.type === 'golem' ? 0.05 : 0.13) + (m.flash > 0.06 ? 0.8 : 0), glow: m.type === 'imp' ? 0.16 : m.type === 'scarab' ? 0.3 : m.type === 'golem' ? 0.2 : 0.03, ...beastLook(m) /* BEASTS */ }); }; if (onGPU) for (const q of CAST.mon) if (!(q.m.atkCd > 1)) beast(q);
  if (onGPU) for (const p of CAST.pick) { const q = turn(p); back(tex.gems, X(p.x - q.sz / 2), Y(q.y - q.sz / 2), q.sz * SCALE, q.sz * SCALE, 0, 0.1, 0, q.i / 16, 0, (q.i + 1) / 16, 1, q.a); }
  if (onGPU) { for (const q of CAST.bomb) put(q.c, { recv: 1.1, emis: 0.10, sat: 1, rim: 1.0, glow: 0.45, noao: 1 });
    if (under.on) spr(tex.under, 0, 0, W, H, { emis: 0.9, recv: 0.25, a: 0.85 });
    for (const q of CAST.fight) if (q.f !== pl) put(q.c, { recv: 0.75, moon: 0.7, emis: 0.17, sat: 1.0, rim: 1.4, glow: 0.05, noao: 1, relief: 0.8 }); }
  // you: a trail of light, a halo in the haze, then the body lit from inside
  if (pl) {
    if (LOOK.haloK > 0) { const last = trail[0]; if (last && (last.t > t || Math.hypot(last.x - pl.x, last.y - pl.y) > 70)) trail.length = 0;   // a teleport or a new round starts a new trail
    if (!trail[0] || trail[0].t !== t) trail.unshift({ x: pl.x, y: pl.y, t }); while (trail.length && t - trail[trail.length - 1].t > 0.34) trail.pop(); if (trail.length > 48) trail.length = 48;
    for (let i = 1; i < trail.length; i++) { const a = trail[i - 1], b = trail[i], d = Math.hypot(a.x - b.x, a.y - b.y); if (d < 0.6) continue; const q = 1 - (t - b.t) / 0.34, an = Math.atan2(a.y - b.y, a.x - b.x); wf((a.x + b.x) / 2, (a.y + b.y) / 2 - 24, d * 0.75, 17 * q, D2.halo, 0.30 * q * q, an, S_BEAM, 0, 1); } }
    if (onGPU) { const pq = CAST.fight.find(q => q.f === pl); if (pq) put(pq.c, { recv: 0.12, moon: 0.5, emis: LOOK.playerK * 0.62, sat: 1.2, rim: 1.0, glow: 0.04, noao: 1, relief: 0.7 }); }
    if (LOOK.haloK > 0 && pl.burrowT <= 0) for (let i = 0; i < 9; i++) { const q = (t * (0.5 + (i % 3) * 0.13) + i * 0.377) % 1, an = i * 2.4 + t * 0.9, r = 20 - q * 8; wf(pl.x + Math.cos(an) * r - pl.dir * (pl.moving ? q * 16 : 0), pl.y - q * 74, 2.6 * (1 - q * 0.5), 2.6 * (1 - q * 0.5), D2.halo, Math.sin(q * Math.PI) * 2.6, 0, S_GLOW, 0, 1); }   // rose sand that rises from your feet
  }
  if (onGPU) { for (const q of CAST.mon) if (q.m.atkCd > 1) beast(q); for (const q of CAST.fly) put(q.c, { recv: 0.35, emis: 0.16, sat: 1, rim: 1.2, glow: 0.45, noao: 1 }); for (const q of CAST.snare) put(q.c, { recv: 0.5, emis: 0.9, sat: 1, rim: 0.4, glow: 1, noao: 1 });
    for (const q of CAST.shot) put(q.c, { recv: 0.6, emis: 0.8, sat: 1, rim: 0.4, glow: 0.5, noao: 1 }); for (const q of CAST.gemf) put(q.c, { recv: 0.4, emis: 0.9, sat: 1, rim: 0.3, glow: 0.8, noao: 1 }); }
}

/* ---------- the cast on the 2D layer ----------
   Everybody is painted by the game's own painters into a cell of his own on a spare sheet, and that cell is put on #c. Two reasons:
     - a phone spends most of its time here. Safari carries out every curve of canvas 2D in a second process: about 800 a frame, twice the cost of our own
       JavaScript, and the same on every tier. Others are painted anew 10 to 30 times a second and moved 60 times. You are painted every frame, straight on #c.
     - light is painted over what is there and nowhere else (source-atop): a veil of night from the feet up, thinner where a fire is near, and behind the
       body the same shape again a hair toward the moon, as its rim. In a cell of his own that can never fall on his neighbour.
   What misses a beat is the heaviest frame, not the mean one. So the cast takes turns: rivals on one frame, scorpions and bombs on the next, and on the lighter tiers
   only half (or a third) of the scorpions at a time.
   Safari copies a whole canvas, by the processor, when it is written to while a picture of it may still be in use (seen in its graphics process: a sixth of all its work).
   So nobody is painted over: every turn takes the next sheet of a small ring, the one whose pictures nobody has looked at for two frames, and packs it from the top. */
const CELLS = new Map(), STAGE = [], VEIL = new WeakMap(), TINT = new Map(), LA = [0, 0, 0, 0];
const troupe = (w, h) => ({ w, h, ring: [], turn: 0, parts: 1, part: [] }), MEN = troupe(1024, 768), WILD = troupe(1024, 896), SELF = troupe(1024, 448), TAGGED = troupe(1024, 256), ALL = [MEN, WILD, SELF, TAGGED];
const partOf = (T, i) => T.part[i] || (T.part[i] = { T, i, at: -9, n: 0, cost: 0, every: 1, want: 0, go: false });   // who is painted on the same frame
const veilOf = c => { let g = VEIL.get(c); if (!g || g.step !== D2.coarse) { const v = D2.veil, s = i => `rgba(${v[i] | 0},${v[i + 1] | 0},${v[i + 2] | 0},${v[i + 3].toFixed(3)})`; g = c.createLinearGradient(0, 0, 0, 1); g.addColorStop(0, s(0)); g.addColorStop(0.40, s(4)); g.addColorStop(1, s(8)); g.step = D2.coarse; VEIL.set(c, g); } return g; };
function lightAt(x, y) {   // the light that falls on one actor, colour in LA[0..2] with its strongest part 1, strength in LA[3]
  let r = 0, g = 0, b = 0; for (let s = 0; s < 2; s++) { const A = s ? STILL : litA, n = s ? STILL.n : ln; for (let i = s ? 0 : 1; i < n; i++) { const o = i * LF, dx = A[o] - x, dy = A[o + 1] - y, R = A[o + 3], q = (dx * dx + dy * dy) / (R * R); if (q >= 1) continue; const k = (s ? D2.fireK : 1) * A[o + 7] * (1 - q) * (1 - q) / (1 + q * R * R / (A[o + 2] * A[o + 2]) * 0.55); r += A[o + 4] * k; g += A[o + 5] * k; b += A[o + 6] * k; } }   // s 0 skips entry 0: your own glow
  const m = Math.max(r, g, b, 1e-4); LA[0] = r / m; LA[1] = g / m; LA[2] = b / m; LA[3] = m; return m;
}
const tintNow = () => { const q = v => Math.round(Math.pow(v, 1 / 2.2) * 12), k = q(LA[0]) * 169 + q(LA[1]) * 13 + q(LA[2]); let s = TINT.get(k); if (!s) TINT.set(k, s = `rgb(${[LA[0], LA[1], LA[2]].map(v => Math.round(q(v) / 12 * 255)).join()})`); return s; };
function dusk(c, x, y, w, h, k) {   // night over whatever is painted inside this rectangle, and the colour of the nearest fire
  const m = Math.min(1, lightAt(x + w / 2, y + h * 0.6)); k *= 1 + 0.55 * L.orb.ring; c.globalCompositeOperation = 'source-atop'; c.save(); c.translate(x, y); c.scale(w, h); c.globalAlpha = k * (1 - 0.65 * m); c.fillStyle = veilOf(c); c.fillRect(0, 0, 1, 1); if (m > 0.12) { c.globalAlpha = 0.11 * m; c.fillStyle = tintNow(); c.fillRect(0, 0, 1, 1); } c.restore(); c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
}
// scorpions are painted with their own palette seen at night: the same tones, each one darkened by itself, so the shell keeps its contrast (a veil would flatten it) and no paint is spent on it
const NIGHT = { beetle: [0.70, 0.50, 0.66], imp: [1.00, 0.50, 0.60], golem: [0.44, 0.38, 1.00], scarab: [0.98, 0.74, 0.60] }, KINDS = Object.keys(NIGHT), NIGHTS = {}, tones0 = scorpionsTones;
function nightTones(type, state) {
  if (state === 3) return tones0(type, 3); if (NIGHTS.step !== D2.coarse) { for (const n in NIGHTS) delete NIGHTS[n]; NIGHTS.step = D2.coarse; } const k = type + state; if (NIGHTS[k]) return NIGHTS[k]; const T = tones0(type, state), o = {}, j = Math.max(0, KINDS.indexOf(type)) * 3, t = (NIGHT[type] || NIGHT.beetle).map((v, i) => v * D2.tone[j + i]);
  for (const n in T) { const g = n === 'hi' || n === 'accHi' || n === 'acc' ? 1.3 : 1; o[n] = '#' + lin(T[n]).map((v, i) => Math.round(255 * Math.pow(Math.min(1, Math.pow(v, 1.12) * t[i] * g), 1 / 2.2)).toString(16).padStart(2, '0')).join(''); } return NIGHTS[k] = o;
}
const MOONRIM = 'rim', bits = (...a) => a.reduce((n, v) => n * 2 + (v ? 1 : 0), 1), blankSheet = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d'); };
const settle = c => { const s = SCALE * DPR; c.setTransform(s, 0, 0, s, ox * DPR, oy * DPR); };   // world units on #c
function sheet(T) {   // the next sheet of the ring, empty, as big as this screen needs
  const N = T.parts + (T.parts > 1 ? 2 : 1), i = T.turn = (T.turn + 1) % N, k = near() * DPR, w = T.w * (T !== SELF && (k > 2.1 || W / SCALE > 900) ? 2 : 1); T.ring.length = Math.min(T.ring.length, N); let S = T.ring[i]; if (!S) S = T.ring[i] = { a: blankSheet(w, T.h), r: null, w, h: T.h, x: 0, y: 0, row: 0 };
  if (S.w !== w) { S.w = w; for (const q of [S.a, S.r]) if (q) q.canvas.width = w; } const used = S.y + S.row; for (const q of [S.a, S.r]) if (q && used) { q.setTransform(1, 0, 0, 1, 0, 0); q.globalAlpha = 1; q.clearRect(0, 0, S.w, used); } S.x = S.y = S.row = 0; return S;
}
function place(c, S) { if (S.x + c.w + 2 > S.w) { S.x = 0; S.y += S.row; S.row = 0; } if (S.y + c.h + 2 > S.h || c.w + 2 > S.w) return false; c.X = S.x; c.Y = S.y; c.S = S; S.x += c.w + 2; S.row = Math.max(S.row, c.h + 2); return true; }
function cellsRest() { for (const [who, c] of CELLS) if (tick - c.seen > 40) CELLS.delete(who); }
// T: his troupe, who, his place, how far he reaches (left, right, up, down), what he looks like now (sig: a change does not wait for his turn), every: seconds between paintings, his painter, how many curves that takes, his share of night, the colour of his rim
function stage(T, who, x, y, l, r, t, b, sig, every, draw, cost, shade, rim, lane) {
  const k = near() * DPR, L0 = Math.ceil(l * k), T0 = Math.ceil(t * k), w = L0 + Math.ceil(r * k), h = T0 + Math.ceil(b * k); let c = CELLS.get(who);
  if (!c) { let i = 0; for (let j = 1; j < T.parts; j++) if (partOf(T, j).n < partOf(T, i).n) i = j; CELLS.set(who, c = { T, who, i, at: -9, sig: -1, w: 0, h: 0, L0: 0, T0: 0, X: 0, Y: 0, S: null, ok: false, one: false }); }   // a newcomer joins the part with the fewest
  if (lane !== undefined) c.i = lane; if (c.i >= T.parts) c.i %= T.parts; c.quick = every < T.parts / 30 - 0.004; c.seen = tick; c.x = x; c.y = y; c.t = t; c.draw = draw; c.cost = cost; c.shade = shade; c.stale = false; c.next = [sig, w, h, L0, T0, rim]; const now = c.sig !== sig || c.w !== w || c.h !== h || c.rim !== rim || !c.S;
  for (const g of c.quick ? T.part : [partOf(T, c.i)]) { if (g.i >= T.parts) continue; g.n++; g.cost += cost; g.every = Math.min(g.every, c.quick ? T.parts / 30 : every); if (now) g.want = c.S && G.mode !== 'end' && !(T === MEN && (c.sig ^ sig) & 256) ? Math.max(g.want, 1) : 9; } STAGE.push(c); return c;   // whoever is quick is painted with every part of his troupe
}
const curtain = () => { STAGE.length = 0; for (const T of ALL) for (const g of T.part) { g.n = g.cost = g.want = 0; g.every = 1; g.go = false; } };
let stageAt = 0;
const PLENTY = 240;   // curves: what is painted anew on one frame, unless a single turn is more than that
function rehearse() {   // whose turn is it? The one who has waited longest, counted in beats of his own, then the next one if there is time for him too. Somebody with no picture yet never waits
  const main = ctx, now = G.clock, long = now - stageAt > 0.025, parts = []; stageAt = now; let load = 0; L.stats.painted = 0; L.stats.men = false;
  for (const T of ALL) for (const g of T.part) { if (!g.n || g.i >= T.parts) continue; parts.push(g); const since = now - g.at; if (since < 0) g.want = 9; else if (g.want < 9) g.want = since > 1 / 30 - 0.004 ? Math.max(since / g.every, g.want ? 1.5 : 0) : 0; }   // 1.5: his looks have changed
  let left = long ? PLENTY * 2 : PLENTY, first = true; for (const g of parts.filter(g => g.want > 0.9).sort((a, b) => (b.T === SELF ? 8 : b.want) - (a.T === SELF ? 8 : a.want))) if (first || g.cost <= left) { g.go = true; left -= g.cost; first = false; } for (const g of parts) if (g.want === 9 || L.pose) g.go = true;   // L.pose: everybody at once, for a still to be measured
  for (const g of parts) {
    if (!g.go) continue; const T = g.T, k = near() * DPR; g.at = now; if (T === MEN) L.stats.men = true; const S = sheet(T), q = S.a, mine = STAGE.filter(c => c.T === T && (c.i === g.i || c.quick || c.S === S || !c.S)).sort((a, b) => b.next[2] - a.next[2]); let rims = false;   // c.S === S: nobody may be left on a sheet that is wiped
    for (const c of CELLS.values()) if (c.S === S && !mine.includes(c)) c.S = null;   // and whoever is off the screen just now has lost his picture: he is painted at once when he comes back
    for (const c of mine) { c.stale = true; [c.sig, c.w, c.h, c.L0, c.T0, c.rim] = c.next; c.S = null; c.one = false; c.ok = place(c, S); if (!c.ok) { L.stats.restarts = (L.stats.restarts || 0) + 1; continue; } L.stats.painted++; load += c.cost; if (c.rim) rims = true;
      q.save(); q.beginPath(); q.rect(c.X, c.Y, c.w, c.h); q.clip(); q.setTransform(k, 0, 0, k, c.X + c.L0 - c.x * k, c.Y + c.T0 - c.y * k); q.lineJoin = q.lineCap = 'round'; ctx = q; try { q.save(); c.draw(); q.restore(); if (c.shade) c.shade(q); } finally { ctx = main; q.restore(); } }
    if (!rims) continue; if (!S.r) S.r = blankSheet(S.w, S.h); const e = S.r, d = Math.round(0.8 * DPR); e.setTransform(1, 0, 0, 1, 0, 0);
    for (const c of mine) { if (!c.ok || !c.rim) continue; c.one = L.tier === 'low'; const m = lightAt(c.x, c.y - c.t * 0.4), up = c.one ? d : 0; e.globalAlpha = 1; e.drawImage(q.canvas, c.X, c.Y + up, c.w - d, c.h - d, c.X + d, c.Y, c.w - d, c.h - d); e.globalCompositeOperation = 'source-atop'; e.fillStyle = D2.rimS; e.fillRect(c.X, c.Y, c.w, c.h); if (m > 0.15) { e.globalAlpha = Math.min(0.9, m * 1.2); e.fillStyle = tintNow(); e.fillRect(c.X, c.Y, c.w, c.h); } e.globalCompositeOperation = 'source-over'; if (c.one) { e.globalAlpha = 1; e.drawImage(q.canvas, c.X, c.Y, c.w, c.h, c.X, c.Y, c.w, c.h); } }      // one: on low the body is laid over its rim here, once a painting, and the two go to the screen as one copy instead of two on every frame. The same picture
  }
  L.stats.load = load;
}
function press(c, b) {   // FEEL: a beast that has just been struck, squashed about its feet. The cell stays as it is, only the copy is bent
  const z = SCALE / near(), x = (ox + c.x * SCALE) * DPR - c.L0 * z * b.sx, y = (oy + c.y * SCALE) * DPR - c.T0 * z * b.sy, w = c.w * z * b.sx, h = c.h * z * b.sy; ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (c.one) ctx.drawImage(c.S.r.canvas, c.X, c.Y, c.w, c.h, x, y, w, h); else { if (c.rim) ctx.drawImage(c.S.r.canvas, c.X, c.Y, c.w, c.h, x, y - 0.8 * z * DPR, w, h); ctx.drawImage(c.S.a.canvas, c.X, c.Y, c.w, c.h, x, y, w, h); } settle(ctx);
}
const struck = m => typeof IMPACT !== 'undefined' && IMPACT && IMPACT.live ? IMPACT.body(m) : null;
function enter(c) {   // on whole pixels: a copy between pixels would be a blurred one
  if (c.T === WILD && c.ok) { const b = struck(c.who); if (b && b.k) { press(c, b); return; } }   // FEEL
  if (!c.ok) { ctx.save(); c.draw(); ctx.restore(); return; } if (zooms()) { const z = SCALE / near(), d = 0.8 * SCALE / near(), x = (ox + c.x * SCALE) * DPR - c.L0 * z, y = (oy + c.y * SCALE) * DPR - c.T0 * z; ctx.setTransform(1, 0, 0, 1, 0, 0); if (c.one) { ctx.drawImage(c.S.r.canvas, c.X, c.Y, c.w, c.h, x, y, c.w * z, c.h * z); settle(ctx); return; } if (c.rim) ctx.drawImage(c.S.r.canvas, c.X, c.Y, c.w, c.h, x, y - d * DPR, c.w * z, c.h * z); ctx.drawImage(c.S.a.canvas, c.X, c.Y, c.w, c.h, x, y, c.w * z, c.h * z); settle(ctx); return; }
  const x = Math.round((ox + c.x * SCALE) * DPR) - c.L0, y = Math.round((oy + c.y * SCALE) * DPR) - c.T0, d = Math.round(0.8 * DPR); ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (c.one) { ctx.drawImage(c.S.r.canvas, c.X, c.Y, c.w, c.h, x, y, c.w, c.h); settle(ctx); return; } if (c.rim) ctx.drawImage(c.S.r.canvas, c.X, c.Y, c.w, c.h, x, y - d, c.w, c.h); ctx.drawImage(c.S.a.canvas, c.X, c.Y, c.w, c.h, x, y, c.w, c.h); settle(ctx);
}
const bombLit = b => { if (!(b.tele > 0)) { ctx.fillStyle = '#ffe2b0'; ctx.beginPath(); ctx.arc(b.x, b.y - 12 + (b.grounded ? Math.sin(b.bob) * 1.6 : 0), 14.4, 0, TAU); ctx.fill(); } bombDrawLying(b); };   // a bomb wears a pale edge all round, on every tier: it has to be seen in front of a dark ruin as well as in front of the sun
const HOOP = { cv: null, k: 0 };
function hoops() {   // the gates' brass hoops, on the sharp layer: painted once with the pane cut out of them, so that the light swirling behind shows through, then two copies a frame at most. The eye finds a gate by its hoop
  const k = near() * DPR, z = SCALE * DPR, half = W / SCALE / 2 + 40; if (HOOP.k !== k) {
    HOOP.k = k; const w = Math.ceil(72 * k) + 4, h = Math.ceil(100 * k) + 4, c = blankSheet(w, h), main = ctx, d = Math.max(1, Math.round(0.9 * DPR)); c.setTransform(k, 0, 0, k, 36 * k + 2, 90 * k + 2); c.lineJoin = c.lineCap = 'round'; ctx = c; try { envDrawGate(); } finally { ctx = main; }
    c.globalCompositeOperation = 'destination-out'; c.beginPath(); c.ellipse(0, -GATE.cy, GATE.rx - 2.8, GATE.ry - 2.8, 0, 0, TAU); c.fill(); c.globalCompositeOperation = 'source-atop'; const g = c.createLinearGradient(0, -86, 0, 6); g.addColorStop(0, 'rgba(74,34,120,.05)'); g.addColorStop(0.72, 'rgba(58,20,92,.32)'); g.addColorStop(1, 'rgba(18,6,38,.86)'); c.fillStyle = g; c.fillRect(-40, -92, 80, 104);
    const r = blankSheet(w, h); r.drawImage(c.canvas, 0, 0); r.globalCompositeOperation = 'source-in'; r.fillStyle = '#c3b0f4'; r.fillRect(0, 0, w, h); c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'destination-over'; for (const [u, v] of [[d, -d], [d, 0], [0, -d]]) c.drawImage(r.canvas, u, v); HOOP.cv = c.canvas; }   // the moon's side of the brass
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; for (const g of GATES) if (Math.abs(g.x - G.cam.x) < half) { if (z === k) ctx.drawImage(HOOP.cv, Math.round((ox + (g.x - 36) * SCALE) * DPR) - 2, Math.round((oy + (g.y - 90) * SCALE) * DPR) - 2); else ctx.drawImage(HOOP.cv, (ox + (g.x - 36) * SCALE) * DPR - 2 * z / k, (oy + (g.y - 90) * SCALE) * DPR - 2 * z / k, HOOP.cv.width * z / k, HOOP.cv.height * z / k); } settle(ctx);
}
const TAGS = []; let inkKey = 0;
function castOver() {
  const T = TIERS[L.tier], moon = T.rim ? MOONRIM : '', pl = G.player, half = W / SCALE / 2, seen = (x, m) => Math.abs(x - G.cam.x) < half + m, thrifty = L.tier === 'low' || L.tier === 'mini', high = H / SCALE / 2 + 24, shows = (x, y, l, up, down) => !thrifty || Math.abs(x - G.cam.x) < half + l + 12 && y + down > G.cam.y - high && y - up < G.cam.y + high, g0 = glow, s0 = shadow; const wild = GOV.test ? TIERS[GOV.test.to].wild : T.wild; WILD.parts = Math.max(1, Math.round(30 / wild));   // while the room for a richer tier is measured, scorpions are painted as often as it would paint them
  if (tick % 30 === 0) cellsRest(); curtain(); TAGS.length = 0; if (inkKey !== near() * DPR) { inkKey = near() * DPR; CELLS.clear(); for (const q of ALL) q.ring.length = 0; }
  const mon = [], bom = [], men = []; let me = null;
  for (const m of beastCast() /* BEASTS */) if (seen(m.x, 60)) {   // whoever bites, flashes, climbs out of the sand or runs like the gilded one is painted 30 times a second on every tier; the walk of the others is a cycle of seven to eleven pictures on the lighter ones
    const r = m.r * 1.5 + 28, weak = weakFor(pl, m), quick = m.type === 'scarab' || m.flash > 0 || m.grow < 1 || m.def.aggro && m.atkCd > 1.4 || Math.abs(m.kx) > 20 || beastBusy(m);   // BEASTS
    const cell = beastCell(m, r, m.r * 2 + 34, m.r * 0.5 + 28); if (!shows(m.x, m.y, cell[0], cell[2], cell[3])) continue;      // shows: on the light tiers nobody is painted whose cell lies wholly off the screen
    mon.push(stage(WILD, m, m.x, m.y, ...cell, bits(m.dir > 0, weak, m.daze > 0, m.chill > 0, m.idle, m.flash > 0.06), quick ? 1 / 30 : 1 / wild, () => drawMonster(m), beastCost(m), m.flash > 0.06 ? null : q => dusk(q, ...beastVeil(m)), moon, beastLane(m, WILD.parts))); }
  for (const b of G.bombs) if (seen(b.x, 50)) bom.push(stage(WILD, b, b.x, b.y, 52, 52, b.tele > 0 ? 146 : 62, 20, b.tele > 0 ? 1 : 0, 1 / wild, () => bombLit(b), 26, b.tele > 0 ? null : q => dusk(q, b.x - 17, b.y - 34, 34, 38, 0.12), moon));
  for (const f of G.fighters) if (f !== pl && seen(f.x, 110)) { const cell = reach(f); if (shows(f.x, f.y, cell[0], cell[2], cell[3])) men.push(nomad(f, moon, 1 / T.act)); } if (pl && T.you < 60) me = stage(SELF, pl, pl.x, pl.y, ...reach(pl), looks(pl), 1 / T.you, () => drawFighter(pl), 88, null, '');
  if (!L.hideTags) { for (const f of G.fighters) if (f !== pl && seen(f.x, 140)) tag(f); if (pl) tag(pl); }   // yours last: nobody's name covers it
  glow = noop; shadow = noop; scorpionsTones = nightTones; drawPart = 1;
  try {
    rehearse(); hoops(); trails(); ctx.globalAlpha = 1; for (const c of mon) if (!(c.who.atkCd > 1)) enter(c);
    for (const p of CAST.pick) { const q = turn(p); ctx.globalAlpha = q.a; ctx.drawImage(GEMS.cv, q.i * GEMS.n, 0, GEMS.n, GEMS.n, p.x - q.sz / 2, q.y - q.sz / 2, q.sz, q.sz); } ctx.globalAlpha = 1;   // loose jewels in front of the scorpions: they are what you are here for
    for (const c of bom) enter(c); for (const c of men) enter(c); if (me) enter(me); else if (pl) drawFighter(pl); for (const c of mon) if (c.who.atkCd > 1) enter(c); ctx.globalAlpha = 1;   // the sting and the fists come down in front of the one they hit
    for (const b of G.flying) bombArt(b.x, b.y, 11.5, 2, b.spin); for (const q of G.snares) fxDrawSnare(q); for (const q of G.shots) fxDrawShot(q); for (const p of G.parts) if (p.gem && !(p.delay > 0)) fxDrawFlyGem(p);
  } finally { glow = g0; shadow = s0; scorpionsTones = tones0; drawPart = 0; }
}
const reach = f => { const r = (f.swingT > 0 && (REACH[f.weapon.id] || 84) + 20) || 84; return [r, r, f.bomb ? 134 : 128, f.swingT > 0 ? 52 : 34]; }, looks = f => bits(f.dir > 0, f.grounded, f.stun > 0, f.bomb, f.burrowT > 0, f.ghostT > 0, f.chill > 0, f.onRope, G.mode !== 'end' && f.inv > 0 && Math.floor(G.clock * 18) % 2, f.swingT > 0, f.aimT > 0, feelWhite(f));   // FEEL
const nomad = (f, rim, every) => stage(MEN, f, f.x, f.y, ...reach(f), looks(f), f.swingT > 0 || f.aimT > 0 ? 1 / 30 : every, () => drawFighter(f), 88, q => dusk(q, f.x - 58, f.y - 92, 116, 100, 0.36), rim);   // a rival
function tag(f) {   // a name tag: a rival's is shaped again only when what it says changes, yours fifteen times a second for the little arrow that bobs over it
  const m = nomadsFx.get(f), row = nomadsTagRow.get(f) || 0, me = f === G.player; if (!m || G.mode !== 'play' || f.burrowT > 0 || f.x < 120 || f.x > WW - 120) { TAGS.push(f); return; }   // against the arena wall the tag stops and its nomad does not
  const u = clamp(10.5 / wide(), 12, 15) / 12, was = m.lift || 0, lift = was + (row - was) * 0.25, y = f.y - 108 - lift * 22 * u;
  const side = me ? 70 : 112 + (tagMarks(f) & 2 ? 8 : 0) + Math.max(0, f.name.length - 6) * 6, c = stage(TAGGED, m, f.x, y, side, me && comboOn(f) ? 96 : side, (me ? 34 : 15) * u, 15 * u, ((f.jewels * 2 + (f.bomb ? 1 : 0)) * 2 + (G.intro > 0 && !G.recount ? 1 : 0)) * 4 + (me ? comboOn(f) ? 1 : 0 : tagMarks(f)), G.clock - m.popT < 0.22 ? 1 / 30 : me ? 1 / 15 : 1, () => { m.lift = was; drawPart = 2; try { drawFighter(f); } finally { drawPart = 1; } }, 15, null, ''); c.lift = [m, lift, tagAlpha(f, y)]; TAGS.push(c);
}
// the GPU's light is all behind the cast now. What has to strike in front of it, the streak of a thrust and the burst where a blow lands, is a picture painted once per colour and added on top
const LUX = new Map();
function lux(kind, col) {
  const id = kind + col; let c = LUX.get(id); if (c) return c; c = document.createElement('canvas'); c.width = 128; c.height = kind === 'beam' ? 32 : 128; const x = c.getContext('2d'), grad = (g, a) => { g.addColorStop(0, `rgba(${a},1)`); g.addColorStop(0.35, `rgba(${a},.42)`); g.addColorStop(1, `rgba(${a},0)`); return g; }, q = fxParseCol(col), rgb = [q.r, q.g, q.b].map(Math.round).join();
  if (kind === 'beam') { for (const [a, h] of [[rgb, 15], ['255,250,252', 5]]) { x.save(); x.translate(64, 16); x.scale(1, h / 62); x.fillStyle = grad(x.createRadialGradient(18, 0, 0, 0, 0, 62), a); x.fillRect(-64, -64, 128, 128); x.restore(); } }
  else { x.translate(64, 64); x.fillStyle = grad(x.createRadialGradient(0, 0, 0, 0, 0, 34), rgb); x.fillRect(-64, -64, 128, 128); x.fillStyle = grad(x.createRadialGradient(0, 0, 0, 0, 0, 60), '255,250,246'); for (let i = 0; i < 4; i++) { x.rotate(Math.PI / 2); x.beginPath(); x.moveTo(-4.5, 0); x.quadraticCurveTo(-1.2, -14, 0, -62); x.quadraticCurveTo(1.2, -14, 4.5, 0); x.fill(); } }
  LUX.set(id, c); return c;
}
function frontLight() {
  const pl = G.player; ctx.globalCompositeOperation = 'lighter';
  for (const f of G.fighters) { const w = f.weapon; if (!(f.swingT > 0) || w.shot || tossing(f) || f.swingT / f.swingDur > 0.76 || !(w.id === 'daggers' || w.id === 'rod' || w.id === 'whip')) continue; const u = 1 - f.swingT / f.swingDur, me = f === pl, R = Math.min(w.reach || 74, 150) * 1.05, h = 12 + 10 * (1 - u); ctx.globalAlpha = Math.min(1, (me ? 1.6 : 0.8) * (1 - u * u) * (0.4 + 0.6 * u)); ctx.save(); ctx.translate(f.x + f.dir * R * 0.55, f.y - 27); ctx.scale(f.dir, 1); ctx.drawImage(lux('beam', me ? '#ffd3e2' : f.color), -R * 0.55, -h / 2, R * 1.1, h); ctx.restore(); }
  for (const p of G.parts) {
    if (p.delay > 0 || p.gem || !(p.k === 'burst' && p.r <= 60 || p.k === 'flash' && p.r <= 40 && !CALM && shakeK())) continue; const a = clamp(p.life / p.max, 0, 1), R = p.k === 'burst' ? p.r * (0.8 + 0.6 * fxOutCubic(1 - a)) : p.r * 1.7; ctx.globalAlpha = Math.min(1, a * 1.15) * away(p.x, p.y) * (p.k === 'burst' ? 0.9 : 0.75);
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot || 0); ctx.drawImage(lux('star', p.k === 'burst' && fxParseCol(p.color) ? p.color : '#ffd8c4'), -R, -R, R * 2, R * 2); ctx.restore();
  }
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
}
function drawBlasts() {   // the body of an explosion, painted after the stone and before the cast: whoever stands in it is a dark shape against the fire
  for (const p of G.parts) { if (p.delay > 0 || !(p.k === 'burst' && p.r > 60 || p.k === 'flash' && p.r > 40)) continue; const a = clamp(p.life / p.max, 0, 1), q = 1 - a, c = glc3(p.color);
    if (p.k === 'flash') { if (!CALM && shakeK()) wf(p.x, p.y, p.r * 1.5, p.r * 1.5, D2.fuse, a * 1.1 * shakeK(), 0, S_GLOW, 0, 1); continue; }
    const R = p.r * (0.7 + 0.6 * fxOutCubic(q)), z = a * a * a * (CALM ? 0.4 : 0.4 + 0.6 * shakeK()); wf(p.x, p.y, R * 1.2, R * 1.2, D2.blast, z * 1.35, p.rot, S_STAR, 9, 1); wf(p.x, p.y, R * 0.75, R * 0.75, c, z * 0.9, p.rot + Math.PI / 4, S_STAR, 14, 1); wf(p.x, p.y, R * 1.1, R * 1.1, D2.blast, z * 0.62, 0, S_GLOW, 0, 1); wf(p.x, p.y, 210, 185, D2.blast, a * 0.26, 0, S_GLOW, 0, 1);
  }
}
const tossing = f => f.swingDur > 0.156 && f.swingDur < 0.164;   // a bomb leaves the hand: throwBomb() borrows the swing for it, 0.16 s, which no weapon has
function drawEnergy(t) {
  const pl = G.player;
  for (const f of G.fighters) {   // the arc of a blow, in the light of whoever strikes
    if (!(f.swingT > 0) || f.weapon.shot || tossing(f)) continue; const u0 = 1 - f.swingT / f.swingDur; if (u0 < 0.24) continue; const u = (u0 - 0.24) / 0.76, me = f === pl, w = f.weapon, R = Math.min(w.reach || 74, 150) * (w.id === 'whip' ? 1 : 1.05), c = me ? D2.player : glc3(f.color), a = (me ? 2.4 : 1.1) * (1 - u * u) * (0.4 + u);
    if (w.id === 'staff') for (const s of [1, -1]) wf(f.x, f.y - 26, f.dir * s * 66, 60, c, a, f.dir * s * (-1.2 + u * 2.2), S_ARC, 0, 1); else if (w.id === 'daggers' || w.id === 'rod' || w.id === 'whip') wf(f.x + f.dir * R * 0.55, f.y - 27, R * 0.55 * f.dir, 5 + 5 * (1 - u), c, a * 1.2, 0, S_BEAM, 0.9, 1); else wf(f.x + f.dir * 6, f.y - 32, f.dir * R, R * 0.92, c, a, f.dir * (w.id === 'sickle' ? 0.6 - u * 1.75 : -1.15 + u * 1.75), S_ARC, 0, 1);
  }
  for (const b of G.flying) { const d = Math.hypot(b.vx, b.vy) || 1; wf(b.x - b.vx / d * 26, b.y - b.vy / d * 26, 30, 7, D2.fuse, 1.1, Math.atan2(b.vy, b.vx), S_BEAM, 1, 1); }
  for (const p of G.pickups) { const ph = (G.clock + p.bob * 0.2) * 1.4, i = Math.floor(ph) % 3, q = ph - Math.floor(ph), k = Math.sin(q * Math.PI), gy = p.y - 14; if (k > 0.05) wf(p.x + (i === 0 ? 9 : i === 1 ? -10 : 3), gy + (i === 0 ? -9 : i === 1 ? -3 : 9), 7 * k, 7 * k, [1, 0.9, 0.95], 1.5, q * 1.2, S_STAR, 26, 1);
    if (!p.grounded) { const d = Math.hypot(p.vx, p.vy) || 1, l = Math.min(22, d * 0.04); wf(p.x - p.vx / d * l, gy - p.vy / d * l, l + 4, 5, D2.jewel, 0.9, Math.atan2(p.vy, p.vx), S_BEAM, 1, 1); }
    if (p.pull) { const f = p.pull, dx = f.x - p.x, dy = f.y - 22 - gy, l = Math.hypot(dx, dy); wf(p.x + dx / 2, gy + dy / 2, l / 2, 2.6, [0.85, 0.92, 1], 1.1, Math.atan2(dy, dx), S_BEAM, 0, 1); } }
  for (const s of G.snares) wf(s.x, s.y, 34, 34, D2.teal, 0.4, 0, S_GLOW, 0, 1);
  const spark = (x, y, r, rot, k) => { const c = Math.cos(rot) * r * 0.82 - Math.sin(rot) * -r * 1.86, s = Math.sin(rot) * r * 0.82 + Math.cos(rot) * -r * 1.86, f = 0.75 + 0.25 * Math.sin(t * 31 + x * 0.1); wf(x + c, y + s, 24 * k * f, 24 * k * f, D2.fuse, 0.32, 0, S_GLOW, 0, 1); wf(x + c, y + s, 13 * k * f, 13 * k * f, [1, 0.7, 0.4], 1.9, t * 9, S_STAR, 34, 1); };
  for (const b of G.bombs) if (b.tele <= 0) spark(b.x, b.y - 12 + (b.grounded ? Math.sin(b.bob) * 1.6 : 0), 12.5, Math.sin(b.bob * 0.5) * 0.08, 1); for (const b of G.flying) spark(b.x, b.y, 11.5, b.spin, 1.5); for (const f of G.fighters) if (f.bomb && f.burrowT <= 0) spark(f.x, f.y - 77, 11, 0, 0.9);
  for (const b of G.bolts) {   // lightning: a jagged beam that jumps to a new shape a few times before it dies
    const a = clamp(b.life / 0.22, 0, 1) * 0.42, n = 6, k = Math.floor(t * 24), dx = b.x2 - b.x1, dy = b.y2 - b.y1, len = Math.hypot(dx, dy) || 1, h = i => { const v = Math.sin(i * 127.1 + k * 311.7 + b.x1) * 43758.5; return (v - Math.floor(v) - 0.5) * 24 * (i > 0 && i < n ? 1 : 0); }; let ax = b.x1, ay = b.y1;
    for (let i = 1; i <= n; i++) { const o = h(i), nx = b.x1 + dx * i / n - dy / len * o, ny = b.y1 + dy * i / n + dx / len * o, l = Math.hypot(nx - ax, ny - ay); wf((ax + nx) / 2, (ay + ny) / 2, l / 2 + 2, 7, [1, 0.78, 0.36], 2.6 * a, Math.atan2(ny - ay, nx - ax), S_BEAM, 0, 1); ax = nx; ay = ny; }
    for (const [x, y] of [[b.x1, b.y1], [b.x2, b.y2]]) wf(x, y, 24, 24, [1, 0.8, 0.45], 2 * a, k, S_STAR, 34, 1);
  }
  for (const p of G.parts) {
    if (p.delay > 0 || p.gem || Math.abs(p.x - G.cam.x) > W / SCALE / 2 + 120) continue;
    const a = clamp(p.life / p.max, 0, 1), q = 1 - a, c = glc3(p.color), hot = !SANDY.has(p.color), far = away(p.x, p.y);
    switch (p.k) {
      case 'flash': if (p.r <= 40) wf(p.x, p.y, p.r * 2.6, p.r * 2.6, [1, 0.84, 0.74], a * (CALM ? 0 : 1.8 * far * shakeK()), 0, S_GLOW, 0, 1); break;
      case 'burst': { if (p.r > 60) break; const R = p.r * (0.7 + 0.6 * fxOutCubic(q)), z = a * far; wf(p.x, p.y, R * 1.15, R * 1.15, c, z * 2.2, p.rot, S_STAR, 16, 1); wf(p.x, p.y, R * 0.7, R * 0.7, c, z * 1.5, p.rot + Math.PI / 4, S_STAR, 14, 1); break; }
      case 'star': wf(p.x, p.y, p.r * 1.7 * Math.sqrt(a), p.r * 1.7 * Math.sqrt(a), c, 2.4 * far * Math.min(1, a * 3), p.rot, S_STAR, 26, 1); break;
      case 'ring': { if (p.color === '#241426') break; const R = p.r + (p.r1 - p.r) * fxOutCubic(q); wf(p.x, p.y, R + p.lw, (R + p.lw) * (p.flat ? 0.3 : 1), hot ? c : D2.shaft, a * a * (hot ? (p.r1 > 60 ? (p.color === '#fff4dc' ? 0.35 : 0.95) : 1.6 * far) : 0.6), 0, S_RING, clamp(p.lw * (0.3 + 0.7 * a) / (R + p.lw), 0.02, 0.4), 1); break; }
      case 'in': case 'chip': { const sp2 = Math.hypot(p.vx, p.vy), an = p.k === 'in' || p.tumble || sp2 < 40 ? p.rot : Math.atan2(p.vy, p.vx), r = p.r * (0.55 + 0.45 * Math.sqrt(a)); if (hot) { wf(p.x, p.y, r * (1.5 + Math.min(2.6, sp2 / 130)), r * 0.95, c, 2.0 * Math.min(1, a * 3), an, S_BEAM, 0.8, 1); } else wf(p.x, p.y, r * 1.35, r, c, Math.min(1, a * 3.2), an, S_CHIP, 0, 0); break; }
      default: { const R = p.r * (0.6 + 0.9 * fxOutCubic(q)); if (hot) wf(p.x, p.y, R * 1.8, R * 1.8, c, 0.8 * a, 0, S_GLOW, 0, 1); else { for (let j = 0; j < 3; j++) SMOKE[j] = c[j] * 0.5 + D2.grit[j] * 0.42; wf(p.x, p.y, R * 1.55, R * 1.55, SMOKE, (p.still ? 0.42 : 0.62) * a * (2 - a), p.rot, S_DUST, p.rot, 0); } }   // smoke takes half its colour from the sand in the air of the hour: as painted it was a brown stain on a blue night
    }
  }
  shed(t); if (D2.at > 2.05) { const n = TIERS[L.tier].live ? 22 : 10, k = Math.min(1, (D2.at - 2) * 1.4); for (let i = 0; i < n; i++) { const u = (t * (0.16 + (i * 7 % 5) * 0.03) + i * 0.618) % 1, x = ((i * 0.381966) % 1) * W + Math.sin(t * 1.1 + i * 2.3) * 14, y = Y(GROUND) * (1 - u) + 10, r = 1.6 + (i % 3) * 0.7; fxq(x, y, r, r, D2.torch, 3.2 * k * Math.sin(u * Math.PI) * (0.6 + 0.4 * Math.sin(t * 9 + i)), 0, S_GLOW, 0, 1); } }   // at the end the air is full of cinders
  // motes that hang in the light, near and far
  for (const m of envMOTES) for (let j = 0; j < TIERS[L.tier].motes; j++) { const near = m.front, pf = near ? 1.15 : 0.6, x = (((m.u * W + j * 131 + t * m.sp * (near ? 22 : 13) - G.cam.x * pf * SCALE) % (W + 30)) + W + 30) % (W + 30) - 15, y = (((m.v * H + j * 217 + t * m.sp * 5 + Math.sin(t * 0.5 + m.ph + j) * 16 - G.cam.y * pf * SCALE) % H) + H) % H, r = m.s * (near ? 2.6 : 1.7); if (y > Y(GROUND) - 4) continue; const g = TIERS[L.tier].live ? lit(x, y) : 0; fxq(x, y, r * (1 + g * 0.25), r * (1 + g * 0.25), D2.shaft, (0.30 + 0.22 * Math.sin(t * 1.2 + m.ph + j)) * (near ? 1.3 : 0.9) * (g ? 2.6 : 0.9), 0, S_GLOW, 0, 1); }
}
function drawFore(t) {   // slides faster than the arena and always stays under the walking line, so it can never cover anyone
  const fw = 760 * SCALE * 1.45, fh = 190 * SCALE * 1.45, y = Math.max(H - fh * 0.86 - (G.cam.y - 745) * SCALE * 0.4, Y(GROUND) + 40 * SCALE), s = G.cam.x * 1.42 * SCALE; HUE = D2.fore; if (y < H) back(tex.fore, 0, y, W, fh, 0, 0, 0, s / fw, 0.003, (s + W) / fw, 0.4195);
  // the top corners: palm fronds, nearer than the arena. They draw back from whoever comes close. Not on an upright phone: there the panels lie over them, and all that showed was a few black tips
  const q = Math.min(1, W / 520) * 1.08, cw = 230 * q, ch = 250 * q, vw = Math.min(WW, W / SCALE) / 2, lx = -8 - Math.max(0, G.cam.x - vw) * 0.40 * SCALE, rx = W + 8 - cw + Math.max(0, WW - vw - G.cam.x) * 0.40 * SCALE; HUE = ONE; if (TIERS[L.tier].live && W > 520) for (let i = 0; i < 2; i++) { const x = i ? rx : lx, a = VEILED[i]; if (a > 0.02 && x < W && x + cw > 0) back(tex.fore, x, -14 - (G.cam.y - 700) * SCALE * 0.10 * (H < W ? 1 : 0), cw, ch, 0, 0, Math.sin(t * 0.8 + i * 2) * 3, (i ? 250 : 20) / 760, 198 / 450, (i ? 20 : 250) / 760, 448 / 450, a * 0.94); }
  HUE = ONE;
}
const VEILED = [1, 1];
function post(t) {
  const n = TIERS[L.tier].blooms; gl.disable(gl.BLEND); gl.bindVertexArray(quadV); use('pre'); let p = prog.pre, src = rt.scene; say(p, 'uCss', W, H);
  for (let i = 0; i < n; i++) { const d = rt['b' + i]; fresh(d); plug(0, src.t[0]); say(p, 'uTx', 1 / src.w, 1 / src.h); say(p, 'uPre', i ? 0 : 0.42); tri(); src = d; }
  use('up'); p = prog.up; gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); let sum = 1; say(p, 'uK', 0.9);
  for (let i = n - 1; i > 0; i--) { const d = rt['b' + (i - 1)], q = rt['b' + i]; into(d); plug(0, q.t[0]); say(p, 'uTx', 1 / q.w, 1 / q.h); tri(); sum = sum * 0.9 + 1; }
  gl.disable(gl.BLEND); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, RW, RH); use('final'); p = prog.final; plug(0, rt.scene.t[0]); plug(1, rt.b0.t[0]);
  say(p, 'uBloom', D2.bloomK * 3.7 / sum); say(p, 'uTime', t % 1000); if (p.era !== era) { p.era = era; say(p, 'uExp', D2.expK); say(p, 'uKey', D2.keyK); say(p, 'uVig', D2.vigK); say(p, 'uKeep', D2.keep); say(p, 'uPole', D2.pole); say(p, 'uGrain', LOOK.grain); gl.uniform3fv(p.u.uRamp, D2.ramp); }   // fewer levels of glow carry the same light
  tri();
}
function shakeNow() { if (typeof IMPACT !== 'undefined' && IMPACT) return [IMPACT.camera.x * SCALE, IMPACT.camera.y * SCALE]; /* FEEL */ const sk = G.shake ? G.shake * 0.5 * shakeK() : 0; return [sk ? Math.sin(G.clock * 71) * sk + Math.sin(G.clock * 113 + 1.3) * sk * 0.35 : 0, sk ? Math.cos(G.clock * 59 + 0.7) * sk * 0.75 : 0]; }
let skyAt = -9, skyX = 0, skyY = 0;
/* Sky, moon, hourglass, dunes, mist, the arcade and its shafts of light are two thirds of all the pixels of a frame, and the slowest things in it. They are a picture of
   their own, a share of the size (it all stands in mist, so it only looks farther away), painted anew 20 to 30 times a second. On the frames in between it slides by what the
   camera has moved: the wall by the wall's share, the horizon by its own. What is left over is under a third of a pixel at a full run. A jump of the camera paints it at once. */
const BACK = { at: -9, x: 0, y: 0, top: 0.5, due: true };
function world() {
  const t = G.clock, st = L.stats; if (key !== basis()) build(); if (rkey !== rtKey()) targets(); tick++;
  hour(); st.draws = 0; nomadsTagRows(); const [sx, sy] = CALM ? [0, 0] : shakeNow(); ox = W / 2 + sx - G.cam.x * SCALE; oy = H / 2 + sy - G.cam.y * SCALE; fxWatch(); gearWatch();   // the same draw-side bookkeeping as drawWorld(), once and in the same order
  const c0 = performance.now(); if (L.castGL) { paintCast(); paintUnder(); } else { CAST.pick.length = 0; const m = W / SCALE / 2 + 30; for (const p of G.pickups) if (Math.abs(p.x - G.cam.x) < m) CAST.pick.push(p); } st.castMs = performance.now() - c0;
  if (TIERS[L.tier].live > 1 || tick & 1) living(t); collectLights(t); st.lights = ln; pn = sn = fn = fm = cn = cut = 0;
  BACK.due = t < BACK.at || t - BACK.at > 1 / TIERS[L.tier].air - 0.004 || Math.abs(G.cam.x - BACK.x) + Math.abs(G.cam.y - BACK.y) > 24; if (BACK.due) { BACK.at = t; BACK.x = G.cam.x; BACK.y = G.cam.y; drawBack(t); } cut = cn;
  drawArena(t); drawBlasts(); drawCast(t); drawEnergy(t); drawFore(t);
  const tq = L.time && !L.time.busy && gl.getExtension('EXT_disjoint_timer_query_webgl2'); let qy = null; if (tq) { qy = gl.createQuery(); gl.beginQuery(tq.TIME_ELAPSED_EXT, qy); }
  send(plaB, pn); send(sprB, sn); send(fxB, fn); send(fnB, fm); send(litB, ln); passes(t); for (let i = L.extra(); i > 0; i--) passes(t);   // the governor's rehearsal: the same picture again, over itself
  if (qy) { gl.endQuery(tq.TIME_ELAPSED_EXT); L.time.q.push(qy); }
}
function sandline(m) {   // nothing of the backdrop is painted where the sand will lie: a quarter of an upright phone's screen
  const y = Y(GROUND) + m; if (y >= H) return; gl.enable(gl.SCISSOR_TEST); const b = Math.floor((1 - y / H) * VH); gl.scissor(0, b, VW, VH - b);
}
function passes(t) {
  // light: the map of the still fires, then whatever moves
  const fit = d => { pass++; VW = d.w; VH = d.h; }; fit(rt.lit); plug(6, MAP.t[0]); plug(7, MAP.t[1]); gl.disable(gl.BLEND); fresh(rt.lit); gl.bindVertexArray(quadV); shared('base'); tri();
  if (ln) { shared('lit'); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.bindVertexArray(litB.v); from(litB, 0); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, ln); L.stats.draws++; gl.disable(gl.BLEND); }
  plug(2, rt.lit.t[0]); plug(3, rt.lit.t[1]); if (rt.lit.t[2]) plug(8, rt.lit.t[2]); plug(4, noiseT); gl.bindVertexArray(quadV);
  if (BACK.due) {   // sky: slow cloud on a small picture, painted again eight times a second; then everything that stands in the mist
    if (Math.abs(t - skyAt) > 0.12 || Math.abs(L.moonX - skyX) > 0.7 || Math.abs(L.hz - skyY) > 0.7) { skyAt = t; skyX = L.moonX; skyY = L.hz; fresh(rt.sky); shared('sky'); tri(); }
    plug(5, rt.sky.t[0]); fit(rt.back); fresh(rt.back); sandline(14); plug(0, rt.sky.t[0]); let u = shared('copy'); gl.uniform4f(u.uSlide, 0, 0, 0, 0); tri(); play(0, cut); gl.disable(gl.SCISSOR_TEST);
  }
  fit(rt.scene); into(rt.scene); gl.clear(gl.COLOR_BUFFER_BIT); sandline(5); gl.disable(gl.BLEND); gl.bindVertexArray(quadV); plug(0, rt.back.t[0]); const u = shared('copy'), dx = (G.cam.x - BACK.x) * base() / W, dy = -(G.cam.y - BACK.y) * base() / H; gl.uniform4f(u.uSlide, dx * 0.34, dy * 0.34, dx * 0.10, dy * 0.10); say(prog.copy, 'uTop', BACK.top); tri(); gl.disable(gl.SCISSOR_TEST);
  play(cut, cn); post(t);
}
function overlay() {   // the cast, then what must stay crisp and unlit: aim, health bars, snare rings, tags, float text, prompts
  const t = G.clock, pl = G.player; ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.globalAlpha = 1; ctx.clearRect(0, 0, W, H); ctx.save(); ctx.translate(ox, oy); ctx.scale(SCALE, SCALE); ctx.lineJoin = ctx.lineCap = 'round';
  if (!L.castGL) { castOver(); frontLight(); }
  if (G.mode === 'play' && !(G.intro > 0)) bombDrawAim(pl); bombWarn();
  for (const b of G.flying) { const e = bombEnds(b); if (!b.land && !e.who) continue; const k = 0.75 + 0.25 * Math.sin(t * 22); ctx.globalAlpha = 0.8; ctx.setLineDash([8, 6]); ctx.lineCap = 'butt'; ctx.beginPath(); ctx.ellipse(e.x, e.y + 1, b.R * 0.96, b.R * 0.2, 0, 0, TAU); ctx.lineWidth = 2.4; ctx.strokeStyle = '#ff8a5c'; ctx.stroke(); ctx.setLineDash([]); ctx.lineCap = 'round'; ctx.globalAlpha = 0.9 * k; ctx.fillStyle = '#ff5a3c'; ctx.beginPath(); ctx.ellipse(e.x, e.y + 1, 9 * k, 3 * k, 0, 0, TAU); ctx.fill(); ctx.globalAlpha = 1; }
  drawPart = 2; try { const sight = W / SCALE / 2 + 60; for (const m of G.monsters) if (Math.abs(m.x - G.cam.x) < sight) drawMonster(m); if (!L.hideTags) { if (L.castGL) { for (const f of G.fighters) if (f !== pl) drawFighter(f); } else for (const f of TAGS) { if (f.draw) { if (!f.stale) f.lift[0].lift = f.lift[1]; ctx.globalAlpha = f.lift[2]; enter(f); ctx.globalAlpha = 1; } else drawFighter(f); } if (pl && L.castGL) drawFighter(pl); } } finally { drawPart = 0; }
  if (missed.length) { drawPart = 1; try { for (const f of missed) { ctx.save(); f(); ctx.restore(); } } finally { drawPart = 0; } }
  for (const p of CAST.pick) { const v = p.v || 1, sz = 9.5 + Math.min(3, v - 1) * 1.5, gy = p.y - 14 + (p.grounded ? Math.sin(p.bob) * 3 : 0);
    if (p.life < JEWEL_FADE) { ctx.globalAlpha = 1; ctx.lineCap = 'butt'; ctx.lineWidth = 2.4; ctx.strokeStyle = '#ff5a3c'; ctx.beginPath(); ctx.arc(p.x, gy, sz + 8, -TAU / 4, -TAU / 4 + TAU * clamp(p.life / JEWEL_FADE, 0, 1)); ctx.stroke(); ctx.lineCap = 'round'; }
    if (v > 1 && p.grounded) { ctx.globalAlpha = 1; ctx.font = '400 12px "Lilita One", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.lineJoin = 'round'; ctx.lineWidth = 3.6; ctx.strokeStyle = fxINK; ctx.strokeText('\u00d7' + v, p.x + sz + 6, gy + sz - 1); ctx.fillStyle = '#fff4dc'; ctx.fillText('\u00d7' + v, p.x + sz + 6, gy + sz - 1); } }
  if (!L.hideTags) {
    ctx.globalAlpha = 1; ctx.textAlign = 'center'; ctx.lineJoin = 'round';
    lossNow(); for (const x of G.texts) {   // the float-text loop of drawWorld()
      if (hushed(x.x, x.y, x)) continue;
      const age = 1 - x.life, out = clamp(x.life / 0.14, 0, 1), sc = fxOutBack(clamp(age / 0.18, 0, 1)) * (0.6 + 0.4 * fxOutCubic(out)), plus = x.text[0] === '+', col = x.color === '#fff' ? '#fff4dc' : x.color;
      ctx.save(); ctx.translate(x.x, x.y - 34 * fxOutCubic(clamp(age / 0.85, 0, 1))); ctx.scale(sc, sc); ctx.globalAlpha = out; ctx.font = '400 ' + (x.small ? 14 : 18) + 'px "Lilita One", system-ui, sans-serif'; const o = plus ? -8 : 0;
      ctx.strokeStyle = fxINK; ctx.lineWidth = x.small ? 4 : 4.6; ctx.strokeText(x.text, o, 2); ctx.strokeText(x.text, o, 0); ctx.fillStyle = col; ctx.fillText(x.text, o, 0); if (x.more) floatMore(x, o); if (plus) { if (!x.w) x.w = ctx.measureText(x.text).width; fxJewel(o + x.w / 2 + 9, -6, 6.5, fxJEWEL, 0, -1); } ctx.restore();
    }
    ctx.globalAlpha = 1; drawGatesOver(); gearDrawOver();
  }
  const cool = G.mode === 'play' && pl && pl.gateCd > 0 ? clamp(pl.gateCd / GATE.cd, 0, 1) : 0;
  if (cool) for (const g of GATES) { ctx.lineCap = 'butt'; ctx.lineWidth = 3.4; ctx.strokeStyle = GATE_LILAC; ctx.beginPath(); ctx.ellipse(g.x, g.y - GATE.cy, GATE.rx + 8, GATE.ry + 8, 0, -Math.PI / 2, -Math.PI / 2 + TAU * cool); ctx.stroke(); }
  ctx.restore();
}

/* ---------- the panels at the top on a layer of their own ----------
   Standings, timer, map and gear hardly change from one frame to the next, and were a fifth of all canvas work. They live on a strip of their own between #c and the
   buttons, at the screen's own sharpness whatever the tier, painted 10 to 20 times a second; 30 while a banner or the start count is up or the last seconds beat. */
const HUD = { cv: null, x: null, at: -9, h: 0, d: 0, up: false, loud: false, cd: 0 };
function panelsShow(on) { if (HUD.up !== on && HUD.cv) { HUD.up = on; HUD.cv.style.display = on ? 'block' : 'none'; } }
function panels() {
  if (G.mode !== 'play') { panelsShow(false); HUD.at = -9; return; }
  if (!HUD.cv) { HUD.cv = document.createElement('canvas'); HUD.cv.id = 'hud'; HUD.cv.setAttribute('aria-hidden', 'true'); HUD.cv.style.cssText = 'position:fixed;left:0;top:0;display:none;pointer-events:none'; cv.after(HUD.cv); HUD.x = HUD.cv.getContext('2d'); }
  const t = G.clock, d = deviceDpr(), last = G.time <= 10, tall = G.intro > 0, loud = tall || last || !!G.banner, h = Math.min(H, tall ? Math.ceil(H * 0.34 + (H < 480 ? 0 : 26) + 74 + (typeof HUD_KH === 'undefined' ? 60 : HUD_KH) + 40) : 212), w = Math.round(W * d), ph = Math.round(h * d), age = t - HUD.at, wait = 1 / (loud || HUD.loud ? (tall || last || L.tier !== 'low' && L.tier !== 'mini' ? 30 : 18) : TIERS[L.tier].hud) - 0.004;
  let fresh = age < 0 || age > wait && (loud ? !L.stats.men : L.stats.load < 150) || age > wait + 0.04, cd = G.player.strikeCd + G.player.snareCd + G.player.shoeCd; if (cd > HUD.cd + 0.05 && age > 1 / 60) fresh = true; HUD.cd = cd;   // a button you have just used answers at once. Otherwise on one of the lighter frames if there is one: it is the heaviest frame that misses the beat
  if (HUD.cv.width !== w || HUD.cv.height !== ph) { HUD.cv.width = w; HUD.cv.height = ph; HUD.cv.style.width = W + 'px'; HUD.cv.style.height = h + 'px'; fresh = true; }
  if (fresh) {
    HUD.at = t; HUD.loud = loud; const main = ctx, keep = DPR, id = joy.id, mv = typeof MOVED === 'undefined' ? null : MOVED, done = mv && mv.done; HUD.x.setTransform(1, 0, 0, 1, 0, 0); HUD.x.globalAlpha = 1; HUD.x.clearRect(0, 0, w, ph); HUD.x.setTransform(d, 0, 0, d, 0, 0);
    ctx = HUD.x; DPR = d; joy.id = null; if (mv) mv.done = true; try { drawHUD(); } finally { ctx = main; DPR = keep; joy.id = id; if (mv) mv.done = done; }
  }
  panelsShow(true); ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.globalAlpha = 1;
  if (last && !tall) { const b = 1 - (G.time - Math.floor(G.time)), a = CALM ? 0.16 : 0.34 * (1 - hudCubic(b / 0.6)); if (a > 0.01) { ctx.save(); ctx.beginPath(); ctx.rect(0, h, W, H - h); ctx.clip(); ctx.strokeStyle = `rgba(255,90,60,${a.toFixed(3)})`; ctx.lineWidth = 10; ctx.lineJoin = 'round'; ctx.strokeRect(0, 0, W, H); ctx.restore(); } }   // the beating edge, below the strip
  stick(t);
}
function stick(t) {   // the thumb's stick, or the ghost of it that shows how: the block of drawHUD(), every frame, under the thumb
  const hint = joy.id === null && typeof MOVED !== 'undefined' && !MOVED.done && MODE !== 'pad'; if (joy.id === null && !hint) return;
  const sx = hint ? handX(70) : joy.ox, sy = hint ? H - 124 : joy.oy, kx = sx + (hint ? Math.sin(t * 3.2) * 0.7 : joy.x) * 52, ky = sy + (hint ? 0 : joy.y) * 52; ctx.lineJoin = ctx.lineCap = 'round'; if (hint) ctx.globalAlpha = 0.5;
  const disc = (x, y, r, c) => { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); };
  disc(sx, sy, 52, 'rgba(43,26,51,.3)'); ctx.lineWidth = 4.5; ctx.strokeStyle = 'rgba(36,20,38,.55)'; ctx.stroke(); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(245,185,58,.9)'; ctx.stroke();
  for (let i = 0; i < 4; i++) hudDiamond(sx + Math.cos(i * TAU / 4) * 52, sy + Math.sin(i * TAU / 4) * 52, 4, '#ffe9a8', HUD_INK);
  ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(36,20,38,.35)'; ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(kx, ky); ctx.stroke(); disc(kx, ky + 4, 22, 'rgba(58,24,72,.38)'); disc(kx, ky, 22, HUD_INK); disc(kx, ky, 19.4, '#c9822a'); disc(kx + 1.6, ky - 2.2, 16.6, '#f5b93a');
  ctx.lineWidth = 3; ctx.strokeStyle = '#ffe9a8'; ctx.beginPath(); ctx.arc(kx + 1.6, ky - 2.2, 11.5, -1.25, -0.25); ctx.stroke(); hudDiamond(kx + 0.6, ky - 0.8, 5, '#7d4a22');
  if (hint) { ctx.globalAlpha = 1; ctx.textAlign = 'center'; ctx.font = '400 14px ' + HUD_D; hudDisplay('DRAG TO MOVE', sx, sy + 78, '#ffe9a8', 4, 2); }
}

/* ---------- life cycle ---------- */
function quickUploads() {   // how long does a small canvas take to reach the GPU? Chrome: next to nothing. Safari: about 4 ms, whatever its size
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'), t = emptyTex(256, 256, false); let best = 99;
  for (let i = 0; i < 5; i++) { x.fillStyle = i % 2 ? '#a00' : '#0a0'; x.fillRect(i * 9, 0, 40, 200); const a = performance.now(); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, c); best = Math.min(best, performance.now() - a); } gl.deleteTexture(t); L.stats.uploadMs = +best.toFixed(2); return best < 1.2;
}
function setup() {
  gl = L.gl = glc.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: !QS.has('soft'), preserveDrawingBuffer: QS.has('keep') });
  if (!gl) { L.why = 'no WebGL2'; return false; } const di = gl.getExtension('WEBGL_debug_renderer_info'); L.gpu = String(di ? gl.getParameter(di.UNMASKED_RENDERER_WEBGL) : ''); if (!QS.has('soft') && /swiftshader|llvmpipe|softpipe|software|basic render/i.test(L.gpu)) { L.why = 'software WebGL'; return false; }   // painted by the CPU: the game's own canvas is far quicker there
  const full = gl.getExtension('EXT_color_buffer_float'), f = full || gl.getExtension('EXT_color_buffer_half_float'); if (!f) { L.why = 'no float targets'; return false; }   // without them the light has no headroom: stay on canvas 2D
  prog = {}; tex = {}; rt = {}; MAP = null; key = rkey = ''; unitNow = -1; bufNow = progNow = null; sockets.length = 0; L.stats.texMB = 0; gl.bindVertexArray(null); quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  quadV = gl.createVertexArray(); gl.bindVertexArray(quadV); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); { const r = []; for (let i = 0; i < ROWS / 2; i++) r.push(0, i / (ROWS / 2 - 1), 1, i / (ROWS / 2 - 1)); quadR = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quadR); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([...r, 0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW); } plaB = vao(plaA, 4, quadR); sprB = vao(sprA, 6); fxB = vao(fxA, 3); fnB = vao(fnA, 3); litB = vao(litA, 2);
  SCN = 'hdr'; if (full) { const t = target(4, 4, 'r11', 1); if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) SCN = 'r11'; gl.deleteFramebuffer(t.f); gl.deleteTexture(t.t[0]); }   // three small floats in four bytes: half the memory traffic of the lit picture
  if (QS.has('fmt')) SCN = QS.get('fmt'); L.castGL = QS.has('cast') ? QS.get('cast') === 'gl' : !PHONE && quickUploads();
  mk('far', PLA_VS('float v=aQ.y; p.x+=i3.x*v*sqrt(v)+i2.w*sin(v*5.5-uTime*3.1+i0.x*.03)*v; '), FAR_FS); mk('near', PLA_VS('float v=i2.y>.5?1.-aQ.y:aQ.y; p.x+=i3.x*v*sqrt(v)+i2.w*sin(v*5.5-uTime*3.1+i0.x*.03)*v+i2.z*sin(v*3.14159); '), NEAR_FS); mk('fog', PLA_VS(''), FOG_FS); mk('shaft', PLA_VS('p.x+=i3.x*aQ.y; '), SHAFT_FS); mk('sky', SKY_VS, SKY_FS); mk('copy', SKY_VS, COPY_FS); mk('fx', FX_VS, FX_FS); mk('fxn', FX_VS, FXN_FS); mk('base', SKY_VS, BASE_FS); mk('lit', LIT_VS, litFS(false));
  mk('pre', SKY_VS, PRE_FS); mk('up', SKY_VS, UP_FS); mk('final', SKY_VS, finalFS(L.castGL)); mk('orb', PLA_VS(''), ORB_FS); mk('mon', PLA_VS(''), MON_FS); mk('occ', SKY_VS, OCC_FS); mk('still', LIT_VS, litFS(true)); mk('bake', SKY_VS, BAKE_FS); mk('lay', SPR_VS, sprFS(true)); if (L.castGL) mk('spr', SPR_VS, sprFS(false));
  noiseT = gl.createTexture(); bindT(4, noiseT); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, 256, 256, 0, gl.RGBA, gl.FLOAT, noiseSheet()); gl.generateMipmap(gl.TEXTURE_2D); par(gl.LINEAR, gl.REPEAT, gl.LINEAR_MIPMAP_LINEAR);
  parseLook(); return !gl.isContextLost();
}
L.show = on => { glc.style.display = on && pics > 0 ? 'block' : 'none'; };
L.start = () => { const t0 = performance.now(); try { L.ok = QQ !== '2d' && setup(); if (L.ok && !GOV.log.length) recall(); } catch (e) { console.error('light compositor off:', e.message); L.err = e.message; L.ok = false; } L.stats.setupMs = Math.round(performance.now() - t0); L.show(L.ok && L.on); L.fit(); return L.ok; };
L.fit = () => { const d = Math.min(window.devicePixelRatio || 1, L.ok && L.on ? TIERS[L.tier].dpr : 2.5); if (DPR !== d) { DPR = d; cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR); } };   // the 2D layer a little coarser on the lowest tier
addEventListener('resize', L.fit);
glc.addEventListener('webglcontextlost', e => { e.preventDefault(); L.ok = false; L.lost = (L.lost || 0) + 1; L.show(false); });          // the very next frame is painted by the game's own canvas 2D code
glc.addEventListener('webglcontextrestored', () => { if (L.on || L.auto) L.start(); });
// Drawing rolls its own dice, dealt afresh from the game clock every frame. The game's 2D bolt rolls Math.random while it paints and this file's bolt does not: with shared dice the same seeded round ended with different scores on and off.
let die = 0; const roll = () => { die = (die + 0x6D2B79F5) | 0; let t = Math.imul(die ^ (die >>> 15), 1 | die); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
L.draw = () => { const keep = Math.random; die = Math.imul(Math.round(G.clock * 1e4) + 1, 0x9E3779B1); Math.random = roll; try { return picture(); } finally { Math.random = keep; } };
const picture = () => {   // one picture; true when it was made by the GPU
  if (!pics++) L.show(L.ok && L.on);
  if (L.ok && L.on && !gl.isContextLost()) { try { world(); overlay(); if (L.hideHud) panelsShow(false); else panels(); return true; } catch (e) { if (gl && gl.isContextLost()) L.ok = false; else { console.error(e); L.err = String(e.stack || e); L.ok = false; } L.show(false); } }
  panelsShow(false); L.fit(); ctx.setTransform(DPR, 0, 0, DPR, 0, 0); drawWorld(); if (!L.hideHud) drawHUD(); return false;   // fit: the game's own picture at its own sharpness, however we got here
};
L.world = world; L.overlay = overlay; L.tex = () => tex; L.lookSet = o => { Object.assign(LOOK, o); parseLook(); key = ''; };
L.set = tier => {   // change tier by hand or by the governor. '2d' is the game's own canvas
  if (tier === '2d') L.on = false; else { L.tier = tier; L.on = true; if (!gl || (!L.ok && !gl.isContextLost())) { try { L.ok = setup(); } catch (e) { L.err = e.message; L.ok = false; } } } L.show(L.ok && L.on); L.fit(); L.settle();
};
L.now = () => L.ok && L.on ? L.tier : '2d';

/* ---------- the governor ----------
   Reads the time between frames, which is what the eye gets. A phone's screen only shows a picture on its own beat, so a frame that is a little late comes a
   whole beat late: 16.7 or 33.3 ms, hardly ever 20. That is why late frames are counted, and the mean is only the second opinion.
   A phone starts on `low` and is never moved up on hope. Calm frames do not show how much room is left, so before a step up the room is measured: for three quarters of a
   second the graphics chip paints the same picture several times over, unseen, a third more than the richer tier would ask of it, and the cast is painted as often as it would be there. Two late frames and that is called off
   and the tier stays closed for a minute, the second time for good: a phone that cannot carry `medium` never shows it. The step itself is then still on trial.
   A tier that misses frames always gives way to the next lighter one that is open, down to 2D: a phone never stays at 50, or at 57, because that is nearly 60. But 2D is another
   picture, day instead of night, and paints more pixels than `mini`, so it has to prove itself for eight seconds, and the way back from it is tried once, between rounds.
   A screen held at 30 Hz (an iPhone saving power) and a GPU that needs 20 ms look the same from here: a steady 33. So when that beat appears, nothing is drawn for
   ten frames. Still 33: it is the screen, and 33 becomes the target. Back to 16.7: it is us, and the tier goes down.
   A 120 Hz screen starts on every second beat, a steady 60. Every beat is tried when our own work fits in a third of one, before any richer tier is; if beats are missed it is
   sixty again, never something in between. Screens of 90 Hz draw every beat: every second one would be 45.
   The tier that held is remembered on the phone, so only the very first visit starts from scratch. */
const LADDER = ['2d', 'mini', 'low', 'medium', 'high'], GOV = { beat: 16.7, held: false, acc: 0, n: 0, hits: 0, odd: 0, js: 0, tops: [0, 0], skip: 40, wait: 45, win: [], bad: 0, good: 0, long: 0, trial: null, test: null, probe: null, probed: -99, falls: {}, closed: {}, full: false, raw: 16.7, held20: {}, off: { skip: 90, n: 0, late: 0, acc: 0, bad: 0 }, t: 0, log: [] };
const reset = skip => { GOV.acc = GOV.n = GOV.hits = GOV.odd = GOV.js = GOV.tops[0] = GOV.tops[1] = 0; if (skip) GOV.skip = skip; };
L.gov = GOV; const BOOT = []; L.boot = gap => { if (BOOT.length > 13 || QS.has('noboot')) return false; BOOT.push(gap); if (BOOT.length === 14 && BOOT.filter(v => v > 30 && v < 37).length > 8) { GOV.held = true; GOV.beat = 33.3; } return BOOT.length < 14; };   // the first quarter second draws nothing, to hear the screen's own beat
L.settle = () => { reset(24); GOV.bad = GOV.good = 0; GOV.win = []; };   // after a rebuild (a turned phone, a restored context, a new tier) start counting afresh
const open = tier => tier && (tier !== '2d' || L.ok) && !(GOV.closed[tier] > GOV.t), above = t => LADDER[LADDER.indexOf(t) + 1], lighter = t => { for (let i = LADDER.indexOf(t) - 1; i >= 0; i--) if (open(LADDER[i])) return LADDER[i]; return null; };   // the next step down that is not closed
function shut(tier) { GOV.falls[tier] = (GOV.falls[tier] || 0) + 1; GOV.closed[tier] = GOV.falls[tier] > 1 ? Infinity : GOV.t + 60; }
const mean = i => GOV.win.reduce((a, w) => a + w[i], 0) / (GOV.win.length || 1);   // over the last seconds on this tier: 0 the frame time, 1 the share of late frames
function step(to, avg, why) { const late = mean(1), was = L.now(); GOV.log.push([+GOV.t.toFixed(1), was, to, +avg.toFixed(1), why]); GOV.trial = { from: was, avg, late }; if (to === '2d') { GOV.closed.mini = Infinity; GOV.parked = true; } L.set(to); }   // night and sunset are two different pictures: from 2D the way back is tried once, between rounds, never in the middle of one
const weigh = tier => { const T = TIERS[tier], a = W * H / 1e6, r = Math.min(window.devicePixelRatio || 1, 2.5), s = Math.min(r, T.den, Math.sqrt(T.mp / a)), d = Math.min(r, T.dpr); return [a * s * s * (3.41 + 3.4 * T.back * T.back * T.air / 60), a * d * d * 2]; };   // megapixels a frame asks for: WebGL, canvas 2D (counted by tools/iter3/counts.mjs)
function audition(to) { const a = weigh(L.now()), b = weigh(to); GOV.test = { to, n: clamp(Math.ceil((1.3 * (b[0] + b[1]) - a[1]) / a[0] - 1), 1, 6), f: 0, late: 0, sum: 0, may: 1 + Math.round(60 * mean(1)) }; }
L.extra = () => { const q = GOV.test; return bench && bench.x || (q && q.f > 1 ? q.f < 12 ? 1 : q.n : 0); };   // how many times more the picture is painted this frame. One extra to begin with: a phone without room shows it at half the load
function trying(ms) {
  const q = GOV.test; if (++q.f < 4) return; q.sum += ms; if (ms > GOV.beat * 1.6) q.late++; const avg = q.sum / (q.f - 3), no = q.late > q.may || q.f > 24 && avg > GOV.beat * 1.12; if (!no && q.f < 48) return; GOV.test = null; reset(24); GOV.good = 0;
  if (no) { shut(q.to); GOV.log.push([+GOV.t.toFixed(1), L.now(), L.now(), +avg.toFixed(1), `no room for ${q.to}: x${1 + (q.f < 12 ? 1 : q.n)}, ${q.late} late`]); } else step(q.to, avg, `room for it: x${1 + q.n} held`);
}
const KEEP = 'sandglass.light', whoami = () => [2, L.gpu, Math.max(screen.width, screen.height), window.devicePixelRatio].join('|');
function remember(tier) { if (tier === '2d' || GOV.kept === tier) return; GOV.kept = tier; try { localStorage.setItem(KEEP, JSON.stringify([whoami(), tier])); } catch (e) {} }
function recall() { if (!L.auto || QS.has('fresh')) return; try { const [id, tier] = JSON.parse(localStorage.getItem(KEEP)) || []; if (id === whoami() && TIERS[tier]) { L.tier = GOV.kept = tier; GOV.log.push([0, '', tier, 0, 'held last time']); } } catch (e) {} }
function backstage(ms) {   // title and gear screens: nobody plays, so nothing is proven here, but a tier that already limps here will not be the one a round starts with
  const o = GOV.off; if (o.skip > 0) { o.skip--; return; } o.n++; o.acc += ms; if (ms > 27) o.late++; if (o.acc < 1000) return; o.bad = !GOV.held && o.late / o.n > 0.25 && o.n > 8 ? o.bad + 1 : 0; o.n = o.late = o.acc = 0; const to = o.bad > 2 && L.ok && L.on && lighter(L.now()); if (o.bad > 2) o.bad = 0; if (to && to !== '2d') { shut(L.now()); step(to, ms, 'late on the title screen'); GOV.trial = null; o.skip = 60; }
}
function between() { if (!GOV.parked) return; GOV.parked = false; if ((GOV.falls.mini || 0) < 2 && L.now() === '2d') { delete GOV.closed.mini; step('mini', GOV.last || 99, 'a new round'); } }
L.blank = () => !!GOV.probe;   // true while the probe wants the screen left alone
function probing(ms) {
  const p = GOV.probe; if (++p.n > 2) p.gaps.push(ms); if (p.gaps.length < 8) return; GOV.probe = null; GOV.probed = GOV.t; reset(6);
  if (p.gaps.filter(v => v > 28).length > 5) { GOV.held = true; GOV.beat = 33.3; GOV.trial = null; GOV.bad = GOV.good = 0; GOV.falls = {}; GOV.closed = {}; GOV.log.push([+GOV.t.toFixed(1), L.now(), L.now(), 33.3, 'the screen itself beats at 30 Hz']); }
}
function govern(ms, js) {
  if (ms > 250) { if (++GOV.long < 4) return; } else GOV.long = 0; ms = Math.min(ms, 400); GOV.t += ms / 1000;   // one long stop (a tab that slept, a call) is nobody's fault
  if (GOV.probe) { probing(ms); return; } if (GOV.test) { trying(ms); return; } if (GOV.skip > 0) { GOV.skip--; return; } GOV.acc += ms; GOV.js += js; GOV.n++; if (ms > GOV.beat * 1.6) GOV.hits++; if (ms < 28 || ms > 39) GOV.odd++; if (ms > GOV.tops[0]) { GOV.tops[1] = GOV.tops[0]; GOV.tops[0] = ms; } else if (ms > GOV.tops[1]) GOV.tops[1] = ms;
  if (GOV.acc < 1000 || GOV.n < 8) return;
  const n = GOV.n, raw = GOV.acc / n, avg = n > 12 ? (GOV.acc - GOV.tops[0] - GOV.tops[1]) / (n - 2) : raw, js2 = GOV.js / n, hits = GOV.hits / n, odd = GOV.odd / n, tier = L.now(), beat = GOV.beat; reset(0);   // the mean of about a second without its two worst frames
  if (GOV.held && avg < 25) { GOV.held = false; GOV.beat = 16.7; return; }   // power saving was switched off
  GOV.last = avg; if (!GOV.held && avg > 30 && avg < 37 && odd < 0.12 && GOV.t - GOV.probed > GOV.wait) { GOV.wait *= 4; GOV.probe = { n: 0, gaps: [] }; return; }   // the picture stands still for it: ask less and less often
  const bad = avg > beat * 1.1 || hits > 0.06, awful = avg > beat * 1.5, tr = GOV.trial; GOV.trial = null; GOV.win.push([avg, hits]); if (GOV.win.length > 8) GOV.win.shift(); if (!bad && !GOV.held) GOV.wait = 45;   // calm since: a sudden 33 is a new question
  if (tr && LADDER.indexOf(tier) > LADDER.indexOf(tr.from)) { if (bad || hits > 0.04 || avg > tr.avg * 1.2) { shut(tier); step(tr.from, avg, 'too heavy'); GOV.trial = null; return; } }   // a step up that did not hold
  else if (tr && tier === '2d') {   // 2D gives up the night, so it has to earn it: eight seconds that are really quicker, or really smoother. Spikes that come from somewhere else come here too
    if (GOV.win.length < 8 && !(awful && avg > tr.avg)) { GOV.trial = tr; return; }
    if (mean(0) > tr.avg * 0.92 && mean(1) > tr.late * 0.4) { GOV.closed[tier] = Infinity; delete GOV.closed[tr.from]; GOV.parked = false; step(tr.from, avg, 'no quicker'); GOV.trial = null; return; } }
  if (GOV.doubt && !(GOV.doubt = false) && GOV.raw > 10.5) { GOV.falls.full--; delete GOV.closed.full; }   // it was not us: the screen itself went back to 60
  if (GOV.full && (bad || GOV.young-- > 0 && hits > 0.03)) { GOV.full = false; GOV.doubt = true; GOV.beat = 16.7; shut('full'); GOV.log.push([+GOV.t.toFixed(1), tier, tier, +avg.toFixed(1), 'every second beat again']); GOV.good = GOV.bad = 0; GOV.win = []; reset(12); return; }
  if (bad) {
    GOV.good = 0; const run = GOV.win.slice(-4); if (!awful && (++GOV.bad < 2 || avg < beat * 1.1 && run.reduce((a, w) => a + w[1], 0) / run.length < 0.05)) return; const to = lighter(tier); if (to === '2d' && (GOV.win.length < (awful ? 2 : 4) || mean(0) < beat * 1.1 && mean(1) < 0.06)) return; GOV.bad = 0;
    if (to) { shut(tier); step(to, mean(0), 'missing frames'); remember(to); } return; }
  GOV.bad = 0; if (GOV.win.length > 7) {   // eight seconds, none of them bad, but two or three late frames in every one: 57 is not 60 either. One lighter tier is tried for eight seconds; if it is no smoother the lateness is not ours, and that is the end of it
    const late = mean(1), fell = GOV.fell, to = late > 0.035 && !GOV.numb && !GOV.full && TIERS[tier] && L.on ? lighter(tier) : null; GOV.fell = null;
    if (fell && fell.from !== tier && late > fell.late * 0.6) { GOV.numb = true; GOV.falls[fell.from]--; delete GOV.closed[fell.from]; step(fell.from, avg, 'no smoother'); GOV.trial = null; return; }
    if (to && to !== '2d') { shut(tier); step(to, avg, 'a few late all the time'); GOV.trial = null; GOV.fell = { from: tier, late }; return; } }
  if ((GOV.held20[tier] = (GOV.held20[tier] || 0) + 1) > 19) remember(tier);   // twenty good seconds in play
  const up = above(tier), fast = !GOV.full && !GOV.held && GOV.raw < 10.5 && L.ok && L.on && js2 < GOV.raw * 0.35 && !(GOV.closed.full > GOV.t), can = up && L.ok && open(up) && !GOV.held; if (hits > 0.05 || js2 > beat * 0.5) { GOV.good = 0; return; }
  if (++GOV.good < (up === 'high' ? 8 : up === 'low' ? 6 : 4)) return; GOV.good = 0;
  if (fast) { GOV.full = true; GOV.young = 3; GOV.beat = GOV.raw; GOV.win = []; reset(12); GOV.log.push([+GOV.t.toFixed(1), tier, tier, +avg.toFixed(1), 'every beat of a fast screen']); } else if (can) { if (TIERS[tier] && L.on) audition(up); else step(up, avg, 'calm'); }
}

/* ---------- the meter ----------
   Top centre, under the clock. Tap: next tier. Hold: measure them all and show a table to photograph. */
const RING = { ms: new Float32Array(720), js: new Float32Array(720), at: 0, n: 0 }, PT = { auto: 'AUTO', high: 'HIGH', medium: 'MEDIUM', low: 'LOW', mini: 'LOWEST', '2d': '2D' };
function lately(span) {   // the last `span` ms of frames: mean, the mean of the worst hundredth, our own work
  const a = []; let sum = 0, js = 0; for (let i = 0; i < RING.n && sum < span; i++) { const k = (RING.at - 1 - i + 7200) % 720; sum += RING.ms[k]; js += RING.js[k]; a.push(RING.ms[k]); } if (!a.length) return null;
  a.sort((x, y) => y - x); const w = Math.max(1, Math.round(a.length / 100)); let worst = 0; for (let i = 0; i < w; i++) worst += a[i]; return { n: a.length, ms: sum / a.length, fps: 1000 * a.length / sum, low: 1000 * w / worst, js: js / a.length, sum };
}
const pxNow = () => L.ok && L.on ? [RW, RH] : [cv.width, cv.height];
let el = null, seen = 0, bench = null, pics = 0, picsAt = 0, calAt = 0;
function meter() {
  if (QS.has('nometer') || el) return; const st = document.createElement('style');
  st.textContent = `#lm{position:fixed;left:50%;top:4px;transform:translateX(-50%);z-index:60;min-width:96px;max-height:19px;overflow:hidden;padding:3px 5px 4px;border-radius:9px;background:rgba(10,5,20,.74);color:#f4ecff;font:700 10px/1.3 ui-monospace,Menlo,monospace;font-variant-numeric:tabular-nums;text-align:center;white-space:pre;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;cursor:pointer}
body.playing #lm{top:60px;max-height:none}@media (max-width:480px){body.playing #lm{margin-left:-14px}}@media (max-height:479px){body.playing #lm{top:5px;margin-left:-118px}}#lm b{font-size:13px}#lm.warn b{color:#ffb35c}#lm.poor b{color:#ff7a6a}#lm i{font-style:normal;font-size:8.5px;color:#c9b6ff}
#lb{position:fixed;inset:0;z-index:70;display:grid;place-content:center;background:rgba(8,4,16,.93);color:#f4ecff;font:600 12px/1.6 ui-monospace,Menlo,monospace;padding:12px;touch-action:none}#lb table{border-collapse:collapse}#lb td,#lb th{padding:3px 7px;text-align:right;border-bottom:1px solid #3a2658}#lb td:first-child,#lb th:first-child{text-align:left}#lb p{margin:10px 0 0;max-width:350px;color:#c9b6ff;overflow-wrap:anywhere}`;
  document.head.append(st); el = document.createElement('div'); el.id = 'lm'; el.setAttribute('role', 'button'); el.setAttribute('aria-label', 'Frame meter: tap to change the quality'); el.textContent = '...'; document.body.append(el);
  let down = 0, held = 0; const stop = e => { e.stopPropagation(); if (e.cancelable) e.preventDefault(); };
  el.addEventListener('pointerdown', e => { stop(e); down = 1; held = setTimeout(() => { down = 0; L.bench(); }, 700); }); for (const k of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(k, e => { stop(e); clearTimeout(held); if (k === 'pointerup' && down) cycle(); down = 0; }); for (const k of ['touchstart', 'touchend', 'mousedown', 'click', 'contextmenu']) el.addEventListener(k, stop, { passive: false });
}
function cycle() {   // auto, high, medium, low, 2D, auto ...
  if (bench) return; const order = ['auto', 'high', 'medium', 'low', '2d'], i = order.indexOf(L.auto ? 'auto' : L.now()), to = order[(i + 1) % 5]; L.auto = to === 'auto'; L.q = 0; RING.n = 0; GOV.trial = GOV.probe = GOV.test = null; GOV.full = false; GOV.beat = GOV.held ? 33.3 : 16.7; GOV.falls = {}; GOV.closed = {}; L.set(L.auto ? (PHONE ? 'low' : 'medium') : to); show();
}
function show() {
  if (!el) return; const cal = performance.now(), rate = Math.round((pics - picsAt) * 1000 / Math.max(1, cal - calAt)); picsAt = pics; calAt = cal; if ((G.mode !== 'play' || G.paused) && !bench) { el.className = ''; el.textContent = `${G.paused ? 'paused' : 'menu'}: ${rate}/s`; return; }   // off stage pictures are made at half the pace, on purpose
  const m = lately(2000); if (!m) return; const t = L.now(), p = pxNow(), held = GOV.held;
  el.className = m.fps < 45 && !held ? 'poor' : m.fps < 56 && !held ? 'warn' : ''; el.innerHTML = `<b>${m.fps.toFixed(0)}</b> fps  1% <b>${m.low.toFixed(0)}</b>\n${m.ms.toFixed(1)} ms  js ${m.js.toFixed(1)}\n<i>${bench ? 'test ' : L.auto ? 'auto ' : ''}${PT[t]} ${p[0]}\u00d7${p[1]}</i>${held ? '\nscreen at 30 Hz' : ''}`;
}
L.bench = () => {   // six to eight seconds of each tier in the same kind of play, a bot at the controls, then one table
  if (bench) return; GOV.probe = GOV.test = null; GOV.full = false; if (G.mode !== 'play') { startRound(); } G.intro = 0; G.time = Math.max(G.time, 90); G.player.isBot = true; bench = { was: L.auto ? 'auto' : L.now(), auto: L.auto, tier: L.now(), left: ['mini', 'low', 'medium', 'high', '2d', 'low'], rows: [], t: 0, x: 0, f: 0, late: 0, room: '-' }; L.auto = false; L.set(bench.left[0]); RING.n = 0;
};
function benching(ms) {
  bench.t += Math.min(ms, 250); if (bench.t < 1000) { RING.n = 0; return; } if (bench.t < 6000 && G.mode === 'play') return;
  if (!bench.m) { bench.m = lately(5000); bench.room = '-'; if (L.ok && L.on && G.mode === 'play') { bench.x = 1; bench.f = bench.late = 0; return; } }
  if (bench.x) {   // then how much room is left: the same picture painted once, twice, three times more in every frame, until frames go missing
    if (++bench.f > 3 && ms > GOV.beat * 1.6) bench.late++; if (bench.f < 28 && bench.late < 5) return; const ok = bench.late < 5; if (ok) bench.room = '+' + bench.x; else if (bench.room === '-') bench.room = '0'; bench.x = ok && bench.x < 8 && G.mode === 'play' ? bench.x + (bench.x < 4 ? 1 : 2) : 0; bench.f = bench.late = 0; if (bench.x) return; }
  const m = bench.m, p = pxNow(); if (m) bench.rows.push([PT[L.now()], m.fps.toFixed(1), m.low.toFixed(1), m.ms.toFixed(1), m.js.toFixed(1), bench.room, p.join('\u00d7')]); bench.m = null; bench.left.shift(); bench.t = 0;
  if (bench.left.length && G.mode === 'play') { L.set(bench.left[0]); return; }
  const b = bench; bench = null; L.table = b.rows; G.player.isBot = false; L.auto = b.auto; L.set(b.tier); RING.n = 0; const d = document.createElement('div'); d.id = 'lb';
  d.innerHTML = `<table><tr><th>mode</th><th>fps</th><th>1%</th><th>ms</th><th>js</th><th>room</th><th>pixels</th></tr>${b.rows.map(r => '<tr>' + r.map(v => `<td>${v}</td>`).join('') + '</tr>').join('')}</table><p></p><p>Room: how many more times the same picture fits into every frame without losing fps (+8 is the most measured).</p><p>Take a screenshot. Tap to close.</p>`; d.querySelector('p').textContent = `screen ${innerWidth}\u00d7${innerHeight} @${window.devicePixelRatio}  ${L.gpu || 'no WebGL2'}  textures ${Math.round(L.stats.texMB + L.stats.rtMB)} MB  set-up ${L.stats.buildMs || 0} ms`;
  d.addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); d.remove(); }); document.body.append(d);
}
let hush = 0, hushKey = ''; const WATCH = [];
addEventListener('resize', () => { hush = 0; });
L.idle = (gap, since) => {   // once a beat of the screen, before drawing: may this one pass without a picture? gap: since the last beat, since: since the last picture
  if (!document.hidden && gap > 0 && gap < 60) { WATCH.push(gap); if (WATCH.length > 40) { WATCH.sort((a, b) => a - b); GOV.raw = WATCH[10]; WATCH.length = 0; } }   // the screen's own beat: the quicker quarter, a loaded phone hides it from the median. It can change while you play: many Androids fall to 60 when no finger is down
  if (G.paused) { const k = [W, H, DPR, L.now(), SIDE.left].join(); if (k !== hushKey) { hush = 0; hushKey = k; } return ++hush > 3; } hush = 0;   // the round stands still: so does the picture
  if (G.mode !== 'play') return since < 25;                                          // behind the title and the gear screen half the pictures do: the phone comes cool to the first round
  return GOV.raw < 10.5 && since < 10.5 && !GOV.full;   // on a 60 Hz screen never: Safari sometimes hands over a beat early to catch up
};
L.pace = (gap, js) => {   // once a picture in play: how long since the last one, and how much of it was our own work. On the other screens once a beat
  if (document.hidden || !(gap > 0)) return; RING.ms[RING.at] = gap; RING.js[RING.at] = js || 0; RING.at = (RING.at + 1) % 720; RING.n = Math.min(720, RING.n + 1); const live = G.mode === 'play' && !G.paused;
  if (bench) benching(gap); else if (L.auto && live && (L.ok || L.on === false)) govern(gap, js || 0); else { GOV.skip = Math.max(GOV.skip, 24); GOV.test = null; if (L.auto && G.mode !== 'play') { between(); backstage(gap); } }
  if ((seen += gap) > 250) { seen = 0; show(); }
};
L.cells = () => ({ troupes: { men: MEN, wild: WILD, you: SELF, tags: TAGGED }, stage: STAGE }); L.meter = meter; L.cycle = cycle; L.lately = lately;
return L;
})();

let drawn = last, worked = 0;
frame = function (now) {   // the game's loop, with only the drawing swapped. The round moves on every beat of the screen; a picture is made on every beat, or every second one of a fast screen
  const gap = now - last, dt = Math.min(0.033, gap / 1000), c0 = performance.now(); last = now; if (LIGHT.boot(gap)) { drawn = now; requestAnimationFrame(frame); return; }
  if (G.mode === 'play') update(dt); else { G.clock += dt; for (const m of G.monsters) m.anim += dt; }
  const live = G.mode === 'play' && !G.paused, since = now - drawn, idle = !LIGHT.warm() || LIGHT.idle(gap, since); if (!idle) { drawn = now; if (!LIGHT.blank()) LIGHT.draw(); } worked += performance.now() - c0;
  if (!idle || !live) { LIGHT.pace(live ? since : gap, worked); worked = 0; } requestAnimationFrame(frame);
};
LIGHT.start(); LIGHT.meter(); if (new URLSearchParams(location.search).has('bench')) setTimeout(LIGHT.bench, 1200);
