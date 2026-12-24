// 成片分层：发丝级抠图（MODNet），用来分开调人和背景的明暗。在手机上算，照片不外传。
import { load, Tensor } from './ort.js';
const boot = {}, get = n => (boot[n] ??= load(n).catch(e => { boot[n] = null; throw e; }));
export const init = () => get('matte-2.onnx');
function pixels(src, size, q, mean, std) {
  const k = size / Math.max(src.width, src.height), w = Math.max(q, Math.round(src.width * k / q) * q), h = Math.max(q, Math.round(src.height * k / q) * q), c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, w, h); const d = x.getImageData(0, 0, w, h).data, n = w * h, f = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) f[j * n + i] = (d[i * 4 + j] / 255 - mean[j]) / std[j]; return { w, h, t: new Tensor('float32', f, [1, 3, h, w]) };
}
async function run(name, p) { const s = await get(name), o = await s.run({ [s.inputNames[0]]: p.t }); return o[s.outputNames[0]].data; }
// 人像蒙版，0..255
export async function matte(src) { const p = pixels(src, 512, 32, [.5, .5, .5], [.5, .5, .5]), a = await run('matte-2.onnx', p); return { width: p.w, height: p.h, data: fill(Uint8Array.from(a, v => Math.max(0, Math.min(255, v * 255))), p.w, p.h) }; }
// 抠图偶尔在人身上漏一小块，四周都是人的小洞补上
export function fill(m, w, h) {
  const seen = new Uint8Array(w * h), stack = [];
  for (let i = 0; i < m.length; i++) { if (seen[i] || m[i] > 200) continue; const px = []; let edge = false; stack.push(i); seen[i] = 1;
    while (stack.length) { const q = stack.pop(), x = q % w, y = q / w | 0; px.push(q); if (!x || !y || x === w - 1 || y === h - 1) edge = true; for (const [t, ok] of [[q - 1, x > 0], [q + 1, x < w - 1], [q - w, y > 0], [q + w, y < h - 1]]) if (ok && !seen[t] && m[t] <= 200) { seen[t] = 1; stack.push(t); } }
    if (!edge && px.length < w * h * .008) for (const q of px) m[q] = 255; }
  return m;
}
