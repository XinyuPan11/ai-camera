// 你点哪里，哪里就是主体。先当场出一个方框，再认出那样东西的轮廓，方框贴上去，之后一直跟着它。
import { raw, N } from './subject.js';
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

// 还没认出来（或者认不出来）时的方框：以点的位置为中心，边长是画面短边的三成
export function square(p, aspect, k = .3) { const w = aspect < 1 ? k : k / aspect, h = w * aspect; return { x0: clamp(p.x - w / 2, 0, 1 - w), y0: clamp(p.y - h / 2, 0, 1 - h), x1: clamp(p.x - w / 2, 0, 1 - w) + w, y1: clamp(p.y - h / 2, 0, 1 - h) + h }; }

// 轮廓图里，点的位置（或紧挨着）属于哪一块。返回这一块的外框、有多大、有多肯定、碰到几条边。纯函数
export function pieceAt(d, w, h, x, y, reach = .05) {
  const cx = clamp(Math.round(x * w), 0, w - 1), cy = clamp(Math.round(y * h), 0, h - 1), R = Math.round(reach * w); let s = -1, best = 1e9;
  for (let j = Math.max(0, cy - R); j <= Math.min(h - 1, cy + R); j++) for (let i = Math.max(0, cx - R); i <= Math.min(w - 1, cx + R); i++) { const q = (i - cx) ** 2 + (j - cy) ** 2; if (q <= R * R && q < best && d[j * w + i] >= 128) { best = q; s = j * w + i; } }
  if (s < 0) return null; const keep = new Uint8Array(w * h), px = [s]; keep[s] = 1; let x0 = w, x1 = 0, y0 = h, y1 = 0, sx = 0, sy = 0, t = 0;
  for (let k = 0; k < px.length; k++) { const p = px[k], i = p % w, j = p / w | 0; if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j; sx += i; sy += j; t += d[p]; for (const [q, ok] of [[p - 1, i > 0], [p + 1, i < w - 1], [p - w, j > 0], [p + w, j < h - 1]]) if (ok && !keep[q] && d[q] >= 128) { keep[q] = 1; px.push(q); } }
  const n = px.length; if (n < w * h * .002) return null;
  return { box: { x0: x0 / w, x1: (x1 + 1) / w, y0: y0 / h, y1: (y1 + 1) / h }, x: sx / n / w, y: sy / n / h, cover: n / w / h, mean: t / n / 255, keep, edges: [x0 <= 2, x1 >= w - 3, y0 <= 2, y1 >= h - 3] };
}
// 在哪几块画面里找：先看点附近一大块（八成宽，试下来最准，多半看这一眼就够），拿不准再看整张、再凑近。窗口是正方形，靠着画面边时往里挪
export function windows(p, aspect) { return [.8, 1, .6, .33, .67, .47].map(k => { if (k === 1) return { x: 0, y: 0, w: 1, h: 1 }; const w = aspect < 1 ? k : k / aspect, h = Math.min(1, w * aspect); return { x: clamp(p.x - w / 2, 0, 1 - w), y: clamp(p.y - h / 2, 0, 1 - h), w, h }; }); }
const inside = (a, b) => { const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0); return w > 0 && h > 0 ? w * h / ((a.x1 - a.x0) * (a.y1 - a.y0)) : 0; };
export const overlap = (a, b) => { const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0); if (w <= 0 || h <= 0) return 0; const i = w * h; return i / ((a.x1 - a.x0) * (a.y1 - a.y0) + (b.x1 - b.x0) * (b.y1 - b.y0) - i); };
// 窗口里认出的一块，换算回整个画面。窗口边切到它（而那条边不是画面自己的边）说明它比窗口大，这一眼不算数
function lift(q, win) {
  const X = v => win.x + v * win.w, Y = v => win.y + v * win.h, open = [win.x > .004, win.x + win.w < .996, win.y > .004, win.y + win.h < .996], cut = q.edges.filter((v, i) => v && open[i]).length;
  return { ...q, win, box: { x0: X(q.box.x0), x1: X(q.box.x1), y0: Y(q.box.y0), y1: Y(q.box.y1) }, x: X(q.x), y: Y(q.y), cover: q.cover * win.w * win.h, fill: q.cover, cut };
}
// 几眼里挑哪一眼。被窗口切到的、和别的东西连成一大片的，都往后排；结结实实一整块的（一辆车、一个箱子）大也没关系
export function best(list, p) {
  let top = null; const size = q => Math.max(q.box.x1 - q.box.x0, q.box.y1 - q.box.y0); for (const q of list) if (q) { const b = q.box, hit = p.x >= b.x0 - .01 && p.x <= b.x1 + .01 && p.y >= b.y0 - .01 && p.y <= b.y1 + .01; if (!hit) continue; const z = size(q), v = q.mean - q.cut * (.25 + Math.max(0, .8 - q.win.w) * .4) - Math.max(0, z - .6) * (q.cover > .65 * (b.x1 - b.x0) * (b.y1 - b.y0) ? .36 : 1.2) - Math.max(0, .08 - z) * 2 - (q.fill > .8 ? .4 : 0) - (list.some(t => t && t !== q && !t.cut && t.mean > .6 && size(t) < z * .5) ? .2 : 0); if (!top || v > top.v) top = { ...q, v }; }
  return top && top.v > .35 ? top : null;
}
// src：这一刻的画面；p：点在哪。near：刚才它在哪一块（跟着它再认一次时用，只看那附近）。返回和 subject.find 一样的主体，认不出返回 null
// 手机慢的时候不让人干等：看了 0.9 秒还拿不准，就用目前最好的那一眼；1.5 秒还什么都没有，就按方框来
export async function pickAt(src, p, near = null, now = () => performance.now()) {
  const t0 = now(), late = ms => now() - t0 > ms;
  const a = src.width / src.height, W = src.width, H = src.height, look = async win => { const d = await raw(src, win.x * W, win.y * H, win.w * W, win.h * H), q = pieceAt(d, N, N, (p.x - win.x) / win.w, (p.y - win.y) / win.h); return q && lift(q, win); }, got = [];
  if (near) { const w = clamp(Math.max(near.x1 - near.x0, (near.y1 - near.y0) / a) * 1.9, .25, 1), h = Math.min(1, w * a), c = { x: (near.x0 + near.x1) / 2, y: (near.y0 + near.y1) / 2 }; got.push(await look({ x: clamp(c.x - w / 2, 0, 1 - w), y: clamp(c.y - h / 2, 0, 1 - h), w, h })); if (!best(got, p)) return null; }
  else for (const [i, w] of windows(p, a).entries()) { if (i && (late(1500) || (i > 3 || late(900)) && best(got, p))) break; got.push(await look(w)); if (best(got, p)?.v >= .84) break; }
  const q = best(got, p); return q && shape(q);
}
// 换成构图、修图都认得的主体：外框、中心、整张画面大小的轮廓图
export function shape(q) {
  const data = new Uint8Array(N * N), { win, keep } = q; for (let j = Math.floor(win.y * N); j < (win.y + win.h) * N && j < N; j++) for (let i = Math.floor(win.x * N); i < (win.x + win.w) * N && i < N; i++) { const u = Math.floor(((i + .5) / N - win.x) / win.w * N), v = Math.floor(((j + .5) / N - win.y) / win.h * N); if (u >= 0 && v >= 0 && u < N && v < N && keep[v * N + u]) data[j * N + i] = 255; }
  return { box: q.box, loose: null, x: q.x, y: q.y, cover: q.cover, sure: clamp(q.mean), count: 1, picked: true, mask: { data, width: N, height: N } };
}
// 认不出轮廓时：方框里的就当主体，轮廓图用一块柔和的椭圆代替
export function plainSub(b) {
  const data = new Uint8Array(N * N), cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, rx = (b.x1 - b.x0) / 2, ry = (b.y1 - b.y0) / 2; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const q = Math.hypot(((i + .5) / N - cx) / rx, ((j + .5) / N - cy) / ry); if (q < 1.1) data[j * N + i] = 255 * clamp((1.1 - q) / .35); }
  return { box: b, loose: null, x: cx, y: cy, cover: 4 * rx * ry * .78, sure: 0, count: 1, picked: true, mask: { data, width: N, height: N } };
}
// 凑近看它是什么：只把它附近那一块交给 see 去认。它本来就占了大半个画面的，不用再看
export async function around(src, b, see) {
  const W = src.width, H = src.height, s = Math.max((b.x1 - b.x0) * W, (b.y1 - b.y0) * H) * 1.25; if (s > Math.min(W, H) * .8) return null; const d = Math.max(32, Math.round(s)), c = document.createElement('canvas'); c.width = c.height = d;
  c.getContext('2d', { willReadFrequently: true }).drawImage(src, clamp((b.x0 + b.x1) / 2 * W - d / 2, 0, W - d), clamp((b.y0 + b.y1) / 2 * H - d / 2, 0, H - d), d, d, 0, 0, d, d); return see(c, d, d);
}

// 主体由哪些颜色组成（只看轮廓里面）。隔一会儿重新认的时候对一下，免得它走到别的东西前面，方框跳到那个东西上
export function tint(src, s) {
  const n = 40, c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d', { willReadFrequently: true }), b = s.box, W = src.width, H = src.height; x.drawImage(src, b.x0 * W, b.y0 * H, Math.max(1, (b.x1 - b.x0) * W), Math.max(1, (b.y1 - b.y0) * H), 0, 0, n, n); const d = x.getImageData(0, 0, n, n).data, t = new Float32Array(100); let k = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { if (s.mask && !(s.mask.data[Math.min(N - 1, Math.floor((b.y0 + (j + .5) / n * (b.y1 - b.y0)) * N)) * N + Math.min(N - 1, Math.floor((b.x0 + (i + .5) / n * (b.x1 - b.x0)) * N))] > 127)) continue; const q = (j * n + i) * 4, z = d[q] + d[q + 1] + d[q + 2] + 24; t[Math.min(9, d[q] / z * 14 | 0) * 10 + Math.min(9, d[q + 1] / z * 14 | 0)]++; k++; } return k ? t.map(v => v / k) : t;
}
// 颜色的组成像不像。相机会自己调亮暗，所以只比颜色，不比明暗
export const alike = (p, q) => p.reduce((s, v, i) => s + Math.min(v, q[i]), 0) > .55;

// 跟住它：方框里的花纹从 ref 那一帧挪到了 cur 这一帧的哪里。guess 是按手机转动推出来的位置（格）
// 返回 {x, y, v}；方框里太干净、或者好几处都像，就不敢说，返回 null
export function seek(ref, cur, w, h, box, guess = { x: 0, y: 0 }, r = 5) {
  const px = (box.x1 - box.x0) * .12, py = (box.y1 - box.y0) * .12, X0 = Math.max(0, Math.floor((box.x0 - px) * w)), X1 = Math.min(w, Math.ceil((box.x1 + px) * w)), Y0 = Math.max(0, Math.floor((box.y0 - py) * h)), Y1 = Math.min(h, Math.ceil((box.y1 + py) * h)); if (X1 - X0 < 4 || Y1 - Y0 < 4) return null;
  let m = 0, q = 0, n = 0; for (let y = Y0; y < Y1; y++) for (let x = X0; x < X1; x++) { const v = ref[y * w + x]; m += v; q += v * v; n++; } const dev = Math.sqrt(Math.max(0, q / n - (m / n) ** 2)); if (dev < .16) return null;
  const at = (dx, dy) => { let s = 0, c = 0, d = 0; for (let y = Y0; y < Y1; y++) { const j = y + dy; if (j < 0 || j >= h) continue; for (let x = X0; x < X1; x++) { const i = x + dx; if (i < 0 || i >= w) continue; const e = cur[j * w + i] - ref[y * w + x]; s += e; d += Math.abs(e); c++; } } return c > n * .55 ? d / c + Math.abs(s / c) * .3 : Infinity; };
  const gx = Math.round(guess.x), gy = Math.round(guess.y); let b = { v: Infinity }, sum = 0, k = 0; for (let dy = gy - r; dy <= gy + r; dy++) for (let dx = gx - r; dx <= gx + r; dx++) { const v = at(dx, dy); if (v < Infinity) { sum += v; k++; } if (v < b.v) b = { v, x: dx, y: dy }; }
  if (b.v === Infinity || b.v > dev * .8 || b.v > sum / k * .72) return null; const fine = (p, q) => { const t = Math.max(p, q) - b.v; return t > 0 && Number.isFinite(t) ? (p - q) / 2 / t : 0; };
  return { v: b.v, x: b.x + fine(at(b.x - 1, b.y), at(b.x + 1, b.y)), y: b.y + fine(at(b.x, b.y - 1), at(b.x, b.y + 1)) };
}
// 点的是不是这个人：要点在身体上，不是点在他旁边的空地。k：17 个关键点，a：画面宽高比
export function onPerson(d, p, a) {
  const [x0, y0, x1, y1] = d.box; if (p.x < x0 - .01 || p.x > x1 + .01 || p.y < y0 - .01 || p.y > y1 + .01) return false; const k = d.k, ok = i => k[i].v > .3, D = (u, v) => { const ax = k[u].x * a, ay = k[u].y, bx = k[v].x * a, by = k[v].y, l = (bx - ax) ** 2 + (by - ay) ** 2 || 1e-9, t = clamp(((p.x * a - ax) * (bx - ax) + (p.y - ay) * (by - ay)) / l); return Math.hypot(p.x * a - ax - t * (bx - ax), p.y - ay - t * (by - ay)); };
  const sh = Math.hypot((k[5].x - k[6].x) * a, k[5].y - k[6].y), body = Math.hypot(((k[5].x + k[6].x) - (k[11].x + k[12].x)) / 2 * a, (k[5].y + k[6].y - k[11].y - k[12].y) / 2), r = Math.max(sh * .5, body * .28, (y1 - y0) * .05);
  const head = { x: (k[3].x + k[4].x + k[0].x) / 3, y: (k[3].y + k[4].y + k[0].y) / 3 }; if (Math.hypot((p.x - head.x) * a, p.y - head.y) < r * 1.5) return true;
  if (![[5, 6], [5, 11], [6, 12], [5, 12], [6, 11]].some(([u, v]) => ok(u) && ok(v))) { const mx = (x1 - x0) * .12, my = (y1 - y0) * .1; return p.x > x0 + mx && p.x < x1 - mx && p.y > y0 + my; }   // 凑得太近，肩和胯没拍全：点在他那一大块里就算
  return [[5, 6], [5, 11], [6, 12], [11, 12], [5, 12], [6, 11], [5, 7], [7, 9], [6, 8], [8, 10], [11, 13], [13, 15], [12, 14], [14, 16]].some(([u, v], i) => ok(u) && ok(v) && D(u, v) < r * (i < 6 ? 1 : .7));
}
