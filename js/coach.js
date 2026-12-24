// 取景流程：认出在拍什么 → 给一个目标点 → 对准后提示可以按快门。什么时候拍，永远由用户决定。
// 能靠裁切、旋转、变焦解决的，都不让用户动。真要走动时最多提一次，而且有时间上限。
// 和正常相机一样：快门从头到尾都能按，识别在后台做；一旦可以拍就锁住，有人经过、画面换了都不收回，新的构图好了直接换上。
// 你只管大体框住：亮框就是成片，相机在你框住的画面里挑最好的一块和比例。圆点是“还能更好”的建议，可以拍以后也会出现，不理它也行。
import { overflow, intoFrame } from './compose.js';
import { KINDS } from './kinds.js';

export const AIM_OK = .06, AIM_FREE = .07;   // 圆点离圆圈多近算对准；多近根本不用动
const HINTS = {
  stepL:  { act: 'walk-left', text: '向左走一步', why: '头顶后面有根杆子，走一步就分开了' },
  stepR:  { act: 'walk-right', text: '向右走一步', why: '头顶后面有根杆子，走一步就分开了' },
  closer: { act: 'walk-forward', text: '往前走几步', why: '人太小了，看不清表情' },
  stepBack: { act: 'walk-back', text: '退后两步', why: '离太近鼻子会变大，退远一点，我来放大' },
  shade:  { act: 'walk-forward', text: '带对方走到阴影里', why: '太阳太硬，脸上会有一块块黑影' },
  raise:  { act: 'lift-up', text: '手机举到对方眼睛的高度', why: '从下往上拍，下巴和脸会显大' },
  lower:  { act: 'lift-down', text: '手机放低到腰的高度', why: '从高处往下拍，腿会显短' },
  // 人和背景一起拍
  moveL:  { act: 'walk-left', text: '让对方往你的左手边走两步', why: '现在人和背后差不多亮，分不出来' },
  moveR:  { act: 'walk-right', text: '让对方往你的右手边走两步', why: '现在人和背后差不多亮，分不出来' },
  // 没有人的画面
  overhead: { act: 'lift-up', text: '手机举高，斜着往下拍', why: '太平了只看得见盘子边，看不到里面' },
  level:  { act: 'lift-down', text: '手机放低，斜着平过去拍', why: '它有高度，从正上方拍就扁了' },
  squat:  { act: 'lift-down', text: '蹲下来，和它一样高', why: '从上往下拍，头大腿短，也看不到眼神' },
  backoff: { act: 'walk-back', text: '退远几步，手机端平一点', why: '仰得太多，楼会往后倒' },
  nearer: { act: 'walk-forward', text: '靠近一点', why: '它在画面里太小了' },
  whole:  { act: 'walk-back', text: '退后一点，拍完整', why: '有一部分在画面外' },
};
export function hintFor(m, c, was) {
  if (!m) return null;
  if (c.harsh > (was === 'harsh' ? 1.8 : 2.4)) return { kind: 'harsh', id: 'shade' };
  // 人头约 23 厘米高，由它在画面里的大小推出距离。一米以内，近大远小会让脸变形
  const far = .174 * (c.zoom ?? 1) / m.headH; if (far < (was === 'near' ? 1.2 : .95)) return { kind: 'near', id: 'stepBack' };
  if (c.pole != null && Math.abs(c.pole) < (was === 'pole' ? .85 : .45)) return { kind: 'pole', id: c.pole >= 0 ? 'stepR' : 'stepL' };
  if (c.sunk) return { kind: 'sunk', id: c.sunk === 'L' ? 'moveL' : 'moveR' };
  if (m.headH < (was === 'far' ? .055 : .042) && !c.env) return { kind: 'far', id: 'closer' };
  if (c.pitch != null && m.feetSeen && m.feetY < 1.05 && c.pitch < (was === 'high' ? -8 : -16)) return { kind: 'high', id: 'lower' };
  if (c.pitch != null && !m.back && m.headH > .11 && c.pitch > (was === 'low' ? 8 : 15)) return { kind: 'low', id: 'raise' };
  return null;
}
// 没有人的画面：每一类只提醒最影响成片、裁切又补不回来的那一件事。s：实时认出的主体
export function sceneHint(s, c, was) {
  if (!s) return null; const { kind, sub } = s, K = KINDS[kind.id], b = sub?.box, p = c.pitch, on = (id, yes, stay) => (was === id ? stay : yes);
  if (b && K.solo) { const side = [b.x0 <= .012, b.x1 >= .988, b.y0 <= .012, b.y1 >= .988].filter(Boolean).length, big = Math.max(b.x1 - b.x0, b.y1 - b.y0) * Math.min(2, c.zoomMax ?? 1); if (['thing', 'exhibit', 'car', 'pet'].includes(kind.id) && side >= 2 && !kind.flat) return { kind: 'whole', id: 'whole' }; if (on('nearer', big < .3, big < .36)) return { kind: 'nearer', id: 'nearer' }; }
  if (p == null) return null;
  if (kind.id === 'food') { if (!kind.tall && on('overhead', p > -16, p > -26)) return { kind: 'overhead', id: 'overhead' }; if (kind.tall && on('level', p < -60, p < -48)) return { kind: 'level', id: 'level' }; }
  if (kind.id === 'pet' && on('squat', p < -34, p < -22)) return { kind: 'squat', id: 'squat' };
  if (kind.id === 'building' && on('backoff', p > 26, p > 20)) return { kind: 'backoff', id: 'backoff' };
  return null;
}
export const SEE = { state: 'look', text: '随时可以按快门', why: '想拍哪一样，点一下它', act: 'find' };
const EMPTY = { state: 'look', text: '把镜头对准想拍的', why: '人、风景、吃的、展品都行；点一下，它就是主角', act: 'find' };
const HOLD = { state: 'ready', ok: true, held: true, text: '可以按快门了', why: '画面变了，我重新看一下，不耽误拍', act: 'ok' };
const MISS = { head: { state: 'look', text: '把对方的头拍进来', why: '手机抬高一点，或者退后几步', act: 'lift-up' }, edge: { state: 'look', text: '把人移到画面中间', why: '现在有一半在画面外', act: 'find' }, far: { state: 'look', text: '往前走几步', why: '人太小了，看不清表情', act: 'walk-forward' } };

export class Coach {
  constructor(o = {}) { this.o = { look: 200, wait: 1200, hint: 4500, near: 2500, far: 3500, hold: 120, lost: 900, drift: 800, keep: 2500, show: .1, calm: 400, tire: 8000, flash: 1200, ...o }; this.reset(); }
  reset() { this.state = 'look'; this.turned = this.again = false; this.scenic = false; this.at = null; this.seen = null; this.plan = null; this.hint = null; this.hinted = false; this.poleN = 0; this.okAt = this.lostAt = this.offAt = this.bigAt = this.heldAt = this.dotAt = this.lockAt = null; this.dot = this.tired = false; this.said = {}; }
  // 换一个目标重新想。已经可以拍的，在新的构图出来之前一直保持可以拍。same：还是同一样东西，说过的话不再说
  renew(now, same) { const { hinted, said, state, heldAt, turned, again } = this; this.reset(); this.turned = turned && again; this.heldAt = state === 'ready' ? now : heldAt; if (same) { this.hinted = hinted; this.said = said; this.turned = turned; } }
  #held(now) { return this.heldAt != null && now - this.heldAt < this.o.keep; }   // 刚说过可以拍：不收回，也不再叫人走位
  #wait(now, r) { return this.#held(now) ? HOLD : r; }
  #go(state, now) { this.state = state; this.at = now; this.okAt = this.offAt = null; }
  #say(id) { if (this.said[id]) return undefined; this.said[id] = 1; return id; }
  // 位置随时间变，画面每次刷新都会来问一次
  // now：现在按下去会裁成哪一块，一定在画面里。取景画的框、成片裁的框都是它
  place(move) { const p = this.plan, i = p.inside?.crop ?? p.crop, now = intoFrame({ ...i, x: i.x + move.x, y: i.y + move.y }), crop = { ...p.crop, x: p.crop.x + move.x, y: p.crop.y + move.y }, x = crop.x + crop.w / 2, y = crop.y + crop.h / 2; return { crop, now, target: { x, y, d: Math.hypot(x - .5, y - .5) } }; }
  // 画面变焦 z 倍后，构图框跟着放大
  zoomed(z, move) { const { crop: c } = this.place(move); this.plan = { ...this.plan, crop: { x: (c.x - .5) * z + .5, y: (c.y - .5) * z + .5, w: c.w * z, h: c.h * z } }; this.size *= z; this.d0 *= z; }

  // c.s：没有人时认出的主体 {kind, sub}，画面换了就是 null；c.empty：画面里没东西；c.away：镜头正转去别处，别叫人转回来
  // c: {m, harsh（脸上明暗差几倍）, zoom, miss（有人但拍不了：head 头在画面外，far 太小，edge 在边上）, sceneReady, pole, pitch, aspect, move（目标点移动量）, makePlan(只在眼前的画面里挑), anchor(plan)}
  step(c, now) {
    this.at ??= now; const { m } = c, t = now - this.at;
    if (this.state === 'look') {
      if (!m && c.s) {   // 没有人：认出题材就直接构图
        const h = this.hinted || this.#held(now) ? null : sceneHint(c.s, c); if (h) { this.hint = h; this.hinted = true; this.#go('hint', now); return this.#hint(c, now, this.#say(h.id)); }
        return this.#start(c, now);
      }
      if (!m) { this.seen = null; this.poleN = 0; return this.#wait(now, MISS[c.miss] ?? (c.empty ? EMPTY : SEE)); }
      this.poleN = c.pole != null && Math.abs(c.pole) < .45 ? this.poleN + 1 : 0; this.seen ??= now;
      const long = now - this.seen; if (long < this.o.look || (!c.sceneReady && long < this.o.wait)) return this.#wait(now, SEE);
      const h = this.hinted || this.#held(now) ? null : hintFor(m, { ...c, pole: this.poleN >= 3 ? c.pole : null });
      if (h) { this.hint = { ...h, off: c.pole }; this.hinted = true; this.#go('hint', now); return this.#hint(c, now, this.#say(h.id)); }
      return this.#start(c, now);
    }
    const gone = this.scenic ? !c.s && this.state !== 'hint' : !m;   // 拍的是人就看人在不在，拍的是景就看画面换没换
    if (this.state === 'hint' ? !m && !c.s : gone) { this.lostAt ??= now; if (now - this.lostAt >= (this.scenic ? 0 : this.o.lost)) { this.renew(now, true); return this.#wait(now, MISS[c.miss] ?? SEE); } } else this.lostAt = null;
    if (this.state === 'hint') {
      const h = m ? hintFor(m, c, this.hint.kind) : sceneHint(c.s, c, this.hint.kind), worse = this.hint.kind === 'pole' && c.pole != null && Math.abs(c.pole) < Math.abs(this.hint.off) - .25;
      if ((m || c.s) && (!h || h.kind !== this.hint.kind || worse || t > this.o.hint)) return this.#start(c, now);
      return this.#hint(c, now);
    }
    // 人走近走远很多，原来的构图就不成立了，重新想
    if (m && !this.scenic && Math.abs(Math.log(m.headH / this.size)) > .4) { this.bigAt ??= now; if (now - this.bigAt > 900) { this.bigAt = null; if (this.state === 'ready') this.heldAt = now; return this.#start(c, now); } } else this.bigAt = null;
    const p = this.plan, at = this.place(c.move), d = at.target.d, base = { ...at, plan: p, why: p.why[0] };
    // 你把手机转到别处、停下来了：换了大体框架，就在新的画面里重新挑。人当场重算，景要后台重看一眼（redo）
    let redo = false; if (d > Math.max(this.d0, AIM_OK) + .16) { this.offAt ??= now; if (now - this.offAt > this.o.drift) { if (this.scenic) { redo = true; this.turned = false; } else if (m) { this.offAt = null; this.turned = false; if (this.state === 'ready') this.heldAt = now; return this.#start(c, now); } } } else this.offAt = null;
    // 叫你转，你也转了、停下来了，不一定正好对准：新的东西已经进了画面，就在眼前重新挑，不再叫人转
    if (p.turn && !this.again) { const q = at.target, far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y); if (!this.rest || far(q, this.rest) > .025) this.rest = { x: q.x, y: q.y, t: now }; else if (now - this.rest.t > 700 && far(q, this.goal) > .07) { this.turned = true; if (this.scenic) this.again = true; else if (m) { if (this.state === 'ready') this.heldAt = now; return this.#start(c, now); } } } redo ||= this.again;
    const dx = at.target.x - .5, dy = at.target.y - .5, turn = `turn-${Math.abs(dx) * c.aspect > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up'}`, better = p.ask ?? (p.picked && p.spot ? p.spot : p.turn ? p.why[1] ?? p.why[0] : '摆到正中间拍，更清楚也不变形'), now0 = p.inside ?? p, keep = `亮框就是成片 · ${now0.why[1] ?? now0.why[0]}`;
    if (this.state === 'ready') {   // 锁住：说过可以拍，就一直可以拍。圆点偏了只是建议
      let aimed = false;
      // 圆点进了圆圈，亮着停一会儿再收，让你看清楚已经对准。你点过的主体，圆点一直等你，不会等累了自己收掉
      if (this.dot) {
        if (d < AIM_OK || (this.lockAt != null && d < AIM_OK + .03)) { if (this.lockAt == null) { this.lockAt = now; aimed = true; } if ((p.turn && aimed) || now - this.lockAt > this.o.flash) { this.dot = false; this.lockAt = null; } }
        else { if (this.lockAt != null) { this.lockAt = null; this.dotAt = now; } if (!p.picked && now - this.dotAt > this.o.tire) { this.dot = false; this.tired = d; } }
        // 转过去了，新的东西进了画面；或者你没打算转：都在眼前这个画面里重新挑一次，不再叫人转
        if (!this.dot && p.turn) { this.turned = true; if (this.scenic) this.again = true; else if (m) { this.heldAt = now; return { ...this.#start(c, now), aimed }; } } }
      else if (d > (p.picked ? AIM_FREE : this.o.show) && !c.away && (!this.tired || d > this.tired + .12)) { this.dotAt ??= now; if (now - this.dotAt > this.o.calm) { this.dot = true; this.tired = false; this.dotAt = now; } } else this.dotAt = null;
      return { ...base, state: 'ready', ok: true, redo, aimed, dot: this.dot, locked: this.lockAt != null, text: '可以按快门了', why: this.lockAt != null ? `对准了 · ${keep}` : this.dot ? `圆点移进圆圈会更好 · ${better}` : keep, act: this.dot && this.lockAt == null ? turn : 'ok' };
    }
    if (this.sure || d < (this.free ? AIM_FREE : AIM_OK)) this.okAt ??= now; else this.okAt = null;
    // 正在往圆圈里移就多等等，停着不动就不卡人：剩下的靠裁切补，圆点继续留着
    if (d < this.near - .015) { this.near = d; this.moveAt = now; }
    const there = this.okAt != null && now - this.okAt >= this.o.hold; if (there || now - this.moveAt > (this.out ? this.o.far : this.o.near)) { this.d0 = d; this.dot = true; this.lockAt = d > AIM_FREE ? null : now; this.dotAt = now; if (there && p.turn && !this.sure) { this.turned = true; if (this.scenic) this.again = true; else if (m) { this.heldAt = now; return { ...this.#start(c, now), aimed: true }; } } this.#go('ready', now); return { ...base, state: 'ready', ok: true, entered: true, aimed: there && !this.sure && !this.free, dot: true, locked: this.lockAt != null, text: '可以按快门了', why: this.lockAt != null ? `对准了 · ${keep}` : `圆点移进圆圈会更好 · ${better}`, act: this.lockAt != null ? 'ok' : turn }; }
    return { ...base, why: `现在按也行 · ${better}`, state: 'aim', ok: this.okAt != null, redo, dot: true, text: '转动手机，把圆点移进圆圈', act: turn, say: this.#say('aim') };
  }
  // 叫人走两步的时候，亮框照样标着：不走也能拍，按下去就是这一块。画面在变，隔一会儿重挑一次
  #hint(c, now, say) {
    const r = { state: 'hint', id: this.hint.id, ...HINTS[this.hint.id], say }, k = c.m ? null : c.s; if (!c.m && !k && !this.plan) return r; if (this.plan && (!c.m && !k || (k ? k === this.of : now - this.ofAt < 1500))) return { ...r, ...this.place(c.move), plan: this.plan };
    const p = c.makePlan(true); if (!p) return r; this.plan = p; this.of = k; this.ofAt = now; c.anchor?.(p); return { ...r, ...this.place({ x: 0, y: 0 }), plan: p };
  }
  #start(c, now) {
    const p = c.makePlan(this.turned), held = this.#held(now); if (!p) return this.#wait(now, SEE); this.heldAt = null; this.again = false; this.plan = p; this.scenic = !c.m; this.size = c.m?.headH ?? 1; c.anchor?.(p); this.d0 = this.near = Math.hypot(p.crop.x + p.crop.w / 2 - .5, p.crop.y + p.crop.h / 2 - .5); this.moveAt = now; this.dot = this.tired = false; this.dotAt = this.lockAt = this.rest = null; this.goal = { x: p.crop.x + p.crop.w / 2, y: p.crop.y + p.crop.h / 2 };
    this.out = overflow(p.crop) > .06;   // 只差一点就不多等，成片时会收回画面内
    // 刚才已经说过可以拍，换了构图也还是可以拍；已经照着圆点转过一次的，也不再拦着
    this.sure = held || this.turned; this.free = overflow(p.crop) <= .02 && this.d0 < AIM_FREE;
    this.#go('aim', now); if (this.free || this.sure) this.okAt = now - this.o.hold;   // 本来就合适，直接可以拍，不闪一下“转动手机”
    return this.step({ ...c, move: { x: 0, y: 0 } }, now);
  }
}
