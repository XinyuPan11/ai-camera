// 取景时没有人（或者人只是路过）：看懂在拍什么，定下主体，供实时构图用。
import { analyse, signature } from './compose.js';
import { decide, lead, maybeThing, KINDS } from './kinds.js';
import * as scenes from './scene.js';
import * as subject from './subject.js';

const pads = [0, 1].map(() => document.createElement('canvas')); let no = 0;   // 两张轮着用：一张正在认，一张存新的

// 画面里有没有值得拍的东西：对着白墙、地板、一片黑，就先不急着构图
const spread = map => { const n = map.L.length; let m = 0, q = 0; for (const v of map.L) m += v; m /= n; for (const v of map.L) q += (v - m) ** 2; return Math.sqrt(q / n); };
export const blank = map => spread(map) < 9 || map.meanEdge < 3.2;
export const nothing = map => spread(map) < 9 && map.meanEdge < 3.2;   // 拍都拍了，要更严一点：真的什么都没有

// 把这一帧存下来，题材当场开始认，不等找人的结果。at：这一帧拍下的时刻
export function glance(src, w, h, img, at) {
  const c = pads[no ^= 1], k = 480 / Math.max(w, h); c.width = Math.round(w * k); c.height = Math.round(h * k); c.getContext('2d', { willReadFrequently: true }).drawImage(src, 0, 0, c.width, c.height);
  const info = scenes.classify(c, c.width, c.height); info.catch(() => {}); return { c, img, at, info };
}
// 没有人：再找出主体。构图就按那一帧算，手机这期间动了多少由陀螺仪和画面比对补上
export async function read({ c, img, at, info: got }) {
  const [info, sub] = await Promise.all([got, subject.find(c)]), kind = decide(info, sub), map = analyse(img);
  return { kind, sub: kind.whole ? null : sub, info, map, img, at, sign: signature(img), empty: blank(map) };
}
// 有人时也判断一次：是真人，还是雕像、画；人只是路过，还是主角
export async function real({ c, info: got }, m) {
  const info = await got, show = (info?.kinds?.exhibit ?? 0) > .35; if (show || m.headH < .09) { const r = await scenes.whatIs(c, { x0: m.x0, x1: m.x1, y0: m.headTop, y1: Math.min(1, m.feetY) }); if (r.none > .7 || (show && r.art > (m.headH < .06 ? .45 : .6))) return false; }
  if (maybeThing(m, info) || lead(m, info, { cover: 1, box: { x0: 0, x1: 0, y0: 0, y1: 0 } }) === 'scene') return lead(m, info, await subject.find(c)) !== 'scene';
  return true;
}
// 你点的这个，是真人还是雕像、画
export const human = async ({ c }, m) => { const r = await scenes.whatIs(c, { x0: m.x0, x1: m.x1, y0: m.headTop, y1: Math.min(1, m.feetY) }); return !(r.art > .6 || r.none > .8); };
export const nameOf = kind => KINDS[kind.id].name;
// 主体还没找出来，但不管它是大是小题材都一样：先告诉你认出了什么。拿不准就不说，免得改口
export function guess(info) { const a = decide(info, { cover: .3 }), b = decide(info, { cover: .03 }); return a.id === b.id && a.sure > .8 ? KINDS[a.id].name : ''; }
