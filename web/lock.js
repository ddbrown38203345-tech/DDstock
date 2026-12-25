// 上鎖的網站：輸入一次密碼，金鑰留在這台裝置，之後直接打開。沒有上鎖的版本（自己電腦、快照）完全不會用到
import { fits, keyOf, readLock, unseal } from './core/lock.js';

const L = readLock(document.querySelector('meta[name="dd-lock"]')?.content); export const LOCKED = !!L;
let key = null;
// 金鑰存在 IndexedDB，而且設成不能匯出：網頁能用它解密，但讀不出內容，也推不回密碼
const db = (mode, fn) => new Promise((ok, no) => {
  const r = indexedDB.open('dd-lock', 1); r.onupgradeneeded = () => r.result.createObjectStore('k'); r.onerror = () => no(r.error); r.onblocked = () => no(new Error('blocked'));
  r.onsuccess = () => { const d = r.result, t = d.transaction('k', mode), q = fn(t.objectStore('k')); t.oncomplete = () => { d.close(); ok(q.result); }; t.onerror = t.onabort = () => { d.close(); no(t.error); }; };
});
// 手機推播的設定也用同一把金鑰加密（push.js）
export const siteKey = () => key;
export const open = async (bytes, name) => JSON.parse(await unseal(key, bytes, name));
// 在這台裝置鎖上：丟掉金鑰，下次要重新輸入密碼
export const forget = () => db('readwrite', s => s.delete('key')).catch(() => {});

// 還沒打開就先停在輸入密碼的畫面，打開之後才繼續
export async function gate(view) {
  if (!L) return; if (!globalThis.crypto?.subtle || !globalThis.DecompressionStream) { view.innerHTML = '<div class="card gate"><h1>瀏覽器太舊</h1><p>這個網站的資料是加密的，需要比較新的瀏覽器才能打開。請更新 Chrome、Edge、Safari 或 Firefox。</p></div>'; return new Promise(() => {}); }
  const old = await db('readonly', s => s.get('key')).catch(() => null); if (old && await fits(old, L)) { key = old; return; }
  document.body.classList.add('locked');
  view.innerHTML = `<form class="card gate"><h1>輸入密碼</h1><p>${old ? '密碼換過了，請輸入新的密碼。' : '這個網站只給你自己看，資料是加密的。'}</p>
    <input type="text" name="username" autocomplete="username" value="DDstock" hidden><label>密碼<input id="pw" type="password" name="password" autocomplete="current-password" required></label>
    <label class="ck"><input id="keep" type="checkbox" checked>在這台裝置記住，下次直接打開</label><button class="main">打開</button><p class="serious" role="alert"></p>
    <small>就是你在 GitHub 設定的 SITE_PASSWORD。忘記的話，換一組新的、再更新一次資料就好。你記錄的持股和策略不會因此消失。</small></form>`;
  const f = view.querySelector('form'), pw = f.querySelector('#pw'), b = f.querySelector('button'), say = f.querySelector('[role=alert]'); pw.focus();
  await new Promise(done => { f.onsubmit = async e => {
    e.preventDefault(); if (b.disabled) return; b.disabled = true; b.textContent = '開啟中…'; say.textContent = '';
    const k = await keyOf(pw.value, L.salt, L.rounds); if (await fits(k, L)) { key = k; if (f.querySelector('#keep').checked) await db('readwrite', s => s.put(k, 'key')).catch(() => {}); done(); } else { say.textContent = '密碼不對，請再試一次。'; pw.select(); }
    b.disabled = false; b.textContent = '打開';
  }; });
  document.body.classList.remove('locked'); view.innerHTML = '<p class="loading">讀取資料中…</p>';
}
