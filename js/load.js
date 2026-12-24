// 第一次打开要下载识别模型。这里知道每个文件多大，好告诉人下到哪了。大小由 test/load.test.mjs 核对
export const SIZE = { 'ort-wasm-simd-threaded.wasm': 14848852, 'people-2.onnx': 13760339, 'scene-2.onnx': 12853167, 'subject.onnx': 4574861, 'face.task': 3758596, 'vision_wasm_internal.wasm': 13793926, 'matte-2.onnx': 12990050 };
export const LIVE = ['ort-wasm-simd-threaded.wasm', 'people-2.onnx'], SEE = ['scene-2.onnx', 'subject.onnx'], STILL = ['vision_wasm_internal.wasm', 'face.task', 'matte-2.onnx'];
const now = {};
export const hear = m => { if (m?.type === 'load' && m.file in SIZE) now[m.file] = m.done ? SIZE[m.file] : m.got; };
globalThis.navigator?.serviceWorker?.addEventListener('message', e => hear(e.data));
// 这几个文件一共下了百分之几。还没动静、或者都下完了，返回 null
export function percent(files, seen = now) {
  const all = files.reduce((a, f) => a + SIZE[f], 0), got = files.reduce((a, f) => a + Math.min(seen[f] ?? 0, SIZE[f]), 0); return got > 0 && got < all ? Math.floor(got / all * 100) : null;
}
