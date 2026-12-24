// 语音用预先录好的音频，通过 <audio> 播放。
// iPhone 开着静音时，网页自带的朗读会没有声音，<audio> 不受影响。
let clips = {}, el, onend = null;
export let on = true;
export const speaking = () => !!onend;
export const setOn = v => { on = v; if (!v) stop(); };
export async function load(ids) {
  await Promise.all(ids.map(async id => { try { const r = await fetch(new URL(`../audio/${id}.mp3`, import.meta.url)); if (r.ok) clips[id] = URL.createObjectURL(await r.blob()); } catch {} }));
}
// 必须在点击里直接调用，iPhone 才允许之后自动播放。返回能不能出声
export async function unlock() {
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
  if (!el) { el = new Audio(); el.setAttribute('playsinline', ''); el.onended = el.onerror = () => { onend = null; }; }
  if (!on) { el.muted = true; }
  el.src = clips.hello ?? new URL('../audio/hello.mp3', import.meta.url).href; onend = true;
  try { await el.play(); return true; } catch (e) { if (e.name === 'AbortError') return true; console.warn('语音没放出来', e); onend = null; return false; } finally { el.muted = false; }
}
let guard;
export function say(id) {
  if (!on || !el || !clips[id]) return;
  el.pause(); el.src = clips[id]; onend = true;
  clearTimeout(guard); guard = setTimeout(() => { onend = null; }, 5000);   // 万一没有结束回调，不至于卡住流程
  el.play().catch(e => { console.warn(e); onend = null; });
}
export function stop() { el?.pause(); onend = null; }
