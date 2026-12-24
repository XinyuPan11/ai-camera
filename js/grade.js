// 成片渲染，在显卡上完成。顺序：磨皮（留毛孔）→ 逐处修正（refine.js 算好的图）→ 眼睛牙齿 → 校正 → 背景 → 脸型 → 影调 → 柔光颗粒。
import { bake, byId } from './looks.js';
import { correction, RANGE } from './refine.js';
const N = 33, HEAD = `#version 300 es
precision highp float;precision highp sampler3D;in vec2 v;out vec4 o;
float L(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
vec2 cc(vec3 c){float y=L(c);return vec2(c.b-y,c.r-y);}
`;
const VS = `#version 300 es
in vec2 a;out vec2 v;uniform float flip;void main(){v=a*.5+.5;if(flip>.5)v.y=1.-v.y;gl_Position=vec4(a,0.,1.);}`;
const COPY = HEAD + `uniform sampler2D img;void main(){o=texture(img,v);}`;
// 保边模糊：只抹平色块，不跨过五官边缘
const SMOOTH = HEAD + `uniform sampler2D img;uniform vec2 step1;uniform float radius;
void main(){vec3 c=texture(img,v).rgb,s=c;float w=1.;for(int i=1;i<=9;i++){float f=float(i)/9.*radius,g=exp(-f*f/(radius*radius)*2.2);for(int j=0;j<2;j++){vec3 q=texture(img,v+step1*f*(j==0?1.:-1.)).rgb;vec3 d=q-c;float k=g*exp(-dot(d,d)*70.);s+=q*k;w+=k;}}o=vec4(s/w,1.);}`;
const CLEAN = HEAD + `uniform sampler2D img,down,even,mask,face,corr;uniform vec4 rect,head;uniform vec3 wb,tone;uniform vec2 tint;uniform float hasMask,hasFace,gain,lift,bgdim,kSkin,kEye,kTeeth,black,con,hot,mute;
void main(){
  vec3 c=texture(img,v).rgb,raw=c;float person=hasMask>.5?smoothstep(.2,.8,texture(mask,v).r):1.;
  if(hasFace>.5){
    vec2 q=(v-rect.xy)/rect.zw;bool inb=all(greaterThan(q,vec2(0.)))&&all(lessThan(q,vec2(1.)));vec4 f=inb?texture(face,q):vec4(0.);
    vec3 dn=texture(down,v).rgb;vec2 d=cc(dn)-cc(tone)*mix(.75,1.,smoothstep(.1,.7,L(dn)));float sim=exp(-dot(d,d)/.009)*smoothstep(.06,.2,L(dn));
    float near=inb?smoothstep(0.,.12,min(min(q.x,1.-q.x),min(q.y,1.-q.y))):0.;
    float body=hasMask>.5?person*sim*.55*(1.-near*.85):0.,skin=max(f.r*mix(.35,1.,sim),body);{vec2 e=cc(dn)-cc(tone)*clamp(L(dn)/max(L(tone),.1),.3,1.2);float n=exp(-dot(e,e)/.016)*smoothstep(.05,.2,L(dn))*(hasMask>.5?person:near)*(1.-max(f.b,f.a))*clamp(L(dn)/max(L(tone),.1),.25,1.25);c+=vec3(tint.y,-(.2126*tint.y+.0722*tint.x)/.7152,tint.x)*n;}   // 校色只看颜色像不像皮肤，脸、耳朵、脖子、手一起校，不留接缝
    c-=(dn-texture(even,v).rgb)*skin*kSkin*.82;                                    // 去掉斑驳，细纹理原样留着
    float y=L(c);vec2 t=cc(tone)*clamp(y/max(L(tone),.05),.5,1.25);c=mix(c,vec3(t.y+y,y-(.2126*t.y+.0722*t.x)/.7152,t.x+y),skin*kSkin*.22); // 肤色统一一点
    if(inb)c+=(texture(corr,q).rgb-.5)*${RANGE.toFixed(2)}*mix(1.,smoothstep(.1,.5,texture(mask,v).r),hasMask);                      // 痘印、油光、眼下、光影，只在有问题的地方动
    {float w=smoothstep(.86,.985,min(c.g,c.b+.06));if(w>0.){vec3 b=textureLod(img,v,5.).rgb;vec2 e=cc(b)-cc(tone)*clamp(L(b)/max(L(tone),.1),.3,1.2);w*=exp(-dot(e,e)/.012)*(hasMask>.5?person:near)*(1.-max(f.b,f.a));c=mix(c,vec3(1.,.945,.885),w*.75);}}   // 皮肤上过曝成纯白的地方补一点暖色，不留死白
    if(f.g>0.)c+=clamp(c-textureLod(img,v,1.6).rgb,-.1,.1)*f.g*kEye*.9;               // 睫毛、眉毛、唇纹更清楚
    if(f.b>0.){float e=f.b*kEye;vec3 m=textureLod(img,v,3.).rgb;c+=(c-m)*e*.3;y=L(c);c=mix(c,y*vec3(1.012,1.,.98),min(1.,e*1.6)*smoothstep(.28,.5,y)*(1.-smoothstep(.25,.5,abs(c.r-c.b))));c*=1.+e*.22*smoothstep(.12,.5,y);}
    if(f.a>0.){y=L(c);float e=f.a*kTeeth*smoothstep(.3,.5,y);c=mix(c,y*vec3(1.025,1.,.955),e*.8);c*=1.+e*.07;}
  }
  float wide=1.;if(hasMask>.5){wide=person;for(int i=0;i<20;i++){float a=float(i)*2.39996,r=.055*sqrt((float(i)+.5)/20.);wide+=texture(mask,v+vec2(cos(a),sin(a))*r).r;}wide=smoothstep(.0,.75,wide/21.);wide=max(wide,person);}   // 背景的处理从人身边慢慢过渡开，看不出抠图的边
  vec3 x=pow(max(c,0.),vec3(2.2))*wb*gain;
  vec2 d=(v-head.xy)/max(head.zw,vec2(1e-4));float glow=head.z>0.?exp(-dot(d,d)*.55)*(hasMask>.5?person:.6):0.;
  x*=exp2(lift*(glow*.75+.25*person));if(hasMask>.5)x*=exp2(-bgdim*(1.-wide));
  x=max(x-black,0.)/(1.-black);
  if(hasMask>.5){float bg=1.-wide,y=L(x);x*=1.-bg*hot*.3*smoothstep(.35,.9,y)*(1.-.75*smoothstep(.85,1.,y));x=mix(x,vec3(L(x)),bg*mute*.22);}
  float y=L(x);x*=1.+con*(smoothstep(.0,.45,y)-.62)*.42;y=L(x);x/=1.+max(0.,y-.7)*(hasMask>.5?mix(.1,.55,person):.35);                      // 皮肤的亮部软着陆；背景的白留着，才有通透感
  o=vec4(pow(clamp(x,0.,1.),vec3(1./2.2)),1.);
}`;
const FINAL = HEAD + `uniform sampler2D img,clean,mask;uniform sampler3D lut;uniform vec4 crop;uniform vec2 size;uniform vec3 pull[6],eye[2];uniform vec2 move[6];uniform vec4 legs;
uniform float raw,k,glow,grain,halo,vig,crisp,kShape,asp,hasMask,seed;
float rnd(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float gr(vec2 p){return rnd(p)+rnd(p+17.)-1.;}
vec2 warp(vec2 u){vec2 a=vec2(asp,1.);
  if(legs.z>0.&&u.y>legs.x){float t=max(0.,u.y-legs.x);u.y=legs.x+t/(1.+legs.z*smoothstep(0.,.12,t));}
  if(kShape>0.){for(int i=0;i<2;i++){vec2 d=(u-eye[i].xy)*a;float r=eye[i].z,q=length(d);if(r>0.&&q<r){float t=1.-q*q/(r*r);u-=d/a*move[i+4].x*0.;u=eye[i].xy+d/a*(1.-kShape*EYE*t*t);}}
    for(int i=0;i<6;i++){vec2 d=(u-pull[i].xy)*a;float r=pull[i].z,q=dot(d,d);if(r>0.&&q<r*r){vec2 m=move[i]*kShape;float t=(r*r-q)/(r*r-q+dot(m,m));u-=t*t*(1.-q/(r*r))*m/a;}}}
  return u;}
void main(){
  vec2 u=crop.xy+v*crop.zw;if(raw>.5){o=vec4(texture(img,u).rgb,1.);return;}
  u=warp(u);vec3 c=texture(clean,u).rgb;float m=hasMask>.5?texture(mask,u).r:1.;
  c+=clamp(c-textureLod(clean,u,2.2).rgb,-.12,.12)*crisp*mix(.3,1.,smoothstep(.3,.9,m));         // 中等尺度的清晰度，主要给人，背景不跟着变锐
  vec3 g=texture(lut,clamp(c,0.,1.)*${(N - 1).toFixed(1)}/${N.toFixed(1)}+.5/${N.toFixed(1)}).rgb;
  if(halo>0.){vec3 b=textureLod(clean,u,4.5).rgb*.55+textureLod(clean,u,6.).rgb*.45;float t=smoothstep(.6,1.,L(b))*halo;g=1.-(1.-g)*(1.-vec3(.95,.40,.16)*t*(1.-smoothstep(.75,1.,L(c))*.8));}
  if(glow>0.){vec3 b=textureLod(clean,u,4.).rgb*.5+textureLod(clean,u,5.5).rgb*.5;g=1.-(1.-g)*(1.-b*b*glow*.42);}
  vec2 e=(v-.5)*vec2(min(1.,size.x/size.y),min(1.,size.y/size.x));g*=1.-vig*smoothstep(.22,.72,length(e))*mix(1.,.45,m*hasMask);
  if(grain>0.){float s=max(1.,max(size.x,size.y)/1500.);vec2 p=v*size/s;float n=(gr(floor(p))*.6+gr(floor(p*.5)+91.)*.55),y=L(g);g+=n*grain*(.35+1.3*y*(1.-y)*2.);}
  o=vec4(clamp(mix(c,g,k),0.,1.),1.);
}`.replace('EYE', 'eyeK').replace('uniform float raw', 'uniform float eyeK,raw').replace('u-=d/a*move[i+4].x*0.;', '');

// 风景、美食、物件的修图：去雾 → 白平衡和曝光 → 大块明暗（提暗收亮）→ 质感 → 天空 → 突出主体 → 最后才动颜色
const SCENE = HEAD + `uniform sampler2D img,aux,zone;uniform vec3 wb,boost;uniform vec2 px;uniform float ev,shadow,high,haze,sky,clear,vivid,calm,focus,noise,air,line,keep;
vec3 sat(vec3 c,float a){float y=L(c);return y+(c-y)*a;}
void main(){
  vec3 c=texture(img,v).rgb,raw=c;vec4 A=texture(aux,v);vec3 Z=texture(zone,v).rgb;
  if(noise>0.){vec3 s=c;float w=1.;for(int i=0;i<16;i++){float a=float(i)*2.39996,r=.8+3.4*sqrt(float(i)/16.);vec3 q=texture(img,v+vec2(cos(a),sin(a))*r*px).rgb,d=q-c;float k=exp(-dot(d,d)/(.0012+.02*noise*noise));s+=q*k;w+=k;}s/=w;float y=mix(L(c),L(s),noise*.85);vec3 h=mix(s,textureLod(img,v,2.5).rgb,.35*noise);c=y+(h-L(h));}
  float y0=max(L(c),.004),base=clamp(A.x*y0+A.y,.004,1.);
  if(haze>0.){float t=1.-haze*.85*min(A.z/air,1.)*(1.-Z.g*.8);vec3 q=(c-air)/max(t,.25)+air;float n=max(L(q),.0),o=max(L(c),.004);c=max(q,0.);base*=clamp(n/o,.2,1.2);}
  vec3 x=pow(max(c,0.),vec3(2.2))*wb;float g0=L(x);x*=exp2(ev);{float m=max(x.r,max(x.g,x.b));if(ev>0.)x/=1.+max(0.,m-.6)*.55*ev;}   // 提亮时亮部软着陆，不冲成白
  vec3 q=pow(x,vec3(1./2.2));float y1=max(L(q),.004);base=clamp(base*y1/max(L(c),.004),.004,1.4);c=q;
  float lo=1.-smoothstep(.02,.5,base),hi=smoothstep(.55,1.,base),b=base*(1.+shadow*1.75*lo*smoothstep(-.03,.08,base))-high*.17*hi*base*(1.-.9*smoothstep(.93,.99,min(raw.r,min(raw.g,raw.b))));
  float d=clamp(y1/base,.25,4.),mid=1.-.55*smoothstep(.75,1.,base);d=pow(d,1.+clear*.85*mid*(1.-Z.g*.85)*(1.-.6*(1.-smoothstep(.0,.14,base))));
  float y2=b*d,up=y2/y1;c*=up;if(up>1.15)c=sat(c,1./pow(up/1.15,.55));
  {float lift=L(c)/y0;c=sat(c,1.-.55*smoothstep(1.4,3.2,lift)*(1.-smoothstep(.07,.24,y0)));}   // 本来很黑的地方提起来，里面的杂色（多半发紫发蓝）不跟着放大
  if(clear>0.){float t=(smoothstep(0.,1.,clamp(y2,0.,1.))-y2)*clear*.42;c*=max(0.,(y2+t)/max(y2,.004));}   // 轻轻拉开明暗
  if(sky>0.&&Z.g>0.){float t=Z.g*sky,h=1.-smoothstep(0.,1.,v.y/max(line,.05));c*=1.-t*(.06+.22*h)*(1.-.8*smoothstep(.9,.98,min(raw.r,min(raw.g,raw.b))))*(1.-.5*smoothstep(.92,1.,y2));float bl=smoothstep(.0,.10,c.b-c.r);c=mix(c,sat(c,1.22),t*bl);}
  if(focus>0.){c*=1.+focus*(.17*Z.r*(1.-smoothstep(.7,.98,L(c)))-.26*(1.-Z.b)*(1.-.85*smoothstep(.86,.98,min(raw.r,min(raw.g,raw.b)))));}
  {float mx=max(c.r,max(c.g,c.b)),mn=min(c.r,min(c.g,c.b)),s=mx>.02?(mx-mn)/mx:0.;float w=smoothstep(.0,.12,c.r-c.b)*step(c.g*.85,c.r),gr=smoothstep(0.,.08,c.g-max(c.r,c.b)*.98),bl=smoothstep(0.,.08,c.b-c.r);
   float a=1.+vivid*.75*(1.-s)*smoothstep(.02,.12,s)+(boost.x*w+boost.y*gr+boost.z*bl)*.3*(1.-s);a*=1.-calm*.2*smoothstep(.6,1.,s)*smoothstep(.75,1.,mx);c=sat(c,a);if(calm>0.)c*=1.-calm*.08*smoothstep(.6,1.,s)*smoothstep(.5,1.,mx);}
  c=mix(c,raw,keep*Z.r);o=vec4(clamp(c,0.,1.),1.);
}`;
// 把仰拍的画面摆正：相当于把手机转回水平再看一次
const WARP = HEAD + `uniform sampler2D img;uniform vec4 cam;uniform vec4 fit;void main(){vec2 p=(fit.xy+v*fit.zw-.5)*vec2(cam.w,1.);float r=cam.z;p=mat2(cos(r),-sin(r),sin(r),cos(r))*p;float f=cam.x,t=cam.y;vec3 d=vec3(p.x,-p.y,f);d=vec3(d.x,d.y*cos(t)-d.z*sin(t),d.y*sin(t)+d.z*cos(t));o=texture(img,vec2(d.x,-d.y)/d.z*f/vec2(cam.w,1.)+.5);}`;

const FULL = { x: 0, y: 0, w: 1, h: 1 };
// 摆正后还能放下多大的画面。返回输出画面里的取景框
export function upright(aspect, vfov, pitch, roll) {
  const f = .5 / Math.tan(vfov * Math.PI / 360), t = pitch * Math.PI / 180, r = roll * Math.PI / 180, inside = (x, y) => { x = (x - .5) * aspect; y -= .5; [x, y] = [Math.cos(r) * x + Math.sin(r) * y, -Math.sin(r) * x + Math.cos(r) * y]; const a = -y * Math.cos(t) - f * Math.sin(t), z = -y * Math.sin(t) + f * Math.cos(t); if (z <= .05) return false; const u = x / z * f / aspect + .5, q = -a / z * f + .5; return u >= 0 && u <= 1 && q >= 0 && q <= 1; };
  // 画面中心移到原来中心对着的地方附近，再找最大的一块
  let best = null; const cy0 = .5 + Math.tan(-t) * f; for (let k = -.2; k <= .2001; k += .04) for (const cx of [.5, .47, .53]) { const cy = cy0 + k; let lo = 0, hi = 1.4; for (let i = 0; i < 12; i++) { const s = (lo + hi) / 2, h = s / 2; if ([[cx - h, cy - h], [cx + h, cy - h], [cx - h, cy + h], [cx + h, cy + h]].every(q => inside(...q))) lo = s; else hi = s; } if (!best || lo > best.w + 1e-3) best = { x: cx - lo / 2, y: cy - lo / 2, w: lo, h: lo }; } return best;
}
export class Grader {
  constructor() {
    const cv = this.canvas = document.createElement('canvas'), gl = this.gl = cv.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false, alpha: false });
    if (!gl) throw new Error('这个浏览器不支持调色所需的 WebGL2');
    const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const vs = sh(gl.VERTEX_SHADER, VS); this.prog = {};
    for (const [n, f] of Object.entries({ copy: COPY, smooth: SMOOTH, clean: CLEAN, final: FINAL, scene: SCENE, warp: WARP })) { const p = gl.createProgram(); gl.attachShader(p, vs); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, f)); gl.bindAttribLocation(p, 0, 'a'); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); this.prog[n] = { p, loc: {} }; }
    this.tex = {}; this.fbo = gl.createFramebuffer(); this.luts = {}; this.no = 0;
  }
  #tex(n) { const gl = this.gl; if (!this.tex[n]) { const t = this.tex[n] = { t: gl.createTexture() }; gl.bindTexture(gl.TEXTURE_2D, t.t); for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v); } else gl.bindTexture(gl.TEXTURE_2D, this.tex[n].t); return this.tex[n]; }
  #size(n, w, h) { const gl = this.gl, t = this.#tex(n); if (t.w !== w || t.h !== h) { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); t.w = w; t.h = h; } return t; }
  #data(n, m, one) { const gl = this.gl; gl.activeTexture(gl.TEXTURE0); this.#tex(n); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); const q = m ?? { width: 1, height: 1, data: new Uint8Array(4) }; gl.texImage2D(gl.TEXTURE_2D, 0, one ? gl.R8 : gl.RGBA8, q.width, q.height, 0, one ? gl.RED : gl.RGBA, gl.UNSIGNED_BYTE, q.data); this.tex[n].w = 0; }
  #float(n, m) { const gl = this.gl; gl.activeTexture(gl.TEXTURE0); this.#tex(n); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, m.width, m.height, 0, gl.RGBA, gl.FLOAT, m.data); this.tex[n].w = 0; }
  // 摆正竖线，返回新画布
  upright(source, vfov, pitch, roll) {
    const gl = this.gl, a = source.width / source.height, q = upright(a, vfov, pitch, roll); if (!q || q.w < .72) return null; const w = Math.round(source.width * Math.min(1, q.w)), h = Math.round(source.height * Math.min(1, q.h)), cv = this.canvas; this.done = null; this.w = 0;
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.activeTexture(gl.TEXTURE0); this.#tex('img'); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source); this.tex.img.w = 0; this.#mips('img'); cv.width = w; cv.height = h;
    this.#run('warp', ['img'], { cam: [.5 / Math.tan(vfov * Math.PI / 360), pitch * Math.PI / 180, roll * Math.PI / 180, a], fit: [q.x, q.y, q.w, q.h] }, null, w, h); const o = document.createElement('canvas'); o.width = w; o.height = h; o.getContext('2d').drawImage(cv, 0, 0); return o;
  }
  #mips(n) { const gl = this.gl; gl.activeTexture(gl.TEXTURE0); this.#tex(n); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.generateMipmap(gl.TEXTURE_2D); }
  // 跑一遍着色器。to 为 null 时画到画布
  #run(name, texs, set, to, w, h) {
    const gl = this.gl, { p, loc } = this.prog[name], u = n => (loc[n] ??= gl.getUniformLocation(p, n)); gl.useProgram(p); if (to) { gl.activeTexture(gl.TEXTURE0); this.#size(to, w, h); }
    let i = 0; for (const n of texs) { gl.activeTexture(gl.TEXTURE0 + i); const [as, id] = Array.isArray(n) ? n : [n, n]; if (as === 'lut') gl.bindTexture(gl.TEXTURE_3D, this.#lut(id)); else this.#tex(id); gl.uniform1i(u(as), i++); }
    for (const [k, v] of Object.entries(set)) { if (typeof v === 'number') gl.uniform1f(u(k), v); else if (v.v3) gl.uniform3fv(u(k), v.v3); else if (v.v2) gl.uniform2fv(u(k), v.v2); else gl[`uniform${v.length}fv`](u(k), v); }
    gl.uniform1f(u('flip'), to ? 0 : 1); gl.bindFramebuffer(gl.FRAMEBUFFER, to ? this.fbo : null); if (to) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex[to].t, 0); gl.viewport(0, 0, w, h); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  #lut(id) { const gl = this.gl; if (this.luts[id]) return this.luts[id]; const t = this.luts[id] = gl.createTexture(); gl.bindTexture(gl.TEXTURE_3D, t);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, k, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, N, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, bake(byId(id), N)); return t; }
  // x: {mask 人像蒙版, face 面部图, tone 肤色, head, fix 校正, legs:{y} 可以拉长的起点}
  load(source, x) {
    const gl = this.gl; gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.activeTexture(gl.TEXTURE0); this.#tex('img'); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source); this.tex.img.w = 0; this.#mips('img');
    this.#data('mask', x.mask, true); this.#data('face', x.face); Object.assign(this, { w: source.width, h: source.height, x });
    if (x.scene) { this.#float('aux', x.scene.plates.aux); this.#data('zone', x.scene.plates.zone); }
    if (x.face) { const s = Math.min(1, 380 / (x.face.tall * source.height)), w = Math.round(source.width * s), h = Math.round(source.height * s), r = Math.max(3, x.face.tall * h * .045); this.#run('copy', ['img'], {}, 'down', w, h); this.#run('smooth', [['img', 'down']], { step1: [1 / w, 0], radius: r }, 'even1', w, h); this.#run('smooth', [['img', 'even1']], { step1: [0, 1 / h], radius: r }, 'even', w, h); }
    else for (const n of ['down', 'even']) this.#data(n, null);
    this.done = null;
  }
  // k：每项修图的力度 0..1，由 plan.js 按这张照片算出来
  retouch(k) {
    const { x, w, h } = this, key = JSON.stringify(k); this.k = k; if (this.done === key) return; this.done = key; const f = x.fix, hd = x.head, t = x.way, sc = x.scene;
    // 人景：先修身后的景，人留着不动，再走人像那一套
    if (sc) { const q = sc.plan, z = x.solo ? k : q.k, on = x.solo ? 1 : k.scene ?? 0, m = n => (z[n] ?? 0) * on, u = m('wb'); this.#run('scene', ['img', 'aux', 'zone'], { wb: x.solo ? q.wb.map(v => 1 + (v - 1) * u) : [1, 1, 1], boost: [q.boost.warm, q.boost.green, q.boost.blue].map(v => v * on * (x.solo ? Math.min(1, (z.vivid ?? 0) * 3) : 1)), px: { v2: [1 / w, 1 / h] }, ev: x.solo ? Math.sign(q.ev) * m('expo') * 1.15 : 0, shadow: m('shadow'), high: m('high'), haze: m('haze'), sky: m('sky'), clear: m('clear'), vivid: m('vivid'), calm: m('calm'), focus: x.solo ? m('focus') : 0, noise: x.solo ? m('noise') : 0, air: sc.plates.air, line: sc.plates.line, keep: x.solo ? 0 : q.keep ?? 1 }, x.solo ? 'clean' : 'stage', w, h); if (x.solo) { this.#mips('clean'); return; } this.#mips('stage'); }
    this.#data('corr', x.diag ? correction(x.diag, { ...k, fill: k.light / .6 * t.fill, contour: k.light / .6 * t.contour }) : null); const on = x.face && x.diag, z = k.light / .6;
    this.#run('clean', [sc ? ['img', 'stage'] : 'img', 'down', 'even', 'mask', 'face', 'corr'], { rect: x.face ? [x.face.rect.x, x.face.rect.y, x.face.rect.w, x.face.rect.h] : [0, 0, 1, 1], head: hd ? [hd.x, hd.y, hd.rx, hd.ry] : [0, 0, 0, 0], wb: f.wb, tint: x.tint ?? [0, 0], tone: x.tone ?? [.8, .6, .5], hasMask: x.mask ? 1 : 0, hasFace: on ? 1 : 0, gain: f.gain, lift: f.lift * z * t.lift, bgdim: x.mask ? Math.min(.2, f.dim * z * t.dim) : 0, kSkin: k.skin, kEye: k.eye, kTeeth: k.teeth, black: (t.black * Math.min(1, z)) ** 2.2, con: t.con * z, hot: k.bg, mute: k.bg * (t.mute ?? .6) }, 'clean', w, h); this.#mips('clean');
  }
  // look 为 null 时输出原片。max 限制输出长边，做缩略图用
  draw(look, strength, crop = FULL, max = Infinity, raw = false) {
    const { x, k } = this, L = byId(look), W = crop.w * this.w, H = crop.h * this.h, s = Math.min(1, max / Math.max(W, H)), cv = this.canvas, w = Math.max(1, Math.round(W * s)), h = Math.max(1, Math.round(H * s)); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const f = x.face, on = f && k.shape > 0, z = n => Array(n).fill(0);
    this.#run('final', ['img', 'clean', 'mask', ['lut', look ?? 'cover']], { crop: [crop.x, crop.y, crop.w, crop.h], size: [W, H], raw: raw ? 1 : 0, k: look ? strength : 0, grain: max < 400 || !L ? 0 : L.grain, halo: L?.halo ?? 0, vig: (L?.vig ?? 0) * (x.way.vig ?? 1), crisp: max < 400 ? 0 : (L?.crisp ?? .15) * ((x.solo ? k.clear > 0 : k.light > 0) ? x.way.crisp : 1), glow: raw || !(x.solo ? k.clear : k.light) ? 0 : x.way.glow, hasMask: x.mask ? 1 : 0, asp: this.w / this.h, kShape: on ? k.shape : 0, eyeK: on ? (f.eye[0].s + f.eye[1].s) / 2 : 0,
      pull: { v3: on ? f.pull.flatMap(p => [p.x, p.y, p.r]) : z(18) }, move: { v2: on ? f.pull.flatMap(p => [p.dx, p.dy]) : z(12) }, eye: { v3: on ? f.eye.flatMap(p => [p.x, p.y, p.r]) : z(6) }, legs: [x.legs ?? 1, 0, x.legs ? k.legs * .09 : 0, 0] }, null, w, h);
    return cv;
  }
}
