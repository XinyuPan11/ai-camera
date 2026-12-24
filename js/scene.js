// 场景识别：在手机上算画面和一组场景描述的相似度，不联网。
import { load, Tensor } from './ort.js';
const url = p => new URL(p, import.meta.url).href;

export const NAMES = { cafe: '咖啡馆', home: '室内', street: '街头', night: '夜晚街头', sea: '海边', lake: '水边', mountain: '山野', green: '树林草地', flower: '花丛', building: '建筑', oldtown: '老街古建', wall: '墙边', stairs: '台阶', snow: '雪地' };
export const LIGHTS = { sunset: '夕阳', sunny: '晴天', overcast: '阴天柔光', lamp: '室内灯光', dark: '夜晚', window: '窗光' };

let boot, text;
export const init = () => (boot ??= (async () => {
  text = await (await fetch(url('../models/scene-text-2.json'))).json();
  return load('scene-2.onnx');
})().catch(e => { boot = null; throw e; }));

const S = 384, cv = document.createElement('canvas'); cv.width = cv.height = S;
const cx = cv.getContext('2d', { willReadFrequently: true });
const soft = o => { const k = Object.keys(o), m = Math.max(...Object.values(o)), e = k.map(x => Math.exp((o[x] - m) * 100)), t = e.reduce((a, b) => a + b, 0); return Object.fromEntries(k.map((x, i) => [x, e[i] / t])); };
export const top = p => Object.keys(p).reduce((a, b) => (p[b] > p[a] ? b : a));

const dot = (v, e) => { let t = 0; for (let i = 0; i < v.length; i++) t += v[i] * e[i]; return t; };
// 一组描述只有一个平均向量，直接比；有好几句的（真人、小孩），逐句比完再合起来
export const near = (v, e, q) => { if (!Array.isArray(v[0])) return dot(v, e) / q; const s = v.map(x => dot(x, e) / q * 100), m = Math.max(...s); return (m + Math.log(s.reduce((a, x) => a + Math.exp(x - m), 0))) / 100; };
// 光线不能只听模型的：画面实际很暗，就更像夜晚、不像夕阳和晴天；画面亮堂堂的，就不是夜晚。lum 是平均亮度 0–1
export const byLight = lum => { const t = Math.min(.2, Math.max(0, .3 - lum)) * .12; return { dark: t - Math.min(.4, Math.max(0, lum - .38)) * .06, sunset: -t, sunny: -t }; };
// 把“像小孩的程度”拉开：这个模型对大人最高给到 .65，对小孩最低给 .68
export const childish = p => 1 / (1 + Math.exp(-2.5 * (Math.log(Math.max(p, 1e-6) / Math.max(1 - p, 1e-6)) - .7)));
async function similar(draw) {
  const s = await init(); draw();
  const { data } = cx.getImageData(0, 0, S, S), n = S * S, f = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) f[c * n + i] = data[i * 4 + c] / 127.5 - 1;
  const out = await s.run({ [s.inputNames[0]]: new Tensor('float32', f, [1, 3, S, S]) });
  const e = out[s.outputNames[0]].data; let q = 0; for (const x of e) q += x * x; q = Math.sqrt(q) * 1e4;
  let lum = 0; for (let i = 0; i < data.length; i += 4) lum += data[i] * .299 + data[i + 1] * .587 + data[i + 2] * .114; lum /= n * 255;
  return (g, fix) => soft(Object.fromEntries(Object.entries(text[g]).map(([k, v]) => [k, near(v, e, q) + (fix?.(lum)[k] ?? 0)])));
}
export async function classify(src, w, h) {
  const d = Math.min(w, h), sim = await similar(() => cx.drawImage(src, (w - d) / 2, (h - d) / 2, d, d, 0, 0, S, S)), scene = sim('scenes'), light = sim('light', byLight), kinds = sim('kinds'), dish = sim('dish'), art = sim('art');
  return { scene, light, kinds, dish, art, id: top(scene), lightId: top(light) };
}
// 是不是小孩。孩子的脸不该磨皮瘦脸。box：{x,y,side} 像素
export async function isKid(src, b) { const sim = await similar(() => { cx.fillStyle = '#777'; cx.fillRect(0, 0, S, S); cx.drawImage(src, b.x, b.y, b.side, b.side, 0, 0, S, S); }); return childish(sim('who').kid); }
// 认出来的“人”是真人（person），还是雕像、画、海报、玩偶（art），或者根本不是人（none，比如夜空里的飞机）。只看人那一块。box 归一化
export async function whatIs(src, b) {
  const W = src.width, H = src.height, w = (b.x1 - b.x0) * W, h = (b.y1 - b.y0) * H, d = Math.max(w, h) * 1.15, x = (b.x0 + b.x1) / 2 * W - d / 2, y = (b.y0 + b.y1) / 2 * H - d / 2;
  const sim = await similar(() => { cx.fillStyle = '#777'; cx.fillRect(0, 0, S, S); cx.drawImage(src, x, y, d, d, 0, 0, S, S); }); return sim('real');
}
