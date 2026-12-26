// VIX 恐慌指數準不準：拿來抓買賣點、拿來看風險，各驗一次。每次更新資料都重算。純函式。
// 結論（2026-12）：抓買賣點沒有一種做法過關，所以不放進買賣判斷；看「接下來會不會大跌」有用，用來提醒美股的風險。
import { mean, sma } from './indicators.js';

export const MARKETS = [['SPX', '標普 500'], ['IXIC', '那斯達克'], ['TWII', '台股']];
export const ZONES = [[0, 15, '低於 15'], [15, 20, '15 到 20'], [20, 25, '20 到 25'], [25, 30, '25 到 30'], [30, 1e9, '30 以上']];
export const zoneOf = v => ZONES.findIndex(([a, b]) => v >= a && v < b);
// 市面上常見的用法。門檻都用整數，先寫好才開始算，沒有挑過
const calm = (c, k, n, v) => c.slice(k - n, k).every(x => x < v), top = (c, k, n) => Math.max(...c.slice(k - n + 1, k + 1));
export const USES = [
  { id: 'b30', side: 'buy', name: '衝上 30 就買', on: (c, k) => c[k] >= 30 && calm(c, k, 20, 30) }, { id: 'b40', side: 'buy', name: '衝上 40 就買', on: (c, k) => c[k] >= 40 && calm(c, k, 20, 40) },
  { id: 'd25', side: 'buy', name: '超過 30 之後，退回 25 以下才買', on: (c, k) => c[k] < 25 && c[k - 1] >= 25 && top(c, k, 60) >= 30 }, { id: 'd20', side: 'buy', name: '超過 30 之後，退回 20 以下才買', on: (c, k) => c[k] < 20 && c[k - 1] >= 20 && top(c, k, 60) >= 30 },
  { id: 's20', side: 'sell', name: '升破 20 就賣', on: (c, k) => c[k] >= 20 && calm(c, k, 20, 20) }, { id: 's25', side: 'sell', name: '升破 25 就賣', on: (c, k) => c[k] >= 25 && calm(c, k, 20, 25) },
  { id: 'j20', side: 'sell', name: '一天跳升 20% 就賣', on: (c, k) => c[k] / c[k - 1] >= 1.2 }, { id: 'l12', side: 'sell', name: '低於 12（太安逸）就賣', on: (c, k) => c[k] < 12 && c.slice(k - 20, k).every(x => x >= 12) },
];
export const STAYS = [['all', '一直抱著'], ['v20', 'VIX 20 以上就空手'], ['v25', 'VIX 25 以上就空手'], ['v30', 'VIX 30 以上就空手'], ['ma', '跌破 200 日線就空手']];
export const HOLD = 60, SOON = 20, FALL = -0.05, LEAST = 10, GAP = 20, FROM = 260, COST = { TWII: 0.0015 };
const r1 = v => Math.round(v * 1000) / 10;

// bars：[日期, 開, 高, 低, 收, 量]。訊號只用已經看得到的 VIX 收盤，進場一律用之後第一個開盤
export function vixTest(src) {
  const V = src.VIX; if (!(V?.length > 1000)) return null; const vc = V.map(b => b[4]), out = {};
  const fires = USES.map(u => { const l = []; for (let k = 60; k < V.length; k++) if (u.on(vc, k) && k - (l.at(-1) ?? -99) >= GAP) l.push(k); return l; });
  for (const [key, name] of MARKETS) {
    const B = src[key], n = B?.length; if (!(n > 1500)) continue; const cost = COST[key] ?? 0.0005, seen = new Array(n).fill(-1); let j = -1; for (let i = 0; i < n; i++) { while (j + 1 < V.length && V[j + 1][0] < B[i][0]) j++; seen[i] = j; }
    const ok = i => i > FROM && B[i][1] > 0 && seen[i] >= 60, gain = i => i + HOLD < n ? B[i + HOLD][4] / B[i][1] - 1 : null, deep = i => { if (i + SOON >= n) return null; let lo = 0; for (let k = i; k <= i + SOON; k++) lo = Math.min(lo, B[k][3] / B[i][1] - 1); return +(lo <= FALL); };
    const days = B.map((_, i) => i).filter(ok), G = days.map(gain).filter(v => v != null), base = mean(G), D = days.map(i => [deep(i), zoneOf(vc[seen[i]])]).filter(x => x[0] != null), mid = B[days[days.length >> 1]][0];
    // 每一種用法：做過幾次、之後 60 天平均比平常多幾個百分點、前後半段各是多少、是不是運氣
    const sig = USES.map((u, x) => {
      const at = fires[x].map(k => { let lo = 0, hi = n; while (lo < hi) { const m = (lo + hi) >> 1; if (B[m][0] > V[k][0]) hi = m; else lo = m + 1; } return lo; }).filter(i => i < n && ok(i) && gain(i) != null), g = at.map(i => gain(i) - base), m = mean(g), half = [g.filter((_, k) => B[at[k]][0] < mid), g.filter((_, k) => B[at[k]][0] >= mid)].map(l => l.length ? mean(l) : null), sd = Math.sqrt(g.reduce((s, v) => s + (v - m) ** 2, 0) / Math.max(1, g.length - 1)), t = g.length > 1 && sd ? m / (sd / Math.sqrt(g.length)) : 0, w = u.side === 'buy' ? 1 : -1;
      return g.length ? { id: u.id, n: g.length, x: r1(m), half: half.map(v => v == null ? null : r1(v)), t: Math.round(t * 10) / 10, ok: g.length >= LEAST && t * w >= 2 && half.every(v => v != null && v * w > 0) } : { id: u.id, n: 0, ok: false };
    });
    // 整段照做：昨天收盤決定今天開盤要不要在場
    const c = B.map(b => b[4]), ma = sma(c, 200), want = { all: () => 1, v20: i => +(vc[seen[i]] < 20), v25: i => +(vc[seen[i]] < 25), v30: i => +(vc[seen[i]] < 30), ma: i => +(c[i - 1] >= ma[i - 1]) }, years = (Date.parse(B.at(-1)[0]) - Date.parse(B[days[0]][0])) / 864e5 / 365.25;
    const stay = STAYS.map(([id]) => { let eq = 1, pk = 1, dd = 0, on = null, k = 0; for (const i of days) { const w = want[id](i); if (on) eq *= B[i][1] / B[i - 1][4]; if (on != null && w !== on) { eq *= 1 - cost; k++; } on = w; if (on) eq *= B[i][4] / B[i][1]; pk = Math.max(pk, eq); dd = Math.min(dd, eq / pk - 1); } return [id, r1(eq ** (1 / years) - 1), r1(dd), Math.round(k / years * 10) / 10]; });
    out[key] = { name, from: B[days[0]][0], up: r1(base), fall: r1(mean(D.map(x => x[0]))), zone: ZONES.map((_, z) => { const l = D.filter(x => x[1] === z).map(x => x[0]); return l.length < 60 ? null : [l.length, r1(mean(l))]; }), sig, stay };
  }
  return Object.keys(out).length ? { asOf: V.at(-1)[0], v: vc.at(-1), mk: out, ok: Object.entries(out).flatMap(([k, m]) => m.sig.filter(s => s.ok).map(s => [k, s.id])) } : null;
}

// 美股自己的大盤狀況：標普 500、那斯達克在不在 200 日線上，VIX 落在哪一區。
// lv 給美股的買賣判斷用：標普 500 跌破 200 日線時，條件再好也先觀察（和台股看燈號同一個道理）
export function usMarket(src, T) {
  const at = k => { const B = src[k]; if (!(B?.length >= 200)) return null; const c = B.at(-1)[4], m = mean(B.slice(-200).map(b => b[4])); return { c: +c.toFixed(2), ma: +m.toFixed(2), gap: r1(c / m - 1), up: c >= m, d: B.at(-1)[0] }; }, spx = at('SPX'), v = src.VIX?.at(-1), z = v ? zoneOf(v[4]) : -1, m = T?.mk.SPX;
  return spx ? { lv: spx.up ? 2 : 1, spx, ixic: at('IXIC'), vix: v ? { v: +v[4].toFixed(1), d: v[0], z, fall: m?.zone[z]?.[1] ?? null, base: m?.fall ?? null } : null } : null;
}
