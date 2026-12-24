'use strict';
/* =========================================================
   Sandglass Coliseum: light compositor (WebGL2, no framework).
   Loaded after the game's own script. The simulation is not touched: this file only replaces what the loop draws.
   Canvas layers: #gl (this file) under #c (the game's canvas, now transparent: tags, callouts, HUD, pointer events).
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
  player: '#ffd3e2', playerK: 0.62, halo: '#ff86b8', haloK: 1.28,
  exposure: 1.08, bloom: 0.42, key: 0.34, vignette: 0.44, grain: 0.014,
};
const L = { ok: false, on: true, LOOK, stats: { draws: 0, sprites: 0, fx: 0, lights: 0, texMB: 0, cast: [0, 0] }, q: +(QS.get('q') || 1), hideHud: false, hideTags: false, tier: 0 };
const lin = h => { const c = scorpionsHex(h); return c.map(v => Math.pow(v / 255, 2.2)); };
const mulc = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

/* ---------- shaders ---------- */
const HEAD = `#version 300 es
precision highp float; precision highp int;
`;
const NOISE = `
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*vn(p); p=p*2.03+vec2(17.1,9.2); a*=.5; } return s; }
`;
const NOISE_T = `
uniform sampler2D uNz;   // a tiling noise sheet made once: r = four octaves (8 cells a side), g = one octave (16 cells a side)
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ return texture(uNz,p*.0625).g; }
float fbm(vec2 p){ return texture(uNz,p*.125).r; }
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
const SPR_VS = HEAD + `
layout(location=0) in vec2 aQ; layout(location=1) in vec4 i0; layout(location=2) in vec4 i1; layout(location=3) in vec4 i2; layout(location=4) in vec4 i3; layout(location=5) in vec4 i4; layout(location=6) in vec4 i5;
uniform vec2 uCss; uniform vec4 uCam; uniform float uTime;
out vec2 vUv; out vec2 vCss; out vec2 vW; flat out vec4 p2; flat out vec4 p3; flat out vec4 p4; flat out vec4 p5;
void main(){ vec2 p=i0.xy+aQ*i0.zw; p.x+=i4.z*pow(aQ.y,1.4); vUv=mix(i1.xy,i1.zw,aQ); vCss=p; vW=(p-uCss*.5)/uCam.z+uCam.xy; p2=i2; p3=i3; p4=i4; p5=i5;
  gl_Position=vec4(p.x/uCss.x*2.-1.,1.-p.y/uCss.y*2.,0,1); }`;
const LIGHTING = `
uniform sampler2D uL0,uL1,uSkyT; uniform vec3 uMoonDir,uMoonCol,uAmbUp,uAmbDn; uniform vec2 uRes; uniform float uGround;
`;
const SPR_FS = HEAD + NOISE_T + COMMON + LIGHTING + `
in vec2 vUv; in vec2 vCss; in vec2 vW; flat in vec4 p2; flat in vec4 p3; flat in vec4 p4; flat in vec4 p5; out vec4 o;
uniform sampler2D uAlb,uMat; uniform int uMode; uniform vec2 uTexel; uniform float uPx;   // uMode 0 scenery with a baked relief map, 1 cast (relief from the silhouette), 2 flat light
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
  vec2 suv=gl_FragCoord.xy/uRes; vec4 LL=texture(uL0,suv)*p2.y; vec4 L1=texture(uL1,suv); vec2 D=L1.xy*p2.y; float Y=dot(LL.rgb,vec3(.3,.59,.11))+1e-4; D/=Y+.002;
  bool arena=p4.w>.5; float sh=1.,uao=1.,sink=1.; if(arena){ sh=1.-min(L1.z,1.); uao=1.-min(L1.w,1.); float g=vW.y-uGround; if(g>0.) sink=exp(-g/80.)*.92+.08; }
  if(p5.z>.5) uao=1.;
  float ndl=max(dot(n,uMoonDir),0.);
  float lum=dot(alb,vec3(.3,.59,.11)); alb=mix(vec3(lum),alb,p4.x>8.?1.:p5.y)*p3.rgb;
  vec3 col=alb*(mix(uAmbDn,uAmbUp,.5-.5*n.y)*ao*uao*(uMode==1?1.9:1.) + uMoonCol*ndl*sh*p2.z*ao + LL.rgb*max(.42+n.z*.35+dot(n.xy,D)*1.1,0.)*ao)*sink;
  // rim: the moon and the nearest fire draw the silhouette
  if(p5.w>0.&&uMode==0){ float ly=vW.y-p5.w; float lip=smoothstep(6.5,.8,ly)*smoothstep(-2.5,-.2,ly); vec3 li=uMoonCol*(.25+.75*sh)*p2.z+LL.rgb*.95; col+=li*lip*(.22+.30*vn(vec2(vW.x*.16,3.)))*sat3;
    if(p5.w>uGround-1.&&ly>1.){ vec2 gq=vW*vec2(.16,.24), gp=floor(gq); float gh=h21(gp+11.); vec2 gd=(fract(gq)-vec2(.2+.6*h21(gp+3.),.2+.6*h21(gp+5.)))/vec2(.16,.24); col+=li*sink*smoothstep(.95,.1,length(gd))*step(.88,gh)*pow(.5+.5*sin(uTime*1.7+gh*900.+uCam.x*.05),8.)*2.2*exp(-ly/46.); } }
  float r=uMode==1?edge:smoothstep(.28,.85,nl)*pow(max(dot(n.xy/(nl+.001),normalize(uMoonDir.xy)),0.),1.5);
  float r2=smoothstep(.30,.95,nl)*max(dot(n.xy/(nl+.001),D/(length(D)+.001)),0.)*min(length(D)*1.4,1.);
  col+=(uMoonCol*r*(sh*.85+.15)*p4.x+LL.rgb*r2*p4.x*(uMode==1?.55:.35))*sink*(uMode==1?1.:(lum*1.6+.25));
  col+=alb*p2.x+pow(c,vec3(2.2))*em*(uMode==0?(c.r>c.b?vec3(1.,.66,.36):vec3(1.))*p5.x:vec3(3.2));
  if(p2.w>0.){ col=mix(col,texture(uSkyT,suv).rgb,p2.w); }
  o=vec4(col*al,al);
}`;
const SKY_VS = HEAD + `layout(location=0) in vec2 aQ; uniform vec2 uCss; out vec2 vCss; out vec2 vUv; void main(){ vUv=aQ; vCss=vec2(aQ.x,1.-aQ.y)*uCss; gl_Position=vec4(aQ*2.-1.,0,1); }`;
const SKY_FS = HEAD + NOISE_T + COMMON + `
in vec2 vCss; out vec4 o;
void main(){ vec2 p=vCss; vec3 c=skyCol(p); float y=p.y/uHz;
  // high cloud, combed by the wind, lit from the moon's side
  vec2 q=vec2(p.x*.0042+uTime*.006+uCam.x*.0002,p.y*.017); float w=fbm(q+vec2(fbm(q*1.7+3.)*.9,0.)); float cl=smoothstep(.46,.78,w)*smoothstep(.12,.5,y)*(1.-smoothstep(.86,1.05,y));
  float md=length(p-uMoonAt)/min(uCss.x,uCss.y); float lit=clamp((w-fbm(q+vec2(.10,-.16)+vec2(fbm(q*1.7+3.)*.9,0.)))*5.+.35,0.,1.); c=mix(c,mix(uSky[2]*.55,uSky[3]*.75+uMoonGlow*(1.4+exp(-md*3.)*5.),lit),cl*.60);
  vec2 rd=normalize(p-uMoonAt+.001); float ry=vn(rd*3.6+uTime*.03+5.)*.55+vn(rd*9.+vec2(7.,uTime*.05))*.45; c+=uMoonGlow*smoothstep(.42,.85,ry)*exp(-md*1.7)*smoothstep(.10,.42,md)*.62;
  o=vec4(c,cl); }`;
const SKY2_FS = HEAD + `in vec2 vCss; in vec2 vUv; out vec4 o; uniform sampler2D uSkyT; uniform float uTime,uHz;
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
void main(){ vec4 k=texture(uSkyT,vUv); vec3 c=k.rgb; float cl=k.a,y=vCss.y/uHz; vec2 p=vCss; if(y<.62){
  vec2 g=floor(p/9.), f=fract(p/9.)-.5; float h=h21(g+3.7); if(h>.965){ vec2 of=vec2(h21(g+1.1),h21(g+7.7))-.5; float tw=.6+.4*sin(uTime*(1.+h*3.)+h*90.); c+=vec3(.9,.82,1.)*smoothstep(.13,.0,length(f-of*.7))*tw*(h>.99?.85:.35)*(1.-smoothstep(.05,.62,y))*(1.-cl); }
  } o=vec4(c,0); }`;   // the alpha of the picture is not coverage: it marks where the cast stands
const FX_VS = HEAD + `
layout(location=0) in vec2 aQ; layout(location=1) in vec4 i0; layout(location=2) in vec4 i1; layout(location=3) in vec4 i2;
uniform vec2 uCss; uniform vec4 uCam; out vec2 vP; out vec2 vCss; flat out vec4 vC; flat out vec4 vS; flat out vec2 vR;
void main(){ vec2 q=aQ*2.-1.; float c=cos(i2.x),s=sin(i2.x); vec2 r=q*i0.zw; vec2 p=i0.xy+vec2(r.x*c-r.y*s,r.x*s+r.y*c); vP=q; vC=i1; vS=i2; vR=i0.zw; vCss=p; gl_Position=vec4(p.x/uCss.x*2.-1.,1.-p.y/uCss.y*2.,0,1); }`;
const FX_FS = HEAD + NOISE_T + `
in vec2 vP; in vec2 vCss; flat in vec4 vC; flat in vec4 vS; flat in vec2 vR; out vec4 o; uniform float uTime; uniform sampler2D uL0; uniform vec2 uRes;
// vS: rotation, shape, parameter, additive (1) .. painted (0)
void main(){ int k=int(vS.y+.5); float r=length(vP),a=0.; vec3 c=vC.rgb; float px=1.5/min(vR.x,vR.y);
  if(k==0){ a=exp(-r*r*4.2)-.015; }                                                              // soft glow
  else if(k==1){ vec2 q=abs(vP); float s=q.x*q.y*vS.z+ (q.x+q.y)*.16; a=smoothstep(.17,.02,s)+exp(-r*r*18.)*.9; a*=1.-smoothstep(.82,1.,r); }   // four-point spark
  else if(k==2){ float w=vS.z, d=abs(r-(1.-w-px)); a=smoothstep(w,w*.15,d)+exp(-d*9.)*.22*(1.-smoothstep(.9,1.,r)); }                         // ring
  else if(k==3){ float d=abs(vP.x)*.62+abs(vP.y)*1.0; a=smoothstep(.62,.62-px*2.,d); c*=.75+.6*step(vP.y,vP.x*.3); }                          // chip
  else if(k==4){ float n=fbm(vP*1.7+vS.z*7.); a=smoothstep(1.,.15,r+(n-.5)*.9)*.75; c*=.72+.7*n-.25*vP.y; }                                  // dust and smoke
  else if(k==5){ float d=abs(vP.y); a=(exp(-d*d*26.)+exp(-d*d*4.)*.28)*smoothstep(1.,.86,abs(vP.x)); a*=vS.z>0.?mix(1.,smoothstep(-1.,1.,vP.x),vS.z):1.; }   // beam, vS.z tapers the tail
  else if(k==6){ vec2 q=vP; float d=r, an=atan(q.y,q.x); float t=clamp((an+1.25)/2.5,0.,1.); float w=.30*sin(t*3.14159)*mix(.35,1.,t); float e=.92-d; a=smoothstep(0.,.05,e)*smoothstep(w,w*.12,e)*step(abs(an),1.25)*(.35+.65*t); }   // the arc of a blow
  else if(k==7){ vec2 q=vP; q.y=.62-q.y*.95; float n=vn(vec2(q.x*2.4+vS.z*9.,q.y*2.2+uTime*-5.2))+.5*vn(vec2(q.x*5.,q.y*4.6+uTime*-9.+vS.z)); q.x+=(n-.72)*.42*smoothstep(-.1,1.3,q.y); float w=.40*sqrt(max(1.-q.y/1.42,0.))*smoothstep(-.32,.12,q.y); float d=abs(q.x)/max(w,.001); a=smoothstep(1.,.25,d)*step(-.32,q.y); float h=smoothstep(.95,.0,d+q.y*.42); c=mix(vC.rgb,vec3(1.,.82,.45)*max(vC.r,max(vC.g,vC.b)),h); a*=.65+h*1.3; }   // flame
  else if(k==8){ float w=vS.z,d=abs(r-(1.-w-px)); a=smoothstep(w,w*.3,d); }                                                                  // plain ring
  else if(k==9){ a=smoothstep(1.,.1,r); a*=a; }                                                                                              // contact shadow
  else if(k==10){ float an=atan(vP.y,vP.x),sw=an*2.+log(r+.08)*5.*sign(vS.z)-uTime*1.9*sign(vS.z); float n=fbm(vec2(cos(sw),sin(sw))*1.3+r*3.+uTime*.12); float arm=pow(.5+.5*sin(sw+n*2.4),2.2); a=(1.-smoothstep(.86,1.,r))*(.10+arm*n*1.7*smoothstep(1.05,.2,r)+exp(-r*r*9.)*1.15+exp(-pow((r-.93)*14.,2.))*.35)*abs(vS.z); }   // mirage pane
  else { a=1.-smoothstep(1.-px*2.,1.,r); }                                                                                                   // disc
  a=max(a,0.)*vC.a; if(a<.002) discard;
  if(vS.w<.5){ vec3 ll=texture(uL0,gl_FragCoord.xy/uRes).rgb; if(k!=9) c=c*(vec3(.075,.055,.10)+ll*.8); a=min(a,1.); o=vec4(c*a,a); } else o=vec4(c*a,0.);
}`;
const OCC_FS = HEAD + `
in vec2 vCss; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; uniform vec2 uCss; uniform vec4 uCam; uniform vec3 uMoonDir; uniform vec4 uSlab[5];
float moonShadow(vec2 w){ float s=1.; vec2 d=uMoonDir.xy/uMoonDir.y;   // walk toward the moon: which slab is in the way?
  for(int i=0;i<5;i++){ vec4 b=uSlab[i]; float dy=w.y-(b.z+30.); if(dy<0.) continue; float x=w.x-d.x*dy, k=5.+dy*.16; s*=1.-smoothstep(b.x-k,b.x+k,x)*(1.-smoothstep(b.y-k,b.y+k,x))*exp(-dy/420.)*.92; } return s; }
float underAO(vec2 w){ float s=1.; for(int i=0;i<5;i++){ vec4 b=uSlab[i]; float dy=w.y-(b.z+24.); if(dy<-2.||w.x<b.x-20.||w.x>b.y+20.) continue; s*=1.-.62*exp(-max(dy,0.)/34.); } return s; }
void main(){ vec2 w=(vCss-uCss*.5)/uCam.z+uCam.xy; o0=vec4(0); o1=vec4(0,0,1.-moonShadow(w),1.-underAO(w)); }`;
const LIT_VS = HEAD + `
layout(location=0) in vec2 aQ; layout(location=1) in vec4 i0; layout(location=2) in vec4 i1;
uniform vec2 uCss; uniform vec4 uCam; out vec2 vW; flat out vec4 vL; flat out vec4 vC;
void main(){ vec2 q=(aQ*2.-1.)*i0.w; vW=i0.xy+q; vL=i0; vC=i1; vec2 p=uCss*.5+(vW-uCam.xy)*uCam.z; gl_Position=vec4(p.x/uCss.x*2.-1.,1.-p.y/uCss.y*2.,0,1); }`;
const LIT_FS = HEAD + `
in vec2 vW; flat in vec4 vL; flat in vec4 vC; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; uniform vec4 uSlab[5];
void main(){ vec2 d=vL.xy-vW; float d2=dot(d,d),R=vL.w,x=d2/(R*R); if(x>=1.) discard; float f=(1.-x)*(1.-x)/(1.+d2/(vL.z*vL.z)*.55);
  float s=1.; for(int i=0;i<5;i++){ vec4 b=uSlab[i]; float y0=b.z,y1=b.z+30.;   // stone stops light: a torch under a tier does not light the top of it
    bool cut=(vL.y<=y0+2.&&vW.y>y1)||(vL.y>=y1&&vW.y<y0-1.); if(!cut) continue; float t=(b.z+14.-vL.y)/(vW.y-vL.y); float xh=mix(vL.x,vW.x,t); s*=1.-smoothstep(b.x-7.,b.x+7.,xh)*(1.-smoothstep(b.y-7.,b.y+7.,xh))*.94; }
  f*=s*vC.a; vec3 c=vC.rgb*f; float Y=dot(c,vec3(.3,.59,.11)); o0=vec4(c,Y); o1=vec4(d/sqrt(d2+vL.z*vL.z)*Y,0,0); }`;
const SHAFT_FS = HEAD + NOISE_T + COMMON + `
in vec2 vUv; in vec2 vCss; in vec2 vW; flat in vec4 p2; flat in vec4 p3; flat in vec4 p4; flat in vec4 p5; out vec4 o;
void main(){ float u=vUv.x*2.-1.,v=vUv.y; float e=.30+.38*v; float side=smoothstep(1.,1.-e,abs(u));
  float st=vn(vec2(u*5.+p5.x*13.,uTime*.10+p5.x))*.6+vn(vec2(u*13.+p5.x*5.,uTime*.17))*.4; float dust=.72+.5*fbm(vec2(vCss.x*.012+uTime*.05,vCss.y*.012-uTime*.03));
  float a=side*(.35+.95*st*st*1.7)*dust*smoothstep(0.,.24,v)*pow(1.-v,1.35)*p3.w; o=vec4(p3.rgb*a,a*.10); }`;
const FOG_FS = HEAD + NOISE_T + COMMON + `
in vec2 vUv; in vec2 vCss; in vec2 vW; flat in vec4 p2; flat in vec4 p3; flat in vec4 p4; flat in vec4 p5; out vec4 o; uniform sampler2D uL0; uniform vec2 uRes;
void main(){ float n=fbm(vec2(vCss.x*.006+p5.x+uTime*p5.y,vCss.y*.016+uTime*.012)); float v=vUv.y; float b=smoothstep(0.,.45,v)*(1.-smoothstep(.55,1.,v));
  float a=b*smoothstep(.28,.72,n)*p3.w; vec3 ll=texture(uL0,gl_FragCoord.xy/uRes).rgb; o=vec4((p3.rgb+ll*p5.z)*a,a); }`;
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
const DOWN_FS = HEAD + `in vec2 vUv; out vec4 o; uniform sampler2D uT; uniform vec2 uTx; uniform float uPre;
void main(){ vec3 c=texture(uT,vUv).rgb*4.; c+=texture(uT,vUv+uTx*vec2(-1,-1)).rgb+texture(uT,vUv+uTx*vec2(1,-1)).rgb+texture(uT,vUv+uTx*vec2(-1,1)).rgb+texture(uT,vUv+uTx*vec2(1,1)).rgb; c/=8.;
  if(uPre>0.){ float m=max(c.r,max(c.g,c.b)); c*=smoothstep(uPre*.55,uPre*1.7,m); c*=min(1.,2./(m+.001)); } o=vec4(c,1); }`;
const UP_FS = HEAD + `in vec2 vUv; out vec4 o; uniform sampler2D uT; uniform vec2 uTx; uniform float uK;
void main(){ vec3 c=vec3(0); c+=texture(uT,vUv+uTx*vec2(-1,0)).rgb+texture(uT,vUv+uTx*vec2(1,0)).rgb+texture(uT,vUv+uTx*vec2(0,1)).rgb+texture(uT,vUv+uTx*vec2(0,-1)).rgb; c*=2.; c+=texture(uT,vUv+uTx*vec2(-.5,-.5)).rgb+texture(uT,vUv+uTx*vec2(.5,-.5)).rgb+texture(uT,vUv+uTx*vec2(-.5,.5)).rgb+texture(uT,vUv+uTx*vec2(.5,.5)).rgb; o=vec4(c/12.*uK,1); }`;
const FINAL_FS = HEAD + NOISE + `in vec2 vUv; out vec4 o; uniform sampler2D uT,uB; uniform float uBloom,uExp,uKey,uVig,uGrain,uTime,uFlash; uniform vec3 uRamp[4]; uniform vec2 uCss,uHero;
void main(){ vec4 T=texture(uT,vUv); vec3 c=T.rgb+texture(uB,vUv).rgb*uBloom*(1.-.72*clamp(T.a,0.,1.));   /* bloom is air: it veils what is far, it does not bleach the ink of whoever stands in front */ vec2 q=vUv-.5; float hero=exp(-dot((vUv-uHero)*uCss,(vUv-uHero)*uCss)/26000.);
  c*=uExp*(1.-uVig*smoothstep(.18,.78,length(q*vec2(.92,1.)))*(1.-hero));
  c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14); c=pow(clamp(c,0.,1.),vec3(1./2.2));
  float Y=dot(c,vec3(.2126,.7152,.0722)); vec3 r=Y<.18?mix(uRamp[0],uRamp[1],Y/.18):Y<.5?mix(uRamp[1],uRamp[2],(Y-.18)/.32):mix(uRamp[2],uRamp[3],(Y-.5)/.5);   // one key colour runs through the picture
  float mx=max(c.r,max(c.g,c.b)),mn=min(c.r,min(c.g,c.b)),sat=(mx-mn)/(mx+.001); r*=(Y+.004)/(dot(r,vec3(.2126,.7152,.0722))+.004); c=mix(c,r,uKey*(1.-.55*smoothstep(.55,.9,sat)*smoothstep(.25,.6,mx)));
  c+=(h21(vUv*uCss*2.+fract(uTime)*61.)-.5)*uGrain; o=vec4(c,1); }`;

/* ---------- GL plumbing ---------- */
let gl = null, HF = null, prog = {}, tex = {}, rt = {}, quad = null, sprB = null, fxB = null, litB = null, key = '', rkey = '', RW = 0, RH = 0;
const SF = 24, FF = 12, LF = 8, sprA = new Float32Array(SF * 400), fxA = new Float32Array(FF * 1600), litA = new Float32Array(LF * 96);
let sn = 0, sTex = null, fn = 0, ln = 0, noiseT = null, noiseA = null;
function noiseSheet() {
  if (noiseA) return noiseA; const N = 256, a = new Float32Array(N * N * 4), rnd = envRng(8191), sm = f => f * f * (3 - 2 * f), layer = c => { const g = Array.from({ length: c * c }, rnd); return (x, y) => { const u = x / N * c, v = y / N * c, i = u | 0, j = v | 0, fx = sm(u - i), fy = sm(v - j), q = (m, n) => g[(n % c) * c + (m % c)]; return (q(i, j) * (1 - fx) + q(i + 1, j) * fx) * (1 - fy) + (q(i, j + 1) * (1 - fx) + q(i + 1, j + 1) * fx) * fy; }; };
  const o = [layer(8), layer(16), layer(32), layer(64)], one = layer(16); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const k = (y * N + x) * 4; a[k] = o[0](x, y) * 0.5 + o[1](x, y) * 0.25 + o[2](x, y) * 0.125 + o[3](x, y) * 0.0625; a[k + 1] = one(x, y); a[k + 3] = 1; } return noiseA = a;
}
function sh(type, src) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; }
function mk(name, vs, fs) {
  const p = gl.createProgram(), a = sh(gl.VERTEX_SHADER, vs), b = sh(gl.FRAGMENT_SHADER, fs); gl.attachShader(p, a); gl.attachShader(p, b); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(name + ': ' + (gl.getShaderInfoLog(a) || '') + (gl.getShaderInfoLog(b) || '') + gl.getProgramInfoLog(p));
  const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const q = gl.getActiveUniform(p, i).name; u[q.replace('[0]', '')] = gl.getUniformLocation(p, q); }
  return prog[name] = { p, u };
}
function vao(floats, slots) {
  const v = gl.createVertexArray(), b = gl.createBuffer(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, floats.byteLength, gl.DYNAMIC_DRAW);
  for (let i = 0; i < slots; i++) { gl.enableVertexAttribArray(i + 1); gl.vertexAttribPointer(i + 1, 4, gl.FLOAT, false, slots * 16, i * 16); gl.vertexAttribDivisor(i + 1, 1); }
  return { v, b };
}
function target(w, h, fmt, n, linear) {
  const f = gl.createFramebuffer(), t = []; gl.bindFramebuffer(gl.FRAMEBUFFER, f); w = Math.max(1, w | 0); h = Math.max(1, h | 0);
  const [i, e, ty, bpp] = fmt === 'hdr' ? HF : [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, 4];
  for (let k = 0; k < n; k++) { const x = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, x); gl.texImage2D(gl.TEXTURE_2D, 0, i, w, h, 0, e, ty, null); par(linear === false ? gl.NEAREST : gl.LINEAR, gl.CLAMP_TO_EDGE); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + k, gl.TEXTURE_2D, x, 0); t.push(x); L.stats.texMB += w * h * bpp / 1048576; }
  gl.drawBuffers(t.map((_, k) => gl.COLOR_ATTACHMENT0 + k)); return { f, t, w, h };
}
function par(f, wrap, min) { gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min || f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap); }
function bindT(unit, t) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); }
function use(name) { const p = prog[name]; gl.useProgram(p.p); return p.u; }
function tri() { gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); L.stats.draws++; }

/* ---------- the game's painters as texture generators ----------
   Each painter runs twice through a hooked 2D context: once for colour, with the dark ink outlines left out,
   once for light, where only lamp glass, flames and lit windows are white and everything else covers them in black. */
const INKS = new Set(['#5a3140', '#7d4a22', '#43223f', '#241426', '#2c5546', '#6a2c30', '#8a3f4a']);
const BOLD = { '#7d4a22': '#a36a26', '#241426': '#6b4420', '#6a2c30': '#9a4638', '#5a3140': '#7a4a4c', '#43223f': '#5c3050' };   // strokes thick enough to be the shape itself keep it, in the colour of the material
const LAMP = new Set(['#ffd98a', '#fff4dc', '#f6ad72', '#fde2ae', '#48307a', '#6a4aa8']);
const FILLS = { '#241426': '#6b4420', '#5f3a3a': '#a9744a' };
function hook(x, emis, o) {
  const P2 = CanvasRenderingContext2D.prototype; let skip = false;
  const fill = (name) => function (...a) {
    const s = this.fillStyle; if (skip) return;
    if (o.hole && s === o.hole) { this.globalCompositeOperation = 'destination-out'; this.fillStyle = '#000'; P2[name].apply(this, a); this.globalCompositeOperation = 'source-over'; this.fillStyle = s; skip = true; return; }   // the arches open onto the mist
    if (emis) { if (typeof s !== 'string' || s[0] !== '#') { if (typeof s === 'string') return; this.fillStyle = '#000'; } else this.fillStyle = LAMP.has(s) && !(o.dim && o.dim.has(s)) ? '#fff' : '#000'; }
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
function blank() { const c = document.createElement('canvas'); c.width = c.height = 1; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 1, 1); return c; }
function upload(c, mips) {
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, c);
  if (mips) gl.generateMipmap(gl.TEXTURE_2D); par(gl.LINEAR, gl.CLAMP_TO_EDGE, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); return t;
}
// kind: 0 metal, cloth and glass, 1 stone, 2 sand. Returns { alb, mat } with relief derived on the GPU.
function bake(name, w, h, k, kind, draw, o) {
  o = o || {}; const art = upload(paint(w, h, k, draw, o, false), true), em = upload(o.noEm ? blank() : paint(w, h, k, draw, o, true), false), W2 = Math.round(w * k), H2 = Math.round(h * k), t = target(W2, H2, 'ldr', 2);
  gl.bindFramebuffer(gl.FRAMEBUFFER, t.f); gl.viewport(0, 0, W2, H2); gl.disable(gl.BLEND); const u = use('bake'); bindT(0, art); bindT(1, em); gl.uniform1i(u.uArt, 0); gl.uniform1i(u.uEm, 1);
  gl.uniform2f(u.uSize, w, h); gl.uniform1f(u.uK, k); gl.uniform1i(u.uKind, kind); gl.uniform1f(u.uSeed, o.seed || 0); gl.bindVertexArray(sprB.v); gl.uniform2f(u.uCss, 1, 1); tri();
  for (const x of t.t) { gl.bindTexture(gl.TEXTURE_2D, x); gl.generateMipmap(gl.TEXTURE_2D); par(gl.LINEAR, o.tile ? gl.REPEAT : gl.CLAMP_TO_EDGE, gl.LINEAR_MIPMAP_LINEAR); }
  L.stats.texMB += W2 * H2 * 8 / 1048576 / 3; gl.deleteTexture(art); gl.deleteTexture(em); gl.deleteFramebuffer(t.f);
  return tex[name] = { alb: t.t[0], mat: t.t[1], w: W2, h: H2, uw: w, uh: h };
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
function build() {   // once per screen size
  const t0 = performance.now(), k2 = Math.min(DPR, 2), k = SCALE * Math.min(DPR, 2.2) * 1.1, ws = SCALE / 0.72; key = [W, H, DPR, SCALE].join('x');
  for (const n in tex) { gl.deleteTexture(tex[n].alb); if (tex[n].mat) gl.deleteTexture(tex[n].mat); } tex = {}; L.stats.texMB = 0;
  const keepK = ENV.k; ENV.k = k2;   // the dune painter reads its density from ENV
  try {
    const kw = Math.min(k2 * ws, 3);
    bake('moon', 320, 240, k2, 0, () => {   // the painter's moon, turned into a sphere: lit from the upper right, earthshine on the rest
      envDrawMoon(); ctx.globalCompositeOperation = 'destination-out'; ctx.beginPath(); ctx.arc(114, 86, 13.5, 0, TAU); CanvasRenderingContext2D.prototype.fill.call(ctx); ctx.globalCompositeOperation = 'source-over';   // one moon: the small second one only ever showed as a stray ball on top of the hourglass
      const g = ctx.createRadialGradient(223, 106, 10, 219, 111, 46); g.addColorStop(0, 'rgba(92,52,120,0)'); g.addColorStop(0.42, 'rgba(92,52,120,.20)'); g.addColorStop(1, 'rgba(84,44,116,.80)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(210, 120, 30.6, 0, TAU); CanvasRenderingContext2D.prototype.fill.call(ctx);
    });
    const mh = clamp(H * 0.32, 110, 340), mw = mh * 0.52;
    bake('mon', mw, mh, k2, 0, () => envDrawMonument(mw, mh)); L.mon = [mw, mh];
    const dl = Math.round(720 * ws), dh = Math.round(H * 0.16 + 130); L.dune = [dl, dh];
    [[30, 3, 0.4], [24, 4, 2.1], [18, 5, 4.4]].forEach((d, i) => {   // the game's dune painter makes its own canvas; it is drawn into a hooked one
      const c = dunes(dl, dh, d[0] * ws, d[1], d[2], ['#8a6a96', '#9a7aa0', '#b890a8'][i], ['#6e4f80', '#8a628c', '#a87a98'][i], 'rgba(255,226,220,.55)');
      bake('dune' + i, dl, dh, k2, 0, x => CanvasRenderingContext2D.prototype.drawImage.call(x, c, 0, 0, dl + 2, dh) || melt(dl, dh), { tile: true, noEm: true });
    });
    bake('wall', 360, 400, kw, 1, envDrawWall, { tile: true, hole: '#643759', seed: 40 });
    const kf = Math.min(k, 4000 / (WW + 1120));
    bake('floor', WW + 1120, 324, kf, 2, () => { ctx.translate(560, 4); envDrawFloor(-560, WW + 1120, 320); });
    [1, -1].forEach((d, i) => bake('pil' + i, 124, GROUND - 48, k, 1, () => { ctx.translate(22, 4); envDrawPillar(d); }, { seed: 90 + i * 50 }));
    bake('rope', 20, 178, k * 1.2, 0, () => envDrawRope(172)); bake('chain', 12, 480, k * 1.2, 0, () => envDrawChain(480));
    for (const p of P) if (!p.ground) bake('tier' + p.i, p.w + 52, 118, k, 1, () => { ctx.translate(26, 14); envDrawTier(p); }, { seed: p.i * 97 });
    for (const q of ['cactus', 'pot', 'lamp', 'rubble']) bake(q, 60, 70, k * 1.3, q === 'rubble' ? 1 : 0, () => { ctx.translate(30, 63); envDrawPropArt(q); });
    bake('fore', 760, 170, k2 * 0.42, 0, foreground, { tile: true, keepInk: true, noEm: true });
    bake('gate', 72, 100, k * 1.3, 0, () => { ctx.translate(36, 90); envDrawGate(); });
    for (const b of [0, 1]) { bake('pen' + b, 20, 26, k * 1.4, 0, () => pennant(b)); bake('ban' + b, 24, 74, kw * 1.3, 0, () => banner(b)); }
  } finally { ENV.k = keepK; }
  // the cast: one canvas the game's painters fill every frame, copied to one mipmapped texture
  cast.k = Math.min(SCALE * Math.min(DPR, 2.2) * 1.12, 2.3); cast.H = cast.k > 1.75 ? 1536 : 1024; cast.cv.width = 2048; cast.cv.height = cast.H; cast.used = cast.prev = 0; tex.cast = { alb: emptyTex(2048, cast.H, true), w: 2048, h: cast.H, mode: 1 };
  { const c = document.createElement('canvas'), k = cast.k, n = Math.ceil(34 * k); c.width = n * 16; c.height = n; const x = c.getContext('2d'), main = ctx; ctx = x; try { for (let i = 0; i < 16; i++) { x.setTransform(k, 0, 0, k, (i + 0.5) * n, n / 2); fxJewel(0, 0, 9.5, fxJEWEL, i / 16 * Math.PI, -1); } } finally { ctx = main; } tex.gems = { alb: upload(c, true), w: c.width, h: n, mode: 1, u: n / k }; L.stats.texMB += c.width * n * 5.3 / 1048576; }
  under.k = Math.min(DPR, 1.5); under.cv.width = Math.round(W * under.k); under.cv.height = Math.round(H * under.k); tex.under = { alb: emptyTex(under.cv.width, under.cv.height, false), w: under.cv.width, h: under.cv.height, mode: 2 };
  L.stats.buildMs = Math.round(performance.now() - t0); if (L.settle) L.settle();
}
function targets() {   // render targets at the current scale L.q
  const k2 = Math.min(DPR, 2) * L.q; rkey = key + 'q' + L.q; for (const n in rt) { gl.deleteFramebuffer(rt[n].f); rt[n].t.forEach(t => gl.deleteTexture(t)); } rt = {}; const m0 = L.stats.texMB; L.stats.texMB = 0;
  glc.width = RW = Math.round(W * k2); glc.height = RH = Math.round(H * k2); rt.lit = target(RW / 4, RH / 4, 'hdr', 2); rt.sky = target(RW / 3, RH / 3, 'hdr', 1); rt.hdr = target(RW, RH, 'hdr', 1); for (let i = 0; i < 5; i++) rt['b' + i] = target(RW >> (i + 1), RH >> (i + 1), 'hdr', 1);
  L.stats.rtMB = L.stats.texMB; L.stats.texMB = m0;
}
function emptyTex(w, h, mips) {
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, mips ? 5 : 1, gl.RGBA8, w, h); par(gl.LINEAR, gl.CLAMP_TO_EDGE, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); L.stats.texMB += w * h * 4 * (mips ? 1.33 : 1) / 1048576; return t;
}

/* ---------- batches ---------- */
const over = () => gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);   // paint over; scenery and effects clear the cast mark
function flushS() {
  if (!sn) return; const t = sTex, u = use('spr'); gl.bindVertexArray(sprB.v); gl.bindBuffer(gl.ARRAY_BUFFER, sprB.b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, sprA, 0, sn * SF);
  bindT(0, t.alb); if (t.mat) bindT(1, t.mat); gl.uniform1i(u.uMode, t.mode || 0); gl.uniform2f(u.uTexel, 1 / t.w, 1 / t.h); gl.uniform1f(u.uPx, t.mode === 1 ? cast.k : 1); if (t.mode === 1) gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, sn); if (t.mode === 1) over(); L.stats.draws++; L.stats.sprites += sn; sn = 0;
}
// o: emis self-light, recv share of the arena's lights, moon, fog, tint, a, rim, relief, sway px, arena (casts and catches slab shadows), glow emission-map gain, sat, noao
const DEF = { emis: 0, recv: 1, moon: 1, fog: 0, r: 1, g: 1, b: 1, a: 1, rim: 1, relief: 1, sway: 0, arena: 1, glow: 2.2, sat: 0.55, noao: 0, lip: 0 };
function spr(t, x, y, w, h, o, u0, v0, u1, v1) {
  if (sTex !== t || sn >= 399) { flushS(); sTex = t; } if (fn) { if (sn) flushS(); flushF(); sTex = t; }
  const q = { ...DEF, ...o }, i = sn++ * SF; sprA.set([x, y, w, h, u0 || 0, v0 || 0, u1 === undefined ? 1 : u1, v1 === undefined ? 1 : v1, q.emis, q.recv, q.moon, q.fog, q.r, q.g, q.b, q.a, q.rim, q.relief, q.sway, q.arena, q.glow, q.sat, q.noao, q.lip], i);
}
function flushF() {
  if (!fn) return; const u = use('fx'); gl.bindVertexArray(fxB.v); gl.bindBuffer(gl.ARRAY_BUFFER, fxB.b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, fxA, 0, fn * FF); void u;
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, fn); L.stats.draws++; L.stats.fx += fn; fn = 0;
}
const S_GLOW = 0, S_STAR = 1, S_RING = 2, S_CHIP = 3, S_DUST = 4, S_BEAM = 5, S_ARC = 6, S_FLAME = 7, S_HOOP = 8, S_SHADE = 9, S_PANE = 10, S_DISC = 11;
function fxq(x, y, rx, ry, c, a, rot, shape, prm, add) {   // screen px
  if (sn) flushS(); if (fn >= 1599) flushF(); const i = fn++ * FF; fxA[i] = x; fxA[i + 1] = y; fxA[i + 2] = rx; fxA[i + 3] = ry; fxA[i + 4] = c[0]; fxA[i + 5] = c[1]; fxA[i + 6] = c[2]; fxA[i + 7] = a; fxA[i + 8] = rot; fxA[i + 9] = shape; fxA[i + 10] = prm; fxA[i + 11] = add;
}
let ox = 0, oy = 0; const X = x => ox + x * SCALE, Y = y => oy + y * SCALE;   // world to screen, shake included
const wf = (x, y, rx, ry, c, a, rot, s, prm, add) => fxq(X(x), Y(y), rx * SCALE, ry * SCALE, c, a, rot || 0, s, prm === undefined ? 0 : prm, add === undefined ? 1 : add);
function light(x, y, h, R, c, k) { if (ln >= 95 || k <= 0.003) return; const hw = W / SCALE / 2 + R, hh = H / SCALE / 2 + R; if (Math.abs(x - G.cam.x) > hw || Math.abs(y - G.cam.y) > hh) return; litA.set([x, y, h, R, c[0], c[1], c[2], k], ln++ * LF); }
const colMemo = new Map(); const glc3 = s => { let v = colMemo.get(s); if (!v) { const c = fxParseCol(s); v = [Math.pow(c.r / 255, 2.2), Math.pow(c.g / 255, 2.2), Math.pow(c.b / 255, 2.2)]; if (colMemo.size > 400) colMemo.clear(); colMemo.set(s, v); } return v; };

/* ---------- the cast atlas ---------- */
const cast = { cv: document.createElement('canvas'), k: 1, x: 0, y: 0, row: 0, used: 0, prev: 1024 }; cast.x2 = cast.cv.getContext('2d', QS.has('wrf') ? { willReadFrequently: true } : undefined);
const under = { cv: document.createElement('canvas'), k: 1, on: false }; under.x2 = under.cv.getContext('2d', QS.has('wrf') ? { willReadFrequently: true } : undefined);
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
  gl.bindTexture(gl.TEXTURE_2D, tex.cast.alb); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); const h = Math.min(cast.H, Math.max(cast.used, cast.prev) + 8); cast.prev = cast.used;
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 2048, h, gl.RGBA, gl.UNSIGNED_BYTE, cast.cv); gl.generateMipmap(gl.TEXTURE_2D); L.stats.cast = [2048, h]; L.stats.missed = missed.length;
}
function paintUnder() {   // trails, wings and afterimages behind the nomads: the gear painters on their own sheet, only on frames that need it
  const S = gearS; let on = S.fx.some(e => !e.over) || G.gateFx.some(e => e.out && G.clock - e.t < 0.2);
  if (!on) for (const f of G.fighters) { const s = S.mem.get(f); if (f.slam || (s && (s.run > 0.03 || s.gk > 0.03)) || (!f.grounded && (f.shoe.id === 'twin' || (f === G.player && f.shoe.id === 'stomp')))) { on = true; break; } }
  under.on = on; if (!on) return;
  const main = ctx, c = under.x2, k = under.k; c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.clearRect(0, 0, under.cv.width, under.cv.height); c.setTransform(k * SCALE, 0, 0, k * SCALE, ox * k, oy * k);
  if (!under.hook) { under.hook = true; const P2 = CanvasRenderingContext2D.prototype; c.stroke = function () { if (this.strokeStyle !== '#241426') P2.stroke.call(this); }; }
  ctx = c; try { gearDrawUnder(); for (const e of G.gateFx) { const u = (G.clock - e.t) / 0.2; if (!e.out || u >= 1 || u < 0) continue; const g = GATES[e.i], q = 1 - fxOutCubic(u) * 0.85; c.save(); c.translate(e.x + (g.x - e.x) * u, g.y - GATE.cy); c.scale(q, q); c.globalAlpha = 0.85 * (1 - u * u); gearShape(0, GATE.cy, e.f.color, '#e3d6ff'); c.restore(); } } finally { ctx = main; }
  gl.bindTexture(gl.TEXTURE_2D, tex.under.alb); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, under.cv);
}

/* ---------- one frame ---------- */
const CALM = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
const SANDY = new Set(['#e8cf9a', '#c99f5f', '#f0cf8f', '#fff0c4', '#d9a964', '#a9744a', '#ffd9b0', '#b98d56', '#5c3050', '#8f596c', ...fxSTONE]);
const trail = [];   // where the player has just been: drawing only
const flick = (t, ph) => Math.sin(t * 60 + ph) * 0.5 + Math.sin(t * 37 + ph * 1.7) * 0.5;
const D2 = {};   // the look, parsed once
function parseLook() {
  D2.sky = new Float32Array(LOOK.sky.flatMap(lin)); D2.moonGlow = mulc(lin(LOOK.moonGlow), LOOK.moonGlowK); D2.moon = mulc(lin(LOOK.moon), LOOK.moonK); D2.up = mulc(lin(LOOK.ambUp), LOOK.ambK * 2.2); D2.dn = mulc(lin(LOOK.ambDn), LOOK.ambK * 2.2);
  for (const k of ['torch', 'blast', 'lamp', 'jewel', 'gate', 'fuse', 'teal', 'player', 'halo', 'shaft']) D2[k] = lin(LOOK[k]);
  const m = LOOK.moonDir, l = Math.hypot(...m); D2.dir = m.map(v => v / l); D2.dust = mulc(lin('#7a3f78'), 0.62);
  D2.ramp = new Float32Array(['#0a0618', '#3a1c52', '#a5608e', '#ffe6e0'].flatMap(h => scorpionsHex(h).map(v => v / 255)));
}
L.parseLook = parseLook;
const slabs = new Float32Array(20); P.filter(p => !p.ground).forEach((p, i) => slabs.set([p.x, p.x + p.w, p.y, 0], i * 4));
function common(u) {
  gl.uniform2f(u.uCss, W, H); if (u.uCam) gl.uniform4f(u.uCam, G.cam.x, G.cam.y, SCALE, G.clock); if (u.uTime) gl.uniform1f(u.uTime, G.clock % 1000);
  if (u.uSky) { gl.uniform3fv(u.uSky, D2.sky); gl.uniform1f(u.uHz, L.hz); gl.uniform2f(u.uMoonAt, L.moonX, L.moonY); gl.uniform3fv(u.uMoonGlow, D2.moonGlow); }
  if (u.uMoonDir) { gl.uniform3fv(u.uMoonDir, D2.dir); gl.uniform3fv(u.uMoonCol, D2.moon); gl.uniform3fv(u.uAmbUp, D2.up); gl.uniform3fv(u.uAmbDn, D2.dn); gl.uniform1f(u.uGround, GROUND); }
  if (u.uNz) { bindT(4, noiseT); gl.uniform1i(u.uNz, 4); } if (u.uSkyT) { bindT(5, rt.sky.t[0]); gl.uniform1i(u.uSkyT, 5); } if (u.uHz && !u.uSky) gl.uniform1f(u.uHz, L.hz);
  if (u.uSlab) gl.uniform4fv(u.uSlab, slabs); if (u.uRes) gl.uniform2f(u.uRes, RW, RH);
  if (u.uL0) { bindT(2, rt.lit.t[0]); gl.uniform1i(u.uL0, 2); } if (u.uL1) { bindT(3, rt.lit.t[1]); gl.uniform1i(u.uL1, 3); } if (u.uAlb) gl.uniform1i(u.uAlb, 0); if (u.uMat) gl.uniform1i(u.uMat, 1);
}
const heaps = new Map();
function heapJewels() { heaps.clear(); for (const p of G.pickups) { const k = Math.round(p.x / 56) * 4096 + Math.round(p.y / 56); let h = heaps.get(k); if (!h) heaps.set(k, h = { x: 0, y: 0, n: 0, k: 0 }); h.x += p.x; h.y += p.y; h.n++; h.k += p.life < JEWEL_FADE ? 0.5 : 1; } }
const away = (x, y) => { const p = G.player; return p ? clamp(1.15 - Math.hypot(x - p.x, y - p.y) / 420, 0.32, 1) : 1; };   // other people's sparks shine less the farther they are from you
function collectLights(t) {
  ln = 0; const pl = G.player; heapJewels();
  if (pl) light(pl.x, pl.y - 34, 54, 220, D2.player, 0.46 * (pl.burrowT > 0 ? 0.5 : 1));   // the glow that belongs to you comes first: the list is capped
  for (const x of [11, WW - 11]) for (const y of [380, 680]) light(x, y - 18, 46, 310, D2.torch, 0.80 + flick(t, y) * 0.10);
  for (const p of PROPS) if (p.kind === 'lamp') light(p.x, p.y - 34 * p.s, 40, 200, D2.lamp, 0.62 + flick(t, p.ph) * 0.07);
  for (const f of [0.27, 0.73]) light(P[5].x + P[5].w * f, P[5].y + 62, 34, 200, D2.lamp, 0.72 + flick(t, f * 9) * 0.08);
  for (const g of GATES) { const c = pl && pl.gateCd > 0 && G.mode === 'play' ? 0.3 : 1; let use = 0; for (const e of G.gateFx) if (e.i === g.i) use = Math.max(use, 1 - (t - e.t) / 0.45); light(g.x, g.y - GATE.cy, 32, 180 + use * 160, D2.gate, 0.62 * c + use * 3); }
  for (const b of G.bombs) if (b.tele <= 0) light(b.x + 10, b.y - 34, 28, 130, D2.fuse, 0.50 + 0.2 * Math.sin(t * 31));
  for (const b of G.flying) light(b.x, b.y - 14, 30, 210, D2.fuse, 1.5 + 0.3 * Math.sin(t * 31));
  for (const s of G.snares) light(s.x, s.y, 26, 130, D2.teal, 0.8);
  for (const s of G.shots) if (s.kind === 'rang') light(s.x, s.y, 24, 110, D2.lamp, 0.6);
  for (const b of G.bolts) light((b.x1 + b.x2) / 2, (b.y1 + b.y2) / 2, 40, 240, D2.lamp, 2.2 * b.life / 0.22);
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
function drawBack(t) {
  const px = G.cam.x, dy = (G.cam.y - 700) * SCALE, ws = SCALE / 0.72;
  L.hz = H * 0.47 - dy * 0.15; L.moonX = W * 0.77 - px * 0.015; L.moonY = H * 0.155 - dy * 0.04;
  gl.disable(gl.BLEND); gl.bindVertexArray(sprB.v); let u = use('sky'); common(u); gl.bindFramebuffer(gl.FRAMEBUFFER, rt.sky.f); gl.viewport(0, 0, rt.sky.w, rt.sky.h); tri();
  gl.bindFramebuffer(gl.FRAMEBUFFER, rt.hdr.f); gl.viewport(0, 0, RW, RH); u = use('sky2'); common(u); tri(); gl.enable(gl.BLEND); over();
  u = use('fx'); common(u); u = use('spr'); common(u);
  const FAR = { recv: 0, moon: 0.4, arena: 0, rim: 0.15, noao: 1 };
  spr(tex.moon, L.moonX - 210, L.moonY - 120, 320, 240, { ...FAR, moon: 0, emis: LOOK.discK, fog: 0.05, sat: 0.9, rim: 0, r: 1, g: 0.80, b: 1.02 });
  const [mw, mh] = L.mon, mx = W * 0.5 + (WW / 2 - px) * 0.06 * SCALE - mw / 2, mby = H * 0.415 - dy * 0.06;
  spr(tex.mon, mx, mby - mh, mw, mh, { ...FAR, moon: 0.5, emis: 0.10, fog: 0.44, sat: 0.5, r: 0.8, g: 0.66, b: 1, rim: 0.7 });
  const stx = mx + mw / 2, sty = mby - mh * 0.48, stl = mh * 0.215, sc = [0.8, 0.55, 0.66];
  use('fx'); fxq(stx, sty + stl / 2, stl / 2, 1.6, sc, 0.8, Math.PI / 2, S_BEAM, 0, 1); for (let j = 0; j < 5; j++) { const q = (t * 0.45 + j / 5) % 1; fxq(stx, sty + q * q * stl * 0.92, 2, 4, sc, 0.9 - q * 0.6, 0, S_GLOW, 0, 1); }
  fxq(stx, sty + stl, mw * 0.3, 9, D2.shaft, 0.10, 0, S_GLOW, 0, 1); flushF();
  use('spr'); const [dl, dh] = L.dune, D = [[0.08, 0, 0.365, 30, 0.08, 0.70], [0.13, 300, 0.395, 24, 0.13, 0.50], [0.19, 90, 0.43, 18, 0.19, 0.34]];
  D.forEach((d, i) => { const s = px * d[0] * SCALE + d[1], y = H * d[2] - d[3] * ws - dy * d[4]; spr(tex['dune' + i], 0, y, W, dh, { ...FAR, moon: 0.62 - i * 0.1, fog: d[5], sat: 0.25, r: 0.62, g: 0.42, b: 0.82, relief: 0.8 }, s / dl, 0.004, (s + W) / dl, 0.996); }); flushS();
  // standing mist behind the arcade
  const w0 = H * 0.455 - dy * 0.34, tw = 360 * ws, th = 400 * ws, shift = px * 0.34 * SCALE;
  fogCard(0, w0 - 90 * ws, W, 230 * ws, D2.sky.slice(9, 12), 0.55, 3.1, 0.010, 0);
  { const q = 0.60, s2 = px * 0.24 * SCALE + 70, y2 = H * 0.455 - dy * 0.24 + 92 * ws; use('spr'); spr(tex.wall, 0, y2, W, th * q, { recv: 0, moon: 0.4, fog: 0.50, arena: 0, noao: 1, sat: 0.2, r: 0.30, g: 0.21, b: 0.48, rim: 0.5, relief: 0.6, glow: 0.26 }, s2 / (tw * q), 0.0012, (s2 + W) / (tw * q), 0.9988); flushS(); fogCard(0, y2 + 20 * ws, W, 250 * ws, D2.sky.slice(12, 15), 0.5, 5.7, -0.012, 0); }
  use('spr'); spr(tex.wall, 0, w0, W, th, { recv: 0.14, moon: 0.36, fog: 0.24, arena: 0, noao: 1, sat: 0.24, r: 0.36, g: 0.27, b: 0.55, rim: 1.1, relief: 0.8, glow: 0.42 }, shift / tw, 0.0012, (shift + W) / tw, 0.9988);
  const o = ((shift % tw) + tw) % tw;
  for (let x = -o - tw, n = 0; x < W + tw; x += tw / 2, n++) { if (x < -90 * ws || x > W + 90 * ws) continue; const b = n % 2 === 0 ? 1 : 0; spr(tex['ban' + b], x - 12 * ws, w0 + 93.5 * ws, 24 * ws, 74 * ws, { recv: 0.12, moon: 0.4, fog: 0.10, arena: 0, noao: 1, sat: 0.35, r: 0.62, g: 0.42, b: 0.7, rim: 0.6, sway: (Math.sin(t * 1.4 + n * 1.9) * 3.2 + Math.sin(t * 2.3 + n) * 1.2) * ws }); }
  flushS();
  use('fx'); for (let x = -o - tw, n = 0; x < W + tw; x += tw / 2, n++) { const lx = x + 90 * ws; if (lx < -60 * ws || lx > W + 60 * ws) continue; const f = flick(t, n * 2.1); fxq(lx, w0 + 146 * ws, 40 * ws, 40 * ws, D2.lamp, 0.13 + f * 0.02, 0, S_GLOW, 0, 1); }
  flushF();
  // shafts: moonlight comes through every arch and leans across the arena
  const sp = use('shaft'); common(sp); gl.bindVertexArray(sprB.v);
  for (let x = -o - tw, n = 0; x < W + tw * 1.5; x += tw / 2, n++) { const cx = x + 90 * ws, w = 112 * ws, y0 = w0 + 104 * ws, hh = 330 * ws; if (cx < -200 * ws || cx > W + 280 * ws) continue; raw('shaft', cx - w / 2, y0, w, hh, D2.shaft, LOOK.shaftK * (1 + 0.12 * Math.sin(t * 0.3 + n)), -150 * ws, (n * 0.37 + Math.floor(shift / tw) * 0.74) % 7, 0, 0); }
  fogCard(0, w0 + 215 * ws, W, 210 * ws, D2.sky.slice(12, 15), 0.42, 9.4, 0.016, 0.10);
}
const rawA = new Float32Array(SF);
function raw(name, x, y, w, h, c, a, sway, a5, b5, c5) { rawA.fill(0); rawA.set([x, y, w, h, 0, 0, 1, 1, 0, 0, 0, 0, c[0], c[1], c[2], a, 0, 0, sway, 0, a5, b5, c5, 0]); gl.bindBuffer(gl.ARRAY_BUFFER, sprB.b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, rawA); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 1); L.stats.draws++; }
function fogCard(x, y, w, h, c, a, seed, speed, lit) { const u = use('fog'); common(u); gl.bindVertexArray(sprB.v); raw('fog', x, y, w, h, c, a, 0, seed, speed, lit); }
function drawArena(t) {
  const half = W / SCALE / 2 + 60, vis = (x, m) => Math.abs(x - G.cam.x) < half + m; use('spr');
  const STONE = { r: 0.085, g: 0.064, b: 0.125, sat: 0.55, rim: 0.9, recv: 1.7 };   // the plane you walk on is the dark one: its lip carries the light
  for (let i = 0; i < 2; i++) { const x = i ? WW : -80; if (vis(x + 40, 60)) spr(tex['pil' + i], X(x - 22), Y(56), 124 * SCALE, (GROUND - 48) * SCALE, { ...STONE, rim: 0.7, noao: 1, r: 0.09, g: 0.07, b: 0.135 }); }
  const dk = P[5], BR = { r: 0.24, g: 0.18, b: 0.22, sat: 0.8, rim: 1.3 };
  for (const x of [dk.x + 5.5, dk.x + dk.w - 17.5]) if (vis(x, 0)) spr(tex.chain, X(x), Y(dk.y - 490), 12 * SCALE, 480 * SCALE, BR);
  for (const r of ROPES) if (vis(r.x, 0)) spr(tex.rope, X(r.x - 10), Y(r.y1), 20 * SCALE, 178 * SCALE, { ...BR, noao: 1, sat: 0.6, r: 0.28, g: 0.21, b: 0.26 });
  for (const p of P) {
    if (p.ground || p.x - G.cam.x > half || G.cam.x - p.x - p.w > half) continue; const att = p.start ? 0 : p.x === 0 ? -1 : 1;
    if (!p.start) for (let x = p.x + 62, i = 0; x < p.x + p.w - 40; x += 118, i++) { const lx = x - p.x; if ((att < 0 && lx < 100) || (att > 0 && lx > p.w - 100) || ROPES.some(r => r.top === p && Math.abs(r.x - x) < 18)) continue; spr(tex['pen' + ((i + p.i) % 2 === 0 ? 1 : 0)], X(x - 10), Y(p.y + 33), 20 * SCALE, 26 * SCALE, { ...STONE, noao: 1, sway: (Math.sin(t * 2 + x * 0.02) * 2.6 + Math.sin(t * 3.7 + x) * 1.1) * SCALE }); }
    spr(tex['tier' + p.i], X(p.x - 26), Y(p.y - 14), (p.w + 52) * SCALE, 118 * SCALE, { ...STONE, noao: 1, lip: p.y });
  }
  spr(tex.floor, X(-560), Y(GROUND - 4), (WW + 1120) * SCALE, 324 * SCALE, { r: 0.80, g: 0.66, b: 0.66, sat: 0.70, rim: 0.7, relief: 0.8, recv: 1.7, lip: GROUND });
  for (const p of PROPS) if (vis(p.x, 0)) spr(tex[p.kind], X(p.x - 30 * p.s), Y(p.y - 63 * p.s), 60 * p.s * SCALE, 70 * p.s * SCALE, { r: 0.80, g: 0.66, b: 0.80, sat: 0.7, rim: 1.0, noao: 1, glow: 0.62, recv: 1.0 });
  for (const g of GATES) if (vis(g.x, 40)) spr(tex.gate, X(g.x - 36), Y(g.y - 90), 72 * SCALE, 100 * SCALE, { sat: 0.85, rim: 1.2, noao: 1, glow: 0.35 });
  flushS(); use('fx');
  const pl = G.player, cool = G.mode === 'play' && pl && pl.gateCd > 0;
  for (const g of GATES) { if (!vis(g.x, 60)) continue; let use2 = 0; for (const e of G.gateFx) if (e.i === g.i) use2 = Math.max(use2, 1 - (t - e.t) / 0.45); const k = cool ? 0.28 : 1; wf(g.x, g.y - GATE.cy, GATE.rx, GATE.ry, D2.gate, 0.50 * k + use2 * 3, 0, S_PANE, g.dir * 0.9, 1); wf(g.x, g.y - GATE.cy, 74, 84, D2.gate, 0.10 * k + use2 * 0.5, 0, S_GLOW, 0, 1); }
  // fire
  const fire = (x, y, s, ph, k) => { wf(x, y - s * 1.0, s * 1.5, s * 2.0, D2.torch, 1.45 * k, 0, S_FLAME, ph % 5, 1); wf(x, y - s, s * 7, s * 7, D2.torch, (0.12 + flick(t, ph) * 0.015) * k, 0, S_GLOW, 0, 1); };
  for (const x of [11, WW - 11]) for (const y of [380, 680]) if (vis(x, 60)) { fire(x, y - 7, 8.5, y, 1); for (let j = 0; j < 4; j++) { const q = (t * 0.45 + j / 4 + y * 0.37) % 1; wf(x + Math.sin(q * 7 + j * 2 + y) * 9, y - 20 - q * 70, 2.2, 2.2, D2.torch, (1 - q) * 3, 0, S_GLOW, 0, 1); } }
  for (const p of PROPS) if (p.kind === 'lamp' && vis(p.x, 30)) fire(p.x, p.y - 31.5 * p.s, 4.6 * p.s, p.ph, 0.48);
  for (const f of [0.27, 0.73]) fire(dk.x + dk.w * f, dk.y + 66.5, 4.4, f * 9, 0.9);
  // sand that never stops running
  const SA = [0.95, 0.62, 0.62];
  for (const s of envTRICKLES) { const on = s.main ? 0.8 : clamp(Math.sin(t * 0.4 + s.x) * 3 - 0.9, 0, 1); if (on <= 0 || !vis(s.x, 0)) continue; const len = s.y1 - s.y0, n = Math.round(len / 40); wf(s.x, s.y0 + len / 2, len / 2, 2.2, SA, 0.10 * on, Math.PI / 2, S_BEAM, 0, 1); for (let j = 0; j < n; j++) { const q = (t * 0.8 + j / n + s.x * 0.01) % 1; wf(s.x + Math.sin(j * 7.3) * 0.7, s.y0 + q * q * (len - 8), 5 + q * 7, 1.6, SA, (0.55 - q * 0.2) * on, Math.PI / 2, S_BEAM, 0, 1); } wf(s.x, s.y1 - 2, 20, 5, SA, 0.14 * on, 0, S_GLOW, 0, 1); }
  flushF();
}
function drawCast(t) {
  const pl = G.player, half = W / SCALE / 2 + 40, foot = (x, y, r) => { if (Math.abs(x - G.cam.x) < half) wf(x, y + 2, r * 1.25, r * 0.34, [0.01, 0.0, 0.02], 0.85, 0, S_SHADE, 0, 0); };
  use('fx'); for (const b of G.flying) wf(b.x, b.y, 44, 44, D2.fuse, 0.55, 0, S_GLOW, 0, 1);
  for (const m of G.monsters) foot(m.x, m.y, m.r * 1.5); for (const b of G.bombs) if (b.tele <= 0 && b.grounded) foot(b.x, b.y, 11); for (const p of G.pickups) if (p.grounded) foot(p.x, p.y, 8);
  for (const h of heaps.values()) wf(h.x / h.n, h.y / h.n - 14, 26 + Math.min(h.n, 8) * 3, 26 + Math.min(h.n, 8), D2.jewel, 0.11 * Math.min(1.7, Math.sqrt(h.k)), 0, S_GLOW, 0, 1);
  for (const f of G.fighters) if (f.grounded && f.burrowT <= 0) foot(f.x, f.y, 16);
  if (pl) { const cy = pl.y - 34, br = 0.94 + 0.06 * Math.sin(t * 2.6), low = pl.burrowT > 0 ? 0.4 : pl.inv > 0 && pl.stun <= 0 && Math.floor(t * 18) % 2 ? 0.5 : 1;   // (dimmer on the frames the painter blinks you out) your halo goes behind everybody: whoever stands next to you is drawn against it, not washed by it
    wf(pl.x, cy, 128, 118, D2.halo, LOOK.haloK * 0.42 * br * low, 0, S_GLOW, 0, 1); wf(pl.x, cy, 60, 66, D2.halo, LOOK.haloK * 0.70 * br * low, 0, S_GLOW, 0, 1); wf(pl.x, cy, 44, 52, D2.player, LOOK.haloK * 0.50 * br * low, 0, S_GLOW, 0, 1);
  }
  const haze = (x, y, rx, ry, k) => { if (Math.abs(x - G.cam.x) < half + 40) wf(x, y, rx, ry, D2.shaft, k, 0, S_GLOW, 0, 1); };   // a breath of lit mist behind the dark actors, so their outline always has something to stand against
  for (const m of G.monsters) if (m.type === 'golem' || m.type === 'beetle') haze(m.x, m.y - m.r, m.r * 2.6 + 14, m.r * 2 + 12, m.type === 'golem' ? 0.16 : 0.09); for (const f of G.fighters) if (f !== pl && f.burrowT <= 0) haze(f.x, f.y - 32, 66, 62, 0.13);
  for (const m of G.monsters) if (weakFor(pl, m)) wf(m.x, m.y - m.r, m.r * 1.5 + 26, m.r * 1.5 + 26, D2.teal, 0.10, 0, S_GLOW, 0, 1);
  flushF(); use('spr');
  for (const q of CAST.mon) { const m = q.m; put(q.c, { recv: m.type === 'golem' ? 0.8 : 1.15, moon: m.type === 'golem' ? 0.5 : 0.75, sat: 0.95, r: m.type === 'golem' ? 0.72 : 1, b: m.type === 'golem' ? 1.1 : 1, rim: m.type === 'golem' ? 1.7 : 1.2, relief: 0.8, noao: 1, emis: (m.type === 'golem' ? 0.05 : 0.13) + (m.flash > 0.06 ? 0.8 : 0), glow: m.type === 'imp' ? 0.16 : m.type === 'scarab' ? 0.3 : m.type === 'golem' ? 0.2 : 0.03 }); }
  for (const p of CAST.pick) {   // loose jewels turn through the painted frames
    const f = p.life < JEWEL_FADE ? clamp(p.life / JEWEL_FADE, 0, 1) : 1, a = f < 1 ? (0.4 + 0.6 * f) * (Math.sin(p.life * (10 + (1 - f) * 22)) > 0 ? 1 : 0.3) : 1, sz = (9.5 + Math.min(3, (p.v || 1) - 1) * 1.5) / 9.5 * tex.gems.u, gy = p.y - 14 + (p.grounded ? Math.sin(p.bob) * 3 : 0), i = Math.floor((((p.bob * TAU / 6 / Math.PI) % 1) + 1) % 1 * 16) & 15;
    spr(tex.gems, X(p.x - sz / 2), Y(gy - sz / 2), sz * SCALE, sz * SCALE, { recv: 0.12, emis: 1.0, sat: 1.05, rim: 0.3, glow: 0.7, noao: 1, a }, i / 16, 0, (i + 1) / 16, 1);
  }
  for (const q of CAST.bomb) put(q.c, { recv: 1.1, emis: 0.10, sat: 1, rim: 1.0, glow: 0.45, noao: 1 });
  if (under.on) spr(tex.under, 0, 0, W, H, { emis: 0.9, recv: 0.25, a: 0.85 });
  for (const q of CAST.fight) if (q.f !== pl) put(q.c, { recv: 0.75, moon: 0.7, emis: 0.17, sat: 1.0, rim: 1.4, glow: 0.05, noao: 1, relief: 0.8 });
  // you: a trail of light, a halo in the haze, then the body lit from inside
  if (pl) {
    const pq = CAST.fight.find(q => q.f === pl), last = trail[0]; if (last && (last.t > t || Math.hypot(last.x - pl.x, last.y - pl.y) > 70)) trail.length = 0;   // a teleport or a new round starts a new trail
    if (!trail[0] || trail[0].t !== t) trail.unshift({ x: pl.x, y: pl.y, t }); while (trail.length && t - trail[trail.length - 1].t > 0.34) trail.pop(); if (trail.length > 48) trail.length = 48;
    if (sn) flushS(); use('fx');
    for (let i = 1; i < trail.length; i++) { const a = trail[i - 1], b = trail[i], d = Math.hypot(a.x - b.x, a.y - b.y); if (d < 0.6) continue; const q = 1 - (t - b.t) / 0.34, an = Math.atan2(a.y - b.y, a.x - b.x); wf((a.x + b.x) / 2, (a.y + b.y) / 2 - 24, d * 0.75, 17 * q, D2.halo, 0.30 * q * q, an, S_BEAM, 0, 1); }
    flushF(); use('spr'); if (pq) put(pq.c, { recv: 0.12, moon: 0.5, emis: LOOK.playerK * 0.62, sat: 1.2, rim: 1.0, glow: 0.04, noao: 1, relief: 0.7 });
    flushS(); use('fx');
    if (pl.burrowT <= 0) for (let i = 0; i < 9; i++) { const q = (t * (0.5 + (i % 3) * 0.13) + i * 0.377) % 1, an = i * 2.4 + t * 0.9, r = 20 - q * 8; wf(pl.x + Math.cos(an) * r - pl.dir * (pl.moving ? q * 16 : 0), pl.y - q * 74, 2.6 * (1 - q * 0.5), 2.6 * (1 - q * 0.5), D2.halo, Math.sin(q * Math.PI) * 2.6, 0, S_GLOW, 0, 1); }   // rose sand that rises from your feet
    flushF(); use('spr');
  }
  for (const q of CAST.fly) put(q.c, { recv: 0.35, emis: 0.16, sat: 1, rim: 1.2, glow: 0.45, noao: 1 }); for (const q of CAST.snare) put(q.c, { recv: 0.5, emis: 0.9, sat: 1, rim: 0.4, glow: 1, noao: 1 });
  for (const q of CAST.shot) put(q.c, { recv: 0.6, emis: 0.8, sat: 1, rim: 0.4, glow: 0.5, noao: 1 }); for (const q of CAST.gemf) put(q.c, { recv: 0.4, emis: 0.9, sat: 1, rim: 0.3, glow: 0.8, noao: 1 }); flushS();
}
function drawBlasts() {   // the body of an explosion, painted after the stone and before the cast: whoever stands in it is a dark shape against the fire
  use('fx'); for (const p of G.parts) { if (p.delay > 0 || !(p.k === 'burst' && p.r > 60 || p.k === 'flash' && p.r > 40)) continue; const a = clamp(p.life / p.max, 0, 1), q = 1 - a, c = glc3(p.color);
    if (p.k === 'flash') { if (!CALM) wf(p.x, p.y, p.r * 1.5, p.r * 1.5, D2.fuse, a * 1.1, 0, S_GLOW, 0, 1); continue; }
    const R = p.r * (0.7 + 0.6 * fxOutCubic(q)), z = a * a * a * (CALM ? 0.4 : 1); wf(p.x, p.y, R * 1.2, R * 1.2, D2.blast, z * 1.35, p.rot, S_STAR, 9, 1); wf(p.x, p.y, R * 0.75, R * 0.75, c, z * 0.9, p.rot + Math.PI / 4, S_STAR, 14, 1); wf(p.x, p.y, R * 1.1, R * 1.1, D2.blast, z * 0.62, 0, S_GLOW, 0, 1); wf(p.x, p.y, 210, 185, D2.blast, a * 0.26, 0, S_GLOW, 0, 1);
  } flushF();
}
function drawEnergy(t) {
  use('fx'); const pl = G.player;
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
    const a = clamp(b.life / 0.22, 0, 1), n = 6, k = Math.floor(t * 24), dx = b.x2 - b.x1, dy = b.y2 - b.y1, len = Math.hypot(dx, dy) || 1, h = i => { const v = Math.sin(i * 127.1 + k * 311.7 + b.x1) * 43758.5; return (v - Math.floor(v) - 0.5) * 24 * (i > 0 && i < n ? 1 : 0); }; let ax = b.x1, ay = b.y1;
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
  for (const m of envMOTES) for (let j = 0; j < 2; j++) { const near = m.front, pf = near ? 1.15 : 0.6, x = (((m.u * W + j * 131 + t * m.sp * (near ? 22 : 13) - G.cam.x * pf * SCALE) % (W + 30)) + W + 30) % (W + 30) - 15, y = (((m.v * H + j * 217 + t * m.sp * 5 + Math.sin(t * 0.5 + m.ph + j) * 16 - G.cam.y * pf * SCALE) % H) + H) % H, r = m.s * (near ? 2.6 : 1.7); if (y > Y(GROUND) - 4) continue; fxq(x, y, r, r, D2.shaft, (0.30 + 0.22 * Math.sin(t * 1.2 + m.ph + j)) * (near ? 1.3 : 0.9), 0, S_GLOW, 0, 1); }
  flushF();
}
function drawFore() {   // slides faster than the arena and always stays under the walking line, so it can never cover anyone
  const fw = 760 * SCALE * 1.45, fh = 170 * SCALE * 1.45, y = Math.max(H - fh * 0.86 - (G.cam.y - 745) * SCALE * 0.4, Y(GROUND) + 46 * SCALE), s = G.cam.x * 1.42 * SCALE; if (y > H) return;
  fogCard(0, y - 30 * SCALE, W, fh * 1.15, D2.dust, 0.30, 2.3, 0.020, 0);
  use('spr'); spr(tex.fore, 0, y, W, fh, { recv: 0, moon: 0, arena: 0, noao: 1, sat: 0.3, r: 0.10, g: 0.07, b: 0.16, rim: 0, relief: 0 }, s / fw, 0.006, (s + W) / fw, 0.994); flushS();
}
function post(t) {
  gl.disable(gl.BLEND); gl.bindVertexArray(sprB.v); gl.activeTexture(gl.TEXTURE0); let u = use('down'); gl.uniform1i(u.uT, 0); let src = rt.hdr;
  for (let i = 0; i < 5; i++) { const d = rt['b' + i]; gl.bindFramebuffer(gl.FRAMEBUFFER, d.f); gl.viewport(0, 0, d.w, d.h); bindT(0, src.t[0]); gl.uniform2f(u.uTx, 1 / src.w, 1 / src.h); gl.uniform1f(u.uPre, i ? 0 : 0.42); tri(); src = d; }
  u = use('up'); gl.uniform1i(u.uT, 0); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
  for (let i = 4; i > 0; i--) { const d = rt['b' + (i - 1)], s = rt['b' + i]; gl.bindFramebuffer(gl.FRAMEBUFFER, d.f); gl.viewport(0, 0, d.w, d.h); bindT(0, s.t[0]); gl.uniform2f(u.uTx, 1 / s.w, 1 / s.h); gl.uniform1f(u.uK, 0.85); tri(); }
  gl.disable(gl.BLEND); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, RW, RH); u = use('final'); bindT(0, rt.hdr.t[0]); bindT(1, rt.b0.t[0]); gl.uniform1i(u.uT, 0); gl.uniform1i(u.uB, 1);
  gl.uniform1f(u.uBloom, LOOK.bloom); gl.uniform1f(u.uExp, LOOK.exposure); gl.uniform1f(u.uKey, LOOK.key); gl.uniform1f(u.uVig, LOOK.vignette); gl.uniform1f(u.uGrain, LOOK.grain); gl.uniform1f(u.uTime, t); gl.uniform3fv(u.uRamp, D2.ramp); gl.uniform2f(u.uCss, W, H);
  const p = G.player || { x: 600, y: 700 }; gl.uniform2f(u.uHero, X(p.x) / W, 1 - Y(p.y - 34) / H); tri();
}
function shakeNow() { const sk = G.shake ? G.shake * 0.5 : 0; return [sk ? Math.sin(G.clock * 71) * sk + Math.sin(G.clock * 113 + 1.3) * sk * 0.35 : 0, sk ? Math.cos(G.clock * 59 + 0.7) * sk * 0.75 : 0]; }
function world() {
  const t = G.clock, st = L.stats; if (key !== [W, H, DPR, SCALE].join('x')) build(); if (rkey !== key + 'q' + L.q) targets();
  st.draws = st.sprites = st.fx = 0; nomadsTagRows(); const [sx, sy] = CALM ? [0, 0] : shakeNow(); ox = W / 2 + sx - G.cam.x * SCALE; oy = H / 2 + sy - G.cam.y * SCALE; fxWatch(); gearWatch();   // the same draw-side bookkeeping as drawWorld(), once and in the same order
  const c0 = performance.now(); paintCast(); paintUnder(); st.castMs = performance.now() - c0;
  const tq = L.time && !L.time.busy && gl.getExtension('EXT_disjoint_timer_query_webgl2'); let qy = null; if (tq) { qy = gl.createQuery(); gl.beginQuery(tq.TIME_ELAPSED_EXT, qy); }
  // lights
  collectLights(t); st.lights = ln; gl.bindFramebuffer(gl.FRAMEBUFFER, rt.lit.f); gl.viewport(0, 0, rt.lit.w, rt.lit.h); gl.disable(gl.BLEND); gl.bindVertexArray(sprB.v); common(use('occ')); tri(); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
  if (ln) { const u = use('lit'); common(u); gl.bindVertexArray(litB.v); gl.bindBuffer(gl.ARRAY_BUFFER, litB.b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, litA, 0, ln * LF); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, ln); st.draws++; }
  gl.bindFramebuffer(gl.FRAMEBUFFER, rt.hdr.f); gl.viewport(0, 0, RW, RH);
  drawBack(t); drawArena(t); drawBlasts(); drawCast(t); drawEnergy(t); drawFore(); post(t);
  if (qy) { gl.endQuery(tq.TIME_ELAPSED_EXT); L.time.q.push(qy); }
}
function overlay() {   // what must stay crisp and unlit: aim, health bars, snare rings, tags, float text, prompts
  const t = G.clock, pl = G.player; ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.globalAlpha = 1; ctx.clearRect(0, 0, W, H); ctx.save(); ctx.translate(ox, oy); ctx.scale(SCALE, SCALE); ctx.lineJoin = ctx.lineCap = 'round';
  if (G.mode === 'play' && !(G.intro > 0)) bombDrawAim(pl);
  for (const b of G.flying) if (b.land) { const k = 0.75 + 0.25 * Math.sin(t * 22); ctx.globalAlpha = 0.8; ctx.setLineDash([8, 6]); ctx.lineCap = 'butt'; ctx.beginPath(); ctx.ellipse(b.lx, b.ly + 1, b.R * 0.96, b.R * 0.2, 0, 0, TAU); ctx.lineWidth = 2.4; ctx.strokeStyle = '#ff8a5c'; ctx.stroke(); ctx.setLineDash([]); ctx.lineCap = 'round'; ctx.globalAlpha = 0.9 * k; ctx.fillStyle = '#ff5a3c'; ctx.beginPath(); ctx.ellipse(b.lx, b.ly + 1, 9 * k, 3 * k, 0, 0, TAU); ctx.fill(); ctx.globalAlpha = 1; }
  drawPart = 2; try { for (const m of G.monsters) drawMonster(m); if (!L.hideTags) { for (const f of G.fighters) if (f !== pl) drawFighter(f); if (pl) drawFighter(pl); } } finally { drawPart = 0; }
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

/* ---------- life cycle ---------- */
function setup() {
  gl = L.gl = glc.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: !QS.has('soft'), preserveDrawingBuffer: QS.has('keep') });
  if (!gl) return false; const di = gl.getExtension('WEBGL_debug_renderer_info'); if (!QS.has('soft') && di && /swiftshader|llvmpipe|softpipe|software|basic render/i.test(gl.getParameter(di.UNMASKED_RENDERER_WEBGL))) { L.why = 'software WebGL'; return false; }   // painted by the CPU: the game's own canvas is some twenty times faster there
  const f = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'); if (!f) return false;   // without half-float targets the light has no headroom: stay on canvas 2D
  HF = [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, 8]; prog = {}; tex = {}; rt = {}; key = rkey = '';
  gl.bindVertexArray(null); quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW); sprB = vao(sprA, 6); fxB = vao(fxA, 3); litB = vao(litA, 2);
  mk('spr', SPR_VS, SPR_FS); mk('shaft', SPR_VS, SHAFT_FS); mk('fog', SPR_VS, FOG_FS); mk('sky', SKY_VS, SKY_FS); mk('sky2', SKY_VS, SKY2_FS); mk('occ', SKY_VS, OCC_FS); mk('fx', FX_VS, FX_FS); mk('lit', LIT_VS, LIT_FS); mk('bake', SKY_VS, BAKE_FS); mk('down', SKY_VS, DOWN_FS); mk('up', SKY_VS, UP_FS); mk('final', SKY_VS, FINAL_FS);
  noiseT = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, noiseT); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, 256, 256, 0, gl.RGBA, gl.FLOAT, noiseSheet()); gl.generateMipmap(gl.TEXTURE_2D); par(gl.LINEAR, gl.REPEAT, gl.LINEAR_MIPMAP_LINEAR);
  parseLook(); return !gl.isContextLost();
}
L.show = on => { glc.style.display = on ? 'block' : 'none'; };
L.start = () => { try { L.ok = !QS.has('2d') && setup(); } catch (e) { console.error('light compositor off:', e.message); L.err = e.message; L.ok = false; } L.show(L.ok && L.on); return L.ok; };
glc.addEventListener('webglcontextlost', e => { e.preventDefault(); L.ok = false; L.lost = (L.lost || 0) + 1; L.show(false); });          // the very next frame is painted by the game's own canvas 2D code
glc.addEventListener('webglcontextrestored', () => { L.start(); });
// Drawing rolls its own dice, dealt afresh from the game clock every frame. The game's 2D bolt rolls Math.random while it paints and this file's bolt does not: with shared dice the same seeded round ended with different scores on and off.
let die = 0; const roll = () => { die = (die + 0x6D2B79F5) | 0; let t = Math.imul(die ^ (die >>> 15), 1 | die); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
L.draw = () => { const keep = Math.random; die = Math.imul(Math.round(G.clock * 1e4) + 1, 0x9E3779B1); Math.random = roll; try { return picture(); } finally { Math.random = keep; } };
const picture = () => {   // one picture; true when it was made by the GPU
  if (L.ok && L.on && !gl.isContextLost()) { try { world(); overlay(); if (!L.hideHud) { ctx.setTransform(DPR, 0, 0, DPR, 0, 0); drawHUD(); } return true; } catch (e) { if (gl && gl.isContextLost()) L.ok = false; else { console.error(e); L.err = String(e.stack || e); L.ok = false; } L.show(false); } }
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0); drawWorld(); if (!L.hideHud) drawHUD(); return false;
};
// if frames keep missing 60 Hz, lower the internal resolution, never the game. If that does not help, the GPU is not what is slow (a phone held at 30 Hz to save power): put it back.
// If it helps and the picture is still under about 36 per second at the lowest scale, the game's own canvas 2D takes over.
let acc = 0, cnt = 0, skip = 90, was = 0, long = 0;   // long: frames in a row over 120 ms. A lone hitch (a rebuild, a tab that slept) is forgiven, a run of them is a slow device
 L.auto = !QS.has('q'); L.settle = () => { acc = cnt = was = 0; skip = 60; };   // after a rebuild (turning the phone, a restored context) start counting afresh
L.pace = ms => {
  if (!L.ok || !L.on || !L.auto || document.hidden || ms <= 0) return; if (ms <= 120) long = 0; else if (++long <= 4) return; if (skip > 0) { skip--; return; } acc += ms; if (++cnt < 90 && acc < 6000) return; const avg = acc / cnt; acc = cnt = 0;
  if (was) { if (avg > was * 0.92) { was = 0; if (avg > 40) { L.on = false; L.why = 'too slow'; L.show(false); return; } L.q = 1; L.auto = false; return; } was = 0; }
  if (avg <= 18.5) return; if (L.q > 0.56) { was = avg; L.q = Math.max(0.55, L.q - 0.15); skip = 20; } else if (avg > 28) { L.on = false; L.why = 'too slow'; L.show(false); }
};
L.world = world; L.overlay = overlay; L.tex = () => tex; L.lookSet = o => { Object.assign(LOOK, o); parseLook(); };
return L;
})();

frame = function (now) {   // the game's loop, with only the drawing swapped
  const gap = now - last, dt = Math.min(0.033, gap / 1000); last = now;
  if (G.mode === 'play') update(dt); else { G.clock += dt; for (const m of G.monsters) m.anim += dt; }
  LIGHT.pace(gap); LIGHT.draw(); requestAnimationFrame(frame);
};
LIGHT.start();
