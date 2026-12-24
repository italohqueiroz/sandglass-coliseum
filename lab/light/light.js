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
  player: '#ffd3e2', playerK: 0.62, halo: '#ff86b8', haloK: 0.20,   // owner: the glow around your own nomad looked odd and made the rest seem darker
  exposure: 1.08, bloom: 0.42, key: 0.34, vignette: 0.44, grain: 0.014,
};
const PHONE = !!(window.matchMedia && matchMedia('(pointer: coarse)').matches) || Math.min(innerWidth, innerHeight) < 500;
// mp: megapixels of the lit picture, den: most pixels per CSS pixel, blooms: levels of glow, rim: moonlit outline on the cast, dpr: sharpness of the 2D layer, how many times a second is painted anew
// (all of them still move every frame): act: a rival, wild: a scorpion, you: you, hud: the panels at the top. back: the size of the backdrop, as a share of the picture, air: how many times a second it is painted anew
const TIERS = {
  high:   { mp: PHONE ? 1.35 : 2.6, den: 2, blooms: 4, rim: 1, motes: 2, dpr: 2.5, act: 30, wild: 30, you: 60, hud: 20, back: 0.75, air: 30 },
  medium: { mp: 0.9, den: 1.75, blooms: 3, rim: 1, motes: 2, dpr: 2.5, act: 30, wild: 15, you: 60, hud: 20, back: 0.6, air: 30 },
  low:    { mp: 0.5, den: 1.25, blooms: 3, rim: 1, motes: 1, dpr: 2, act: 30, wild: 15, you: 60, hud: 15, back: 0.5, air: 30 },
  mini:   { mp: 0.3, den: 1, blooms: 3, rim: 0, motes: 1, dpr: 2, act: 30, wild: 10, you: 30, hud: 10, back: 0.5, air: 20 },   // the governor's last step before the game's own canvas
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
  bool arena=p4.w>.5; float sh=1.,uao=1.,sink=1.; if(arena){ sh=1.-min(L1.z,1.); uao=1.-min(L1.w,1.); float g=vW.y-uGround; if(g>0.) sink=exp(-g/80.)*.92+.08; }
  if(p5.z>.5) uao=1.;
  float ndl=max(dot(n,uMoonDir),0.);
  float lum=dot(alb,vec3(.3,.59,.11)); alb=mix(vec3(lum),alb,p4.x>8.?1.:p5.y)*p3.rgb;
  vec3 col=alb*(mix(uAmbDn,uAmbUp,.5-.5*n.y)*ao*uao*(uMode==1?1.9:1.) + uMoonCol*ndl*sh*p2.z*ao + LL.rgb*max(.42+n.z*.35+dot(n.xy,D)*1.1,0.)*ao)*sink;
  vec3 dyn=alb*(.42+n.z*.35)*ao*sink;
  // rim: the moon and the nearest fire draw the silhouette
  if(p5.w>0.&&uMode==0){ float ly=vW.y-p5.w; float lip=smoothstep(6.5,.8,ly)*smoothstep(-2.5,-.2,ly)*(.22+.30*vn(vec2(vW.x*.16,3.))); vec3 li=uMoonCol*(.25+.75*sh)*p2.z+LL.rgb*.95; col+=li*lip*sat3; dyn+=.95*lip*sat3; }
  float r=uMode==1?edge:smoothstep(.28,.85,nl)*pow(max(dot(n.xy/(nl+.001),normalize(uMoonDir.xy)),0.),1.5);
  float r2=smoothstep(.30,.95,nl)*max(dot(n.xy/(nl+.001),D/(length(D)+.001)),0.)*min(length(D)*1.4,1.);
  col+=(uMoonCol*r*(sh*.85+.15)*p4.x+LL.rgb*r2*p4.x*(uMode==1?.55:.35))*sink*(uMode==1?1.:(lum*1.6+.25));
  col+=alb*p2.x+pow(c,vec3(2.2))*em*(uMode==0?(c.r>c.b?vec3(1.,.66,.36):vec3(1.))*p5.x:vec3(3.2));
#ifdef BAKE
  o=vec4(col*al*.5,al); o1=vec4(dyn*p2.y*al*.5,al);   // half strength, so that glass and flame keep their glow in eight bits
#else
  o=vec4(col*al,al);
#endif
}`;
// ---- what runs every frame: finished pictures, mist, shafts
const PLA_VS = HEAD + `
layout(location=0) in vec2 aQ; layout(location=1) in vec4 i0; layout(location=2) in vec4 i1; layout(location=3) in vec4 i2; layout(location=4) in vec4 i3;
uniform vec2 uCss; out vec2 vUv; out vec2 vCss; flat out vec4 p2; flat out vec4 p3;   // i3.x sways the foot of the picture
void main(){ vec2 p=i0.xy+aQ*i0.zw; p.x+=i3.x*pow(aQ.y,1.4); vUv=mix(i1.xy,i1.zw,aQ); vCss=p; p2=i2; p3=i3; gl_Position=vec4(p.x/uCss.x*2.-1.,1.-p.y/uCss.y*2.,0,1); }`;
const PLA_IN = `in highp vec2 vUv; in highp vec2 vCss; flat in highp vec4 p2; flat in highp vec4 p3; out vec4 o; uniform highp vec2 uRes;
`;
const FAR_FS = HEADM + PLA_IN + `uniform sampler2D uT0,uL1,uSkyT;   // p2: alpha, fog, share of the arena's lights
void main(){ vec4 a=texture(uT0,vUv)*p2.x; highp vec2 s=gl_FragCoord.xy/uRes; vec3 c=a.rgb*2.; if(p2.z>0.) c+=c*texture(uL1,s).rgb*p2.z; if(p2.y>0.) c=mix(c,texture(uSkyT,s).rgb*a.a,p2.y); o=vec4(c,a.a); }`;
const NEAR_FS = HEADM + PLA_IN + `uniform sampler2D uT0,uT1,uL0;
void main(){ vec4 a=texture(uT0,vUv); o=vec4((a.rgb+texture(uT1,vUv).rgb*texture(uL0,gl_FragCoord.xy/uRes).rgb)*2.,a.a); }`;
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
// uSlide: how far the camera has gone since this picture was painted, as slid by the wall (xy) and by the horizon (zw); uTop: where the wall begins, 0 foot .. 1 top. The alpha of the picture is not coverage: it marks where a lit cast stands
const COPY_FS = HEADM + `in highp vec2 vUv; out vec4 o; uniform sampler2D uT; uniform highp vec4 uSlide; uniform float uTop; void main(){ highp vec2 d=mix(uSlide.xy,uSlide.zw,smoothstep(uTop-.03,uTop+.03,vUv.y)); o=vec4(texture(uT,vUv+d).rgb,0); }`;
const FX_VS = HEAD + `
layout(location=0) in vec2 aQ; layout(location=1) in vec4 i0; layout(location=2) in vec4 i1; layout(location=3) in vec4 i2;
uniform vec2 uCss; out vec2 vP; flat out vec4 vC; flat out vec4 vS; flat out vec2 vR;
void main(){ vec2 q=aQ*2.-1.; float c=cos(i2.x),s=sin(i2.x); vec2 r=q*i0.zw; vec2 p=i0.xy+vec2(r.x*c-r.y*s,r.x*s+r.y*c); vP=q; vC=i1; vS=i2; vR=i0.zw; gl_Position=vec4(p.x/uCss.x*2.-1.,1.-p.y/uCss.y*2.,0,1); }`;
const FX_IN = `in highp vec2 vP; flat in highp vec4 vC; flat in highp vec4 vS; flat in highp vec2 vR; out vec4 o; uniform sampler2D uL1; uniform highp vec2 uRes;
`, FX_OUT = `a=max(a,0.)*vC.a; if(vS.w<.5){ if(k!=9) c=c*(vec3(.075,.055,.10)+texture(uL1,gl_FragCoord.xy/uRes).rgb*.8); a=min(a,1.); o=vec4(c*a,a); } else o=vec4(c*a,0.);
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
  if(k==4){ float n=fbm(vP*1.7+vS.z*7.); a=smoothstep(1.,.15,r+(n-.5)*.9)*.75; c*=.72+.7*n-.25*vP.y; }                                        // dust and smoke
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
in vec2 vCss; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2; uniform vec2 uCss; uniform vec4 uCam,uMap; uniform sampler2D uS0,uS1;
void main(){ vec2 m=((vCss-uCss*.5)/uCam.z+uCam.xy)*uMap.zw+uMap.xy; o0=vec4(0); o1=texture(uS0,m); o2=texture(uS1,m); }`;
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
const finalFS = marks => HEADM + (marks ? '#define MARKS\n' : '') + `in highp vec2 vUv; out vec4 o; uniform sampler2D uT,uB; uniform float uBloom,uExp,uKey,uVig,uGrain; uniform highp float uTime; uniform vec3 uRamp[4]; uniform highp vec2 uCss,uHero;
void main(){ vec4 T=texture(uT,vUv); vec3 g=texture(uB,vUv).rgb*uBloom;
#ifdef MARKS
  g*=1.-.72*clamp(T.a,0.,1.);   // bloom is air: it veils what is far, it does not bleach the ink of whoever stands in front
#endif
  vec3 c=T.rgb+g; highp vec2 q=vUv-.5,hd=(vUv-uHero)*uCss; float hero=exp(-dot(hd,hd)/26000.);
  c*=uExp*(1.-uVig*smoothstep(.18,.78,length(q*vec2(.92,1.)))*(1.-hero)); c=min(c,vec3(60.));
  c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14); c=pow(clamp(c,0.,1.),vec3(1./2.2));
  float Y=dot(c,vec3(.2126,.7152,.0722)); vec3 r=Y<.18?mix(uRamp[0],uRamp[1],Y/.18):Y<.5?mix(uRamp[1],uRamp[2],(Y-.18)/.32):mix(uRamp[2],uRamp[3],(Y-.5)/.5);   // one key colour runs through the picture
  float mx=max(c.r,max(c.g,c.b)),mn=min(c.r,min(c.g,c.b)),sat=(mx-mn)/(mx+.001); r*=(Y+.004)/(dot(r,vec3(.2126,.7152,.0722))+.004); c=mix(c,r,uKey*(1.-.55*smoothstep(.55,.9,sat)*smoothstep(.25,.6,mx)));
  highp float gn=fract(52.9829189*fract(dot(gl_FragCoord.xy+fract(uTime)*vec2(67.,41.),vec2(.06711056,.00583715)))); c+=(gn-.5)*uGrain; o=vec4(c,1); }`;

/* ---------- GL plumbing ---------- */
let gl = null, SCN = 'hdr', prog = {}, tex = {}, rt = {}, quad = null, quadV = null, plaB = null, sprB = null, fxB = null, fnB = null, litB = null, key = '', rkey = '', RW = 0, RH = 0, VW = 0, VH = 0, tick = 0;   // RW x RH: the lit picture; VW x VH: whatever is being painted right now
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
function vao(floats, slots) {
  const v = gl.createVertexArray(), b = gl.createBuffer(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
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
function say(p, k, a, b) { const c = p.c[k]; if (c && c[0] === a && c[1] === b) return; p.c[k] = [a, b]; if (b === undefined) gl.uniform1f(p.u[k], a); else gl.uniform2f(p.u[k], a, b); }
function use(name) { const p = prog[name]; if (progNow !== p.p) gl.useProgram(progNow = p.p); return p.u; }
function tri() { gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); L.stats.draws++; }

/* ---------- the game's painters as texture generators ----------
   Each painter runs twice through a hooked 2D context: once for colour, with the dark ink outlines left out,
   once for light, where only lamp glass, flames and lit windows are white and everything else covers them in black. */
const INKS = new Set(['#5a3140', '#7d4a22', '#43223f', '#241426', '#2c5546', '#6a2c30', '#8a3f4a']);
const BOLD = { '#7d4a22': '#a36a26', '#241426': '#6b4420', '#6a2c30': '#9a4638', '#5a3140': '#7a4a4c', '#43223f': '#5c3050' };   // strokes thick enough to be the shape itself keep it, in the colour of the material
const LAMP = new Set(['#ffd98a', '#fff4dc', '#f6ad72', '#fde2ae', '#48307a', '#6a4aa8']);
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
  gl.bindFramebuffer(gl.FRAMEBUFFER, t.f); gl.viewport(cx, cy, cw, ch); gl.disable(gl.BLEND); const u = use('lay'); gl.uniform2f(u.uCss, w, h); gl.uniform4f(u.uCam, x + w / 2, y + h / 2, 1, 0); gl.uniform1f(u.uFlip, -1); moonlight(u); gl.uniform4fv(u.uMap, MAP.uv); gl.uniform1f(u.uGround, GROUND);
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
  const t = target(AW, AH, 'srgb', 2); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  for (const q of JOBS) { const s = q.kind && src[q.kind] || q.art(); if (q.kind) src[q.kind] = s; expose(s, q.o, q.x, q.y, q.w, q.h, t, q.cx, q.cy, q.pw, q.ph); if (!q.kind) drop(s); const c = { x: q.x, y: q.y, w: q.w, h: q.h, u0: q.cx / AW, v0: q.cy / AH, u1: (q.cx + q.pw) / AW, v1: (q.cy + q.ph) / AH, sway: q.sway }; if (q.kind) (q.back ? BEHIND : BEFORE).push(c); else SPOT[q.name] = c; yield; }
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
function foreground() {   // 760 x 170, really out of focus: the shapes are averaged over a disc, so no edge is ever a line
  const P2 = CanvasRenderingContext2D.prototype, main = ctx, sh = document.createElement('canvas'), k = 0.5; sh.width = 780 * k; sh.height = 200 * k; const x = sh.getContext('2d'); x.scale(k, k); x.translate(10, 10); x.lineJoin = x.lineCap = 'round'; ctx = x; try { foreShapes(); } finally { ctx = main; }
  const N = 40; main.globalCompositeOperation = 'lighter'; main.globalAlpha = 1 / N; for (let i = 0; i < N; i++) { const r = 7 * Math.sqrt((i + 0.5) / N), a = i * 2.39996, dx = Math.cos(a) * r, dy = Math.sin(a) * r; for (const w of [-760, 0, 760]) if (w === 0 || (w < 0 ? dx > -10 : dx < 10)) P2.drawImage.call(main, sh, w - 10 + dx, dy - 10, 780, 200); } main.globalAlpha = 1; main.globalCompositeOperation = 'source-over';
}
function foreShapes() {
  const rnd = envRng(515), hill = (y0, amp, ph, col) => { ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, 171); for (let x = 0; x <= 760; x += 8) { const u = x / 760 * TAU; ctx.lineTo(x, y0 - amp * (0.6 * Math.sin(u * 2 + ph) + 0.4 * Math.sin(u * 5 + ph * 2))); } ctx.lineTo(760, 171); ctx.fill(); };
  const col = (x, y, w, h, a) => { ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.fillStyle = '#6a5a86'; ctx.fillRect(-w / 2, -h, w, h); ctx.fillRect(-w * 0.70, -h - 6, w * 1.40, 10); ctx.fillStyle = '#8d7aa8'; ctx.fillRect(w * 0.2, -h, w * 0.3, h); envPoly('#6a5a86', [-w * 0.55, -h - 5, -w * 0.42, -h - 26, -w * 0.05, -h - 34, w * 0.20, -h - 16, w * 0.55, -h - 5]); ctx.restore(); };
  col(150, 170, 34, 96, -0.16); col(206, 172, 26, 48, 0.32); col(560, 172, 38, 78, 0.12);
  hill(118, 20, 0.6, '#5a4a74');
  for (const [gx, n, H1] of [[60, 9, 74], [320, 13, 92], [470, 7, 60], [690, 11, 84]]) for (let i = 0; i < n; i++) { const x = gx + (i - n / 2) * 5, h = H1 * (0.5 + rnd() * 0.5), l = (i - n / 2) * 5 + (rnd() - 0.3) * 22; ctx.fillStyle = '#63527e'; ctx.beginPath(); ctx.moveTo(x - 3, 152); ctx.quadraticCurveTo(x + l * 0.1 - 3, 150 - h * 0.6, x + l * 1.5, 150 - h); ctx.quadraticCurveTo(x + l * 0.3 + 3, 150 - h * 0.5, x + 3.5, 152); ctx.fill(); }
  hill(142, 12, 2.4, '#4c3d66');
}
let SEEN = [0, 0, 0, 0], MAP = null, baseH = 0; const BEHIND = [], BEFORE = [];   // SEEN: the part of the world the camera can show. MAP: the light of the fires that never move, over all of it
const STONE = { r: 0.085, g: 0.064, b: 0.125, sat: 0.55, rim: 0.9, recv: 1.7 }, BR = { r: 0.24, g: 0.18, b: 0.22, sat: 0.8, rim: 1.3 }, PROP = { r: 0.80, g: 0.66, b: 0.80, sat: 0.7, rim: 1.0, noao: 1, glow: 0.62, recv: 1.0 };   // the plane you walk on is the dark one: its lip carries the light
const FAR = { recv: 0, moon: 0.4, arena: 0, rim: 0.15, noao: 1 };
const deviceDpr = () => Math.min(window.devicePixelRatio || 1, 2.5);
function basis() { if (!baseH || Math.abs(H - baseH) > 170) baseH = H; return [W, baseH, deviceDpr(), SCALE].join('x'); }   // Safari's address bar comes and goes: that is not a new screen
function stillMap() {
  const m = SEEN, w = m[2] - m[0], h = m[3] - m[1], t = target(w * 0.36, h * 0.36, 'hdr', 2); t.uv = [-m[0] / w, 1 + m[1] / h, 1 / w, -1 / h]; into(t); gl.disable(gl.BLEND); gl.bindVertexArray(quadV);
  let u = use('occ'); const see = () => { gl.uniform2f(u.uCss, w, h); gl.uniform4f(u.uCam, m[0] + w / 2, m[1] + h / 2, 1, 0); gl.uniform4fv(u.uSlab, slabs); }; see(); gl.uniform3fv(u.uMoonDir, D2.dir); tri();
  ln = 0; stillLights(); u = use('still'); see(); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); send(litB, ln); gl.bindVertexArray(litB.v); from(litB, 0); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, ln); gl.disable(gl.BLEND); gl.deleteFramebuffer(t.f); return t;
}
const build = () => { warming = null; for (const _ of building()); }; let warming = null;
L.warm = () => {   // the first time, on the title screen: a few milliseconds of it on every beat, so that the title comes up smoothly on a phone that needs half a second for all of it; in one go if a round is already on (a lost context come back, a very quick thumb): play is never blank. True when there is something to show
  if (!L.ok || !L.on || key && !warming) return true; const t0 = performance.now(); if (!warming || key !== basis()) warming = building(); try { do if (warming.next().done) { warming = null; return true; } while (G.mode === 'play' || performance.now() - t0 < 6); } catch (e) { warming = null; key = ''; return true; } return false;   // on an error the ordinary road is taken, which knows how to fall back
};
function* building() {   // once per screen size
  era++; JOBS.length = 0;
  const t0 = performance.now(), hb = (key = basis(), baseH), dd = deviceDpr(), k2 = Math.min(dd, PHONE ? 1.75 : 2), ws = SCALE / 0.72; let sent = L.stats.sent || 0;
  for (const n in tex) for (const q of ['lit', 'dyn', 'alb']) if (tex[n][q]) gl.deleteTexture(tex[n][q]); if (MAP) MAP.t.forEach(x => gl.deleteTexture(x)); tex = {}; L.stats.texMB = 0;
  { const vw = W / SCALE / 2, vh = Math.max(H, hb) / SCALE / 2 + 60, m = 16, cx = 2 * vw < WW ? [0, WW] : [WW / 2 - vw, WW / 2 + vw]; SEEN = [cx[0] - m, Math.min(VIEW_TOP, 745 - vh) - m, cx[1] + m, Math.min(GROUND + 320, Math.max(VIEW_BOTTOM, 745 + vh) + m)]; }
  const k = Math.min(SCALE * k2, (gl.getParameter(gl.MAX_TEXTURE_SIZE) - 64) / (SEEN[2] - SEEN[0]));   // no picture wider than the chip can hold
  { const c = document.createElement('canvas'); c.width = c.height = 1; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 1, 1); tex.black = { lit: upload(c, false) }; }
  {
    MAP = stillMap(); let s; yield;
    s = bake(320, 240, k2, 0, () => {   // the painter's moon, turned into a sphere: lit from the upper right, earthshine on the rest
      envDrawMoon(); ctx.globalCompositeOperation = 'destination-out'; ctx.beginPath(); ctx.arc(114, 86, 13.5, 0, TAU); CanvasRenderingContext2D.prototype.fill.call(ctx); ctx.globalCompositeOperation = 'source-over';   // one moon: the small second one only ever showed as a stray ball on top of the hourglass
      const g = ctx.createRadialGradient(223, 106, 10, 219, 111, 46); g.addColorStop(0, 'rgba(92,52,120,0)'); g.addColorStop(0.42, 'rgba(92,52,120,.20)'); g.addColorStop(1, 'rgba(84,44,116,.80)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(210, 120, 30.6, 0, TAU); CanvasRenderingContext2D.prototype.fill.call(ctx);
    }, { em: true }); far('moon', s, { ...FAR, moon: 0, emis: LOOK.discK, sat: 0.9, rim: 0, r: 1, g: 0.80, b: 1.02 }); drop(s); yield;
    const mh = clamp(hb * 0.32, 110, 340), mw = mh * 0.52;
    s = bake(mw, mh, k2, 0, () => envDrawMonument(mw, mh)); L.mon = [mw, mh]; far('mon', s, { ...FAR, moon: 0.5, emis: 0.10, sat: 0.5, r: 0.8, g: 0.66, b: 1, rim: 0.7 }); drop(s); yield;
    const dl = Math.round(720 * ws), dh = Math.round(hb * 0.16 + 130); L.dune = [dl, dh];
    for (const [i, d] of [[30, 3, 0.4], [24, 4, 2.1], [18, 5, 4.4]].entries()) {   // the game's dune painter makes its own canvas; it is drawn into a hooked one. Far away and in mist: half as fine is enough
      const keepK = ENV.k; ENV.k = Math.min(k2, 1.5); let c; try { c = dunes(dl, dh, d[0] * ws, d[1], d[2], ['#8a6a96', '#9a7aa0', '#b890a8'][i], ['#6e4f80', '#8a628c', '#a87a98'][i], 'rgba(255,226,220,.55)'); } finally { ENV.k = keepK; }   // the dune painter reads its density from ENV
      s = bake(dl, dh, Math.min(k2, 1.5), 0, x => CanvasRenderingContext2D.prototype.drawImage.call(x, c, 0, 0, dl + 2, dh) || melt(dl, dh), { tile: true, noEm: true }); far('dune' + i, s, { ...FAR, moon: 0.62 - i * 0.1, sat: 0.25, r: 0.62, g: 0.42, b: 0.82, relief: 0.8 }, 1, true); drop(s); yield;
    }
    s = bake(360, 400, Math.min(k2 * ws, 3), 1, envDrawWall, { tile: true, hole: '#643759', seed: 40 }); yield;
    far('wallF', s, { ...FAR, sat: 0.2, r: 0.30, g: 0.21, b: 0.48, rim: 0.5, relief: 0.6, glow: 0.26 }, 0.6, true); far('wall', s, { ...FAR, moon: 0.36, sat: 0.24, r: 0.36, g: 0.27, b: 0.55, rim: 1.1, relief: 0.8, glow: 0.42 }, 1, true); drop(s); yield;
    s = bake(760, 170, k2 * 0.42, 0, foreground, { tile: true, keepInk: true, noEm: true }); far('fore', s, { recv: 0, moon: 0, arena: 0, noao: 1, sat: 0.3, r: 0.10, g: 0.07, b: 0.16, rim: 0, relief: 0 }, 1, true); drop(s); yield;
    for (const b of [0, 1]) { s = bake(24, 74, k2 * ws, 0, () => banner(b)); far('ban' + b, s, { ...FAR, sat: 0.35, r: 0.62, g: 0.42, b: 0.7, rim: 0.6 }); drop(s); } yield;
    // the arena itself, each piece lit where it stands
    piece('floor', -560, GROUND - 4, WW + 1120, 324, k, 2, () => { ctx.translate(560, 4); envDrawFloor(-560, WW + 1120, 320); }, { noEm: true }, { r: 0.80, g: 0.66, b: 0.66, sat: 0.70, rim: 0.7, relief: 0.8, recv: 1.7, lip: GROUND });
    [1, -1].forEach((d, i) => piece('pil' + i, (i ? WW : -80) - 22, 56, 124, GROUND - 48, k, 1, () => { ctx.translate(22, 4); envDrawPillar(d); }, { seed: 90 + i * 50 }, { ...STONE, rim: 0.7, noao: 1, r: 0.09, g: 0.07, b: 0.135 }));
    for (const p of P) if (!p.ground) piece('tier' + p.i, p.x - 26, p.y - 14, p.w + 52, 118, k, 1, () => { ctx.translate(26, 14); envDrawTier(p); }, { seed: p.i * 97 }, { ...STONE, noao: 1, lip: p.y });
    const dk = P[5]; piece('chain', dk.x + 5.5, dk.y - 490, 12, 480, k, 0, () => envDrawChain(480), { noEm: true }, BR);
    small(k); yield* assemble();
  }
  // jewels: sixteen turns of one stone
  { const kj = Math.min(SCALE * Math.min(dd, 2.2) * 1.12, 2.3), c = document.createElement('canvas'), n = Math.ceil(34 * kj); c.width = n * 16; c.height = n; const x = c.getContext('2d'), main = ctx; ctx = x; try { for (let i = 0; i < 16; i++) { x.setTransform(kj, 0, 0, kj, (i + 0.5) * n, n / 2); fxJewel(0, 0, 9.5, L.castGL ? fxJEWEL : ['#ffc0e2', '#ff58aa', '#cf3288'], i / 16 * Math.PI, -1); } } finally { ctx = main; }
    if (!L.castGL) { const r = document.createElement('canvas'), q = r.getContext('2d'), d = Math.max(1, Math.round(1.1 * kj / SCALE)); r.width = c.width; r.height = n; q.drawImage(c, 0, 0); q.globalCompositeOperation = 'source-in'; q.fillStyle = '#ffd6ea'; q.fillRect(0, 0, r.width, n); x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'destination-over'; for (const [u, v] of [[d, -d], [d, 0], [0, -d]]) x.drawImage(r, u, v); x.globalCompositeOperation = 'source-over'; }   // their rim of light is painted once, here
    GEMS.cv = c; GEMS.n = n; GEMS.u = n / kj; if (L.castGL) { const s = { alb: upload(c, true), w: c.width, h: n, mode: 1, px: kj, uw: c.width / kj, uh: n / kj }, t = target(s.w, n, 'srgb', 1); expose(s, { arena: 0, recv: 0, emis: 1.0, sat: 1.05, rim: 0.3, glow: 0.7, noao: 1 }, 0, 0, s.uw, s.uh, t, 0, 0, s.w, n); drop(s); finish('gems', t, {}); } }
  if (L.castGL) {   // the cast on a sheet: only where a canvas reaches the GPU in no time
    cast.k = Math.min(SCALE * Math.min(DPR, 2.2) * 1.12, 2.3); cast.H = cast.k > 1.75 ? 1536 : 1024; cast.cv.width = 2048; cast.cv.height = cast.H; cast.used = cast.prev = 0; tex.cast = { alb: emptyTex(2048, cast.H, true), w: 2048, h: cast.H, mode: 1 };
    under.k = Math.min(DPR, 1.5); under.cv.width = Math.round(W * under.k); under.cv.height = Math.round(H * under.k); tex.under = { alb: emptyTex(under.cv.width, under.cv.height, false), w: under.cv.width, h: under.cv.height, mode: 2 };
  }
  L.stats.buildMs = Math.round(performance.now() - t0); L.stats.built = (L.stats.sent || 0) - sent; skyAt = -9; if (L.settle) L.settle();
}
function small(k) {   // ropes, pennants, props and gates: a few pictures, every copy of them lit at its own place
  BEHIND.length = BEFORE.length = 0; const add = (kind, x, y, w, h, o, back, more) => JOBS.push({ kind, x, y, w, h, o, back, cw: Math.ceil(w * k), ch: Math.ceil(h * k), art: art[kind], ...more });
  const art = { rope: () => bake(20, 178, k, 0, () => envDrawRope(172), { noEm: true }), pen0: () => bake(20, 26, k * 1.2, 0, () => pennant(0), { noEm: true }), pen1: () => bake(20, 26, k * 1.2, 0, () => pennant(1), { noEm: true }), gate: () => bake(72, 100, k, 0, () => { ctx.translate(36, 90); envDrawGate(); }) };
  for (const q of ['cactus', 'pot', 'lamp', 'rubble']) art[q] = () => bake(60, 70, k * 1.2, q === 'rubble' ? 1 : 0, () => { ctx.translate(30, 63); envDrawPropArt(q); });
  for (const r of ROPES) add('rope', r.x - 10, r.y1, 20, 178, { ...BR, noao: 1, sat: 0.6, r: 0.28, g: 0.21, b: 0.26 }, 1);
  for (const p of P) { if (p.ground || p.start) continue; const att = p.x === 0 ? -1 : 1; for (let x = p.x + 62, i = 0; x < p.x + p.w - 40; x += 118, i++) { const lx = x - p.x; if ((att < 0 && lx < 100) || (att > 0 && lx > p.w - 100) || ROPES.some(r => r.top === p && Math.abs(r.x - x) < 18)) continue; add('pen' + ((i + p.i) % 2 === 0 ? 1 : 0), x - 10, p.y + 33, 20, 26, { ...STONE, noao: 1 }, 1, { sway: x }); } }
  for (const p of PROPS) add(p.kind, p.x - 30 * p.s, p.y - 63 * p.s, 60 * p.s, 70 * p.s, PROP, 0); for (const g of GATES) add('gate', g.x - 36, g.y - 90, 72, 100, { sat: 0.8, rim: 1.3, noao: 1, glow: 0.35, r: 0.8, g: 0.92, b: 1.4 }, 0);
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
const LIST = Array.from({ length: 160 }, () => ({ p: '', t: null, at: 0, n: 0, add: false })); let cn = 0;
function note(p, t, at, add) {   // a new entry, or one more of the same kind. Light only adds, so in a row of lights it does not matter who is first: a glow may join the glows before the flames before it
  const c = cn > cut && LIST[cn - 1]; if (c && c.p === p && c.t === t) { c.n++; c.add = c.add && add; return; } if (add && c && c.add && cn - 1 > cut) { const b = LIST[cn - 2]; if (b.p === p && b.t === t) { b.n++; return; } }
  if (cn >= 160) return; const q = LIST[cn++]; q.p = p; q.t = t; q.at = at; q.n = 1; q.add = !!add;
}
function pic(p, t, x, y, w, h, a, b, c, d, sway, e, f, g, u0, v0, u1, v1) {   // screen px
  if (pn >= 500 || !t && p !== 'fog' && p !== 'shaft' || x > W || y > H || x + w < 0 || y + h < 0) return; const i = pn * PF, A = plaA; A[i] = x; A[i + 1] = y; A[i + 2] = w; A[i + 3] = h; A[i + 4] = u0 || 0; A[i + 5] = v0 || 0; A[i + 6] = u1 === undefined ? 1 : u1; A[i + 7] = v1 === undefined ? 1 : v1; A[i + 8] = a; A[i + 9] = b; A[i + 10] = c; A[i + 11] = d; A[i + 12] = sway; A[i + 13] = e; A[i + 14] = f; A[i + 15] = g; note(p, t, pn++);
}
const back = (t, x, y, w, h, fog, recv, sway, u0, v0, u1, v1, a) => pic('far', t, x, y, w, h, a === undefined ? 1 : a, fog, recv || 0, 0, sway || 0, 0, 0, 0, u0, v0, u1, v1);
const stand = (q, dx, sway) => { if (q) pic('near', tex.arena, X(q.x + (dx || 0)), Y(q.y), q.w * SCALE, q.h * SCALE, 1, 0, 0, 0, sway || 0, 0, 0, 0, q.u0, q.v0, q.u1, q.v1); };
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
    if (cur === 'near') { plug(0, c.t.lit); plug(1, c.t.dyn); } else if (cur === 'far') plug(0, c.t.lit);
    else if (cur === 'spr') { const t = c.t, u = prog.spr.u; plug(0, t.alb); gl.uniform1i(u.uMode, t.mode); gl.uniform2f(u.uTexel, 1 / t.w, 1 / t.h); gl.uniform1f(u.uPx, cast.k); if (t.mode === 1) gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, c.n); if (cur === 'spr') over(); L.stats.draws++;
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
const put = (c, o) => { if (c) spr(tex.cast, X(c.x), Y(c.y), c.w * SCALE, c.h * SCALE, o, c.u0, c.v0, c.u1, c.v1); };
const REACH = { whip: 176, staff: 92, hammer: 96, hook: 100, rod: 92, bow: 80 };
const CAST = { mon: [], pick: [], bomb: [], fight: [], fly: [], snare: [], shot: [], gemf: [] };
function paintCast() {
  const main = ctx, g0 = glow, s0 = shadow, half = W / SCALE / 2; for (const k in CAST) CAST[k].length = 0;
  cellOpen(); missed.length = 0; ctx = cast.x2; glow = noop; shadow = noop; drawPart = 1;   // light, halos and contact shadows are made on the GPU
  const seen = (x, m) => Math.abs(x - G.cam.x) < half + m;
  try {
    for (const f of G.fighters) { if (!seen(f.x, 110)) continue; const r = (f.swingT > 0 && REACH[f.weapon.id]) || 84; CAST.fight.push({ f, c: cell(f.x, f.y, r, r, 124, 16, () => drawFighter(f)) }); }
    for (const m of G.monsters) { if (!seen(m.x, 60)) continue; const r = m.r * 1.5 + 26; CAST.mon.push({ m, c: cell(m.x, m.y, r, r, m.r * 2 + 34, 14, () => drawMonster(m)) }); }
    for (const b of G.bombs) if (seen(b.x, 50)) CAST.bomb.push({ b, c: cell(b.x, b.y, 48, 48, b.tele > 0 ? 142 : 62, 14, () => bombDrawLying(b)) });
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

/* ---------- one frame ---------- */
const CALM = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
const SANDY = new Set(['#e8cf9a', '#c99f5f', '#f0cf8f', '#fff0c4', '#d9a964', '#a9744a', '#ffd9b0', '#b98d56', '#5c3050', '#8f596c', ...fxSTONE]);
const trail = [];   // where the player has just been: drawing only
const flick = (t, ph) => Math.sin(t * 60 + ph) * 0.5 + Math.sin(t * 37 + ph * 1.7) * 0.5;
const D2 = {};   // the look, parsed once
function parseLook() {
  era++;
  D2.sky = new Float32Array(LOOK.sky.flatMap(lin)); D2.moonGlow = mulc(lin(LOOK.moonGlow), LOOK.moonGlowK); D2.moon = mulc(lin(LOOK.moon), LOOK.moonK); D2.up = mulc(lin(LOOK.ambUp), LOOK.ambK * 2.2); D2.dn = mulc(lin(LOOK.ambDn), LOOK.ambK * 2.2);
  for (const k of ['torch', 'blast', 'lamp', 'jewel', 'gate', 'fuse', 'teal', 'player', 'halo', 'shaft']) D2[k] = lin(LOOK[k]);
  const m = LOOK.moonDir, l = Math.hypot(...m); D2.dir = m.map(v => v / l); D2.dust = mulc(lin('#7a3f78'), 0.62); D2.mist1 = D2.sky.slice(9, 12); D2.mist2 = D2.sky.slice(12, 15);
  D2.ramp = new Float32Array(['#0a0618', '#3a1c52', '#a5608e', '#ffe6e0'].flatMap(h => scorpionsHex(h).map(v => v / 255)));
}
L.parseLook = parseLook;
const slabs = new Float32Array(20); P.filter(p => !p.ground).forEach((p, i) => slabs.set([p.x, p.x + p.w, p.y, 0], i * 4));
function moonlight(u) { gl.uniform3fv(u.uMoonDir, D2.dir); gl.uniform3fv(u.uMoonCol, D2.moon); gl.uniform3fv(u.uAmbUp, D2.up); gl.uniform3fv(u.uAmbDn, D2.dn); }
function shared(name) {   // switch program; what the whole pass shares is told to each program once, what never changes once per build
  const p = prog[name], u = use(name); if (p.seen === pass) return u; p.seen = pass;
  say(p, 'uCss', W, H); if (u.uRes) say(p, 'uRes', VW, VH); if (u.uTime) say(p, 'uTime', G.clock % 1000); if (u.uCam) gl.uniform4f(u.uCam, (W / 2 - ox) / SCALE, (H / 2 - oy) / SCALE, SCALE, G.clock);
  if (u.uSky) { say(p, 'uHz', L.hz); say(p, 'uMoonAt', L.moonX, L.moonY); } if (p.era === era) return u; p.era = era;
  if (u.uSky) { gl.uniform3fv(u.uSky, D2.sky); gl.uniform3fv(u.uMoonGlow, D2.moonGlow); } if (u.uMoonDir) { moonlight(u); gl.uniform1f(u.uGround, GROUND); gl.uniform1f(u.uFlip, 1); }
  if (u.uSlab) gl.uniform4fv(u.uSlab, slabs); if (u.uMap) gl.uniform4fv(u.uMap, MAP.uv); return u;
}
const heaps = new Map();
function heapJewels() { heaps.clear(); for (const p of G.pickups) { const k = Math.round(p.x / 56) * 4096 + Math.round(p.y / 56); let h = heaps.get(k); if (!h) heaps.set(k, h = { x: 0, y: 0, n: 0, k: 0 }); h.x += p.x; h.y += p.y; h.n++; h.k += p.life < JEWEL_FADE ? 0.5 : 1; } }
const away = (x, y) => { const p = G.player; return p ? clamp(1.15 - Math.hypot(x - p.x, y - p.y) / 420, 0.32, 1) : 1; };   // other people's sparks shine less the farther they are from you
function stillLights() {
  still = true; for (const x of [11, WW - 11]) for (const y of [380, 680]) light(x, y - 18, 46, 310, D2.torch, 0.70);
  for (const p of PROPS) if (p.kind === 'lamp') light(p.x, p.y - 34 * p.s, 40, 200, D2.lamp, 0.55); for (const f of [0.27, 0.73]) light(P[5].x + P[5].w * f, P[5].y + 62, 34, 200, D2.lamp, 0.64); still = false; STILL.set(litA.subarray(0, ln * LF)); STILL.n = ln;
}
const STILL = new Float32Array(LF * 40);   // the same list, kept for the cast, which is lit on the 2D layer
function collectLights(t) {
  ln = 0; const pl = G.player; heapJewels();
  if (pl) light(pl.x, pl.y - 34, 54, 220, D2.player, 0.30 * (pl.burrowT > 0 ? 0.5 : 1));   // the glow that belongs to you comes first: the list is capped
  for (const x of [11, WW - 11]) for (const y of [380, 680]) light(x, y - 18, 46, 310, D2.torch, 0.10 + flick(t, y) * 0.10);   // the steady part of a fire is in the pictures already (stillLights): only its flicker is new every frame
  for (const p of PROPS) if (p.kind === 'lamp') light(p.x, p.y - 34 * p.s, 40, 200, D2.lamp, 0.07 + flick(t, p.ph) * 0.07);
  for (const f of [0.27, 0.73]) light(P[5].x + P[5].w * f, P[5].y + 62, 34, 200, D2.lamp, 0.08 + flick(t, f * 9) * 0.08);
  for (const g of GATES) { const c = pl && pl.gateCd > 0 && G.mode === 'play' ? 0.3 : 1; let use = 0; for (const e of G.gateFx) if (e.i === g.i) use = Math.max(use, 1 - (t - e.t) / 0.45); light(g.x, g.y - GATE.cy, 32, 180 + use * 160, D2.gate, 0.62 * c + use * 1.8); }
  for (const b of G.bombs) if (b.tele <= 0) light(b.x + 10, b.y - 34, 28, 130, D2.fuse, 0.50 + 0.2 * Math.sin(t * 31));
  for (const b of G.flying) light(b.x, b.y - 14, 30, 210, D2.fuse, 1.5 + 0.3 * Math.sin(t * 31));
  for (const s of G.snares) light(s.x, s.y, 26, 130, D2.teal, 0.8);
  for (const s of G.shots) if (s.kind === 'rang') light(s.x, s.y, 24, 110, D2.lamp, 0.6);
  for (const b of G.bolts) light((b.x1 + b.x2) / 2, (b.y1 + b.y2) / 2, 40, 240, D2.lamp, 1.2 * b.life / 0.22);
  for (const m of G.monsters) { if (m.type === 'imp') light(m.x, m.y - 26, 22, 80, D2.fuse, 0.32); if (m.type === 'scarab') light(m.x, m.y - 18, 26, 130, D2.lamp, 0.8); if (m.type === 'golem') light(m.x, m.y - 24, 20, 70, D2.gate, 0.22); }
  for (const f of G.fighters) {
    if (f.bomb && f.burrowT <= 0) light(f.x + 8, f.y - 96, 28, 140, D2.fuse, 0.8 + 0.2 * Math.sin(t * 31));
    if (f.swingT > 0) light(f.x + f.dir * 42, f.y - 30, 34, 170, f === pl ? D2.player : glc3(f.color), (f === pl ? 1.5 : 0.8) * f.swingT / f.swingDur);
  }
  for (const p of G.parts) {   // a burst lights the arena for as long as it is on screen
    if (p.delay > 0) continue; const a = clamp(p.life / p.max, 0, 1);
    if (p.k === 'burst' && p.r > 60) light(p.x, p.y - 20, 90, CALM ? 300 : 460, D2.blast, (CALM ? 1.0 : 2.0) * a * a * a); else if (p.k === 'flash' && p.r > 7) light(p.x, p.y, 30, 90 + p.r * 4, glc3('#ffe2c0'), 1.0 * a * away(p.x, p.y));
    else if (p.k === 'ring' && p.color !== '#241426' && p.r1 > 30 && !p.flat) light(p.x, p.y, 34, 150, glc3(p.color), 0.8 * a);
  }
  for (const h of heaps.values()) light(h.x / h.n, h.y / h.n - 14, 20 + h.n * 2, 74 + Math.min(h.n, 8) * 6, D2.jewel, 0.55 * Math.sqrt(h.k) / (1 + h.k * 0.06));
}
const STARS = [], GRAINS = [];   // points of light with a place of their own: in the sky, and in the sand
{ const r = envRng(77); for (let i = 0; i < 46; i++) STARS.push({ u: r(), v: Math.pow(r(), 1.3) * 0.62, s: 0.55 + r() * 0.5, k: r() < 0.28 ? 0.95 : 0.42, ph: r() * 90, sp: 1 + r() * 3 }); for (let i = 0; i < 230; i++) GRAINS.push({ x: r() * WW, y: GROUND + 2 + r() * r() * 90, ph: r() * 900 }); }
function drawBack(t) {
  const px = G.cam.x, dy = (G.cam.y - 700) * SCALE, ws = SCALE / 0.72;
  L.hz = H * 0.47 - dy * 0.15; L.moonX = W * 0.77 - px * 0.015; L.moonY = H * 0.155 - dy * 0.04;
  for (const s of STARS) { const y = s.v * L.hz; fxq(s.u * W, y, 2.1 * s.s, 2.1 * s.s, STAR, s.k * (0.6 + 0.4 * Math.sin(t * s.sp + s.ph)) * (1 - s.v * 1.3), 0, S_GLOW, 0, 1); }
  back(tex.moon, L.moonX - 210, L.moonY - 120, 320, 240, 0.05);
  const [mw, mh] = L.mon, mx = W * 0.5 + (WW / 2 - px) * 0.06 * SCALE - mw / 2, mby = H * 0.415 - dy * 0.06; back(tex.mon, mx, mby - mh, mw, mh, 0.44);
  const stx = mx + mw / 2, sty = mby - mh * 0.48, stl = mh * 0.215;
  fxq(stx, sty + stl / 2, stl / 2, 1.6, SANDC, 0.8, Math.PI / 2, S_BEAM, 0, 1); for (let j = 0; j < 5; j++) { const q = (t * 0.45 + j / 5) % 1; fxq(stx, sty + q * q * stl * 0.92, 2, 4, SANDC, 0.9 - q * 0.6, 0, S_GLOW, 0, 1); }
  fxq(stx, sty + stl, mw * 0.3, 9, D2.shaft, 0.10, 0, S_GLOW, 0, 1);
  const [dl, dh] = L.dune; for (let i = 0; i < 3; i++) { const d = DUNES[i], s = px * d[0] * SCALE + d[1]; back(tex['dune' + i], 0, H * d[2] - d[3] * ws - dy * d[4], W, dh, d[5], 0, 0, s / dl, 0.004, (s + W) / dl, 0.996); }
  // standing mist behind the arcade
  const w0 = H * 0.455 - dy * 0.34, tw = 360 * ws, th = 400 * ws, shift = px * 0.34 * SCALE; BACK.top = 1 - w0 / H;
  fogCard(0, w0 - 90 * ws, W, 230 * ws, D2.mist1, 0.55, 3.1, 0.010, 0);
  { const q = 0.60, s2 = px * 0.24 * SCALE + 70, y2 = H * 0.455 - dy * 0.24 + 92 * ws; back(tex.wallF, 0, y2, W, th * q, 0.50, 0, 0, s2 / (tw * q), 0.0012, (s2 + W) / (tw * q), 0.9988); fogCard(0, y2 + 20 * ws, W, 250 * ws, D2.mist2, 0.5, 5.7, -0.012, 0); }
  back(tex.wall, 0, w0, W, th, 0.24, 1.0, 0, shift / tw, 0.0012, (shift + W) / tw, 0.9988);
  const o = ((shift % tw) + tw) % tw;
  for (let x = -o - tw, n = 0; x < W + tw; x += tw / 2, n++) back(tex['ban' + (n % 2 === 0 ? 1 : 0)], x - 12 * ws, w0 + 93.5 * ws, 24 * ws, 74 * ws, 0.10, 0.9, (Math.sin(t * 1.4 + n * 1.9) * 3.2 + Math.sin(t * 2.3 + n) * 1.2) * ws);
  for (let x = -o - tw, n = 0; x < W + tw; x += tw / 2, n++) fxq(x + 90 * ws, w0 + 146 * ws, 40 * ws, 40 * ws, D2.lamp, 0.13 + flick(t, n * 2.1) * 0.02, 0, S_GLOW, 0, 1);
  // shafts: moonlight comes through every arch and leans across the arena
  for (let x = -o - tw, n = 0; x < W + tw * 1.5; x += tw / 2, n++) { const cx = x + 90 * ws, w = 112 * ws; if (cx < -200 * ws || cx > W + 280 * ws) continue; const c = D2.shaft; shaftCard(cx - w / 2, w0 + 104 * ws, w, 330 * ws, c, LOOK.shaftK * (1 + 0.12 * Math.sin(t * 0.3 + n)), -150 * ws, (n * 0.37 + Math.floor(shift / tw) * 0.74) % 7); }
  fogCard(0, w0 + 215 * ws, W, 210 * ws, D2.mist2, 0.42, 9.4, 0.016, 0.10);
}
const STAR = [0.9, 0.82, 1], SANDC = [0.8, 0.55, 0.66], SAND = [0.95, 0.62, 0.62], DUNES = [[0.08, 0, 0.365, 30, 0.08, 0.70], [0.13, 300, 0.395, 24, 0.13, 0.50], [0.19, 90, 0.43, 18, 0.19, 0.34]];
function shaftCard(x, y, w, h, c, a, lean, seed) { if (x + w < 0 || x + lean > W) return; const keep = pn; pic('shaft', null, Math.min(x, W), y, w, h, c[0], c[1], c[2], a, lean, seed, 0, 0); if (pn > keep) plaA[keep * PF] = x; }   // it leans to the left: judged by its foot, not by its box
function drawArena(t) {
  const half = W / SCALE / 2 + 60, vis = (x, m) => Math.abs(x - G.cam.x) < half + m, items = l => { for (const q of l) stand(q, 0, q.sway ? (Math.sin(t * 2 + q.sway * 0.02) * 2.6 + Math.sin(t * 3.7 + q.sway) * 1.1) * SCALE : 0); };
  const dk = P[5]; stand(SPOT.pil0); stand(SPOT.pil1); stand(SPOT.chain); stand(SPOT.chain, dk.w - 23); items(BEHIND); for (const p of P) if (!p.ground) stand(SPOT['tier' + p.i]); stand(SPOT.floor);
  for (const g of GATES) if (vis(g.x, 60)) wf(g.x, g.y - GATE.cy, 84, 104, INKY, 0.92, 0, S_SHADE, 0, 0);   // a gate stands in a recess: the shade behind it is what draws its hoop, so it need not shine as brightly as you do
  items(BEFORE);
  const pl = G.player, cool = G.mode === 'play' && pl && pl.gateCd > 0;
  if (TIERS[L.tier].motes > 1) for (const g of GRAINS) { if (!vis(g.x, 0)) continue; const k = Math.pow(0.5 + 0.5 * Math.sin(t * 1.7 + g.ph + G.cam.x * 0.05), 8); if (k < 0.06) continue; const d = pl ? (g.x - pl.x) * (g.x - pl.x) / 16000 : 9; wf(g.x, g.y, 1.7, 1.7, D2.moon, k * (0.5 + 1.6 * Math.exp(-d)) * Math.exp(-(g.y - GROUND) / 60), 0, S_GLOW, 0, 1); }   // grains of the floor that catch the light
  for (const g of GATES) { if (!vis(g.x, 60)) continue; let use2 = 0; for (const e of G.gateFx) if (e.i === g.i) use2 = Math.max(use2, 1 - (t - e.t) / 0.45); const k = cool ? 0.28 : 1; wf(g.x, g.y - GATE.cy, GATE.rx, GATE.ry, D2.gate, (L.castGL ? 0.46 : 0.34) * k + use2 * 1.7, 0, S_PANE, g.dir * 0.9, 1); wf(g.x, g.y - GATE.cy, 74, 84, D2.gate, 0.10 * k + use2 * 0.3, 0, S_GLOW, 0, 1); }
  // fire
  const fire = (x, y, s, ph, k) => { wf(x, y - s * 1.0, s * 1.5, s * 2.0, D2.torch, 1.45 * k, 0, S_FLAME, ph % 5, 1); wf(x, y - s, s * 7, s * 7, D2.torch, (0.12 + flick(t, ph) * 0.015) * k, 0, S_GLOW, 0, 1); };
  for (const x of [11, WW - 11]) for (const y of [380, 680]) if (vis(x, 60)) { fire(x, y - 7, 8.5, y, 0.72); for (let j = 0; j < 4; j++) { const q = (t * 0.45 + j / 4 + y * 0.37) % 1; wf(x + Math.sin(q * 7 + j * 2 + y) * 9, y - 20 - q * 70, 2.2, 2.2, D2.torch, (1 - q) * 3, 0, S_GLOW, 0, 1); } }
  for (const p of PROPS) if (p.kind === 'lamp' && vis(p.x, 30)) fire(p.x, p.y - 31.5 * p.s, 4.6 * p.s, p.ph, 0.48);
  for (const f of [0.27, 0.73]) fire(dk.x + dk.w * f, dk.y + 66.5, 4.4, f * 9, 0.9);
  // sand that never stops running
  for (const s of envTRICKLES) { const on = s.main ? 0.8 : clamp(Math.sin(t * 0.4 + s.x) * 3 - 0.9, 0, 1); if (on <= 0 || !vis(s.x, 0)) continue; const len = s.y1 - s.y0, n = Math.round(len / 40); wf(s.x, s.y0 + len / 2, len / 2, 2.2, SAND, 0.10 * on, Math.PI / 2, S_BEAM, 0, 1); for (let j = 0; j < n; j++) { const q = (t * 0.8 + j / n + s.x * 0.01) % 1; wf(s.x + Math.sin(j * 7.3) * 0.7, s.y0 + q * q * (len - 8), 5 + q * 7, 1.6, SAND, (0.55 - q * 0.2) * on, Math.PI / 2, S_BEAM, 0, 1); } wf(s.x, s.y1 - 2, 20, 5, SAND, 0.14 * on, 0, S_GLOW, 0, 1); }
}
const INKY = [0.01, 0.0, 0.02], JEWEL = { sz: 0, y: 0, i: 0, a: 1 }, GEMS = { cv: null, n: 0, u: 0 };   // GEMS: sixteen turns of one stone, painted once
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
  if (pl) { const cy = pl.y - 34, br = 0.94 + 0.06 * Math.sin(t * 2.6), low = pl.burrowT > 0 ? 0.4 : pl.inv > 0 && pl.stun <= 0 && Math.floor(t * 18) % 2 ? 0.5 : 1;   // (dimmer on the frames the painter blinks you out) your halo goes behind everybody: whoever stands next to you is drawn against it, not washed by it
    wf(pl.x, cy, 128, 118, D2.halo, LOOK.haloK * 0.42 * br * low, 0, S_GLOW, 0, 1); wf(pl.x, cy, 60, 66, D2.halo, LOOK.haloK * 0.70 * br * low, 0, S_GLOW, 0, 1); wf(pl.x, cy, 44, 52, D2.player, LOOK.haloK * 0.50 * br * low, 0, S_GLOW, 0, 1);
  }
  const haze = (x, y, rx, ry, k) => { if (Math.abs(x - G.cam.x) < half + 40) wf(x, y, rx, ry, D2.shaft, k, 0, S_GLOW, 0, 1); };   // a breath of lit mist behind the dark actors, so their outline always has something to stand against
  for (const m of G.monsters) if (m.type === 'golem' || m.type === 'beetle') haze(m.x, m.y - m.r, m.r * 2.6 + 14, m.r * 2 + 12, m.type === 'golem' ? 0.16 : 0.09); for (const f of G.fighters) if (f !== pl && f.burrowT <= 0) haze(f.x, f.y - 32, 66, 62, 0.13); for (const b of G.bombs) if (b.tele <= 0) haze(b.x, b.y - 14, 34, 32, 0.15);
  for (const m of G.monsters) if (weakFor(pl, m)) wf(m.x, m.y - m.r, m.r * 1.5 + 26, m.r * 1.5 + 26, D2.teal, 0.10, 0, S_GLOW, 0, 1);
  if (onGPU) for (const q of CAST.mon) { const m = q.m; put(q.c, { recv: m.type === 'golem' ? 0.8 : 1.15, moon: m.type === 'golem' ? 0.5 : 0.75, sat: 0.95, r: m.type === 'golem' ? 0.72 : 1, b: m.type === 'golem' ? 1.1 : 1, rim: m.type === 'golem' ? 1.7 : 1.2, relief: 0.8, noao: 1, emis: (m.type === 'golem' ? 0.05 : 0.13) + (m.flash > 0.06 ? 0.8 : 0), glow: m.type === 'imp' ? 0.16 : m.type === 'scarab' ? 0.3 : m.type === 'golem' ? 0.2 : 0.03 }); }
  if (onGPU) for (const p of CAST.pick) { const q = turn(p); back(tex.gems, X(p.x - q.sz / 2), Y(q.y - q.sz / 2), q.sz * SCALE, q.sz * SCALE, 0, 0.1, 0, q.i / 16, 0, (q.i + 1) / 16, 1, q.a); }
  if (onGPU) { for (const q of CAST.bomb) put(q.c, { recv: 1.1, emis: 0.10, sat: 1, rim: 1.0, glow: 0.45, noao: 1 });
    if (under.on) spr(tex.under, 0, 0, W, H, { emis: 0.9, recv: 0.25, a: 0.85 });
    for (const q of CAST.fight) if (q.f !== pl) put(q.c, { recv: 0.75, moon: 0.7, emis: 0.17, sat: 1.0, rim: 1.4, glow: 0.05, noao: 1, relief: 0.8 }); }
  // you: a trail of light, a halo in the haze, then the body lit from inside
  if (pl) {
    const last = trail[0]; if (last && (last.t > t || Math.hypot(last.x - pl.x, last.y - pl.y) > 70)) trail.length = 0;   // a teleport or a new round starts a new trail
    if (!trail[0] || trail[0].t !== t) trail.unshift({ x: pl.x, y: pl.y, t }); while (trail.length && t - trail[trail.length - 1].t > 0.34) trail.pop(); if (trail.length > 48) trail.length = 48;
    for (let i = 1; i < trail.length; i++) { const a = trail[i - 1], b = trail[i], d = Math.hypot(a.x - b.x, a.y - b.y); if (d < 0.6) continue; const q = 1 - (t - b.t) / 0.34, an = Math.atan2(a.y - b.y, a.x - b.x); wf((a.x + b.x) / 2, (a.y + b.y) / 2 - 24, d * 0.75, 17 * q, D2.halo, 0.30 * q * q, an, S_BEAM, 0, 1); }
    if (onGPU) { const pq = CAST.fight.find(q => q.f === pl); if (pq) put(pq.c, { recv: 0.12, moon: 0.5, emis: LOOK.playerK * 0.62, sat: 1.2, rim: 1.0, glow: 0.04, noao: 1, relief: 0.7 }); }
    if (pl.burrowT <= 0) for (let i = 0; i < 9; i++) { const q = (t * (0.5 + (i % 3) * 0.13) + i * 0.377) % 1, an = i * 2.4 + t * 0.9, r = 20 - q * 8; wf(pl.x + Math.cos(an) * r - pl.dir * (pl.moving ? q * 16 : 0), pl.y - q * 74, 2.6 * (1 - q * 0.5), 2.6 * (1 - q * 0.5), D2.halo, Math.sin(q * Math.PI) * 2.6, 0, S_GLOW, 0, 1); }   // rose sand that rises from your feet
  }
  if (onGPU) { for (const q of CAST.fly) put(q.c, { recv: 0.35, emis: 0.16, sat: 1, rim: 1.2, glow: 0.45, noao: 1 }); for (const q of CAST.snare) put(q.c, { recv: 0.5, emis: 0.9, sat: 1, rim: 0.4, glow: 1, noao: 1 });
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
const veilOf = c => { let g = VEIL.get(c); if (!g) { g = c.createLinearGradient(0, 0, 0, 1); g.addColorStop(0, 'rgba(134,44,132,.30)'); g.addColorStop(0.40, 'rgba(64,14,84,.58)'); g.addColorStop(1, 'rgba(14,4,32,1)'); VEIL.set(c, g); } return g; };
function lightAt(x, y) {   // the light that falls on one actor, colour in LA[0..2] with its strongest part 1, strength in LA[3]
  let r = 0, g = 0, b = 0; for (let s = 0; s < 2; s++) { const A = s ? STILL : litA, n = s ? STILL.n : ln; for (let i = s ? 0 : 1; i < n; i++) { const o = i * LF, dx = A[o] - x, dy = A[o + 1] - y, R = A[o + 3], q = (dx * dx + dy * dy) / (R * R); if (q >= 1) continue; const k = A[o + 7] * (1 - q) * (1 - q) / (1 + q * R * R / (A[o + 2] * A[o + 2]) * 0.55); r += A[o + 4] * k; g += A[o + 5] * k; b += A[o + 6] * k; } }   // s 0 skips entry 0: your own glow
  const m = Math.max(r, g, b, 1e-4); LA[0] = r / m; LA[1] = g / m; LA[2] = b / m; LA[3] = m; return m;
}
const tintNow = () => { const q = v => Math.round(Math.pow(v, 1 / 2.2) * 12), k = q(LA[0]) * 169 + q(LA[1]) * 13 + q(LA[2]); let s = TINT.get(k); if (!s) TINT.set(k, s = `rgb(${[LA[0], LA[1], LA[2]].map(v => Math.round(q(v) / 12 * 255)).join()})`); return s; };
function dusk(c, x, y, w, h, k) {   // night over whatever is painted inside this rectangle, and the colour of the nearest fire
  const m = Math.min(1, lightAt(x + w / 2, y + h * 0.6)); c.globalCompositeOperation = 'source-atop'; c.save(); c.translate(x, y); c.scale(w, h); c.globalAlpha = k * (1 - 0.65 * m); c.fillStyle = veilOf(c); c.fillRect(0, 0, 1, 1); if (m > 0.12) { c.globalAlpha = 0.11 * m; c.fillStyle = tintNow(); c.fillRect(0, 0, 1, 1); } c.restore(); c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
}
// scorpions are painted with their own palette seen at night: the same tones, each one darkened by itself, so the shell keeps its contrast (a veil would flatten it) and no paint is spent on it
const NIGHT = { beetle: [0.70, 0.50, 0.66], imp: [1.00, 0.50, 0.60], golem: [0.44, 0.38, 1.00], scarab: [0.98, 0.74, 0.60] }, NIGHTS = {}, tones0 = scorpionsTones;
function nightTones(type, state) {
  if (state === 3) return tones0(type, 3); const k = type + state; if (NIGHTS[k]) return NIGHTS[k]; const T = tones0(type, state), o = {}, t = NIGHT[type] || NIGHT.beetle;
  for (const n in T) { const g = n === 'hi' || n === 'accHi' || n === 'acc' ? 1.3 : 1; o[n] = '#' + lin(T[n]).map((v, i) => Math.round(255 * Math.pow(Math.min(1, Math.pow(v, 1.12) * t[i] * g), 1 / 2.2)).toString(16).padStart(2, '0')).join(''); } return NIGHTS[k] = o;
}
const MOONRIM = '#b9a4ee', bits = (...a) => a.reduce((n, v) => n * 2 + (v ? 1 : 0), 1), blankSheet = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d'); };
const settle = c => { const s = SCALE * DPR; c.setTransform(s, 0, 0, s, ox * DPR, oy * DPR); };   // world units on #c
function sheet(T) {   // the next sheet of the ring, empty, as big as this screen needs
  const N = T.parts + (T.parts > 1 ? 2 : 1), i = T.turn = (T.turn + 1) % N, k = SCALE * DPR, w = T.w * (T !== SELF && (k > 2.1 || W / SCALE > 900) ? 2 : 1); T.ring.length = Math.min(T.ring.length, N); let S = T.ring[i]; if (!S) S = T.ring[i] = { a: blankSheet(w, T.h), r: null, w, h: T.h, x: 0, y: 0, row: 0 };
  if (S.w !== w) { S.w = w; for (const q of [S.a, S.r]) if (q) q.canvas.width = w; } const used = S.y + S.row; for (const q of [S.a, S.r]) if (q && used) { q.setTransform(1, 0, 0, 1, 0, 0); q.globalAlpha = 1; q.clearRect(0, 0, S.w, used); } S.x = S.y = S.row = 0; return S;
}
function place(c, S) { if (S.x + c.w + 2 > S.w) { S.x = 0; S.y += S.row; S.row = 0; } if (S.y + c.h + 2 > S.h || c.w + 2 > S.w) return false; c.X = S.x; c.Y = S.y; c.S = S; S.x += c.w + 2; S.row = Math.max(S.row, c.h + 2); return true; }
function cellsRest() { for (const [who, c] of CELLS) if (tick - c.seen > 40) CELLS.delete(who); }
// T: his troupe, who, his place, how far he reaches (left, right, up, down), what he looks like now (sig: a change does not wait for his turn), every: seconds between paintings, his painter, how many curves that takes, his share of night, the colour of his rim
function stage(T, who, x, y, l, r, t, b, sig, every, draw, cost, shade, rim) {
  const k = SCALE * DPR, L0 = Math.ceil(l * k), T0 = Math.ceil(t * k), w = L0 + Math.ceil(r * k), h = T0 + Math.ceil(b * k); let c = CELLS.get(who);
  if (!c) { let i = 0; for (let j = 1; j < T.parts; j++) if (partOf(T, j).n < partOf(T, i).n) i = j; CELLS.set(who, c = { T, i, at: -9, sig: -1, w: 0, h: 0, L0: 0, T0: 0, X: 0, Y: 0, S: null, ok: false }); }   // a newcomer joins the part with the fewest
  if (c.i >= T.parts) c.i %= T.parts; c.quick = every < T.parts / 30 - 0.004; c.seen = tick; c.x = x; c.y = y; c.t = t; c.draw = draw; c.cost = cost; c.shade = shade; c.stale = false; c.next = [sig, w, h, L0, T0, rim]; const now = c.sig !== sig || c.w !== w || c.h !== h || c.rim !== rim || !c.S;
  for (const g of c.quick ? T.part : [partOf(T, c.i)]) { if (g.i >= T.parts) continue; g.n++; g.cost += cost; g.every = Math.min(g.every, c.quick ? T.parts / 30 : every); if (now) g.want = c.S ? Math.max(g.want, 1) : 9; } STAGE.push(c); return c;   // whoever is quick is painted with every part of his troupe
}
const curtain = () => { STAGE.length = 0; for (const T of ALL) for (const g of T.part) { g.n = g.cost = g.want = 0; g.every = 1; g.go = false; } };
let stageAt = 0;
const PLENTY = 240;   // curves: what is painted anew on one frame, unless a single turn is more than that
function rehearse() {   // whose turn is it? The one who has waited longest, counted in beats of his own, then the next one if there is time for him too. Somebody with no picture yet never waits
  const main = ctx, now = G.clock, long = now - stageAt > 0.025, parts = []; stageAt = now; let load = 0; L.stats.painted = 0; L.stats.men = false;
  for (const T of ALL) for (const g of T.part) { if (!g.n || g.i >= T.parts) continue; parts.push(g); const since = now - g.at; if (since < 0) g.want = 9; else if (g.want < 9) g.want = since > 1 / 30 - 0.004 ? Math.max(since / g.every, g.want ? 1.5 : 0) : 0; }   // 1.5: his looks have changed
  let left = long ? PLENTY * 2 : PLENTY, first = true; for (const g of parts.filter(g => g.want > 0.9).sort((a, b) => (b.T === SELF ? 8 : b.want) - (a.T === SELF ? 8 : a.want))) if (first || g.cost <= left) { g.go = true; left -= g.cost; first = false; } for (const g of parts) if (g.want === 9 || L.pose) g.go = true;   // L.pose: everybody at once, for a still to be measured
  for (const g of parts) {
    if (!g.go) continue; const T = g.T, k = SCALE * DPR; g.at = now; if (T === MEN) L.stats.men = true; const S = sheet(T), q = S.a, mine = STAGE.filter(c => c.T === T && (c.i === g.i || c.quick || c.S === S || !c.S)).sort((a, b) => b.next[2] - a.next[2]); let rims = false;   // c.S === S: nobody may be left on a sheet that is wiped
    for (const c of CELLS.values()) if (c.S === S && !mine.includes(c)) c.S = null;   // and whoever is off the screen just now has lost his picture: he is painted at once when he comes back
    for (const c of mine) { c.stale = true; [c.sig, c.w, c.h, c.L0, c.T0, c.rim] = c.next; c.S = null; c.ok = place(c, S); if (!c.ok) { L.stats.restarts = (L.stats.restarts || 0) + 1; continue; } L.stats.painted++; load += c.cost; if (c.rim) rims = true;
      q.save(); q.beginPath(); q.rect(c.X, c.Y, c.w, c.h); q.clip(); q.setTransform(k, 0, 0, k, c.X + c.L0 - c.x * k, c.Y + c.T0 - c.y * k); q.lineJoin = q.lineCap = 'round'; ctx = q; try { q.save(); c.draw(); q.restore(); if (c.shade) c.shade(q); } finally { ctx = main; q.restore(); } }
    if (!rims) continue; if (!S.r) S.r = blankSheet(S.w, S.h); const e = S.r, d = Math.round(0.8 * DPR); e.setTransform(1, 0, 0, 1, 0, 0);
    for (const c of mine) { if (!c.ok || !c.rim) continue; const m = lightAt(c.x, c.y - c.t * 0.4); e.globalAlpha = 1; e.drawImage(q.canvas, c.X, c.Y, c.w - d, c.h - d, c.X + d, c.Y, c.w - d, c.h - d); e.globalCompositeOperation = 'source-atop'; e.fillStyle = c.rim; e.fillRect(c.X, c.Y, c.w, c.h); if (m > 0.15) { e.globalAlpha = Math.min(0.9, m * 1.2); e.fillStyle = tintNow(); e.fillRect(c.X, c.Y, c.w, c.h); } e.globalCompositeOperation = 'source-over'; }
  }
  L.stats.load = load;
}
function enter(c) {   // on whole pixels: a copy between pixels would be a blurred one
  if (!c.ok) { ctx.save(); c.draw(); ctx.restore(); return; } const x = Math.round((ox + c.x * SCALE) * DPR) - c.L0, y = Math.round((oy + c.y * SCALE) * DPR) - c.T0, d = Math.round(0.8 * DPR); ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (c.rim) ctx.drawImage(c.S.r.canvas, c.X, c.Y, c.w, c.h, x, y - d, c.w, c.h); ctx.drawImage(c.S.a.canvas, c.X, c.Y, c.w, c.h, x, y, c.w, c.h); settle(ctx);
}
const HOOP = { cv: null, k: 0 };
function hoops() {   // the gates' brass hoops, on the sharp layer: painted once with the pane cut out of them, so that the light swirling behind shows through, then two copies a frame at most. The eye finds a gate by its hoop
  const k = SCALE * DPR, half = W / SCALE / 2 + 40; if (HOOP.k !== k) {
    HOOP.k = k; const w = Math.ceil(72 * k) + 4, h = Math.ceil(100 * k) + 4, c = blankSheet(w, h), main = ctx, d = Math.max(1, Math.round(0.9 * DPR)); c.setTransform(k, 0, 0, k, 36 * k + 2, 90 * k + 2); c.lineJoin = c.lineCap = 'round'; ctx = c; try { envDrawGate(); } finally { ctx = main; }
    c.globalCompositeOperation = 'destination-out'; c.beginPath(); c.ellipse(0, -GATE.cy, GATE.rx - 2.8, GATE.ry - 2.8, 0, 0, TAU); c.fill(); c.globalCompositeOperation = 'source-atop'; const g = c.createLinearGradient(0, -86, 0, 6); g.addColorStop(0, 'rgba(74,34,120,.05)'); g.addColorStop(0.72, 'rgba(58,20,92,.32)'); g.addColorStop(1, 'rgba(18,6,38,.86)'); c.fillStyle = g; c.fillRect(-40, -92, 80, 104);
    const r = blankSheet(w, h); r.drawImage(c.canvas, 0, 0); r.globalCompositeOperation = 'source-in'; r.fillStyle = '#c3b0f4'; r.fillRect(0, 0, w, h); c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'destination-over'; for (const [u, v] of [[d, -d], [d, 0], [0, -d]]) c.drawImage(r.canvas, u, v); HOOP.cv = c.canvas; }   // the moon's side of the brass
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; for (const g of GATES) if (Math.abs(g.x - G.cam.x) < half) ctx.drawImage(HOOP.cv, Math.round((ox + (g.x - 36) * SCALE) * DPR) - 2, Math.round((oy + (g.y - 90) * SCALE) * DPR) - 2); settle(ctx);
}
const TAGS = []; let inkKey = 0;
function castOver() {
  const T = TIERS[L.tier], moon = T.rim ? MOONRIM : '', pl = G.player, half = W / SCALE / 2, seen = (x, m) => Math.abs(x - G.cam.x) < half + m, g0 = glow, s0 = shadow; const wild = GOV.test ? TIERS[GOV.test.to].wild : T.wild; WILD.parts = Math.max(1, Math.round(30 / wild));   // while the room for a richer tier is measured, scorpions are painted as often as it would paint them
  if (tick % 30 === 0) cellsRest(); curtain(); TAGS.length = 0; if (inkKey !== SCALE * DPR) { inkKey = SCALE * DPR; CELLS.clear(); for (const q of ALL) q.ring.length = 0; }
  const mon = [], bom = [], men = []; let me = null;
  for (const m of G.monsters) if (seen(m.x, 60)) {   // whoever bites, flashes, climbs out of the sand or runs like the gilded one is painted 30 times a second on every tier; the walk of the others is a cycle of seven to eleven pictures on the lighter ones
    const r = m.r * 1.5 + 28, weak = weakFor(pl, m), quick = m.type === 'scarab' || m.flash > 0 || m.grow < 1 || m.def.aggro && m.atkCd > 1.4 || Math.abs(m.kx) > 20;
    mon.push(stage(WILD, m, m.x, m.y, r, r, m.r * 2 + 34, m.r * 0.5 + 28, bits(m.dir > 0, weak, m.daze > 0, m.chill > 0, m.idle, m.flash > 0.06), quick ? 1 / 30 : 1 / wild, () => drawMonster(m), 70, m.flash > 0.06 ? null : q => dusk(q, m.x - m.r * 2.6, m.y - m.r * 2.7, m.r * 5.2, m.r * 2.7 + 6, 0.20), moon)); }
  for (const b of G.bombs) if (seen(b.x, 50)) bom.push(stage(WILD, b, b.x, b.y, 52, 52, b.tele > 0 ? 146 : 62, 20, b.tele > 0 ? 1 : 0, 1 / wild, () => bombDrawLying(b), 25, b.tele > 0 ? null : q => dusk(q, b.x - 17, b.y - 34, 34, 38, 0.12), moon));
  for (const f of G.fighters) if (f !== pl && seen(f.x, 110)) men.push(nomad(f, moon, 1 / T.act)); if (pl && T.you < 60) me = stage(SELF, pl, pl.x, pl.y, ...reach(pl), looks(pl), 1 / T.you, () => drawFighter(pl), 88, null, '');
  if (!L.hideTags) { for (const f of G.fighters) if (f !== pl && seen(f.x, 140)) tag(f); if (pl) tag(pl); }   // yours last: nobody's name covers it
  glow = noop; shadow = noop; scorpionsTones = nightTones; drawPart = 1;
  try {
    rehearse(); hoops(); trails(); ctx.globalAlpha = 1; for (const c of mon) enter(c);
    for (const p of CAST.pick) { const q = turn(p); ctx.globalAlpha = q.a; ctx.drawImage(GEMS.cv, q.i * GEMS.n, 0, GEMS.n, GEMS.n, p.x - q.sz / 2, q.y - q.sz / 2, q.sz, q.sz); } ctx.globalAlpha = 1;   // loose jewels in front of the scorpions: they are what you are here for
    for (const c of bom) enter(c); for (const c of men) enter(c); if (me) enter(me); else if (pl) drawFighter(pl); ctx.globalAlpha = 1;
    for (const b of G.flying) bombArt(b.x, b.y, 11.5, 2, b.spin); for (const q of G.snares) fxDrawSnare(q); for (const q of G.shots) fxDrawShot(q); for (const p of G.parts) if (p.gem && !(p.delay > 0)) fxDrawFlyGem(p);
  } finally { glow = g0; shadow = s0; scorpionsTones = tones0; drawPart = 0; }
}
const reach = f => { const r = (f.swingT > 0 && (REACH[f.weapon.id] || 84) + 20) || 84; return [r, r, 128, f.swingT > 0 ? 52 : 34]; }, looks = f => bits(f.dir > 0, f.grounded, f.stun > 0, f.bomb, f.burrowT > 0, f.ghostT > 0, f.chill > 0, f.onRope, f.inv > 0 && Math.floor(G.clock * 18) % 2);
const nomad = (f, rim, every) => stage(MEN, f, f.x, f.y, ...reach(f), looks(f), f.swingT > 0 || f.aimT > 0 ? 1 / 30 : every, () => drawFighter(f), 88, q => dusk(q, f.x - 58, f.y - 92, 116, 100, 0.36), rim);   // a rival
function tag(f) {   // a name tag: a rival's is shaped again only when what it says changes, yours fifteen times a second for the little arrow that bobs over it
  const m = nomadsFx.get(f), row = nomadsTagRow.get(f) || 0, me = f === G.player; if (!m || G.mode !== 'play' || f.burrowT > 0 || f.x < 120 || f.x > WW - 120) { TAGS.push(f); return; }   // against the arena wall the tag stops and its nomad does not
  const u = clamp(10.5 / SCALE, 12, 15) / 12, was = m.lift || 0, lift = was + (row - was) * 0.25, y = f.y - 108 - lift * 22 * u;
  const c = stage(TAGGED, m, f.x, y, me ? 70 : 112, me ? 70 : 112, (me ? 34 : 15) * u, 15 * u, f.jewels * 2 + (f.bomb ? 1 : 0), G.clock - m.popT < 0.22 ? 1 / 30 : me ? 1 / 15 : 1, () => { m.lift = was; drawPart = 2; try { drawFighter(f); } finally { drawPart = 1; } }, 15, null, ''); c.lift = [m, lift]; TAGS.push(c);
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
  for (const f of G.fighters) { const w = f.weapon; if (!(f.swingT > 0) || w.shot || !(w.id === 'daggers' || w.id === 'hook' || w.id === 'whip')) continue; const u = 1 - f.swingT / f.swingDur, me = f === pl, R = Math.min(w.reach || 74, 150) * 1.05, h = 12 + 10 * (1 - u); ctx.globalAlpha = Math.min(1, (me ? 1.6 : 0.8) * (1 - u * u) * (0.4 + 0.6 * u)); ctx.save(); ctx.translate(f.x + f.dir * R * 0.55, f.y - 27); ctx.scale(f.dir, 1); ctx.drawImage(lux('beam', me ? '#ffd3e2' : f.color), -R * 0.55, -h / 2, R * 1.1, h); ctx.restore(); }
  for (const p of G.parts) {
    if (p.delay > 0 || p.gem || !(p.k === 'burst' && p.r <= 60 || p.k === 'flash' && p.r <= 40 && !CALM)) continue; const a = clamp(p.life / p.max, 0, 1), R = p.k === 'burst' ? p.r * (0.8 + 0.6 * fxOutCubic(1 - a)) : p.r * 1.7; ctx.globalAlpha = Math.min(1, a * 1.15) * away(p.x, p.y) * (p.k === 'burst' ? 0.9 : 0.75);
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot || 0); ctx.drawImage(lux('star', p.k === 'burst' && fxParseCol(p.color) ? p.color : '#ffd8c4'), -R, -R, R * 2, R * 2); ctx.restore();
  }
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
}
function drawBlasts() {   // the body of an explosion, painted after the stone and before the cast: whoever stands in it is a dark shape against the fire
  for (const p of G.parts) { if (p.delay > 0 || !(p.k === 'burst' && p.r > 60 || p.k === 'flash' && p.r > 40)) continue; const a = clamp(p.life / p.max, 0, 1), q = 1 - a, c = glc3(p.color);
    if (p.k === 'flash') { if (!CALM) wf(p.x, p.y, p.r * 1.5, p.r * 1.5, D2.fuse, a * 1.1, 0, S_GLOW, 0, 1); continue; }
    const R = p.r * (0.7 + 0.6 * fxOutCubic(q)), z = a * a * a * (CALM ? 0.4 : 1); wf(p.x, p.y, R * 1.2, R * 1.2, D2.blast, z * 1.35, p.rot, S_STAR, 9, 1); wf(p.x, p.y, R * 0.75, R * 0.75, c, z * 0.9, p.rot + Math.PI / 4, S_STAR, 14, 1); wf(p.x, p.y, R * 1.1, R * 1.1, D2.blast, z * 0.62, 0, S_GLOW, 0, 1); wf(p.x, p.y, 210, 185, D2.blast, a * 0.26, 0, S_GLOW, 0, 1);
  }
}
function drawEnergy(t) {
  const pl = G.player;
  for (const f of G.fighters) {   // the arc of a blow, in the light of whoever strikes
    if (!(f.swingT > 0) || f.weapon.shot) continue; const u = 1 - f.swingT / f.swingDur, me = f === pl, w = f.weapon, R = Math.min(w.reach || 74, 150) * (w.id === 'whip' ? 1 : 1.05), c = me ? D2.player : glc3(f.color), a = (me ? 2.4 : 1.1) * (1 - u * u) * (0.4 + u);
    if (w.id === 'staff') for (const s of [1, -1]) wf(f.x, f.y - 26, f.dir * s * 66, 60, c, a, f.dir * s * (-1.2 + u * 2.2), S_ARC, 0, 1); else if (w.id === 'daggers' || w.id === 'hook' || w.id === 'whip') wf(f.x + f.dir * R * 0.55, f.y - 27, R * 0.55 * f.dir, 5 + 5 * (1 - u), c, a * 1.2, 0, S_BEAM, 0.9, 1); else wf(f.x + f.dir * 6, f.y - 32, f.dir * R, R * 0.92, c, a, f.dir * (-1.15 + u * 1.75), S_ARC, 0, 1);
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
      case 'flash': if (p.r <= 40) wf(p.x, p.y, p.r * 2.6, p.r * 2.6, [1, 0.84, 0.74], a * (CALM ? 0 : 1.8 * far), 0, S_GLOW, 0, 1); break;
      case 'burst': { if (p.r > 60) break; const R = p.r * (0.7 + 0.6 * fxOutCubic(q)), z = a * far; wf(p.x, p.y, R * 1.15, R * 1.15, c, z * 2.2, p.rot, S_STAR, 16, 1); wf(p.x, p.y, R * 0.7, R * 0.7, c, z * 1.5, p.rot + Math.PI / 4, S_STAR, 14, 1); break; }
      case 'star': wf(p.x, p.y, p.r * 1.7 * Math.sqrt(a), p.r * 1.7 * Math.sqrt(a), c, 2.4 * far * Math.min(1, a * 3), p.rot, S_STAR, 26, 1); break;
      case 'ring': { if (p.color === '#241426') break; const R = p.r + (p.r1 - p.r) * fxOutCubic(q); wf(p.x, p.y, R + p.lw, (R + p.lw) * (p.flat ? 0.3 : 1), hot ? c : D2.shaft, a * a * (hot ? (p.r1 > 60 ? (p.color === '#fff4dc' ? 0.35 : 0.95) : 1.6 * far) : 0.6), 0, S_RING, clamp(p.lw * (0.3 + 0.7 * a) / (R + p.lw), 0.02, 0.4), 1); break; }
      case 'in': case 'chip': { const sp2 = Math.hypot(p.vx, p.vy), an = p.k === 'in' || p.tumble || sp2 < 40 ? p.rot : Math.atan2(p.vy, p.vx), r = p.r * (0.55 + 0.45 * Math.sqrt(a)); if (hot) { wf(p.x, p.y, r * (1.5 + Math.min(2.6, sp2 / 130)), r * 0.95, c, 2.0 * Math.min(1, a * 3), an, S_BEAM, 0.8, 1); } else wf(p.x, p.y, r * 1.35, r, c, Math.min(1, a * 3.2), an, S_CHIP, 0, 0); break; }
      default: { const R = p.r * (0.6 + 0.9 * fxOutCubic(q)); if (hot) wf(p.x, p.y, R * 1.8, R * 1.8, c, 0.8 * a, 0, S_GLOW, 0, 1); else wf(p.x, p.y, R * 1.55, R * 1.55, c, (p.still ? 0.42 : 0.62) * a * (2 - a), p.rot, S_DUST, p.rot, 0); }
    }
  }
  // motes that hang in the light, near and far
  for (const m of envMOTES) for (let j = 0; j < TIERS[L.tier].motes; j++) { const near = m.front, pf = near ? 1.15 : 0.6, x = (((m.u * W + j * 131 + t * m.sp * (near ? 22 : 13) - G.cam.x * pf * SCALE) % (W + 30)) + W + 30) % (W + 30) - 15, y = (((m.v * H + j * 217 + t * m.sp * 5 + Math.sin(t * 0.5 + m.ph + j) * 16 - G.cam.y * pf * SCALE) % H) + H) % H, r = m.s * (near ? 2.6 : 1.7); if (y > Y(GROUND) - 4) continue; fxq(x, y, r, r, D2.shaft, (0.30 + 0.22 * Math.sin(t * 1.2 + m.ph + j)) * (near ? 1.3 : 0.9), 0, S_GLOW, 0, 1); }
}
function drawFore() {   // slides faster than the arena and always stays under the walking line, so it can never cover anyone
  const fw = 760 * SCALE * 1.45, fh = 170 * SCALE * 1.45, y = Math.max(H - fh * 0.86 - (G.cam.y - 745) * SCALE * 0.4, Y(GROUND) + 46 * SCALE), s = G.cam.x * 1.42 * SCALE; if (y > H) return;
  fogCard(0, y - 30 * SCALE, W, fh * 1.15, D2.dust, 0.30, 2.3, 0.020, 0); back(tex.fore, 0, y, W, fh, 0, 0, 0, s / fw, 0.006, (s + W) / fw, 0.994);
}
function post(t) {
  const n = TIERS[L.tier].blooms; gl.disable(gl.BLEND); gl.bindVertexArray(quadV); use('pre'); let p = prog.pre, src = rt.scene; say(p, 'uCss', W, H);
  for (let i = 0; i < n; i++) { const d = rt['b' + i]; fresh(d); plug(0, src.t[0]); say(p, 'uTx', 1 / src.w, 1 / src.h); say(p, 'uPre', i ? 0 : 0.42); tri(); src = d; }
  use('up'); p = prog.up; gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); let sum = 1; say(p, 'uK', 0.9);
  for (let i = n - 1; i > 0; i--) { const d = rt['b' + (i - 1)], q = rt['b' + i]; into(d); plug(0, q.t[0]); say(p, 'uTx', 1 / q.w, 1 / q.h); tri(); sum = sum * 0.9 + 1; }
  gl.disable(gl.BLEND); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, RW, RH); use('final'); p = prog.final; plug(0, rt.scene.t[0]); plug(1, rt.b0.t[0]);
  say(p, 'uBloom', LOOK.bloom * 3.7 / sum); say(p, 'uTime', t % 1000); say(p, 'uCss', W, H); if (p.era !== era) { p.era = era; say(p, 'uExp', LOOK.exposure); say(p, 'uKey', LOOK.key); say(p, 'uVig', LOOK.vignette); say(p, 'uGrain', LOOK.grain); gl.uniform3fv(p.u.uRamp, D2.ramp); }   // fewer levels of glow carry the same light
  const h = G.player; say(p, 'uHero', X(h ? h.x : 600) / W, 1 - Y(h ? h.y - 34 : 666) / H); tri();
}
function shakeNow() { const sk = G.shake ? G.shake * 0.5 : 0; return [sk ? Math.sin(G.clock * 71) * sk + Math.sin(G.clock * 113 + 1.3) * sk * 0.35 : 0, sk ? Math.cos(G.clock * 59 + 0.7) * sk * 0.75 : 0]; }
let skyAt = -9, skyX = 0, skyY = 0;
/* Sky, moon, hourglass, dunes, mist, the arcade and its shafts of light are two thirds of all the pixels of a frame, and the slowest things in it. They are a picture of
   their own, a share of the size (it all stands in mist, so it only looks farther away), painted anew 20 to 30 times a second. On the frames in between it slides by what the
   camera has moved: the wall by the wall's share, the horizon by its own. What is left over is under a third of a pixel at a full run. A jump of the camera paints it at once. */
const BACK = { at: -9, x: 0, y: 0, top: 0.5, due: true };
function world() {
  const t = G.clock, st = L.stats; if (key !== basis()) build(); if (rkey !== rtKey()) targets(); tick++;
  st.draws = 0; nomadsTagRows(); const [sx, sy] = CALM ? [0, 0] : shakeNow(); ox = W / 2 + sx - G.cam.x * SCALE; oy = H / 2 + sy - G.cam.y * SCALE; fxWatch(); gearWatch();   // the same draw-side bookkeeping as drawWorld(), once and in the same order
  const c0 = performance.now(); if (L.castGL) { paintCast(); paintUnder(); } else { CAST.pick.length = 0; const m = W / SCALE / 2 + 30; for (const p of G.pickups) if (Math.abs(p.x - G.cam.x) < m) CAST.pick.push(p); } st.castMs = performance.now() - c0;
  collectLights(t); st.lights = ln; pn = sn = fn = fm = cn = cut = 0;
  BACK.due = t < BACK.at || t - BACK.at > 1 / TIERS[L.tier].air - 0.004 || Math.abs(G.cam.x - BACK.x) + Math.abs(G.cam.y - BACK.y) > 24; if (BACK.due) { BACK.at = t; BACK.x = G.cam.x; BACK.y = G.cam.y; drawBack(t); } cut = cn;
  drawArena(t); drawBlasts(); drawCast(t); drawEnergy(t); drawFore();
  const tq = L.time && !L.time.busy && gl.getExtension('EXT_disjoint_timer_query_webgl2'); let qy = null; if (tq) { qy = gl.createQuery(); gl.beginQuery(tq.TIME_ELAPSED_EXT, qy); }
  send(plaB, pn); send(sprB, sn); send(fxB, fn); send(fnB, fm); send(litB, ln); passes(t); for (let i = L.extra(); i > 0; i--) passes(t);   // the governor's rehearsal: the same picture again, over itself
  if (qy) { gl.endQuery(tq.TIME_ELAPSED_EXT); L.time.q.push(qy); }
}
function passes(t) {
  // light: the map of the still fires, then whatever moves
  const fit = d => { pass++; VW = d.w; VH = d.h; }; fit(rt.lit); plug(6, MAP.t[0]); plug(7, MAP.t[1]); gl.disable(gl.BLEND); fresh(rt.lit); gl.bindVertexArray(quadV); shared('base'); tri();
  if (ln) { shared('lit'); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.bindVertexArray(litB.v); from(litB, 0); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, ln); L.stats.draws++; gl.disable(gl.BLEND); }
  plug(2, rt.lit.t[0]); plug(3, rt.lit.t[1]); if (rt.lit.t[2]) plug(8, rt.lit.t[2]); plug(4, noiseT); gl.bindVertexArray(quadV);
  if (BACK.due) {   // sky: slow cloud on a small picture, painted again eight times a second; then everything that stands in the mist
    if (Math.abs(t - skyAt) > 0.12 || Math.abs(L.moonX - skyX) > 0.7 || Math.abs(L.hz - skyY) > 0.7) { skyAt = t; skyX = L.moonX; skyY = L.hz; fresh(rt.sky); shared('sky'); tri(); }
    plug(5, rt.sky.t[0]); fit(rt.back); fresh(rt.back); plug(0, rt.sky.t[0]); let u = shared('copy'); gl.uniform4f(u.uSlide, 0, 0, 0, 0); tri(); play(0, cut);
  }
  fit(rt.scene); fresh(rt.scene); gl.disable(gl.BLEND); gl.bindVertexArray(quadV); plug(0, rt.back.t[0]); const u = shared('copy'), dx = (G.cam.x - BACK.x) * SCALE / W, dy = -(G.cam.y - BACK.y) * SCALE / H; gl.uniform4f(u.uSlide, dx * 0.34, dy * 0.34, dx * 0.10, dy * 0.10); say(prog.copy, 'uTop', BACK.top); tri();
  play(cut, cn); post(t);
}
function overlay() {   // the cast, then what must stay crisp and unlit: aim, health bars, snare rings, tags, float text, prompts
  const t = G.clock, pl = G.player; ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.globalAlpha = 1; ctx.clearRect(0, 0, W, H); ctx.save(); ctx.translate(ox, oy); ctx.scale(SCALE, SCALE); ctx.lineJoin = ctx.lineCap = 'round';
  if (!L.castGL) { castOver(); frontLight(); }
  if (G.mode === 'play' && !(G.intro > 0)) bombDrawAim(pl);
  for (const b of G.flying) if (b.land) { const k = 0.75 + 0.25 * Math.sin(t * 22); ctx.globalAlpha = 0.8; ctx.setLineDash([8, 6]); ctx.lineCap = 'butt'; ctx.beginPath(); ctx.ellipse(b.lx, b.ly + 1, b.R * 0.96, b.R * 0.2, 0, 0, TAU); ctx.lineWidth = 2.4; ctx.strokeStyle = '#ff8a5c'; ctx.stroke(); ctx.setLineDash([]); ctx.lineCap = 'round'; ctx.globalAlpha = 0.9 * k; ctx.fillStyle = '#ff5a3c'; ctx.beginPath(); ctx.ellipse(b.lx, b.ly + 1, 9 * k, 3 * k, 0, 0, TAU); ctx.fill(); ctx.globalAlpha = 1; }
  drawPart = 2; try { for (const m of G.monsters) drawMonster(m); if (!L.hideTags) { if (L.castGL) { for (const f of G.fighters) if (f !== pl) drawFighter(f); } else for (const f of TAGS) { if (f.draw) { if (!f.stale) f.lift[0].lift = f.lift[1]; enter(f); } else drawFighter(f); } if (pl && L.castGL) drawFighter(pl); } } finally { drawPart = 0; }
  if (missed.length) { drawPart = 1; try { for (const f of missed) { ctx.save(); f(); ctx.restore(); } } finally { drawPart = 0; } }
  for (const p of CAST.pick) { const v = p.v || 1, sz = 9.5 + Math.min(3, v - 1) * 1.5, gy = p.y - 14 + (p.grounded ? Math.sin(p.bob) * 3 : 0);
    if (p.life < JEWEL_FADE) { ctx.globalAlpha = 1; ctx.lineCap = 'butt'; ctx.lineWidth = 2.4; ctx.strokeStyle = '#ff5a3c'; ctx.beginPath(); ctx.arc(p.x, gy, sz + 8, -TAU / 4, -TAU / 4 + TAU * clamp(p.life / JEWEL_FADE, 0, 1)); ctx.stroke(); ctx.lineCap = 'round'; }
    if (v > 1 && p.grounded) { ctx.globalAlpha = 1; ctx.font = '400 12px "Lilita One", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.lineJoin = 'round'; ctx.lineWidth = 3.6; ctx.strokeStyle = fxINK; ctx.strokeText('\u00d7' + v, p.x + sz + 6, gy + sz - 1); ctx.fillStyle = '#fff4dc'; ctx.fillText('\u00d7' + v, p.x + sz + 6, gy + sz - 1); } }
  if (!L.hideTags) {
    ctx.globalAlpha = 1; ctx.textAlign = 'center'; ctx.lineJoin = 'round';
    for (const x of G.texts) {   // the float-text loop of drawWorld()
      const age = 1 - x.life, out = clamp(x.life / 0.14, 0, 1), sc = fxOutBack(clamp(age / 0.18, 0, 1)) * (0.6 + 0.4 * fxOutCubic(out)), plus = x.text[0] === '+', col = x.color === '#fff' ? '#fff4dc' : x.color;
      ctx.save(); ctx.translate(x.x, x.y - 34 * fxOutCubic(clamp(age / 0.85, 0, 1))); ctx.scale(sc, sc); ctx.globalAlpha = out; ctx.font = '400 ' + (x.small ? 14 : 18) + 'px "Lilita One", system-ui, sans-serif'; const o = plus ? -8 : 0;
      ctx.strokeStyle = fxINK; ctx.lineWidth = x.small ? 4 : 4.6; ctx.strokeText(x.text, o, 2); ctx.strokeText(x.text, o, 0); ctx.fillStyle = col; ctx.fillText(x.text, o, 0); if (plus) { if (!x.w) x.w = ctx.measureText(x.text).width; fxJewel(o + x.w / 2 + 9, -6, 6.5, fxJEWEL, 0, -1); } ctx.restore();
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
  const t = G.clock, d = deviceDpr(), last = G.time <= 10, tall = G.intro > 0, loud = tall || last || !!G.banner, h = Math.min(H, tall ? Math.ceil(H * 0.34 + (H < 480 ? 0 : 26) + 74 + (typeof HUD_KH === 'undefined' ? 60 : HUD_KH) + 40) : 212), w = Math.round(W * d), ph = Math.round(h * d), age = t - HUD.at, wait = 1 / (loud || HUD.loud ? 30 : TIERS[L.tier].hud) - 0.004;
  let fresh = age < 0 || age > wait && (loud ? !L.stats.men : L.stats.load < 150) || age > wait + 0.04, cd = G.player.strikeCd + G.player.snareCd + G.player.shoeCd; if (cd > HUD.cd + 0.05 && age > 1 / 60) fresh = true; HUD.cd = cd;   // a button you have just used answers at once. Otherwise on one of the lighter frames if there is one: it is the heaviest frame that misses the beat
  if (HUD.cv.width !== w || HUD.cv.height !== ph) { HUD.cv.width = w; HUD.cv.height = ph; HUD.cv.style.width = W + 'px'; HUD.cv.style.height = h + 'px'; fresh = true; }
  if (fresh) {
    HUD.at = t; HUD.loud = loud; const main = ctx, keep = DPR, id = joy.id, mv = typeof MOVED === 'undefined' ? null : MOVED, done = mv && mv.done; HUD.x.setTransform(1, 0, 0, 1, 0, 0); HUD.x.globalAlpha = 1; HUD.x.clearRect(0, 0, w, ph); HUD.x.setTransform(d, 0, 0, d, 0, 0);
    ctx = HUD.x; DPR = d; joy.id = null; if (mv) mv.done = true; try { drawHUD(); } finally { ctx = main; DPR = keep; joy.id = id; if (mv) mv.done = done; }
  }
  panelsShow(true); ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.globalAlpha = 1;
  if (last && !tall) { const b = 1 - (G.time - Math.floor(G.time)), a = 0.34 * (1 - hudCubic(b / 0.6)); if (a > 0.01) { ctx.save(); ctx.beginPath(); ctx.rect(0, h, W, H - h); ctx.clip(); ctx.strokeStyle = `rgba(255,90,60,${a.toFixed(3)})`; ctx.lineWidth = 10; ctx.lineJoin = 'round'; ctx.strokeRect(0, 0, W, H); ctx.restore(); } }   // the beating edge, below the strip
  stick(t);
}
function stick(t) {   // the thumb's stick, or the ghost of it that shows how: the block of drawHUD(), every frame, under the thumb
  const hint = joy.id === null && typeof MOVED !== 'undefined' && !MOVED.done; if (joy.id === null && !hint) return;
  const sx = hint ? 70 : joy.ox, sy = hint ? H - 124 : joy.oy, kx = sx + (hint ? Math.sin(t * 3.2) * 0.7 : joy.x) * 52, ky = sy + (hint ? 0 : joy.y) * 52; ctx.lineJoin = ctx.lineCap = 'round'; if (hint) ctx.globalAlpha = 0.5;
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
  quadV = gl.createVertexArray(); gl.bindVertexArray(quadV); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); plaB = vao(plaA, 4); sprB = vao(sprA, 6); fxB = vao(fxA, 3); fnB = vao(fnA, 3); litB = vao(litA, 2);
  SCN = 'hdr'; if (full) { const t = target(4, 4, 'r11', 1); if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) SCN = 'r11'; gl.deleteFramebuffer(t.f); gl.deleteTexture(t.t[0]); }   // three small floats in four bytes: half the memory traffic of the lit picture
  if (QS.has('fmt')) SCN = QS.get('fmt'); L.castGL = QS.has('cast') ? QS.get('cast') === 'gl' : !PHONE && quickUploads();
  mk('far', PLA_VS, FAR_FS); mk('near', PLA_VS, NEAR_FS); mk('fog', PLA_VS, FOG_FS); mk('shaft', PLA_VS, SHAFT_FS); mk('sky', SKY_VS, SKY_FS); mk('copy', SKY_VS, COPY_FS); mk('fx', FX_VS, FX_FS); mk('fxn', FX_VS, FXN_FS); mk('base', SKY_VS, BASE_FS); mk('lit', LIT_VS, litFS(false));
  mk('pre', SKY_VS, PRE_FS); mk('up', SKY_VS, UP_FS); mk('final', SKY_VS, finalFS(L.castGL)); mk('occ', SKY_VS, OCC_FS); mk('still', LIT_VS, litFS(true)); mk('bake', SKY_VS, BAKE_FS); mk('lay', SPR_VS, sprFS(true)); if (L.castGL) mk('spr', SPR_VS, sprFS(false));
  noiseT = gl.createTexture(); bindT(4, noiseT); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, 256, 256, 0, gl.RGBA, gl.FLOAT, noiseSheet()); gl.generateMipmap(gl.TEXTURE_2D); par(gl.LINEAR, gl.REPEAT, gl.LINEAR_MIPMAP_LINEAR);
  parseLook(); return !gl.isContextLost();
}
L.show = on => { glc.style.display = on ? 'block' : 'none'; };
L.start = () => { const t0 = performance.now(); try { L.ok = QQ !== '2d' && setup(); if (L.ok && !GOV.log.length) recall(); } catch (e) { console.error('light compositor off:', e.message); L.err = e.message; L.ok = false; } L.stats.setupMs = Math.round(performance.now() - t0); L.show(L.ok && L.on); L.fit(); return L.ok; };
L.fit = () => { const d = Math.min(window.devicePixelRatio || 1, L.ok && L.on ? TIERS[L.tier].dpr : 2.5); if (DPR !== d) { DPR = d; cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR); } };   // the 2D layer a little coarser on the lowest tier
addEventListener('resize', L.fit);
glc.addEventListener('webglcontextlost', e => { e.preventDefault(); L.ok = false; L.lost = (L.lost || 0) + 1; L.show(false); });          // the very next frame is painted by the game's own canvas 2D code
glc.addEventListener('webglcontextrestored', () => { if (L.on || L.auto) L.start(); });
// Drawing rolls its own dice, dealt afresh from the game clock every frame. The game's 2D bolt rolls Math.random while it paints and this file's bolt does not: with shared dice the same seeded round ended with different scores on and off.
let die = 0; const roll = () => { die = (die + 0x6D2B79F5) | 0; let t = Math.imul(die ^ (die >>> 15), 1 | die); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
L.draw = () => { const keep = Math.random; die = Math.imul(Math.round(G.clock * 1e4) + 1, 0x9E3779B1); Math.random = roll; try { return picture(); } finally { Math.random = keep; } };
const picture = () => {   // one picture; true when it was made by the GPU
  pics++;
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
const weigh = tier => { const T = TIERS[tier], a = W * H / 1e6, r = Math.min(window.devicePixelRatio || 1, 2.5), s = Math.min(r, T.den, Math.sqrt(T.mp / a)), d = Math.min(r, T.dpr); return [a * s * s * (3.55 + 4.7 * T.back * T.back * T.air / 60), a * d * d * 2]; };   // megapixels a frame asks for: WebGL, canvas 2D (counted by tools/iter2b/counts.mjs)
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
const RING = { ms: new Float32Array(720), js: new Float32Array(720), at: 0, n: 0 }, PT = { auto: 'AUTO', high: 'ALTO', medium: 'M\u00c9DIO', low: 'BAIXO', mini: 'M\u00cdNIMO', '2d': '2D' };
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
  document.head.append(st); el = document.createElement('div'); el.id = 'lm'; el.setAttribute('role', 'button'); el.setAttribute('aria-label', 'Medidor de desempenho: toque troca a qualidade'); el.textContent = '...'; document.body.append(el);
  let down = 0, held = 0; const stop = e => { e.stopPropagation(); if (e.cancelable) e.preventDefault(); };
  el.addEventListener('pointerdown', e => { stop(e); down = 1; held = setTimeout(() => { down = 0; L.bench(); }, 700); }); for (const k of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(k, e => { stop(e); clearTimeout(held); if (k === 'pointerup' && down) cycle(); down = 0; }); for (const k of ['touchstart', 'touchend', 'mousedown', 'click', 'contextmenu']) el.addEventListener(k, stop, { passive: false });
}
function cycle() {   // auto, high, medium, low, 2D, auto ...
  if (bench) return; const order = ['auto', 'high', 'medium', 'low', '2d'], i = order.indexOf(L.auto ? 'auto' : L.now()), to = order[(i + 1) % 5]; L.auto = to === 'auto'; L.q = 0; RING.n = 0; GOV.trial = GOV.probe = GOV.test = null; GOV.full = false; GOV.beat = GOV.held ? 33.3 : 16.7; GOV.falls = {}; GOV.closed = {}; L.set(L.auto ? (PHONE ? 'low' : 'medium') : to); show();
}
function show() {
  if (!el) return; const cal = performance.now(), rate = Math.round((pics - picsAt) * 1000 / Math.max(1, cal - calAt)); picsAt = pics; calAt = cal; if ((G.mode !== 'play' || G.paused) && !bench) { el.className = ''; el.textContent = `${G.paused ? 'pausa' : 'menu'}: ${rate}/s`; return; }   // off stage pictures are made at half the pace, on purpose
  const m = lately(2000); if (!m) return; const t = L.now(), p = pxNow(), held = GOV.held;
  el.className = m.fps < 45 && !held ? 'poor' : m.fps < 56 && !held ? 'warn' : ''; el.innerHTML = `<b>${m.fps.toFixed(0)}</b> fps  1% <b>${m.low.toFixed(0)}</b>\n${m.ms.toFixed(1)} ms  js ${m.js.toFixed(1)}\n<i>${bench ? 'mede ' : L.auto ? 'auto ' : ''}${PT[t]} ${p[0]}\u00d7${p[1]}</i>${held ? '\ntela a 30 Hz' : ''}`;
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
  d.innerHTML = `<table><tr><th>modo</th><th>fps</th><th>1%</th><th>ms</th><th>js</th><th>folga</th><th>pixels</th></tr>${b.rows.map(r => '<tr>' + r.map(v => `<td>${v}</td>`).join('') + '</tr>').join('')}</table><p></p><p>Folga: quantas vezes a mais o mesmo desenho cabe em cada quadro sem perder fps (+8 \u00e9 o m\u00e1ximo medido).</p><p>Tire um print. Toque para fechar.</p>`; d.querySelector('p').textContent = `tela ${innerWidth}\u00d7${innerHeight} @${window.devicePixelRatio}  ${L.gpu || 'sem WebGL2'}  texturas ${Math.round(L.stats.texMB + L.stats.rtMB)} MB  preparo ${L.stats.buildMs || 0} ms`;
  d.addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); d.remove(); }); document.body.append(d);
}
let hush = 0, hushKey = ''; const WATCH = [];
addEventListener('resize', () => { hush = 0; });
L.idle = (gap, since) => {   // once a beat of the screen, before drawing: may this one pass without a picture? gap: since the last beat, since: since the last picture
  if (!document.hidden && gap > 0 && gap < 60) { WATCH.push(gap); if (WATCH.length > 40) { WATCH.sort((a, b) => a - b); GOV.raw = WATCH[10]; WATCH.length = 0; } }   // the screen's own beat: the quicker quarter, a loaded phone hides it from the median. It can change while you play: many Androids fall to 60 when no finger is down
  if (G.paused) { const k = [W, H, DPR, L.now()].join(); if (k !== hushKey) { hush = 0; hushKey = k; } return ++hush > 3; } hush = 0;   // the round stands still: so does the picture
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
