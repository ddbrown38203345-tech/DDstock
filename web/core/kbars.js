// K 線資料的核心：壓縮格式、還原權息、日→週→月換算、把籌碼對齊到每一根 K 棒。瀏覽器與抓資料的程式共用。
const DAY = 864e5;
export const dayNo = d => Math.round(Date.parse(d + 'T00:00:00Z') / DAY);
export const dayStr = n => new Date(n * DAY).toISOString().slice(0, 10);
const r = Math.round;

// ── 壓縮格式 ──
// 日期存「隔了幾天」、價格存「和前一天收盤的差」、還原權息只存有變動的那幾天，檔案約為原本的三分之一。
// bars：[[日期, 開, 高, 低, 收, 量], …]；adj：還原後收盤（可省略）；scale：價格放大倍數；lot：量的單位（1000＝張）
// 價格放大幾倍來存：一般兩位小數就夠。換算過分割的低價（例如分割 22 倍的 ETF）要四位，不然早年會差到 0.5%
// 這一天有沒有人成交。沒有量、又只有一個價，是停牌或沒人買賣，來源沿用前一天的價格：那天買不到也賣不掉。b＝[日期, 開, 高, 低, 收, 量]
export const traded = b => b[5] > 0 || b[2] !== b[3];
export const scaleOf = bars => bars.some(b => b[3] < 20 && Math.abs(b[4] * 100 - Math.round(b[4] * 100)) > 0.02) ? 1e4 : 100;
export function pack(bars, { adj = null, scale = 100, lot = 1 } = {}) {
  let g = '', pd = 0, pc = 0, pf = null; const p = [], v = [], a = [];
  bars.forEach((b, i) => {
    const d = dayNo(b[0]), o = r(b[1] * scale), h = r(b[2] * scale), l = r(b[3] * scale), c = r(b[4] * scale), hi = Math.max(o, c), lo = Math.min(o, c);
    if (i) g += String.fromCharCode(48 + d - pd); p.push(c - pc, o - pc, Math.max(0, h - hi), Math.max(0, lo - l)); pd = d; pc = c;
    const q = (b[5] || 0) / lot; v.push(q >= 10 || Number.isInteger(q) ? r(q) : r(q * 100) / 100);
    if (adj) { const f = adj[i] / b[4]; if (pf == null || Math.abs(f / pf - 1) > 2e-4) { a.push([i, +f.toFixed(6)]); pf = f; } }
  });
  return { d0: bars[0]?.[0] || null, s: scale, u: lot, g, p, v, ...(adj && a.some(x => Math.abs(x[1] - 1) > 1e-4) ? { a } : {}) };
}
export function unpack(k) {
  if (!k?.d0) return { bars: [], factor: [] };
  const n = k.v.length, bars = new Array(n), factor = new Array(n), a = k.a || [[0, 1]]; let d = dayNo(k.d0), c = 0, j = -1, f = 1;
  for (let i = 0; i < n; i++) {
    if (i) d += k.g.charCodeAt(i - 1) - 48;
    const q = i * 4, pc = c, o = pc + k.p[q + 1]; c = pc + k.p[q]; const h = Math.max(o, c) + k.p[q + 2], l = Math.min(o, c) - k.p[q + 3];
    bars[i] = [dayStr(d), o / k.s, h / k.s, l / k.s, c / k.s, k.v[i] * k.u];
    while (j + 1 < a.length && a[j + 1][0] <= i) f = a[++j][1]; factor[i] = f;
  }
  return { bars, factor };
}
// 分割與減資（sp：[[日期, 價格變成幾倍], …]）：d 這天之後還會變成幾倍。K 線裡的價格已經換算成現在的股數，除以這個數就是當天實際成交的價格
export const later = (sp, d) => (sp || []).reduce((k, e) => e[0] > d ? k * e[1] : k, 1);
// 會讓每股盈餘不能直接比較的股數變動：分割、減資，加上每股配 min 股以上的配股（配很多時效果和分割一樣）。div：[[日期, 現金, 每股配幾股, …], …]
export const moves = (sp, div, min = 0.2) => [...(sp || []), ...(div || []).filter(d => d[2] > 0 && d[2] >= min && !(sp || []).some(s => Math.abs(dayNo(s[0]) - dayNo(d[0])) < 15)).map(d => [d[0], 1 / (1 + d[2])])];
// r 那一季的每股盈餘換算成現在的股數要乘幾倍。股數變動之後才公布的財報（季底後約 100 天內）可能已經自己調整過，所以用「淨利 ÷ 每股盈餘」得到的股數判斷，哪個倍數換算後最接近現在就用哪個
// r：[年*10+季, 營收, 毛利, 營業利益, 淨利, 每股盈餘]；ev：[[日期, 價格變成幾倍], …]；shares 的單位和淨利相同
export const epsK = (r, ev, shares) => {
  const m = `${Math.floor(r[0] / 10)}-${String(r[0] % 10 * 3).padStart(2, '0')}-`, k = later(ev, m + '31'), sh = r[4] / r[5]; if (k === 1 || !r[5]) return 1;
  const far = x => Math.abs(Math.log(sh / x / shares)); return sh > 0 && shares > 0 ? [k, later(ev, dayStr(dayNo(m + '28') + 102)), 1].reduce((a, b) => far(b) < far(a) ? b : a) : k;
};
export const epsNow = (q, ev, shares) => q.map(r => { const k = epsK(r, ev, shares); return k === 1 ? r : [...r.slice(0, 5), Math.round(r[5] * k * 100) / 100]; });
// 使用者填的買進價可能是分割前的原價，也可能已經換算過：和那天的收盤比，接近哪個就是哪個。回傳換算成現在的股數要乘上的倍數
export function asNow(K, d, p) { const k = later(K?.sp, d); if (k === 1 || !(p > 0)) return 1; const c = K.bars.find(b => b[0] >= d)?.[4]; return c > 0 && Math.abs(Math.log(p * k / c)) < Math.abs(Math.log(p / c)) ? k : 1; }
// 還原權息：把過去的價格依配息配股往下調，報酬率才連續
export const adjust = (bars, factor) => bars.map((b, i) => { const f = factor[i]; return f === 1 ? b : [b[0], b[1] * f, b[2] * f, b[3] * f, b[4] * f, b[5]]; });
// 除權息日：還原係數改變的那一根
export const exDays = (bars, factor) => { const out = []; for (let i = 1; i < bars.length; i++) if (factor[i] !== factor[i - 1]) out.push({ date: bars[i][0], pct: (1 - factor[i - 1] / factor[i]) * 100 }); return out; };

// ── 週期換算 ──
export const periodKey = { D: d => d, W: d => { const n = dayNo(d); return n - (n + 3) % 7; }, M: d => d.slice(0, 7), Q: d => d.slice(0, 4) + '-' + Math.floor((+d.slice(5, 7) - 1) / 3) };
// 回傳 { bars, end }；end[i]＝第 i 根對應到最後一個交易日的日線位置，之後把籌碼、指標對齊時用
export function resample(bars, unit = 'D') {
  if (unit === 'D') return { bars, end: bars.map((_, i) => i) };
  const key = periodKey[unit], out = [], end = []; let last = null;
  bars.forEach((b, i) => {
    const k = key(b[0]);
    if (k !== last) { out.push([...b]); end.push(i); last = k; return; }
    const t = out[out.length - 1]; t[0] = b[0]; t[2] = Math.max(t[2], b[2]); t[3] = Math.min(t[3], b[3]); t[4] = b[4]; t[5] += b[5] || 0; end[end.length - 1] = i;
  });
  return { bars: out, end };
}
// 每日數列 → 週期數列。sum：期間加總（買賣超）；last：期末值（餘額、比率）。整段都沒有資料時回傳 null，不補 0
export function roll(vals, end, how = 'last') {
  let s = 0; return end.map(e => { let v = null; for (let i = s; i <= e; i++) if (vals[i] != null) v = how === 'sum' ? (v ?? 0) + vals[i] : vals[i]; s = e + 1; return v; });
}
// 只有最近幾天才有的數列，靠右對齊補成和 K 棒一樣長
export const padLeft = (vals, n) => vals.length >= n ? vals.slice(-n) : [...new Array(n - vals.length).fill(null), ...vals];
// 以日期對齊：rows＝[[日期, 值…], …] → 第 k 欄，沒有資料的日子為 null
export function byDate(bars, rows, k = 1) { const m = new Map(rows.map(x => [x[0], x[k]])); return bars.map(b => m.get(b[0]) ?? null); }
// 往前補：低頻資料（每週大戶持股）在下一次公布前沿用上一個值
export function carry(bars, rows, k = 1) { let j = -1; return bars.map(b => { while (j + 1 < rows.length && rows[j + 1][0] <= b[0]) j++; return j < 0 ? null : rows[j][k]; }); }
// 找日期對應的 K 棒位置；不在交易日時取之前最近的一根
export function indexOf(bars, date) { let lo = 0, hi = bars.length - 1, out = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (bars[m][0] <= date) { out = m; lo = m + 1; } else hi = m - 1; } return out; }
// 週線、月線上，一個日線日期屬於哪一根：第一根「結束日 ≥ 該日期」
export function slotOf(bars, date) { let lo = 0, hi = bars.length; while (lo < hi) { const m = (lo + hi) >> 1; if (bars[m][0] < date) lo = m + 1; else hi = m; } return Math.min(lo, bars.length - 1); }
// 逐日籌碼 [[日期, 值…], …] 對齊到 K 棒，回傳 cols 條靠右對齊的數列。
// full：歷史完整時，中間缺的日子代表沒有買賣（0）；不完整時留空，不假裝是 0
// sp：分割或減資過的，以前的股數換算成現在的股數，才能和成交量相比
export function alignChip(bars, rows, full, cols, sp) {
  if (!rows?.length) return null; const m = new Map(rows.map(r => [r[0], r])), a = rows[0][0], z = rows.at(-1)[0], s = bars.findIndex(b => b[0] >= a); if (s < 0) return null;
  const part = bars.slice(s); return Array.from({ length: cols }, (_, k) => part.map(b => { const r = m.get(b[0]); return r ? r[k + 1] == null ? null : r[k + 1] / later(sp, b[0]) : full && b[0] <= z ? 0 : null; }));
}
