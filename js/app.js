import { measure, pick, smooth, lightStats, findPole, attitude, harshness } from './measure.js';
import { analyse, planPerson, usable, shiftFrom, signature, within, intoFrame, spun } from './compose.js';
import { findSky, planScene, dull, skyline } from './scenery.js';
import { KINDS, backdrop, separate, aside, chosen } from './kinds.js';
import { square, pickAt, plainSub, seek, onPerson, overlap, around, tint, alike } from './target.js';
import { Tracker, rotation } from './track.js';
import { Coach, AIM_FREE, SEE } from './coach.js';
import { PoseDirector, choose, CUES } from './poses.js';
import { byId } from './looks.js';
import { slim, refill } from './develop.js';
import { study, crew, turn as spin } from './study.js';
import * as layers from './layers.js';
import * as live from './live.js';
import * as subject from './subject.js';
import { Grader } from './grade.js';
import { judge } from './pick.js';
import { threads } from './ort.js';
import { glyph } from './glyph.js';
import { os, denied, pickMain, saveFile, dataUrl, FRAMES, fullFrame } from './phone.js';
import { drag } from './trim.js';
import * as vision from './vision.js';
import * as scenes from './scene.js';
import * as voice from './voice.js';
import { percent, LIVE, SEE as EYE, STILL } from './load.js';

const HOT = '#ff6a1f', INK = '#f6f6f4';   // 只有一个强调色：圆点、对准了的框、亮起的快门。其余都是黑白灰
const $ = id => document.getElementById(id), later = ms => new Promise(r => setTimeout(r, ms));
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
const PREF = 'portrait-camera.settings.v3', HABIT = 'portrait-camera.looks.v2', FIX = 'portrait-camera.retouch.v2', FRAME = 'portrait-camera.frame.v1';
const set = { voice: true, pose: true, showPerf: false, ...store.get(PREF, {}) };
const video = $('video'), overlay = $('overlay'), octx = overlay.getContext('2d');
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: true })]; };
const [small, sctx] = mk(96, 128), [mid, mctx] = mk(4, 4), [chip, cctx] = mk(32, 32), tracker = new Tracker(), aimer = new Tracker();   // aimer：你点的那个方框
aimer.buf = tracker.buf; mctx.imageSmoothingQuality = sctx.imageSmoothingQuality = 'high';
const S = { view: 'start', m: null, att: null, pool: [], shooting: false, track: null, info: null, q: 0, hand: 1 };   // hand：你用双指放大的倍数
const coach = new Coach(), poser = new PoseDirector();
let lostAt = null;
// 主摄长边的视角：iPhone 是 26mm 等效，安卓旗舰多是 23～24mm。差一点没关系，识别结果会不断修正圆点
// lag：预览画面比陀螺仪晚多少毫秒。iPhone 调好的是 25；安卓各家差得多，浏览器报了拍摄时刻就按实际的量
const VFOV = os.ios ? 67 : 71, lag = { ms: os.ios ? 25 : 60, list: [] };
const fovOf = (zoom, aspect) => 2 * Math.atan(Math.tan(VFOV * Math.PI / 360) / zoom * (aspect > 1 ? 1 / aspect : 1)) * 180 / Math.PI;   // 画面上下的视角

// ---------- 打开 ----------
async function openCamera(light) {   // light：手机跟不上，换小一点的画面
  S.track?.stop(); const best = store.get(FRAME, 0), n = light ? 2 : Math.max(0, best);
  const want = { ...FRAMES[n], frameRate: { ideal: 30 } }, ask = o => navigator.mediaDevices.getUserMedia({ audio: false, video: { ...want, ...o } });
  let stream = await ask(S.lens ? { deviceId: { exact: S.lens } } : { facingMode: { ideal: 'environment' } });
  // 有些安卓手机默认给的是超广角或微距镜头，换成主摄
  if (!S.lens) { S.lens = await pickMain(stream.getVideoTracks()[0]); if (S.lens) { stream.getTracks().forEach(t => t.stop()); stream = await ask({ deviceId: { exact: S.lens } }).catch(() => (S.lens = null, ask({ facingMode: { ideal: 'environment' } }))); } }
  S.track = stream.getVideoTracks()[0]; video.srcObject = stream; await video.play();
  const z = S.track.getCapabilities?.().zoom; S.zoomMax = z?.max ?? 1; S.zoom = 1; S.big = !light && n < 2;
  if (best >= 0) { const i = await fullFrame({ from: n, size: () => [video.videoWidth, video.videoHeight], ask: c => S.track.applyConstraints({ ...c, frameRate: { ideal: 30 } }) }); if (i !== n && !light) store.set(FRAME, i); if (i > 1) S.big = false; }
  S.openedAt = performance.now();
}
async function setZoom(z) { if (S.zoomMax < 1.2 || Math.abs(z - S.zoom) < .05) return false; try { await S.track.applyConstraints({ advanced: [{ zoom: z }] }); S.zoom = z; return true; } catch (e) { console.warn(e); S.zoomMax = 1; return false; } }

let ready, opening = false;
// 第一次来要下载识别模型，一直告诉人下到哪了。下过一次就存在手机里，以后不用再下
// 左上角那行小字：认出来的题材；还没认出来、模型还在下载时，写下到哪了
const label = t => { S.label = t; const n = t || S.stuck ? null : percent(S.eyes ? EYE : LIVE), s = t || S.stuck || (n != null ? `正在下载识别模型 ${n}%` : S.eyes ? '' : '正在准备识别模型'); if ($('scene').textContent !== s) $('scene').textContent = s; };
const HELLO = '点开后会听到一句“你好”，听到就说明语音正常。', MET = 'portrait-camera.met.v1'; $('open').disabled = false; $('startMsg').textContent = store.get(MET, 0) ? HELLO : '第一次要下载约 55 MB，之后就不用了，建议连着 Wi-Fi 打开。';
setInterval(() => {
  if (S.view === 'start') { const n = percent(LIVE); $('bar').hidden = n == null; if (n != null) { $('bar').firstChild.style.width = `${n}%`; if (opening) $('startMsg').textContent = `正在下载识别模型 ${n}%，只有第一次要等`; } }
  else if (S.view === 'camera') label(S.label);
  else if (!$('busy').hidden ) { const n = percent([...LIVE, ...EYE, ...STILL].filter(f => STILL.includes(f) || percent([f]) != null)); if (n != null && !/失败/.test($('busy').textContent)) $('busy').textContent = `正在下载修图工具 ${n}%，可以先继续拍`; }
}, 300);
// 第一次来、网又慢的时候，不让人对着开始页干等：相机先打开，能拍能存，识别下好了自己接上。先下找人的，再下认题材、找主体的，修图用的最后，不和取景抢。
// 第一次来的人点了“打开相机”才开始下后面这些；断了网隔几秒自己再试
const prepare = () => vision.initLive().catch(e => { ready = null; throw e; });
let tapped; const agreed = store.get(MET, 0) ? Promise.resolve() : new Promise(r => { tapped = r; });
async function eyes() {
  for (let i = 0; !S.eyes; i++) try { S.stuck = ''; await (ready ??= prepare()); S.eyes = true; } catch (e) { console.warn('识别还没准备好', e); S.stuck = e.net ? '网络不太顺，正在重新下载识别模型' : '这台手机的识别没启动起来，照常拍就行'; if (!e.net) throw e; await Promise.race([later(Math.min(15000, 2000 * 2 ** i)), new Promise(r => addEventListener('online', r, { once: true }))]); }
  S.stuck = ''; if (S.view === 'camera' && !S.pick) restart();
}
const warm = () => { const c = document.createElement('canvas'); c.width = c.height = 64; c.getContext('2d').fillRect(0, 0, 64, 64); return Promise.allSettled([scenes.classify(c, 64, 64), subject.find(c)]).then(r => r.forEach(v => v.reason && console.warn('识别没准备好，用到时再试', v.reason))); };
const calm = async () => { while (S.view === 'camera' && !S.pool.length && !(coach.state === 'ready' && performance.now() - coach.at > 2500)) await later(300); };
const opened = eyes(); opened.catch(() => {});
opened.then(() => agreed).then(warm).then(calm).then(() => vision.initStill()).then(() => layers.init()).then(() => store.set(MET, 1)).catch(e => console.warn('修图模型没准备好，出片时再试', e));
voice.setOn(set.voice); voice.load(['hello']); opened.catch(() => {}).then(() => voice.load(['aim', 'stepL', 'stepR', 'stepBack', 'shade', 'raise', 'lower', 'closer', 'shutter', 'moveL', 'moveR', 'overhead', 'level', 'squat', 'backoff', 'nearer', 'whole', ...Object.keys(CUES)]));   // 几十句语音等识别到位再下，不和它抢网速

const ERR = { NotAllowedError: denied, NotFoundError: '没有找到摄像头。', NotReadableError: '相机正被其他应用占用，关掉它再试。', OverconstrainedError: '这个镜头打不开，刷新页面再试。' };
$('open').onclick = async () => {
  const btn = $('open'), msg = $('startMsg'); btn.disabled = opening = true; tapped?.();
  // 这两件事 iPhone 要求必须在点击当下发起
  const sound = voice.unlock(), motion = window.DeviceOrientationEvent?.requestPermission?.().catch(() => 'denied');
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('当前地址不安全，浏览器不给用相机。请用 https:// 开头的地址打开。');
    msg.textContent = '正在打开相机…'; await openCamera();
    msg.textContent = '正在准备识别模型，第一次会久一点…'; await Promise.race([opened.catch(() => {}), later(1500)]);
    if (await motion !== 'denied' && !S.hears) { S.hears = true; addEventListener('deviceorientation', e => { if (e.beta == null) return; const g = angle(), a = attitude(e.beta, e.gamma, g), t = performance.now(); hold(a, t); S.att = { ...a, roll: wrap(a.roll - S.q), at: t };
      if (e.alpha != null) tracker.push(rotation(e.alpha, e.beta, e.gamma, S.q - g), t); }); }
    sound.then(ok => { if (!ok) { set.voice = false; voice.setOn(false); voiceUI('点我开语音'); } });   // 网慢时那句“你好”要下很久，不等它
    history.replaceState({ at: 'start' }, ''); history.pushState({ at: 'camera' }, ''); show('camera'); wake(); loop();
  } catch (e) { console.error(e); msg.textContent = ERR[e.name] ?? e.message ?? '打不开相机'; }
  btn.disabled = opening = false;
};
const angle = () => screen.orientation?.angle ?? window.orientation ?? 0, wrap = v => ((v + 540) % 360) - 180;
// 锁了竖屏、却把手机横过来拍：网页不会跟着转，自己认出来，识别、构图、成片都按横的算。S.q 是画面要顺时针转几度才正
function hold(a, t) {
  if (!a.reliable) return; const q = Math.abs(a.roll) < 45 ? 0 : a.roll > 45 && a.roll < 135 ? 90 : a.roll < -45 && a.roll > -135 ? -90 : S.q; if (q === S.q || Math.abs(wrap(a.roll - S.q)) < 58) { S.qAt = null; return; }
  S.qAt ??= t; if (t - S.qAt > 350) { S.qAt = null; S.q = q; tracker.forget(); if (S.view === 'camera') restart(true); }
}
// 识别用的画面：平时就是预览本身；横竖不一致时先转正
const [eye, ectx] = mk(4, 4);
function sight() {
  const w = video.videoWidth, h = video.videoHeight; if (!S.q) return { src: video, w, h }; const k = Math.min(1, 1280 / Math.max(w, h)), W = Math.round(h * k), H = Math.round(w * k); if (eye.width !== W || eye.height !== H) { eye.width = W; eye.height = H; }
  ectx.setTransform(1, 0, 0, 1, W / 2, H / 2); ectx.rotate(S.q * Math.PI / 180); ectx.drawImage(video, -H / 2, -W / 2, H, W); return { src: eye, w: W, h: H };
}
async function wake() { try { await navigator.wakeLock?.request('screen'); } catch {} }
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { voice.stop(); return; } if (S.view === 'start') return; wake();
  if (S.view === 'review' && R?.shots[R.i]?.plan && grader?.gl.isContextLost()) open(R.i).catch(fail);   // 切出去太久，手机会收走显卡资源，重画一遍
  if (S.track?.readyState === 'ended' || S.track?.muted || video.paused) openCamera().catch(console.warn);   // iPhone 切后台会收走相机
});
function show(view) { S.view = view; for (const id of ['start', 'camera', 'review']) $(id).hidden = id !== view; if (view === 'camera') { restart(); albumUI(); } }
// soft：横竖、倍数变了，重新构图，但已经可以拍的保持可以拍
function restart(soft, keep) {   // keep：你点的主体还留着
  const now = performance.now(); if (!keep) drop(); S.turn = (S.turn ?? 0) + 1; soft ? coach.renew(now) : coach.reset(); poser.stop(); tracker.clear(); S.m = S.info = S.scene = S.ref = S.changedAt = S.passer = S.mAt = lostAt = null; if (!soft) { S.r = null; card(SEE); label(''); }
  S.asked = S.busy = S.empty = S.checked = S.zoomDue = false; S.want = true; S.askAt = -1e9; S.since = now; S.tries = 0; unzoom(now);
}
// 画面倍数回到你自己定的，等它停稳了再认
function unzoom(now) { if (Math.abs(S.zoom - S.hand) > .05) { S.calmAt = now + 350; setZoom(S.hand); } }

// ---------- 识别循环 ----------
const perf = { frames: [], run: [], delay: [], t: 0 }, push = (a, v) => { a.push(v); if (a.length > 90) a.shift(); };
const quant = (a, q) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * q))] : 0; };
const fps = () => { const f = perf.frames; return f.length > 1 ? (f.length - 1) * 1000 / (f.at(-1) - f[0]) : 0; };
let looping = false, nextRun = 0;
function loop() {
  if (looping) return; looping = true;
  const again = () => ('requestVideoFrameCallback' in video ? video.requestVideoFrameCallback(tick) : requestAnimationFrame(t => tick(t)));
  function tick(now, meta) {
    again(); push(perf.frames, performance.now());
    if (!os.ios && meta?.captureTime && meta.expectedDisplayTime) { const d = meta.expectedDisplayTime - meta.captureTime; if (d > 0 && d < 250) { push(lag.list, d); if (lag.list.length % 30 === 0) lag.ms = quant(lag.list, .5); } }
    const t0 = performance.now(); if (!S.eyes || S.view !== 'camera' || S.shooting || S.busy || S.seeing || !video.videoWidth || t0 < nextRun || (S.pick && !S.pick.set && t0 - S.pick.born < 3000) || (S.asking && !S.m && coach.state === 'look')) return; const { src, w, h } = sight(); if (S.shape && Math.abs(S.shape - w / h) > .1) { tracker.forget(); restart(true); } S.shape = w / h;   // 手机横竖换了，重新来
    // 取图和拍摄时刻在这里定下，识别在后台线程慢慢算，算完再处理
    const ct = meta?.captureTime, shotAt = ct > t0 - 300 && ct <= t0 ? ct : t0 - 45, aspect = w / h, turn = S.turn; S.seeing = true;
    const img = thumb(src, aspect), finding = vision.detectLive(src, w, h), g = S.want && !S.asking && t0 > (S.calmAt ?? 0) ? (S.want = false, live.glance(src, w, h, img, shotAt)) : null;   // 找人和认题材同一帧一起开始
    finding.then(list => { const t = performance.now(); push(perf.run, t - t0); push(perf.delay, t - shotAt); if (S.view === 'camera' && !S.busy && turn === S.turn) frame(list, img, t, shotAt, aspect, g); })
      .catch(e => console.error(e)).finally(() => { S.seeing = false; nextRun = performance.now() + (coach.state === 'ready' ? 90 : 20); });
    const t1 = performance.now();
    // 手机跟不上高分辨率就自动降一档，流畅优先
    if (S.big && t1 - S.openedAt > 4000 && perf.frames.length > 60 && fps() < 20) { S.big = false; openCamera(true).catch(console.warn); perf.frames.length = 0; }
    if (set.showPerf && t1 - perf.t > 500) { perf.t = t1; $('perf').textContent = `预览 ${fps().toFixed(0)} fps\n识别 ${quant(perf.run, .5).toFixed(0)} ms\n延迟 P95 ${quant(perf.delay, .95).toFixed(0)} ms\n看清 ${S.took?.toFixed(0) ?? '-'} ms\n${video.videoWidth}×${video.videoHeight} 画面晚 ${lag.ms.toFixed(0)} ms\n${threads} 线程${vision.onSpare() ? ' 备用模型' : ''}${tracker.gyro ? ' 陀螺仪' : ''}`; }
  }
  again();
  // 圆点和取景框跟屏幕刷新走，不等识别
  (function paint() { requestAnimationFrame(paint); if (S.view === 'camera' && S.r) { draw(S.r.target && coach.plan ? { ...S.r, ...coach.place(tracker.move(performance.now() - lag.ms)) } : S.r); caption(S.r); } })();
}

// 分两步缩小：一步缩太多会留下噪点，暗处的画面会被当成一直在动
function thumb(src, aspect) {
  const w = aspect < 1 ? 96 : 128, h = Math.round(w / aspect); if (mid.width !== w * 4 || mid.height !== h * 4) { mid.width = w * 4; mid.height = h * 4; mctx.imageSmoothingQuality = 'high'; } if (small.width !== w || small.height !== h) { small.width = w; small.height = h; sctx.imageSmoothingQuality = 'high'; }
  mctx.drawImage(src, 0, 0, w * 4, h * 4); sctx.drawImage(mid, 0, 0, w, h); return sctx.getImageData(0, 0, small.width, small.height); }
// 认出在拍什么，全在后台，不影响按快门。没有人时整个画面看一遍；有人时查一下是不是雕像、画，或者只是路过
function look(g, m) {
  const turn = S.turn, mine = () => S.view === 'camera' && turn === S.turn, t = S.askAt = performance.now(); S.asking = true;
  if (!m) g.info.then(i => { if (mine() && !S.m && !S.scene && coach.state === 'look' && !S.label) label(live.guess(i)); }).catch(() => {});
  (m ? live.real(g, m).then(async yes => { const info = await g.info; if (!mine()) return; S.info = info; if (!yes) { S.passer = true; S.m = null; S.want = true; } })   // 确认是真人才开口指挥
    : live.read(g).then(r => { S.took = performance.now() - t; if (mine()) found(r); }))
    .catch(e => console.warn('这次没看清', e)).finally(() => { S.asking = false; S.asked = true; });
}
// 看清楚了，马上用上，不等下一帧
function found(r) {
  const now = performance.now(), f = S.f, kept = coach.scenic && S.scene; S.empty = r.empty && now - S.since > 1200;   // 相机刚打开那一下画面是黑的，不算没东西
  if (r.empty || S.m || !f) return;
  if (coach.state === 'hint') { S.scene = r; S.info = r.info; return; }
  if (kept && !S.changedAt && !S.r?.redo) return;   // 锁住的画面又回来了，刚才只是有人经过、手挡了一下
  // 看的这会儿手机已经转到别处了，这一眼不算，重新看。最多三次，免得一直没结果
  if (shiftFrom(r.sign, signature(thumb(sight().src, S.shape)), f.img.width, f.img.height, { x: 0, y: 0 }, 12).v > .8 && ++S.tries < 4) { S.want = true; S.askAt = -1e9; return; }
  const same = S.kind === r.kind.id; if (coach.state !== 'look') coach.renew(now, same); else if (!same) coach.renew(now);
  S.tries = 0; S.kind = r.kind.id; S.scene = r; S.info = r.info; guide({ ...f, m: null, raw: null, good: false, others: [], light: null, img: r.img, now, shotAt: r.at });
}
// 没有人时靠画面本身判断：还是不是刚才那个画面、平移了多少。定构图用的是识别那一帧，所以识别花掉的时间也补得上
function follow(img, sign, now, shotAt) {
  const w = img.width, h = img.height, b = tracker.base; if (!b) return; const g = tracker.move(shotAt);
  if (!S.ref || S.ref.length !== sign.length || now < S.settle) { S.ref = sign; S.from = { x: b.person.x + g.x, y: b.person.y + g.y, g }; return; }
  const r = shiftFrom(S.ref, sign, w, h, { x: (g.x - S.from.g.x) * w, y: (g.y - S.from.g.y) * h }, S.wide ? 12 : tracker.gyro ? 4 : 7); S.off = Math.hypot(g.x, g.y) > .75;
  if (r.v < .62) { S.wide = false; tracker.measure({ x: S.from.x + r.x / w, y: S.from.y + r.y / h }, shotAt); }
  if (r.v > .8 || S.off) S.changedAt ??= now; else S.changedAt = null;
}
function frame(list, img, now, shotAt, aspect, g) {
  const hot = onThing(), p = pick(list, S.m ?? S.pick?.last, S.pick?.person), raw = p && measure(p, aspect), good = raw && usable(raw) && (S.pick?.person || !S.passer && !aside(raw)), others = good && list.length > 1 ? crew(list.filter(q => q !== p && q.score > .5), raw, aspect) : [];
  if (good) { S.m = smooth(S.m, raw); lostAt = null; if (!coach.scenic) tracker.measure({ x: raw.headX, y: raw.eyeY }, shotAt); } else if (now - (lostAt ??= now) > 600) S.m = null;
  // 画面稳不稳：手还在大幅转动时看也看不清，等停下来
  const sign = signature(img); let still = true; if (S.prev?.length === sign.length) { let d = 0; for (let i = 0; i < sign.length; i += 3) d += Math.abs(sign[i] - S.prev[i]); still = d / sign.length * 3 < .5; } S.prev = sign;
  const zoomed = S.zoom > S.hand + .05, gap = now - S.askAt, ask = who => { if (!S.asking) { if (g) look(g, who); else S.want = true; } };
  if (hot) chase(sign, img, now, shotAt); else if (coach.scenic) follow(img, sign, now, shotAt); else S.changedAt = null;
  if (S.pick?.person) stick(good && raw, now, shotAt);
  // 正对着景，走进来一个人：站住了再把注意力交给人。一直在走的是路过，不理
  if (coach.scenic && !hot && S.m && S.m.headH > .055) {
    if (S.mAt == null || Math.abs(S.m.headX - S.mX) > .07) { S.mAt = now; S.mX = S.m.headX; S.checked = false; }
    if (now - S.mAt > 800 && !S.asking) { if (!S.checked) { if (g) S.checked = true; ask(S.m); } else { coach.renew(now); coach.hinted = true; tracker.clear(); S.scene = S.kind = S.mAt = null; S.checked = false; unzoom(now); } }   // 先确认是真人，不是雕像。你已经可以拍了，就不再指挥走位
  } else { S.mAt = null; S.checked = false; }
  // 画面真的换了：旧的框收起来。只是有人挡了一下的，等他走过去
  const away = S.changedAt == null ? 0 : now - S.changedAt; if (coach.scenic && !hot && coach.state !== 'hint' && S.scene && (away > (S.m ? 1500 : 900) || (S.off && away > 150))) S.scene = null;
  if (S.m && !coach.scenic && !hot) S.scene = null;
  const m = coach.scenic || hot ? null : S.m, half = raw && !good && !S.passer && (raw.headH > .1 || (raw.noHead && raw.feetY - raw.headTop > .5)), scenic = hot || !m && !S.m && !half;
  // 什么时候再看一眼：第一眼不等；看不出东西就隔一会儿；锁住以后，画面变了才在后台看
  const steady = still || now - S.since > 900, due = hot ? false : m ? gap > 2000 && (!S.info || coach.state === 'look') : scenic && (coach.state === 'look' ? !S.scene && steady && gap > (S.empty ? 800 : 150) : coach.state === 'hint' ? still && gap > 700 : coach.scenic ? (S.r?.redo || away > (zoomed ? 900 : 350)) && gap > 400 && (still || away > 1500) : gap > 400);
  if (due && !S.asking) { if (!m && zoomed) { coach.renew(now, true); tracker.clear(); S.scene = null; unzoom(now); S.want = true; } else if (now > (S.calmAt ?? 0)) ask(m); }
  if (hot && !mind(sign, still, now, shotAt)) return;
  guide(S.f = { list, m, raw, good, others, img, sign, light: m && lightStats(img, m), scenic, now, shotAt, aspect });
}
// 定构图、给提示
function guide({ m, raw, good, others, img, light, scenic, now, shotAt, aspect }) {
  const scene = m || (S.m && !coach.scenic && !onThing()) ? null : S.scene, att = S.att && now - S.att.at < 1000 ? S.att : null;
  // 晴天才查脸上的硬阴影，只看五官这一小块
  let harsh = 0; if (m && !m.back && m.headH > .07 && S.info?.lightId === 'sunny' && coach.state !== 'ready') { const { src, w, h } = sight(), q = m.headH * .52 * h; cctx.drawImage(src, m.headX * w - q / 2, m.eyeY * h - q * .28, q, q, 0, 0, 32, 32); harsh = harshness(cctx.getImageData(0, 0, 32, 32).data); }
  // 人和景一起拍：身后值得留就把景算进构图
  const behind = () => { const map = analyse(img), sky = findSky(img, map); return { map, env: backdrop(m, S.info, { sky, dull: dull(sky), hz: skyline(sky, map), img }) }; }, wide = m && m.headH < .135 && S.info?.kinds && coach.state !== 'ready' ? separate(img, m) : null, env = wide && !!backdrop(m, S.info, { sky: null, dull: false, hz: null, img });
  const r = coach.step({
    m, s: scene, empty: S.empty, away: S.changedAt != null, harsh, zoom: S.zoom, zoomMax: S.zoomMax / S.hand, env, sunk: env && wide.apart < .055 ? wide.better : null, miss: !raw || good || S.passer || scene || S.scene || scenic ? null : raw.noHead ? 'head' : raw.cx < 0 || raw.cx > 1 || raw.headX < 0 || raw.headX > 1 ? 'edge' : 'far', aspect, sceneReady: !!S.info || S.asked, pole: m ? findPole(img, m) : null, pitch: att?.reliable ? att.pitch : null, move: tracker.move(now - lag.ms),
    // 先在你框住的画面里挑最好的一块；转一下明显更好，才给圆点让你转。stay：不再叫人转
    makePlan: stay => {
      const zoom = Math.max(1, Math.min(2, S.zoomMax / S.hand)), choice = plan => (stay ? plan(true) : within(plan)); if (m) { const b = behind(); return choice(still => planPerson(good ? raw : m, b.map, { aspect, scene: S.info?.id, place: b.env?.noun ?? scenes.NAMES[S.info?.id], zoom, env: b.env, group: others, still })); }
      const sky = ['room', 'text'].includes(scene.kind.id) || KINDS[scene.kind.id].solo ? null : findSky(scene.img, scene.map); return choice((still, prior = scene.prior) => planScene(scene.map, { aspect, kind: scene.kind, sub: scene.sub, sky, zoom, still, prior }));
    },
    anchor: p => { const at = { x: p.crop.x + p.crop.w / 2, y: p.crop.y + p.crop.h / 2 }; if (m) tracker.anchor(good ? { x: raw.headX, y: raw.eyeY } : { x: m.headX, y: m.eyeY }, at, shotAt, fovOf(S.zoom, aspect), aspect); else { tracker.anchor(onThing() ? spot(scene.at) : at, at, scene.at, fovOf(S.zoom, aspect), aspect); S.ref = scene.sign; S.from = { ...at, g: { x: 0, y: 0 } }; S.wide = true; S.changedAt = null; S.off = false; }
      S.auto = S.pick ? null : { box: m ? face(good ? raw : m) : KINDS[scene.kind.id].solo && scene.sub?.sure > .6 ? scene.sub.box : null, t: now }; },
  }, now);
  if (r.say) voice.say(r.say);
  if (r.state === 'look' && S.zoom > S.hand + .05) { unzoom(now); S.m = S.scene = null; }
  if (r.entered || r.aimed) { navigator.vibrate?.(20); S.zoomDue = true; } else if (S.zoomDue && r.state === 'ready' && r.crop) { S.zoomDue = false; zoomIn(r); }   // 等下一帧确认画面没动再放大
  if (r.entered) { if (set.pose && m) poser.start(choose(m, { group: others.some(g => !g.stray), scene: S.info?.id, shot: r.plan.shot, dark: light && light.bg > 170 && light.bg / Math.max(light.face, 1) > 2.2 && S.info?.lightId !== 'sunset' })); if (!m && !S.told) { S.told = true; voice.say('shutter'); } }
  let c = r;
  if (r.state === 'ready' && m) {   // 姿势只是建议，随时都能按快门
    const p = poser.step(m, now, voice.speaking()); if (p?.say) voice.say(p.say);
    if (p && !p.good) c = { ...r, why: `正在告诉对方：${p.text}` };
    else if (p) { c = { ...r, text: '就是现在，按快门', why: p.text }; if (!S.told) { S.told = true; voice.say('shutter'); } }
  } else if (r.state === 'ready' && !r.held && !r.dot) { const tip = scene?.kind.id === 'exhibit' ? '隔着玻璃就贴近一点、稍微斜一点，反光会少' : scene?.kind.id === 'night' || (S.info?.light?.dark ?? 0) > .6 ? '光线暗，按下去以后拿稳一秒' : null; if (tip) c = { ...r, why: tip }; }
  if (S.note && now < S.note.until) c = { ...c, ...(r.state === 'hint' ? { state: 'look', text: SEE.text, act: SEE.act } : null), why: S.note.text };
  S.r = r.state === 'hint' && c.text !== r.text ? { ...r, text: c.text } : r; $('shutter').classList.toggle('go', r.state === 'ready');
  if (r.state === 'ready' && !r.held && !m && !scene && !S.note) return;   // 人被挡住一下，字先不动
  if (!r.held) label(m && S.info ? [scenes.NAMES[S.info.id], scenes.LIGHTS[S.info.lightId], r.plan?.name].filter(Boolean).join(' · ') : scene ? [live.nameOf(scene.kind), ['room', 'land', 'building', 'street', 'night'].includes(scene.kind.id) ? scenes.LIGHTS[S.info?.lightId] : null].filter(Boolean).join(' · ') : '');
  card(c);
}
// 构图框比画面小很多就变焦，比事后放大清楚。对准以后才变，免得把人推出画面
async function zoomIn(r) {
  if (r.plan.turn) return; const h = S.hand, z = Math.min(2, S.zoomMax / h, .8 / Math.max(r.crop.w, r.crop.h)); if (Math.hypot(r.target.x - .5, r.target.y - .5) > AIM_FREE || z < 1.2) return;
  S.busy = true; const turn = ++S.turn; if (await setZoom(h * z)) { await later(300); if (turn !== S.turn) return; coach.zoomed(z, tracker.move(performance.now())); S.box = S.auto = null; grow(z); const c = coach.plan.crop, m = S.m, q = v => (v - .5) * z + .5, at = { x: c.x + c.w / 2, y: c.y + c.h / 2 }, a = S.shape;
    S.settle = performance.now() + 600;   // 有些手机变焦是慢慢推过去的，停稳之前不拿画面做比较
    if (coach.scenic) { S.ref = null; tracker.anchor(onThing() ? S.pick.c : at, at, performance.now(), fovOf(h * z, a), a); } else if (m) { S.m = null; tracker.anchor({ x: q(m.headX), y: q(m.eyeY) }, at, performance.now(), fovOf(h * z, a), a); } }
  S.busy = false;
}

let cardKey;
function card(r) {
  const key = `${r.state}|${r.text}|${r.act}|${r.why}`; if (key === cardKey) return; cardKey = key; const kind = r.act?.split('-')[0];
  $('card').className = kind === 'walk' || kind === 'lift' ? 'walk' : r.state === 'ready' ? 'ok' : ''; $('glyph').innerHTML = r.act ? glyph(r.act) : ''; $('say').textContent = r.text; $('why1').textContent = r.why ?? '';
}

const FONT = '-apple-system,"PingFang SC","HarmonyOS Sans SC",sans-serif', pill = (c, x, y, w, h, r) => (c.roundRect ? c.roundRect(x, y, w, h, r) : c.rect(x, y, w, h));
// 横着拿时卡片上的字是躺着的，在画面里再写一份正的
function caption(r) {
  const q = S.q, d = Math.min(devicePixelRatio, 2), cw = overlay.clientWidth, ch = overlay.clientHeight, a = video.videoHeight / video.videoWidth, w = Math.min(ch, cw * a), top = (cw - w / a) / 2, c = octx, t = r.text; if (!q || !t) return;
  c.save(); c.setTransform(d, 0, 0, d, 0, 0); c.translate(cw / 2, ch / 2); c.rotate(-q * Math.PI / 180); c.translate(-ch / 2, -cw / 2); c.font = `600 17px ${FONT}`; const b = c.measureText(t).width + 32; c.fillStyle = r.state === 'ready' ? HOT : 'rgba(0,0,0,.72)'; c.beginPath(); pill(c, ch / 2 - b / 2, top + 10, b, 36, 18); c.fill(); c.fillStyle = r.state === 'ready' ? '#000' : INK; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t, ch / 2, top + 29); c.restore();
}
// 框上标的比例。整幅也写清楚是几比几
const sizeOf = (p, all = p.crop.w * p.crop.h > .97) => (p.key === 'full' ? '整幅' : all ? `整幅 ${p.key}` : p.key);
// ---------- 你点哪里，哪里就是主体 ----------
// S.pick：box 是方框（按点下去那一刻的画面算），aimer 记着从那一刻起画面挪了多少，两个加起来就是方框现在的位置
const shift = (b, m) => ({ x0: b.x0 + m.x, x1: b.x1 + m.x, y0: b.y0 + m.y, y1: b.y1 + m.y }), minus = v => ({ x: -v.x, y: -v.y }), face = m => ({ x0: m.headX - m.headW * .8, x1: m.headX + m.headW * .8, y0: m.headTop - m.headH * .04, y1: m.chinY + m.headH * .1 });
const boxNow = t => shift(S.pick.box, aimer.move(t)), spot = t => { const v = aimer.move(t); return { x: S.pick.c.x + v.x, y: S.pick.c.y + v.y }; }, onThing = () => !!S.pick?.set && !S.pick.person;   // 点的是东西，不是人
const snap = (src, w, h) => { const k = Math.min(1, 960 / Math.max(w, h)), [c, x] = mk(Math.round(w * k), Math.round(h * k)); x.drawImage(src, 0, 0, c.width, c.height); return c; };
// 没有陀螺仪、画面又一下子对不上：这会儿不知道它在哪，圆点先收起来，不乱指
const adrift = (k = S.pick) => !!k?.set && !k.person && !aimer.gyro && k.lostAt != null && performance.now() - k.lostAt > 350;
function drop() { S.pick = S.note = null; aimer.clear(); $('unpick').hidden = true; }
function unpick(text) { restart(true); meter({ x: .5, y: .5 }); if (text) S.note = { text, until: performance.now() + 2600 }; }
// 点在屏幕上的位置 → 画面里的位置。点在画面外面返回 null
function toPicture(e) {
  const r = overlay.getBoundingClientRect(), q = S.q * Math.PI / 180, W = S.q ? r.height : r.width, H = S.q ? r.width : r.height, a = S.q ? video.videoHeight / video.videoWidth : video.videoWidth / video.videoHeight, w = Math.min(W, H * a), h = w / a, X = e.clientX - r.left - r.width / 2, Y = e.clientY - r.top - r.height / 2;
  const p = { x: (X * Math.cos(q) - Y * Math.sin(q)) / w + .5, y: (X * Math.sin(q) + Y * Math.cos(q)) / h + .5 }; return p.x > 0 && p.x < 1 && p.y > 0 && p.y < 1 ? p : null;
}
// 安卓能指定对焦和测光的位置，点哪里就按哪里。iPhone 的网页没有这个接口，它自己对焦
async function meter(p) {
  if (!os.android || S.noMeter || !navigator.mediaDevices.getSupportedConstraints?.().pointsOfInterest) return; const q = -S.q * Math.PI / 180, W = S.q ? video.videoHeight : video.videoWidth, H = S.q ? video.videoWidth : video.videoHeight, X = (p.x - .5) * W, Y = (p.y - .5) * H;
  try { await S.track.applyConstraints({ advanced: [{ ...(S.zoomMax > 1.2 ? { zoom: S.zoom } : null), pointsOfInterest: [{ x: (X * Math.cos(q) - Y * Math.sin(q)) / video.videoWidth + .5, y: (X * Math.sin(q) + Y * Math.cos(q)) / video.videoHeight + .5 }] }] }); } catch { S.noMeter = true; }
}
async function choose1(p) {
  if (S.view !== 'camera' || S.shooting || S.busy || !video.videoWidth) return; const { src, w, h } = sight(), a = w / h, now = performance.now(), at = now - 45, img = thumb(src, a), sign = signature(img), pic = snap(src, w, h), id = S.tap = (S.tap ?? 0) + 1, mine = () => S.view === 'camera' && S.pick?.id === id;
  // 方框当场就出，后面再贴到轮廓上
  S.pick = { id, box: square(p, a), c: p, a, born: now, sawAt: now, ref: sign, saw: sign, refAt: { x: 0, y: 0 }, refBox: square(p, a) }; aimer.anchor(p, p, at, fovOf(S.zoom, a), a); $('unpick').hidden = false; S.auto = null; S.note = { text: '好，就拍它。正在认它的轮廓', until: now + 6000 }; navigator.vibrate?.(12); meter(p);
  if (S.r && coach.state === 'hint') S.r = { ...S.r, text: SEE.text }; card(coach.state === 'look' || coach.state === 'hint' ? { ...SEE, why: S.note.text } : { ...S.r, why: S.note.text });   // 当场回话，刚才叫人走位、抬头的话都作废
  const g = { c: pic, info: scenes.classify(pic, pic.width, pic.height).catch(() => null) }, size = d => (d.box[2] - d.box[0]) * (d.box[3] - d.box[1]), who = (S.f?.list ?? []).filter(d => d.score > .5 && onPerson(d, p, a)).sort((d, e) => size(d) - size(e))[0], m = who && measure(who, a);
  if (m && usable(m) && await live.human(g, m).catch(() => true)) {
    const info = await g.info; if (!mine()) return; const t = performance.now(), c = { x: m.headX, y: m.eyeY }; coach.renew(t); coach.hinted = true; tracker.clear(); S.scene = S.kind = S.mAt = S.changedAt = null; S.passer = S.empty = false; S.m = m; S.info = info; S.asked = true;
    S.pick = { ...S.pick, person: true, last: { cx: m.cx }, c, box: face(m), from: S.pick.box, seen: t, set: t }; aimer.anchor(c, c, at, fovOf(S.zoom, a), a); S.note = { text: '好，就拍这个人', until: t + 1500 }; return;
  }
  const body = !!m?.noHead, got = await pickAt(pic, p).catch(e => (console.warn('没认出轮廓', e), null)), one = { ...(got ?? plainSub(square(p, a))), body }; if (!mine()) return; Object.assign(S.pick, { from: S.pick.box, box: one.box, seen: performance.now() });   // 方框先贴上去，不等后面的
  const info = await g.info, near = await around(pic, one.box, scenes.classify).catch(() => null); if (!mine()) return;
  const t = performance.now(); S.pick = { ...S.pick, refBox: one.box, found: !!got, set: t, size: side(one.box), body, tint: got && tint(pic, got) }; S.note = body ? { text: '他的头在画面外，手机抬高一点再点他更好', until: t + 3500 } : got ? null : { text: '没认清它的轮廓，就按这个方框来拍', until: t + 2600 };
  settle({ kind: chosen(info, one, near), sub: one, info: info ?? {}, map: analyse(img), img, at, sign, empty: false }, false);
}
const side = b => Math.max(b.x1 - b.x0, b.y1 - b.y0);
// 围着你点的主体重新构图。again：还是它，叫你转过一次的就不再叫
function settle(scene, again) {
  const now = performance.now(), was = again && coach.plan; scene.prior = was?.picked ? was : null; coach.renew(now, again); coach.hinted = true; tracker.clear(); S.m = S.changedAt = null; S.empty = false; S.info = scene.info; S.kind = scene.kind.id; S.scene = scene; S.pick.size = side(scene.sub.box);
  guide({ m: null, raw: null, good: false, others: [], light: null, scenic: true, img: scene.img, now, shotAt: scene.at, aspect: S.pick.a });
}
// 跟住它：先看方框里的花纹挪到了哪，看不清就看整个画面挪了多少。它自己会动的（小孩、猫、车）也跟得上
function chase(sign, img, now, shotAt) {
  const k = S.pick, w = img.width, h = img.height; if (!k.ref || k.ref.length !== sign.length || now < (S.settle ?? 0)) { k.ref = sign; k.refAt = aimer.move(shotAt); k.refBox = boxNow(shotAt); return; }
  const g = aimer.move(shotAt), guess = { x: (g.x - k.refAt.x) * w, y: (g.y - k.refAt.y) * h }, r = aimer.gyro ? 4 : 12, still = sign.reduce((s, v) => s + Math.abs(v), 0) / sign.length > .3, near = seek(k.ref, sign, w, h, k.refBox, guess, r), all = near ? null : shiftFrom(k.ref, sign, w, h, guess, r), hit = near ?? (still && all.v < .5 ? all : null);
  if (hit) { const at = { x: k.c.x + k.refAt.x + hit.x / w, y: k.c.y + k.refAt.y + hit.y / h }; aimer.measure(at, shotAt); tracker.measure(at, shotAt); k.lostAt = null; } else k.lostAt ??= now;
  S.changedAt = k.lostAt != null && now - k.lostAt > 400 ? k.lostAt : null; if (adrift() && !(S.note && now < S.note.until)) S.note = { text: '转慢一点，我在找它', until: now + 450 };
}
// 点的是人：跟着脸走。他走出画面一会儿，就不再认定是他
function stick(m, now, shotAt) {
  const k = S.pick; if (!m) { if (now - (k.lostAt ??= now) > 2500) unpick('他不在画面里了，点一下就能重新选'); return; } k.lostAt = null; k.last = { cx: m.cx }; aimer.measure({ x: m.headX, y: m.eyeY }, shotAt); k.box = shift(face(m), { x: k.c.x - m.headX, y: k.c.y - m.eyeY });
}
// 看着点主体还在不在、大小变没变。返回 false 表示已经取消了
function mind(sign, still, now, shotAt) {
  const k = S.pick, b = boxNow(shotAt), see = Math.max(0, Math.min(1, b.x1) - Math.max(0, b.x0)) * Math.max(0, Math.min(1, b.y1) - Math.max(0, b.y0)) / ((b.x1 - b.x0) * (b.y1 - b.y0)), lost = k.lostAt != null && now - k.lostAt > 2500;
  if (see < .25 || lost) { if (now - (k.outAt ??= now) > 700) { unpick(lost ? '跟丢了，再点一下要拍的' : '它出了画面，再点一下要拍的'); return false; } } else k.outAt = null;
  let d = 0; for (let i = 0; i < sign.length; i += 5) d += Math.abs(sign[i] - k.saw[i] || 0); const moved = d / sign.length * 5 > .22, redo = S.r?.redo || k.due;
  if (!k.busy && now > Math.max(S.calmAt ?? 0, S.settle ?? 0) && (redo ? still && now - k.sawAt > 400 : (still || k.lostAt) && moved && now - k.sawAt > 1500)) again(redo).catch(e => console.warn('这次没看清', e)).finally(() => { k.busy = false; });
  return true;
}
// 在原来的地方再认一次：方框重新贴紧；你走近走远了、或者转过去了，就按新的样子重新构图
async function again(redo) {
  const k = S.pick, { src, w, h } = sight(), a = w / h, t = performance.now(), at = t - 45, img = thumb(src, a), sign = signature(img), pic = snap(src, w, h), v = aimer.move(at), b = shift(k.box, v), p = { x: k.c.x + v.x, y: k.c.y + v.y }; k.busy = true; k.sawAt = t; k.saw = sign;
  const got = await pickAt(pic, p, b); if (S.pick?.id !== k.id || S.view !== 'camera' || S.pick !== k) return; const same = got && overlap(got.box, b) > .3 && (!k.tint || alike(k.tint, tint(pic, got))) && (k.lostAt == null || Math.abs(Math.log(side(got.box) / k.size)) < .5);
  if (same) { k.box = shift(got.box, minus(v)); k.refBox = got.box; k.ref = sign; k.refAt = v; k.found = true; k.lostAt = null; }
  if (redo || same && Math.abs(Math.log(side(got.box) / k.size)) > .3) { k.due = false; settle({ ...S.scene, sub: { ...(same ? got : plainSub(b)), body: k.body }, map: analyse(img), img, at, sign }, true); }
}
// 画面放大了 z 倍，方框跟着变
function grow(z) { const k = S.pick; if (!k) return; const t = performance.now(), q = v => (v - .5) * z + .5, b = boxNow(t), c = spot(t); k.from = null; k.box = { x0: q(b.x0), x1: q(b.x1), y0: q(b.y0), y1: q(b.y1) }; k.c = { x: q(c.x), y: q(c.y) }; if (k.last) k.last = { cx: q(k.last.cx) }; k.size *= z; k.ref = null; k.refAt = { x: 0, y: 0 }; k.lostAt = null; aimer.anchor(k.c, k.c, t, fovOf(S.zoom, k.a), k.a); }
// 你自己双指放大：点过的主体还留着，按放大后的画面重新构图
async function handZoom(v) {
  if (!S.pick?.set) { S.hand = v; restart(true); return; } const z = v / S.zoom; S.hand = v; if (!await setZoom(v) || !S.pick) return; const now = performance.now(); S.settle = now + 500; grow(z); if (S.pick.person) { restart(true, true); S.info ??= {}; S.asked = true; coach.hinted = true; } else { if (coach.plan) coach.zoomed(z, tracker.move(now)); tracker.anchor(S.pick.c, coach.plan ? { x: coach.plan.crop.x + coach.plan.crop.w / 2, y: coach.plan.crop.y + coach.plan.crop.h / 2 } : S.pick.c, now, fovOf(v, S.pick.a), S.pick.a); S.pick.due = true; }
}
// 画方框。你点的一直在；相机自己认出来的只亮一下，告诉你它在看哪里
function mark(c, ox, oy, w, h) {
  const t = performance.now(), k = S.pick, lagged = t - lag.ms, o = k ? null : S.auto, ease = v => 1 - (1 - Math.min(1, Math.max(0, v))) ** 3; let b, alpha = 1, s = 1; if (k) { b = boxNow(lagged); if (k.seen && k.from) { const e = ease((t - k.seen) / 260), f = shift(k.from, aimer.move(lagged)); b = Object.fromEntries(Object.keys(b).map(n => [n, f[n] + (b[n] - f[n]) * e])); } s = 1.45 - .45 * ease((t - k.born) / 220); if (!k.seen) alpha = .72 + .28 * Math.sin((t - k.born) / 110); else if (adrift()) alpha = .35; } else if (o?.box && t - o.t < 1700) { b = shift(o.box, tracker.move(lagged)); alpha = Math.min(1, (1700 - (t - o.t)) / 400); } else return;
  const cx = ox + (b.x0 + b.x1) / 2 * w, cy = oy + (b.y0 + b.y1) / 2 * h, W = Math.max(30, (b.x1 - b.x0) * w) * s, H = Math.max(30, (b.y1 - b.y0) * h) * s, x0 = Math.max(ox + 1.5, cx - W / 2), y0 = Math.max(oy + 1.5, cy - H / 2), x1 = Math.min(ox + w - 1.5, cx + W / 2), y1 = Math.min(oy + h - 1.5, cy + H / 2); if (x1 - x0 < 6 || y1 - y0 < 6) return;
  c.save(); c.globalAlpha = Math.max(.1, alpha); c.strokeStyle = 'rgba(0,0,0,.45)'; c.lineWidth = k ? 5.5 : 3.5; c.strokeRect(x0, y0, x1 - x0, y1 - y0); c.strokeStyle = HOT; c.lineWidth = k ? 2.5 : 1.5; c.strokeRect(x0, y0, x1 - x0, y1 - y0); const L = Math.min(9, (x1 - x0) / 5, (y1 - y0) / 5), u = (x0 + x1) / 2, v = (y0 + y1) / 2; c.beginPath(); for (const [x, y, p, q] of [[u, y0, 0, L], [u, y1, 0, -L], [x0, v, L, 0], [x1, v, -L, 0]]) { c.moveTo(x, y); c.lineTo(x + p, y + q); } c.stroke();
  if (!k || !k.set || t - k.set < 1800) { c.font = `600 13px ${FONT}`; c.shadowBlur = 0; const n = '主体', q = c.measureText(n).width + 12, Y = y0 - 22 > oy ? y0 - 22 : y0 + 2; c.fillStyle = HOT; c.fillRect(x0 - 1.25, Y, q, 21); c.fillStyle = '#000'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(n, x0 + 6, Y + 10.5); } c.restore();
}

// ---------- 取景叠加：裁切框、辅助线、目标点 ----------
function draw(r) {
  const q = S.q, cw = overlay.clientWidth, ch = overlay.clientHeight, W = q ? ch : cw, H = q ? cw : ch, a = q ? video.videoHeight / video.videoWidth : video.videoWidth / video.videoHeight, w = Math.min(W, H * a), h = w / a, ox = (W - w) / 2, oy = (H - h) / 2, d = Math.min(devicePixelRatio, 2), c = octx;
  if (overlay.width !== Math.round(cw * d) || overlay.height !== Math.round(ch * d)) { overlay.width = Math.round(cw * d); overlay.height = Math.round(ch * d); }
  c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, cw, ch); if (q) { c.translate(cw / 2, ch / 2); c.rotate(-q * Math.PI / 180); c.translate(-W / 2, -H / 2); }
  if (!r.crop) { S.box = null; mark(c, ox, oy, w, h); return; }
  // 亮框：现在按下去就裁成这一块。换了构图时滑过去，不跳
  const t = performance.now(); if (S.boxOf !== r.plan) { S.boxOf = r.plan; S.boxFrom = S.box; S.boxAt = t; } const e = 1 - (1 - Math.min(1, (t - S.boxAt) / 240)) ** 3, mix = v => (S.boxFrom ? S.boxFrom[v] + (r.now[v] - S.boxFrom[v]) * e : r.now[v]);
  const X = x => ox + x * w, Y = y => oy + y * h, k = S.box = { x: mix('x'), y: mix('y'), w: mix('w'), h: mix('h') }, x0 = X(k.x), y0 = Y(k.y), kw = k.w * w, kh = k.h * h, good = r.state === 'ready', full = k.w * k.h > .97, ink = good ? HOT : INK;
  c.save(); c.beginPath(); c.rect(ox, oy, w, h); c.clip();
  c.fillStyle = 'rgba(0,0,0,.56)'; c.beginPath(); c.rect(ox, oy, w, h); c.rect(x0, y0, kw, kh); c.fill('evenodd');       // 会被裁掉的部分压暗
  c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = 1; c.strokeRect(x0 + .5, y0 + .5, kw - 1, kh - 1);
  c.strokeStyle = ink; c.lineWidth = 4; const L = Math.min(24, kw / 5, kh / 5); c.beginPath(); for (const [x, y, u, v] of [[x0 + 2, y0 + 2, 1, 1], [x0 + kw - 2, y0 + 2, -1, 1], [x0 + 2, y0 + kh - 2, 1, -1], [x0 + kw - 2, y0 + kh - 2, -1, -1]]) { c.moveTo(x + u * L, y); c.lineTo(x, y); c.lineTo(x, y + v * L); } c.stroke();
  c.strokeStyle = 'rgba(255,255,255,.32)'; c.lineWidth = 1; c.beginPath();                                                    // 按这张照片用到的构图画线
  const v = r.plan.lines === 'centre' ? [.5] : [1 / 3, 2 / 3], u = [1 / 3, 2 / 3];
  for (const t of v) { c.moveTo(x0 + kw * t, y0); c.lineTo(x0 + kw * t, y0 + kh); } for (const t of u) { c.moveTo(x0, y0 + kh * t); c.lineTo(x0 + kw, y0 + kh * t); } c.stroke();
  { const s = sizeOf(r.plan.inside ?? r.plan, full); c.font = `600 14px ${FONT}`; const b = c.measureText(s).width + 16; c.fillStyle = 'rgba(0,0,0,.6)'; c.beginPath(); pill(c, x0 + 9, y0 + kh - 34, b, 25, 5); c.fill(); c.fillStyle = INK; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(s, x0 + 17, y0 + kh - 21); } c.restore();   // 比例标在框的左下角，不和“主体”两个字撞在一起
  mark(c, ox, oy, w, h);
  if (!r.dot || adrift()) return;   // 对准了停一会儿就收起圆点，不挡表情
  const cx = X(.5), cy = Y(.5), R = 32; let tx = X(r.target.x), ty = Y(r.target.y); const M = 18; tx = Math.min(ox + w - M, Math.max(ox + M, tx)); ty = Math.min(oy + h - M, Math.max(oy + M, ty));
  c.lineCap = 'round'; const dist = Math.hypot(tx - cx, ty - cy);
  const near = r.locked || r.target.d < .06; c.shadowColor = 'rgba(0,0,0,.55)'; c.shadowBlur = 6; c.strokeStyle = near ? HOT : INK; c.lineWidth = near ? 4 : 3; c.beginPath(); c.arc(cx, cy, R, 0, 7); c.stroke();
  if (dist > R + 14) { const q = Math.atan2(cy - ty, cx - tx), e = R + 8; c.strokeStyle = INK; c.lineWidth = 3; c.setLineDash([.5, 9]); c.beginPath(); c.moveTo(tx + Math.cos(q) * 18, ty + Math.sin(q) * 18); c.lineTo(cx - Math.cos(q) * e, cy - Math.sin(q) * e); c.stroke(); c.setLineDash([]); }
  c.fillStyle = HOT; c.strokeStyle = INK; c.lineWidth = 2.5; c.beginPath(); c.arc(tx, ty, 13, 0, 7); c.fill(); c.shadowBlur = 0; c.stroke();
}

// ---------- 拍摄：只有按下快门才会拍 ----------
const free = s => { s.canvas.width = s.canvas.height = 0; };
let judging = Promise.resolve(), hdOK = true;
$('shutter').onclick = async () => {
  if (S.shooting || !video.videoWidth) return; S.shooting = true;
  $('flash').className = ''; void $('flash').offsetWidth; $('flash').className = 'on';
  const thing = S.pick && !S.pick.person, m = S.m && !coach.scenic && !thing ? { ...S.m } : null, sure = !!S.att?.reliable && performance.now() - S.att.at < 1500, roll = sure ? S.att.roll : 0, pitch = sure ? S.att.pitch : null, q = S.q, vfov = VFOV, zoom = S.zoom, got = [];
  // 每一张都记住那一刻你看到的亮框，成片就按它裁
  const framed = () => { const p = coach.plan && S.r?.now && !S.busy ? coach.plan.inside ?? coach.plan : null; const t = performance.now() - lag.ms; return { ...(p ? { shot: p.shot, key: p.key, crop: coach.place(tracker.move(t)).now } : null), ...(thing && !adrift() ? { pick: { ...boxNow(t), body: S.pick.body } } : S.pick && m ? { who: m } : null) }; };
  const grab = (src, w, h, extra) => { const c = document.createElement('canvas'); c.width = q ? h : w; c.height = q ? w : h; const x = c.getContext('2d'); x.translate(c.width / 2, c.height / 2); x.rotate(q * Math.PI / 180); x.drawImage(src, -w / 2, -h / 2, w, h); got.push({ canvas: c, m, roll, pitch, level: sure, vfov: 2 * Math.atan(Math.tan(vfov * Math.PI / 360) / zoom) * 180 / Math.PI, seen: extra ? {} : framed(), info: null, fresh: true, ...extra }); };
  for (let i = 0; i < 4; i++) { grab(video, video.videoWidth, video.videoHeight); if (i < 3) await later(90); }
  voice.stop(); S.shooting = false; const mine = arrive(got[0]);   // 照片先亮出来，挑片和修图接着在后面做
  if (hdOK && 'ImageCapture' in window) try {   // 浏览器支持的话再多拿一张高清
    const t = performance.now(), blob = await Promise.race([new ImageCapture(S.track).takePhoto(), later(1500)]), b = blob && await createImageBitmap(blob);
    if (b && b.width > video.videoWidth * 1.2 && Math.abs(b.width / b.height - video.videoWidth / video.videoHeight) < .05) { const v = got.at(-1); grab(b, b.width, b.height, { hd: true }); got.at(-1).seen = carry(v, got.at(-1).canvas); } else hdOK = false; b?.close(); if (performance.now() - t > 1200) hdOK = false;
  } catch { hdOK = false; }
  await (judging = judging.then(async () => { const r = await judge(got); r.splice(1).forEach(free); S.pool.push(r[0]); while (S.pool.length > 6) free(S.pool.shift()); albumUI(); }).catch(console.error));
  if (mine()) develop(mine);   // 等不及点了“继续拍”也没关系，照片已经留在左下角
};
// 高清那张晚一点才拍到，手可能动了：和上一帧对一下，把亮框挪到对应的位置。对不上就不带
function carry(v, c) {
  const k = v.seen.crop, a = c.width / c.height; if (!k) return {}; const A = signature(thumb(v.canvas, a)), w = small.width, h = small.height, r = shiftFrom(A, signature(thumb(c, a)), w, h, { x: 0, y: 0 }, 12); return r.v < .6 ? { ...v.seen, crop: intoFrame({ ...k, x: k.x + r.x / w, y: k.y + r.y / h }), ...(v.seen.pick ? { pick: shift(v.seen.pick, { x: r.x / w, y: r.y / h }) } : null) } : {};
}
function albumUI(src = S.pool.at(-1)?.canvas) {
  const b = $('album'), c = b.firstChild, x = c.getContext('2d'); b.disabled = !src; b.lastChild.textContent = S.pool.length || ''; if (!src) { x.clearRect(0, 0, 104, 104); return; }
  const d = Math.min(src.width, src.height); x.drawImage(src, (src.width - d) / 2, (src.height - d) / 2, d, d, 0, 0, 104, 104);
}
$('album').onclick = async () => { if (S.shooting) return; await judging; if (S.view !== 'camera' || !S.pool.length) return; voice.stop(); develop(arrive(S.pool.at(-1))); };

// ---------- 成片 ----------
let grader, R = null;
const FULL = { x: 0, y: 0, w: 1, h: 1 };
function straighten(s) {   // 拍歪了自动转正，取转正后能放下的最大画面。斜得很厉害多半是故意的，不动
  const q = s.roll; if (Math.abs(q) < .7 || Math.abs(q) > 12) return; s.seen = spun(s.seen, q, s.canvas.width, s.canvas.height); s.canvas = spin(s.canvas, q); s.fixed = Math.abs(q);
}
// 没修之前先看一眼：按亮框裁好的原片
function peek(s) { const c = s.canvas, k = s.seen.crop ?? FULL, w = k.w * c.width, h = k.h * c.height, z = Math.min(1, 1600 / Math.max(w, h)), g = mk(Math.round(w * z), Math.round(h * z)); g[1].drawImage(c, k.x * c.width, k.y * c.height, w, h, 0, 0, g[0].width, g[0].height); onto(g[0]); }
// 按完快门马上到这一页：先把刚拍的、按亮框裁好的那一块亮出来，不让人对着空白等。返回的函数用来问“人还在这一页吗”
function arrive(s) {
  const id = S.visit = (S.visit ?? 0) + 1;
  R = null; tab = 'fixes'; fix = null; show('review'); history.pushState({ at: 'review' }, ''); working('正在挑最清楚的一张'); for (const n of ['thumbs', 'looks', 'fixes', 'crops', 'story']) $(n).replaceChildren(); $('tag').textContent = $('brief').textContent = ''; $('slide').hidden = $('trim').hidden = $('before').hidden = $('hint').hidden = $('keepAll').hidden = true; for (const b of $('tabs').children) b.setAttribute('aria-pressed', b.dataset.id === tab);
  peek(s); return () => S.view === 'review' && S.visit === id;
}
const working = text => { $('busy').hidden = !text; $('busy').textContent = text ?? ''; $('review').classList.toggle('wait', !!text); if (text) $('keep').disabled = true; };
async function develop(mine) {
  await later(30); if (!mine()) return;
  try {
    grader ??= new Grader(); const shots = [...S.pool].reverse(); R = { shots, i: 0, mine };   // 刚拍的排最前面
    $('thumbs').replaceChildren(...shots.map((s, i) => { const b = document.createElement('button'), t = document.createElement('canvas'); t.height = 108; t.width = 84; const r = Math.max(84 / s.canvas.width, 108 / s.canvas.height); t.getContext('2d').drawImage(s.canvas, 42 - s.canvas.width * r / 2, 54 - s.canvas.height * r / 2, s.canvas.width * r, s.canvas.height * r); b.type = 'button'; b.ariaLabel = `第 ${i + 1} 张`; b.append(t); b.onclick = () => open(i).catch(fail); return b; }));
    $('thumbs').hidden = shots.length < 2; await open(0);
  } catch (e) { fail(e); }
}
const fail = e => { console.error(e); if (R) working(`处理失败：${e.message}`); };

// 每张照片的力度由诊断算出来。你手动调过的，只记“比自动多一点还是少一点”，下一张照样按它自己的情况算
const kit = { on: true, add: {}, ...store.get(FIX, {}) }, habits = () => store.get(HABIT, {});   // 人和没有人的画面，滤镜口味分开记
const amounts = s => Object.fromEntries(Object.entries(s.care.k).map(([id, v]) => [id, kit.on ? Math.min(1, Math.max(0, v + (s.mine?.[id] ?? kit.add[id] ?? 0))) : 0]));
function nudge(s, id, v) { const d = v - s.care.k[id]; (s.mine ??= {})[id] = d; kit.add[id] = Math.min(.25, Math.max(-.25, d * .5)); }
async function open(i) {
  const r = R, s = r.shots[i], gone = () => R !== r || r.i !== i || !r.mine(), first = !s.plan; r.i = i; [...$('thumbs').children].forEach((b, n) => b.setAttribute('aria-pressed', n === i)); $('before').hidden = true;
  if (first) {
    working('正在修图'); $('trim').hidden = true; if (i) peek(s); await later(20); if (gone()) return; if (grader.gl.isContextLost()) grader = new Grader(); straighten(s);
    await study(s, grader, habits(), s.vfov); s.look = s.picks[0].id; s.strength = byId(s.look).strength; s.cut = 0;
  }
  if (gone()) return;
  if (grader.gl.isContextLost()) grader = new Grader(); r.shots.forEach(v => { if (v !== s) slim(v.x); }); refill(s.canvas, s.x); grader.load(s.canvas, s.x); working(); r.swatchFor = null; paint(); if (first) reveal(s);
}
// 原片从左往右揭开，露出修好的样子。一眼就看出改了什么
function reveal(s) {
  if (tab === 'crops' || matchMedia('(prefers-reduced-motion:reduce)').matches) return; const v = $('before'), g = grader.draw(null, 0, cropOf(s), 1200, true); v.width = g.width; v.height = g.height; v.getContext('2d').drawImage(g, 0, 0); v.className = ''; v.hidden = false; void v.offsetWidth; setTimeout(() => { v.className = 'off'; }, 260); setTimeout(() => { if (v.className === 'off') v.hidden = true; }, 1150);
}
const SCENE_FIXES = [['wb', '颜色准'], ['expo', '亮度'], ['shadow', '暗部'], ['high', '高光'], ['haze', '去雾'], ['sky', '天空'], ['focus', '突出主体'], ['clear', '质感'], ['vivid', '颜色浓淡'], ['calm', '防过艳'], ['noise', '降噪']].map(([id, name]) => ({ id, name, ok: () => true }));
const FIXES = [['spots', '祛印'], ['even', '匀肤色'], ['skin', '皮肤细腻'], ['shine', '控油'], ['under', '眼下'], ['fold', '法令纹'], ['light', '光影', x => x.face || x.mask], ['lips', '唇色'], ['eye', '眼睛'], ['teeth', '牙齿'], ['shape', '脸型'], ['legs', '腿长', x => x.legs], ['bg', '压背景', x => x.mask], ['scene', '身后的景', x => x.scene]].map(([id, name, ok = x => x.face]) => ({ id, name, ok }));
const fixesOf = s => (s.x.solo ? SCENE_FIXES : FIXES).filter(f => f.ok(s.x) && s.care.k[f.id] != null);
let tab = 'fixes', fix = null;
for (const b of $('tabs').children) b.onclick = () => { tab = b.dataset.id; paint(); };
function slider() {   // 滤镜和 P 图共用一条滑杆
  const s = R.shots[R.i], look = tab === 'looks' && R.tune && s.look !== NONE, one = tab === 'fixes' && kit.on && fixesOf(s).some(f => f.id === fix); $('slide').hidden = !look && !one; if ($('slide').hidden) return;
  const v = Math.round((look ? s.strength : amounts(s)[fix]) * 100); $('slideName').textContent = look ? byId(s.look).name : fixesOf(s).find(f => f.id === fix).name; $('strength').value = v; $('slideVal').textContent = v;
}
function fixes(s) {
  const btn = (id, name, note, on, fn) => { const b = document.createElement('button'), e = document.createElement('i'); b.type = 'button'; b.dataset.id = id; b.dataset.idle = !(note > 0); e.textContent = note; e.style.setProperty('--v', note > 0 ? note : 0); b.append(e, name); b.setAttribute('aria-pressed', on); b.onclick = fn; return b; };
  const all = btn('all', '一键P图', kit.on ? '开' : '关', false, () => { kit.on = !kit.on; saveKit(); paint(); }); all.className = 'all'; all.dataset.on = kit.on;
  // 这张真正需要的排前面，不需要的排后面并标明
  const now = amounts(s), list = fixesOf(s).sort((a, b) => (s.care.k[b.id] > .15) - (s.care.k[a.id] > .15));
  $('fixes').replaceChildren(all, ...list.map(({ id, name }) => { const v = Math.round(now[id] * 100); return btn(id, name, kit.on ? (v < 3 ? '不用' : v) : '关', fix === id && kit.on, () => { fix = fix === id && kit.on ? null : id; if (!kit.on) { kit.on = true; saveKit(); } paint(); }); }));
}
const saveKit = () => store.set(FIX, kit);
const cuts = s => [s.plan, ...[s.plan.other, ...(s.plan.ways ?? [])].filter(p => p && p.crop.w * p.crop.h <= .97).slice(0, 3)], cutOf = s => (s.cut === 'full' ? null : cuts(s)[s.cut] ?? s.plan), cropOf = s => s.trims?.[s.cut] ?? cutOf(s)?.crop ?? FULL;   // trims：你自己拖过的框
// 按钮上的字：同一个比例有两种裁法时，写明哪个近、哪个宽
const cutName = (s, n, all = cuts(s), q = all[n], twin = all.slice(0, n).find(p => p.key === q.key)) => (!n ? `${s.seen.crop ? '取景框' : '推荐'} ${sizeOf(q)}` : `${twin ? (q.crop.w * q.crop.h < twin.crop.w * twin.crop.h * .97 ? '近一些 ' : q.crop.w * q.crop.h > twin.crop.w * twin.crop.h * 1.03 ? '宽一些 ' : '挪一点 ') : ''}${sizeOf(q)}`);
const NONE = 'none';
function paint() {
  grader.retouch(amounts(R.shots[R.i])); for (const b of $('tabs').children) { b.setAttribute('aria-pressed', b.dataset.id === tab); $(b.dataset.id).hidden = b.dataset.id !== tab; }
  const s = R.shots[R.i], k = cropOf(s), p = cutOf(s) ?? s.plan;
  story(s, p);
  shapes(s, [...cuts(s).map((q, n) => [n, cutName(s, n), q.crop]), ...(sizeOf(s.plan).startsWith('整幅') ? [] : [['full', '整幅', FULL]])]);
  fixes(s); slider(); const key = R.i + s.cut + JSON.stringify(amounts(s));
  if (R.swatchFor !== key) { R.swatchFor = key;
    const hd = s.x.head, H = s.canvas.height / s.canvas.width, sh = hd ? Math.min(1, 1 / H, hd.ry * 2.6) : 0, sw = sh * H, face = hd ? { x: Math.min(1 - sw, Math.max(0, hd.x - sw / 2)), y: Math.min(1 - sh, Math.max(0, hd.y - sh * .5)), w: sw, h: sh } : k;   // 小图看脸，差别才看得清
    $('looks').replaceChildren(...[...s.picks.map(q => q.id), NONE].map((id, n) => { const b = document.createElement('button'), h = document.createElement('span'), t = document.createElement('canvas'), g = grader.draw(id === NONE ? null : id, id === NONE ? 0 : byId(id).strength, face, 200); t.width = g.width; t.height = g.height; t.getContext('2d').drawImage(g, 0, 0); h.append(t); if (!n) { const e = document.createElement('em'); e.textContent = '推荐'; h.append(e); } b.type = 'button'; b.dataset.id = id; b.append(h, id === NONE ? '无滤镜' : byId(id).name);
      b.onclick = () => { if (s.look === id) R.tune = !R.tune; else { R.tune = false; s.look = id; s.strength = id === NONE ? 1 : byId(id).strength; } paint(); }; return b; })); }
  [...$('looks').children].forEach(b => b.setAttribute('aria-pressed', b.dataset.id === s.look)); caption2(); render();
}
// 说明：为什么这么裁、看到什么问题修了什么、为什么用这个滤镜。每条都来自这张照片量出来的数
function story(s, p) {
  const li = (a, b) => { const e = document.createElement('li'); e.append(a); if (b) { const i = document.createElement('i'); i.textContent = b; e.append(i); } return e; }, part = (title, name, items) => { const d = document.createElement('section'), h = document.createElement('h3'), n = document.createElement('small'), u = document.createElement('ul'); n.textContent = name; h.append(title, n); u.append(...items); d.append(h, u); return d; };
  const crop = s.cut === 'full' ? ['保留完整画面，没有裁切'] : [...p.why], look = s.look === NONE ? null : byId(s.look), rec = s.look === s.picks[0].id; if (s.trims?.[s.cut]) crop.unshift('按你自己拖的框裁'); if (s.fixed) crop.push(`拍的时候歪了 ${s.fixed.toFixed(0)}°，已经转正`);
  const care = kit.on ? s.care.notes.slice(0, 5).map(n => li(n.see, n.do)) : [li('修图已关')]; if (!care.length) care.push(li('底子很好，没有明显要修的地方'));
  $('story').replaceChildren(part('构图', s.cut === 'full' ? '不裁' : p.name, crop.map(t => li(t))), part('修图', kit.on ? s.care.name : '已关', [...(kit.on ? [li(s.care.goal)] : []), ...care]), part('滤镜', look ? look.name : '无', [li(look ? (rec ? s.picks[0].why : look.note) : '保留修图后的颜色')]));
  $('brief').textContent = [s.cut === 'full' ? '整幅' : sizeOf(p), kit.on ? s.care.name : '修图已关', look ? look.name : '无滤镜'].join(' · ');
}
// 每种裁法画成它真实的形状。点一下换，再点一下还原你拖过的
function shapes(s, items) {
  const W = s.canvas.width, H = s.canvas.height; $('crops').replaceChildren(...items.map(([id, name, k]) => { const b = document.createElement('button'), i = document.createElement('i'), w = k.w * W, h = k.h * H, z = 38 / Math.max(w, h); b.type = 'button'; b.dataset.id = id; i.style.setProperty('--w', `${Math.round(w * z)}px`); i.style.setProperty('--h', `${Math.round(h * z)}px`); const q = /\d+:\d+$/.exec(name)?.[0], n = document.createElement('small'); n.textContent = !q ? '不裁' : s.trims?.[id] ? '你调的' : /整幅/.test(name) ? '整幅' : name.replace(q, '').trim(); b.append(i, q ?? name, n); b.setAttribute('aria-pressed', id === s.cut); b.onclick = () => { if (s.cut === id) delete s.trims?.[id]; s.cut = id; paint(); }; return b; }));
}
const caption2 = text => { const n = R?.shots[R.i].note ?? ''; $('tag').textContent = text ?? (tab === 'crops' ? '拖动可以自己调' : /闭眼|糊/.test(n) ? `${n}，再拍一张更稳` : '按住看原片'); };

// 成片提前编码好。iPhone 的分享面板必须紧跟点击弹出，等编码完再弹会被拦
let no = 0, timer;
const onto = g => { const v = $('result'); v.width = g.width; v.height = g.height; v.getContext('2d').drawImage(g, 0, 0); fit(); };
function fit() { const v = $('result'), p = $('photo'), k = Math.min(p.clientWidth / v.width, p.clientHeight / v.height); if (!(k > 0)) return; $('mat').style.width = `${v.width * k}px`; $('mat').style.height = `${v.height * k}px`; }
new ResizeObserver(fit).observe($('photo'));
const stamp = s => JSON.stringify([s.cut, s.trims?.[s.cut], s.look, s.strength, amounts(s)]);   // 成片长什么样由这些定，没变就不用重新编码
function render(raw = false) {
  const s = R.shots[R.i], k = cropOf(s), look = raw || s.look === NONE ? null : s.look, whole = tab === 'crops' && !raw; onto(grader.draw(look, s.strength, whole ? FULL : k, 1600, raw)); $('trim').hidden = !whole; if (whole) frameUI(k); if (raw) return;
  const me = ++no, now = stamp(s); clearTimeout(timer); if (s.blob && s.made === now) { keepUI(); return; } s.blob = null; s.saved = false; keepUI();
  timer = setTimeout(() => grader.draw(look, s.strength, k).toBlob(b => { if (me === no && R?.shots[R.i] === s) { s.blob = b; s.made = now; keepUI(); } }, 'image/jpeg', .95), 200);
}
const waiting = () => R.shots.filter(v => v.blob && !v.saved);   // 修好了还没存的
function keepUI() { const s = R.shots[R.i], n = waiting().length; $('keep').disabled = !s.blob; $('keep').textContent = s.saved ? '已存，再存一次' : '存到相册'; $('keepAll').hidden = n < 2; $('keepAll').textContent = `${n} 张一起存`; }
// ---------- 自己拖着裁 ----------
const frameUI = k => { const t = $('trim').style; t.left = `${k.x * 100}%`; t.top = `${k.y * 100}%`; t.width = `${k.w * 100}%`; t.height = `${k.h * 100}%`; };
let grip = null;
$('trim').onpointerdown = e => { if (grip) return; e.stopPropagation(); $('trim').setPointerCapture(e.pointerId); const c = e.target.dataset.c?.split(' ').map(Number); grip = { id: e.pointerId, c, x: e.clientX, y: e.clientY, k: cropOf(R.shots[R.i]), now: null }; };
$('trim').onpointermove = e => { if (!grip || e.pointerId !== grip.id) return; const m = $('mat'); grip.now = drag(grip.k, grip.c, (e.clientX - grip.x) / m.clientWidth, (e.clientY - grip.y) / m.clientHeight); frameUI(grip.now); };
for (const n of ['pointerup', 'pointercancel']) $('trim').addEventListener(n, e => { if (!grip || e.pointerId !== grip.id) return; const k = grip.now; grip = null; if (!k || !R) return; const s = R.shots[R.i]; (s.trims ??= {})[s.cut] = k; paint(); });
let held = false;
$('photo').onpointerdown = e => { if (e.target.closest('#thumbs,#hint') || tab === 'crops' || !R?.shots[R.i].plan || !$('busy').hidden) return; held = true; $('before').hidden = true; onto(grader.draw(null, 0, cropOf(R.shots[R.i]), 1600, true)); caption2('这是原片'); };
for (const e of ['pointerup', 'pointercancel', 'pointerleave']) $('photo').addEventListener(e, () => { if (!held || !R) return; held = false; caption2(); render(); });
let pend = 0;
$('strength').oninput = e => { const s = R.shots[R.i], v = e.target.value / 100; $('slideVal').textContent = e.target.value; if (tab === 'looks') s.strength = v; else { nudge(s, fix, v); } cancelAnimationFrame(pend); pend = requestAnimationFrame(() => { grader.retouch(amounts(s)); render(); }); };
$('strength').onchange = () => { if (tab === 'fixes') saveKit(); paint(); };

const nameOf = (s, n = 0) => { const d = new Date(Date.now() + n * 1000), p = v => String(v).padStart(2, '0'); return `${s.kind ? KINDS[s.kind.id].name : s.env ? '人景' : '人像'}_${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.jpg`; };
const LEARNT = 'portrait-camera.saved.v1';
// 存照片。iPhone 不许网页直接写相册，要在系统弹出的面板里点一下“存储图像”；安卓直接存进去
async function keep(list) {
  if (!list.length) return; const r = R, files = list.map((s, n) => new File([s.blob], nameOf(s, n), { type: 'image/jpeg' })), tip = os.ios && store.get(LEARNT, 0) < 3; if (tip) { $('hint').textContent = `在下面弹出的面板里点“存储${files.length > 1 ? ` ${files.length} 张` : ''}图像”，就进相册了。没看到就往上翻一翻`; $('hint').hidden = false; }
  const how = await saveFile(files); if (R !== r) return; $('hint').hidden = true; if (!how) return;
  if (how === 'hand') { byHand(list[0]); return; } if (tip) store.set(LEARNT, store.get(LEARNT, 0) + 1);
  for (const s of list) { s.saved = true; if (s.look !== NONE && !s.counted) { s.counted = true; const h = habits(), t = s.kind ? (h.scene ??= {}) : h; t[s.look] = (t[s.look] ?? 0) + 1; store.set(HABIT, h); } } keepUI();
  if (how === 'share') caption2('已交给手机保存'); else { const b = document.createElement('button'); b.type = 'button'; b.textContent = '没找到？'; b.onclick = () => byHand(list[0]); $('tag').replaceChildren(os.android ? '已存进相册' : '已下载', b); }
}
async function byHand(s) { $('keptSay').textContent = os.ios ? '长按下面这张图，选“存储到照片”。' : '到相册的“下载”相簿里找。没有的话，长按下面这张图，选“保存图片”。'; $('keptPic').src = await dataUrl(s.blob); $('kept').showModal(); }
$('keep').onclick = () => { const s = R?.shots[R.i]; if (s?.blob) keep([s]); };
$('keepAll').onclick = () => { if (R) keep(waiting()); };
const back = () => { no++; clearTimeout(timer); S.visit++; R = null; show('camera'); };
$('again').onclick = () => (history.state?.at === 'review' ? history.back() : back());
// 安卓和 iPhone 的返回手势：看照片时退回取景，不要把网页关掉
addEventListener('popstate', () => { if ($('kept').open) $('kept').close(); if ($('sheet').open) $('sheet').close(); if (S.view === 'review') back(); else if (S.view === 'camera') history.pushState({ at: 'camera' }, ''); });
$('kept').onclose = () => $('keptPic').removeAttribute('src');
$('share').hidden = !navigator.canShare; $('share').onclick = () => { const b = R?.shots[R.i].blob; if (b) navigator.share({ files: [new File([b], 'photo.jpg', { type: 'image/jpeg' })] }).catch(() => {}); };

// ---------- 控件 ----------
const save = () => store.set(PREF, set), voiceUI = text => { $('voice').setAttribute('aria-pressed', set.voice); $('voice').lastElementChild.textContent = text ?? (set.voice ? '语音开' : '语音关'); };
$('voice').onclick = () => { set.voice = !set.voice; voice.setOn(set.voice); if (set.voice) voice.unlock(); save(); voiceUI(); }; voiceUI();
$('gear').onclick = () => $('sheet').showModal(); $('test').onclick = () => { set.voice = true; voice.setOn(true); voice.unlock(); save(); voiceUI(); }; $('forget').onclick = () => { store.set(HABIT, {}); store.set(FIX, {}); kit.on = true; kit.add = {}; };
for (const id of ['pose', 'showPerf']) { $(id).checked = set[id]; $(id).onchange = () => { set[id] = $(id).checked; $('perf').hidden = !set.showPerf; save(); restart(); }; } $('perf').hidden = !set.showPerf;
// 双指放大：离得远、又走不过去的时候用。构图照样在放大后的画面上做。点一下倍数回到 1 倍
let pinch = null; const span = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY), zoomUI = v => { $('zoom').hidden = v < 1.05; $('zoom').textContent = `${v.toFixed(1)} 倍`; };
$('stage').addEventListener('touchstart', e => { if (e.touches.length === 2) { pinch = { d: span(e.touches), z: S.hand, v: S.hand }; e.preventDefault(); } }, { passive: false });
$('stage').addEventListener('touchmove', e => { if (!pinch || e.touches.length !== 2) return; e.preventDefault(); if (S.zoomMax < 1.2) return; pinch.v = Math.min(5, S.zoomMax, Math.max(1, pinch.z * span(e.touches) / pinch.d)); zoomUI(pinch.v); }, { passive: false });
const letGo = () => { if (!pinch) return; const v = pinch.v < 1.1 ? 1 : pinch.v; pinch = null; S.pinchAt = performance.now(); zoomUI(v); if (Math.abs(v - S.hand) > .04) handZoom(v); }; for (const e of ['touchend', 'touchcancel']) $('stage').addEventListener(e, letGo);
$('zoom').onclick = () => { zoomUI(1); handZoom(1); };
for (const e of ['gesturestart', 'gesturechange']) document.addEventListener(e, e => e.preventDefault());   // iPhone：别把整个网页放大
// 点哪里，哪里就是主体。双指放大松手时带出来的那一下不算
$('stage').onclick = e => { if (e.target !== overlay || pinch || performance.now() - (S.pinchAt ?? -1e9) < 350) return; const p = toPicture(e); if (p) choose1(p).catch(e => { console.error(e); drop(); }); };
$('unpick').onclick = () => unpick('好，我自己来看');

// 存一份在手机里，断网也能打开。等模型先到位再开始，不拖慢第一眼。有新版本、人又还没打开相机，就直接换上
if (navigator.serviceWorker && location.hostname !== 'localhost') {
  const sw = navigator.serviceWorker, had = !!sw.controller; sw.addEventListener('controllerchange', () => { if (had && S.view === 'start' && !opening) location.reload(); });
  opened.catch(() => {}).then(() => later(6000)).then(() => sw.register('sw.js')).then(() => sw.ready).then(async r => { await calm(); await later(8000); r.active.postMessage('keep'); }).catch(() => {});
}
