// 看懂一张刚拍的照片：拍的是什么 → 摆正 → 主角在哪 → 怎么裁 → 怎么修 → 配哪个滤镜。人像、人景、风景、物件都从这里走。
import { measure } from './measure.js';
import { analyse, planPerson, usable, same, spun } from './compose.js';
import { findSky, planScene, leaning, crooked, dull, skyline } from './scenery.js';
import { KINDS, decide, lead, backdrop, chosen } from './kinds.js';
import { pickAt, plainSub, overlap, around } from './target.js';
import { recommend, recommendScene, LOOKS } from './looks.js';
import { develop, developScene, readPerson } from './develop.js';
import * as vision from './vision.js';
import * as scenes from './scene.js';
import * as subject from './subject.js';
import { nothing } from './live.js';

const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; return [c, x]; };
const soft = (f, d = null) => f.catch(e => { console.warn('这一步跳过', e); return d; });
function views(canvas) {   // 768 的中图给模型看，96～128 宽的小图用来构图
  const W = canvas.width, H = canvas.height, a = W / H, k = 768 / Math.max(W, H), [t, x] = mk(Math.round(W * k), Math.round(H * k)); x.drawImage(canvas, 0, 0, t.width, t.height);
  const q = a < 1 ? 96 : 128, [c, y] = mk(q, Math.round(q / a)); y.drawImage(t, 0, 0, c.width, c.height); const small = y.getImageData(0, 0, c.width, c.height); return { t, a, small, map: analyse(small) };
}
// 把人盖掉再找一次，找出人身后最显眼的那样东西
async function landmark(t, m) {
  const [c, x] = mk(t.width, t.height); x.drawImage(t, 0, 0); const W = m.x1 - m.x0, x0 = Math.max(0, m.x0 - W * .15) * c.width, x1 = Math.min(1, m.x1 + W * .15) * c.width, y0 = Math.max(0, m.headTop - m.headH * .2) * c.height, h = c.height - y0, w = x1 - x0;
  const l = x0 >= w ? x0 - w : null, r = x1 + w <= c.width ? x1 : null; if (l != null) x.drawImage(t, l, y0, w, h, x0, y0, w, h); if (r != null) { x.globalAlpha = l != null ? .5 : 1; x.drawImage(t, r, y0, w, h, x0, y0, w, h); } if (l == null && r == null) return null;
  const s = await subject.find(c); return s && s.cover > .025 && s.cover < .5 ? s : null;
}

// s：{canvas, info, seen, pitch}。habit：你平时存的滤镜
export async function study(s, grader, habit, vfov) {
  try { return await whole(s, grader, habit, vfov); } catch (e) { console.error('这张没看懂，按原样出片', e); return plain(s, e.net ? '识别模型还没下完，这张先保留完整画面、只做基本调色。网络好了再拍，就会细修' : undefined); }
}
// 万一哪一步出错：照片不能丢，保留完整画面，只做最基本的调色
function plain(s, why = '这张没能看懂在拍什么，先保留完整画面') {
  const k = s.seen?.crop, box = k && k.w * k.h < .93; s.kind = s.sub = s.env = null; s.plan = { crop: box ? k : { x: 0, y: 0, w: 1, h: 1 }, key: box ? s.seen.key : 'full', name: box ? '取景框' : '完整画面', shot: 'scenery', kind: 'scenery', lines: 'thirds', why: [box ? `就按你拍的时候看到的亮框裁，比例 ${s.seen.key}` : why] };
  s.x = { scene: null, mask: null, face: null, diag: null, tone: null, head: null, legs: 0, fix: { gain: 1, wb: [1, 1, 1], lift: 0, dim: 0 }, way: { fill: 0, contour: 0, crisp: .5, glow: 0, dim: 0, lift: 0, con: 0, black: 0 } }; s.care = { name: '自然还原', goal: '只做最基本的调色', k: { light: .5, skin: 0, eye: 0, teeth: 0, bg: 0, shape: 0, legs: 0 }, notes: [{ id: 'plain', w: 1, see: '没有做细修', do: '亮度和颜色基本保持原样' }], look: {} };
  s.picks = LOOKS.map(l => ({ ...l, why: l.note })).sort((a, b) => (b.id === 'true') - (a.id === 'true')); return s;
}
async function whole(s, grader, habit = {}, vfov = 67) {
  let v = views(s.canvas); s.info = s.info?.kinds ? s.info : await soft(scenes.classify(v.t, v.t.width, v.t.height));
  if (!s.level && (s.info?.scene?.sea ?? 0) + (s.info?.scene?.lake ?? 0) > .45) { const w = v.a < 1 ? 144 : 192, [c, x] = mk(w, Math.round(w / v.a)); x.drawImage(v.t, 0, 0, c.width, c.height); const r = crooked(x.getImageData(0, 0, c.width, c.height)); if (r) { s.seen = spun(s.seen, r, s.canvas.width, s.canvas.height); s.canvas = turn(s.canvas, r); s.fixed = Math.abs(r); v = views(s.canvas); } }
  const zoom = () => Math.min(1.35, s.canvas.height / 1900 * (v.a > 1 ? 1.33 : 1)), rest = [], want = s.m ? null : s.seen?.pick, find = async () => { if (want) { await vision.mainPerson(v.t, rest).then(p => p && rest.push(p)); return null; } const p = await vision.mainPerson(v.t, rest, s.seen?.who), q = p && measure(p, v.a); any = !!p; return q && usable(q) ? q : null; }; let any = false;
  let m = await find(), mesh = await readPerson(s.canvas, m);   // 先看清是正脸还是背影，再构图
  const who = m && await soft(scenes.whatIs(v.t, { x0: m.x0, x1: m.x1, y0: m.headTop, y1: Math.min(1, m.feetY) })), art = !!who && who.art > ((s.info?.kinds?.exhibit ?? 0) > .4 && m.headH < .06 ? .45 : .6), none = !!who && who.none > .7 && m.headH < .12; if (art || none) m = null;   // 雕像和画里的人，按展品拍
  const close = m || art || none || want || !(any || rest.length) ? null : await soft(vision.findPerson(v.t));
  let sub = null, kind = null; const mark = async () => { const b = s.seen.pick, q = await soft(pickAt(v.t, { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 }, b)); return { ...(q && overlap(q.box, b) > .35 ? q : plainSub(b)), body: b.body }; };   // 你点的主体，在原图上再认清楚一次
  if (want) { sub = await mark(); kind = chosen(s.info, sub, await soft(around(v.t, sub.box, scenes.classify))); } else if (!m || lead(m, s.info, { cover: 1, box: { x0: 0, x1: 0, y0: 0, y1: 0 } }) === 'scene') { sub = await soft(subject.find(v.t)); if (lead(m, s.info, sub) === 'scene') m = null; }
  if (!m && !want && !(close && close.cover > .3 && (s.info?.kinds?.pet ?? 0) < .6 && (s.info?.kinds?.food ?? 0) < .6 && personish(s.info))) kind = decide(s.info, sub, art);

  if (kind && !want && nothing(v.map)) return plain(s, '画面几乎全是干净的留白，裁掉就没有空旷的感觉了，所以留全，颜色也不多动');
  if (kind?.whole) sub = null;
  // 仰拍的楼、歪了的画，先摆正
  let tilt = 0; if (kind && (KINDS[kind.base]?.up || KINDS[kind.id].up || kind.flat)) {
    const g = mk(v.a < 1 ? 192 : 256, Math.round((v.a < 1 ? 192 : 256) / v.a)); g[1].drawImage(v.t, 0, 0, g[0].width, g[0].height); const fov = v.a < 1 ? vfov : 2 * Math.atan(Math.tan(vfov * Math.PI / 360) * .75) * 180 / Math.PI, l = leaning(g[1].getImageData(0, 0, g[0].width, g[0].height), fov, s.pitch ?? null), down = ['room', 'text'].includes(kind.id) || s.pitch != null;
    const big = l && Math.abs(l.pitch) + Math.abs(l.roll) > 1.5 && l.sure > .1 && l.gain > (s.pitch == null ? 1.35 : 1.12) && (l.pitch >= -1 || down); if (big) { let p = Math.max(-14, Math.min(17, l.pitch * .85)), c = null; const r = Math.abs(l.roll) > .7 ? l.roll : 0; while (!c && Math.abs(p) > 2) { c = grader.upright(s.canvas, fov, p, r); if (!c) p *= .8; } if (c) { s.canvas.width = 0; s.canvas = c; tilt = l.pitch; if (r) s.fixed = Math.max(s.fixed ?? 0, Math.abs(r)); v = views(c); sub = want ? await mark() : await soft(subject.find(v.t)); } }
  }
  const { t, a, small, map } = v, sky = kind && KINDS[kind.id].solo && kind.id !== 'car' ? null : ['room', 'text'].includes(kind?.id) || (s.info?.kinds?.room ?? 0) > .6 ? null : findSky(small, map), place = scenes.NAMES[s.info?.id], hz = skyline(sky, map);
  if (kind) {
    s.kind = kind; s.sub = sub; s.plan = planScene(map, { aspect: a, kind, sub, sky, still: true, seen: s.seen, zoom: zoom(), people: rest.map(p => measure(p, a)).filter(q => q && usable(q) && q.headH < .3) });
    const d = developScene(s.canvas, { t, kind, sub, sky, info: s.info, tilt }); s.x = d.x; s.care = d.plan; s.picks = recommendScene(kind, d.d, s.info?.light, d.plan.look, habit.scene);
  } else if (m) {
    const show = (s.info?.kinds?.exhibit ?? 0) > .6 && m.headH < .2; let env = show ? { kind: 'building' } : backdrop(m, s.info, { sky, dull: dull(sky), hz, img: small }); if (env) { const mark = env.ride || ['building', 'land'].includes(env.kind) ? await soft(landmark(t, m)) : null; env = backdrop(m, s.info, { sky, dull: dull(sky), hz, img: small, mark }); }
    s.env = env; s.plan = planPerson(m, map, { aspect: a, scene: s.info?.id, place: env?.noun ?? place, still: true, seen: s.seen, zoom: zoom(), env, group: crew(rest, m, a) });
    const d = await develop(s.canvas, { t, small, m, info: s.info, map, mesh, env, sky }); s.x = d.x; s.care = d.plan; s.picks = recommend({ ...d.st, lean: d.plan.look, scene: s.info?.scene, light: s.info?.light, person: Math.min(1, m.headH / .1) }, habit);
  } else {   // 贴得很近的背影、侧脸：认不出骨骼，但知道人在哪
    s.plan = planScene(map, { aspect: a, kind: { id: 'thing' }, sub: { box: close, x: (close.x0 + close.x1) / 2, y: (close.y0 + close.y1) / 2, cover: close.cover }, still: true, seen: s.seen, zoom: zoom() }); s.plan.name = '人像'; s.plan.why = s.plan.why.map((w, i) => (i ? w.replaceAll('主体', '人') : '这张看人的轮廓'));
    const d = await develop(s.canvas, { t, small, m: null, info: s.info, map, mesh: null }); s.x = d.x; s.care = d.plan; s.picks = recommend({ ...d.st, lean: d.plan.look, scene: s.info?.scene, light: s.info?.light, person: 1 }, habit);
  }
  told(s, m); return s;
}
// 说清楚成片和你取景时看到的亮框是什么关系：一样就说一样，动过就说为什么动
function told(s, m) {
  const k = s.seen?.crop, p = s.plan, c = p.crop, all = c.w * c.h > .97, N = s.kind ? KINDS[s.kind.id].noun.replace(/^它$/, '主体') : '人', say = t => p.why.splice(1, 0, t);
  if (!k) { if (!all) say(`按快门时亮框还没出来，这个 ${p.key} 是拍完才挑的。想要整张，点下面的“裁切”选“整幅”`); return; }
  if (same(k, c) > .85) { say(all ? '和你拍的时候看到的一样，整幅留下' : `就是你拍的时候看到的亮框，比例 ${p.key}`); return; }
  const b = m ? { x0: m.x0, x1: m.x1, y0: m.headTop, y1: 0 } : s.sub?.box, hit = b && (b.x0 < k.x - .01 && c.x < k.x - .01 || b.x1 > k.x + k.w + .01 && c.x + c.w > k.x + k.w + .01 || b.y0 < k.y - .01 && c.y < k.y - .01 || b.y1 > k.y + k.h + .01 && c.y + c.h > k.y + k.h + .01);
  say(hit ? `拍完用原图细看，亮框会切到${N}，所以多留了一点` : p.key === 'full' ? `拍完细看，${N}要完整，所以比亮框多留了一圈` : `拍完用原图细看，比亮框${c.w * c.h > k.w * k.h * 1.05 ? '放宽' : c.w * c.h < k.w * k.h * .95 ? '收紧' : '挪动'}了一点，比例 ${p.key}`);
}
// 画面里的其他人：和主角差不多大的是一起合影的，小的、只露半个的是路人
export const crew = (list, m, a) => list.map(p => measure(p, a)).filter(q => q && usable(q)).map(q => ({ x0: q.x0, x1: q.x1, headTop: q.headTop, feetY: q.feetY, size: Math.min(1, q.headH / m.headH), stray: q.headH < m.headH * .55 }));
// 转正，取转正后能放下的最大画面
export function turn(c, q) {
  const t = Math.abs(q) * Math.PI / 180, w = c.width, h = c.height, k = Math.min(w / (w * Math.cos(t) + h * Math.sin(t)), h / (w * Math.sin(t) + h * Math.cos(t))), [o, x] = mk(Math.round(w * k), Math.round(h * k)); x.translate(o.width / 2, o.height / 2); x.rotate(q * Math.PI / 180); x.drawImage(c, -w / 2, -h / 2); c.width = c.height = 0; return o;
}
// 画面里大块像人的东西，真的是人，还是一碗面、一只猫
const personish = info => { const p = info?.kinds; return !p || Math.max(...Object.values(p)) < .8; };
