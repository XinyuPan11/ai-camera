// 从人体关键点和小尺寸画面里算出取景判断需要的量。全部是纯函数，方便测试。
// 坐标约定：未镜像画面，0..1，x 向右，y 向下。长度统一以画面高度为单位。

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// p: {box:[x0,y0,x1,y1], score, k:[17 个 {x,y,v}]}。顺序：鼻、左右眼、左右耳、肩、肘、腕、胯、膝、踝
// 有一只胳膊弯着，说明手里有事在做（切蛋糕、端杯子、编东西），画面里得留着手。返回最低那只手的位置，没有就是 0
const busy = (k, ok, a) => { const bent = [[5, 7, 9], [6, 8, 10]].some(([s, e, w]) => { if (!ok(s) || !ok(e) || !ok(w)) return false; const ux = (k[s].x - k[e].x) * a, uy = k[s].y - k[e].y, vx = (k[w].x - k[e].x) * a, vy = k[w].y - k[e].y, c = (ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy) + 1e-6); return c > -.9 && k[w].y > k[s].y; }), y = Math.max(ok(9) ? k[9].y : 0, ok(10) ? k[10].y : 0); return bent && y < .99 ? y : 0; };
export function measure(p, aspect) {
  const { k, box: [bx0, by0, bx1, by1] } = p, dist = (a, b) => Math.hypot((a.x - b.x) * aspect, a.y - b.y), ok = (i, t = .4) => k[i].v >= t, both = (a, b, t) => ok(a, t) || ok(b, t);
  const mid = (a, b) => { const p = k[a].v + .05, q = k[b].v + .05; return { x: (k[a].x * p + k[b].x * q) / (p + q), y: (k[a].y * p + k[b].y * q) / (p + q) }; }, plain = (a, b) => ({ x: (k[a].x + k[b].x) / 2, y: (k[a].y + k[b].y) / 2 });
  const eyes = plain(1, 2), ears = plain(3, 4), back = k[0].v < .35 && k[1].v < .35 && k[2].v < .35, eye = back ? { x: (eyes.x + ears.x) / 2, y: (eyes.y + ears.y) / 2 } : eyes, sh = plain(5, 6), hip = plain(11, 12), torsoSeen = both(5, 6) && both(11, 12), torso = Math.max(dist(sh, hip), .02);
  // 外框上沿就是头顶（含头发、帽子）。头顶出了画面，或者手举过头，就改用五官间距估
  const cut = by0 < .012, up = [7, 8, 9, 10].some(i => ok(i) && k[i].y < eye.y), face = Math.max(dist(k[3], k[4]) / .66, back ? 0 : dist(k[1], k[2]) / .27, .02);
  let headH = (eye.y - by0) / .52; if (cut || up) headH = Math.max(face, torsoSeen ? torso * .38 : 0); else headH = clamp(headH, Math.max(.02, face * .8), torsoSeen ? Math.max(torso * .8, face) : 1);
  const headTop = cut || up ? eye.y - headH * .52 : by0, noHead = cut && (eye.y < .03 || Math.max(k[0].v, k[1].v, k[2].v) < .2 && Math.min(k[3].v, k[4].v) < .2 && Math.max(k[3].v, k[4].v) < .6 || Math.max(k[1].v, k[2].v, k[3].v, k[4].v) < .1);
  // 看不清的关节按人体比例往下推，不信模型在画面边缘的猜测
  const shoulderY = both(5, 6) ? mid(5, 6).y : eye.y + headH * .85, hipY = both(11, 12) ? mid(11, 12).y : Math.max(shoulderY + headH * 2.1, Math.min(by1, 1)), kneeY = both(13, 14) ? mid(13, 14).y : hipY + headH * 1.8;
  const feetSeen = both(15, 16) && Math.max(k[15].y, k[16].y) < .995, feetY = feetSeen ? Math.max(by1, k[15].v > .4 ? k[15].y : 0, k[16].v > .4 ? k[16].y : 0) : by1 < .985 ? by1 : Math.max(1.02, kneeY + headH * 2);
  return {
    headH, headTop, headX: (eye.x + ears.x) / 2, headW: headH * .7 / aspect, eyeY: eye.y, chinY: eye.y + headH * .45, cx: both(5, 6) ? (sh.x * 2 + (torsoSeen ? hip.x : sh.x)) / 3 : (eye.x + ears.x) / 2,
    feetY, feetSeen: feetSeen ? 1 : 0, bodyH: feetY - headTop,
    yaw: back ? 0 : (k[0].x - ears.x) * aspect / headH,   // 正值表示脸朝画面右侧；0.2 左右已是明显转头
    back: back ? 1 : 0, noHead: noHead ? 1 : 0, conf: p.score, shoulder: torsoSeen ? Math.abs(k[5].x - k[6].x) * aspect / torso : .8, ankleGap: dist(k[15], k[16]) / torso, anklesOK: ok(15) && ok(16) ? 1 : 0,
    shoulderY, hipY, kneeY, legsSeen: both(13, 14) ? 1 : 0,
    // 坐着时两边大腿都接近水平，脚离胯也近。只看平均会把弓步误当成坐姿
    sitting: ok(13) && ok(14) && torsoSeen && !(ok(15) && ok(16) && dist(k[15], k[16]) > torso * 1.1) && Math.max(k[13].y, k[14].y) - hip.y < torso * .5 && (!feetSeen || feetY - hip.y < torso * 1.45) ? 1 : 0,
    x0: bx0, x1: bx1, handY: Math.max(ok(9) ? k[9].y : 0, ok(10) ? k[10].y : 0), busyY: busy(k, ok, aspect), upY: Math.min(...[9, 10].map(i => (ok(i, .5) && k[i].y > .01 && k[i].y < headTop + headH * .1 ? k[i].y : 9))) % 9,   // 举过头顶的那只手腕；没举是 0
     hands: ok(9) && ok(10) && k[9].y > k[5].y && k[10].y > k[6].y ? 2 : 1,   // 看得见的手腕里低的那只
  };
}

// 画面里有好几个人时选主角：大的、靠中间的；已经选定的人优先，不会被路人抢走
// held：这个人是你点的，就只认离他原来位置最近的那个
export const pick = (list, last, held) => held && last ? list.filter(p => p.score > .5 && Math.abs((p.box[0] + p.box[2]) / 2 - last.cx) < .22).sort((p, q) => Math.abs((p.box[0] + p.box[2]) / 2 - last.cx) - Math.abs((q.box[0] + q.box[2]) / 2 - last.cx))[0] ?? null : list.filter(p => p.score > .5).reduce((a, p) => {
  const [x0, y0, x1, y1] = p.box, c = (x0 + x1) / 2, s = Math.sqrt((x1 - x0) * (y1 - y0)) - Math.abs(c - .5) * .3 + (last && Math.abs(c - last.cx) < .12 ? .15 : 0); return !a || s > a.s ? { p, s } : a; }, null)?.p ?? null;

const FLAGS = new Set(['back', 'noHead', 'feetSeen', 'anklesOK', 'legsSeen', 'sitting', 'hands']);
export function smooth(prev, next, a = 0.6) {
  if (!prev) return next;
  const out = {};
  for (const k in next) out[k] = FLAGS.has(k) || !prev[k] || !next[k] ? next[k] : prev[k] + (next[k] - prev[k]) * a;
  return out;
}

// 小图亮度分析。img: {data,width,height}（RGBA）
const luma = (d, i) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];

export function rectLuma(img, x0, y0, x1, y1) {
  const { data, width: w, height: h } = img;
  const a = clamp(Math.floor(x0 * w), 0, w - 1), b = clamp(Math.ceil(x1 * w), a + 1, w);
  const c = clamp(Math.floor(y0 * h), 0, h - 1), e = clamp(Math.ceil(y1 * h), c + 1, h);
  let s = 0, n = 0;
  for (let y = c; y < e; y++) for (let x = a; x < b; x++) { s += luma(data, (y * w + x) * 4); n++; }
  return s / n;
}

export function lightStats(img, m) {
  const hw = m.headW * 0.32, y0 = m.eyeY, y1 = m.eyeY + m.headH * 0.3;
  const left = rectLuma(img, m.headX - hw, y0, m.headX, y1);
  const right = rectLuma(img, m.headX, y0, m.headX + hw, y1);
  const l = rectLuma(img, m.headX - m.headW * 2.2, m.headTop, m.headX - m.headW * 0.9, m.chinY);
  const r = rectLuma(img, m.headX + m.headW * 0.9, m.headTop, m.headX + m.headW * 2.2, m.chinY);
  return { face: (left + right) / 2, left, right, bg: Math.max(l, r) };
}

// 脸上亮处和暗处差几倍。直射的太阳会让大半张脸落进黑影。px: 只含脸部的小图（RGBA）
export function harshness(px) {
  const v = []; for (let i = 0; i < px.length; i += 4) v.push(luma(px, i)); v.sort((a, b) => a - b); const hi = v[Math.floor(v.length * .85)], lo = v[Math.floor(v.length * .32)]; return hi < 150 ? 1 : hi / Math.max(lo, 12);
}

// 找头顶上方伸出来的竖直细物（灯杆、树干、柱子）。
// 返回它相对头部中心的偏移，单位是头宽；没有就返回 null。
// 只有一条边的不算，否则每栋楼的墙角都会触发。
export function findPole(img, m) {
  const { data, width: w, height: h } = img;
  const y0 = Math.max(1, Math.floor((m.headTop - m.headH * 2) * h));
  const y1 = Math.floor((m.headTop - m.headH * 0.12) * h);
  if (y1 - y0 < 12) return null;
  const hw = m.headW * w, cx = m.headX * w;
  const x0 = Math.max(1, Math.floor(cx - hw * 1.5)), x1 = Math.min(w - 2, Math.ceil(cx + hw * 1.5));
  const edges = [];
  for (let x = x0; x <= x1; x++) {
    let s = 0, abs = 0;
    for (let y = y0; y < y1; y++) {
      const g = luma(data, (y * w + x + 1) * 4) - luma(data, (y * w + x - 1) * 4);
      s += g; abs += Math.abs(g);
    }
    const n = y1 - y0;
    if (Math.abs(s) / n > 16 && Math.abs(s) / (abs + 1) > 0.85) edges.push({ x, s: Math.sign(s), v: Math.abs(s) });
  }
  let best = null;
  for (const a of edges) for (const b of edges) {
    if (b.x <= a.x || a.s === b.s || b.x - a.x > Math.max(3, hw * 0.6)) continue;
    const off = ((a.x + b.x) / 2 - cx) / hw;
    if (best === null || Math.abs(off) < Math.abs(best)) best = off;
  }
  return best;
}

// 由 DeviceOrientation 的 beta/gamma 求手机的倾斜和俯仰（度）。
// 用重力方向而不是直接用 gamma，手机竖直时 gamma 会跳变。
// roll 正值 = 从屏幕这面看顺时针歪了；pitch 正值 = 后置镜头朝上仰。
export function attitude(beta, gamma, screenAngle = 0) {
  const r = Math.PI / 180, b = beta * r, g = gamma * r;
  const up = [-Math.cos(b) * Math.sin(g), Math.sin(b), Math.cos(b) * Math.cos(g)];
  const flat = Math.hypot(up[0], up[1]);
  let roll = Math.atan2(-up[0], up[1]) / r + screenAngle;
  roll = ((roll + 540) % 360) - 180;
  return { roll, pitch: Math.asin(clamp(-up[2], -1, 1)) / r, reliable: flat > 0.5 };
}
