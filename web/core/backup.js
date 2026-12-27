// 備份與還原：只收認得的欄位，並逐項檢查格式，避免壞掉或惡意的備份檔弄壞畫面。
import { cleanConds } from './screen.js';
import { clean as cleanAlarm, isLine } from './alarm.js';
import { MOST, tidy as tidyInk } from './ink.js';
export const ID = /^[\w.^=-]{1,12}$/;
const num = v => Number.isFinite(+v) && +v > 0, str = (v, n) => String(v ?? '').slice(0, n), isObj = v => v && typeof v === 'object' && !Array.isArray(v), day = v => /^\d{4}-\d{2}-\d{2}$/.test(v || '');
const flat = (v, depth = 0) => typeof v === 'number' ? (Number.isFinite(v) ? v : 0) : typeof v === 'boolean' ? v : typeof v === 'string' ? (/^[\w.\- ]{0,40}$/.test(v) ? v : '') : Array.isArray(v) && depth < 2 ? v.slice(0, 60).map(x => flat(x, depth + 1)) : isObj(v) && depth < 2 ? Object.fromEntries(Object.entries(v).slice(0, 40).filter(([k]) => /^[\w.]{1,20}$/.test(k)).map(([k, x]) => [k, flat(x, depth + 1)])) : null;
const inkDay = d => typeof d === 'string' && day(d) && Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d;
const point = p => {
  if (!isObj(p) || !inkDay(p.d) || !num(p.p) || 'at' in p && !inkDay(p.at)) return null;
  return { d: p.d, p: +p.p, ...(p.at ? { at: p.at } : {}) };
};
const ink = a => Array.isArray(a) ? a.slice(0, MOST).map(s => tidyInk(s, point, str(s?.id, 20).replace(/\W/g, '') || 'x')).filter(Boolean) : [];
// 舊清單也可能用數字存代號。先檢查型別，避免把空值或陣列轉成看似有效的代號。
const stockCode = x => (typeof x === 'string' || Number.isSafeInteger(x) && x > 0) && ID.test(x);
const ids = a => Array.isArray(a) ? [...new Set(a.filter(stockCode).map(String))] : [];
const wholeList = a => Array.isArray(a) && a.every(stockCode);
function brokenWatch({ wls, wl }) {
  if (wls != null && !Array.isArray(wls.g)) return true;
  // 有新群組才以新版為準。重複加入同一檔會合併，不算缺漏。
  return wls?.g.length ? wls.g.some(g => !wholeList(g?.ids)) : wl != null && !wholeList(wl);
}
export const MAX_GROUPS = 12, MAX_STOCKS = 300, MAX_ALARMS = 100;
// 新增、還原和同步要用同一個上限。舊裝置已經超額時，仍准許逐步移出、調整順序。
export const caps = {
  tx: [5000, '買賣與股利紀錄'], pos: [200, '舊版持股'], notes: [1000, '筆記與策略'],
  sim: [2000, '模擬單'], scr: [60, '選股條件'], skip: [300, '略過的股利'],
};
export function listLimit(data, old) {
  const { wls, wl, al, memo } = data;
  // 格式檢查會裁切過長的清單。先檢查整份備份，不能只保留賣出卻漏了最早的買進。
  for (const [k, [max, name]] of Object.entries(caps)) {
    if (Array.isArray(data[k]) && data[k].length > max) return `${name}最多 ${max} 筆`;
  }
  if (isObj(memo) && Object.keys(memo).length > 1000) return '持股計畫最多 1000 檔';
  if (Object.entries(data).some(([k, v]) => /^ink\.[\w.^=-]{1,14}$/.test(k) && Array.isArray(v) && v.length > MOST)) return `每檔最多 ${MOST} 條畫線`;
  if (Array.isArray(al) && al.length > MAX_ALARMS) return `提醒最多 ${MAX_ALARMS} 個`;
  const groups = Array.isArray(wls?.g) && wls.g.length ? wls.g : [{ ids: wl }];
  if (groups.length > MAX_GROUPS && (!old || groups.length > old.g.length)) return `自選最多 ${MAX_GROUPS} 個群組`;
  for (const g of groups) {
    if (!Array.isArray(g?.ids) || g.ids.length <= MAX_STOCKS) continue;
    // 舊清單改名時，原群組名稱不同，但內容和順序都還一樣。
    const before = old?.g.find(x => x.n === g.n)?.ids || old?.g.find(x => JSON.stringify(x.ids) === JSON.stringify(g.ids))?.ids;
    if (!before || g.ids.length > before.length || g.ids.some(id => !before.includes(id))) return `每個自選群組最多 ${MAX_STOCKS} 檔`;
  }
  return '';
}

const pos0 = v => Number.isFinite(+v) && +v >= 0, uid = /^[a-z0-9]{4,24}$/, stamp = v => Number.isFinite(+v) ? Math.max(0, Math.floor(+v)) : 0, dead = o => o?.x ? { x: 1 } : {}, text = (v, n) => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f]/g, '').slice(0, n), arr = (v, max, f) => Array.isArray(v) ? v.slice(-max).map(f).filter(Boolean) : null;
const within = (v, spec) => isObj(v) ? Object.fromEntries(Object.entries(spec).filter(([k, [a, b]]) => +v[k] >= a && +v[k] <= b).map(([k]) => [k, +v[k]])) : null;

// 舊檔的數量和價格可能是十進位字串，不能把 null、空白或陣列轉成有效金額。
const amount = (v, zero = false) => (typeof v === 'number' || typeof v === 'string' && /^\+?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(v.trim()))
  && Number.isFinite(+v) && (zero ? +v >= 0 : +v > 0);
function trade(t) {
  if (!(typeof t?.i === 'string' || Number.isSafeInteger(t?.i)) || !uid.test(t.i)) return null;
  if (!['buy', 'sell', 'div', 'stk', 'split'].includes(t.t) || !ID.test(t.id || '') || !day(t.d)) return null;
  const noPrice = t.t === 'stk' || t.t === 'split', p = noPrice && t.p == null ? 0 : t.p;
  if (!amount(t.q) || !amount(p, noPrice) || !Number.isFinite(t.q * p)) return null;
  return { i: t.i, t: t.t, id: t.id, d: t.d, q: +t.q, p: +p, fee: pos0(t.fee) ? +t.fee : 0, tax: pos0(t.tax) ? +t.tax : 0, n: text(t.n, 100), u: stamp(t.u), ...dead(t) };
}

const RULES = {
  tx: v => arr(v, caps.tx[0], trade),
  memo: v => isObj(v) ? Object.fromEntries(Object.entries(v).filter(([k, m]) => ID.test(k) && isObj(m)).slice(0, 1000).map(([k, m]) => [k, { stop: num(m.stop) ? +m.stop : null, target: num(m.target) ? +m.target : null, s: uid.test(m.s || '') ? m.s : '', why: text(m.why, 2000), u: stamp(m.u), ...(Array.isArray(m.old) && m.old.length ? { old: m.old.slice(-10).filter(o => isObj(o) && uid.test(o.i || '') && day(o.d)).map(o => ({ i: o.i, d: o.d, stop: num(o.stop) ? +o.stop : null, target: num(o.target) ? +o.target : null, s: uid.test(o.s || '') ? o.s : '', why: text(o.why, 2000) })) } : {}) }])) : null,
  notes: v => arr(v, caps.notes[0], o => uid.test(o?.i || '') && ['plan', 'note'].includes(o.k) && day(o.d) ? { i: o.i, k: o.k, t: text(o.t, 40), b: text(o.b, 5000), d: o.d, id: ID.test(o.id || '') ? o.id : '', u: stamp(o.u), ...dead(o) } : null),
  rules: v => within(v, { risk: [0.25, 5], one: [5, 100], group: [10, 100], stop: [2, 30], all: [1, 30], back: [20, 90] }), fee: v => within(v, { rate: [0, 1], off: [0.01, 1], min: [0, 100], us: [0, 5] }),
  skip: v => Array.isArray(v) ? v.map(String).filter(x => /^[\w.^=-]{1,12}\|\d{4}-\d{2}-\d{2}$/.test(x)).slice(-caps.skip[0]) : null,
  wls: v => { const g = Array.isArray(v?.g) ? v.g.map(x => ({ n: str(x?.n, 12) || '自選', ids: ids(x?.ids) })) : []; return g.length ? { cur: Math.min(Math.max(0, Math.floor(+v.cur) || 0), g.length - 1), g } : null; },
  // 收藏的頁面：網址和名稱
  fav: v => arr(v, 30, x => /^[\w.^=,/-]{1,60}$/.test(x?.h || '') && x.t ? { h: x.h, t: text(x.t, 24) } : null),
  wl: v => Array.isArray(v) ? ids(v) : null, pos: v => Array.isArray(v) ? v.slice(0, caps.pos[0]).filter(p => ID.test(p?.id || '') && amount(p.shares) && amount(p.cost) && Number.isFinite(p.shares * p.cost)).map(p => ({ id: p.id, shares: +p.shares, cost: +p.cost, stop: num(p.stop) ? +p.stop : null })) : null,
  al: v => arr(v, MAX_ALARMS, a => stockCode(a?.id) && typeof a.op === 'string' && (isLine(a) || amount(a.p)) ? cleanAlarm({ ...a, id: String(a.id) }, ID, day) : null), cal: v => isObj(v) ? { scope: ['mine', 'all', 'mk'].includes(v.scope) ? v.scope : 'all', off: Array.isArray(v.off) ? v.off.map(String).filter(x => /^[a-z]{2,8}$/.test(x)).slice(0, 10) : [] } : null,
  // 模擬帳戶：下過的單和一開始的假錢
  sim: v => arr(v, caps.sim[0], o => uid.test(o?.i || '') && ['buy', 'sell', 'stop'].includes(o.t) && /^\d\w{3,5}$/.test(o.id || '') && day(o.d) && (num(o.q) || o.t === 'stop' && num(o.s)) ? { i: o.i, t: o.t, id: o.id, q: num(o.q) ? Math.floor(+o.q) : 0, d: o.d, p: num(o.p) ? +o.p : 0, s: num(o.s) ? +o.s : 0, u: stamp(o.u), ...dead(o) } : null), simc: v => num(v) && +v <= 1e11 ? +v : null,
  // K 線圖自己存的版面
  kt: v => arr(v, 12, x => isObj(x?.s) && text(x.n, 12) ? { n: text(x.n, 12), s: flat(x.s) } : null),
  // 觀念測驗：答對和答錯的題號
  exam: v => { const f = a => Array.isArray(a) ? [...new Set(a.filter(x => Number.isInteger(x) && x >= 0 && x < 2000))] : []; return isObj(v) ? { ok: f(v.ok), miss: f(v.miss) } : null; },
  quiz: v => isObj(v) ? Object.fromEntries(['n', 'all', 'buy', 'sum', 'win', 'up', 'down', 'skip', 'dodge'].map(k => [k, Number.isFinite(+v[k]) ? +v[k] : 0])) : null, cap: v => num(v) ? +v : 0, hi: v => v ? 1 : 0, push: v => v ? 1 : 0, calc: v => isObj(v) ? { id: ID.test(v.id || '') ? v.id : '', name: str(v.name, 20), entry: +v.entry || '', stop: +v.stop || '', risk: +v.risk || 1, max: +v.max || 20 } : null,
  set: flat, watch: flat, scr: v => arr(v, caps.scr[0], s => uid.test(s?.i || '') && s.n ? { i: s.i, n: text(s.n, 20), c: cleanConds(s.c), s: /^\w{1,8}$/.test(s.s || '') ? s.s : 'score', r: +s.r === 1 ? 1 : -1, th: /^(\w{1,10}|g:\d{1,3}|i:[\u4e00-\u9fff]{1,14})$/.test(s.th || '') ? s.th : 'mkt', d: day(s.d) ? s.d : '', u: stamp(s.u), ...dead(s) } : null), replay: v => isObj(v) ? { id: ID.test(v.id || '') ? v.id : '', date: day(v.date) ? v.date : '', price: num(v.price) ? +v.price : '' } : null,
};
const rule = k => Object.hasOwn(RULES, k) ? RULES[k] : (/^kc\.[a-z0-9]{1,10}$/.test(k) ? flat : /^ink\.[\w.^=-]{1,14}$/.test(k) ? ink : null);

export const canSave = k => !!rule(k);
export const makeBackup = (keys, get) => ({ app: 'ddstock', v: 1, at: new Date().toISOString(), data: Object.fromEntries(keys.filter(canSave).map(k => [k, get(k)])) });
// 回傳 { ok, data, count } 或 { ok: false, reason }
// 備份日期用台灣時間，早上 8 點前備份才不會少一天
const twDate = t => { const v = Date.parse(t); return Number.isFinite(v) ? new Date(v + 288e5).toISOString().slice(0, 10) : str(t, 10); };
export function readBackup(text) {
  let o; try { o = JSON.parse(text); } catch { return { ok: false, reason: '這段文字不是完整的備份內容，請確認有全部複製到。' }; }
  if (o?.app !== 'ddstock' || !isObj(o.data)) return { ok: false, reason: '這不是本站產生的備份。' };
  const limit = listLimit(o.data);
  if (limit) return { ok: false, limit, reason: `${limit}。這份備份已超出上限，沒有還原。請保留原檔，先在原裝置整理清單再備份。` };
  const data = {}; for (const [k, v] of Object.entries(o.data)) { const f = rule(k), c = f ? f(v) : null; if (c != null) data[k] = c; }
  // 只有舊版清單時，也要能還原到已經有新群組的裝置。兩者並存時以新版為準。
  if (data.wl) { data.wls ??= { cur: 0, g: [{ n: '我的自選', ids: data.wl }] }; delete data.wl; }
  // 過濾無效紀錄仍可供檢查。真正還原前必須明確告知並停下，以免覆寫完整帳本。
  // 同一份帳本裡的編號必須唯一，否則同步依編號合併時會悄悄少一筆。
  const duplicate = data.tx && new Set(data.tx.map(t => String(t.i))).size !== data.tx.length;
  // 同一檔的線用編號同步。清理後撞號也會把兩條合成一條。
  const lostInk = Object.entries(data).some(([k, lines]) => k.startsWith('ink.') && (!Array.isArray(o.data[k]) || lines.length !== o.data[k].length || new Set(lines.map(l => l.id)).size !== lines.length));
  const incomplete = duplicate || lostInk || brokenWatch(o.data) || ['al', 'tx', 'notes', 'sim', 'pos'].some(k => o.data[k] != null && (!Array.isArray(o.data[k]) || o.data[k].length !== data[k]?.length));
  return { ok: true, ...(incomplete && { incomplete }), at: twDate(o.at), data, pos: data.tx?.filter(t => !t.x).length || data.pos?.length || 0, watch: data.wls ? data.wls.g.reduce((s, g) => s + g.ids.length, 0) : 0, alarms: data.al?.length || 0 };
}
