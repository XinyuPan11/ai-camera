// 识别引擎，所有模型共用一个后台线程，不卡画面。
import * as ort from '../vendor/ort/ort.wasm.min.mjs';
const FLAG = 'portrait-camera.one-thread', cores = navigator.hardwareConcurrency ?? 2;
const flagged = () => { try { return !!sessionStorage.getItem(FLAG); } catch { return true; } };
// 手机只有两个大核，线程再多反而要等小核
export const threads = globalThis.crossOriginIsolated && !flagged() ? (cores <= 6 ? 2 : 4) : 1;
ort.env.wasm.wasmPaths = new URL('../vendor/ort/', import.meta.url).href; ort.env.wasm.numThreads = threads; ort.env.wasm.proxy = true;
// 有些手机多线程启动会失败，记下来刷新一次，改用单线程
export function retrySingle() { if (threads < 2) return false; try { sessionStorage.setItem(FLAG, '1'); } catch { return false; } location.reload(); return true; }
// 只有实时找人的模型长期占内存，其余的用完就还，免得手机把网页关掉
export const load = name => ort.InferenceSession.create(new URL(`../models/${name}`, import.meta.url).href, { executionProviders: ['wasm'], ...(name === 'people-2.onnx' ? {} : { enableCpuMemArena: false, enableMemPattern: false }) });
export const Tensor = ort.Tensor;
