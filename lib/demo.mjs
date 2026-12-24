// 示意資料：只用來在沒有網路時檢查畫面與跑測試。數字全部是亂數，不是行情；畫面會一直顯示「示意資料」橫幅。
import { THEMES, US } from './universe.mjs';
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const gauss = r => Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r());
export const weekdaysBack = (end, n) => { const out = []; for (let t = Date.parse(end + 'T00:00:00Z'); out.length < n; t -= 864e5) { const w = new Date(t).getUTCDay(); if (w && w < 6) out.unshift(new Date(t).toISOString().slice(0, 10)); } return out; };
export function walk(r, dates, start, vol, mkt = null, beta = 1, drift = 0.0003) { let c = start, reg = 0; const bars = []; dates.forEach((d, i) => { if (r() < 0.01) reg = gauss(r) * 0.0012; const ret = drift + reg + (mkt ? beta * mkt[i] : 0) + gauss(r) * vol, o = c * (1 + gauss(r) * vol * 0.3), n = c * Math.exp(Math.max(-0.1, Math.min(0.095, ret))); bars.push([d, o, Math.max(o, n) * (1 + r() * vol * 0.6), Math.min(o, n) * (1 - r() * vol * 0.6), n, Math.round(2e6 * (0.6 + r()) * (1 + Math.abs(ret) * 30))]); c = n; }); return bars; }
export function demo(end = '2026-12-24', { days = 3200, stocks = Infinity } = {}) {
  const r = rng(7), dates = weekdaysBack(end, days), twii = walk(r, dates, 9000, 0.009), mret = twii.map((b, i) => i ? Math.log(b[4] / twii[i - 1][4]) : 0), D = f => Object.fromEntries(dates.map((d, i) => [d, f(i)])), raw = { demo: true, generatedAt: new Date().toISOString(), twii, amount: D(i => 3.5e11 * (0.8 + r() * 0.5) * (1 + Math.abs(mret[i]) * 15)), totalInst: D(i => ({ f: mret[i] * 1.2e12 + gauss(r) * 8e9, t: gauss(r) * 2e9, d: gauss(r) * 3e9 })) };
  let m = 3e11, o = -20000; raw.margin = D(i => (m *= 1 + mret[i] * 0.5 + gauss(r) * 0.003)); raw.futOI = D(() => (o = o * 0.98 - 400 + gauss(r) * 2500));
  raw.us = { SOX: walk(r, dates, 3000, 0.012, mret, 0.8), VIX: dates.map((d, i) => { const v = 15 + Math.abs(mret[i]) * 500 + r() * 4; return [d, v, v, v, v, 0]; }), TWD: walk(r, dates, 31, 0.002, null, 1, 0), SPX: walk(r, dates, 2500, 0.007, mret, 0.4), IXIC: walk(r, dates, 9000, 0.009, mret, 0.5), TSM: walk(r, dates, 60, 0.014, mret, 1) };
  raw.list = []; raw.quotes = {}; raw.val = {}; raw.rev = {}; raw.eps = {}; raw.marginStock = {}; raw.news = {}; raw.bars = {}; raw.inst = {}; raw.usBars = {};
  const ids = THEMES.flatMap(t => t.stocks.map(s => [t, s])).slice(0, stocks), idates = dates.slice(-60); for (const d of idates) raw.inst[d] = {};
  for (const [t, s] of ids) {
    if (raw.bars[s.id]) continue; const etf = t.id === 'etf', b = walk(r, dates, 20 + r() * 200, etf ? 0.004 : 0.012 + r() * 0.012, mret, etf ? 0.9 : 0.6 + r() * 0.8), l = b.at(-1), p = b.at(-2); raw.bars[s.id] = { bars: b, adj: b.map(x => x[4]) };
    raw.quotes[s.id] = { date: end, name: s.name, o: l[1], h: l[2], l: l[3], c: l[4], v: l[5], amt: l[4] * l[5], chg: l[4] - p[4], mk: '上市' }; for (const d of idates) raw.inst[d][s.id] = [Math.round(gauss(r) * 2e5), Math.round(gauss(r) * 8e4), Math.round(gauss(r) * 4e4)];
    if (etf) continue; const loss = r() < 0.15, sales = 1e9 * (1 + r() * 50); raw.list.push({ id: s.id, name: s.name, industry: t.id === 'fin' ? '金融保險業' : '半導體業', market: '上市' });
    raw.val[s.id] = { pe: loss ? null : 8 + r() * 45, pb: 1 + r() * 5, yield: r() * 6 }; raw.rev[s.id] = { ym: '11511', rev: sales / 9, yoy: gauss(r) * 25 + 8, mom: gauss(r) * 8, cum: sales, cumYoY: gauss(r) * 22 + 8 }; raw.eps[s.id] = { year: 115, q: 3, eps: loss ? -1 : 2 + r() * 10, sales, opIncome: sales * (loss ? -0.05 : 0.12), preTax: sales * (loss ? -0.04 : 0.14), netIncome: sales * (loss ? -0.04 : 0.11) }; raw.marginStock[s.id] = { bal: 5000 * r(), prev: 5000 * r(), limit: 20000, short: 100 };
  }
  for (const u of US) { const b = walk(r, dates, 50 + r() * 300, 0.015, mret, 0.6); raw.usBars[u.id] = { bars: b, adj: b.map(x => x[4]) }; }
  return raw;
}
