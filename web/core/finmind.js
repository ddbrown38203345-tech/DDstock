// FinMind 回傳資料的解析。抓資料的程式與瀏覽器共用（追蹤名單以外的股票由瀏覽器直接查）。
export const FM = 'https://api.finmindtrade.com/api/v4/data';
export const fmURL = (dataset, params) => { const u = new URL(FM); u.search = new URLSearchParams({ dataset, ...params }); return u.href; };
const byDay = rows => { const m = {}; for (const r of rows) { const d = m[r.date] ??= [0, 0, 0], n = r.buy - r.sell; if (/^Foreign/.test(r.name)) d[0] += n; else if (/Trust/.test(r.name)) d[1] += n; else if (/^Dealer/.test(r.name)) d[2] += n; } return m; };
// 三大法人個股買賣超（股）→ [[日期, 外資, 投信, 自營], …]
export const parseInstStock = rows => Object.entries(byDay(rows)).sort((a, b) => a[0] < b[0] ? -1 : 1).map(([d, v]) => [d, ...v]);
// 三大法人整體買賣超（元）→ { 日期: { f, t, d } }
export const parseTotalInst = rows => Object.fromEntries(Object.entries(byDay(rows)).map(([d, [f, t, x]]) => [d, { f, t, d: x }]));
// 融資融券（張）→ [[日期, 融資餘額, 融券餘額], …]
export const parseMarginHist = rows => rows.map(r => [r.date, r.MarginPurchaseTodayBalance, r.ShortSaleTodayBalance]);
// 月營收（元）→ [[年*100+月, 營收], …]
export const parseRevHist = rows => rows.filter(r => r.revenue > 0).map(r => [r.revenue_year * 100 + r.revenue_month, r.revenue]).sort((a, b) => a[0] - b[0]);
// 單季損益（元）→ [[年*10+季, 營收, 毛利, 營業利益, 稅後淨利, EPS], …]
export function parseFinHist(rows) {
  const m = {}; for (const r of rows) { const y = +r.date.slice(0, 4), q = +r.date.slice(5, 7) / 3; (m[y * 10 + q] ??= {})[r.type] = r.value; }
  return Object.entries(m).map(([k, v]) => [+k, v.Revenue ?? null, v.GrossProfit ?? null, v.OperatingIncome ?? null, v.EquityAttributableToOwnersOfParent ?? v.IncomeAfterTaxes ?? v.IncomeAfterTax ?? null, v.EPS ?? null]).filter(r => r[5] != null || r[1] != null).sort((a, b) => a[0] - b[0]);
}
// 銀行的單季損益沒有「營收」這一欄，用那三個月的月營收加起來補（和官方公布的累計相同）。兩邊單位要一樣
export const withRev = (q, rev) => { const m = new Map(rev); return q.map(r => { const v = [2, 1, 0].map(i => m.get(Math.floor(r[0] / 10) * 100 + r[0] % 10 * 3 - i)); return r[1] == null && v.every(x => x > 0) ? [r[0], v[0] + v[1] + v[2], ...r.slice(2)] : r; }); };
