// 找人：RTMO-t，一次给出画面里每个人的外框和 17 个关键点。背影、特写、远处的人都认得。
import { load, Tensor } from './ort.js';
const S = 416, cv = document.createElement('canvas'); cv.width = cv.height = S; const cx = cv.getContext('2d', { willReadFrequently: true });
let boot;
export const init = () => (boot ??= load('people-2.onnx').catch(e => { boot = null; throw e; }));

// 返回 [{box:[x0,y0,x1,y1], score, k:[{x,y,v}×17]}]，坐标 0..1。取图在调用的当下完成
export function find(src, w, h) {
  const r = S / Math.max(w, h), W = Math.round(w * r), H = Math.round(h * r); cx.fillStyle = 'rgb(114,114,114)'; cx.fillRect(0, 0, S, S); cx.drawImage(src, 0, 0, W, H);
  const d = cx.getImageData(0, 0, S, S).data, n = S * S, f = new Float32Array(n * 3); for (let i = 0, j = 0; i < n; i++, j += 4) { f[i] = d[j + 2]; f[n + i] = d[j + 1]; f[2 * n + i] = d[j]; }   // 模型要蓝绿红的顺序
  return init().then(s => s.run({ input: new Tensor('float32', f, [1, 3, S, S]) })).then(o => {
    const b = o.dets.data, k = o.keypoints.data, out = [];
    for (let i = 0; i < b.length / 5; i++) { const score = b[i * 5 + 4]; if (score < .4) continue;
      out.push({ score, box: [b[i * 5] / W, b[i * 5 + 1] / H, b[i * 5 + 2] / W, b[i * 5 + 3] / H].map(v => Math.min(1, Math.max(0, v))), k: Array.from({ length: 17 }, (_, j) => ({ x: k[(i * 17 + j) * 3] / W, y: k[(i * 17 + j) * 3 + 1] / H, v: k[(i * 17 + j) * 3 + 2] })) }); }
    return out;
  });
}
