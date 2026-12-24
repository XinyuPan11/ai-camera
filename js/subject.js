// 找主体：U²-Net（小型版），画出画面里最显眼的那样东西的轮廓。在手机上算，照片不外传。
import { load, Tensor } from './ort.js';
export const N = 320; let cx;
const M = [.485, .456, .406], D = [.229, .224, .225]; let boot;
export const init = () => (boot ??= load('subject.onnx').catch(e => { boot = null; throw e; }));
// 取图在调用的当下完成
// 只看画面里的一块时传 x y w h（像素）
export async function find(src) { return locate(await raw(src), N, N); }
export async function raw(src, ...part) {
  if (!cx) { const c = document.createElement('canvas'); c.width = c.height = N; cx = c.getContext('2d', { willReadFrequently: true }); }
  part.length ? cx.drawImage(src, ...part, 0, 0, N, N) : cx.drawImage(src, 0, 0, N, N); const q = cx.getImageData(0, 0, N, N).data, n = N * N, f = new Float32Array(n * 3); let mx = 1;
  for (let i = 0; i < n * 4; i++) if ((i & 3) !== 3 && q[i] > mx) mx = q[i];
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) f[k * n + i] = (q[i * 4 + k] / mx - M[k]) / D[k];
  const s = await init(), o = await s.run({ [s.inputNames[0]]: new Tensor('float32', f, [1, 3, N, N]) }, [s.outputNames[0]]);
  return Uint8Array.from(o[s.outputNames[0]].data, v => Math.max(0, Math.min(255, v * 255)));
}
// 从轮廓图里量出主体的外框。只留大块，零星的小点不算。纯函数
export function locate(data, w, h) {
  const seen = new Uint8Array(w * h), list = [];
  for (let i = 0; i < data.length; i++) { if (seen[i] || data[i] < 128) continue; const px = [i]; seen[i] = 1;
    for (let j = 0; j < px.length; j++) { const p = px[j], x = p % w; for (const [t, ok] of [[p - 1, x > 0], [p + 1, x < w - 1], [p - w, p >= w], [p + w, p < w * (h - 1)]]) if (ok && !seen[t] && data[t] >= 128) { seen[t] = 1; px.push(t); } }
    list.push(px); }
  if (!list.length) return null; list.sort((a, b) => b.length - a.length); const big = list.filter(p => p.length > list[0].length * .22);
  let x0 = w, x1 = 0, y0 = h, y1 = 0, sx = 0, sy = 0, n = 0; for (const p of big) for (const i of p) { const x = i % w, y = i / w | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; sx += x; sy += y; n++; }
  if (n < w * h * .0015) return null;
  // 旁边没那么显眼、但也算东西的部分（杯子旁边的面包），裁切时尽量别切到
  let l0 = x0, l1 = x1, t0 = y0, t1 = y1; { const col = new Uint16Array(w), row = new Uint16Array(h); for (let i = 0; i < data.length; i++) if (data[i] > 34) { col[i % w]++; row[i / w | 0]++; } const c = h * .035, r = w * .035; for (let x = 0; x < w; x++) if (col[x] > c) { l0 = Math.min(l0, x); l1 = Math.max(l1, x); } for (let y = 0; y < h; y++) if (row[y] > r) { t0 = Math.min(t0, y); t1 = Math.max(t1, y); } }
  let faint = 0; for (const v of data) if (v > 34) faint++;   // sure：轮廓有多清楚。东西和背景混在一起时，大片是半信半疑的，外框就不能全信
  const keep = new Uint8Array(w * h); for (const p of big) for (const i of p) keep[i] = 1;   // 小碎块清掉，边缘的过渡保留
  const out = Uint8Array.from(data, (v, i) => { if (v >= 128) return keep[i] ? v : 0; return v; });
  return { loose: { x0: l0 / w, x1: (l1 + 1) / w, y0: t0 / h, y1: (t1 + 1) / h }, box: { x0: x0 / w, x1: (x1 + 1) / w, y0: y0 / h, y1: (y1 + 1) / h }, x: sx / n / w, y: sy / n / h, cover: n / w / h, sure: n / faint, count: big.length, mask: { data: out, width: w, height: h } };
}
