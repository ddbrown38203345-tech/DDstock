// 雲端同步的合併規則。純函式：同一筆紀錄以較新的為準，不同的紀錄兩邊都留；刪除也算一次修改（x 標記），不會又跑回來。
// 一份資料：{ data: { 鍵: 內容 }, t: { 鍵: 最後修改時間 } }，內容先經過 backup.js 的格式檢查
import { readBackup, canSave, listLimit } from './backup.js';

// 只同步真正屬於使用者的內容；圖表顯示方式、試算草稿這類每台裝置不同的不同步
const LOCAL = /^(?:(?:watch|calc|replay|hi|pos|wl)$|kc\.)/;
export const syncable = k => canSave(k) && !LOCAL.test(k);
// 刪除記號留半年，讓很久沒開的裝置也能跟著刪；之後清掉，免得越積越多
const KEEP = 180 * 864e5;
const byItem = (o, a, b) => { const m = new Map(), old = Date.now() - KEEP; for (const x of [...a, ...b]) { const y = m.get(x.i); if (!y || (x.u || 0) > (y.u || 0)) m.set(x.i, x); } return [...m.values()].filter(x => !x.x || (x.u || 0) > old).sort((p, q) => p.i < q.i ? -1 : p.i > q.i ? 1 : 0); };
// 清單類：和上次同步時的內容（o）比，兩邊各自加了什麼、刪了什麼都套用。第一次同步時 o 是空的，等於兩邊都留。順序照 a
const three = (o, a, b) => { const O = new Set(o), A = new Set(a), B = new Set(b); return [...a.filter(x => !O.has(x) || B.has(x)), ...b.filter(x => !A.has(x) && !O.has(x))]; };
function groups(o, a, b) {
  const ids = (v, n) => [...new Set((v?.g || []).filter(x => x.n === n).flatMap(x => x.ids))], names = v => [...new Set((v?.g || []).map(x => x.n))], all = three(names(o), names(a), names(b)), g = all.map(n => ({ n, ids: three(ids(o, n), ids(a, n), ids(b, n)) }));
  // 一邊刪了整組、另一邊同時加了新的股票：新加的那幾檔要留著
  for (const v of [a, b]) for (const n of names(v)) if (!g.some(x => x.n === n)) { const more = ids(v, n).filter(x => !ids(o, n).includes(x)); if (more.length) g.push({ n, ids: more }); }
  return g.length ? { cur: 0, g } : a;
}
// 畫線：兩邊各自多畫的都留，刪掉的跟著刪；同一條只有一邊改過就用改過的，兩邊都改過用比較新的那份
function inks(o, a, b) { const M = l => new Map((l || []).map(x => [x.id, x])), O = M(o), A = M(a), B = M(b); return three([...O.keys()], [...A.keys()], [...B.keys()]).map(i => !A.has(i) || B.has(i) && O.has(i) && same(A.get(i), O.get(i)) ? B.get(i) : A.get(i)); }
const key = x => `${x.id}|${x.op}|${x.p}`;
// 略過的除權息日：只留最新的 300 筆。太舊的不會再提醒，不值得為它停掉整個同步
const newest = l => l.length > 300 ? [...l].sort((a, b) => String(a).split('|')[1] < String(b).split('|')[1] ? -1 : 1).slice(-300) : l;
const HOW = {
  tx: byItem, notes: byItem, scr: byItem, sim: byItem, wls: groups, skip: (o, a, b) => newest(three(o || [], a, b)),
  al: (o, a, b) => { const m = new Map([...b, ...a].map(x => [key(x), x])); return three((o || []).map(key), a.map(key), b.map(key)).map(k => m.get(k)); },
  memo: (o, a, b) => { const r = { ...a }; for (const [k, v] of Object.entries(b)) if (!r[k] || (v.u || 0) > (r[k].u || 0)) r[k] = v; return r; },
};
// 規則的 a 是「比較新的那一份」，一樣新時用雲端的，每台裝置才會得到一樣的結果
const how = k => HOW[k] || (k.startsWith('ink.') ? inks : null);
// 清單類要記住上次同步時的內容，才分得出是「這邊新加的」還是「那邊刪掉的」
export const based = d => Object.fromEntries(Object.entries(d).filter(([k]) => /^(?:wls|al|skip)$|^ink\./.test(k)));
const sorted = v => Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sorted(v[k])])) : v;
const same = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));

// base：上次同步完成時的清單內容。回傳 { out 合併結果, down 要寫回這台的鍵, up 雲端是否要更新 }
export function merge(local, cloud, base = {}) {
  const out = { data: {}, t: {} }, down = [], L = local.data, C = cloud.data; let up = false;
  for (const k of new Set([...Object.keys(L), ...Object.keys(C)])) {
    if (!syncable(k)) continue; const a = L[k], b = C[k], ta = local.t?.[k] || 0, tb = cloud.t?.[k] || 0;
    const v = a === undefined ? b : b === undefined ? a : how(k) ? how(k)(base[k], ...(ta > tb ? [a, b] : [b, a])) : ta > tb ? a : b;
    out.data[k] = v; out.t[k] = Math.max(ta, tb); if (a === undefined || !same(a, v)) down.push(k); if (b === undefined || !same(b, v)) up = true;
  }
  // 先去重再檢查，兩邊都沒有寫入前就停下。不能截掉舊提醒或把多出來的群組塞進第一組。
  const limit = listLimit(out.data);
  if (limit) throw new Error(`${limit}。合併會超過上限，已暫停同步。請先在原裝置整理清單再試。`);
  return { out, down, up };
}
// 雲端存的文字 ⇄ 資料。讀回來一樣要經過格式檢查
export const encode = s => JSON.stringify({ app: 'ddstock', v: 1, at: new Date().toISOString(), data: s.data, t: s.t });
export function decode(text, { strict = false } = {}) {
  if (!text) return { data: {}, t: {} }; const r = readBackup(text); if (!r.ok) throw new Error(r.limit ? `${r.limit}。資料已超過上限，暫停同步，請先整理清單。` : '雲端的資料格式不對，為了安全先不同步');
  if (strict && r.incomplete) throw new Error('有無法讀取的紀錄，已暫停同步。請保留原始備份並核對資料格式。');
  const t = JSON.parse(text).t || {}, data = Object.fromEntries(Object.entries(r.data).filter(([k]) => syncable(k))); if (data.wls) data.wls.cur = 0;
  return { data, t: Object.fromEntries(Object.entries(t).filter(([k, v]) => syncable(k) && Number.isFinite(+v)).map(([k, v]) => [k, Math.min(+v, Date.now() + 6e4)])) };
}
// 兩邊各自記過的同一筆（日期、股票、種類、股數、價格、費稅和備註都一樣，只有編號不同）。回傳這台多出來的那幾筆的編號；同一天真的買兩筆一樣的，要兩邊都有兩筆才算
export function twins(a = [], b = []) {
  const k = t => JSON.stringify([t.t, t.id, t.d, +t.q, +t.p, t.fee || 0, t.tax || 0, t.n || '']), A = a.filter(t => !t.x), B = b.filter(t => !t.x), ia = new Set(a.map(t => t.i)), ib = new Set(b.map(t => t.i)), left = new Map(), out = []; for (const t of B) if (!ia.has(t.i)) left.set(k(t), (left.get(k(t)) || 0) + 1);
  for (const t of A) { const n = ib.has(t.i) ? 0 : left.get(k(t)) || 0; if (n) { out.push(t.i); left.set(k(t), n - 1); } } return out;
}
export const count = d => ({ tx: (d.tx || []).filter(x => !x.x).length, notes: (d.notes || []).filter(x => !x.x).length, scr: (d.scr || []).filter(x => !x.x).length, watch: new Set((d.wls?.g || []).flatMap(g => g.ids)).size, al: (d.al || []).length, memo: Object.values(d.memo || {}).filter(m => m.stop || m.target || m.why || m.s).length, sim: (d.sim || []).filter(x => !x.x).length });
