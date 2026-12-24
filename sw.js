// 三件事：1. 补上多线程要的两个响应头（免费网页空间不给设）；2. 边下载边报进度；3. 存一份，断网也能打开。
// 代码整套一起换：改了任何代码，都要把 NAME 的编号加一，不然手机一直用旧的。换了模型就换文件名，再把 BIG 加一。
const NAME = 'portrait-camera-v16', BIG = 'portrait-camera-big-2';
const CODE = ['./', 'style.css', 'icon.svg', 'icon.png', 'manifest.webmanifest', ...'app measure compose coach track ort people poses looks scene voice vision pick grade face refine plan layers develop study live kinds subject target scenery tone scape phone trim glyph load'.split(' ').map(n => `js/${n}.js`)];
const HEAVY = ['vendor/vision_bundle.mjs', 'vendor/wasm/vision_wasm_internal.js', 'vendor/wasm/vision_wasm_internal.wasm', 'vendor/ort/ort.wasm.min.mjs', 'vendor/ort/ort-wasm-simd-threaded.mjs', 'vendor/ort/ort-wasm-simd-threaded.wasm', 'models/people-2.onnx', 'models/person.tflite', 'models/scene-2.onnx', 'models/matte-2.onnx', 'models/subject.onnx', 'models/scene-text-2.json', 'models/face.task',
  ...'hello aim stepL stepR stepBack shade raise lower closer shutter moveL moveR overhead level squat backoff nearer whole turn weight chin squinch breathe leanin slow arm pocket away back walk cup lean hair view glance smile sit flower lookup light lights gather together'.split(' ').map(n => `audio/${n}.mp3`)];
const isHeavy = u => /\/(models|vendor|audio)\//.test(u), url = f => new URL(f, location).href;

// 打包时会把代码合成一个 code.json（tools/pack.mjs），一次下完，网慢时省掉三十多次来回。没有它、或者版本对不上，就一个个下
const TYPE = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', webmanifest: 'application/manifest+json' };
self.addEventListener('install', e => e.waitUntil((async () => {
  const box = await caches.open(NAME), pack = await fetch(url('code.json'), { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).catch(() => null), got = pack?.name === NAME ? pack.files : {};
  for (const f of CODE) if (typeof got[f] === 'string') await box.put(url(f), new Response(got[f], { headers: { 'content-type': `${TYPE[f === './' ? 'html' : f.split('.').pop()]}; charset=utf-8` } }));
  await box.addAll(CODE.filter(f => typeof got[f] !== 'string').map(f => new Request(url(f), { cache: 'no-cache' }))); await self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil((async () => { for (const n of await caches.keys()) if (n.startsWith('portrait-camera-') && n !== NAME && n !== BIG) await caches.delete(n); await self.clients.claim(); })()));

const iso = r => { if (!r || !r.status) return r; const h = new Headers(r.headers); h.set('cross-origin-opener-policy', 'same-origin'); h.set('cross-origin-embedder-policy', 'require-corp'); h.set('cross-origin-resource-policy', 'same-origin'); return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h }); };
const tell = async m => { for (const c of await self.clients.matchAll({ includeUncontrolled: true })) c.postMessage(m); };
const nameOf = u => new URL(u).pathname.split('/').pop();

async function code(req) { const hit = await (await caches.open(NAME)).match(req, { ignoreSearch: true }); if (hit) return hit; const r = await fetch(req); return r; }
const coming = new Map();   // 同一个文件只下一次
async function heavy(req, e) {
  const file = nameOf(req.url), box = await caches.open(BIG), hit = await box.match(req.url); if (hit) { tell({ type: 'load', file, done: true }); return hit; }
  if (coming.has(file)) { await coming.get(file).catch(() => {}); const again = await box.match(req.url); if (again) return again; }
  const r = await fetch(req.url); if (!r.ok || !r.body) return r;
  const store = box.put(req.url, r.clone()).catch(() => {}); coming.set(file, store); store.then(() => coming.delete(file)); e.waitUntil(store);
  let got = 0, last = 0; const count = new TransformStream({ transform(c, q) { got += c.byteLength; const t = Date.now(); if (t - last > 150) { last = t; tell({ type: 'load', file, got }); } q.enqueue(c); }, flush() { tell({ type: 'load', file, done: true }); } });
  return new Response(r.body.pipeThrough(count), { status: r.status, statusText: r.statusText, headers: r.headers });
}
self.addEventListener('fetch', e => {
  const q = e.request; if (q.method !== 'GET' || new URL(q.url).origin !== location.origin || q.headers.has('range')) return;
  e.respondWith((isHeavy(q.url) ? heavy(q, e) : code(q)).then(iso));
});
// 相机都准备好、闲下来了，再把剩下的存齐，下次断网也能用
self.addEventListener('message', e => { if (e.data !== 'keep') return; e.waitUntil((async () => { const box = await caches.open(BIG); for (const f of HEAVY) if (!await box.match(url(f))) try { await box.add(url(f)); } catch { return; } tell({ type: 'kept' }); })()); });
