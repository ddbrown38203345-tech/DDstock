// 安裝到主畫面、離線使用
import { $ } from './util.js';
let prompt = null; const subs = new Set(), standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); prompt = e; subs.forEach(f => f()); }); addEventListener('appinstalled', () => { prompt = null; subs.forEach(f => f()); });

export function install(el) {
  const draw = () => {
    if (standalone()) { el.innerHTML = ''; return; } const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1), web = location.protocol === 'https:' && window.top === window; if (!web) { el.innerHTML = ''; return; }
    el.innerHTML = `<div class="card"><h3>放到手機主畫面，像 App 一樣開</h3>${prompt ? '<p style="margin-top:8px"><button class="main">安裝</button></p>' : `<p class="mute">${ios ? '用 Safari 開這個網頁，按下方的分享鈕，選「加入主畫面」。之後都從主畫面打開：iPhone 會把主畫面和 Safari 的紀錄分開存，在 Safari 記過的持股要用備份與還原搬過去。只留在 Safari 用的話，太久沒打開，紀錄可能會被自動清掉。' : '在瀏覽器選單選「安裝應用程式」或「加到主畫面」。'}</p>`}</div>`;
    const b = $('button', el); if (b) b.onclick = async () => { const p = prompt; prompt = null; await p.prompt(); draw(); };
  };
  draw(); subs.add(draw); return () => subs.delete(draw);
}
// 註冊離線功能。sw.js 一律先上網拿最新的，所以不必提示更新
export function register() { if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost') && window.top === window) navigator.serviceWorker.register('sw.js').catch(() => {}); }
