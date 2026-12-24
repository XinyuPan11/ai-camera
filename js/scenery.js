// 没有人的画面怎么裁：物件、美食、动物先保证主体完整、大小合适；风景、建筑先看地平线、天空和对称。
// 和人像一样：列出候选、打分、挑最好的，理由全部来自量出来的数。纯函数。
import { half, ASPECT, SYM, near, pc, border, tidy, symmetry, reflect, finish, intoFrame, overflow, content, emptied, honour, whole, suits, slim, most } from './compose.js';
import { KINDS } from './kinds.js';
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), FULL = { x: 0, y: 0, w: 1, h: 1 };

// ---------- 天空 ----------
// 从画面顶端往下“漫”：颜色像天、没有跨过硬边的地方都算天空。img 是小图
export function findSky(img, map) {
  const { data: d, width: w, height: h } = img, n = w * h, ok = new Uint8Array(n), sky = new Uint8Array(n), q = [];
  for (let i = 0; i < n; i++) { const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2], mx = Math.max(r, g, b), s = mx ? (mx - Math.min(r, g, b)) / mx : 0, L = map.L[i];
    ok[i] = (b >= r - 4 && b >= g - 8 && L > 45 && s > .1) || (s < .2 && L > 125) || (r > g && g > b * .85 && L > 120 && s < .62 && i < n * .7) ? 1 : 0; }
  const step = (i, j) => Math.abs(map.L[i] - map.L[j]) < 26; for (let x = 0; x < w; x++) for (const y of [0, 1, 2]) if (ok[y * w + x] && !sky[y * w + x]) { sky[y * w + x] = 1; q.push(y * w + x); }
  for (let j = 0; j < q.length; j++) { const i = q[j], x = i % w; for (const [t, k] of [[i - 1, x > 0], [i + 1, x < w - 1], [i + w, i < n - w], [i - w, i >= w]]) if (k && !sky[t] && ok[t] && step(i, t)) { sky[t] = 1; q.push(t); } }
  // 蓝天连着蓝海时会一路漫到岸边。横贯画面、下面突然更暗的那条线才是海平线，从那里截断
  let sea = null; { let best = 0; for (let y = Math.max(3, Math.round(h * .06)); y < h - 3; y++) { let c = 0, s = 0, m = 0; for (let x = 0; x < w; x++) { const i = (y - 2) * w + x, j = (y + 2) * w + x; if (!sky[i] || !sky[j]) continue; m++; const v = map.L[i] - map.L[j]; if (v > 6) { c++; s += v; } } if (m > w * .7 && c > m * .88 && s / c > 9 && s / c > best) { best = s / c; sea = y; } }
    if (sea != null) { for (let i = sea * w; i < n; i++) sky[i] = 0; q.length = 0; for (let i = 0; i < n; i++) if (sky[i]) q.push(i); } }
  const cover = q.length / n; if (cover < .06 || cover > .92) return null;
  let sum = 0, sat = 0, blue = 0, blown = 0, sq = 0, e = 0; const line = [];
  for (const i of q) { const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2], mx = Math.max(r, g, b); sum += map.L[i]; sq += map.L[i] ** 2; sat += mx ? (mx - Math.min(r, g, b)) / mx : 0; blue += b > r + 12; blown += Math.min(r, g, b) > 246; }
  for (let x = 0; x < w; x++) { let y = 0; while (y < h && sky[y * w + x]) y++; line.push(y / h); } const mean = line.reduce((a, b) => a + b) / w, peak = spire(line, mean), dev = Math.sqrt(line.reduce((a, b) => a + (b - mean) ** 2, 0) / w);
  for (const i of q) if (i > w && i % w) e += Math.abs(map.L[i] - map.L[i - 1]); const N = q.length, L = sum / N;
  return { mask: { data: Uint8Array.from(sky, v => v * 255), width: w, height: h }, cover, line: mean, peak, sea: sea != null ? sea / h : dev < .02 && cover > mean * .95 ? mean : null, flat: dev < .035, L: L / 255, sat: sat / N, blue: blue / N, blown: blown / N, dev: Math.sqrt(Math.max(0, sq / N - L * L)) / 255, busy: e / N / 255 };
}
// 伸进天空、又完整留在画面里的最高处（桅杆、塔尖、树顶）。碰到画面上边的不算
function spire(line, mean) {
  let top = null; for (let x = 0; x < line.length; x++) { if (line[x] >= mean * .85) continue; let e = x, lo = 1; while (e < line.length && line[e] < mean * .85) lo = Math.min(lo, line[e++]); if (lo > .015 && (top == null || lo < top)) top = lo; x = e; }
  return top;
}
// 天空有没有内容：一片白、没有云的天空只是空白
// 地平线在哪。离天空下沿很远的横线多半是近处的木头、路沿、栏杆，不算
export const skyline = (sky, map) => sky?.sea ?? (map.horizon != null && !(sky && map.horizon - sky.line > .22) ? map.horizon : sky?.flat ? sky.line : null);
export const dull = sky => !!sky && sky.blue < .3 && sky.sat < .16 && sky.dev < .085;

const KEYS = a => (a < 1 ? ['3:4', '4:5', '2:3', '1:1', '4:3', '3:2', '16:9', '9:16'] : ['4:3', '3:2', '1:1', '4:5', '16:9']), WIDE = ['4:3', '3:2', '16:9'];
// 东西只被画面一边切掉一截、另一边还空着：转一下手机就能拍完整。b 主体外框，返回该往哪边转多少
export function spill(b) {
  const at = [b.x0 <= .012, b.x1 >= .988, b.y0 <= .012, b.y1 >= .988]; if (at.filter(Boolean).length !== 1) return null; const i = at.indexOf(true), gap = [1 - b.x1, b.x0, 1 - b.y1, b.y0][i]; if (gap < .14) return null;
  const s = clamp(gap - .06, .08, .2); return { x: i === 0 ? -s : i === 1 ? s : 0, y: i === 2 ? -s : i === 3 ? s : 0, side: ['左边', '右边', '上面', '下面'][i], way: ['往左转', '往右转', '往上抬', '往下压'][i] };
}
const FOLLOW = ['pet', 'car', 'exhibit', 'thing'];
// o：{aspect, kind, sub 主体, sky, still 是否已拍完, seen, zoom, horizon}
export function planScene(map, o) {
  // picked：主体是你点的。它一定是主角，构图围着它转；宁可请你转一下手机，也少裁
  const { aspect: a, sub, sky, still = false, seen = {}, prior } = o, picked = !!sub?.picked, kind = picked ? { ...o.kind, flat: false, whole: false } : o.kind, now0 = picked ? Math.max(sub.box.x1 - sub.box.x0, sub.box.y1 - sub.box.y0) : 0, base = KINDS[kind.id], K = { ...base, ...(picked ? { solo: 1, whole: 0, edge: .04, centre: base.solo ? base.centre : .2, fill: [clamp(now0 * 1.15, .3, .6), .88], view: `你点的${base.solo && !['它', '主体'].includes(base.noun) ? base.noun : '这一样'}是主角` } : null), ...(kind.flat ? { fill: [.84, .97], edge: .015, centre: .5, noun: '画', view: '这张看画本身' } : null) }, solo = !!(K.solo && sub), vague = solo && !picked && !kind.flat && sub.sure < .7, G = v => .45 * v, b = vague ? { x0: Math.max(0, sub.box.x0 - G(sub.box.x1 - sub.box.x0)), x1: Math.min(1, sub.box.x1 + G(sub.box.x1 - sub.box.x0)), y0: Math.max(0, sub.box.y0 - G(sub.box.y1 - sub.box.y0)), y1: Math.min(1, sub.box.y1 + G(sub.box.y1 - sub.box.y0)) } : sub?.box, list = [];
  // 画：外框找得准（方方正正一大块）才裁到画框，找不准就保留完整画面，不冒险切画
  const square = b && sub.cover / ((b.x1 - b.x0) * (b.y1 - b.y0)) > .8 && sub.cover > .15;
  if (kind.flat && !square) return { crop: FULL, shot: 'scenery', kind: 'scenery', name: K.name, lines: 'centre', score: 0, key: 'full', why: [K.view, '画要完整，画框也留着，所以不裁'] };
  if (K.whole) return { crop: FULL, shot: 'scenery', kind: 'scenery', name: K.name, lines: 'thirds', score: 0, key: 'full', why: [K.view, '文字要完整，所以不裁'] };
  const hz = o.horizon ?? skyline(sky, map), blank = dull(sky), level = hz != null && kind.id !== 'building' && kind.id !== 'room', mirror = hz != null ? reflect(map, hz) : 0;
  const rich = (y0, y1) => (y1 - y0 < .05 ? 0 : map.edge(0, y0, 1, y1)), up = hz != null ? (blank ? 0 : rich(0, hz) + (sky ? sky.dev * 60 + sky.sat * 16 : 0)) : 0, down = hz != null ? rich(hz, 1) : 0;
  // 一盘菜、一片花已经铺到左右两边外面去了：拍的是质感，再收紧也不算切坏
  const lush = solo && b.x0 <= .012 && b.x1 >= .988 && ['food', 'flower'].includes(kind.id) ? .15 : 1;
  const own = b ? symmetry(map, sub.x, Math.min((b.x1 - b.x0) / 2, sub.x, 1 - sub.x), b.y0, b.y1) : 0;
  // 哪里真有东西：天空单独算，白茫茫的不算内容，有颜色有云的算
  const C = map.C.slice(); if (sky) for (let i = 0; i < C.length; i++) if (sky.mask.data[i]) C[i] = blank ? C[i] * .3 : Math.max(C[i], .55); const k = content(C, map.w, map.h), top = most(k, a), r = b && (solo || kind.id === 'building' && sub.cover > .08) ? (b.x1 - b.x0) * a / (b.y1 - b.y0) : null;
  const push = (c, key) => { const out = overflow(c); if (still && out > .001) c = intoFrame(c); else if (out > (picked ? .36 : solo ? .2 : .12)) return; if (Math.min(1, c.w) * Math.min(1, c.h) < (solo ? .2 : .4)) return; list.push(score({ c, key })); };
  if (solo) {
    const bw = b.x1 - b.x0, bh = b.y1 - b.y0, bx = (b.x0 + b.x1) / 2, by = (b.y0 + b.y1) / 2, [lo, hi] = K.fill;
    if (picked && !still) for (const u of [1 / 3, .5, 2 / 3]) for (const v of [.42, .5, .58]) push({ x: bx - u, y: by - v, w: 1, h: 1 }, whole(a));
    for (const key of KEYS(a)) for (const f of [lo - .1, lo, (lo + hi) / 2, hi]) { const A = ASPECT[key], h = Math.max(bh / f, bw / f * a / A), w = h * A / a; if (w > 1.3 || h > 1.3) continue; for (const u of [1 / 3, .42, .5, .58, 2 / 3]) for (const v of [.44, .5, .56]) push({ x: bx - u * w, y: by - v * h, w, h }, key); }
  }
  if (!solo || sub.cover > .4) for (const key of KEYS(a)) for (const s of [1, .92, .84, .76, .68]) { const r = ASPECT[key] / a, w = s * Math.min(1, r), h = w / r, m = still || solo ? 0 : .1;
    for (let y = -m; y <= 1 - h + m + 1e-6; y += Math.max(.03, (1 - h + 2 * m) / 9)) for (let x = -m; x <= 1 - w + m + 1e-6; x += Math.max(.03, (1 - w + 2 * m) / 9)) push({ x, y, w, h }, key); }
  list.push(score({ c: FULL, key: whole(a) }));
  if (still) honour(list, seen, (c, exact) => score({ c, key: seen.key ?? '3:4', exact }));
  else if (sub && !kind.flat && (solo ? FOLLOW.includes(kind.id) && sub.sure >= .7 : kind.id !== 'building' && kind.id !== 'room' && sub.sure >= .85 && sub.cover > .012 && sub.cover < .2 && sub.box.x1 - sub.box.x0 < .45)) { const g = spill(sub.box); if (g) list.push({ ...score({ c: { x: g.x, y: g.y, w: 1, h: 1 }, key: whole(a) }), score: 9, ask: `${solo ? '它' : '最显眼的那个'}的${g.side}在画面外，${g.way}一点就完整了` }); }

  function score(p) {
    const { c } = p; let v = 0, big = 0, lines = 'thirds', sym = 0; const right = c.x + c.w, bottom = c.y + c.h, all = Math.min(1, c.w) * Math.min(1, c.h), area = Math.min(1, all / top.B * (o.zoom ?? 1) ** 2), f1 = Math.min(1, all / top.B), kept = Math.min(1, k.kept(c) / top.K);
    if (b) {   // 主体不能被切；原来就贴着画面边的那一侧除外
      const M = [[b.x0 <= .012, (b.x0 - c.x) / c.w, c.x], [b.x1 >= .988, (right - b.x1) / c.w, 1 - right], [b.y0 <= .012, (b.y0 - c.y) / c.h, c.y], [b.y1 >= .988, (bottom - b.y1) / c.h, 1 - bottom]], need = K.edge, free = [];
      for (const [cut, m, gone] of M) { if (cut) { v -= Math.max(0, gone) * (solo ? 3 * lush : 1); continue; } free.push(m); v -= clamp((need - m) * (solo ? 16 : sub.cover > .04 ? 9 : 3), 0, 1.4) * lush; }
      const f = Math.max((b.x1 - b.x0) / c.w, (b.y1 - b.y0) / c.h); if (solo || sub.cover > .05) v -= Math.max(0, K.fill[0] - f, f - K.fill[1]) * (solo ? 1.5 * lush : .3); big = f;
      if (picked && prior) v += (prior.key === p.key ? .12 : 0) - Math.min(.5, Math.abs(Math.log(f / prior.big)) * 1.2);   // 你照着上一个框转过来的，框就别忽大忽小
      if (solo && sub.loose) { const q = sub.loose; v -= Math.min(1, (Math.max(0, c.x - q.x0) + Math.max(0, q.x1 - right) + Math.max(0, c.y - q.y0) + Math.max(0, q.y1 - bottom)) * 3) * lush; }
      const x = (sub.x - c.x) / c.w, y = ((b.y0 + b.y1) / 2 - c.y) / c.h;
      if (solo) {
        const mid = K.centre + .3 * clamp((own - .45) / .3), P = picked ? 1.5 : 1; v += P * mid * near((b.x0 + b.x1 - 2 * c.x) / c.w / 2 - .5, .09); v += P * .26 * Math.max(near(x - 1 / 3, .08), near(x - 2 / 3, .08)) * (f < .75 ? 1 : .2); v += P * .16 * near(y - .52, .13);
        // 四周留白均匀，看着才稳
        if (free.length === 4) v += .14 * (near(M[0][1] - M[1][1], .1) + near(M[2][1] - M[3][1], .12)) * (mid > .3 ? 1 : .4);
        const lf = map.edge(Math.max(0, c.x), c.y, Math.max(c.x + .02, b.x0), bottom), rt = map.edge(Math.min(b.x1, right - .02), c.y, right, bottom); if (x < .45) v += clamp((lf - rt) / 70, -.1, .1); if (x > .55) v += clamp((rt - lf) / 70, -.1, .1);
      } else if (sub.cover < .3) v += .34 * near(Math.min(...[1 / 3, 2 / 3].flatMap(s => [1 / 3, 2 / 3, .5].map(t => Math.hypot(x - s, (y - t) * .7)))), .2) * (hz == null || sub.cover > .01 ? 1 : .5) + K.centre * near(x - .5, .07);
    }
    if (!solo) {
      sym = symmetry(map, c.x + c.w / 2, c.w / 2, Math.max(0, c.y), bottom); if (sym > SYM) { v += .6 * sym; lines = 'centre'; }
      if (level && hz > c.y + .06 * c.h && hz < c.y + .94 * c.h) { const q = (hz - c.y) / c.h; if (mirror > .55) v += .5 * near(q - .5, .08); else { v += .5 * near(q - (up > down * 1.15 ? .67 : .33), .15); v -= .28 * near(q - .5, .06); } }
      if (sky && blank) v -= Math.max(0, (Math.min(bottom, sky.line) - Math.max(0, c.y)) / c.h - .22) * 1.1;   // 白茫茫的天空少留一点
      // 裁得值不值：丢掉的要是空的，留下的要是内容。丢掉一成内容，比丢掉一成空地贵得多
      v += 1.25 * (kept - f1) - .12 * (1 - f1) - .3 * (1 - kept);
      // 横着铺开的景用横幅，视线往两边走；没有地平线的，不硬裁成细长条
      if (level && hz > .08 && hz < .92 && mirror < .55) v += WIDE.includes(p.key) ? .06 : -slim(p.key); else v -= slim(p.key, r ?? undefined); if (r) v += .1 * suits(p.key, r);
    } else { v += .5 * (kept - f1); if (Math.abs((b.x0 + b.x1) / 2 - c.x - c.w / 2) < .07 * c.w) { lines = 'centre'; if (p.key === '1:1') v += .05; } v += .22 * suits(p.key, r) - slim(p.key, r); }
    if (sky?.peak != null && c.y > sky.peak - .01) v -= solo ? .22 : .3;   // 塔尖、灯塔、桅杆原本完整，就别切掉一截
    if (sky?.sea != null && c.y > sky.sea - .03) v -= .4;   // 海平线要留着，不然看不出是海
    for (const g of o.people ?? []) v -= half(c, g) * .3;
    if (all > .86 && all < .995) v -= .08;   // 只削掉一丁点，看不出区别，不如整幅
    v -= clamp((border(map, c, null) - .8) * (solo ? .55 * lush : .26), -.06, .5); { const lo = picked ? .3 : .5; v -= area < lo ? (lo - area) * (solo ? 1.5 : 1.8) : 0; }   // 裁太小就糊了；你亲手点的主体，可以裁得再紧一点
     v -= overflow(c) * (picked ? .45 : 1.4);
    if (seen.key === p.key) v += .12; if (p.key === (a < 1 ? '3:4' : '4:3')) v += .05;
    return { ...p, crop: c, score: v, sym, lines, ...(picked ? { picked, big, spot: spot(c) } : null), shot: 'scenery', kind: 'scenery', name: K.name, why: [] };
  }
  const out = finish(list); for (const p of [out, out.other, ...out.ways]) if (p) p.why = tell(p);
  return out;

  // 你点的主体会落在画面的哪里
  function spot(c) { const x = ((b.x0 + b.x1) / 2 - c.x) / c.w; return Math.abs(x - .5) < .09 ? '让你点的主体落在正中间' : Math.abs(x - 1 / 3) < .08 ? '让你点的主体落在左边三分之一处，右边留空' : Math.abs(x - 2 / 3) < .08 ? '让你点的主体落在右边三分之一处，左边留空' : '把你点的主体摆到更合适的位置'; }
  function tell(p) {
    if (p.ask) return [K.view, p.ask];
    const c = intoFrame(p.crop), cut = c.w * c.h < .93, r = [], add = (w, t) => r.push([w, t]), N = K.noun, right = c.x + c.w, bottom = c.y + c.h, L = K.solo && !sub ? kind.whole ? `${N}铺满了整个画面，哪一处都不多余，所以不裁` : '没有特别突出的主体，先保留完整画面' : null; if (L) return [K.view, L];
    tidy(map, c, add); if ((o.people ?? []).some(g => half(FULL, g) > .4 && !half(c, g))) add(.5, '边上只露出半个的路人裁掉了');
    { const t = cut && emptied(k, c, p.key); if (t) add(.62, t); }
    if (b) {
      const size = k => Math.max((Math.min(b.x1, k.x + k.w) - Math.max(b.x0, k.x)) / k.w, (Math.min(b.y1, k.y + k.h) - Math.max(b.y0, k.y)) / k.h), was = size(FULL), now = size(c), x = (sub.x - c.x) / c.w, gap = [(b.x0 - c.x) / c.w, (right - b.x1) / c.w];
      if (solo) {
        if (vague) { add(.8, cut ? `${N}有些地方和背景混在一起，四周多留一些，免得切到` : `${N}有些地方和背景混在一起，裁了容易切到，所以留全`); return [K.view, ...r.sort((x, y) => y[0] - x[0]).slice(0, 2).map(x => x[1])]; }
        if (cut && now - was > .08) add(.6 + (now - was), `${N}从占画面 ${pc(was)} 放大到 ${pc(now)}，一眼先看到${N === '它' ? '' : '它'}`.replace(/先看到$/, '先看到它'));
        if (Math.min(...gap) > .01 && Math.abs(gap[0] - gap[1]) < .05 && Math.abs(x - .5) < .1) add(.5, `${own > .55 ? `${N}左右对称，放在正中，` : ''}左右各留 ${pc((gap[0] + gap[1]) / 2)} 的空，重心是稳的${p.key === '1:1' ? '，方形画幅最合适' : ''}`);
        else if ((x < .43 || x > .57) && (x < .5 ? gap[1] : gap[0]) > .12) { const lf = map.edge(c.x, c.y, Math.max(c.x + .02, b.x0), bottom), rt = map.edge(Math.min(b.x1, right - .02), c.y, right, bottom); add(.45, `${N}偏${x < .5 ? '左' : '右'}一点，${x < .5 ? '右' : '左'}边${(x < .5 ? rt < lf : lf < rt) ? '更干净，' : ''}留出 ${pc(x < .5 ? gap[1] : gap[0])} 的空，画面有呼吸感`); }
        if (!cut) add(.7, now >= K.fill[0] - .06 ? `${N}占画面 ${pc(now)}，大小已经合适，不用裁` : `它旁边的部分也是内容，再裁就不完整了，所以留全`);
        else if (!r.length) add(.4, `${N}占到画面的 ${pc(now)}，裁掉的是四周 ${pc(1 - c.w * c.h)} 用不上的地方`);
      } else if (sub.cover < .3 && sub.cover > .003 && (Math.abs(x - 1 / 3) < .07 || Math.abs(x - 2 / 3) < .07)) add(.42, `最显眼的${sub.cover < .05 ? '那一处' : N}落在${x < .5 ? '左' : '右'}三分线上，视线有落脚的地方`);
      else if (kind.id === 'building' && now - was > .06 && cut) add(.5, `${N}从占画面 ${pc(was)} 放大到 ${pc(now)}`);
    }
    if (!solo) {
      if (p.sym > SYM) add(.75, `左右相似度 ${pc(p.sym)}，把对称轴放在正中，最有秩序感`);
      if (level && hz > c.y + .06 * c.h && hz < bottom - .06 * c.h) { const q = (hz - c.y) / c.h, moved = Math.abs(q - hz) > .035, from = moved ? `从 ${pc(hz)} 移到 ${pc(q)}` : `在 ${pc(q)}`;
        if (mirror > .55 && Math.abs(q - .5) < .08) add(.7, `水面倒影和岸上相似度 ${pc(mirror)}，水线放正中，上下呼应`); else if (q > .56) add(.6, `地平线${from} 的高度，天空有${sky?.blue > .4 ? '颜色' : '层次'}，多留给它`); else if (q < .45) add(.6, `地平线${from} 的高度，${blank ? '天空是一片白，少留一点' : '地面的内容更多，多留给它'}`); }
      else if (sky && blank && sky.line > .15) { const q0 = sky.line, q1 = Math.max(0, sky.line - c.y) / c.h; if (q0 - q1 > .05) add(.6, `天空是一片白、没有内容，从占 ${pc(q0)} 收到 ${pc(q1)}`); }
      if (cut && a < 1 && WIDE.includes(p.key) && level) add(.5, `景是横着铺开的，用 ${p.key} 的横幅，视线能往两边走`);
      if (!cut) add(.35, '远近和左右的分量都合适，不用裁');
      else if (!r.length) { const A = c.w * c.h, left = Math.min(1, map.sal(c.x, c.y, right, bottom) / map.mean * A); add(.3, `收掉边上 ${pc(1 - A)}，抢眼的内容还留着 ${pc(left)}，画面更紧凑`); }
    }
    return [K.view, ...r.sort((x, y) => y[0] - x[0]).slice(0, 3).map(x => x[1])];
  }
}

// ---------- 竖线校正 ----------
// 仰拍时楼会往后倒。从画面里的竖线估计手机仰了多少度、歪了多少度，用来把竖线摆直。
// img：小图；vfov：画面上下的视角；gyro：手机记录的俯仰（可为空）
export function leaning(img, vfov, gyro = null) {
  const { data: d, width: w, height: h } = img, L = (x, y) => { const i = (y * w + x) * 4; return .299 * d[i] + .587 * d[i + 1] + .114 * d[i + 2]; }, f = .5 / Math.tan(vfov * Math.PI / 360), pts = [];
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const gx = L(x + 1, y - 1) + 2 * L(x + 1, y) + L(x + 1, y + 1) - L(x - 1, y - 1) - 2 * L(x - 1, y) - L(x - 1, y + 1), gy = L(x - 1, y + 1) + 2 * L(x, y + 1) + L(x + 1, y + 1) - L(x - 1, y - 1) - 2 * L(x, y - 1) - L(x + 1, y - 1), g = Math.hypot(gx, gy); if (g > 70 && Math.abs(gy) < Math.abs(gx) * .5) pts.push([(x - w / 2) / h, (y - h / 2) / h, Math.atan(-gy / gx), Math.min(300, g)]); }
  if (pts.length < w * h * .012) return null; const S = 1.1 * Math.PI / 180;
  const score = (pitch, roll) => { const t = Math.tan(pitch * Math.PI / 180) / f, r = roll * Math.PI / 180; let s = 0; for (const [x, y, a, g] of pts) { const e = a - r - Math.atan2(x * t, 1 + y * t); s += g * Math.exp(-e * e / (2 * S * S)); } return s; };
  let best = { v: -1 }; const base = score(0, 0), lo = gyro == null ? -14 : Math.max(-20, gyro - 5), hi = gyro == null ? 24 : Math.min(26, gyro + 5);
  for (let p = lo; p <= hi; p++) for (let r = -4; r <= 4; r++) { const v = score(p, r) * (1 - Math.abs(p) * .004 - Math.abs(r) * .012); if (v > best.v) best = { v, pitch: p, roll: r }; }
  const all = pts.reduce((a, q) => a + q[3], 0); best.sure = best.v / all; best.gain = best.v / Math.max(base, 1e-6); return best;
}

// 海面、湖面拍歪了几度。平时手机的陀螺仪已经记下倾斜，这里只在它没记录到时用。返回要顺时针转回来的度数，拿不准返回 0
// 只敢信水面：山坡、草地、路沿、岸线本来就会斜，日常照试下来最容易认错；房子、屋里、街上另看竖线（leaning）
// 估出角度后再验：转回去应当是平的；再故意多转 2 度、4 度，估出来的也应当跟着变。验不过就不动
export function crooked(img, max = 6) {
  const { data: d, width: w, height: h } = img, L = new Float32Array(w * h); for (let i = 0; i < L.length; i++) L[i] = .299 * d[i * 4] + .587 * d[i * 4 + 1] + .114 * d[i * 4 + 2];
  const spin = q => { if (!q) return L; const t = q * Math.PI / 180, c = Math.cos(t), s = Math.sin(t), o = new Float32Array(w * h).fill(NaN); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const X = x - w / 2, Y = y - h / 2, u = X * c + Y * s + w / 2, v = -X * s + Y * c + h / 2, a = Math.floor(u), b = Math.floor(v); if (a < 0 || b < 0 || a >= w - 1 || b >= h - 1) continue; const f = u - a, g = v - b, i = b * w + a; o[y * w + x] = (L[i] * (1 - f) + L[i + 1] * f) * (1 - g) + (L[i + w] * (1 - f) + L[i + w + 1] * f) * g; } return o; };
  const look = P => flatLine(P, w, h);
  const r = look(L); if (r == null || Math.abs(r) < 1.8 || Math.abs(r) > max) return 0;   // 不到两度看不太出来，也最容易估错
  for (const [q, tol] of [[-r, .8], [-r + 2, 1.05], [-r - 2, 1.05], [-r + 4, 1.05], [-r - 4, 1.05]]) { const e = look(spin(q)); if (e == null || Math.abs(e - (r + q)) > tol) return 0; }
  return -r;
}
// 地平线斜了几度。真正的地平线：分成五段，每段都在同一条线上、朝同一个方向变亮或变暗。
// 一张图里有好几条横贯的线时听最上面那条：近处的岸线、路沿本来就会斜
function flatLine(L, w, h) {
  // 逐列核对：八成以上的列，在这条线上下真的有明暗差
  const solid = (t, y, s) => { let c = 0, m = 0; for (let x = 0; x < w; x++) { const q = Math.round(y + (x - w / 2) * t); if (q < 2 || q >= h - 2) continue; const v = (L[(q + 2) * w + x] - L[(q - 2) * w + x]) * s; if (v !== v) continue; m++; if (v > 6) c++; } return m > w * .75 ? c / m : 0; };
  const busy = new Uint16Array(w * (h + 1)); for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) { const i = y * w + x, on = x > 0 && x < w - 1 && y > 0 && y < h - 1 && Math.abs(L[i + 1] - L[i - 1]) + Math.abs(L[i + w] - L[i - w]) > 30; busy[(y + 1) * w + x] = busy[i] + (on ? 1 : 0); }
  const calm = (t, y) => { let s = 0, a = 0; for (let x = 0; x < w; x++) { const q = Math.max(0, Math.min(h, Math.round(y + (x - w / 2) * t) - 2)); s += busy[q * w + x]; a += q; } return !a || s / a < .12; };   // 线的上方要是干净的天
  const n = 5, hit = []; for (let r = -9; r <= 9; r += .5) { const t = Math.tan(r * Math.PI / 180), P = Array.from({ length: n }, () => new Float32Array(h).fill(NaN));
    for (let k = 0; k < n; k++) { const x0 = Math.floor(w * (.04 + .92 * k / n)), x1 = w * (.04 + .92 * (k + 1) / n); for (let y = 0; y < h; y++) { let s = 0, c = 0; for (let x = x0; x < x1; x++) { const q = y + (x - w / 2) * t, a = Math.floor(q), f = q - a; if (a < 0 || a >= h - 1) continue; const v = L[a * w + x] * (1 - f) + L[(a + 1) * w + x] * f; if (v === v) { s += v; c++; } } if (c > (x1 - x0) * .6) P[k][y] = s / c; } }
    for (let y = Math.round(h * .06); y < h * .7; y++) { const g = P.map(p => p[y + 1] - p[y - 1]).filter(v => v === v); if (g.length < 4) continue; const s = Math.sign(g[0]); if (g.some(v => Math.sign(v) !== s)) continue; const a = g.map(Math.abs).sort((p, q) => p - q), v = a[0] * .5 + a[1] * .5; if (v > 7 && solid(t, y, s) > .8 && calm(t, y)) hit.push({ r, y, v }); } }
  if (!hit.length) return null; const y0 = Math.min(...hit.map(q => q.y)), near = hit.filter(q => q.y < y0 + h * .07), b = near.reduce((a, q) => (q.v > a.v ? q : a)), far = Math.max(0, ...near.filter(q => Math.abs(q.r - b.r) >= 3).map(q => q.v));
  return b.v > far * 1.1 && Math.abs(b.r) < 8.4 ? b.r : null;   // 只有这个角度明显最清楚才算
}
