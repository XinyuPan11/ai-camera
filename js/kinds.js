// 题材表：相机自己认出在拍什么，每一类有自己的取景提示、裁切标准、修图目标。用户不用切换模式。纯函数。
// fill：主体该占画面多大；centre：居中的偏好；edge：主体四周至少留多少；up：竖线要不要校正
// 修图目标：wb 去色偏的力度，mid 画面（或主体）该有多亮，clear 质感，vivid 颜色，focus 突出主体，haze 去雾，sky 天空
export const KINDS = {
  food:     { name: '美食', noun: '食物', view: '这张看食物的色泽和质感', solo: 1, fill: [.66, .96], centre: .3, edge: .02, wb: .8, mid: .56, clear: .5, vivid: .5, focus: .55, warm: .5 },
  pet:      { name: '动物', noun: '它', view: '这张看它的神态', solo: 1, fill: [.62, .86], centre: .1, edge: .04, wb: .5, mid: .5, clear: .6, vivid: .25, focus: .6 },
  flower:   { name: '花草', noun: '花草', view: '这张看花草的形状和颜色', solo: 1, fill: [.66, .9], centre: .1, edge: .03, wb: .6, mid: .52, clear: .35, vivid: .3, focus: .5 },
  thing:    { name: '物件', noun: '主体', view: '这张看这件东西的样子和质地', solo: 1, fill: [.58, .8], centre: .35, edge: .07, wb: .85, mid: .58, clear: .5, vivid: .15, focus: .5 },
  exhibit:  { name: '展品', noun: '展品', view: '这张看展品的形和细节', solo: 1, fill: [.66, .88], centre: .35, edge: .05, wb: .6, mid: .5, clear: .6, vivid: .1, focus: .8 },
  car:      { name: '车船', noun: '主体', view: '这张看它的线条', solo: 1, fill: [.66, .88], centre: .08, edge: .05, wb: .55, mid: .48, clear: .65, vivid: .3, focus: .5, sky: .6 },
  building: { name: '建筑', noun: '建筑', view: '这张看建筑的线条和体量', fill: [.6, .92], centre: .2, edge: .03, up: 1, wb: .5, mid: .49, clear: .75, vivid: .3, focus: .15, haze: .6, sky: .8 },
  land:     { name: '风景', noun: '主体', view: '这张看远近的层次', fill: [.1, .5], centre: 0, edge: .03, wb: .35, mid: .46, clear: .65, vivid: .5, focus: 0, haze: .7, sky: 1 },
  street:   { name: '街景', noun: '主体', view: '这张看街上的纵深和气氛', fill: [.1, .6], centre: .05, edge: .03, up: 1, wb: .4, mid: .46, clear: .55, vivid: .3, focus: 0, haze: .5, sky: .7 },
  room:     { name: '室内', noun: '主体', view: '这张看空间和光线', fill: [.2, .7], centre: .1, edge: .03, up: 1, wb: .65, mid: .57, clear: .4, vivid: .15, focus: 0 },
  text:     { name: '文字', noun: '文字', view: '这张要看得清字', whole: 1, up: 1, wb: 1, mid: .72, clear: .6, vivid: 0, focus: 0 },
  night:    { name: '夜景', noun: '灯光', view: '这张看灯光和夜色', fill: [.1, .7], centre: .05, edge: .03, wb: .3, mid: .3, clear: .4, vivid: .25, focus: 0 },
};
const SCENIC = ['land', 'building', 'street', 'room'], top = (p, ids) => ids.reduce((a, b) => ((p[b] ?? 0) > (p[a] ?? 0) ? b : a));

// info：场景识别的概率；sub：找到的主体（可为空）。返回 {id, base, sure}
export function decide(info, sub, art = false) {
  if (art && !(top(info?.kinds ?? {}, ['food', 'pet', 'flower', 'car', 'thing']) !== 'thing' && Math.max(...['food', 'pet', 'flower', 'car'].map(k => info?.kinds?.[k] ?? 0)) > .7)) return { id: 'exhibit', base: 'exhibit', sure: 1, flat: (info?.art?.flat ?? 0) > .5 };
  const p = info?.kinds; if (!p) return { id: sub && sub.cover > .06 ? 'thing' : 'land', base: 'land', sure: 0 };
  let id = top(p, Object.keys(p)); const sure = p[id];
  if (id === 'text' && sure < .9) id = sub?.cover > .04 ? 'thing' : top(p, SCENIC);   // 招牌、雨伞上有几个字不算“拍文字”
  // 认出是动物、车，但在画面里只有一丁点，那拍的其实是风景
  // 身后是海、山、雪原这种大景时，它得再大一点才算主角，不然裁进去就把景丢了
  const wide = ['sea', 'lake', 'mountain', 'snow', 'green'].reduce((t, k) => t + (info.scene?.[k] ?? 0), 0) > .5; const whole = ['flower', 'food'].includes(id) && sure > .6 && Math.max(...SCENIC.map(k => p[k] ?? 0)) < .12 && !(sub?.cover > .015); if (whole) return { id, base: id, sure, whole };   // 一整片叶子、一锅菜铺满画面：没有哪一处更突出，但拍的就是它
  if (KINDS[id].solo && !(sub?.cover > (wide && id !== 'flower' ? .045 : .015))) id = top(p, SCENIC);
  const base = id; if (SCENIC.includes(id) && id !== 'room' && (info.light?.dark ?? 0) > .5) id = 'night';
  return { id, base, sure, flat: id === 'exhibit' && (info.art?.flat ?? 0) > .5, tall: id === 'food' && (info.dish?.tall ?? 0) > .6 };
}
// 你点了一样东西：按凑近看到的样子认它是什么。认不出是哪一类的，都当“物件”拍
export function chosen(info, sub, near = null) {
  if (sub.body) return { id: 'thing', base: 'thing', sure: .5 };   // 点在头没拍全的人身上：别猜成动物、衣服架子
  const k = decide({ ...info, ...(near ? { kinds: near.kinds, dish: near.dish, art: near.art } : null) }, { ...sub, cover: Math.max(sub.cover, .2) }); if (KINDS[k.id].solo) return { ...k, whole: false, flat: false };
  return k.base === 'building' && sub.cover > .12 ? { ...k, flat: false } : { id: 'thing', base: 'thing', sure: k.sure };
}
// 画面里又有人又有东西时拍谁：人小、而且明显在拍别的东西，才算拍东西
export const maybeThing = (m, info) => !!m && m.headH < .13 && ['food', 'flower', 'pet', 'thing'].some(k => (info?.kinds?.[k] ?? 0) > .85);
export const aside = m => m.headH < .05 && Math.abs(m.cx - .5) > .33;   // 远远地在画面边上的人，只是路过
export function lead(m, info, sub) {
  if (!m || aside(m)) return 'scene'; if (m.art || (m.headTop > .74 && m.headH < .2 && !m.feetSeen)) return 'scene'; if (!maybeThing(m, info) || !(sub?.cover > .08)) return 'person';
  const b = sub.box, w = Math.min(b.x1, m.x1) - Math.max(b.x0, m.x0), h = Math.min(b.y1, m.feetY) - Math.max(b.y0, m.headTop), share = w > 0 && h > 0 ? w * h / ((b.x1 - b.x0) * (b.y1 - b.y0)) : 0;
  return share < .35 ? 'scene' : 'person';
}

// 人和背景结合：人不大、身后是有看头的景。noun 用在说明里
const NOUN = { land: '风景', building: '建筑', street: '街景', night: '夜景' };
export function backdrop(m, info, { sky, dull, mark, hz, img }) {
  if (!m || !info?.kinds || m.headH > .2) return null; const p = info.kinds, show = (p.exhibit ?? 0) > .6 && mark; if (show) return { worth: .8, kind: 'exhibit', noun: '展品', mark, dull: false, line: 0, hz: null, ...(img ? separate(img, m) : { apart: 0 }) }; if (m.headH > .135) return null;
  const ride = (p.car ?? 0) > .6 && mark !== null; const out = (p.land ?? 0) + (p.building ?? 0) + (p.street ?? 0) + (ride ? p.car * .7 : 0), kind = top(p, ['land', 'building', 'street']);
  const views = ['sea', 'lake', 'mountain', 'building', 'oldtown', 'snow', 'flower', 'green'].reduce((a, k) => a + (info.scene?.[k] ?? 0), 0);   // 人站在景里时，场景描述比题材更准
  const worth = Math.min(1, Math.max(out, views * .9) * (dull ? .7 : 1) + (mark ? .25 : 0) + (sky && !dull ? .15 : 0)); if (worth < .4) return null;
  const sc = info.scene ?? {}, s = Object.keys(sc).reduce((a, b) => (sc[b] > (sc[a] ?? 0) ? b : a), ''), noun = ride ? '交通工具' : (info.light?.dark ?? 0) > .6 ? NOUN.night : { sea: '海', lake: '水面', mountain: '山', green: '树林', flower: '花', oldtown: '老建筑', building: '建筑', snow: '雪景', street: '街道' }[s] ?? NOUN[kind];
  return { worth, kind, noun, ride, mark, dull, line: sky?.line ?? 0, peak: sky?.peak ?? null, hz, ...(img ? separate(img, m) : { apart: 0 }) };
}
// 人和紧挨着的背后差多亮。差得太少，人会陷进背景里。同时看左右哪边换过去更清楚
export function separate(img, m) {
  const { data: d, width: w, height: h } = img, avg = (x0, x1, y0, y1) => { let s = 0, n = 0; for (let y = Math.max(0, Math.floor(y0 * h)); y < Math.min(h, y1 * h); y++) for (let x = Math.max(0, Math.floor(x0 * w)); x < Math.min(w, x1 * w); x++) { const i = (y * w + x) * 4; s += (.299 * d[i] + .587 * d[i + 1] + .114 * d[i + 2]) / 255; n++; } return n ? s / n : null; };
  const W = m.x1 - m.x0, y0 = m.headTop, y1 = Math.min(1, m.hipY), me = avg(m.x0 + W * .3, m.x1 - W * .3, y0, y1), at = k => avg(m.x0 + W * k, m.x1 + W * k, y0, y1), L = at(-1), R = at(1), near = [L, R].filter(v => v != null); if (me == null || !near.length) return { apart: 0 };
  const bg = near.reduce((a, b) => a + b) / near.length, l2 = at(-2.4), r2 = at(2.4), dl = l2 == null ? 0 : Math.abs(l2 - me), dr = r2 == null ? 0 : Math.abs(r2 - me), apart = Math.abs(bg - me);
  return { apart, darker: me < bg, better: Math.max(dl, dr) > apart + .14 ? (dl > dr ? 'L' : 'R') : null };
}
