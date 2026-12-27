// 上鎖的網站：鑰匙放在這台裝置，之後直接打開。沒有上鎖的版本（自己電腦、快照）完全不會用到。門口的畫面在 gate.js
import { bitsOf, fits, fromB64, ownSalt, readLock, toB64, toKey, unseal } from './core/lock.js';

const L = readLock(document.querySelector('meta[name="dd-lock"]')?.content); export const LOCKED = !!L;
// 訪客：網址帶 ?tour。看的是另外一份沒上鎖的示意資料，紀錄也和真的分開放（util.js 的 store），不會動到這台原本的持股和停損
export const GUEST = LOCKED && /[?&]tour\b/.test(location.search);
// key 打開看盤資料；own 鎖手機推播的設定，只有輸入過密碼的裝置才有；by 是怎麼進來的：pw 密碼、google 用 Google 登入
let key = null, own = null, by = '';
// 鑰匙存在 IndexedDB，而且設成不能匯出：網頁能用它解密，但讀不出內容，也推不回密碼
const db = (mode, fn) => new Promise((ok, no) => {
  const r = indexedDB.open('dd-lock', 1); r.onupgradeneeded = () => r.result.createObjectStore('k'); r.onerror = () => no(r.error); r.onblocked = () => no(new Error('blocked'));
  r.onsuccess = () => { const d = r.result, t = d.transaction('k', mode), q = fn(t.objectStore('k')); t.oncomplete = () => { d.close(); ok(q?.result); }; t.onerror = t.onabort = () => { d.close(); no(t.error); }; };
}), read = n => db('readonly', s => s.get(n)).catch(() => null);
export const ownKey = () => own, how = () => by;
export const open = async (bytes, name) => JSON.parse(await unseal(key, bytes, name));
// 在這台裝置鎖上：丟掉鑰匙，下次要重新登入或輸入密碼
export const forget = () => { known(false); return db('readwrite', s => { s.clear(); }).catch(() => {}); };
// 記一筆「這台進得來」，下次一打開就先下載首頁的資料（look.js）。只是為了快，不是憑證
function known(on) { try { if (on) localStorage.setItem('dd.in', '1'); else localStorage.removeItem('dd.in'); } catch { /* 不給存就算了 */ } }

// 這台存過的鑰匙還能不能用。回傳 ok 可以、old 換過密碼了、空字串代表沒有
export async function saved() { const k = await read('key'); if (!k) return ''; if (!await fits(k, L)) return 'old'; key = k; own = await read('own') || null; by = await read('by') || 'pw'; known(true); return 'ok'; }
const keep = () => known(true) ?? db('readwrite', s => { s.clear(); s.put(key, 'key'); s.put(by, 'by'); if (own) s.put(own, 'own'); }).catch(() => {});
// 輸入密碼：兩把鑰匙一起算。對了回傳 true
export async function byPassword(pw, remember = true) {
  const [a, b] = await Promise.all([bitsOf(pw, L.salt, L.rounds), ownSalt(L.salt).then(s => bitsOf(pw, s, L.rounds))]), k = await toKey(a); if (!await fits(k, L)) return false;
  key = k; own = await toKey(b); by = 'pw'; if (remember) await keep(); return true;
}
// 用 Google 登入後，從雲端拿到的鑰匙。換過網站密碼、還沒重新放的，會打不開
export async function byGoogle(text) { let k; try { k = await toKey(fromB64(text)); } catch { return false; } if (!await fits(k, L)) return false; key = k; own = null; by = 'google'; await keep(); return true; }
// 用密碼打開，雲端也放好鑰匙了：之後照 Google 登入的規矩走，登出就鎖上。推播那把鑰匙留著
export const linked = () => { by = 'google'; return keep(); };
// 要放上雲端的鑰匙：只有看盤那一把。密碼不對回傳空字串
export async function toShare(pw) { const b = await bitsOf(pw, L.salt, L.rounds); return await fits(await toKey(b), L) ? toB64(b) : ''; }
// 雲端放的那把是不是現在這個密碼的
export const current = async text => { try { return await fits(await toKey(fromB64(text)), L); } catch { return false; } };
