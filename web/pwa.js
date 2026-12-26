// 安裝到主畫面、離線使用
import { $, toast } from './util.js';
import { GUEST } from './lock.js';
let prompt = null; const subs = new Set(), standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); prompt = e; subs.forEach(f => f()); }); addEventListener('appinstalled', () => { prompt = null; subs.forEach(f => f()); });

// 私人連結：Claude 的電腦版可以把這一頁裝成獨立的 App，有自己的視窗和圖示。別的地方打開時不顯示
async function desk(el) {
  const d = await Promise.resolve(globalThis.claude.use('desktop')).catch(() => null), I = d?.install; if (!I || d.fs) return; const s = await Promise.resolve(I.state()).catch(() => ''), open = s === 'installed' && I.open; if (!el.isConnected || !open && s !== 'available') return;
  el.innerHTML = `<div class="card"><h3>裝成電腦 App</h3><p class="mute">有自己的視窗和圖示，不用開瀏覽器。資料和這一頁相同。</p><p style="margin-top:8px"><button class="main">${open ? '打開 App' : '安裝'}</button></p></div>`;
  $('button', el).onclick = () => Promise.resolve(open ? I.open() : I.request()).then(() => desk(el)).catch(() => toast('這次沒有裝成，請再試一次'));
}
const UA = navigator.userAgent, IOS = /iPhone|iPad|iPod/.test(UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1), INAPP = /Line\/|FBAN|FBAV|Instagram/i.test(UA), step = l => `<ol class="steps">${l.map(x => `<li>${x}</li>`).join('')}</ol>`;
// 能不能放到主畫面：已經裝好的、不是正式網址的都不用說
export const canInstall = () => !GUEST && !globalThis.claude?.use && !standalone() && location.protocol === 'https:' && window.top === window;
// 三種情況三種做法：瀏覽器給得出「安裝」就直接按；iPhone 要自己按分享；在 LINE、Facebook 裡面打開的要先換瀏覽器
const steps = () => INAPP ? `<p class="mute">你是在 LINE 或 Facebook 裡面打開的，這裡沒辦法加到主畫面。請先用 Safari 或 Chrome 打開這個網站。</p>${/Line\//.test(UA) ? '<p style="margin-top:8px"><a class="btn main" href="./?openExternalBrowser=1">用瀏覽器打開</a></p>' : ''}`
  : prompt ? '<p class="mute">按一下就好，不用到商店下載。</p><p style="margin-top:8px"><button type="button" class="main" data-put>安裝</button></p>'
    : IOS ? `${step(['用 <b>Safari</b> 打開這個網站。', '按下方中間的<b>分享</b>（方框加一個向上的箭頭）。', '往下找<b>「加入主畫面」</b>，再按右上角的「加入」。'])}<small>iPhone 會把主畫面和 Safari 的紀錄分開存。已經在 Safari 記過的持股，要用<a href="#set/data">備份與還原</a>搬過去。</small>`
      : step(['按瀏覽器右上角的選單（三個點）。', '選<b>「安裝應用程式」</b>或<b>「加到主畫面」</b>。']);
// done：使用者按「不用了」時呼叫；沒給就不放這個按鈕
export function install(el, done = null) {
  if (globalThis.claude?.use) { desk(el); return () => {}; } if (!canInstall()) return () => {};
  const draw = () => {
    if (standalone()) { el.innerHTML = ''; return; }
    el.innerHTML = `<div class="card"><h3>放到手機主畫面，像 App 一樣開</h3>${steps()}${done ? '<p style="margin-top:8px"><button type="button" class="text" data-no>不用了，不要再提醒</button></p>' : ''}</div>`;
    const b = $('[data-put]', el), no = $('[data-no]', el); if (b) b.onclick = async () => { const p = prompt; prompt = null; await p.prompt(); draw(); }; if (no) no.onclick = () => { el.innerHTML = ''; done(); };
  };
  draw(); subs.add(draw); return () => subs.delete(draw);
}
// 註冊離線功能。sw.js 一律先上網拿最新的，所以不必提示更新
export function register() { if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost') && window.top === window) navigator.serviceWorker.register('sw.js').catch(() => {}); }
