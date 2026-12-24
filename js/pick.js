// 每轮连拍当场比一比，只留最好的，省内存也省得你翻。
import { readFace } from './vision.js';
export function sharpness({ data, width: w, height: h }) {
  const g = new Float32Array(w * h); for (let i = 0; i < g.length; i++) g[i] = .299 * data[i * 4] + .587 * data[i * 4 + 1] + .114 * data[i * 4 + 2];
  let s = 0, q = 0, n = 0; for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x, l = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w]; s += l; q += l * l; n++; } return q / n - (s / n) ** 2;
}
function headCrop({ canvas: c, m }) {   // 只看头部，全身照里脸太小，整张送进去认不出
  const out = document.createElement('canvas'); out.width = out.height = 256; const all = Math.min(c.width, c.height), side = m ? Math.min(m.headH * 2.2 * c.height, all) : all;
  const cx = m ? m.headX * c.width : c.width / 2, cy = m ? (m.headTop + m.headH * .5) * c.height : c.height / 2;
  out.getContext('2d', { willReadFrequently: true }).drawImage(c, Math.max(0, Math.min(c.width - side, cx - side / 2)), Math.max(0, Math.min(c.height - side, cy - side / 2)), side, side, 0, 0, 256, 256); return out;
}
export function rank(list) {
  const top = Math.max(...list.map(s => s.sharp), 1e-6);
  for (const s of list) { const clear = Math.sqrt(s.sharp / top), f = s.face, open = f ? f.open : .5; s.score = .4 * clear + .5 * Math.min(1, open / .7) + .12 * (f?.smile ?? 0) + (s.hd ? .05 : 0);
    s.note = f ? (open < .45 ? '可能闭眼了' : clear < .7 ? '有点糊' : f.smile > .4 ? '眼睛睁开，笑得自然' : '眼睛睁开，画面清楚') : '最清楚的一张'; }
  return list.sort((a, b) => b.score - a.score);
}
export async function judge(shots) {
  for (const s of shots) if (s.sharp == null) { const c = headCrop(s); s.sharp = sharpness(c.getContext('2d').getImageData(0, 0, 256, 256)); try { s.face = s.m ? await readFace(c) : null; } catch { s.face = null; } }
  return rank(shots);
}
