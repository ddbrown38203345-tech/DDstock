// 哪種買法最賺：同一筆錢、同一段時間，換每一個月開始都重做一次。純計算，同樣的輸入一定得到同樣的結果
// 今天收盤才知道的事，明天開盤才能照著做；沒投入的現金不算利息。買進扣 0.1425%，賣出扣 0.2425%（ETF 的手續費加證交稅）
import { sma, highest } from '../web/core/indicators.js';

const IN = 0.001425, OUT = 0.002425, YEAR = 245, DIP = 0.8, MIN = 24, r1 = v => Math.round(v * 1000) / 10;
// 每月投入一份、最後值 v 份：平均每年賺多少（%）
export function yearly(n, v) { let a = -0.9, b = 1; const f = r => { let s = 0; for (let k = 0; k < n; k++) s += (1 + r) ** (n - k); return s; }; for (let i = 0; i < 60; i++) { const m = (a + b) / 2; if (f(m) < v) a = m; else b = m; } return (1 + (a + b) / 2) ** 12 - 1; }

// 含股息的指數只用收盤：開高低用同一天的比例換算。缺那一天就跳過，不補。total 是 [日期, 收盤]（FinMind），或整根日 K（Yahoo，收盤在第五格，後面是成交量）
export function withDividend(bars, total) { const m = new Map((total || []).map(r => [r[0], r.length > 4 ? r[4] : r[1]])); return (bars || []).flatMap(b => { const f = m.get(b[0]) / b[4]; return f > 0 && f < Infinity ? [[b[0], b[1] * f, b[2] * f, b[3] * f, b[4] * f, 0]] : []; }); }

// bars：還原後日線；level：每天的燈號（對齊 bars，沒有就不算照燈號的買法）；cap：各燈號最多放幾 %
export function buyWays(bars, { level = null, cap = [], spans = [10, 5, 3] } = {}) {
  const N = bars.length, o = bars.map(b => b[1]), c = bars.map(b => b[4]), top = highest(c, YEAR - 5), ma = sma(c, YEAR - 5), ms = []; for (let i = 1; i < N; i++) if (bars[i][0].slice(0, 7) !== bars[i - 1][0].slice(0, 7)) ms.push(i);
  let at = null; const lit = level && bars.map((_, i) => at = level[i] ?? at), low = i => c[i] <= top[i] * DIP, first = ms.findIndex(i => i > YEAR && (!lit || lit[i - 1] != null)); if (first < 0) return null; // 某天沒有燈號就沿用前一天的
  const Y = spans.find(y => ms.length - first - y * 12 >= MIN); if (!Y) return null;
  // 一段時間：in(月份) 是每個月初拿到幾份；want(i, 現金, 股票現值, 月份) 回傳這天開盤要把股票調到值多少，null 是不動
  function run(k, put, want) {
    const s = ms[k], e = ms[k + Y * 12]; let cash = 0, unit = 0, all = 0, hurt = 0, m = -1, nx = k;
    for (let i = s; i < e; i++) {
      if (i === ms[nx]) { m++; nx++; const p = put(m); cash += p; all += p; }
      const t = want(i, cash, unit * o[i], m, i === ms[nx - 1]); if (t != null) { const g = t - unit * o[i]; if (g > 1e-9) { const pay = Math.min(cash, g * (1 + IN)); cash -= pay; unit += pay / (1 + IN) / o[i]; } else if (g < -1e-9) { cash -= g * (1 - OUT); unit += g / o[i]; } }
      hurt = Math.min(hurt, (cash + unit * c[i]) / all - 1);
    }
    return [cash + unit * c[e - 1], hurt];
  }
  const every = 1e12, once = m => m ? 0 : 1, month = () => 1; // every：有多少現金就全買
  let was = null; const turn = (w, all) => { if (w === was) return null; was = w; return all * w; };
  // 每月只挑一天買：那個月收盤最低（最高）的那天，用收盤價成交。沒有人事先知道是哪一天，只拿來看「挑日子」差多少
  const pick = (k, best) => { const s = Y * 12, e = ms[k + s] - 1; let u = 0, hurt = 0; for (let j = 0; j < s; j++) { let x = ms[k + j]; for (let i = x; i < ms[k + j + 1]; i++) if (best ? c[i] < c[x] : c[i] > c[x]) x = i; for (let i = ms[k + j]; i < ms[k + j + 1]; i++) { if (i === x) u += 1 / (1 + IN) / c[i]; hurt = Math.min(hurt, (u * c[i] + (i < x ? 1 : 0)) / (j + 1) - 1); } } return [u * c[e], hurt]; };
  // 一筆錢：一次買完、分 12 個月、等跌兩成才買、站上年線才抱、照燈號調整
  const SUM = { once: () => (i, a) => a ? every : null, split: () => (i, a, h, m, on) => on && m < 12 ? h + a / (12 - m) / (1 + IN) : null, dip: () => (i, a) => a && low(i - 1) ? every : null, ma: () => { was = null; return (i, a, h) => turn(c[i - 1] > ma[i - 1] ? 1 : 0, a + h); }, ...(lit && { lamp: () => { was = null; return (i, a, h) => turn(cap[lit[i - 1]] / 100, a + h); } }) };
  // 每月存錢：每月固定買、平常買一半（跌兩成時把留的一半也買進）、存著等跌兩成才買、跌兩成就停扣（漲回來再補買）、黃燈以上才買
  const DCA = { dca: () => (i, a) => a ? every : null, half: () => { let safe = 0; return (i, a, h, m, on) => { if (low(i - 1)) { safe = 0; return every; } if (!on) return null; safe += 0.5; return h + Math.max(0, a - safe) / (1 + IN); }; }, dip: () => (i, a) => a && low(i - 1) ? every : null, stop: () => (i, a) => a && !low(i - 1) ? every : null, ...(lit && { lamp: () => (i, a) => a && lit[i - 1] >= 2 ? every : null }) };
  const starts = []; for (let k = first; k + Y * 12 < ms.length; k++) starts.push(k);
  function table(W, put, rate, extra = {}) {
    const ids = Object.keys(W), R = Object.fromEntries(ids.map(id => [id, starts.map(k => run(k, put, W[id]()))])); for (const id in extra) R[id] = starts.map(k => extra[id](k));
    const best = starts.map((_, j) => ids.reduce((a, b) => R[b][j][0] > R[a][j][0] * (1 + 1e-9) ? b : a)), base = ids[0];
    return Object.keys(R).map(id => { const v = R[id].map(x => x[0]), g = v.map(rate).sort((a, b) => a - b), n = v.length; return { id, mid: r1(g[n >> 1]), low: r1(g[0]), high: r1(g[n - 1]), hurt: r1(Math.min(...R[id].map(x => x[1]))), ...(id in W ? { top: Math.round(best.filter(b => b === id).length / n * 100) } : {}), ...(id === base ? {} : { beat: Math.round(v.filter((x, j) => x > R[base][j][0]).length / n * 100) }) }; });
  }
  return { years: Y, n: starts.length, from: bars[ms[starts[0]]][0], to: bars[ms[starts.at(-1) + Y * 12] - 1][0], once: table(SUM, once, v => v ** (1 / Y) - 1), dca: table(DCA, month, v => yearly(Y * 12, v), { lo: k => pick(k, true), hi: k => pick(k, false) }) };
}
