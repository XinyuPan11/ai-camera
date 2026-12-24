// 自己调的滤镜。每个都是完整的调色配方：曲线、八个颜色的色相/饱和/明度、暗部和亮部染色、肤色保护、颗粒、光晕。
// 调色依据见 docs/摄影规则.md。这里都是纯函数，烘焙成查找表后交给显卡。
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const HUES = [0, 30, 60, 120, 180, 220, 270, 315, 360];   // 红 橙 黄 绿 青 蓝 紫 品

// hsl: 每色 [色相偏移°, 饱和倍率, 明度增减]。没写的颜色不动。shadow、light: 暗部和亮部染色
// dens: 颜色浓度。胶片是颜料叠出来的，颜色越浓越沉，不会像屏幕那样越艳越亮
export const LOOKS = [
  { id: 'cover', name: '封面', note: '杂志棚拍的干净通透，皮肤明亮，背景收住', strength: .9,
    curve: [[0, .004], [.1, .072], [.25, .225], [.5, .555], [.75, .835], [1, .99]], hsl: { red: [2, .95, 0], orange: [1, .93, .035], yellow: [-4, .75, 0], green: [6, .66, -.05], aqua: [0, .85, -.04], blue: [-4, .85, -.06], purple: [0, .8, 0] },
    shadow: [-.008, 0, .012], light: [.008, .004, -.002], sat: 1.02, dens: .35, grain: .005, halo: .05, vig: .16, crisp: .3 },
  { id: 'film', name: '胶片', note: '暖调彩负，肤色奶油感，绿色往橄榄色走', strength: .9,
    curve: [[0, .026], [.12, .108], [.25, .245], [.5, .55], [.75, .80], [1, .965]], hsl: { red: [4, .95, 0], orange: [-1, .97, .02], yellow: [-12, .84, 0], green: [-22, .6, -.05], aqua: [10, .72, -.03], blue: [-12, .78, -.03], purple: [10, .7, 0] },
    shadow: [-.008, .010, .002], light: [.034, .014, -.028], sat: 1.02, dens: .55, grain: .020, halo: .2, vig: .14, crisp: .18 },
  { id: 'cinema', name: '电影', note: '暗部深青、肤色暖，对比足，像电影剧照', strength: .9,
    curve: [[0, .006], [.12, .068], [.25, .188], [.5, .495], [.75, .80], [1, .97]], hsl: { red: [4, 1, -.02], orange: [1, 1.02, .02], yellow: [-16, .78, -.03], green: [38, .58, -.10], aqua: [2, 1, -.07], blue: [-20, .88, -.09], purple: [-34, .55, 0], magenta: [12, .7, 0] },
    shadow: [-.042, .010, .034], light: [.030, .010, -.026], sat: 1.04, dens: .8, grain: .012, halo: .12, vig: .32, crisp: .3 },
  { id: 'hk', name: '港风', note: '浓郁的红和墨绿，灯光有红晕，九十年代的味道', strength: .9,
    curve: [[0, .028], [.12, .095], [.25, .21], [.5, .515], [.75, .81], [1, .95]], hsl: { red: [-4, 1.14, -.03], orange: [-3, 1, .01], yellow: [-10, .95, -.03], green: [20, .75, -.11], aqua: [-10, .85, -.06], blue: [-22, .75, -.07], purple: [8, .85, 0], magenta: [14, 1, 0] },
    shadow: [-.014, .024, .004], light: [.036, .010, -.032], sat: 1.05, dens: .9, grain: .028, halo: .38, vig: .30, crisp: .12 },
  { id: 'airy', name: '日系', note: '明亮轻盈，绿色偏青，空气感', strength: .9,
    curve: [[0, .045], [.12, .15], [.25, .31], [.5, .605], [.75, .845], [1, .985]], hsl: { red: [2, .9, .02], orange: [2, .87, .05], yellow: [6, .66, .04], green: [22, .56, .04], aqua: [-4, .85, .03], blue: [-12, .85, .03] },
    shadow: [-.018, .008, .024], light: [.002, .006, .004], sat: .98, dens: 0, grain: .010, halo: .10, vig: 0, crisp: .08 },
  { id: 'gold', name: '金色', note: '夕阳的金，暗部透一点紫，轮廓光发亮', strength: .9,
    curve: [[0, .010], [.12, .088], [.25, .22], [.5, .525], [.75, .805], [1, .965]], hsl: { red: [5, 1.02, 0], orange: [-2, 1.05, .01], yellow: [-16, 1, 0], green: [-28, .7, -.07], aqua: [14, .65, -.05], blue: [8, .66, -.06], purple: [8, .9, 0] },
    shadow: [.012, -.006, .020], light: [.048, .018, -.048], sat: 1.03, dens: .6, grain: .012, halo: .32, vig: .22, crisp: .2 },
  { id: 'night', name: '夜色', note: '压住杂色灯光，暗部深蓝，灯边红晕', strength: .95,
    curve: [[0, .010], [.12, .10], [.25, .255], [.5, .545], [.8, .83], [1, .955]], hsl: { red: [-4, 1.03, 0], orange: [-3, .82, .02], yellow: [-14, .7, 0], green: [34, .5, -.05], aqua: [6, 1.02, -.02], blue: [-6, 1.05, -.01], magenta: [6, .95, 0] },
    shadow: [-.030, -.002, .046], light: [.020, .002, -.006], sat: 1.02, dens: .6, grain: .022, halo: .5, vig: .26, crisp: .18 },
  { id: 'frost', name: '清冷', note: '低饱和的冷调，皮肤白净，安静高级', strength: .9,
    curve: [[0, .008], [.12, .085], [.25, .228], [.5, .55], [.75, .83], [1, .985]], hsl: { red: [0, .86, 0], orange: [2, .80, .045], yellow: [0, .42, .02], green: [32, .38, -.05], aqua: [0, .8, -.04], blue: [-12, .74, -.05], purple: [-10, .6, 0], magenta: [0, .7, 0] },
    shadow: [-.024, .004, .028], light: [-.010, .002, .011], sat: .97, dens: .4, grain: .010, halo: .06, vig: .18, crisp: .26 },
  // 下面三个给没有人的画面：不做肤色保护，颜色更准
  { id: 'vista', name: '旷野', note: '蓝天沉一点、绿色干净，远近分明', strength: .9, skin: .25,
    curve: [[0, .006], [.12, .092], [.25, .232], [.5, .525], [.75, .80], [1, .985]], hsl: { red: [2, 1.02, 0], orange: [0, 1.02, 0], yellow: [-8, .92, .01], green: [6, .86, -.05], aqua: [5, .94, -.03], blue: [1, .98, -.04], purple: [-10, .85, 0] },
    shadow: [-.012, .003, .016], light: [.014, .005, -.008], sat: 1.04, dens: .5, grain: .004, halo: .06, vig: .12, crisp: .38 },
  { id: 'tasty', name: '食光', note: '暖而不黄，红橙更润，盘子还是白的', strength: .9, skin: .2,
    curve: [[0, .006], [.12, .098], [.25, .252], [.5, .565], [.75, .835], [1, .987]], hsl: { red: [4, 1.05, .01], orange: [2, 1.06, .02], yellow: [-5, .98, .02], green: [-4, .9, .01], aqua: [0, .75, 0], blue: [0, .62, 0], purple: [0, .8, 0] },
    shadow: [.006, 0, -.004], light: [.014, .006, -.010], sat: 1.04, dens: .45, grain: .003, halo: .06, vig: .14, crisp: .28 },
  { id: 'true', name: '原色', note: '颜色照实，只多一点通透', strength: .9, skin: 0,
    curve: [[0, .003], [.12, .098], [.25, .238], [.5, .53], [.75, .80], [1, .992]], hsl: {}, shadow: [-.003, 0, .004], light: [.002, .001, -.001], sat: 1.02, dens: .2, grain: 0, halo: 0, vig: .06, crisp: .32 },
];
const KEYS = ['red', 'orange', 'yellow', 'green', 'aqua', 'blue', 'purple', 'magenta'];
export const byId = id => LOOKS.find(l => l.id === id);

// 单调三次插值，曲线不会拐回去
function spline(pts) {
  const n = pts.length, d = [], m = [];
  for (let i = 0; i < n - 1; i++) d.push((pts[i + 1][1] - pts[i][1]) / (pts[i + 1][0] - pts[i][0]));
  m[0] = d[0]; m[n - 1] = d[n - 2]; for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : 2 / (1 / d[i - 1] + 1 / d[i]);
  return x => { x = clamp(x); let i = 0; while (i < n - 2 && x > pts[i + 1][0]) i++; const h = pts[i + 1][0] - pts[i][0], t = (x - pts[i][0]) / h, a = t * t, b = a * t;
    return pts[i][1] * (2 * b - 3 * a + 1) + h * m[i] * (b - 2 * a + t) + pts[i + 1][1] * (3 * a - 2 * b) + h * m[i + 1] * (b - a); };
}
const luma = (r, g, b) => .2126 * r + .7152 * g + .0722 * b;
export function hueSat(r, g, b) { const x = Math.max(r, g, b), n = Math.min(r, g, b), d = x - n; if (d < 1e-5) return [0, 0];
  let h = x === r ? ((g - b) / d) % 6 : x === g ? (b - r) / d + 2 : (r - g) / d + 4; return [((h * 60) + 360) % 360, d / Math.max(x, 1e-5)]; }
function rotate(r, g, b, deg) {   // 绕灰轴转色相，保持亮度大致不变
  const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), k = (1 - c) / 3, q = s / Math.sqrt(3);
  return [r * (c + k) + g * (k - q) + b * (k + q), r * (k + q) + g * (c + k) + b * (k - q), r * (k - q) + g * (k + q) + b * (c + k)]; }
const ramp = (x, a, b) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
// 皮肤：各种肤色深浅不同，但色相集中在很窄的一段，所以只看色相和饱和度
export const skinness = (r, g, b) => { const [h, s] = hueSat(r, g, b), u = h > 300 ? h - 360 : h; return ramp(u, -2, 10) * (1 - ramp(u, 36, 56)) * ramp(s, .1, .22) * (1 - ramp(s, .66, 1.02)); };

export function compile(L) {
  const f = spline(L.curve), tab = [...KEYS.map(k => L.hsl[k] ?? [0, 1, 0])]; tab.push(tab[0]);
  return (r, g, b) => {
    const sk = skinness(r, g, b) * (L.skin ?? 1), [h, s] = hueSat(r, g, b);
    let i = 0; while (h >= HUES[i + 1]) i++;
    const t = (h - HUES[i]) / (HUES[i + 1] - HUES[i]), A = tab[i], B = tab[i + 1], w = ramp(s, .04, .25);
    const dh = (A[0] + (B[0] - A[0]) * t) * w, ds = 1 + (A[1] + (B[1] - A[1]) * t - 1) * w, dl = (A[2] + (B[2] - A[2]) * t) * w * s * ramp(luma(r, g, b), 0, .3);   // 暗处不再压暗
    let c = rotate(r, g, b, dh); let y = luma(...c); c = c.map(v => y + (v - y) * ds * L.sat + dl);
    // 曲线按亮度走一半、按通道走一半：只按通道会让颜色变艳
    y = clamp(luma(...c), 1e-4, 1); const k = f(y) / Math.max(y, .04); c = c.map(v => (clamp(v * k) + f(clamp(v))) / 2);
    { const mx = Math.max(...c), q = mx > .02 ? (mx - Math.min(...c)) / mx : 0; const z = 1 - L.dens * .3 * ramp(q, .12, .75) * (1 - sk * .75) * (1 - ramp(y, .8, 1)); c = c.map(v => v * z); }   // 越浓越沉
    if (sk > 0) { y = luma(...c); if (y > .68) { const q = .68 + (y - .68) * (1 - .42 * sk); c = c.map(v => v * q / y); } }   // 皮肤的亮部压住，留住层次
    y = clamp(luma(...c)); const lo = (1 - ramp(y, 0, .55)) * ramp(y, -.02, .08), hi = ramp(y, .45, 1) * (1 - ramp(y, .93, 1.02) * .6), guard = (1 - sk * .5) * (1 - .7 * ramp(s, .4, .8) * (1 - sk));   // 本来就很艳的颜色少染，红衣服不发紫
    { const q = .45 + .55 * ramp(y, .01, .16); c = c.map(v => y + (v - y) * q); }   // 越暗颜色越淡，深色衣服不冒色斑
    c = c.map((v, j) => v + (L.shadow[j] * lo + L.light[j] * hi) * guard);
    if (sk > 0) {   // 皮肤的色相拉回原来的位置附近，明暗照常
      y = luma(...c); const y0 = Math.max(luma(r, g, b), 1e-3), own = [r, g, b].map(v => y + (v - y0) * Math.min(1.15, y / y0) * .95); c = c.map((v, j) => v + (own[j] - v) * sk * .5); }
    return c.map(v => clamp(v));
  };
}
export function bake(L, n = 33) {
  const f = compile(L), out = new Uint8Array(n ** 3 * 4); let i = 0;
  for (let b = 0; b < n; b++) for (let g = 0; g < n; g++) for (let r = 0; r < n; r++) { const c = f(r / (n - 1), g / (n - 1), b / (n - 1)); for (let j = 0; j < 3; j++) out[i++] = Math.round(c[j] * 255); out[i++] = 255; }
  return out;
}

// 按画面内容推荐。c: {scene, light（概率）, warm, green, blue, dark, contrast, sat, person}
export function recommend(c, habit = {}) {
  const s = k => c.scene?.[k] ?? 0, l = k => c.light?.[k] ?? 0, night = Math.max(s('night'), l('dark') * (c.dark > .45 ? 1 : .3)), cool = c.blue + c.green * .5 >= c.warm * .6;
  const R = {
    cover: [.36 + .14 * l('window') + .16 * s('wall') + .1 * c.person - .3 * night - .15 * l('sunset'), '主体是人，干净的影调最能突出皮肤和五官'],
    film: [.36 + .16 * c.person * l('sunny') + .2 * Math.max(s('cafe'), s('home')) + .2 * l('lamp') + .2 * s('oldtown') + .12 * s('flower') - .25 * night, s('cafe') + s('home') + l('lamp') > .4 ? '室内光偏暖，暖调胶片会把杂黄收成奶油色' : '光线自然，暖调胶片最衬皮肤'],
    cinema: [.33 + .42 * Math.max(s('street'), s('stairs'), s('building') * .8) + .32 * Math.max(s('mountain'), s('lake') * .8, s('sea') * .7) * (1 - l('overcast') * .4) * (cool ? 1 : .45) + .12 * c.contrast - .1 * night, s('street') + s('building') + s('stairs') > .4 ? '街道颜色杂，暗部压成深青，暖肤色自己跳出来' : cool && c.person ? '背景偏冷、人偏暖，冷暖一对比就有电影感' : '明暗层次足，压深暗部、收住杂色，画面更像剧照'],
    hk: [.24 + .3 * s('night') + .28 * l('lamp') + .2 * s('oldtown') + .1 * c.warm, '灯光暖、环境旧，浓一点的红和墨绿最有味道'],
    airy: [.3 + .42 * Math.max(s('green'), s('flower')) + .22 * l('overcast') + .16 * clamp(c.green * 2) + .1 * s('snow') - .5 * night - .3 * c.dark, '绿色多、光线柔，提亮以后更有空气感'],
    gold: [.06 + .95 * l('sunset') * clamp(.35 + c.warm * 1.6) + (cool ? 0 : clamp(c.warm * 1.4 - .3) * l('sunny') * Math.max(s('mountain'), s('sea'), s('lake'), s('green'))), '光线是暖的，把金色留住，暗部加一点紫更有层次'],
    night: [.05 + 1 * night, '夜里灯光颜色乱，统一成深蓝暗部，灯边留红晕'],
    frost: [.26 + .3 * s('snow') + .22 * l('overcast') * (1 - s('green')) + .14 * s('building') + (c.sat < .14 ? .16 : 0) - .2 * night, '画面本来就素，冷一点更安静高级'],
  };
  return LOOKS.filter(L => R[L.id]).map(L => ({ id: L.id, name: L.name, score: R[L.id][0] + (c.lean?.[L.id] ?? 0) * 1.7 + Math.min(.12, (habit[L.id] ?? 0) * .02), why: R[L.id][1] })).sort((a, b) => b.score - a.score);
}

// 没有人的画面用哪个滤镜。kind：题材；d：诊断出来的数；lean：这种修法偏向的滤镜
export function recommendScene(kind, d, light = {}, lean = {}, habit = {}) {
  const id = kind.id, is = (...a) => (a.includes(id) ? 1 : 0), out = is('land', 'building', 'street', 'car'), set = light.sunset ?? 0, grey = light.overcast ?? 0, p = v => `${Math.round(v * 100)}%`, muted = d.sat < .2;
  const R = {
    vista: [.2 + .4 * is('land') + .22 * is('building', 'car') + .16 * is('street') + .3 * clamp(d.blue * 2) * out + .15 * clamp(d.green * 2) * out - .3 * set - .12 * grey, d.blue > .15 ? `画面里 ${p(d.blue)} 是蓝色，把它压沉一点，天和地分得更开` : d.green > .2 ? `画面里 ${p(d.green)} 是绿色，收住荧光感，绿得干净` : '远近层次多，颜色干净才看得远'],
    tasty: [.05 + .75 * is('food'), `暖色占 ${p(d.warm)}，往红橙润一点最有食欲，盘子保持白`],
    true: [.25 + .4 * is('thing', 'exhibit') + .42 * is('text') + .28 * is('room') + .2 * is('flower', 'pet', 'building') + .1 * is('food'), id === 'text' ? '要的是看清字，颜色照实' : '颜色照实，看到什么就是什么'],
    film: [.3 + .16 * is('pet', 'flower', 'street', 'room') + .1 * clamp(d.warm * 1.5), d.warm > .3 ? `暖色占 ${p(d.warm)}，胶片会把杂黄收成奶油色` : '生活气息重，胶片的柔和更耐看'],
    cinema: [.26 + .26 * is('street', 'car') + .12 * is('building', 'land') + .1 * d.contrast - .15 * is('food', 'flower', 'text') + .08 * is('exhibit'), `明暗差 ${p(d.contrast)}，暗部压成深青，更像电影画面`],
    hk: [.14 + .16 * is('street', 'night') + .14 * (light.lamp ?? 0) - .1 * is('food', 'text'), '灯光和旧色多，浓一点的红和墨绿有味道'],
    airy: [.24 + .22 * is('flower') + .12 * is('food', 'room', 'pet') + .12 * clamp(d.green * 2) + .12 * d.p50 - .4 * is('night') - .2 * is('text'), `画面亮度 ${p(d.p50)}，再轻一点更有空气感`],
    gold: [.02 + .85 * set * clamp(.3 + d.warm * 1.4) * (1 - is('text')), `夕阳的暖色占 ${p(d.warm)}，把金色留住`],
    night: [.02 + .85 * is('night') + .3 * (light.dark ?? 0) * out, '灯光颜色乱，暗部统一成深蓝，灯边留一圈红晕'],
    frost: [.2 + .16 * is('building', 'land', 'street') * grey + (muted ? .14 : 0) + .06 * is('thing') - .2 * is('food', 'night'), muted ? `颜色平均浓度只有 ${p(d.sat)}，本来就素，冷一点更安静` : '光线柔、没有强光，冷一点更沉静'],
    cover: [.16 + .08 * is('thing', 'room'), '干净、明亮，像杂志内页'],
  };
  return LOOKS.map(L => ({ id: L.id, name: L.name, score: R[L.id][0] + (lean[L.id] ?? 0) + Math.min(.1, (habit[L.id] ?? 0) * .02), why: R[L.id][1] })).sort((a, b) => b.score - a.score);
}

// 从小图里量出推荐和自动校正要用的数。face 是脸部矩形（归一化），可为空
export function stats({ data, width: w, height: h }, face) {
  const hist = new Uint32Array(256), N = w * h; let r = 0, g = 0, b = 0, n = 0, green = 0, blue = 0, warm = 0, sat = 0; const F = [0, 0, 0, 0];
  for (let i = 0; i < N; i++) {
    const R = data[i * 4], G = data[i * 4 + 1], B = data[i * 4 + 2], y = luma(R, G, B), mx = Math.max(R, G, B), mn = Math.min(R, G, B), s = mx ? (mx - mn) / mx : 0, x = i % w / w, v = Math.floor(i / w) / h;
    hist[Math.min(255, y | 0)]++; sat += s;
    if (s > .18 && mx > 40) { const [q] = hueSat(R, G, B); if (q > 65 && q < 165) green++; else if (q > 170 && q < 255) blue++; else if (q < 55 || q > 340) warm++; }
    if (y > 50 && y < 235 && s < .2) { r += R; g += G; b += B; n++; }
    if (face && x > face.x0 && x < face.x1 && v > face.y0 && v < face.y1) { F[0] += R; F[1] += G; F[2] += B; F[3]++; }
  }
  const pct = q => { let s = 0; for (let i = 0; i < 256; i++) if ((s += hist[i]) >= q * N) return i / 255; return 1; };
  const p1 = pct(.01), p50 = pct(.5), p95 = pct(.95), p99 = pct(.99);
  return { p1, p50, p99, contrast: clamp(p95 - pct(.05)), dark: 1 - ramp(p50, .1, .4), green: green / N, blue: blue / N, warm: warm / N, sat: sat / N, neutral: n / N, grey: n ? [r / n, g / n, b / n] : null, face: F[3] ? F.slice(0, 3).map(v => v / F[3] / 255) : null };
}

// 调色前的校正：曝光、白平衡、提脸。幅度都压得很小，保留现场气氛
export function autoFix(s, light = {}) {
  let gain = 1; const lit = light.sunset ?? 0, night = light.dark ?? 0;
  if (s.p99 < .92 && s.p50 < .45) gain = clamp((.94 / Math.max(s.p99, .3)) ** 2.2, 1, 1.3);
  else if (s.p99 > .985 && s.p50 > .68) gain = .88;
  if (s.p50 < .3 && night < .5) gain *= 1 + (.3 - s.p50) * .9;
  // 脸已经够亮就不再加曝光，免得皮肤发白
  if (s.face) gain = Math.min(gain, Math.max(1, (.61 / Math.max(luma(...s.face), .05)) ** 2.2));
  let wb = [1, 1, 1];
  // 中性像素太少、夕阳、夜景时不动白平衡，免得把气氛校没了
  if (s.neutral > .12) { const k = (1 - lit * .8) * (1 - night * .5), f = x => 1 + clamp(((s.grey[1] / Math.max(x, 1)) ** 2.2 - 1) * .5, -.14, .16) * k; wb = [f(s.grey[0]), 1, f(s.grey[2])]; }
  let lift = 0, dim = 0;   // 单位：档
  if (s.face) {
    // 脸要比四周亮一点，视线才会先到脸上。深肤色不往白里提，只看它和环境的关系
    const up = gain ** (1 / 2.2), y = luma(...s.face) * up, around = Math.max(s.p50 * up, .25); const under = ramp(.42 - s.p50 * up, 0, .24) * (1 - night);
    lift = clamp((clamp(around * 1.12, .46, .66) - y) * 2.1 * (1 + under * 1.3), 0, .95) * (1 - lit * .35);   // 整张都暗，脸暗就是没拍够亮，多提一点
    dim = clamp(.12 + (around - y) * .9, .1, .4) * (1 - night * .4);
    // 肤色明显偏绿或偏品时，往正常肤色的色相上拉一半
    const [h, q] = hueSat(...s.face), u = h > 180 ? h - 360 : h; if (q > .12 && q < .65 && u > -20 && u < 60) wb[1] *= clamp(1 - (u - clamp(u, 12, 28)) * .004, .95, 1.05);
  }
  return { gain, wb, lift, dim };
}
