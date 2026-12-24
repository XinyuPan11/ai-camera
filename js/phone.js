// 各家手机不一样的地方都放在这里：iPhone（Safari）、vivo、华为（安卓版鸿蒙和纯血鸿蒙）、其他安卓、电脑。
const ua = globalThis.navigator?.userAgent ?? '', touch = (globalThis.navigator?.maxTouchPoints ?? 0) > 1;
export function detect(ua, touch) {
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touch), harmony = !ios && /HarmonyOS|OpenHarmony|ArkWeb/i.test(ua), android = !ios && (harmony || /Android/i.test(ua));
  const app = /VivoBrowser/i.test(ua) ? 'vivo' : /HuaweiBrowser/i.test(ua) || (harmony && /ArkWeb/i.test(ua)) ? 'huawei' : android && /Chrome\//.test(ua) && !/Version\/\d/.test(ua) ? 'chrome' : 'other';
  return { ios, harmony, android, app };
}
export const os = detect(ua, touch);
export const denied = os.ios ? '没有相机权限。点 Safari 地址栏旁边的菜单，进“网站设置”把相机改成允许，再试一次。'
  : { vivo: '没有相机权限。先到手机“设置 → 应用与权限 → 权限管理 → 相机”里允许 vivo 浏览器，再点地址栏旁的网站设置允许相机，然后刷新。', huawei: '没有相机权限。先到手机“设置 → 隐私 → 权限管理 → 相机”里允许浏览器，再刷新这个页面，弹窗时点允许。' }[os.app] ?? '没有相机权限。点地址栏左边的图标，把相机改成允许，再试一次；还不行就到手机设置里允许浏览器用相机。';

// 安卓手机后面有好几个镜头，浏览器有时先给超广角或微距。编号最小的后置镜头是主摄。已经是主摄返回 null
export function mainLens(label, list) {
  const no = s => { const m = /(\d+)\s*,?\s*facing back/i.exec(s ?? ''); return m ? +m[1] : null; }, now = no(label); if (now == null) return null;
  const best = list.filter(d => d.kind === 'videoinput' && no(d.label) != null).sort((a, b) => no(a.label) - no(b.label))[0]; return best && no(best.label) < now ? best.deviceId : null;
}
export async function pickMain(track) { if (!os.android) return null; try { return mainLens(track.label, await navigator.mediaDevices.enumerateDevices()); } catch { return null; } }

// 镜头本来能拍 4:3，有的手机却给网页 9:16 的长条画面：左右少一截，怎么裁都是瘦长的。换几种说法再要，要到了记住，要不到就用原来的
export const FRAMES = [{ width: { ideal: 2880 }, height: { ideal: 2160 } }, { width: { ideal: 4032 }, height: { ideal: 3024 } }, { width: { ideal: 1920 }, height: { ideal: 1440 } }, { aspectRatio: { ideal: 4 / 3 }, width: { ideal: 1920 } }, { width: { ideal: 1440 }, height: { ideal: 1080 } }, { width: { ideal: 1440 }, height: { ideal: 1920 } }, { width: { ideal: 1280 }, height: { ideal: 960 } }];
export const wide = (w, h) => w > 0 && h > 0 && Math.max(w, h) / Math.min(w, h) < 1.42;   // 接近 4:3，算完整画面
// size：现在画面真实的宽高；ask：换一种说法要画面；from：刚才用的是第几种。返回最后用上的是第几种，都不行返回 -1
export async function fullFrame({ size, ask, from = 0, rest = ms => new Promise(r => setTimeout(r, ms)) }) {
  const [w0, h0] = size(), least = Math.min(900, Math.min(w0, h0) * .8), got = () => { const [w, h] = size(); return wide(w, h) && Math.min(w, h) >= least; }; if (!w0 || got()) return from;
  for (let i = 0; i < FRAMES.length; i++) { if (i === from) continue; try { await ask(FRAMES[i]); } catch { continue; } for (let t = 0; t < 6; t++) { await rest(80); if (got()) return i; } }
  try { await ask(FRAMES[from]); } catch {} return -1;
}

// 存照片，可以一次好几张。iPhone 的分享面板里有“存储图像”；安卓的分享面板通常没有，直接下载，系统相册会自动收进去
// 返回 share 交给系统了、download 已经在存、hand 得自己长按图片存、null 你取消了
export async function saveFile(list) {
  const files = [list].flat(); if (os.ios) { if (!navigator.canShare?.({ files })) return 'hand'; try { await navigator.share({ files }); return 'share'; } catch (e) { return e.name === 'AbortError' ? null : 'hand'; } }   // iPhone 上下载只会进“文件”，进不了相册，所以不走下载
  for (const [i, f] of files.entries()) { if (i) await new Promise(r => setTimeout(r, 400)); const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); } return 'download';
}
export const dataUrl = b => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(b); });   // 国产浏览器长按保存时，这种地址最稳
