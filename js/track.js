// 让目标点牢牢“贴”在景物上。
// 图像识别一秒只有十几次，还要等它算完，单靠它圆点会拖在后面。手机转动用陀螺仪推算，
// 每次刷新屏幕都更新；识别结果只负责慢慢修正误差，以及跟上人自己的走动。
const RAD = Math.PI / 180;
// turn：看到的画面相对手机竖直方向转了多少度（横着拿时不是 0）
export function rotation(alpha, beta, gamma, turn = 0) {   // 手机坐标 → 地面坐标（W3C DeviceOrientation 的定义）
  const a = alpha * RAD, b = beta * RAD, g = gamma * RAD, cA = Math.cos(a), sA = Math.sin(a), cB = Math.cos(b), sB = Math.sin(b), cG = Math.cos(g), sG = Math.sin(g);
  const R = [cA * cG - sA * sB * sG, -cB * sA, cA * sG + cG * sA * sB, cG * sA + cA * sB * sG, cA * cB, sA * sG - cA * cG * sB, -cB * sG, sB, cB * cG]; if (!turn) return R;
  const c = Math.cos(turn * RAD), s = Math.sin(turn * RAD); return [0, 3, 6].flatMap(i => [R[i] * c + R[i + 1] * s, R[i + 1] * c - R[i] * s, R[i + 2]]);
}
const mul = (R, v) => [R[0] * v[0] + R[1] * v[1] + R[2] * v[2], R[3] * v[0] + R[4] * v[1] + R[5] * v[2], R[6] * v[0] + R[7] * v[1] + R[8] * v[2]];
const back = (R, v) => [R[0] * v[0] + R[3] * v[1] + R[6] * v[2], R[1] * v[0] + R[4] * v[1] + R[7] * v[2], R[2] * v[0] + R[5] * v[1] + R[8] * v[2]];

export class Tracker {
  constructor() { this.buf = []; this.clear(); }
  clear() { this.base = null; }
  forget() { this.buf.length = 0; this.base = null; }   // 手机换了横竖，之前的朝向不能接着用
  push(R, t) { this.buf.push({ R, t }); if (this.buf.length > 160) this.buf.shift(); }
  // t 时刻手机的朝向。两次采样之间按比例插值，否则圆点会一顿一顿
  #at(t) {
    const b = this.buf; let i = b.length - 1; if (i < 0 || t - b[i].t > 250) return null; while (i > 0 && b[i].t > t) i--;
    const p = b[i], q = b[i + 1]; if (!q || t <= p.t) return p.R; const k = (t - p.t) / (q.t - p.t || 1); return p.R.map((v, n) => v + (q.R[n] - v) * k);
  }
  get gyro() { return !!this.base?.R; }
  // person、point：定下构图那一刻，人和目标点在画面里的位置。vfov：画面竖直视角
  anchor(person, point, t, vfov, aspect) {
    const ky = 2 * Math.tan(vfov * RAD / 2);
    this.base = { R: this.#at(t), person, point, ky, kx: ky * aspect }; this.fix = { x: 0, y: 0 }; this.seen = { x: 0, y: 0, t }; this.vel = { x: 0, y: 0 };
  }
  #project(p, R) {
    const { R: R0, kx, ky } = this.base, v = back(R, mul(R0, [(p.x - .5) * kx, -(p.y - .5) * ky, -1]));
    if (v[2] > -.15) return { gone: true, x: .5 + Math.sign(v[0] || 1) * 3, y: .5 };   // 已经转到身后了：算作远远出了画面
    return { x: .5 + v[0] / -v[2] / kx, y: .5 - v[1] / -v[2] / ky };
  }
  // 识别到人的新位置。t 是那一帧画面拍下的时间
  measure(p, t) {
    if (!this.base) return; const b = this.base, mv = { x: p.x - b.person.x, y: p.y - b.person.y }, dt = Math.max(16, t - this.seen.t);
    const R = b.R && this.#at(t), q = R && this.#project(b.person, R);
    if (q && !q.gone) { const ex = p.x - q.x - this.fix.x, ey = p.y - q.y - this.fix.y, k = Math.min(.6, .15 + Math.hypot(ex, ey) * 8); this.fix.x += ex * k; this.fix.y += ey * k; }   // 差得多说明人在走，跟快点；差得少多半是识别抖动，慢慢来
    this.vel = { x: this.vel.x * .4 + (mv.x - this.seen.x) / dt * .6, y: this.vel.y * .4 + (mv.y - this.seen.y) / dt * .6 }; this.seen = { ...mv, t };
  }
  // 目标点相对定构图那一刻移动了多少
  move(t) {
    if (!this.base) return { x: 0, y: 0 }; const b = this.base, R = b.R && this.#at(t), q = R && this.#project(b.point, R);
    if (q) return { x: q.x - b.point.x + this.fix.x, y: q.y - b.point.y + this.fix.y };
    // 没有陀螺仪：按最近的速度往前推一点点
    const dt = Math.min(90, Math.max(0, t - this.seen.t)); return { x: this.seen.x + this.vel.x * dt, y: this.seen.y + this.vel.y * dt };
  }
}
