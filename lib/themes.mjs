// 族群的詳細資料：族群 K 線、資金占比、法人買賣、體質統計與機率。純函式，結果交給 emit 輸出。
import { enrich, mean, quantile, volatility } from '../web/core/indicators.js';
import { forecast, STOCK_HORIZONS } from '../web/core/forecast.js';
import { settle, themeSeries, themeBars, themeScore, themeBacktest } from '../web/core/themes.js';
import { pack } from '../web/core/kbars.js';
import { THEMES, GROUPS } from './universe.mjs';

const rd = d => { const k = 10 ** d; return v => v == null || !Number.isFinite(v) ? null : Math.round(v * k) / k; }, r0 = rd(0), r1 = rd(1), r2 = rd(2), r3 = rd(3), yi = v => v == null ? null : v / 1e8;
const mid = a => { const v = a.filter(x => x != null); return v.length >= 3 ? r1(quantile(v, 0.5)) : null; }, sum = (a, k) => { const v = a.map(x => x[k]).filter(x => x != null); return v.length ? r2(v.reduce((s, x) => s + x, 0)) : null; };
const trim = a => { const i = a.findIndex(v => v != null); return i < 0 ? null : a.slice(i); };

// 逐日累計每個族群的法人買賣超（億元）、站上季線家數，在個股一檔一檔處理時呼叫
export function collector(W) {
  const z = {}, of = t => z[t] ??= { f: new Float64Array(W), t: new Float64Array(W), d: new Float64Array(W), c: new Uint16Array(W), up: new Uint16Array(W), tot: new Uint16Array(W), has: 0 };
  return { z, above(t, i, up) { const x = of(t); x.tot[i]++; if (up) x.up[i]++; }, inst(t, i, close, f, tr, d) { const x = of(t); x.f[i] += f * close / 1e8; x.t[i] += tr * close / 1e8; x.d[i] += d * close / 1e8; x.c[i]++; }, member(t) { of(t).has++; } };
}

// al：成分股的對齊價量；C：collector；rows：總表每檔的欄位；us：美股表；idxW、totW：大盤收盤與成交金額
export function composeThemes({ al, dates, idxW, totW, C, rows, us, drift, last }, emit) {
  const W = dates.length, usBy = Object.fromEntries(us.map(u => [u.id, u])), gname = Object.fromEntries(GROUPS);
  const TS = THEMES.map(t => { const m = t.stocks.map(x => al[x.id]).filter(Boolean); return { t, m, ...themeSeries(m, W) }; }).filter(x => x.m.length), rank = TS.filter(x => x.t.id !== 'etf');
  const SC = settle(TS.map(({ t, idx, amt }) => t.id === 'etf' ? null : themeScore({ idx, amt }, idxW, totW, W - 1)));
  const light = TS.map(({ t, idx, amt, m }, at) => {
    const etf = t.id === 'etf', sc = SC[at], mem = m.map(x => rows[x.id]).filter(Boolean), base = idx.at(-61), z = C.z[t.id], pc = n => idx.at(-1 - n) ? r1((idx.at(-1) / idx.at(-1 - n) - 1) * 100) : null;
    const list = m.map(x => { const r = rows[x.id] || {}; return { id: x.id, name: r.name || x.id, chg: r.chg ?? null, amt: r.amt ?? 0 }; }).sort((a, b) => b.amt - a.amt).map(({ amt: _, ...x }) => x);
    const out = { id: t.id, group: t.group, order: THEMES.indexOf(t), name: t.name, note: t.note, ...(sc ? Object.fromEntries(Object.entries(sc).map(([k, v]) => [k, typeof v === 'number' ? r2(v) : v])) : {}), chg: r2((idx.at(-1) / idx.at(-2) - 1) * 100), r5: pc(5), r20: pc(20), r60: pc(60), f5: sum(mem, 'f5'), t5: sum(mem, 't5'), n: mem.length, up: mem.filter(r => r.chg > 0).length, pe: etf ? null : mid(mem.map(r => r.pe)), rc: etf ? null : mid(mem.map(r => r.rc)), pass: etf ? null : mem.filter(r => r.ok2).length, spark: base ? idx.slice(-61).map(v => r1(v / base * 100)) : [], d10: idx.slice(-10).map((v, k, a) => { const p = k ? a[k - 1] : idx.at(-11); return p ? r2((v / p - 1) * 100) : null; }), members: list };
    // 詳細檔
    const bars = themeBars(m, dates), ax = enrich(bars), n = bars.length, c = ax.close.at(-1), share = amt.map((v, i) => totW[i] ? r3(v / totW[i] * 100) : null), enough = z && z.has >= 2 ? k => z.c[k] >= Math.max(2, Math.ceil(z.has * 0.6)) : () => false, flow = k => z ? trim(Array.from(z[k], (v, i) => enough(i) ? r2(v) : null)) : null, tbr = z ? trim(Array.from(z.up, (v, i) => z.tot[i] >= Math.max(3, m.length * 0.5) ? r0(v / z.tot[i] * 100) : null)) : null;
    const pair = []; for (let i = W - 250; i < W; i++) if (i > 0 && idx[i] && idx[i - 1] && idxW[i - 1]) pair.push([Math.log(idx[i] / idx[i - 1]), Math.log(idxW[i] / idxW[i - 1])]); const my = mean(pair.map(p => p[0])), mx = mean(pair.map(p => p[1])), cov = pair.reduce((s, p) => s + (p[0] - my) * (p[1] - mx), 0), vx = pair.reduce((s, p) => s + (p[1] - mx) ** 2, 0), vy = pair.reduce((s, p) => s + (p[0] - my) ** 2, 0);
    const yr = ax.close.slice(-240); let peak = 0, mdd = 0; for (const v of yr) { peak = Math.max(peak, v); mdd = Math.min(mdd, v / peak - 1); } const v120 = volatility(ax.close, 120).at(-1), rev = mem.filter(r => r.rev != null && r.ry != null && r.ry > -100), rs = rev.reduce((s, r) => s + r.rev, 0), rp = rev.reduce((s, r) => s + r.rev / (1 + r.ry / 100), 0);
    if (n >= 62) {
      emit(`s/T_${t.id}`, { id: t.id, theme: true, etf, ...Object.fromEntries(Object.entries(out).filter(([k]) => !['spark', 'members', 'd10'].includes(k))), gname: gname[t.group], up: t.up, dn: t.dn, see: t.see, nUp: out.up, us: t.us.map(id => usBy[id]).filter(Boolean).map(u => ({ id: u.id, name: u.name, chg: u.chg, r20: u.r20 })), rel: t.rel.map(id => { const x = THEMES.find(q => q.id === id); return x && { id, name: x.name }; }).filter(Boolean), mem: list.map(x => [x.id, t.stocks.find(q => q.id === x.id).desc]), asOf: dates[W - 1], from: bars[0][0], c: r2(c), r240: pc(240), ma20: r2(ax.ma20.at(-1)), ma60: r2(ax.ma60.at(-1)), ma240: r2(ax.ma240.at(-1)), hi: r2(Math.max(...yr)), lo: r2(Math.min(...yr)),
        above: tbr?.at(-1) ?? null, loss: etf ? null : mem.filter(r => r.epsTTM != null && r.epsTTM <= 0).length, gm: etf ? null : mid(mem.map(r => r.gm)), roe: etf ? null : mid(mem.map(r => r.roe)), debt: etf ? null : mid(mem.map(r => r.debt)), yd: mid(mem.map(r => r.yd)), pb: etf ? null : mid(mem.map(r => r.pb)), revSum: rev.length >= 3 ? r1(rs) : null, revYoY: rev.length >= 3 && rp > 0 ? r1((rs / rp - 1) * 100) : null, amt: r1(yi(amt.at(-1))), cap: r0(mem.reduce((s, r) => s + (r.cap || 0), 0)) || null,
        f1: sum(mem, 'f1'), t1: sum(mem, 't1'), f20: sum(mem, 'f20'), t20: sum(mem, 't20'), instN: mem.filter(r => r.f5 != null).length, vol: v120 ? r0(v120 * Math.sqrt(245) * 100) : null, mdd: r1(mdd * 100), beta: vx ? r2(cov / vx) : null, corr: vx && vy ? r2(cov / Math.sqrt(vx * vy)) : null, warn: mem.filter(r => r.w && /punish|alter|stop|near|notice/.test(r.w)).length, fc: n > 800 ? forecast(ax, { drift, horizons: STOCK_HORIZONS }) : null });
      emit(`k/T_${t.id}`, { id: t.id, theme: true, name: t.name, k: pack(bars, { scale: 100 }), ...Object.fromEntries(Object.entries({ f: flow('f'), t: flow('t'), d: flow('d'), wt: trim(share), tbr }).filter(([, v]) => v?.length)) });
    }
    return out;
  }).sort((a, b) => (b.raw ?? -1e9) - (a.raw ?? -1e9));
  return { list: light, bt: themeBacktest(rank, idxW, totW) };
}
