// ETF：分成幾類、長期報酬與最深跌、每個月存一筆會變多少。純函式，產生資料的程式、瀏覽器與測試共用。
import { BROAD } from './stock.js';

// [名稱, 一句話, 適合放多少]。順序就是頁面上的順序：越前面越適合放長期的錢
export const GROUPS = {
  broad: ['市值型', '一次買下台股最大的公司，跟著大盤走。放長期的錢，先從這一類開始。'],
  div: ['高股息', '挑配息高的公司，每季或每月領錢。漲得通常比市值型慢，配出來的錢不再投入就會少賺。'],
  world: ['海外', '買美國、日本或全球的公司，也會受匯率影響。可以分散台股的風險。'],
  theme: ['台股主題', '只押半導體、金融或某個想法。漲得快跌得也深，占比不要太高。'],
  active: ['主動式', '由經理人選股，不跟著指數。大多上市不久，還看不出好壞。'],
  bond: ['債券', '賺利息，也會跟著利率漲跌。年期越長，跌起來越深，不是定存。'],
  mix: ['股債平衡', '股票和債券一起放，波動小一點。大多上市不久。'],
  fut: ['期貨型', '追黃金、石油或黃豆的期貨。每個月換約有成本，抱越久差越多。'],
  lev: ['槓桿型', '每天漲跌放大兩倍。盤整時會一直變少，不適合長抱。'],
  inv: ['反向型', '大盤跌它才漲。大盤長期往上，抱著幾乎都是賠。'],
};
export const AVOID = new Set(['lev', 'inv', 'fut']);
const WORLD = /美國|S&P|標普|NASDAQ|那斯達克|納斯達克|道瓊|日本|日經|東證|中國|上証|上證|滬深|深100|深証|中証|恒生|香港|印度|越南|歐洲|韓國|KOSPI|全球|亞太|新興|A股|A50|世界|北美|費城|FANG|地產|REIT|未來金融/;
// 先看代號最後一個字，再看官方寫的類型（國內或國外成分），最後才看名稱。外幣版本（K、C）和台幣版是同一檔，回傳空字串
export function groupOf(id, name = '', type = '') {
  const k = id.at(-1); if (k === 'K' || k === 'C') return ''; const by = { L: 'lev', R: 'inv', U: 'fut', B: 'bond', D: 'bond', T: 'mix', A: 'active' }[k]; if (by) return by; if (BROAD.has(id)) return 'broad';
  return (type ? /國外|連結|境外/.test(type) : WORLD.test(name)) ? 'world' : /高股息|高息|股利|優息|入息|存股|收益|填息/.test(name) ? 'div' : 'theme';
}
const back = (d, y) => `${+d.slice(0, 4) - y}${d.slice(4)}`, r1 = v => v == null || !Number.isFinite(v) ? null : Math.round(v * 10) / 10;
// bars：還原權息後的日 K（配息已再投入）。回傳近 1、3、5 年平均每年賺幾 %，和近 5 年（上市不到 5 年就看全部）從高點最深跌幾 %
export function track(bars) {
  const end = bars.at(-1), at = y => { const d = back(end[0], y); if (!bars.length || bars[0][0] > d) return -1; let lo = 0, hi = bars.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (bars[m][0] <= d) lo = m; else hi = m - 1; } return lo; };
  const ann = y => { const i = at(y); return i < 0 ? null : (Math.pow(end[4] / bars[i][4], 1 / y) - 1) * 100; }; let top = 0, dd = 0; for (let i = Math.max(0, at(5)); i < bars.length; i++) { top = Math.max(top, bars[i][4]); dd = Math.min(dd, bars[i][4] / top - 1); }
  return { r1: r1(ann(1)), r3: r1(ann(3)), r5: r1(ann(5)), dd: r1(dd * 100), full: at(5) >= 0 };
}
// 最近一年配了幾次、合計占現在股價幾 %。div：[[除息日, 每股現金, 配股, 殖利率, 換算成現在每股的倍數], …]
export function yieldOf(div, price, asOf) { const l = (div || []).filter(d => d[0] > back(asOf, 1) && d[0] <= asOf && d[1] > 0); return { n: l.length, yd: l.length && price > 0 ? r1(l.reduce((s, d) => s + d[1] * (d[4] || 1), 0) / price * 100) : null }; }
// 個股的現金殖利率。官方數字把股票股利也當成現金（每股配 1 元股票就算 1 元），近一年有配股的會虛高，改用實際配的現金算
export const cashYield = (official, div, price, asOf) => (div || []).some(d => d[0] > back(asOf, 1) && d[0] <= asOf && d[2] > 0) && price > 0 ? yieldOf(div, price, asOf).yd ?? 0 : official ?? null;
export const median = a => { const s = a.filter(v => v != null).sort((x, y) => x - y), n = s.length; return n ? r1(n % 2 ? s[n >> 1] : (s[n / 2 - 1] + s[n / 2]) / 2) : null; };
// 每一類的中位數。滿 5 年的不到 3 檔就不下結論
export const summary = rows => Object.keys(GROUPS).map(g => { const a = rows.filter(r => r.g === g), b = a.filter(r => r.r5 != null); return { g, n: a.length, n5: b.length, r5: b.length >= 3 ? median(b.map(r => r.r5)) : null, dd: b.length >= 3 ? median(b.map(r => r.dd)) : null, r1: median(a.map(r => r.r1)), r3: median(a.map(r => r.r3)), yd: median(a.map(r => r.yd)) }; }).filter(x => x.n);

// 每個月第一個交易日買一樣多的錢，配息再買回來。bars＋factor：未還原 K 線與還原係數；from：從哪一天開始
// 回傳 rows [[日期, 投入, 市值], …]（每個月底與最後一天）、投入、市值、平均每年報酬、帳面最慘的時候
export function dca(bars, factor, { amt = 5000, from = '', rate = 0.001425, tax = 0.001 } = {}) {
  let u = 0, put = 0, low = null, m = '', n = 0; const rows = [], flow = [], net = 1 - rate - tax;
  for (let i = 0; i < bars.length; i++) {
    const [d] = bars[i]; if (d < from) continue; const p = bars[i][4] * factor[i], o = bars[i][1] * factor[i] || p, k = d.slice(0, 7);
    if (k !== m) { m = k; u += amt / (1 + rate) / o; put += amt; n++; flow.push([d, amt]); }
    const v = u * p * net, r = v / put - 1; if (n >= 3 && (!low || r < low.r)) low = { d, r, lose: v - put }; if (i === bars.length - 1 || bars[i + 1][0].slice(0, 7) !== k) rows.push([d, put, v]);
  }
  if (!rows.length) return null; const [end, , v] = rows.at(-1); return { rows, put, v, n, low: low && { ...low, r: low.r * 100 }, irr: irr(flow, end, v) };
}
// 錢是分批放進去的，平均每年賺幾 % 要用內部報酬率算（二分法）。不到一年不換算成年
export function irr(flow, end, v) {
  const day = d => Date.parse(d) / 864e5, t = flow.map(([d, a]) => [(day(end) - day(d)) / 365.25, a]); if (!t.length || t[0][0] < 0.999) return null; // 365 天就算滿一年
  const f = r => t.reduce((s, [y, a]) => s + a * (1 + r) ** y, 0) - v; let lo = -0.99, hi = 5; if (f(lo) > 0 || f(hi) < 0) return null; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (f(m) > 0) hi = m; else lo = m; } return (lo + hi) / 2 * 100;
}
