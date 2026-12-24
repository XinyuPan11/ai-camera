// 姿势导演：看场景、站坐、朝向，自己决定让对方做什么。
// 只是建议，从不拦着快门；你每拍一张，它换下一个动作。
const face = m => !m.back && Math.abs(m.yaw) < .14, aside = m => !!m.back || Math.abs(m.yaw) > .16;
export const CUES = {
  turn:   { text: '身体转过去一点，别正对镜头', ok: m => m.shoulder < .75 },
  weight: { text: '重心放到后面那只脚，前脚放松' },
  chin:   { text: '额头往前送一点，下巴微微收' },
  squinch: { text: '下眼皮轻轻用点力，眼睛像在笑', ok: face },
  breathe: { text: '闭上眼睛，呼一口气，再睁开看我', ok: face },
  leanin: { text: '上半身往我这边倾一点' },
  slow:   { text: '头慢慢转向我，眼睛最后再看过来', ok: face },
  arm:    { text: '手臂离开身体一点，手放松' },
  pocket: { text: '一只手轻轻插进口袋' },
  away:   { text: '看向旁边，不要看镜头', ok: aside },
  back:   { text: '好，现在看我', ok: face },
  walk:   { text: '慢慢往前走，不用看镜头', ok: m => (m.anklesOK ? m.ankleGap > .42 : null) },
  cup:    { text: '双手捧着杯子，看向窗外', ok: aside },
  lean:   { text: '轻轻靠着墙，肩膀放松' },
  hair:   { text: '用手轻轻拨一下头发' },
  view:   { text: '转过去，看看远处的风景', ok: aside },
  glance: { text: '慢慢回头看我', ok: face },
  smile:  { text: '想一件开心的事，笑一下', ok: face },
  sit:    { text: '坐直一点，身体稍微往前倾' },
  flower: { text: '低头，轻轻闻一下花' },
  lookup: { text: '抬头，看看上面的建筑' },
  light:  { text: '脸往亮的那一边转一点' },
  lights: { text: '慢慢侧过脸，看向旁边的灯光', ok: aside },
  gather: { text: '大家靠近一点，头往中间凑' },
  together: { text: '一起看我，数到三就笑' },
};
const BY = {
  cafe: ['cup', 'smile'], home: ['away', 'smile'], street: ['walk', 'glance'], night: ['lights', 'back'], sea: ['view', 'glance'], lake: ['view', 'glance'],
  mountain: ['view', 'glance'], green: ['hair', 'smile'], flower: ['flower', 'smile'], building: ['lookup', 'back'], oldtown: ['walk', 'glance'], wall: ['lean', 'back'], stairs: ['away', 'smile'], snow: ['hair', 'smile'],
};
// c: {scene, shot, dark（脸比背景暗很多）}
export function choose(m, c) {
  if (c.group) return c.dark ? ['light', 'gather', 'together'] : ['gather', 'together', 'breathe'];   // 好几个人：单人的动作不知道是对谁说的
  let [a, b] = BY[c.scene] ?? ['away', 'back'];
  const legs = c.shot === 'full' || c.shot === 'place';
  if (m.sitting) { if (a === 'walk' || a === 'lean' || a === 'view') a = 'sit'; }
  else if (a === 'walk' && !legs) a = 'away';                       // 看不到腿，走路没意义
  if (c.shot === 'close') a = a === 'flower' || a === 'cup' ? a : 'chin';
  if (c.dark) a = 'light';                                          // 光不对，先解决光
  else if (!m.sitting && legs && m.shoulder > .88 && a !== 'walk') a = 'turn';
  if (legs && !m.sitting && a !== 'walk' && b !== 'weight') b = b === 'glance' ? b : 'weight';   // 站着的全身照，重心放后脚最显挺拔
  if (m.back) { a = 'glance'; if (b === 'glance') b = 'away'; }        // 已经背对着了，就从回头开始
  // 后面备几个百搭的动作，接着拍也有新东西
  const more = c.shot === 'close' ? ['squinch', 'breathe', 'smile', 'away'] : legs && !m.sitting ? ['weight', 'pocket', 'slow', 'smile', 'away'] : ['leanin', 'breathe', 'smile', 'slow', 'away'];
  return [...new Set([a, b, ...more])].slice(0, 5);
}

export class PoseDirector {
  constructor(o = {}) { this.o = { settle: 500, hold: 1300, give: 3000, ...o }; this.stop(); }
  start(ids) { this.ids = ids; this.i = 0; this.at = null; }
  stop() { this.ids = []; this.i = 0; this.at = null; }
  next() { this.i++; this.at = null; }
  get on() { return this.i < this.ids.length; }
  // 返回 {id, text, say?（本次开口）, good（动作差不多了，正是时候）}
  step(m, now, speaking = false) {
    if (!this.on) return null;
    const id = this.ids[this.i], c = CUES[id];
    if (this.at == null) { this.at = now; this.heard = false; return { id, text: c.text, say: id, good: false }; }
    if (speaking && !this.heard) { this.at = now; return { id, text: c.text, good: false }; }
    this.heard = true; const t = now - this.at, ok = m && c.ok ? c.ok(m) : null;
    return { id, text: c.text, good: t > this.o.give || (t > this.o.settle && ok === true) || (t > this.o.hold && ok === null) };
  }
}
