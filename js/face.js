// 由 478 个面部关键点生成修图用的图：哪里是皮肤、哪里提亮压暗、眼睛和牙齿在哪。纯计算，不改五官。
const OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];
const EYE = [[33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246], [263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388, 466]];
const BROW = [[70, 63, 105, 66, 107, 55, 65, 52, 53, 46], [300, 293, 334, 296, 336, 285, 295, 282, 283, 276]];
const LIP = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185], MOUTH = [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308, 415, 310, 311, 312, 13, 82, 81, 80, 191];
const N = 512;
const UNDER = [[25, 110, 24, 23, 22, 26, 112, 232, 231, 230, 229, 228, 31], [255, 339, 254, 253, 252, 256, 341, 452, 451, 450, 449, 448, 261]], FOLD = [[129, 203, 206, 216], [358, 423, 426, 436]];
// 光影：[点或折线, 粗细（占脸宽）, 强度]。正数提亮，负数压暗。左右各写一份
const LIGHT = [
  [[151, 9], .26, .38], [[168, 6, 197, 195], .05, .75], [[4], .05, .4], [[199, 175], .09, .3], [[164], .035, .25],                    // 额头中间、鼻梁、鼻尖、下巴、人中
  [[119, 101], .1, .4], [[348, 330], .1, .4], [[117, 123], .07, .4], [[346, 352], .07, .4],                                         // 眼下、颧骨上沿
  [[193, 236, 129], .03, -.4], [[417, 456, 358], .03, -.4],                                                                       // 鼻侧
  [[132, 215, 207], .08, -.26], [[361, 435, 427], .08, -.26],                                                                    // 颧骨下
  [[58, 172, 136, 150, 149], .055, -.5], [[288, 397, 365, 379, 378], .055, -.5], [[21, 54, 103], .08, -.35], [[251, 284, 332], .08, -.35],   // 下颌线、额角
];
function plane(draw) { const c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#000'; x.fillRect(0, 0, N, N); x.lineCap = x.lineJoin = 'round'; draw(x); const d = x.getImageData(0, 0, N, N).data, f = new Float32Array(N * N); for (let i = 0; i < f.length; i++) f[i] = d[i * 4] / 255; return f; }
export function soften(f, r) {   // 三次方框模糊，近似高斯。Safari 的画布没有模糊滤镜，只能自己算
  const t = new Float32Array(N * N); r = Math.max(1, Math.round(r));
  for (let k = 0; k < 3; k++) for (const [a, b, sx, sy] of [[f, t, 1, N], [t, f, N, 1]]) for (let j = 0; j < N; j++) { let s = 0; for (let i = -r; i <= r; i++) s += a[j * sy + Math.min(N - 1, Math.max(0, i)) * sx]; for (let i = 0; i < N; i++) { b[j * sy + i * sx] = s / (2 * r + 1); s += a[j * sy + Math.min(N - 1, i + r + 1) * sx] - a[j * sy + Math.max(0, i - r) * sx]; } }
  return f;
}
// lm：关键点（归一化到整张照片）。w、h：照片像素
// 光影图只给出形状，用多少、偏哪边由 refine.js 按这张照片的光来定
export function faceMaps(lm, w, h) {
  const P = i => ({ x: lm[i].x * w, y: lm[i].y * h }), D = (a, b) => Math.hypot(P(a).x - P(b).x, P(a).y - P(b).y), xs = OVAL.map(i => P(i).x), ys = OVAL.map(i => P(i).y), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2, tall = D(10, 152), side = Math.max(tall, D(234, 454)) * 1.5, wide = tall * .72;
  const x0 = cx - side / 2, y0 = cy - side / 2, k = N / side, X = i => (P(i).x - x0) * k, Y = i => (P(i).y - y0) * k, poly = (c, l, fill, grow = 0) => { c.beginPath(); l.forEach((i, n) => (n ? c.lineTo(X(i), Y(i)) : c.moveTo(X(i), Y(i)))); c.closePath(); c.fillStyle = c.strokeStyle = fill; c.fill(); if (grow) { c.lineWidth = grow; c.stroke(); } };
  const u = wide * k, skin = soften(plane(c => { poly(c, OVAL, '#fff'); for (const e of EYE) poly(c, e, '#000', u * .06); for (const b of BROW) poly(c, b, '#000', u * .03); poly(c, LIP, '#000', u * .025); for (const i of [98, 327]) { c.beginPath(); c.arc(X(i), Y(i), u * .025, 0, 7); c.fill(); } }), u * .012);
  // 侧脸时，远的那半边关键点挤在一起，那边的光影跟着减弱
  const l = D(4, 234), r = D(4, 454), half = { l: Math.min(1, 1.6 * l / (l + r)), r: Math.min(1, 1.6 * r / (l + r)) }, turned = i => (lm[i].x < lm[4].x ? half.l : half.r), light = new Float32Array(N * N);
  for (const sign of [1, -1]) { const f = plane(c => { c.globalCompositeOperation = 'lighter'; for (const [pts, size, v] of LIGHT) { if (v * sign < 0) continue; const a = Math.round(Math.abs(v) * (pts.length > 1 || sign < 0 ? turned(pts[0]) : 1) * 255), s = `rgb(${a},${a},${a})`; c.strokeStyle = c.fillStyle = s; c.lineWidth = u * size; c.beginPath(); if (pts.length === 1) { c.arc(X(pts[0]), Y(pts[0]), u * size / 2, 0, 7); c.fill(); } else { pts.forEach((i, n) => (n ? c.lineTo(X(i), Y(i)) : c.moveTo(X(i), Y(i)))); c.stroke(); } } }); soften(f, u * .055); for (let i = 0; i < f.length; i++) light[i] += f[i] * sign; }
  const eyes = soften(plane(c => EYE.forEach(e => poly(c, e, '#fff'))), 1), open = D(13, 14) / tall, teeth = open > .02 ? soften(plane(c => poly(c, MOUTH, '#fff')), 1) : new Float32Array(N * N), lips = soften(plane(c => { poly(c, LIP, '#fff'); poly(c, MOUTH, '#000'); }), u * .01), line = (c, l, v) => { c.strokeStyle = v; c.beginPath(); l.forEach((i, n) => (n ? c.lineTo(X(i), Y(i)) : c.moveTo(X(i), Y(i)))); c.stroke(); };
  const under = UNDER.map((l, q) => { const f = soften(plane(c => poly(c, l, '#fff')), u * .022), k = q ? half.r : half.l; for (let i = 0; i < f.length; i++) f[i] = Math.min(1, f[i] * 1.25) * k; return f; }), fold = soften(plane(c => { c.lineWidth = u * .055; FOLD.forEach(l => { const v = Math.round(255 * turned(l[0])); line(c, l, `rgb(${v},${v},${v})`); }); }), u * .015);
  const detail = soften(plane(c => { for (const e of EYE) poly(c, e, '#fff', u * .07); for (const b of BROW) poly(c, b, '#fff', u * .01); poly(c, LIP, '#bbb'); }), u * .012), out = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) { out[i * 4] = skin[i] * 255; out[i * 4 + 1] = detail[i] * 255; out[i * 4 + 2] = eyes[i] * 255; out[i * 4 + 3] = teeth[i] * 255; }
  // 微调脸型的牵引点：下颌往脸中间收，眼睛略放大。坐标归一化，长度以照片高度为单位
  const n = p => ({ x: p.x / w, y: p.y / h }), mid = P(4), pull = [172, 397, 132, 361, 150, 379].map((i, q) => { const p = P(i), s = turned(i), dx = mid.x - p.x, len = Math.hypot(dx, 1); return { ...n(p), r: wide * (q < 4 ? .42 : .34) / h, dx: dx / len * wide * (q < 2 ? .05 : .035) * s / h, dy: (q > 3 ? -wide * .012 : 0) / h }; });
  const eye = EYE.map((e, q) => ({ ...n({ x: (P(e[0]).x + P(e[8]).x) / 2, y: (P(e[4]).y + P(e[12]).y) / 2 }), r: D(e[0], e[8]) * 1.05 / h, s: .11 * (q ? half.r : half.l) }));
  return { N, u, at: i => ({ x: X(i), y: Y(i) }), skin, light, eyes, teeth, lips, under, fold, chin: tall / Math.max(D(234, 454), 1), px: { x: x0, y: y0, side }, width: N, height: N, data: out, rect: { x: x0 / w, y: y0 / h, w: side / w, h: side / h }, pull, eye, tall: tall / h };
}
