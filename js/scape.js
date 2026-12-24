// 给风景物件修图用的底图：把亮度拆成“大块明暗”和“细节”，再把天空、主体、灰雾的范围贴合到真实边缘上。纯函数。
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
function blur(src, w, h, r) {   // 盒式平均，边上按实际个数算
  const I = new Float64Array((w + 1) * (h + 1)), o = new Float32Array(w * h); for (let y = 0; y < h; y++) { let s = 0; for (let x = 0; x < w; x++) { s += src[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + s; } }
  for (let y = 0; y < h; y++) { const a = Math.max(0, y - r), b = Math.min(h, y + r + 1); for (let x = 0; x < w; x++) { const c = Math.max(0, x - r), e = Math.min(w, x + r + 1); o[y * w + x] = (I[b * (w + 1) + e] - I[a * (w + 1) + e] - I[b * (w + 1) + c] + I[a * (w + 1) + c]) / ((b - a) * (e - c)); } } return o;
}
// 引导滤波：输出 a、b，使 a*亮度+b 跟着大边缘走、抹掉小起伏。放大到原图时边缘不会冒光晕
export function guided(I, p, w, h, r, eps) {
  const n = w * h, mul = (x, y) => { const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = x[i] * y[i]; return o; }, mI = blur(I, w, h, r), mp = p === I ? mI : blur(p, w, h, r), II = blur(mul(I, I), w, h, r), Ip = p === I ? II : blur(mul(I, p), w, h, r), a = new Float32Array(n), b = new Float32Array(n);
  for (let i = 0; i < n; i++) { a[i] = (Ip[i] - mI[i] * mp[i]) / (II[i] - mI[i] * mI[i] + eps); b[i] = mp[i] - a[i] * mI[i]; } return { a: blur(a, w, h, r), b: blur(b, w, h, r) };
}
// img：长边约 384 的像素。返回两张图：aux（大块明暗的系数、灰雾），zone（主体、天空、主体外圈的柔和过渡）
export function plates(img, sub, sky) {
  const { data: d, width: w, height: h } = img, n = w * h, L = new Float32Array(n), D = new Float32Array(n), long = Math.max(w, h); for (let i = 0; i < n; i++) { L[i] = (.2126 * d[i * 4] + .7152 * d[i * 4 + 1] + .0722 * d[i * 4 + 2]) / 255; D[i] = Math.min(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]) / 255; }
  const g = guided(L, L, w, h, Math.round(long * .035), .006);
  // 暗通道：每一小块里最暗的值，再贴合边缘
  const q = Math.max(2, Math.round(long * .012)), T = new Float32Array(n), M = new Float32Array(n); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let m = 1; for (let k = Math.max(0, x - q); k <= Math.min(w - 1, x + q); k++) m = Math.min(m, D[y * w + k]); T[y * w + x] = m; }
  for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) { let m = 1; for (let k = Math.max(0, y - q); k <= Math.min(h - 1, y + q); k++) m = Math.min(m, T[k * w + x]); M[y * w + x] = m; }
  const v = guided(L, M, w, h, Math.round(long * .05), .001), aux = new Float32Array(n * 4); for (let i = 0; i < n; i++) { aux[i * 4] = g.a[i]; aux[i * 4 + 1] = g.b[i]; aux[i * 4 + 2] = clamp(v.a[i] * L[i] + v.b[i]); aux[i * 4 + 3] = 1; }
  const fit = m => { if (!m) return null; const s = new Float32Array(n); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const fx = clamp((x + .5) / w * m.width - .5, 0, m.width - 1), fy = clamp((y + .5) / h * m.height - .5, 0, m.height - 1), a = fx | 0, b = fy | 0, u = fx - a, t = fy - b, A = Math.min(a + 1, m.width - 1), B = Math.min(b + 1, m.height - 1), W = m.width; s[y * w + x] = ((m.data[b * W + a] * (1 - u) + m.data[b * W + A] * u) * (1 - t) + (m.data[B * W + a] * (1 - u) + m.data[B * W + A] * u) * t) / 255; }
    const e = guided(L, s, w, h, Math.max(3, Math.round(long * .014)), .0004), o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = clamp((e.a[i] * L[i] + e.b[i] - .08) / .84); return o; };
  const S = fit(sub?.mask ?? sub), K = fit(sky?.mask), wide = S && blur(blur(S, w, h, Math.round(long * .05)), w, h, Math.round(long * .05)), zone = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) { zone[i * 4] = S ? S[i] * 255 : 0; zone[i * 4 + 1] = K ? K[i] * 255 * (S ? 1 - S[i] : 1) : 0; zone[i * 4 + 2] = wide ? clamp(Math.max(wide[i] * 1.5, S[i])) * 255 : 0; zone[i * 4 + 3] = 255; }
  let air = 0; { const o = Array.from({ length: n }, (_, i) => i).sort((a, b) => M[b] - M[a]).slice(0, Math.max(8, n * .002 | 0)); air = o.reduce((s, i) => s + L[i], 0) / o.length; }   // 雾最浓的地方有多亮
  return { aux: { data: aux, width: w, height: h }, zone: { data: zone, width: w, height: h }, air: clamp(air, .55, 1), line: sky?.line ?? .5 };
}
