// 修图方案：先判断这张照片属于哪种情况，再决定每一项修多少，并说清楚为什么。纯函数。
// 同一套力度用在所有照片上，就是“一眼假”的来源，所以这里没有固定力度，每个数都从照片里量出来。
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), ramp = (x, a, b) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// 每种修法是一个方向：fill 补暗面，contour 立体感上限，skin 磨皮上限，crisp 清晰度，glow 柔光，dim 压背景，lift 提脸，con 对比
export const WAYS = {
  back:  { name: '逆光通透', goal: '留住身后的光，把脸轻轻提起来', fill: .5, contour: .35, skin: .8, crisp: .5, glow: .5, dim: 0, lift: 1.35, con: .25, look: { airy: .16, film: .14, gold: .1 } },
  mood:  { name: '情绪侧光', goal: '保留半明半暗，暗的一面不强行提亮', fill: .12, contour: .3, skin: .6, crisp: 1, glow: 0, dim: 1.2, lift: .4, con: .7, look: { cinema: .2, hk: .12, film: .04 } },
  hard:  { name: '硬光柔化', goal: '把脸上的黑影补淡，把反光压下去', fill: .62, contour: .25, skin: .9, crisp: .55, glow: .15, dim: .8, lift: .9, con: .1, look: { film: .14, airy: .06, cover: .05 } },
  flat:  { name: '平光立体', goal: '光太平，靠明暗把五官的立体感找回来', fill: 0, contour: 1, skin: .9, crisp: .8, glow: .05, dim: 1, lift: .8, con: .6, look: { cover: .14, frost: .05 } },
  flash: { name: '闪光去油', goal: '压掉闪光灯的油光，把正面打平的脸重新做出层次', fill: 0, contour: .85, skin: .95, crisp: .6, glow: .05, dim: .5, lift: .3, con: .2, look: { film: .16, cover: .08 } },
  night: { name: '夜色氛围', goal: '脸提到看得清，四周的暗和灯光都留着', fill: .3, contour: .45, skin: .9, crisp: .3, glow: .35, dim: .4, lift: 1, con: .35, look: { night: .18, hk: .12, cinema: .06 } },
  rough: { name: '硬朗质感', goal: '胡茬和皮肤纹理是味道，只收拾杂色和反光', fill: .25, contour: .6, skin: .3, crisp: 1.25, glow: 0, dim: 1, lift: .7, con: .7, look: { cinema: .14, film: .06 } },
  baby:  { name: '柔嫩自然', goal: '孩子的皮肤不用修，只把光和颜色弄干净', fill: .35, contour: 0, skin: .35, crisp: .3, glow: .2, dim: .5, lift: .9, con: 0, look: { airy: .18, film: .1 } },
  place: { name: '环境氛围', goal: '人小景大，重点是让人从景里跳出来，脸不做细修', fill: .2, contour: 0, skin: .3, crisp: .9, glow: .1, dim: .9, lift: 1.2, con: .6, look: { cinema: .06, gold: .04, airy: .04 } },
  clean: { name: '清透自然', goal: '底子不错，只修能看出来的几处', fill: .3, contour: .55, skin: .75, crisp: .7, glow: .1, dim: .9, lift: 1, con: .4, look: { cover: .06, film: .05 } },
};

// f：脸的诊断（可为空），b：画面和背景的诊断，m：人的位置，light：光线类别的概率
export function choose(f, b, m, light = {}) {
  const night = light.dark ?? 0, sunny = light.sunny ?? 0, small = m ? 1 - ramp(m.headH, .06, .1) : 1, S = {
    clean: .4, place: small * .95, night: night * ramp(.5 - b.mid, 0, .25) * (1 - small * .5) * (1 - ramp(b.face, .56, .72)),   // 脸上亮堂堂的，那是低角度的太阳，不是夜里
    back: m && !m.back ? ramp(b.back - b.face, .08, .28) * 1.05 : ramp(b.back, .72, .92) * .5 };
  if (f) {
    S.mood = ramp(f.ratio, 1.7, 3) * ramp(.62 - b.back, 0, .25) * .95; S.hard = ramp(f.ratio, 1.55, 2.6) * (.35 + .65 * sunny) * ramp(b.back, .3, .5);
    S.flash = ramp(f.shine, .02, .07) * ramp(.45 - b.back, -.05, .2) * (1 - ramp(f.ratio, 1.5, 2.2)); S.flat = (1 - ramp(f.ratio, 1.05, 1.28)) * (1 - ramp(f.shine, .03, .09)) * .56;
    S.rough = f.beard * .72; S.baby = b.kid * 1.1;
  }
  return Object.keys(S).reduce((a, k) => (S[k] > S[a] ? k : a), 'clean');
}

// 肤色：深浅各人不同，不去改；但正常的血色都落在一段窄窄的色相里，偏了就拉回来
export function healthy([r, g, b]) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; if (mx < .05) return null; let h = d < 1e-4 ? 15 : mx === r ? ((g - b) / d) * 60 : mx === g ? 120 : 240; if (h > 180) h -= 360; const s = d / mx;
  const h2 = h < 13 ? h + (Math.min(13, h + 16) - h) * .7 : h > 27 ? h + (Math.max(27, h - 14) - h) * .7 : h, s2 = clamp(s, .25 + .1 * (1 - mx), .49 + .08 * (1 - mx)); if (Math.abs(h2 - h) < 1.5 && Math.abs(s2 - s) < .015) return null;
  const n = mx * (1 - s2), q = h2 >= 0 ? [mx, n + (mx - n) * h2 / 60, n] : [mx, n, n + (mx - n) * -h2 / 60], y = c => .2126 * c[0] + .7152 * c[1] + .0722 * c[2], a = y([r, g, b]), z = y(q), dcb = (q[2] - z) - (b - a), dcr = (q[0] - z) - (r - a);
  return { d: [clamp(dcb, -.09, .09) * .85, clamp(dcr, -.09, .09) * .85], see: h < 13 && h2 > h + 1.5 ? '皮肤偏粉、偏紫' : h > 27 ? '皮肤偏黄、偏绿' : s < s2 ? '皮肤没有血色' : '皮肤颜色过浓', do: '拉回这个人健康时的肤色，深浅不变' };
}
const pct = v => Math.round(v * 100), times = v => (v > 6 ? '6 倍以上' : `${v.toFixed(1)} 倍`);
// 返回 {way, k:{每项力度 0..1}, tone:{整体处理}, notes:[{id, see 看到什么, do 做了什么}]}
export function prescribe(f, b, m, light = {}, wb = [1, 1, 1]) {
  const way = choose(f, b, m, light), W = WAYS[way], k = { spots: 0, even: 0, skin: 0, shine: 0, under: 0, fold: 0, light: 0, lips: 0, eye: 0, teeth: 0, shape: 0, legs: 0, bg: 0 }, notes = [], say = (id, w, see, does) => notes.push({ id, w, see, do: does });
  if (f) {
    const fine = ramp(f.big, 120, 320);   // 脸在照片里太小，细修没有意义，还容易糊
    if (f.spots) { k.spots = .9 * fine; if (f.spots > 3) say('spots', .25 + Math.min(.6, f.spots * .04), `脸上有 ${f.spots} 处小印子`, '逐个淡掉，周围毛孔不动'); }
    k.even = clamp(ramp(f.uneven, .034, .074), .12, 1) * W.skin * fine; k.skin = clamp(ramp(f.uneven, .034, .078) * .6 + ramp(f.rough, .008, .022) * .3, .1, .85) * W.skin * (1 - f.beard * .5);
    if (f.freckles) { k.skin *= .4; k.even *= .5; say('skin', .5, '脸上是自然的雀斑', '这是本人的特点，保留不磨'); } else if (k.even > .4) say('skin', k.even * .8, '脸上颜色一块深一块浅', `把色块抹匀，力度 ${pct(k.even)}`);
    k.shine = ramp(f.shine, .012, .07) * .95; const dapple = (light.sunny ?? 0) > .45 && f.ratio > 1.3;   // 晴天脸上的亮块是太阳照的，不是油
    if (k.shine > .3) say('shine', k.shine, dapple ? '太阳在脸上照出一块块亮斑' : `脸上有 ${Math.max(1, pct(f.shine))}% 的地方在反光`, dapple ? '亮斑压下来一些，和旁边的皮肤接上' : '压掉油光，露出原来的肤色');
    k.under = ramp(f.under, .06, .24) * .85 * (way === 'baby' ? .2 : 1); if (k.under > .25) say('under', k.under * .95, `眼下比脸颊暗 ${pct(f.under)}%`, '提到接近脸颊，留一点自然的弧度');
    k.fold = ramp(f.fold, .02, .1) * .6 * (way === 'mood' || way === 'baby' ? .4 : 1); if (k.fold > .22) say('fold', k.fold * .8, '鼻翼两侧的纹路偏深', '淡掉一部分，笑容不会变假');
    k.light = .6; if (way === 'flat') say('light', .75, '光从正面来，左右脸几乎一样亮', '提亮鼻梁和颧骨，收暗脸侧'); else if (way === 'hard') say('light', .95, `脸上亮的一面是暗的一面的 ${times(f.ratio)}`, `补亮${f.key > 0 ? '左' : '右'}半边脸，把黑影冲淡`); else if (way === 'mood') say('light', .95, `光从${f.key > 0 ? '右' : '左'}边来，明暗差 ${times(f.ratio)}`, '这是气氛，暗面留着，只勾出轮廓'); else if (f.ratio > 1.35) say('light', .5, `${f.key > 0 ? '左' : '右'}半边脸暗一些`, '补了一点光，保留方向感');
    // 半张脸在太阳里、半张在影子里：脸颊不能再当参照，油光、眼下、纹路都会误判，这几项几乎不动
    { const h = ramp(f.ratio, 1.8, 3.2); for (const [id, v] of [['shine', .95], ['under', 1], ['fold', .8], ['even', .6], ['skin', .6]]) { k[id] *= 1 - v * h; if (h > .5 && id !== 'even') { const i = notes.findIndex(n => n.id === id && !f.freckles); if (i >= 0) notes.splice(i, 1); } } }
    k.lips = (1 - ramp(f.lips, -.045, .025)) * .6 * (1 - f.beard * .8) * (way === 'baby' ? 0 : 1) * fine; if (k.lips > .25) say('lips', k.lips * .8, '唇色偏淡', '加一点血色');
    k.eye = clamp(.16 + ramp(f.eyeDark, .15, .5) * .4 + ramp(f.eyeRed, .05, .12) * .34) * fine * (f.glasses ? .5 : 1) * (way === 'baby' ? .5 : 1); if (k.eye > .36) say('eye', k.eye * .9, f.eyeRed > .08 ? '眼白有点发红' : '眼睛比脸暗，没有神', f.eyeRed > .08 ? '去掉血丝，眼睛更干净' : '提亮眼睛，睫毛和瞳孔更清楚');
    k.teeth = ramp(f.teeth, .045, .13) * .8; if (k.teeth > .3) say('teeth', k.teeth * .6, '牙齿偏黄', '减掉黄色，不刷成纯白');
    // 离镜头近会显脸大；正常距离拍的不动
    k.shape = way === 'baby' ? 0 : clamp(ramp(m.headH, .36, .62) * .3 + (1 - ramp(f.chin ?? 1.35, 1.06, 1.24)) * .3) * (1 - ramp(Math.abs(m.yaw ?? 0), .1, .3)); if (k.shape > .2) say('shape', k.shape * .7, '离镜头近，脸显宽', '收一点下颌线，五官比例不变');
  } else k.light = .5;
  if (way === 'back') say('light', .95, `背景比脸亮 ${pct(b.back - b.face)}%`, '把脸提亮，天空和发丝边的光留着'); if (way === 'night') say('light', .8, '夜里光线暗、灯光颜色杂', '提亮脸，暗处不硬拉，免得全是噪点'); if (way === 'place' && m) say('light', .6, '人在画面里比较小', '人提亮一点，四周压暗一点，一眼先看到人');
  const tall = !!m && m.feetSeen && m.legsSeen && !m.sitting && !(b.kid > .5); if (tall) { k.legs = .35 * (m.headH < .08 ? .5 : 1); say('legs', .3, '全身照', '小腿以下略微拉长，幅度不到 4%'); }
  // 背景不虚化：抠图边缘一旦不准就很假。只把抢眼的亮块和颜色轻轻压一点
  const clean = b.hot > .16 || way === 'back'; k.bg = clamp((clean ? 0 : ramp(b.hot, .01, .07) * .7) + ramp(b.sat - b.own, .06, .26) * .6) * ramp(b.messy, .2, .6);   // 大片干净的亮背景是通透，不能压灰
  if (k.bg > .3) say('bg', k.bg * .85, !clean && b.hot > .03 ? `背景有 ${pct(b.hot)}% 的地方比脸还亮` : '背景颜色比人还艳', !clean && b.hot > .03 ? '压下去，视线不会被拉走' : '收一收背景的颜色，人才是主角');
  if (b.haze > .07) say('tone', ramp(b.haze, .05, .16), '画面发灰，没有真正的黑', '把暗部沉下去，画面变干净');
  const tint = f ? healthy(f.rgb.map((v, i) => clamp(v * wb[i] ** (1 / 2.2)))) : null; if (tint) say('tint', .55, tint.see, tint.do);
  notes.sort((x, y) => y.w - x.w);
  // 同是“清透自然”，画面本身亮、素、暖，配的影调也不一样
  const look = { ...W.look }, add = (id, v) => { look[id] = (look[id] ?? 0) + v; }; add('airy', .16 * ramp(b.mid, .5, .75) * (1 - ramp(b.contrast, .75, .95))); add('frost', .16 * (1 - ramp(b.sat, .05, .13)) * ramp(b.mid, .3, .55)); add('cinema', .14 * ramp(b.contrast, .6, .9) * ramp(.5 - b.mid, 0, .25)); if (f) add('film', .12 * ramp(f.rgb[0] - f.rgb[2], .22, .36));
  return { way, tint: tint?.d ?? [0, 0], name: m ? W.name : '自然还原', goal: m ? W.goal : '没有找到看得清的人，只把光和颜色弄干净', k, look, notes, tone: { fill: W.fill, contour: W.contour, crisp: W.crisp * (1 - .6 * ramp(b.grain, .012, .035)), glow: W.glow, dim: W.dim, lift: W.lift, con: W.con * (1 - ramp(b.contrast, .6, .9)), black: clamp(b.haze - .025, 0, .14) * (way === 'back' ? .5 : .85) } };
}

// 画面和背景的诊断。small：小图像素；mask：人像蒙版；box：脸的范围；map：构图分析
const luma = (d, i) => (.2126 * d[i] + .7152 * d[i + 1] + .0722 * d[i + 2]) / 255;
export function survey(small, mask, box, map) {
  const { data: d, width: w, height: h } = small, n = w * h, bg = [], all = []; let face = 0, fc = 0, bs = 0, bn = 0, ps = 0, pn = 0, near = 0, nn = 0, g = 0, gn = 0;
  const M = (x, y) => (mask ? mask.data[Math.min(mask.height - 1, Math.floor((y + .5) / h * mask.height)) * mask.width + Math.min(mask.width - 1, Math.floor((x + .5) / w * mask.width))] / 255 : 0);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, L = luma(d, i), mx = Math.max(d[i], d[i + 1], d[i + 2]), s = mx > 30 ? (mx - Math.min(d[i], d[i + 1], d[i + 2])) / 255 : 0, a = M(x, y); all.push(L);
    if (box && x / w > box.x0 && x / w < box.x1 && y / h > box.y0 && y / h < box.y1) { face += L; fc++; }
    if (a < .15) { bg.push(L); bs += s; bn++; if (box && Math.abs(x / w - (box.x0 + box.x1) / 2) < .3 && y / h < box.y1 + .1) { near += L; nn++; } if (x && y) { g += Math.abs(L - luma(d, i - 4)); gn++; } } else if (a > .8) { ps += s; pn++; } }
  const q = (a, t) => { const s = Float32Array.from(a).sort(); return s.length ? s[Math.min(s.length - 1, s.length * t | 0)] : .5; }, F = fc ? face / fc : q(all, .5), back = nn > n * .02 ? near / nn : bg.length ? q(bg, .5) : .5;
  return { face: F, back, mid: q(all, .5), haze: q(all, .012), contrast: q(all, .95) - q(all, .05), hot: bg.length ? bg.filter(v => v > Math.max(F + .16, .8)).length / n : 0, sat: bn ? bs / bn : 0, own: pn ? ps / pn : 0, messy: ramp(map ? map.meanEdge : g / Math.max(gn, 1) * 255, 9, 30), grain: 0, kid: 0 };
}
