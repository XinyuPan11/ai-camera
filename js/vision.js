// MediaPipe 封装。模型和 wasm 都从本站加载，画面不离开手机。
import * as people from './people.js';
import { pick } from './measure.js';
import { retrySingle } from './ort.js';
import { FilesetResolver, PoseLandmarker, FaceLandmarker, ImageSegmenter } from '../vendor/vision_bundle.mjs';

const url = p => new URL(p, import.meta.url).href;
let files, live, still, face, person;

const make = async (Task, model, delegate, opt) => {
  files ??= FilesetResolver.forVisionTasks(url('../vendor/wasm')).catch(e => { files = null; throw e; });
  return Task.createFromOptions(await files, { baseOptions: { modelAssetPath: url(`../models/${model}`), delegate }, ...opt });
};

// 平时用 people.js 找人。它在这台手机上启动不了时，退回 MediaPipe，认背影和特写会差一些
let spare = false; export const onSpare = () => spare;
export async function initLive() {
  if (spare) return;
  try { await people.init(); const c = document.createElement('canvas'); c.width = 480; c.height = 640; c.getContext('2d').fillRect(0, 0, 480, 640); await people.find(c, 480, 640); return; }
  catch (e) { if (e.net) throw e; console.warn('找人模型启动失败', e); if (retrySingle()) return new Promise(() => {}); }
  const opt = { runningMode: 'VIDEO', numPoses: 2, minPoseDetectionConfidence: .5, minPosePresenceConfidence: .5 };
  live = await make(PoseLandmarker, 'pose-full.task', 'GPU', opt).catch(() => make(PoseLandmarker, 'pose-full.task', 'CPU', opt)); spare = true;
}
const PICK = [0, 2, 5, 7, 8, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];
export function fromPose(lm) {   // MediaPipe 33 点 → 统一格式
  const k = PICK.map(i => ({ x: lm[i].x, y: lm[i].y, v: lm[i].visibility ?? 1 })), see = lm.filter(p => (p.visibility ?? 1) > .5 && p.x > 0 && p.x < 1 && p.y > 0 && p.y < 1), xs = see.map(p => p.x), ys = see.map(p => p.y);
  const eye = (k[1].y + k[2].y) / 2, mouth = (lm[9].y + lm[10].y) / 2, head = Math.max(Math.abs(mouth - eye) / .28, Math.hypot(k[3].x - k[4].x, k[3].y - k[4].y) / .66), c = v => Math.min(1, Math.max(0, v));
  return { k, score: (k[0].v + k[5].v + k[6].v + k[11].v + k[12].v) / 5 > .6 ? .9 : .4, box: [c(Math.min(...xs) - head * .2), c(eye - head * .52), c(Math.max(...xs) + head * .2), c(Math.max(...ys, eye) + head * .1)] };
}
let lastTs = 0;
export const detectLive = (video, w, h) => { if (!spare) return people.find(video, w, h); lastTs = Math.max(lastTs + 1, performance.now()); return Promise.resolve(live.detectForVideo(video, lastTs).landmarks.map(fromPose)); };

// 拍完才用到的模型，相机打开后在后台准备
export const initStill = async () => {
  const again = k => e => { if (k === 1) still = null; else if (k) person = null; else face = null; throw e; };   // 失败后允许重试
  face ??= make(FaceLandmarker, 'face.task', 'CPU', { runningMode: 'IMAGE', numFaces: 1, outputFaceBlendshapes: true }).catch(again(0));
  person ??= make(ImageSegmenter, 'person.tflite', 'CPU', { runningMode: 'IMAGE', outputCategoryMask: false, outputConfidenceMasks: true }).catch(again(2));
  await Promise.all([face, person]);
};


// 宽高不是 16 的倍数时，MediaPipe 取分割结果会直接崩溃，这里统一对齐
function aligned(c) {
  const w = Math.max(16, Math.round(c.width / 16) * 16), h = Math.max(16, Math.round(c.height / 16) * 16);
  if (w === c.width && h === c.height) return c;
  const o = document.createElement('canvas'); o.width = w; o.height = h; o.getContext('2d').drawImage(c, 0, 0, w, h); return o;
}

// 成片里的主角
export async function mainPerson(src, all, who = null) {   // who：你点的那个人
  if (!spare) { const list = await people.find(src, src.width, src.height), p = pick(list, who, !!who); all?.push(...list.filter(q => q !== p)); return p; }
  still ??= make(PoseLandmarker, 'pose-full.task', 'CPU', { runningMode: 'IMAGE', numPoses: 1, minPoseDetectionConfidence: .3, minPosePresenceConfidence: .3 }); const lm = (await still).detect(aligned(src)).landmarks[0]; return lm ? fromPose(lm) : null;
}

// 478 个面部点。全身照里脸太小，整张送进去认不出，所以先裁出头部。返回归一化到整张照片的坐标
export async function readMesh(src, m) {
  await initStill(); const W = src.width, H = src.height, side = Math.min(m.headH * 2.3 * H, Math.max(W, H)), x0 = m.headX * W - side / 2, y0 = (m.headTop + m.headH * .52) * H - side / 2, c = document.createElement('canvas'); c.width = c.height = 512;
  const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(src, x0, y0, side, side, 0, 0, 512, 512); const lm = (await face).detect(c).faceLandmarks[0];
  return lm ? lm.map(p => ({ x: (x0 + p.x * side) / W, y: (y0 + p.y * side) / H })) : null;
}
export async function readFace(canvas) {
  await initStill();
  const b = (await face).detect(canvas).faceBlendshapes[0]?.categories;
  if (!b) return null;
  const v = n => b.find(c => c.categoryName === n)?.score ?? 0;
  return { open: 1 - Math.max(v('eyeBlinkLeft'), v('eyeBlinkRight')), smile: (v('mouthSmileLeft') + v('mouthSmileRight')) / 2 };
}

// 背影、贴近的脸认不出骨骼时，退一步只找“人在哪一块”。返回归一化外框，没有人返回 null
export async function findPerson(source) {
  await initStill(); const canvas = aligned(source);
  const r = (await person).segment(canvas), k = r.confidenceMasks.at(-1), { width: w, height: h } = k, f = k.getAsFloat32Array();
  const col = new Uint32Array(w), row = new Uint32Array(h); let n = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (f[y * w + x] > .6) { col[x]++; row[y]++; n++; }
  const data = new Uint8Array(f.length); for (let i = 0; i < f.length; i++) data[i] = f[i] * 255;
  r.close?.();
  if (n < w * h * .15 || n > w * h * .92) return null;
  const span = (a, min) => [a.findIndex(v => v > min), a.length - 1 - [...a].reverse().findIndex(v => v > min)];
  const [x0, x1] = span(col, h * .03), [y0, y1] = span(row, w * .03);
  return x0 < 0 || y0 < 0 ? null : { x0: x0 / w, x1: (x1 + 1) / w, y0: y0 / h, y1: (y1 + 1) / h, cover: n / w / h, mask: { data, width: w, height: h } };
}
