// 构图引擎：列出一批候选裁切，按摄影规则打分，选出最好的，并说清楚理由。
// 规则和出处见 docs/摄影规则.md。全部是纯函数。坐标为画面归一化坐标，crop = {x,y,w,h}。

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const near = (d, tol) => Math.max(0, 1 - Math.abs(d) / tol);   // 0 处得 1 分，超过 tol 得 0

// ---------- 画面分析：哪里抢眼、哪里乱、左右对不对称、地平线在哪 ----------
export function analyse(img) {
  const { data, width: w, height: h } = img, n = w * h;
  const L = new Float32Array(n), A = new Float32Array(n), B = new Float32Array(n);
  let ml = 0, ma = 0, mb = 0;
  for (let i = 0; i < n; i++) {
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2];
    L[i] = .299 * r + .587 * g + .114 * b; A[i] = r - g; B[i] = (r + g) / 2 - b; ml += L[i]; ma += A[i]; mb += B[i];
  }
  ml /= n; ma /= n; mb /= n;
  const sal = new Float32Array(n), edge = new Float32Array(n); let sum = 0, es = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    edge[i] = Math.min(120, Math.hypot(L[i + 1] - L[i - 1], L[i + w] - L[i - w])); es += edge[i];
  }
  es = es / n + 1;
  for (let i = 0; i < n; i++) { sal[i] = edge[i] / es + Math.hypot((L[i] - ml) * .6, A[i] - ma, B[i] - mb) / 40; sum += sal[i]; }
  const integral = src => { const I = new Float64Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += src[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + row; } } return I; };
  const IS = integral(sal), IE = integral(edge);
  const box = I => (x0, y0, x1, y1) => {   // 归一化矩形内的均值
    const a = clamp(Math.round(x0 * w), 0, w - 1), b = clamp(Math.round(x1 * w), a + 1, w), c = clamp(Math.round(y0 * h), 0, h - 1), d = clamp(Math.round(y1 * h), c + 1, h), W = w + 1;
    return (I[d * W + b] - I[c * W + b] - I[d * W + a] + I[c * W + a]) / ((b - a) * (d - c));
  };
  // 哪里真有东西、哪里是空的（1 是平均）。看一小片里有没有细节，不看颜色：一片黑天、一片水泥地，再显眼也是空的
  const C = new Float32Array(n), r = Math.max(2, Math.round(Math.min(w, h) * .04)), ms = sum / n; { const W = w + 1; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = Math.max(0, x - r), b = Math.min(w, x + r + 1), c = Math.max(0, y - r), d = Math.min(h, y + r + 1); C[y * w + x] = .8 * Math.min(2, (IE[d * W + b] - IE[c * W + b] - IE[d * W + a] + IE[c * W + a]) / ((b - a) * (d - c)) / es) + .2 * Math.min(2, sal[y * w + x] / ms); } }
  const R = new Float32Array(n);   // 去掉行均值后的亮度
  for (let y = 0; y < h; y++) { let t = 0; for (let x = 0; x < w; x++) t += L[y * w + x]; t /= w; for (let x = 0; x < w; x++) R[y * w + x] = L[y * w + x] - t; }
  return { w, h, L, A, B, R, C, sal: box(IS), edge: box(IE), mean: sum / n, meanEdge: es, horizon: findHorizon(L, B, w, h) };
}

// 以 cx 为轴的左右对称程度，0..1。先减去每一行的平均亮度，否则天空到地面的渐变也会被当成对称
export function symmetry(map, cx, half, y0, y1) {
  const { w, h, R } = map, c = cx * w, r = Math.floor(half * w); let xx = 0, yy = 0, xy = 0, n = 0;
  for (let y = Math.max(0, Math.floor(y0 * h)); y < Math.min(h, y1 * h); y += 2) for (let d = 2; d < r; d += 2) {
    const a = Math.round(c - d), b = Math.round(c + d); if (a < 0 || b >= w) continue;
    const p = R[y * w + a], q = R[y * w + b]; xx += p * p; yy += q * q; xy += p * q; n++;
  }
  return n < 40 || xx + yy < n * 60 ? 0 : clamp(xy / Math.sqrt(xx * yy), 0, 1);
}

// 横贯画面的明暗或冷暖分界。要求大多数列都在同一行变化，山脊和屋顶不算
function findHorizon(L, B, w, h) {
  let best = null;
  const k = Math.max(2, Math.round(h * .03));
  for (let y = Math.round(h * .12); y < h * .9; y++) {
    let pos = 0, neg = 0, s = 0, m = 0;
    for (let x = 0; x < w; x += 2) {
      let a = 0, b = 0, c = 0, d = 0;
      for (let j = 1; j <= k; j++) { const u = (y - j) * w + x, v = Math.min(h - 1, y + j - 1) * w + x; a += L[u]; b += L[v]; c += B[u]; d += B[v]; }
      const g = (a - b) / k; if (g > 9) pos++; else if (g < -9) neg++; s += Math.abs(g) + Math.abs(c - d) / k * .5; m++;
    }
    const agree = Math.max(pos, neg) / m, score = agree * Math.min(40, s / m);
    if (agree > .72 && (!best || score > best.score)) best = { y: y / h, score, agree };
  }
  return best && best.score > 9 ? best.y : null;
}

// 一块地方留下了画面里多少内容、内容有多密。C：analyse 里的内容图（可以先按天空改过）
export function content(C, w, h) {
  const W = w + 1, I = new Float64Array(W * (h + 1)); for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += C[y * w + x]; I[(y + 1) * W + x + 1] = I[y * W + x + 1] + row; } } const all = I[h * W + w] || 1;
  const sum = (x0, y0, x1, y1) => { const a = clamp(Math.round(x0 * w), 0, w), b = clamp(Math.round(x1 * w), 0, w), c = clamp(Math.round(y0 * h), 0, h), d = clamp(Math.round(y1 * h), 0, h); return b <= a || d <= c ? [0, 0] : [(I[d * W + b] - I[c * W + b] - I[d * W + a] + I[c * W + a]) / all, (b - a) * (d - c) / w / h]; };
  return { kept: c => sum(c.x, c.y, c.x + c.w, c.y + c.h)[0], thick: (x0, y0, x1, y1) => { const [s, a] = sum(x0, y0, x1, y1); return a ? s / a : 0; } };
}
// 裁掉的几边是不是真的空。返回能直接说给人听的话
export function emptied(k, c, key) {
  const out = []; for (const [name, x0, y0, x1, y1, v] of [['上面', 0, 0, 1, c.y, c.y], ['下面', 0, c.y + c.h, 1, 1, 1 - c.y - c.h], ['左边', 0, 0, c.x, 1, c.x], ['右边', c.x + c.w, 0, 1, 1, 1 - c.x - c.w]]) if (v > .06 && k.thick(x0, y0, x1, y1) < .62) out.push(`${name} ${pc(v)}`);
  return out.length ? `${out.join('、')}几乎是空的，收成 ${key}，一眼就看到主要的` : null;
}
const ASPECT = { '9:16': 9 / 16, '3:4': 3 / 4, '4:5': 4 / 5, '2:3': 2 / 3, '1:1': 1, '4:3': 4 / 3, '3:2': 3 / 2, '16:9': 16 / 9 };
export const SYM = .5;
// 整幅是什么比例：照画面真实的宽高说，不是哪种常见比例就叫“整幅”
export const whole = a => { const k = Object.keys(ASPECT).reduce((p, q) => (Math.abs(Math.log(ASPECT[q] / a)) < Math.abs(Math.log(ASPECT[p] / a)) ? q : p)); return Math.abs(Math.log(ASPECT[k] / a)) < .035 ? k : 'full'; };
// 主体本身多宽多高，画面就该偏宽还是偏高：方的、圆的用 1:1 上下，立着的用 3:4，很高的才用 2:3、9:16，横着的用 4:3、3:2。r：主体的宽 / 高
export const suits = (key, r) => (ASPECT[key] ? near(Math.log(ASPECT[key] / clamp(r ** .4, .56, 1.78)), .5) : .5);
export const slim = (key, r = 1) => { const A = ASPECT[key]; return !A ? 0 : A < .6 ? (r < .3 ? 0 : .32) : A < .7 ? (r < .45 ? 0 : .14) : A > 1.7 ? (r > 2.6 ? 0 : .14) : 0; };
// 有的手机只给 9:16 的长条画面。长条里能放下的最大一块正常比例，才算“没有裁”，不能因为没用满长条就扣分
export const room = a => (a < .64 ? { w: 1, h: a / .75 } : a > 1.65 ? { w: 4 / 3 / a, h: 1 } : { w: 1, h: 1 });
export function most(k, a) { const r = room(a), B = r.w * r.h; let v = 0; for (let i = 0; i <= 8; i++) v = Math.max(v, k.kept({ x: (1 - r.w) * i / 8, y: (1 - r.h) * i / 8, w: r.w, h: r.h })); return { B, K: B === 1 ? 1 : v || 1 }; }
const over = c => Math.max(0, -c.x, -c.y, c.x + c.w - 1, c.y + c.h - 1);
export const intoFrame = c => { const k = Math.min(1, 1 / c.w, 1 / c.h), w = c.w * k, h = c.h * k;
  return { x: clamp(c.x + (c.w - w) / 2, 0, 1 - w), y: clamp(c.y + (k < 1 ? 0 : 0), 0, 1 - h), w, h }; };

// 裁切边上有没有抢眼的东西。每条边分段看，取最突出的几段，防止把旁边的物体切成两半。
// 人自己占的部分不算；和画面原边重合的边也不算，那不是我们裁出来的
export function border(map, c, m) {
  const t = .03, v = [];
  const at = (x0, y0, x1, y1) => v.push(m && x0 < m.x1 && x1 > m.x0 && y1 > m.headTop ? map.mean : map.sal(x0, y0, x1, y1));
  for (let i = 0; i < 8; i++) {
    const y = c.y + c.h * i / 8, x = c.x + c.w * i / 8;
    if (c.x > .015) at(c.x - t / 2, y, c.x + t / 2, y + c.h / 8);
    if (c.x + c.w < .985) at(c.x + c.w - t / 2, y, c.x + c.w + t / 2, y + c.h / 8);
    if (c.y > .015) at(x, c.y - t / 2, x + c.w / 8, c.y + t / 2);
    if (c.y + c.h < .985) at(x, c.y + c.h - t / 2, x + c.w / 8, c.y + c.h + t / 2);
  }
  if (!v.length) return .8;
  v.sort((a, b) => b - a); const k = Math.min(5, v.length);
  return v.slice(0, k).reduce((a, b) => a + b, 0) / k / map.mean * .7;
}
// 画面最外圈（不裁时）有多抢眼
const rim = (map, m) => { const t = .05, side = (x0, x1) => (m && x0 < m.x1 && x1 > m.x0 ? map.mean : map.sal(x0, 0, x1, 1)); return Math.max(side(0, t), side(1 - t, 1)) / map.mean; };

// ---------- 人像 ----------
const SHOT = {
  full:  { name: '全身', why: '这张看整个人的姿态' },
  three: { name: '七分身', why: '这张看身形，也看得清脸' },
  half:  { name: '半身', why: '这张看表情和手上的动作' },
  close: { name: '特写', why: '这张看表情' },
  place: { name: '人与环境', why: '这张看人和地方的关系' },
};
// 景别配比例：越往脸上收越接近方，看全身才用竖长的
const RATIO = { full: { '3:4': .06, '2:3': .06 }, three: { '3:4': .06, '2:3': .03, '4:5': .02 }, half: { '4:5': .06, '3:4': .05 }, close: { '4:5': .06, '1:1': .05, '3:4': .04 }, place: { '3:4': .06, '4:5': .03 } }, WIDER = { '3:2': .06, '4:3': .05 };
// 每类场景更适合哪种景别：开阔的地方多给环境，小空间收紧到表情
const TASTE = {
  sea: { place: .35, full: .25 }, lake: { place: .4, full: .15 }, mountain: { place: .45, full: .15 }, building: { place: .4, full: .3 }, snow: { place: .3, full: .2 },
  street: { full: .3, three: .25 }, oldtown: { full: .3, place: .25 }, stairs: { full: .35, place: .1 }, green: { place: .25, three: .2, half: .1 }, flower: { half: .3, close: .15, three: .15 },
  cafe: { half: .35, close: .15 }, home: { half: .3, close: .2 }, night: { half: .25, three: .2 }, wall: { three: .2, half: .2, close: .1 },
};

// 路人被画面边切掉了多少：0 是完整留下或完全不在画面里，1 是只剩一半
export function half(c, g) { const W = g.x1 - g.x0, l = Math.max(g.x0, c.x), r = Math.min(g.x1, c.x + c.w), at = c.x <= .001 && g.x0 <= .012 || c.x + c.w >= .999 && g.x1 >= .988; if (r - l <= W * .05) return 0; const k = clamp((W - (r - l)) / W, 0, .5) * 2; return Math.max(k, at ? .5 : 0); }
// 裁掉的几边里有没有抢眼的东西
export function tidy(map, c, add) {
  const bottom = c.y + c.h, avg = (x0, x1, y0, y1) => { let s = 0, n = 0; for (let y = Math.floor(y0 * map.h); y < y1 * map.h && y < map.h; y++) for (let x = Math.floor(x0 * map.w); x < x1 * map.w && x < map.w; x++) { s += map.L[y * map.w + x]; n++; } return n ? s / n : 0; }, mean = avg(0, 1, 0, 1);
  for (const [name, x0, x1, y0, y1] of [['左边', 0, c.x, 0, 1], ['右边', c.x + c.w, 1, 0, 1], ['上面', 0, 1, 0, c.y], ['下面', 0, 1, bottom, 1]]) { if (x1 - x0 < .05 || y1 - y0 < .05) continue; const s = map.sal(x0, y0, x1, y1) / map.mean, e = map.edge(x0, y0, x1, y1) / map.meanEdge, l = avg(x0, x1, y0, y1); if (l > mean + 35 && s > 1.05) add(.4 + (l - mean) / 200, `裁掉${name}的亮块，视线不会被它拉走`); else if (e > 1.25) add(.35 + (e - 1.25) * .3, `裁掉${name}杂乱的一块，画面安静下来`); }
}
// 理由只说这张照片里量得出来的事实：原来哪里不对，裁完变成多少，为什么看着舒服
export const pc = v => `${Math.round(clamp(v, 0, 1) * 100)}%`;
// 手举过头顶时，连手带手里的东西才算人的最上边
export const crown = m => (m.upY > 0 ? Math.min(m.headTop, Math.max(0, m.upY - m.headH * .8)) : m.headTop);
export function explain(p, m, map, o) {
  const c = intoFrame(p.crop), shot = p.shot, out = [], add = (w, t) => out.push([w, t]), bottom = c.y + c.h, tall = b => (Math.min(b.y + b.h, Math.min(1, m.feetY)) - Math.max(b.y, m.headTop)) / b.h, all = { x: 0, y: 0, w: 1, h: 1 };
  const was = tall(all), now = tall(c), top = crown(m), up = top < m.headTop, r0 = top, r1 = (top - c.y) / c.h, eye = (m.eyeY - c.y) / c.h, pos = ((shot === 'close' || shot === 'half' ? m.headX : m.cx) - c.x) / c.w, cut = c.w * c.h < .93;
  if (up && r1 > -.01) add(.75, cut ? '手举过了头顶，从手的上面开始留，手和手里的东西都完整' : '手举过了头顶，再裁就会切到手，所以留全'); else if (cut && r0 > .16 && r0 - r1 > .06) add(.5 + (r0 - r1) * 2, `头顶原来空了 ${pc(r0)}，收到 ${pc(r1)}，人不再往下沉`);
  if (cut && now - was > .08) add(.45 + (now - was), `人的高度从占画面 ${pc(was)} 变成 ${pc(now)}，一眼先看到人`);
  tidy(map, c, add); if ((o.group ?? []).some(g => g.stray && half(all, g) > .4 && !half(c, g))) add(.55, '边上只露出半个的路人裁掉了');
  const look = clamp(m.yaw / .25, -1, 1); if (Math.abs(look) > .55 && !m.back) { const front = look > 0 ? 1 - pos : pos; if (front > .5) add(.62, `脸朝${look > 0 ? '右' : '左'}，前方留了 ${pc(front)} 的宽度，视线有地方去`); }
  if ((shot === 'close' || shot === 'half') && !m.back && eye > .26 && eye < .44) add(.44, `眼睛落在从上往下 ${pc(eye)} 的高度，正是看照片时最先看的位置`);
  if (p.sym > .6 && Math.abs(pos - .5) < .07) add(.6, '背景左右对称，人站正中最稳'); else if (Math.abs(pos - 1 / 3) < .06 || Math.abs(pos - 2 / 3) < .06) add(.36, `人在${pos < .5 ? '左' : '右'}三分线上，另一边留给${o.place ?? '环境'}，有呼吸感`);
  if (bottom < .985 && cut) { if (shot === 'three') add(.42, '下边停在大腿中段，不切膝盖，腿不会显短'); else if (shot === 'half') add(.4, '下边停在腰上，不切手腕和胯'); else if (shot === 'close') add(.33, '下边停在胸口，肩膀完整，脖子不会像被截断'); }
  if (shot === 'full' && m.feetSeen && (bottom - m.feetY) / c.h > .025) add(.42, `脚下留了 ${pc((bottom - m.feetY) / c.h)} 的地面，人站得住`);
  const e = o.env; if (e && shot === 'place') {
    const k = e.mark?.box; if (k && k.x0 > c.x - .02 && k.x1 < c.x + c.w + .02 && k.y0 > c.y - .02) { const u = (k.x0 + k.x1) / 2 > m.cx, all = !e.ride && k.x0 > .015 && k.x1 < .985 && k.y0 > .015 ? '完整' : '也'; add(.8, Math.abs((k.x0 + k.x1) / 2 - m.cx) > .1 ? `人在${u ? '左' : '右'}、身后的${e.noun}在${u ? '右' : '左'}，${all}留下来，两边互相呼应` : `身后的${e.noun}${all}留在画面里，${e.ride ? '人和它的大小对比看得出来' : '一眼就知道在哪里'}`); }
    if (e.apart > .16) add(.5, `人比背后${e.darker ? '暗' : '亮'} ${pc(e.apart)}，轮廓清楚，人小也找得到`);
    if (e.dull && cut && e.line - Math.max(0, e.line - c.y) / c.h > .06) add(.55, `天空一片白，从占 ${pc(e.line)} 收到 ${pc(Math.max(0, e.line - c.y) / c.h)}`);
  }
  if (shot === 'place' && now < .75) add(.52, `人占画面高度的 ${pc(now)}，其余留给${o.place ?? '四周'}，看得出是在哪里拍的`);
  { const k = content(map.C, map.w, map.h), t = cut && emptied(k, c, p.key); if (t) add(.58, t); }
  if (!cut && !up) add(.7, r1 > .045 && r1 < .2 ? `头顶留白 ${pc(r1)}、人占 ${pc(now)} 高，比例已经舒服，不用裁` : r1 <= .045 ? '头顶已经贴着上边，再收紧会让人觉得挤，所以不裁' : `上方 ${pc(r1)} 留给${o.place ?? '环境'}，人占 ${pc(now)} 高，分量正好，不用裁`);
  return [e && shot === 'place' ? `这张看人和${e.noun}在一起` : m.back && shot !== 'place' ? '这张看背影的轮廓' : shot === 'half' && !(m.handY > 0 && m.handY < bottom - .01) ? '这张看表情和上半身的姿态' : SHOT[shot].why, ...out.sort((a, b) => b[0] - a[0]).slice(0, 3).map(x => x[1])];
}

export function planPerson(m, map, o) {
  const { aspect, scene, still = false, seen = {}, env = null, group = [] } = o, mark = env?.mark?.box, a = aspect, torso = Math.max(m.hipY - m.shoulderY, .02);
  const feetIn = m.feetSeen && m.feetY < 1.03, bodyH = m.feetY - m.headTop, top = crown(m), up = top < m.headTop, list = [];
  const clutter = map.edge(0, 0, 1, 1) > 0 ? (map.edge(clamp(m.x0 - .25, 0, 1), m.headTop, clamp(m.x0, .02, 1), m.hipY) + map.edge(clamp(m.x1, 0, .98), m.headTop, clamp(m.x1 + .25, .02, 1), m.hipY)) / 2 : 0;
  const messy = clamp((clutter - 14) / 22, 0, 1), B = room(a).w * room(a).h;
  const shots = [];
  const add = (shot, top, bottom, room) => { const H = (bottom - top) / (1 - room); if (H > .08) shots.push({ shot, H, y: bottom - H }); };
  if (feetIn) add('full', top, m.feetY + bodyH * .06, .1);
  if (m.legsSeen && !m.sitting && m.kneeY < 1.08) add('three', top, m.hipY + (m.kneeY - m.hipY) * .5, .1);
  if (m.hipY < 1.1) add('half', top, m.hipY - torso * .1, .11);
  if (m.busyY > m.shoulderY && m.busyY + m.headH * .45 < 1.1) add('half', top, Math.min(1, m.busyY + m.headH * .45), .1);
  add('close', top, m.shoulderY + torso * .42, .08);
  if (feetIn) for (const f of env ? [.62, .5, .42, .34, .28] : [.62, .48, .36]) { const H = bodyH / f; shots.push({ shot: 'place', H, y: m.feetY + H * .09 - H }); }
  // 脚不在画面里时，也允许“上半身加大环境”
  else if (m.headH < .26) { if (m.headH < .2) for (const H of [1, .86]) shots.push({ shot: 'place', H, y: 1 - H }); if (!m.legsSeen) for (const H of [.84, .72, .6]) shots.push({ shot: 'half', H, y: Math.max(0, m.headTop - H * .1) }); }   // 腿被桌子、行李挡住：从头顶往下量，把挡住的部分裁少一点

  for (const s of shots) for (const key of a < 1 ? ['3:4', '4:5', '2:3', '1:1'] : ['3:2', '4:3', '1:1', '4:5', '16:9']) for (const t of [1 / 3, .5, 2 / 3]) {
    if (key === '1:1' && s.shot !== 'close' && s.shot !== 'half') continue;
    const h = s.H, w = h * ASPECT[key] / a, px = s.shot === 'close' || s.shot === 'half' ? m.headX : (m.cx * 2 + m.headX) / 3;
    let c = { x: px - t * w, y: s.y, w, h };
    if (c.w > 1.02 || c.h > 1.02) { if (s.shot !== 'place' && s.shot !== 'full') continue; if (c.w > 1.35 || c.h > 1.35) continue; }
    const out = over(c);
    if (still && out > .001) c = intoFrame(c); else if (out > .22) continue;
    if (Math.min(1, c.w) * Math.min(1, c.h) < .17) continue;
    list.push(score({ c, shot: s.shot, key, t }));
  }

  list.push(score({ c: { x: 0, y: 0, w: 1, h: 1 }, shot: feetIn ? 'place' : m.headH > .3 && !(m.hipY < .97 || m.busyY) ? 'close' : 'half', key: whole(a), t: .5, asis: true }));
  if (still) honour(list, seen, (c, exact) => score({ c, shot: seen.shot && seen.shot !== 'scenery' ? seen.shot : 'half', key: seen.key ?? '3:4', t: .5, exact }));
  function score(p) {
    const { c, shot, t } = p, r = [], bottom = c.y + c.h; let v = 0;
    const plus = (n, why) => { v += n; if (why && n > .12) r.push([n, why]); };
    plus(TASTE[scene]?.[shot] ?? (shot === 'place' ? .05 : .15), null);
    plus(({ full: .1, three: .2, half: .2, close: 0, place: .05 })[shot], null);
    // 身后有值得留下的景：把景留全，人和景各占一边，互相呼应
    if (env) { if (shot === 'place') v += .3 * env.worth; else if (shot === 'close' || shot === 'half') v -= .3 * env.worth;
      if (mark) { const gone = Math.max(0, (c.x - mark.x0) / c.w, (mark.x1 - c.x - c.w) / c.w, (c.y - mark.y0) / c.h); v -= Math.min(.6, gone * 4) * env.worth; const u = (m.cx - c.x) / c.w - .5, z = ((mark.x0 + mark.x1) / 2 - c.x) / c.w - .5; if (shot === 'place' && u * z < 0 && Math.abs(u) > .08) v += .2; }
      if (env.peak != null && shot === 'place' && c.y > env.peak - .01) v -= .4 * env.worth;   // 桅杆、塔尖、树顶原本完整，就别切掉
      if (env.dull && shot === 'place') v -= Math.max(0, (env.line - Math.max(0, c.y)) / c.h - .3) * .9;
      if (env.hz != null && shot === 'place') { const q = (env.hz - c.y) / c.h; v += .12 * Math.max(near(q - 1 / 3, .08), near(q - 2 / 3, .08)); }
      if (shot === 'place') { const g = Math.min((m.x0 - c.x) / c.w, (c.x + c.w - m.x1) / c.w); v -= Math.max(0, .06 - g) * 3; } }   // 人贴着画面边，视线会被带出去
    if (m.back) v += { close: -.35, half: .1, place: .15 }[shot] ?? 0;   // 背影没有表情可看，靠身形和前方的景
    // 切在关节上最难看
    const cut = [[m.kneeY, '膝盖'], [m.hipY, '胯'], [m.feetY - bodyH * .04, '脚踝']];
    if (bottom < .995 || m.feetY > 1) for (const [y] of cut) if (y < 1.05) v -= (bottom < .995 ? .7 : .35) * near(bottom - y, .045 * Math.max(.5, bodyH));   // 原片下边就到这里，怪不得裁切
    // 人坐在车上、站在台子上：脚下紧接着还有东西，别把它拦腰切断
    if ((shot === 'full' || shot === 'place') && bottom < .985 && map.meanEdge > 0) { const e = map.edge(Math.max(0, m.x0), bottom, Math.min(1, m.x1), Math.min(1, bottom + .14)) / map.meanEdge; v -= .5 * clamp((e - 1.1) / .6, 0, 1); }
    if (shot === 'place' && !feetIn && m.legsSeen) v -= .5 * near(bottom - m.kneeY, .08);
    // 头顶留白
    const room = (top - c.y) / c.h; v -= room < (up ? -.005 : .025) ? 1 + (0.025 - room) * 6 : shot === 'place' ? near(room - .7, .25) * .5 : Math.max(0, room - .2) * 2.5;
    if (shot === 'close' || shot === 'half') plus(.2 * near((m.eyeY - c.y) / c.h - .33, .12), null);
    // 左右：看向哪边就给哪边留空间；正脸且背景对称才居中
    const pos = ((shot === 'close' || shot === 'half' ? m.headX : m.cx) - c.x) / c.w, look = clamp(m.yaw / .25, -1, 1), sym = symmetry(map, m.cx, .4, 0, m.headTop + .15);
    if (Math.abs(look) > .55) plus(.5 * near(pos - (look > 0 ? .35 : .65), .14), `人偏${look > 0 ? '左' : '右'}一点，给视线前方留出空间`);
    else if (sym > .6) plus(.42 * near(pos - .5, .07), '背景左右对称，人放正中更有力量');
    else if (shot === 'close' && !m.back) plus(.22 * near(pos - .5, .12), '正脸特写，居中最直接');
    else { plus(.3 * Math.max(near(pos - 1 / 3, .06), near(pos - 2 / 3, .06)), '人放在三分线上，画面更耐看'); plus(.14 * near(pos - .5, .06), null); }
    // 空的一侧给安静的那边
    const lf = map.edge(c.x, c.y, Math.max(c.x + .02, m.x0), bottom), rt = map.edge(Math.min(m.x1, c.x + c.w - .02), c.y, c.x + c.w, bottom);
    if (pos < .42) v += clamp((lf - rt) / 60, -.12, .12); if (pos > .58) v += clamp((rt - lf) / 60, -.12, .12);
    // 不切到手臂
    const L = Math.max(0, c.x - m.x0), R = Math.max(0, m.x1 - c.x - c.w); if (shot !== 'close') v -= Math.min(.8, (L + R) / c.w * 5);
    // 手里拿着东西、手在胸前时，下边切在手上很别扭
    if (bottom < .985 && m.handY > m.shoulderY) v -= .45 * near(bottom - m.handY - .02 * Math.max(1, m.headH * 4), Math.max(.05, m.headH * .3)) + (shot === 'close' && bottom < m.handY && m.handY < m.hipY ? .12 : 0);
    if ((shot === 'half' || shot === 'close') && m.busyY + m.headH * .2 > bottom && bottom < .985) v -= m.hands === 2 ? (shot === 'half' ? .6 : .8) : shot === 'half' ? .34 : .2;   // 手上正在做事，把手裁掉就看不懂在干什么；两只手都在忙，更要留
    if (shot === 'half' && feetIn && m.sitting && bottom < m.feetY && bottom > m.feetY - bodyH * .32) v -= .4;   // 盘腿坐着，只差一点就到脚，干脆把脚也留下
    // 头顶本来就顶着画面边，再放大脸会很压迫
    if (room < .03) v -= Math.max(0, m.headH / c.h - .3) * 1.4;
    // 合影里的其他人：要么完整留下，要么完全不要，切掉半个最难看
    for (const g of group) { if (g.stray) { v -= half(c, g) * .28; continue; } const W = g.x1 - g.x0, H = Math.min(1, g.feetY) - g.headTop, w = Math.min(g.x1, c.x + c.w) - Math.max(g.x0, c.x); if (w <= W * .06) { v -= .35 * g.size; continue; } v -= Math.min(.7, ((W - w) / W) * 1.6 + Math.max(0, c.y - g.headTop + .01) / H * 5 + (shot === 'place' || shot === 'full' ? Math.max(0, Math.min(1, g.feetY) - bottom) / H * 4 : 0)) * g.size; }
    // 轻重平衡：抢眼的东西全堆在一边，画面会歪。人偏左时，右边有点内容才稳
    { const l = map.sal(c.x, c.y, c.x + c.w / 2, bottom), q = map.sal(c.x + c.w / 2, c.y, c.x + c.w, bottom), k = (q - l) / (q + l + 1e-6); v -= Math.max(0, Math.abs(k) - .16) * .7; }
    // 似切非切最难受：身体离左右边只差一点点，要么留够空，要么明确切掉
    for (const g of [(m.x0 - c.x) / c.w, (c.x + c.w - m.x1) / c.w]) if (g > -.01 && g < .035) v -= .16 * (1 - Math.abs(g - .012) / .025);
    // 人在画面里该有多大：太满压迫，太小没有主角
    { const f = (Math.min(bottom, m.feetY) - Math.max(c.y, m.headTop)) / c.h, want = { full: [.76, .9], place: env ? [.27, .56] : [.3, .62] }[shot]; if (want) v -= Math.max(0, want[0] - f, f - want[1]) * 1.1; }
    // 边上抢眼的东西、杂乱背景
    const b = border(map, c, m); v -= clamp((b - .8) * .45, -.1, .5);
    if (messy > .3) { if (shot === 'close' || shot === 'half') plus(.3 * messy, '背景比较乱，收紧让人更突出'); if (shot === 'place') v -= .3 * messy; }
    const all = c.w < .93 ? rim(map, m) : 0; if (all - b > .35) plus(Math.min(.25, (all - b) * .25), '去掉了边上抢眼的东西');
    // 裁太狠会糊；需要移动视角也要付出代价
    const all1 = Math.min(1, c.w) * Math.min(1, c.h), area = Math.min(1, all1 / B * (o.zoom ?? 1) ** 2); v -= area < .5 ? (.5 - area) * 2.2 : 0; plus(.15 * Math.min(1, area / .6), null);
    if (all1 > .92 && all1 < .995) v -= .08;   // 只削掉一丁点，看不出区别，不如整幅
    v -= over(c) * 1.6;
    if (seen.shot === shot) v += .25;       // 和取景时给你看的保持一致
    v += (a < 1 ? RATIO[shot] : WIDER)[p.key] ?? 0; v -= slim(p.key, shot === 'full' ? .3 : .5) * (shot === 'place' ? .6 : 1);
    return { ...p, sym, crop: c, score: v, why: r, name: env && shot === 'place' ? '人景' : SHOT[shot].name, lines: Math.abs(pos - .5) < .09 ? 'centre' : 'thirds', kind: 'person' };
  }
  const out = finish(list); for (const p of [out, out.other, ...out.ways]) if (p) p.why = explain(p, m, map, o);
  return out;
}

// 地平线上下是不是倒影：上下对应位置的横向纹理要一致
export function reflect(map, hz) { const { w, h, R } = map, c = hz * h; let xx = 0, yy = 0, xy = 0, n = 0;
  for (let d = 2; d < h * .35; d++) for (let x = 0; x < w; x += 2) { const a = Math.round(c - d), b = Math.round(c + d); if (a < 0 || b >= h) continue; const p = R[a * w + x], q = R[b * w + x]; xx += p * p; yy += q * q; xy += p * q; n++; }
  return n < 60 || xx + yy < n * 60 ? 0 : clamp(xy / Math.sqrt(xx * yy), 0, 1); }

function iou(a, b) { const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); if (w <= 0 || h <= 0) return 0; return w * h / (a.w * a.h + b.w * b.h - w * h); }
// 第二名必须和第一名明显不同，才算“另一种”
export function finish(list) {
  list.sort((a, b) => b.score - a.score);
  const best = list[0] ?? { crop: { x: 0, y: 0, w: 1, h: 1 }, shot: 'scenery', name: '原图', score: 0, lines: 'thirds', kind: 'scenery', why: [] };
  if (!best.why.length) best.why = ['现在的取景已经合适，保留完整画面'];
  if (best.raw != null) list.sort((a, b) => b.raw - a.raw);
  const other = list.find(p => iou(p.crop, best.crop) < .62 && (best.kind === 'scenery' || p.shot !== best.shot)) ?? list.find(p => iou(p.crop, best.crop) < .72);
  // 每种别的比例里最好的一块，拍完可以自己换着看
  const ways = [], v = p => p.raw ?? p.score; for (const p of list) if (p.key && p.key !== 'full' && p.key !== best.key && !p.ask && p !== other && v(p) > v(best) - .75 && ways.length < 3 && ![other, ...ways].some(q => q && q.key === p.key)) ways.push(p);
  return { ...best, other, ways };
}
// 拍的时候看到什么框，成片就按什么框：离那个框越远扣分越多，只有切到人或东西时才会挪
const TRUST = 2, bias = (c, seen) => (seen?.crop ? TRUST * (1 - iou(c, seen.crop)) : 0);
export function honour(list, seen, make) {
  if (!seen?.crop) return; const s = seen.crop; for (const k of [1, 1.05, 1.12, .97]) for (const dx of [0, -.02, .02, -.05, .05]) for (const dy of [0, -.02, .02, -.05, .05]) { const w = s.w * k, h = s.h * k, c = intoFrame({ x: s.x + (s.w - w) / 2 + dx, y: s.y + (s.h - h) / 2 + dy, w, h }); list.push(make(c, k === 1 && !dx && !dy)); }
  for (const p of list) { p.raw = p.score; p.score -= bias(p.crop, seen); if (p.exact) p.score += .12; }
}
// 取景时：先在你框住的画面里挑一块最好的；只有转一下手机明显更好，才让人转。框比画面还大的，转也没用
export function within(plan) {
  const inside = plan(true), turn = plan(false); return over(turn.crop) > .03 && Math.max(turn.crop.w, turn.crop.h) < 1.03 && turn.score > inside.score + (turn.picked ? .03 : .05) ? { ...turn, turn: true, inside: turn.picked ? plan(true, turn) : inside } : inside;   // inside：还没转过去时，现在按下去该怎么裁。你点过主体的，现在的框和转过去以后的框一样大，不会一转就变
}
// 照片转正以后，取景时看到的框、点的主体，都跟着转到新位置
export function spun(seen, q, w, h) { const b = seen?.pick, t = b && turnCrop({ x: b.x0, y: b.y0, w: b.x1 - b.x0, h: b.y1 - b.y0 }, q, w, h); return { ...seen, ...(seen?.crop ? { crop: turnCrop(seen.crop, q, w, h) } : null), ...(t ? { pick: { ...b, x0: t.x, x1: t.x + t.w, y0: t.y, y1: t.y + t.h } } : null) }; }
export function turnCrop(c, q, w, h) {
  const t = q * Math.PI / 180, A = Math.abs(t), C = Math.cos(A), I = Math.sin(A), k = Math.min(w / (w * C + h * I), h / (w * I + h * C)), x = (c.x + c.w / 2 - .5) * w, y = (c.y + c.h / 2 - .5) * h, X = (x * Math.cos(t) - y * Math.sin(t)) / (w * k) + .5, Y = (x * Math.sin(t) + y * Math.cos(t)) / (h * k) + .5, W = c.w / k, H = c.h / k; return intoFrame({ x: X - W / 2, y: Y - H / 2, w: W, h: H });
}
export const same = iou;
export const overflow = over;
export { ASPECT };

// 由手机俯仰推算地平线在画面里的高度。vfov 为画面竖直方向视角（度）
export const horizonFromPitch = (pitch, vfov) => .5 + Math.tan(pitch * Math.PI / 180) / (2 * Math.tan(vfov * Math.PI / 360));

// 小图的亮度，去掉整体明暗和反差。相机自动曝光变了也认得是同一个画面
export function signature(img) {
  const { data: d, width: w, height: h } = img, L = new Float32Array(w * h); let m = 0, q = 0; for (let i = 0; i < L.length; i++) { L[i] = .299 * d[i * 4] + .587 * d[i * 4 + 1] + .114 * d[i * 4 + 2]; m += L[i]; } m /= L.length;
  for (const v of L) q += (v - m) ** 2; q = Math.max(4, Math.sqrt(q / L.length)); for (let i = 0; i < L.length; i++) L[i] = (L[i] - m) / q; return L;
}
// 画面平移估计：当前小灰度图相对参考图移动了多少格。v 是对不上的程度
export function shiftFrom(ref, cur, w, h, last = { x: 0, y: 0 }, r = 4) {
  const X = Math.round(last.x), Y = Math.round(last.y), at = (dx, dy) => { let s = 0, n = 0; for (let y = Math.max(0, dy); y < Math.min(h, h + dy); y += 2) for (let x = Math.max(0, dx); x < Math.min(w, w + dx); x += 2) { s += Math.abs(cur[y * w + x] - ref[(y - dy) * w + x - dx]); n++; } return n > w * h * .08 ? s / n : Infinity; };
  let best = { v: Infinity, x: X, y: Y }; for (let dy = Y - r; dy <= Y + r; dy++) for (let dx = X - r; dx <= X + r; dx++) { const v = at(dx, dy); if (v < best.v) best = { v, x: dx, y: dy }; }
  if (best.v === Infinity) return best; const sub = (p, q) => { const k = Math.max(p, q) - best.v; return k > 0 && Number.isFinite(k) ? (p - q) / 2 / k : 0; };   // 两边哪边更像，就往哪边偏一点
  return { v: best.v, x: best.x + sub(at(best.x - 1, best.y), at(best.x + 1, best.y)), y: best.y + sub(at(best.x, best.y - 1), at(best.x, best.y + 1)) };
}

// 骨骼结果能不能用来取景：太小的多半是误认，或者只是路人
export const usable = m => (m.conf ?? 1) > .5 && !m.noHead && m.headH > .035 && m.headH < .95 && Math.min(1, m.feetY) - Math.max(0, m.headTop) > .16 && m.cx > 0 && m.cx < 1 && m.headX > 0 && m.headX < 1;
