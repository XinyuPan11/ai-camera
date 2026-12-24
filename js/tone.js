// 风景、美食、物件等的诊断和修法。和人像一样：先量这张照片哪里不对，再定每一项修多少，并说清楚看到了什么。纯函数。
import { KINDS } from './kinds.js';
import { dull } from './scenery.js';
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), ramp = (x, a, b) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }, pct = v => Math.round(v * 100);
const luma = (r, g, b) => .2126 * r + .7152 * g + .0722 * b;

// img：中等大小的像素（长边约 384）；sub、sky：主体和天空
export function probe(img, sub, sky, person = null, lamp = false) {
  const { data: d, width: w, height: h } = img, n = w * h, hist = new Uint32Array(256), at = (m, x, y) => (m ? m.data[Math.min(m.height - 1, (y + .5) / h * m.height | 0) * m.width + Math.min(m.width - 1, (x + .5) / w * m.width | 0)] / 255 : 0), dark = new Uint8Array(n), Sh = new Uint32Array(256);
  let clip = 0, crush = 0, sat = 0, rich = 0, sl = 0, sn = 0, bl = 0, bn = 0, green = 0, blue = 0, warm = 0, clipped = 0; const Hg = new Uint32Array(256); let gn = 0; const grey = [0, 0, 0, 0], white = [0, 0, 0, 0], L = new Float32Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b), s = mx ? (mx - mn) / mx : 0, l = luma(r, g, b); L[i] = l; dark[i] = mn; if (person && at(person, x, y) > .3) continue;
    hist[l | 0]++; if (!(at(sky?.mask, x, y) > .5)) { Hg[l | 0]++; gn++; } clip += mn > 247; crush += l < 14; sat += s; rich += s > .82 && mx > 150; if (at(sub?.mask, x, y) > .5) { sl += l; sn++; Sh[l | 0]++; clipped += mx > 251 && s > .35; } else { bl += l; bn++; }
    if (s > .2 && mx > 45) { const hue = mx === r ? ((g - b) / (mx - mn)) * 60 : mx === g ? 120 + (b - r) / (mx - mn) * 60 : 240 + (r - g) / (mx - mn) * 60; if (hue > 65 && hue < 165) green++; else if (hue > 170 && hue < 260) blue++; else if (hue < 60 || hue > 335) warm++; }
    if (l > 45 && l < 244 && s < .24 && !(at(sky?.mask, x, y) > .5)) { grey[0] += r; grey[1] += g; grey[2] += b; grey[3]++; } }
  const N = hist.reduce((a, b) => a + b, 0) || 1, qt = (H, T, q) => { let s = 0; for (let i = 0; i < 256; i++) if ((s += H[i]) >= q * T) return i / 255; return 1; }, p = q => qt(hist, N, q), p80 = p(.8) * 255;
  for (let i = 0; i < n; i++) { const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2], mx = Math.max(r, g, b); if (L[i] >= p80 && mx < 252 && (mx - Math.min(r, g, b)) / mx < (lamp ? .58 : .42) && !(at(sky?.mask, i % w, i / w | 0) > .5)) { white[0] += r; white[1] += g; white[2] += b; white[3]++; } }
  // 朦胧：每一小块里总该有点深色，没有就是蒙了一层灰
  let vs = 0, vn = 0; const q = 6; for (let y = 0; y + q <= h; y += q) for (let x = 0; x + q <= w; x += q) { if (at(sky?.mask, x + 3, y + 3) > .3 || at(person, x + 3, y + 3) > .3) continue; let m = 255; for (let j = 0; j < q; j++) for (let k = 0; k < q; k++) m = Math.min(m, dark[(y + j) * w + x + k]); vs += m; vn++; }
  return { p1: p(.01), p5: p(.05), p50: gn > N * .08 ? qt(Hg, gn, .5) : p(.5), p95: p(.95), p99: p(.99), clip: clip / N, crush: crush / N, contrast: p(.95) - p(.05), sat: sat / N, rich: rich / N, green: green / N, blue: blue / N, warm: warm / N, neutral: grey[3] / N, grey: grey[3] ? grey.slice(0, 3).map(v => v / grey[3]) : null, white: white[3] > N * .045 && (lamp || warm < N * .85) ? white.slice(0, 3).map(v => v / white[3]) : null,
    veil: vn ? vs / vn / 255 : 0, sub: sn > n * .004 ? { L: sl / sn / 255, around: bn ? bl / bn / 255 : .5, lo: qt(Sh, sn, .25), hi: qt(Sh, sn, .95), clipped: clipped / sn } : null };
}
// 噪点：在原图里取几小块最平的地方，看相邻像素差多少。px：原图像素块（RGBA）数组
export function noiseOf(blocks) {
  const v = []; for (const { data: d, width: w, height: h } of blocks) for (let y = 0; y + 8 <= h; y += 8) for (let x = 0; x + 8 <= w; x += 8) { let s = 0, m = 0; for (let j = 1; j < 7; j++) for (let k = 1; k < 7; k++) { const g = i => (d[i] + d[i + 1] * 2 + d[i + 2]) / 4, i = ((y + j) * w + x + k) * 4, c = g(i); m += c; s += Math.abs(c * 4 - g(i - 4) - g(i + 4) - g(i - w * 4) - g(i + w * 4)); } m /= 36; if (m > 20 && m < 235) v.push(s / 36); }
  if (v.length < 12) return 0; v.sort((a, b) => a - b); return v[v.length * .2 | 0] / 3.6 / 255;   // 最平的五分之一里还有起伏，就是噪点
}

// 每种情况的方向。look：更适合哪些滤镜
const WAY = {
  foodLamp: ['灯光还原', '把灯光的黄去掉大半，食物回到本来的颜色，留一点暖', { tasty: .16, true: .06 }], foodDark: ['暗调浓郁', '周围本来就暗，留着，只让食物亮起来', { tasty: .1, cinema: .14 }], food: ['新鲜诱人', '提亮、干净，把食材自己的颜色找回来', { tasty: .16, airy: .05 }],
  petDark: ['深毛见层次', '深色的毛容易糊成一团，把毛一根根分开', { true: .1, film: .1 }], petLight: ['浅毛留细节', '浅色的毛容易白成一片，把亮部收住', { film: .12, airy: .06 }], pet: ['毛发自然', '让它比四周亮一点，毛更清楚，颜色不改', { film: .14, true: .06 }],
  flowerRich: ['浓色留层次', '颜色已经很艳，收住溢出的部分，纹路才看得见', { film: .1, true: .12 }], flower: ['清透花色', '提亮，颜色轻轻加一点，不抢走花本身的样子', { airy: .16, film: .06 }],
  thingLamp: ['还原本色', '去掉灯光的颜色，白的变白，东西是什么颜色就是什么颜色', { true: .18 }], thing: ['干净质感', '四周安静，东西本身清楚、立体', { true: .16, frost: .04 }],
  artFlat: ['画作还原', '画是什么颜色就是什么颜色，只摆正、去掉灯光的色偏', { true: .26 }], artDark: ['射灯聚光', '展厅暗、灯打在展品上，把这种聚光感留住，亮的地方不过曝', { true: .12, cinema: .12 }], art: ['展品清晰', '展品清楚、立体，四周的展柜和灯退到后面', { true: .16 }],
  car: ['硬朗线条', '加强明暗和边缘，金属和漆面更有质感', { cinema: .1, vista: .1 }],
  blue: ['晴空通透', '蓝天压深一点，远处的灰扫掉，颜色干净', { vista: .2 }], grey: ['阴天沉静', '阴天没有强光，靠层次而不是颜色，不硬做成晴天', { frost: .16, film: .05 }], fog: ['薄雾留白', '雾是这张的味道，只清掉近处的灰，远处留着', { frost: .16, airy: .1 }],
  sunset: ['晚霞金辉', '保留暖色，压住最亮的一块，让云的层次出来', { gold: .2 }], plain: ['层次分明', '亮部收一点、暗部放一点，远近分开', { vista: .12, film: .05 }], back: ['逆光见景', '天太亮、地太暗，把两头往中间拉', { vista: .1, film: .06 }],
  roomLamp: ['灯光温馨', '去掉过头的黄，留住屋里的暖', { film: .12, true: .06 }], room: ['明亮通透', '像窗户再大一点，屋里亮起来，窗外不刺眼', { true: .12, airy: .1 }],
  text: ['白底黑字', '纸变白、字变黑，不加滤镜', {}], night: ['灯火夜色', '灯光不过曝，天空沉下去，暗处只提一点，免得全是噪点', { night: .22, cinema: .08 }],
};
// 看这张属于哪种情况
function choose(id, d, sky, light, flat) {
  const cast = d.white ? d.white[0] / Math.max(d.white[2], 1) : 1, lamp = cast > 1.22 && (light.sunset ?? 0) < .5, s = d.sub;
  if (id === 'exhibit') return flat ? 'artFlat' : s && s.around < .3 ? 'artDark' : 'art'; if (id === 'text' || id === 'night' || id === 'car') return id; if (id === 'food') return lamp ? 'foodLamp' : d.p50 < .27 && (!s || s.around < .3) ? 'foodDark' : 'food';
  if (id === 'pet') return s && s.L < .26 ? 'petDark' : s && s.L > .66 ? 'petLight' : 'pet'; if (id === 'flower') return d.rich > .1 || (s && s.clipped > .08) ? 'flowerRich' : 'flower'; if (id === 'thing') return lamp ? 'thingLamp' : 'thing'; if (id === 'room') return lamp ? 'roomLamp' : 'room';
  if ((light.sunset ?? 0) > .5 && d.warm > .18) return 'sunset'; if (d.veil > .3 && d.contrast < .55 && (light.overcast ?? 0) > .4) return 'fog'; if (sky && sky.L > .62 && d.p5 < .08 && d.p50 < .3) return 'back'; if (sky && sky.blue > .45 && sky.sat > .17) return 'blue'; return sky && sky.sat < .16 ? 'grey' : 'plain';
}
// 白平衡：按画面里该是白、灰的东西算出偏了多少
function balance(d, id) {
  const src = ['food', 'thing', 'room', 'text', 'exhibit'].includes(id) && d.white ? d.white : d.neutral > .1 ? d.grey : null; if (!src) return { wb: [1, 1, 1], off: 0, see: null };
  const m = src[1], f = v => clamp((m / Math.max(v, 1)) ** 2.2, .62, 1.75), wb = [f(src[0]), 1, f(src[2])], off = Math.max(Math.abs(src[0] / m - 1), Math.abs(src[2] / m - 1)), a = src[0] - src[2], see = off < .035 ? null : a > m * .07 ? '偏黄' : a < -m * .06 ? '偏蓝' : src[1] > (src[0] + src[2]) / 2 ? '偏绿' : '偏紫'; return { wb, off, see };
}
// 返回 {way, name, goal, k 每项力度, notes, look, wb, ev, tone}
export function treat(kind, d, { sky = null, light = {}, noise = 0, tilt = 0 } = {}) {
  const id = kind.id, K = KINDS[id], way = choose(id, d, sky, light, kind.flat), [name, goal, look] = WAY[way], notes = [], say = (i, w, see, does) => notes.push({ id: i, w, see, do: does }), sunset = light.sunset ?? 0, s = d.sub, solo = K.solo && s, outside = ['land', 'building', 'street', 'car'].includes(id), fog = way === 'fog', what = { food: '食物', flower: '花', thing: '东西', exhibit: kind.flat ? '画' : '展品', pet: '它', car: '车' }[id] ?? '主体';
  const k = { wb: 0, expo: 0, shadow: 0, high: 0, haze: 0, sky: 0, clear: 0, vivid: 0, calm: 0, focus: 0, noise: 0 };
  // 颜色
  const bal = balance(d, id); k.wb = bal.see ? K.wb * ramp(bal.off, .02, .12) * (1 - sunset * .9) * (1 - .5 * (light.dark ?? 0) * (id === 'night' ? 0 : 1)) : 0; if (['food', 'room', 'pet'].includes(id) && bal.see === '偏黄') k.wb *= .85;
  if (k.wb > .12) say('wb', .4 + k.wb * .5 * ramp(bal.off, .03, .3), `${id === 'food' ? '本该白的地方' : '画面'}${bal.see} ${pct(bal.off)}%`, id === 'text' ? '纸的颜色拉回白色' : k.wb > .6 && !['food', 'room'].includes(id) ? '拉回本来的颜色' : '拉回大半，留一点现场的味道');
  // 亮度。有主体就看主体，没有就看整张。亮部已经满了就少加，改用提暗部
  const now = solo ? s.L * .7 + d.p50 * .3 : d.p50, dim = way === 'foodDark' ? .85 : way === 'petDark' ? .62 : way === 'petLight' ? 1.12 : way === 'back' ? .8 : way === 'artDark' ? .86 : 1; let ev = Math.log2((K.mid * dim) / Math.max(now, .04)) * (now < K.mid * dim ? .95 : .6);
  ev = clamp(ev, -.3, 1.15); const dusk = outside || id === 'car' ? (light.dark ?? 0) * ramp(.36 - d.p50, 0, .14) : 0; if (id === 'night') ev = clamp(ev, 0, .6); if (dusk > .3) ev = Math.min(ev, 1.15 - .75 * dusk); if (sunset > .5) ev = clamp(ev, -.3, .35); if (ev > 0) ev *= 1 - .6 * ramp(d.clip, .015, .12); if (ev > 0 && d.p99 > .97) ev *= .8; if (fog) ev *= .5; if (Math.abs(ev) < .09) ev = 0;   // dusk：天黑了就让它黑，剪影也是好看的
  k.expo = Math.abs(ev) / 1.15; if (k.expo > .14) say('expo', .35 + k.expo * .6, solo ? `${what === '它' ? '它身上' : what}的亮度只有 ${pct(s.L)}%`.replace('只有', ev < 0 ? '到了' : '只有') : `画面整体偏${ev > 0 ? '暗' : '亮'}`, ev > 0 ? `提亮 ${ev.toFixed(1)} 档` : `压低 ${(-ev).toFixed(1)} 档`);
  const lit = outside && sky && sky.L - d.p50 > .28 ? ramp(sky.L - d.p50, .25, .5) * .7 : 0, deep = solo ? ramp(.2 - s.lo, 0, .16) * (s.lo < .2 ? 1 : 0) : 0; k.shadow = clamp(Math.max(ramp(d.crush, .02, .25), ramp(.16 - d.p5, .06, .16) * .45, deep, lit) * (id === 'night' ? .3 : way === 'foodDark' || way === 'artDark' ? .4 : .85)); if (way === 'artDark' || way === 'foodDark') k.shadow = deep * .6; if (id === 'text') k.shadow = 0; k.shadow *= 1 - .7 * dusk;   // 黑背景是气氛，不去提它
  if (k.shadow > .28) say('shadow', .3 + k.shadow * .5, way === 'petDark' ? '深色的毛挤成一团，看不出层次' : solo && deep >= k.shadow * .6 ? `${what}暗的一面看不清` : lit > .3 ? `地面比天空暗 ${pct(sky.L - d.p50)}%` : d.crush > .03 ? `有 ${pct(d.crush)}% 的地方黑得看不见` : '暗的地方偏沉', id === 'night' ? '只提一点点，留住夜色' : '把暗处的细节提出来');
  k.high = clamp(Math.max(ramp(d.clip, .004, .08), ramp(d.p95, .88, 1) * .6, solo ? ramp(s.hi, .86, 1) * .8 : 0)) * (id === 'text' ? 0 : .9); if (k.high > .3) say('high', .25 + k.high * .45, d.clip > .01 ? `有 ${Math.max(1, pct(d.clip))}% 的地方白得没有细节` : way === 'petLight' ? '浅色的毛快要白成一片' : '亮的地方太亮', '收一收高光，找回亮部的层次');
  k.haze = (K.haze ?? (solo ? .3 : .25)) * ramp(d.veil, .12, .42) * (fog ? .4 : 1) * (solo ? ramp(d.p1, .02, .1) : 1) * (id === 'night' || id === 'text' ? .3 : 1); if (k.haze > .16) say('haze', .4 + k.haze * .5, fog ? '远处有雾' : '画面蒙着一层灰', fog ? '近处清一点，远处的雾留着' : `去掉 ${pct(k.haze)}% 的灰，${solo ? '颜色干净起来' : '远处看得清'}`);
  const glow = sky && outside ? (1 - ramp(sky.blue, .1, .35)) * (1 - ramp(sky.busy ?? 1, .006, .015)) * ramp(sky.L, .55, .75) : 0; k.high *= 1 - .6 * glow;   // 逆光的雾气、霞光：没有云可找，亮着才通透
  if (sky && outside && !dull(sky) && sky.blown < .35) { k.sky = (K.sky ?? .6) * clamp(.35 + .5 * ramp(sky.L, .45, .85) + (sky.blue > .4 ? .15 : 0)) * (.45 + .55 * ramp(sky.cover, .1, .32)) * (sky.sat < .14 ? .5 : 1) * (sky.blue > .4 ? 1 - .5 * ramp(sky.sat, .32, .55) : 1) * (sunset > .5 ? .7 : 1) * (1 - .8 * glow); if (k.sky > .3) say('sky', .3 + k.sky * .4, sky.blue > .4 ? `天空占 ${pct(sky.cover)}%，${sky.sat < .38 ? '蓝得有点淡' : '从上到下一样亮'}` : '天空太亮，云的层次不明显', sky.blue > .4 ? '从上往下压深一点，蓝色更干净' : '从上往下压一点，云显出来'); }
  // 质感。噪点多的时候少加，不然全是沙子
  k.clear = K.clear * (1 - .55 * ramp(noise, .008, .025)) * (fog ? .45 : 1) * (1 - .35 * ramp(d.contrast, .75, .95)); if (k.clear > .3 && K.solo) say('clear', .18 + k.clear * .3, { food: '近看才有食欲', pet: '毛的细节有点平', flower: '叶脉和花瓣的纹路有点平', thing: '材质不够明显', exhibit: kind.flat ? '笔触有点平' : '刻痕和材质不够明显', car: '漆面和金属有点平' }[id], '加强中等大小的明暗，不硬锐化'); else if (k.clear > .4) say('clear', .16 + k.clear * .25, d.contrast < .6 ? '远近的明暗差不多，显得平' : '细节可以更清楚', '拉开局部的明暗，层次出来');
  k.clear *= 1 - .5 * dusk; k.noise = ramp(noise, .006, .022) * .9; if (k.noise > .3) say('noise', .2 + k.noise * .35, '暗处有噪点', '磨掉颗粒，边缘保留');
  // 颜色放最后：先把灰去掉、亮度摆正，再看还缺多少
  const pale = ramp(.34 - d.sat, 0, .24); k.vivid = K.vivid * (.25 + .75 * pale) * (way === 'grey' || fog ? .5 : 1) * (way === 'flowerRich' ? 0 : 1); k.calm = clamp(ramp(d.rich, .03, .2) + (s ? ramp(s.clipped, .03, .2) : 0)) * (id === 'night' ? .5 : .9);
  if (k.vivid > .24) say('vivid', .2 + k.vivid * .5, `颜色偏淡，平均浓度 ${pct(d.sat)}%`, '淡的颜色多加，本来就浓的不动'); if (k.calm > .25) say('calm', .35 + k.calm * .4, `有 ${pct(Math.max(d.rich, s?.clipped ?? 0))}% 的颜色浓到没有层次`, '收住溢出的颜色，纹理就回来了');
  if (solo) { const gap = s.around - s.L; k.focus = (kind.flat ? .25 : K.focus) * clamp(.35 + ramp(gap, -.25, .2) * .65) * (1 - .65 * ramp(s.around, .5, .75)); if (k.focus > .3) say('focus', .25 + k.focus * .4, gap > .03 ? `四周比${what}亮 ${pct(gap)}%` : `${what}和四周亮度差不多`, `${what}提亮一点，四周轻轻压暗，不虚化`); }
  if (Math.abs(tilt) > 1.5) say('up', .85, tilt > 0 ? `仰着拍，竖线往里倒了约 ${tilt.toFixed(0)}°` : `俯着拍，竖线往外斜了约 ${(-tilt).toFixed(0)}°`, id === 'building' ? '把竖线摆直，楼不再往后仰' : '把竖线摆直');
  notes.sort((a, b) => b.w - a.w);
  return { way, name, goal, look: { ...look }, k, notes, wb: bal.wb, ev, tone: { vig: sky && outside && sky.L > .78 ? .15 : id === 'text' || kind.flat ? 0 : 1, crisp: (id === 'text' ? 1.1 : .75) * (1 - .8 * ramp(noise, .006, .02)), glow: way === 'foodLamp' || way === 'sunset' ? .12 : way === 'flower' ? .15 : 0 }, boost: { warm: (K.warm ?? 0) * (1 - ramp(d.sat, .35, .6)), green: id === 'land' || id === 'flower' || id === 'food' ? .15 : 0, blue: way === 'blue' ? .3 : 0 } };
}
// 人身后的景单独修：只动背景，人交给人像那一套
export function treatBackdrop(env, d, sky, light, noise) {
  const p = treat({ id: env.kind }, d, { sky, light, noise }), k = Object.fromEntries(Object.entries(p.k).map(([id, v]) => [id, { sky: .9, haze: .8, clear: .55, vivid: .7, high: .8, shadow: .45, calm: .8 }[id] * v || 0]));
  return { ...p, k, notes: p.notes.filter(n => ['sky', 'haze', 'high', 'vivid'].includes(n.id) && k[n.id] > .16).slice(0, 2).map(n => ({ ...n, id: 'bg-' + n.id, w: n.w * .95, see: n.id === 'vivid' ? `身后的${env.noun}颜色偏淡` : n.id === 'haze' ? `身后的${env.noun}蒙着一层灰` : n.id === 'high' ? `身后的${env.noun}太亮` : n.see })) };
}
