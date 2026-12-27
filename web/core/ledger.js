// 持股帳本：由一筆一筆的紀錄算出持股、平均成本、已實現損益與股利。只做紀錄，不會下單。純函式，瀏覽器與測試共用。
// 一筆紀錄：{ i 編號, t 種類, id 股票代號, d 日期, q 股數, p 每股價格, fee 手續費, tax 交易稅, n 備註, u 最後修改時間, x 已刪除 }
import { asNow, later } from './kbars.js';
export const TYPES = { buy: '買進', sell: '賣出', div: '現金股利', stk: '配股', split: '分割／減資' };
// us：美股手續費（%），每家券商不同，由使用者自己填
export const FEES = { rate: 0.1425, off: 1, min: 20, us: 0 };
export const isUS = id => !/^\d/.test(id), isETF = id => /^00/.test(id);
const DAY = 864e5, gap = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY), rank = { split: 0, stk: 1, buy: 2, sell: 3, div: 4 };

// 證券交易稅率（%）：股票 0.3、ETF 0.1；債券 ETF 停徵（主動式債券 ETF 從 2027 年起），美股沒有
export const taxRate = (id, d = '') => isUS(id) ? 0 : !isETF(id) ? 0.3 : /B$/.test(id) || (/D$/.test(id) && d >= '2027-01-01') ? 0 : 0.1;
// 小數運算會差一點點（例如 284.9999999），先補回來再捨去
const whole = v => Math.floor(v + 1e-6);
// 沒有自己填時，用費率估手續費與交易稅
export function feeOf({ t, id, q, p, d }, s = {}) {
  const f = { ...FEES, ...s }, amt = q * p; if (!(amt > 0) || !['buy', 'sell'].includes(t)) return { fee: 0, tax: 0 }; if (isUS(id)) return { fee: Math.round(amt * f.us + 1e-6) / 100, tax: 0 };
  return { fee: Math.max(f.min, whole(amt * f.rate / 100 * f.off)), tax: t === 'sell' ? whole(amt * taxRate(id, d) / 100) : 0 };
}
// 這些錢最多買得起幾股，手續費（含最低收費）算在內
export function canBuy(money, id, p, fees = {}) { const f = { ...FEES, ...fees }, rate = isUS(id) ? f.us / 100 : f.rate * f.off / 100, cost = q => q * p + feeOf({ t: 'buy', id, q, p }, f).fee; let q = p > 0 ? Math.max(0, Math.floor(money / (p * (1 + rate))) + 1) : 0; while (q > 0 && cost(q) > money + 1e-6) q--; return q; }
export const newId = (now = Date.now()) => now.toString(36).padStart(9, '0') + Math.random().toString(36).slice(2, 6).padEnd(4, '0');
// 沒有刪除的紀錄，照日期排；同一天依「分割、配股、買、賣、股利」，再依輸入順序
export const live = tx => (tx || []).filter(t => !t.x).sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : (a.t === 'sell' || b.t === 'sell') && ['buy', 'sell'].includes(a.t) && ['buy', 'sell'].includes(b.t) ? (a.i < b.i ? -1 : 1) : (rank[a.t] - rank[b.t]) || (a.i < b.i ? -1 : 1));

// 算出目前持股、已結束的買賣與股利。成本用移動平均，買進手續費算進成本
export function book(tx, until = '9999') {
  const P = {}, closed = [], divs = [], bad = [];
  for (const t of live(tx)) {
    if (t.d > until) break; const h = P[t.id] ??= { id: t.id, shares: 0, amt: 0, first: null, last: null, buys: [], div: 0, real: 0, down: 0 }, q = +t.q || 0, p = +t.p || 0, fee = +t.fee || 0, tax = +t.tax || 0;
    if (t.t === 'buy') { if (!h.shares) { h.first = t.d; h.buys = []; h.div = 0; h.down = 0; } else if (p < h.amt / h.shares * 0.97) h.down++; h.shares += q; h.amt += q * p + fee; h.last = t.d; h.buys.push([t.d, q, p]); }
    else if (t.t === 'sell') {
      if (q > h.shares + 1e-6) bad.push({ i: t.i, id: t.id, d: t.d, have: h.shares, q }); const k = Math.min(q, h.shares); if (!(k > 0)) continue;
      const avg = h.amt / h.shares, base = avg * k, pnl = k * p - (fee + tax) * k / q - base; /* 賣得比手上多：只認手上有的，費用也只算那一部分 */ closed.push({ i: t.i, id: t.id, d: t.d, q: k, p, cost: avg, pnl, pct: base ? pnl / base * 100 : 0, days: gap(h.first, t.d) });
      h.real += pnl; h.shares -= k; h.amt -= base; if (h.shares < 1e-6) { closed.at(-1).end = true; h.shares = 0; h.amt = 0; h.first = null; h.buys = []; }
    } else if (t.t === 'div') { const a = q * p - fee - tax; h.div += a; divs.push({ i: t.i, id: t.id, d: t.d, a }); }
    else if (t.t === 'stk') h.shares += h.shares > 0 ? q : 0;
    else if (t.t === 'split' && q > 0) { h.shares = Math.floor(h.shares * q + 1e-6); h.buys = h.buys.map(([d, n, c]) => [d, n * q, c / q]); }
  }
  return { hold: Object.values(P).filter(h => h.shares > 0).map(h => ({ ...h, cost: h.amt / h.shares })), closed, divs, bad };
}
// 最近一個交易日賺賠多少（各股自己的幣別）：前一天就有的算「收盤 − 昨收」，當天買的算「收盤 − 買進價」，當天賣的算「賣出價 − 昨收」；資料日之後的買賣還不算
export function dayGain(tx, price, asOf) {
  const T = live(tx), out = {};
  for (const id of new Set(T.map(t => t.id))) {
    const r = price[id], d = r?.asOf || asOf; if (r?.c == null || r.pv == null) continue; const L = T.filter(t => t.id === id), had = book(L.filter(t => t.d < d || t.d === d && t.t === 'split')).hold[0]?.shares || 0; let v = had * (r.c - r.pv), any = had > 0;
    for (const t of L) if (t.d === d) { const k = +t.q * (r.c - t.p); if (t.t === 'buy') { v += k; any = true; } else if (t.t === 'sell') v -= k; } if (any) out[id] = v;
  }
  return out;
}
// 用現價替每檔估值。price[id] = { c 收盤, chg 今日漲跌 %, pv 昨收 }；fx：美元換台幣；gain：dayGain 的結果
export function value(hold, price, { fx = 1, fees, gain = {} } = {}) {
  return hold.map(h => { const r = price[h.id], c = r?.c ?? h.cost, k = isUS(h.id) ? fx : 1, v = h.shares * c, f = feeOf({ t: 'sell', id: h.id, q: h.shares, p: c, d: '9999' }, fees), pnl = v - f.fee - f.tax - h.amt; return { ...h, price: c, known: !!r, k, value: v * k, paid: h.amt * k, pnl: pnl * k, pnlPct: h.amt ? pnl / h.amt * 100 : 0, today: (gain[h.id] || 0) * k, chg: r?.chg ?? null, gain: (pnl + h.div) * k }; });
}
// 買進以來最多曾經賺幾 %、現在剩幾 %（含息）。bars：未還原 K 線；factor：還原係數；sp：分割與減資
export function peak(h, bars, factor, sp = []) {
  const at = d => { let i = bars.findIndex(b => b[0] >= d); return i < 0 ? bars.length - 1 : i; }; if (!h.buys.length || !bars.length) return null;
  let money = 0, sh = 0; for (const [d, q, p] of h.buys) { money += q * p; sh += q / asNow({ bars, sp }, d, p) / (factor[at(d)] || 1); } if (!(money > 0)) return null;
  const cost = money / sh; let hi = -Infinity, when = null; for (let i = at(h.first); i < bars.length; i++) { const v = bars[i][4] * factor[i]; if (v > hi) { hi = v; when = bars[i][0]; } }
  const now = bars.at(-1)[4] * factor.at(-1); return { d: when, pct: (hi / cost - 1) * 100, now: (now / cost - 1) * 100, drop: (now / hi - 1) * 100 };
}
// 已賣出的成績：勝率、平均賺賠、賺賠比、期望值
export function stats(closed) {
  const w = closed.filter(c => c.pnl > 0), l = closed.filter(c => c.pnl <= 0), avg = (a, k) => a.length ? a.reduce((s, x) => s + x[k], 0) / a.length : null, sum = a => a.reduce((s, x) => s + x.pnl, 0);
  return { n: closed.length, win: closed.length ? w.length / closed.length : null, gain: avg(w, 'pct'), loss: avg(l, 'pct'), pf: l.length && sum(l) ? sum(w) / -sum(l) : null, exp: avg(closed, 'pct'), dw: avg(w, 'days'), dl: avg(l, 'days'), worst: closed.length ? closed.reduce((a, b) => a.pct < b.pct ? a : b) : null, total: sum(closed) };
}
// 成交價和那天的股價對不起來（日期或價格可能填錯）：回傳那天的最低與最高，正常就回 null。分割前的原價、換算後的價格都接受
export function offDay(K, d, p, room = 0.03) {
  const b = K?.bars?.find(x => x[0] >= d); if (!b || gap(d, b[0]) > 6 || !(p > 0)) return null; const k = later(K.sp, b[0]), ok = (lo, hi) => p >= lo * (1 - room) && p <= hi * (1 + room);
  return ok(b[3], b[2]) || ok(b[3] / k, b[2] / k) ? null : { d: b[0], lo: b[3] / k, hi: b[2] / k };
}
// 還沒補記的分割與減資（missing 找到的），計算時先當作已經記了：股數、成本和損益才對得上現在的股價。只用來算，不會寫進使用者的紀錄
export const withCuts = (tx, cuts) => cuts.length ? [...tx, ...cuts.map((x, k) => ({ i: `cut${k}`, t: 'split', id: x.id, d: x.d, q: x.q, p: 0 }))] : tx;
// 漏記的股利、配股與分割：前一天還持有、卻沒有對應紀錄。divs[id] = [[除息日, 每股現金, 每股配股, 殖利率, 換算成現在每股的倍數], …]；K[id] = { bars, sp }
export function missing(tx, divs, asOf, skip = [], K = {}) {
  // 1 拆 4 用參考價回推會變成 4.0002，靠近整數就用整數
  const even = q => { const near = v => Math.abs(v / Math.round(v) - 1) < 0.004; return q >= 1.5 && near(q) ? Math.round(q) : q < 0.7 && near(1 / q) ? +(1 / Math.round(1 / q)).toFixed(6) : +q.toFixed(6); };
  let T = live(tx); const out = [], no = new Set(skip), ids = new Set(T.filter(t => t.t === 'buy').map(t => t.id)), held = (id, d) => { const b = T.filter(t => t.id === id && t.d < d); return b.length ? book(b).hold[0] : null; };
  // 分割前買的、價格也是分割前的，卻沒有記分割：股數和損益會差好幾倍，排最前面。記過的、使用者說不用的，不再拿來比
  for (const id of ids) {
    const left = (K[id]?.sp || []).filter(([d]) => d <= asOf && !no.has(`${id}|${d}`) && !T.some(x => x.id === id && x.t === 'split' && Math.abs(gap(d, x.d)) <= 40)), now = { bars: K[id]?.bars, sp: left };
    for (const [d, m] of left) { const h = held(id, d); if (h?.shares > 0 && h.buys.some(([b, , p]) => asNow(now, b, p) !== 1)) out.push({ t: 'split', id, d, q: even(1 / m), p: 0 }); }
  }
  T = live(withCuts(T, out)); // 分割之後的股利，用分割後的股數算
  for (const id of ids) for (const [d, pay, stk, , now = 1] of divs[id] || []) {
    if (d > asOf || no.has(`${id}|${d}`)) continue; const h = held(id, d), have = h?.shares || 0; if (!(have > 0)) continue;
    // 股數已經用分割後的記，分割前的配息也要換算成現在的每股金額
    const cash = now !== 1 && !T.some(x => x.id === id && x.t === 'split' && x.d >= d) ? pay * now : pay;
    const near = (t, k) => T.some(x => x.id === id && x.t === t && gap(d, x.d) >= -5 && gap(d, x.d) <= k); if (cash > 0 && !near('div', 100)) out.push({ t: 'div', id, d, q: have, p: cash }); if (stk > 0 && Math.floor(have * stk) > 0 && !near('stk', 130)) out.push({ t: 'stk', id, d, q: Math.floor(have * stk), p: 0 });
  }
  return out.sort((a, b) => (b.t === 'split') - (a.t === 'split') || (a.d < b.d ? 1 : a.d > b.d ? -1 : 0));
}
// 用逗號隔開的一行：「鴻海,1000,180.5」「2330,1,000,1,850」都看得懂。三位數一組的接在前一個數字後面；接完不夠兩個數字時就不接
function commas(s) { const c = s.split(/[,，、]/).map(x => x.trim()), out = []; for (const x of c.slice(1)) { if (/^\d{3}(\.\d+)?$/.test(x) && /^\d{1,3}(,\d{3})*$/.test(out.at(-1) || '')) out[out.length - 1] += ',' + x; else out.push(x); } return [c[0], ...(out.length > 1 ? out : c.slice(1)).map(x => x.replace(/,/g, ''))].filter(Boolean); }
// 一次貼上多檔：每行「代號或名稱 股數 平均成本」，用空白、逗號或 Tab 隔開；「3張」會換成 3000 股
export function parsePaste(text, find) {
  const ok = [], bad = [];
  for (const raw of String(text).split(/\n/)) {
    const s = raw.trim(); if (!s) continue; const c = /\s/.test(s) ? s.replace(/(\d),(?=\d{3}(\D|$))/g, '$1').split(/[\s,，、\t]+/).filter(Boolean) : commas(s), r = find(c[0]), rest = r && !/^\d/.test(c[1] || '') && c.length > 3 ? c.slice(2) : c.slice(1), lot = /張$/.test(rest[0] || ''), q = parseFloat(rest[0]) * (lot ? 1000 : 1), p = parseFloat(rest[1]);
    if (!r) bad.push([s, '找不到這個代號或名稱']); else if (!(q > 0) || !(p > 0)) bad.push([s, '股數或成本看不懂']); else ok.push({ id: r.id, name: r.name, q, p });
  }
  return { ok, bad };
}
// 貼上的每一行，和手上的、已經記過的比對：same＝有一筆一模一樣（多半是貼了兩次），twice＝上面已經有同一檔，have＝手上已經有這檔
export function dupes(rows, tx, hold = []) {
  const old = live(tx).filter(t => t.t === 'buy'), same = (a, b) => a.id === b.id && +a.q === +b.q && Math.abs(a.p - b.p) < 1e-6;
  return rows.map((r, i) => old.some(t => same(t, r)) || rows.slice(0, i).some(x => same(x, r)) ? 'same' : rows.slice(0, i).some(x => x.id === r.id) ? 'twice' : hold.some(h => h.id === r.id) ? 'have' : '');
}
// 匯出 CSV；備註若以 = + - @ 開頭，前面加單引號，避免試算表把它當公式
export function toCSV(tx, name = id => id) {
  const cell = v => { let s = String(v ?? ''); if (/^[=+\-@\t]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return '\ufeff' + [['日期', '種類', '代號', '名稱', '股數', '價格', '手續費', '交易稅', '備註'], ...live(tx).map(t => [t.d, TYPES[t.t], t.id, name(t.id), t.q, t.p, t.fee || 0, t.tax || 0, t.n])].map(r => r.map(cell).join(',')).join('\r\n');
}
