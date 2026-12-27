// 手機推播的設定怎麼從手機送到 GitHub：用網站密碼的金鑰加密，寄放在 ntfy，下一次自動執行時取回。
// 瀏覽器和 scripts/notify.mjs 共用。主題名稱由金鑰算出來，知道密碼的人才算得出，所以不用另外設定
import { seal, unseal, toB64, fromB64 } from './lock.js';
import { clean } from './alarm.js';
import { ID } from './backup.js';

// 通知前面寫是哪個帳號。通知會經過 ntfy 的伺服器，所以只露頭尾，不寫整個信箱
export function nick(mail) { const n = String(mail || '').split('@')[0]; return n.length > 5 ? `${n.slice(0, 2)}…${n.slice(-2)}` : n.length > 1 ? `${n[0]}…` : ''; }
const enc = new TextEncoder(), SPOT = enc.encode('ddstock-ntfy'), day = v => /^\d{4}-\d{2}-\d{2}$/.test(v || '');
export async function topicOf(key) {
  const c = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: SPOT }, key, enc.encode('topic')), h = new Uint8Array(await crypto.subtle.digest('SHA-256', c));
  return 'dd-' + [...h.slice(0, 20)].map(v => 'abcdefghijklmnopqrstuvwxyz234567'[v & 31]).join('');
}
// 設定放在另一個主題，手機不用訂閱，才不會一直跳看不懂的內容
export const box = topic => topic + '-x';

// 設定的內容：u 修改時間、on 開關、al 提醒、st 停損、w 想優先補歷史的股票（自選和持股）。不認得的一律丟掉
export function tidy(o) {
  const arr = (v, n) => Array.isArray(v) ? v.slice(0, n) : [];
  return { u: Number.isFinite(+o?.u) ? +o.u : 0, on: o?.on !== false && o?.on !== 0, al: arr(o?.al, 200).map(a => clean(a, ID, day)).filter(Boolean), st: arr(o?.st, 200).filter(s => ID.test(s?.id || '') && +s.p > 0).map(s => ({ id: s.id, p: +s.p, at: day(s.at) ? s.at : '' })), w: [...new Set(arr(o?.w, 300).map(String).filter(x => ID.test(x)))] };
}
// ntfy 一則最多 4096 個字，太長就先少放幾檔「優先補歷史」的，提醒和停損一定要留
export const MAX = 4000;
export async function pack(key, o) {
  for (const k of [300, 80, 0]) { const t = toB64(await seal(key, JSON.stringify(o.w ? { ...o, w: o.w.slice(0, k) } : o), 'push')); if (t.length <= MAX) return t; } throw new Error('提醒和停損太多了，請先刪掉一些');
}
// 解不開的（別人亂丟的、換密碼以前的）回傳 null
export async function unpack(key, text) { try { return JSON.parse(await unseal(key, fromB64(text), 'push')); } catch { return null; } }
// 讀 ntfy 的信箱：一行一則。回傳 { cfg 最新的設定與原文, ack GitHub 最後收到的是哪一份 }
export async function readBox(key, text) {
  let cfg = null, ack = null;
  for (const l of String(text).split('\n')) {
    let m; try { m = JSON.parse(l); } catch { continue; } if (m?.event !== 'message' || typeof m.message !== 'string') continue; const o = await unpack(key, m.message); if (!o) continue;
    if (o.ack) { if (!ack || o.at > ack.at) ack = { u: +o.ack, at: +o.at }; } else if (+o.u > 0 && (!cfg || o.u > cfg.u)) cfg = { u: +o.u, text: m.message, data: tidy(o) };
  }
  return { cfg, ack };
}
