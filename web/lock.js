// 上鎖的網站：鑰匙放在這台裝置，之後直接打開。沒有上鎖的版本（自己電腦、快照）完全不會用到。門口的畫面在 gate.js
import { bitsOf, fits, fromB64, inEntry, inLink, ownSalt, readLock, seal, toB64, toKey, unseal, unwrap } from './core/lock.js';
export { inEntry, inLink };
export { isLink, linkOf } from './core/lock.js';

const L = readLock(document.querySelector('meta[name="dd-lock"]')?.content); export const LOCKED = !!L;
const E = document.querySelector('meta[name="dd-entry"]')?.content || ''; export const ENTRY = !!E; // 有沒有設「我的入口」
// 訪客：網址帶 ?tour。不用帳號，操作和登入的人一樣，但記的東西不存（util.js 的 store），也不會動到這台原本的持股和停損
// 這台有鑰匙的（登入過、登出過、從「我的入口」打開過）看真實行情；沒有鑰匙的，只能看另外一份沒上鎖的示意資料（SAMPLE）
export const GUEST = LOCKED && /[?&]tour\b/.test(location.search); export let SAMPLE = GUEST;
// key 打開看盤資料；own 鎖手機推播的設定，只有輸入過密碼的裝置才有；by 是怎麼進來的：pw 密碼、link 專用連結、google 用 Google 登入
// raw 是打開看盤資料那把鑰匙的文字，做專用連結、把別的 Gmail 加進來時要用
let key = null, own = null, by = '', raw = '';
// 鑰匙存在 IndexedDB，設成不能匯出：網頁能用它解密，但讀不出內容。看盤資料那把另外留一份文字（raw），專用連結要用；兩把都推不回密碼
const db = (mode, fn) => new Promise((ok, no) => {
  const r = indexedDB.open('dd-lock', 1); r.onupgradeneeded = () => r.result.createObjectStore('k'); r.onerror = () => no(r.error); r.onblocked = () => no(new Error('blocked'));
  r.onsuccess = () => { const d = r.result, t = d.transaction('k', mode), q = fn(t.objectStore('k')); t.oncomplete = () => { d.close(); ok(q?.result); }; t.onerror = t.onabort = () => { d.close(); no(t.error); }; };
}), read = n => db('readonly', s => s.get(n)).catch(() => null);
export const ownKey = () => own, how = () => by, rawKey = () => raw;
export const open = async (bytes, name) => JSON.parse(await unseal(key, bytes, name));
// 用同一把鑰匙上鎖，之後用 open 打開
export const shut = (v, name) => seal(key, JSON.stringify(v), name);
// 在這台裝置鎖上：丟掉鑰匙，下次要重新登入或輸入密碼
export const forget = () => { known(''); by = raw = ''; return db('readwrite', s => { s.clear(); }).catch(() => {}); };
// 登出：門口關上，但記得這台是自己的。下一個登入的 Gmail 按「我是DD的好朋友」就加進來，不用再確認。借來的裝置要用 forget
export const leave = () => { known('0'); key = own = null; by = raw = ''; return db('readwrite', s => { s.put(1, 'left'); }).catch(() => {}); };
export const spare = async () => await read('left') ? await read('raw') || '' : '';
// 記一筆這台有沒有鑰匙，下次一打開就先下載首頁的資料（look.js）：1 直接進得來、0 門口關著但鑰匙還在（只有訪客會先下載）、空的沒有鑰匙。只是為了快，不是憑證
function known(v) { try { if (v) localStorage.setItem('dd.in', v); else localStorage.removeItem('dd.in'); } catch { /* 不給存就算了 */ } }
// 訪客進門：這台有還能用的鑰匙，就看真實行情。鑰匙只拿來打開資料，不能拿去做連結或加 Gmail。away：登出過或從「我的入口」打開的，可以在這裡鎖上
let away = false; export const canLock = () => !GUEST || away;
export async function visit() { try { const k = await read('key'); if (!k || !await fits(k, L)) return known(''); key = k; SAMPLE = false; away = !!await read('left'); if (away) known('0'); } catch { /* 瀏覽器太舊：看示意資料 */ } }

// 這台存過的鑰匙還能不能用。回傳 ok 可以、left 登出了但還能用、old 換過密碼了、空字串代表沒有
export async function saved() { const k = await read('key'); if (!k) return ''; const good = await fits(k, L); if (await read('left')) { known(good ? '0' : ''); return good ? 'left' : ''; } if (!good) return 'old'; key = k; own = await read('own') || null; by = await read('by') || 'pw'; raw = await read('raw') || ''; known('1'); return 'ok'; }
const keep = () => known('1') ?? db('readwrite', s => { s.clear(); s.put(key, 'key'); s.put(by, 'by'); if (own) s.put(own, 'own'); if (raw) s.put(raw, 'raw'); }).catch(() => {});
// 輸入密碼：兩把鑰匙一起算。對了回傳 true
export async function byPassword(pw, remember = true) {
  const [a, b] = await Promise.all([bitsOf(pw, L.salt, L.rounds), ownSalt(L.salt).then(s => bitsOf(pw, s, L.rounds))]), k = await toKey(a); if (!await fits(k, L)) return false;
  key = k; own = await toKey(b); by = 'pw'; raw = toB64(a); if (remember) await keep(); return true;
}
// 用 Google 登入後，從雲端拿到的鑰匙。換過網站密碼、還沒重新放的，會打不開
export async function byGoogle(text, way = 'google') { let k; try { k = await toKey(fromB64(text)); } catch { return false; } if (!await fits(k, L)) return false; if (by !== 'pw') { by = way; own = null; } key = k; raw = text; await keep(); return true; }
// 專用連結：網址 # 後面就是鑰匙。這一段瀏覽器不會送給任何伺服器。用密碼進來過的裝置，進來方式不變
export const byLink = text => byGoogle(text, 'link');
// 從貼上的文字或網址找出看盤的鑰匙，專用連結和「我的入口」都認。找不到就是空字串
export const linked = async s => inLink(s) || (E && inEntry(s) ? await unwrap(inEntry(s), E) : '');
// 從「我的入口」打開的：先記住這台是自己的，門口照常。之後註冊、登入哪個 Gmail 都直接進來
export async function trust(text) { const way = 'link'; let k; try { k = await toKey(fromB64(text)); } catch { return false; } if (!text || !await fits(k, L)) return false; return db('readwrite', s => { s.clear(); s.put(k, 'key'); s.put(way, 'by'); s.put(text, 'raw'); s.put(1, 'left'); }).then(() => { known('0'); return true; }, () => false); }
// 要放上雲端的鑰匙：只有看盤那一把。密碼不對回傳空字串
export async function toShare(pw) { const b = await bitsOf(pw, L.salt, L.rounds); return await fits(await toKey(b), L) ? toB64(b) : ''; }
// 雲端放的那把是不是現在這個密碼的
export const current = async text => { try { return await fits(await toKey(fromB64(text)), L); } catch { return false; } };
