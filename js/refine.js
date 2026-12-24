// 细修：先看清这张脸有什么问题，再生成只针对这些问题的修正图。全部是纯计算，不调用显卡。
// 颜色拆成亮度 Y 和两个色差（CB 偏蓝、CR 偏红），这样改明暗不会带偏颜色。
import { soften } from './face.js';
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), ramp = (x, a, b) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const RANGE = .6;   // 修正图里 0..1 对应 -0.3..+0.3

// 只在皮肤范围里做模糊，头发和背景的颜色不会渗进来
function within(v, S, W, r) { const o = new Float32Array(v.length); for (let i = 0; i < o.length; i++) o[i] = v[i] * S[i]; soften(o, r); for (let i = 0; i < o.length; i++) o[i] = W[i] > .02 ? o[i] / W[i] : v[i]; return o; }
const weight = (S, r) => soften(S.slice(), r);

// img：脸部方块的像素；g：faceMaps 的结果；big：脸在原图里有多少像素高
export function inspect(img, g, big = 999) {
  const { N, u, at } = g, n = N * N, d = img.data, Y = new Float32Array(n), B = new Float32Array(n), R = new Float32Array(n);
  for (let i = 0; i < n; i++) { const r = d[i * 4] / 255, q = d[i * 4 + 1] / 255, b = d[i * 4 + 2] / 255, y = .2126 * r + .7152 * q + .0722 * b; Y[i] = y; B[i] = b - y; R[i] = r - y; }
  const disc = (v, p, r) => { const { x, y } = at(p), q = Math.max(1, r * u), a = []; for (let j = Math.max(0, Math.round(y - q)); j <= Math.min(N - 1, y + q); j += 1) for (let i = Math.max(0, Math.round(x - q)); i <= Math.min(N - 1, x + q); i += 1) if (g.skin[j * N + i] > .6 && Math.hypot(i - x, j - y) <= q) a.push(v[j * N + i]); return a; };
  const mean = a => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : NaN), mid = a => (a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : NaN), spots5 = [50, 280, 151, 101, 330];
  const tone = [Y, B, R].map(v => mid(spots5.flatMap(p => disc(v, p, .06)))); if (tone.some(isNaN)) return null;
  // 皮肤范围：关键点圈出来的脸，再去掉颜色不像皮肤的地方（刘海、眼镜框、手）
  const S = new Float32Array(n); for (let i = 0; i < n; i++) { if (g.skin[i] < .01) continue; const s = clamp(.2 + .8 * Y[i] / Math.max(tone[0], .1), .3, 1.15), a = B[i] - tone[1] * s, b = R[i] - tone[2] * s; S[i] = g.skin[i] * ramp(Math.exp(-(a * a + b * b) / .012) * ramp(Y[i], .04, .16), .1, .45); }
  const rs = [Math.max(1, u * .011), u * .032, u * .095, u * .3], [W1, W2, W3, W4] = rs.map(r => weight(S, r)), F1 = [Y, B, R].map(v => within(v, S, W1, rs[0])), F2 = [Y, B, R].map(v => within(v, S, W2, rs[1])), F3 = [Y, B, R].map(v => within(v, S, W3, rs[2])), I = within(Y, S, W4, rs[3]);
  const inner = weight(S, u * .02); for (let i = 0; i < n; i++) inner[i] = ramp(inner[i], .8, .97);
  const avg = (v, M) => { let s = 0, w = 0; for (let i = 0; i < n; i++) { s += v[i] * M[i]; w += M[i]; } return w > 4 ? s / w : NaN; };
  const sum = M => M.reduce((a, v) => a + v, 0), area = sum(S);

  // 质感：细纹理有多强。下巴比脸颊粗糙又更暗，就是胡子
  const hf = new Float32Array(n); for (let i = 0; i < n; i++) hf[i] = Math.abs(Y[i] - F1[0][i]);
  const cheek = mean([50, 280].flatMap(p => disc(hf, p, .1))) || .01, jaw = mid([199, 175, 136, 365, 172, 397, 210, 430].map(p => mean(disc(hf, p, .05))).filter(v => !isNaN(v))) || cheek, jawY = mean([152, 175, 172, 397].flatMap(p => disc(F2[0], p, .05))), cheekY = mean([50, 280, 101, 330].flatMap(p => disc(F2[0], p, .06)));
  const beard = big > 160 ? ramp(jaw / Math.max(cheek, .006), 1.6, 2.6) * ramp(tone[0] - (jawY || tone[0]), .05, .13) : 0;

  // 小瑕疵：小、偏红、边界清楚。雀斑很多很匀，是本人特征，不动
  const heal = new Float32Array(n); let spots = 0, dots = 0;
  if (big > 220) { const e = new Uint8Array(n); for (let i = 0; i < n; i++) if (inner[i] > .6) { const cr = F1[2][i] - F2[2][i], y = F2[0][i] - F1[0][i]; if (ramp(cr, .006, .018) * ramp(y, -.02, .012) > .45 || ramp(y, .022, .045) * ramp(cr, -.012, -.002) > .5) e[i] = 1; }
    const lo = (u * .012) ** 2, hi = (u * .085) ** 2, stack = [];
    for (let i = 0; i < n; i++) { if (e[i] !== 1) continue; const px = []; let x0 = N, x1 = 0, y0 = N, y1 = 0; stack.push(i); e[i] = 2; while (stack.length) { const q = stack.pop(), x = q % N, y = q / N | 0; px.push(q); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); for (const t of [q - 1, q + 1, q - N, q + N]) if (e[t] === 1) { e[t] = 2; stack.push(t); } }
      const w = x1 - x0 + 1, h = y1 - y0 + 1; if (px.length < lo || px.length > hi || Math.max(w, h) / Math.min(w, h) > 2.6 || px.length / (w * h) < .45) continue; if (beard > .3 && y0 > at(4).y) continue; spots++; if (px.length < hi * .12) dots++; for (const q of px) heal[q] = 1; }
    soften(heal, Math.max(1, u * .012)); for (let i = 0; i < n; i++) heal[i] = Math.min(1, heal[i] * 2.2) * inner[i]; }
  const freckles = spots > 28 && dots / spots > .6;

  // 光：左右脸差多少，亮面在哪边
  const side = l => mean(l.flatMap(p => disc(F2[0], p, .07))), L = side([50, 205, 118]), Q = side([280, 425, 347]), lin = v => Math.max(v, .02) ** 2.2, two = !isNaN(L) && !isNaN(Q), ratio = two ? Math.max(lin(L), lin(Q)) / Math.min(lin(L), lin(Q)) : 1, key = two && L < Q ? 1 : -1, gap = two ? Math.abs(L - Q) : 0;
  // 眼下、法令纹：和旁边的脸颊比，暗多少
  const under = g.under.map((M, i) => { const c = disc(F2[0], i ? 330 : 101, .06), v = avg(F1[0], M), t = avg(hf, M); return { ref: [0, 1, 2].map(j => mean(disc(F2[j], i ? 330 : 101, .06))), dark: c.length && !isNaN(v) ? mean(c) - v : 0, busy: t / Math.max(cheek, .006) }; }), bridge = mean([168, 6, 197].flatMap(p => disc(hf, p, .05))) / Math.max(cheek, .006);
  const glasses = Math.min(...under.map(q => q.busy)) > 2.6 && bridge > 2.2; let fold = 0; { let s = 0, w = 0; for (let i = 0; i < n; i++) if (g.fold[i] > .2) { const M = g.fold[i] * inner[i]; s += Math.max(0, F3[0][i] - F1[0][i]) * M; w += M; } fold = w > 4 ? s / w : 0; }
  // 油光：比周围亮很多，颜色又发白
  const shiny = new Float32Array(n), tc = Math.hypot(tone[1], tone[2]); let sh = 0; for (let i = 0; i < n; i++) { if (S[i] < .05) continue; const c = Math.hypot(F1[1][i], F1[2][i]) / Math.max(tc, .02); shiny[i] = ramp(F1[0][i] - I[i], .05, .15) * ramp(F1[0][i], .58, .78) * (1 - ramp(c, .68, .95)); sh += shiny[i] * S[i]; }
  soften(shiny, u * .035);   // 边缘化开，压完不留一块一块的印子
  // 肤色均不均匀
  let uy = 0, ur = 0; for (let i = 0; i < n; i++) if (inner[i] > .5) { uy += (F2[0][i] - F3[0][i]) ** 2; ur += (F2[2][i] - F3[2][i]) ** 2; } const cnt = inner.reduce((a, v) => a + (v > .5), 0) || 1;
  // 嘴唇、眼白、牙齿
  const lipR = avg(R, g.lips) - tone[2]; const top = (M, v) => { const a = []; for (let i = 0; i < n; i++) if (M[i] > .8) a.push([Y[i], v[i]]); a.sort((x, y) => y[0] - x[0]); return a.length > 12 ? mean(a.slice(0, a.length * .35 | 0).map(q => q[1])) : NaN; };
  const eyeY = top(g.eyes, Y), eyeR = top(g.eyes, R), teethB = top(g.teeth, B);
  return { tone, rgb: [tone[0] + tone[2], tone[0] - (.2126 * tone[2] + .0722 * tone[1]) / .7152, tone[0] + tone[1]], spots: freckles ? 0 : spots, freckles, shine: sh / Math.max(area, 1), under: clamp(Math.max(under[0].dark, under[1].dark), 0, .4) * (glasses ? .5 : 1), fold, ratio, key, gap, uneven: Math.sqrt(uy / cnt) + 1.4 * Math.sqrt(ur / cnt), rough: cheek, beard, glasses,
    lips: isNaN(lipR) ? 1 : lipR, eyeDark: isNaN(eyeY) ? 0 : tone[0] - eyeY, eyeRed: isNaN(eyeR) ? 0 : eyeR, teeth: isNaN(teethB) ? 0 : -teethB, socket: 0, big,
    w: { N, u, S, inner, Y, B, R, F1, F2, F3, I, heal, shiny, under, g, at } };
}

// 按每一项的力度合成一张修正图（RGBA8，128 = 不动）
export function correction(D, k) {
  const w = D.w, { N, u, S, inner, F1, F2, F3, I, heal, shiny, under, g, at } = D.w, n = N * N, out = new Uint8ClampedArray(n * 4), nose = at(4).x, dark = D.key > 0 ? -1 : 1, jawLine = at(4).y;
  const broad = soften(g.skin.slice(), u * .16); for (let i = 0; i < n; i++) broad[i] = Math.min(1, broad[i] * 1.9);   // 补光用大范围的柔和边缘，影子边上不留一条印
  const lit = [D.key > 0 ? 1 : 1.35, D.key > 0 ? 1.35 : 1], flat = 1 - ramp(D.ratio, 1.15, 1.8);   // 光从哪边来，亮的一侧就多提亮，暗的一侧多压暗，不左右一样
  for (let i = 0; i < n; i++) {
    let y = 0, b = 0, r = 0, m = 0; const s = S[i], x = i % N;
    if (s > .003) {
      const h = heal[i] * k.spots; if (h > 0) { y += (F2[0][i] - F1[0][i]) * h; b += (F2[1][i] - F1[1][i]) * h; r += (F2[2][i] - F1[2][i]) * h; }
      const e = inner[i] * k.even * (1 - D.beard * ramp((i / N | 0) - jawLine, 0, u * .1)); y += (F3[0][i] - F2[0][i]) * e * .5; b += (F3[1][i] - F2[1][i]) * e * .75; r += (F3[2][i] - F2[2][i]) * e * .75;
      const z = shiny[i] * k.shine * s; if (z > 0) { const q = clamp(F1[0][i] / Math.max(D.tone[0], .1), 1, 1.5); y -= z * .62 * Math.max(0, F1[0][i] - I[i]); b += z * .55 * (D.tone[1] * q - F1[1][i]); r += z * .55 * (D.tone[2] * q - F1[2][i]); }   // 越亮的皮肤颜色也越浓，照搬中间调的颜色会发灰
      for (let j = 0; j < 2; j++) { const M = g.under[j][i] * s * k.under; if (M > 0 && under[j].ref[0] > 0) { y += M * Math.max(0, under[j].ref[0] - .012 - F2[0][i]) * .8; b += M * (under[j].ref[1] - F2[1][i]) * .6; r += M * (under[j].ref[2] - F2[2][i]) * .6; } }
      const o = g.fold[i] * s * k.fold; if (o > 0) y += o * Math.max(0, F3[0][i] - F2[0][i] + .4 * (F2[0][i] - F1[0][i]));
    }
    if (k.fill > 0 && broad[i] > .01) m += Math.log2(1 + k.fill * D.gap / Math.max(D.tone[0], .15)) * ramp((x - nose) * dark, -u * .12, u * .3) * broad[i] * 1.1 * (1 - .75 * ramp(F1[0][i], D.tone[0] * .55, D.tone[0] * 1.05)) * (1 - .5 * ramp(D.ratio, 3, 7));   // 越暗补得越多，本来就亮的地方不跟着变亮；差得太悬殊的光硬补会假
    const c = g.light[i]; if (c) { const z = ramp(x - nose, -u * .22, u * .22), a = lit[0] + (lit[1] - lit[0]) * z, o = lit[1] + (lit[0] - lit[1]) * z; m += c * k.contour * .36 * (c > 0 ? a * (1 - ramp(F1[0][i], .7, .88)) : o) * (.65 + .5 * flat) * Math.max(.25, S[i]); }   // 已经亮的地方不再提亮，免得额头鼻梁发白
    if (g.lips[i] > .02 && k.lips > 0) { r += g.lips[i] * k.lips * .04; b -= g.lips[i] * k.lips * .006; y -= g.lips[i] * k.lips * .012; }
    if (g.eyes[i] > .3 && w.R[i] > .16 && w.R[i] > Math.abs(D.tone[2]) + .06) { const a = ramp(w.R[i], .16, .24) * g.eyes[i]; r -= w.R[i] * a * .95; b -= w.B[i] * a; y -= w.Y[i] * a * .35; }   // 闪光红眼
    if (m) { const t = 2 ** m - 1, j = v => (F1[v][i] * s + [w.Y, w.B, w.R][v][i] * (1 - s)) * t; y += j(0); b += j(1); r += j(2); }   // 眉毛睫毛按自己的深浅提，不会被冲淡
    const z = 255 / RANGE; out[i * 4] = 127.5 + (y + r) * z; out[i * 4 + 1] = 127.5 + (y - (.2126 * r + .0722 * b) / .7152) * z; out[i * 4 + 2] = 127.5 + (y + b) * z; out[i * 4 + 3] = 255;
  }
  return { width: N, height: N, data: out };
}
