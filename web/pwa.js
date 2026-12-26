// 安裝到主畫面、離線使用
import { $, toast } from './util.js';
let prompt = null; const subs = new Set(), standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); prompt = e; subs.forEach(f => f()); }); addEventListener('appinstalled', () => { prompt = null; subs.forEach(f => f()); });

// 私人連結：Claude 的電腦版可以把這一頁裝成獨立的 App，有自己的視窗和圖示。別的地方打開時不顯示
async function desk(el) {
  const d = await Promise.resolve(globalThis.claude.use('desktop')).catch(() => null), I = d?.install; if (!I || d.fs) return; const s = await Promise.resolve(I.state()).catch(() => ''), open = s === 'installed' && I.open; if (!el.isConnected || !open && s !== 'available') return;
  el.innerHTML = `<div class="card"><h3>裝成電腦 App</h3><p class="mute">有自己的視窗和圖示，不用開瀏覽器。資料和這一頁相同。</p><p style="margin-top:8px"><button class="main">${open ? '打開 App' : '安裝'}</button></p></div>`;
  $('button', el).onclick = () => Promise.resolve(open ? I.open() : I.request()).then(() => desk(el)).catch(() => toast('這次沒有裝成，請再試一次'));
}
export function install(el) {
  if (globalThis.claude?.use) { desk(el); return () => {}; }
  const draw = () => {
    if (standalone()) { el.innerHTML = ''; return; } const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1), web = location.protocol === 'https:' && window.top === window; if (!web) { el.innerHTML = ''; return; }
    el.innerHTML = `<div class="card"><h3>放到手機主畫面，像 App 一樣開</h3>${prompt ? '<p style="margin-top:8px"><button class="main">安裝</button></p>' : `<p class="mute">${ios ? '用 Safari 開這個網頁，按下方的分享鈕，選「加入主畫面」。之後都從主畫面打開：iPhone 會把主畫面和 Safari 的紀錄分開存，在 Safari 記過的持股要用備份與還原搬過去。只留在 Safari 用的話，太久沒打開，紀錄可能會被自動清掉。' : '在瀏覽器選單選「安裝應用程式」或「加到主畫面」。'}</p>`}</div>`;
    const b = $('button', el); if (b) b.onclick = async () => { const p = prompt; prompt = null; await p.prompt(); draw(); };
  };
  draw(); subs.add(draw); return () => subs.delete(draw);
}
// 註冊離線功能。sw.js 一律先上網拿最新的，所以不必提示更新
export function register() { if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost') && window.top === window) navigator.serviceWorker.register('sw.js').catch(() => {}); }
