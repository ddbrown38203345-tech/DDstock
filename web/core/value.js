// 個股頁的深入檢查：和自己的過去比貴不貴、賺的錢有沒有真的收到、放空和當沖有多少。純函式。
// 資料由瀏覽器向 FinMind 查（解析在 finmind.js）。缺資料就不下結論，不補也不猜
import { quantile } from './indicators.js';
import { later } from './kbars.js';

// 回測：抽 225 檔有十年資料的股票，2017 到 2026 年每 20 個交易日看一次，現在的倍數在自己過去五年排第幾，再看一年後（tools/value.mjs 重跑得出來）
// top：淨值比在最高一成時，一年後跌掉兩成以上的機率 %；rest：其他時候
export const TEST = { n: 225, from: 2017, to: 2026, top: 25, rest: 14 };
export const Q = [0.1, 0.25, 0.5, 0.75, 0.9];
const WORD = [[0.1, '很便宜'], [0.25, '偏便宜'], [0.75, '普通'], [0.9, '偏貴'], [2, '很貴']];

// 分割或減資之後，交易所的每股獲利和淨值要到下一次財報才換算，中間那幾個月的倍數會差好幾倍（長榮 2022 年減資後，淨值比從 0.95 變成 1.85）
// pts：[日期, 換算過的股價, 每股獲利或淨值, 倍數]；sp：[日期, 比例]。跳的幅度剛好像分割比例的，換算到恢復正常為止
export function restate(pts, sp) {
  const out = pts.map(p => [...p]); for (const [d, k] of sp || []) { const g = Math.log(k); if (!(Math.abs(g) > 0.15)) continue; const i = out.findIndex(p => p[0] >= d && p[2]), ref = i > 0 ? out.slice(0, i).findLast(p => p[2])?.[2] : null; if (!ref) continue; for (let j = i; j < out.length && Date.parse(out[j][0]) - Date.parse(d) < 200 * 864e5; j++) { if (!out[j][2]) continue; const m = Math.log(out[j][2] / ref); if (Math.abs(m + g) >= Math.abs(m)) break; out[j][2] *= k; out[j][3] /= k; out[j][4] = 1; } }
  return out;
}
// 本益比（c＝1）或淨值比（c＝2）河流圖。rows：parsePER 的結果；bars：日 K（價格已換算成現在的股數）
// 有兩年以上的資料才算；pts：[日期, 股價, 每股獲利或淨值, 倍數]；fixed：現在這個倍數是本站換算過的
export function band(rows, bars, c, sp = []) {
  const P = new Map(bars.map(b => [b[0], b[4]])), v = restate(rows.filter(r => P.get(r[0]) > 0).map(r => [r[0], P.get(r[0]), r[c] > 0 ? P.get(r[0]) / r[c] : null, r[c] > 0 ? r[c] : null]), sp), ok = v.map(r => r[3]).filter(x => x != null); if (ok.length < 100) return null;
  const now = v.at(-1)[3], s = [...ok].sort((a, b) => a - b), rank = now == null ? null : s.filter(x => x < now).length / s.length; return { c, now, rank, fixed: !!v.at(-1)[4], word: rank == null ? '' : WORD.find(w => rank < w[0])[1], q: Q.map(p => quantile(s, p)), n: ok.length, miss: 1 - ok.length / v.length, years: Math.max(2, Math.round((Date.parse(v.at(-1)[0]) - Date.parse(v[0][0])) / 864e5 / 365.25)), pts: v };
}
// 先看哪一種：景氣循環股、現在虧損、或過去三成以上的時間沒有本益比，都改看淨值比
export const prefer = (pe, pb, cyc) => !pe ? pb ? 2 : 0 : !pb ? 1 : cyc || pe.now == null || pe.miss > 0.3 ? 2 : 1;

const at4 = k => Math.floor(k / 10) * 4 + k % 10, back = (k, n) => { const v = at4(k) - 1 - n; return Math.floor(v / 4) * 10 + v % 4 + 1; }, n0 = v => Math.abs(v) >= 100 ? Math.round(v).toLocaleString('en-US') : v.toLocaleString('en-US', { maximumFractionDigits: 1 });
// 現金流健檢。cash：[[季, 營業現金流, 資本支出]]、pile：[[季, 存貨, 應收]]、fin：[[季, 營收, 毛利, 營益, 淨利, EPS]]，金額都是億元
export function cashCheck({ cash = [], pile = [], fin = [], industry = '' }) {
  if (industry === '金融保險業') return { fin: true, list: [], years: [] };
  const C = new Map(cash.map(r => [r[0], r])), B = new Map(pile.map(r => [r[0], r])), F = new Map(fin.map(r => [r[0], r])), k = cash.at(-1)?.[0], list = [], add = (id, ok, name, why) => list.push({ id, ok, name, why });
  const sum = (M, i, q, f = r => r?.[i]) => { let s = 0; for (let j = 0; j < 4; j++) { const v = f(M.get(back(q, j))); if (v == null) return null; s += v; } return s; }, free = r => r?.[1] == null || r[2] == null ? null : r[1] + r[2];
  if (!k) return null; const o = sum(C, 1, k), e = sum(F, 4, k), x = sum(C, 0, k, free), y = Math.floor(k / 10);
  const years = []; for (let t = y - (k % 10 === 4 ? 0 : 1); t > y - 6; t--) { const q = t * 10 + 4, r = [t, sum(F, 4, q), sum(C, 1, q), sum(C, 0, q, free)]; if (r[2] != null) years.push(r); }
  if (o != null && e != null) {
    if (e <= 0) add('cash', o > 0 ? null : false, o > 0 ? '虧損，但現金還有進來' : '虧損，現金也在流出', `近四季虧 ${n0(-e)} 億，營業現金${o > 0 ? `進來 ${n0(o)}` : `流出 ${n0(-o)}`} 億。${o > 0 ? '多半是折舊這種不用付現金的成本。' : '撐多久要看手上現金和能不能再借到錢。'}`);
    else { const p = o / e * 100, ok = p >= 80; add('cash', ok, ok ? '賺的錢有收進來' : o < 0 ? '帳上有賺，現金卻在流出' : '賺的錢只收到一部分', `近四季賺 ${n0(e)} 億，營業現金${o < 0 ? `流出 ${n0(-o)}` : `進來 ${n0(o)}`} 億${o < 0 ? '' : `，是獲利的 ${Math.round(p)}%`}。${ok ? '' : '錢可能卡在存貨或還沒收回的帳款，往下看。'}`); }
  }
  if (x != null) { const bad = years.slice(0, 3), long = bad.length === 3 && bad.every(r => r[3] != null && r[3] < 0); add('free', x >= 0 ? true : long ? false : null, x >= 0 ? '付完蓋廠和設備還有剩' : long ? '連續三年都不夠花' : '正在花大錢蓋廠或買設備', `近四季營業現金扣掉廠房設備後${x >= 0 ? `剩 ${n0(x)}` : `不夠 ${n0(-x)}`} 億。${x >= 0 ? '' : long ? '不夠的部分要靠手上的現金、借錢或增資，景氣差的時候比較危險。' : '擴產本身不是壞事，要看之後營收有沒有跟上。'}`); }
  // 存貨和應收：換算成「幾天份」，和去年同一季比，營收變大造成的增加就不會誤判
  const q = pile.at(-1)?.[0], ly = q && back(q, 4), house = /建材營造/.test(industry), cost = r => r?.[1] == null || r[2] == null ? null : r[1] - r[2];
  const turn = (id, i, f, name, good, bad, tail) => { if (!q) return; const a = B.get(q)?.[i], b = B.get(ly)?.[i], s = sum(F, 0, q, f), t = sum(F, 0, ly, f); if (!(a > 0) || !(b > 0) || !(s > 0) || !(t > 0)) return; const d = a / s * 365, p = b / t * 365, up = d > p * 1.2 && d - p > 10; add(id, !up, up ? bad : good, `${name} ${Math.round(d)} 天，去年同期 ${Math.round(p)} 天。${up ? tail : ''}`); };
  turn('inv', 1, cost, '存貨大約要賣', '存貨沒有變多', '存貨變多了', house ? '蓋房子的公司存貨是土地和還沒交屋的房子，要看是新案還是賣不掉。' : '可能是東西比去年難賣，也可能是在備貨或新產品準備出貨，看公司怎麼說明。');
  turn('ar', 2, r => r?.[1] ?? null, '賣出去的錢大約要等', '帳款收得回來的速度正常', '帳款收得越來越慢', '可能是客戶付錢變慢，也可能是季底才大量出貨。');
  return list.length ? { k, list, years, ttm: [e, o, x] } : null;
}

// 放空、當沖、外資持股。rows：parseShorts 的結果；cap：市值（億）。股數都換算成現在的股數，回傳張數和 %
export function shorts(rows, bars, sp, cap = null) {
  const V = new Map(bars.map(b => [b[0], b[5]])), L = rows.map(([d, s, t, f]) => { const k = later(sp, d), v = V.get(d); return [d, s == null ? null : s / k / 1000, t == null || !(v > 0) ? null : Math.min(100, t / k / v * 100), f]; }), pick = i => L.filter(r => r[i] != null), ago = (l, i, n) => l.length > n ? l.at(-1)[i] - l.at(-1 - n)[i] : null, avg = (l, i, n) => l.length >= n ? l.slice(-n).reduce((s, r) => s + r[i], 0) / n : null;
  const S = pick(1), D = pick(2), F = pick(3); if (!S.length && !D.length && !F.length) return null; const close = bars.at(-1)?.[4], all = cap > 0 && close > 0 ? cap * 1e8 / close / 1000 : null, sb = S.at(-1), v20 = bars.slice(-20).reduce((s, b) => s + (b[5] || 0), 0) / 20 / 1000;
  return { L, sbl: sb && { d: sb[0], v: sb[1], d20: ago(S, 1, 20), pct: all ? sb[1] / all * 100 : null, days: v20 > 0 ? sb[1] / v20 : null }, day: D.length ? { d: D.at(-1)[0], v: D.at(-1)[2], a5: avg(D, 2, 5), a60: avg(D, 2, 60) } : null, fr: F.length ? { d: F.at(-1)[0], v: F.at(-1)[3], d20: ago(F, 3, 20), d240: ago(F, 3, 240) } : null };
}

// 沒辦法向 FinMind 查的時候，用本站存的每季獲利自己算每週的本益比。財報公布期限過了才算知道，不會偷看後面的
// bars：日 K（換算成現在的股數）；fin：[[季, 營收, 毛利, 營益, 淨利, 每股盈餘（換算成現在的股數）], …]。格式和 parsePER 一樣：[日期, 本益比, 淨值比]
const DUE = { 1: '-05-15', 2: '-08-14', 3: '-11-14', 4: '-03-31' };
export function perOf(bars, fin) {
  const E = new Map((fin || []).map(r => [r[0], r[5]])), T = [...E.keys()].sort((a, b) => a - b).map(k => { let s = 0; for (let j = 0; j < 4; j++) { const v = E.get(back(k, j)); if (v == null) return null; s += v; } const y = Math.floor(k / 10), q = k % 10; return [(q === 4 ? y + 1 : y) + DUE[q], s]; }).filter(Boolean); if (!T.length) return [];
  const w = new Map(); let i = -1; for (const b of bars) { while (i + 1 < T.length && T[i + 1][0] < b[0]) i++; if (i >= 0) w.set(Math.floor((Date.parse(b[0]) / 864e5 + 3) / 7), [b[0], T[i][1] > 0 ? b[4] / T[i][1] : null, null]); } return [...w.values()];
}
// 便宜、合理、偏貴各是多少元：自己過去倍數的四分之一、中間、四分之三，乘上現在的每股獲利（或淨值）。不是預測，獲利變了就跟著變
export function worth(b, close) {
  const e = b?.pts?.at(-1)?.[2]; if (!(e > 0) || b.now == null || !(close > 0)) return null; const [lo, cheap, fair, dear, hi] = b.q.map(v => v * e);
  return { e, lo, cheap, fair, dear, hi, gap: (fair / close - 1) * 100, zone: close <= cheap ? 'cheap' : close >= dear ? 'dear' : 'fair' };
}
