// 自己拖着裁。k 是画面里的框（0..1）；c 是抓住的角 [左0右1, 上0下1]，没有就是整个框一起挪。比例不变，出不了画面
export const LEAST = .2;
export function drag(k, c, dx, dy) {
  const mid = (v, a, b) => Math.min(b, Math.max(a, v)); if (!c) return { ...k, x: mid(k.x + dx, 0, 1 - k.w), y: mid(k.y + dy, 0, 1 - k.h) };
  const a = k.w / k.h, sx = c[0] ? 1 : -1, sy = c[1] ? 1 : -1, x = c[0] ? k.x : k.x + k.w, y = c[1] ? k.y : k.y + k.h, room = Math.min(c[0] ? 1 - x : x, (c[1] ? 1 - y : y) * a);   // x、y 是对面那个不动的角
  const w = mid(k.w + (dx * sx + dy * sy * a) / 2, Math.min(k.w, LEAST * Math.max(1, a)), room), h = w / a; return { ...k, x: c[0] ? x : x - w, y: c[1] ? y : y - h, w, h };
}
