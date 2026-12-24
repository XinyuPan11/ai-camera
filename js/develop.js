// 冲洗一张照片：先诊断，再定修法。哪一步失败就跳过哪一步，不影响出片。
import { stats, autoFix } from './looks.js';
import { faceMaps } from './face.js';
import { inspect } from './refine.js';
import { prescribe, survey } from './plan.js';
import { probe, noiseOf, treat, treatBackdrop } from './tone.js';
import { plates } from './scape.js';
import * as layers from './layers.js';
import * as vision from './vision.js';
import { isKid } from './scene.js';

const soft = f => f.catch(e => { console.warn('这一步跳过', e); return null; });
function patch(src, { px, N }) { const c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(src, px.x, px.y, px.side, px.side, 0, 0, N, N); return x.getImageData(0, 0, N, N); }
// 关键点模型说是背影，但脸其实找得到，就按正脸处理。要在构图之前调用
export async function readPerson(src, m) {
  if (!m || m.headH * src.height <= 90) return null; const mesh = await soft(vision.readMesh(src, m)); if (mesh) m.back = 0; return mesh;
}
const shrink = (t, n) => { const k = Math.min(1, n / Math.max(t.width, t.height)), c = document.createElement('canvas'); c.width = Math.round(t.width * k); c.height = Math.round(t.height * k); const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(t, 0, 0, c.width, c.height); return x.getImageData(0, 0, c.width, c.height); };
function grains(src) { const n = 160, c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d', { willReadFrequently: true }); return [[.25, .25], [.75, .25], [.5, .5], [.25, .75], [.75, .75]].map(([u, v]) => { x.drawImage(src, Math.max(0, u * src.width - n / 2) | 0, Math.max(0, v * src.height - n / 2) | 0, n, n, 0, 0, n, n); return x.getImageData(0, 0, n, n); }); }
// 蒙版里面平均有多亮，0..1
function within(img, mask) { let s = 0, n = 0; for (let y = 0; y < img.height; y += 2) for (let x = 0; x < img.width; x += 2) { if (mask.data[Math.floor(y / img.height * mask.height) * mask.width + Math.floor(x / img.width * mask.width)] < 160) continue; const i = (y * img.width + x) * 4; s += .299 * img.data[i] + .587 * img.data[i + 1] + .114 * img.data[i + 2]; n++; } return n ? s / n / 255 : 1; }
// 没有人的照片
export function developScene(src, { t, kind, sub, sky, info, tilt = 0 }) {
  const mid = shrink(t, 384), d = probe(mid, sub, sky, null, (info?.light?.lamp ?? 0) > .35 && (info?.light?.sunset ?? 0) < .3), noise = noiseOf(grains(src)), plan = treat(kind, d, { sky, light: info?.light, noise, tilt });
  return { d, noise, plan, x: { solo: true, scene: { plates: plates(mid, sub, sky), plan }, way: plan.tone, mask: null, face: null } };
}
export async function develop(src, { t, small, m, info, map, mesh: seenMesh, env = null, sky = null }) {
  const person = !!m, mask = await soft(layers.matte(t)), cover = mask ? mask.data.reduce((a, v) => a + (v > 128), 0) / mask.data.length : 0, solid = cover > .012 && cover < .93 ? mask : null;
  const mesh = seenMesh === undefined ? await readPerson(src, m) : seenMesh;
  const face = mesh && faceMaps(mesh, src.width, src.height), diag = face && inspect(patch(src, face), face, face.tall * src.height); if (diag) diag.chin = face.chin;
  const box = m && { x0: m.headX - m.headW * .3, x1: m.headX + m.headW * .3, y0: m.eyeY, y1: m.eyeY + m.headH * .3 }, st = stats(small, m && !m.back ? box : null), tone = diag?.rgb ?? null; if (tone) st.face = tone;   // 有肤色取样就用它，比方框准
  const seen = { ...survey(small, solid, m && !m.back ? box : null, map), grain: (info?.light?.dark ?? 0) * .03 }; if (tone) seen.face = diag.tone[0];
  if (face && face.tall * src.height > 150) seen.kid = await soft(isKid(src, face.px)) ?? 0;
  const fix = autoFix(st, info?.light), plan = prescribe(diag, seen, m, info?.light, fix.wb);
  let scene = null; if (env && solid) { const mid = shrink(t, 384), d = probe(mid, null, sky, solid), back = treatBackdrop(env, d, sky, info?.light, noiseOf(grains(src))); const dim = env.darker && env.apart > .1, own = within(mid, solid); if (dim || own < .3) { plan.tone.con *= .4; back.keep = .4; back.k.shadow = Math.max(back.k.shadow, .55); plan.look.cinema = (plan.look.cinema ?? 0) - .12; plan.notes.push({ id: 'light', w: .7, see: dim ? `人比身后暗 ${Math.round(env.apart * 100)}%` : `人身上的亮度只有 ${Math.round(own * 100)}%`, do: '人和衣服的暗部提亮，身后的景不动' }); } plan.tone.black *= .3; scene = { plates: plates(mid, solid, sky), plan: back }; plan.k.scene = .8; plan.notes = [...plan.notes, ...back.notes].sort((a, b) => b.w - a.w); if (plan.way === 'place') { plan.name = '人景合一'; plan.goal = `先把身后的${env.noun}收拾干净，再让人比四周亮一点`; } for (const [id, v] of Object.entries(back.look)) plan.look[id] = Math.max(plan.look[id] ?? 0, v * .5); }
  return { st, seen, plan, x: { scene, mask: solid, face, diag, tone, fix, way: plan.tone, tint: plan.tint, head: m && { x: m.headX, y: m.eyeY, rx: m.headH * 1.1 * src.height / src.width, ry: m.headH * 1.1 }, legs: plan.k.legs ? Math.min(.9, m.hipY) : 0 } };
}
// 诊断的中间数据每张十几兆，只给正在看的那张留着；切回来时重算
export const slim = x => { if (x?.diag) x.diag.w = null; };
export function refill(src, x) { if (x.diag && !x.diag.w) x.diag.w = inspect(patch(src, x.face), x.face, x.face.tall * src.height).w; }
