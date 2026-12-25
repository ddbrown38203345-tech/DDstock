// 把原始資料算成畫面要用的 JSON。純函式：同樣的輸入一定得到同樣的結果，方便測試與檢查。
import { sma, mean, quantile } from '../web/core/indicators.js';
import { enrich } from '../web/core/indicators.js';
import { forecast, validate, HORIZONS, STOCK_HORIZONS } from '../web/core/forecast.js';
import { series, SIGNALS, BLOCKS, LEVELS, scoreAt, levels, signalStats, levelStats, backtest } from '../web/core/market.js';
import { analyze, qualify } from '../web/core/stock.js';
import { themeSeries, themeScore, themeBacktest } from '../web/core/themes.js';
import { THEMES, US } from './universe.mjs';

const r2 = v => v == null || !Number.isFinite(v) ? null : Math.round(v * 100) / 100, r1 = v => v == null || !Number.isFinite(v) ? null : Math.round(v * 10) / 10;
const deep = o => typeof o === 'number' ? (Number.isFinite(o) ? Math.round(o * 1e4) / 1e4 : null) : Array.isArray(o) ? o.map(deep) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, deep(v)])) : o;
const yi = v => v == null ? null : v / 1e8;
const say = (v, d = 0) => Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });

// 美股收盤晚於台股：歷史一律用「台股當天以前」的美股收盤，最後一天才用目前拿得到的最新值
function alignUS(bars, dates) {
  if (!bars?.length) return null; const out = []; let k = 0;
  for (const d of dates) { while (k < bars.length && bars[k][0] < d) k++; out.push(k ? bars[k - 1][4] : null); }
  out[out.length - 1] = bars.at(-1)[4]; return out;
}
const byDate = (m, dates) => m && Object.keys(m).length ? dates.map(d => m[d] ?? null) : null;

export function compose(raw) {
  const out = {}, twii = raw.twii, dates = twii.map(b => b[0]), n = dates.length, last = dates[n - 1];
  const themeOf = {}; for (const t of THEMES) for (const s of t.stocks) (themeOf[s.id] ??= []).push(t);
  const meta = {}; for (const r of raw.list) meta[r.id] = r;
  const desc = {}; for (const t of THEMES) for (const s of t.stocks) desc[s.id] = s;

  // ── 對齊個股到大盤交易日（只取最近 1500 日供廣度與族群使用）──
  const W = Math.min(n, 1500), wd = dates.slice(-W), al = {};
  for (const [id, x] of Object.entries(raw.bars)) {
    const m = new Map(x.bars.map((b, i) => [b[0], i])); let p = null;
    const close = wd.map(d => { const i = m.get(d); if (i != null) p = x.adj[i]; return p; }), amount = wd.map(d => { const i = m.get(d); return i == null ? 0 : x.bars[i][4] * x.bars[i][5]; });
    al[id] = { id, close, amount };
  }
  const breadth = new Array(n).fill(null), mas = Object.values(al).filter(a => !/^00/.test(a.id)).map(a => ({ c: a.close, m: sma(a.close.map(v => v ?? 0), 60), s: a.close.findIndex(v => v != null) }));
  for (let i = 60; i < W; i++) { let up = 0, t = 0; for (const a of mas) if (a.s >= 0 && i - a.s >= 60) { t++; if (a.c[i] > a.m[i]) up++; } if (t >= 40) breadth[n - W + i] = up / t * 100; }

  // ── 大盤 ──
  const M = {
    date: dates, open: twii.map(b => b[1]), high: twii.map(b => b[2]), low: twii.map(b => b[3]), close: twii.map(b => b[4]),
    amount: byDate(raw.amount, dates), foreign: byDate(raw.totalInst && Object.fromEntries(Object.entries(raw.totalInst).map(([d, v]) => [d, v.f])), dates),
    margin: byDate(raw.margin, dates), futOI: byDate(raw.futOI, dates), breadth,
    sox: alignUS(raw.us?.SOX, dates), vix: alignUS(raw.us?.VIX, dates), twd: alignUS(raw.us?.TWD, dates),
  };
  const s = series(M), lv = levels(s), i = n - 1, now = scoreAt(s, i), level = lv.level[i], L = LEVELS[level], stats = signalStats(s);
  const signals = SIGNALS.map(g => { const on = g.on(s, i); let since = 0; if (on) for (let j = i; j >= 0 && g.on(s, j); j--) since++; return { id: g.id, side: g.side, name: g.name, why: g.why, on, since, val: on == null ? null : g.val(s, i), st: stats[g.id] }; });
  const X = enrich(twii), fc = forecast(X), val = validate(X), lvStat = levelStats(s, lv.level);
  const bt = backtest(s, lv.level);
  const drift = Math.log(twii[i][4] / twii[245][4]) / (i - 245);

  // ── 族群 ──
  const idxW = M.close.slice(-W), totW = M.amount ? M.amount.slice(-W).map(v => v || 0) : wd.map((_, k) => Object.values(al).reduce((a, x) => a + x.amount[k], 0));
  if (!totW[W - 1]) totW[W - 1] = totW[W - 2];
  const instDates = Object.keys(raw.inst || {}).sort(), i5 = instDates.slice(-5), i20 = instDates.slice(-20);
  const px = id => raw.quotes[id]?.c ?? raw.bars[id]?.bars.at(-1)[4] ?? 0;
  const instAmt = (id, ds, k) => ds.reduce((a, d) => { const r = raw.inst[d][id]; return a + (r ? (k == null ? r[0] + r[1] + r[2] : r[k]) : 0); }, 0) * px(id);
  const TS = THEMES.filter(t => t.id !== 'etf').map(t => ({ t, ...themeSeries(t.stocks.map(x => al[x.id]).filter(Boolean), W) }));
  const themes = TS.map(({ t, idx, amt }) => {
    const sc = themeScore({ idx, amt }, idxW, totW, W - 1), base = idx.at(-61);
    const mem = t.stocks.filter(x => al[x.id]).map(x => { const c = al[x.id].close; return { id: x.id, name: meta[x.id]?.name || x.name, chg: r2(raw.quotes[x.id]?.chg != null ? raw.quotes[x.id].chg / (raw.quotes[x.id].c - raw.quotes[x.id].chg) * 100 : (c.at(-1) / c.at(-2) - 1) * 100), r20: r1((c.at(-1) / c.at(-21) - 1) * 100), amt: r2(yi(raw.quotes[x.id]?.amt ?? al[x.id].amount.at(-1))), f5: r2(yi(instAmt(x.id, i5, 0))), t5: r2(yi(instAmt(x.id, i5, 1))) }; }).sort((a, b) => b.amt - a.amt);
    return { id: t.id, order: THEMES.indexOf(t), name: t.name, note: t.note, ...deep(sc || {}), chg: r2((idx.at(-1) / idx.at(-2) - 1) * 100), f5: r2(mem.reduce((a, m) => a + m.f5, 0)), t5: r2(mem.reduce((a, m) => a + m.t5, 0)), spark: base ? idx.slice(-61).map(v => r1(v / base * 100)) : [], members: mem };
  }).sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
  const themeBT = themeBacktest(TS, idxW, totW);

  // ── 個股 ──
  const idxClose = M.close, stockVal = {}, deepIds = Object.keys(raw.bars), deepRow = {}, files = {};
  const fundOf = id => { const v = raw.val[id] || {}, r = raw.rev[id] || {}, e = raw.eps[id] || {}, c = px(id); return { industry: meta[id]?.industry, pe: v.pe ?? null, pb: v.pb ?? null, yield: v.yield ?? null, epsTTM: v.pe > 0 ? r2(c / v.pe) : raw.val[id] ? 0 : null, epsYear: e.year ?? null, epsQ: e.q ?? null, eps: e.eps ?? null, opIncome: e.opIncome ?? null, preTax: e.preTax ?? null, netIncome: e.netIncome ?? null, sales: e.sales ?? null, ym: r.ym ?? null, rev: r.rev ?? null, revYoY: r.yoy ?? null, revMoM: r.mom ?? null, revCumYoY: r.cumYoY ?? null }; };
  const sample = deepIds.filter(id => raw.bars[id].bars.length > 2000 && !/^00/.test(id)).filter((_, k, a) => k % Math.max(1, Math.floor(a.length / 45)) === 0);
  for (const id of deepIds) {
    const b = raw.bars[id], etf = /^00/.test(id), bars = b.bars, adjBars = bars.map((r, k) => { const f = b.adj[k] / r[4]; return [r[0], r[1] * f, r[2] * f, r[3] * f, b.adj[k], r[5]]; });
    const inst = instDates.map(d => { const r = raw.inst[d][id]; return r ? [d, ...r] : [d, 0, 0, 0]; }).filter(r => r[0] <= bars.at(-1)[0]);
    const fund = etf ? {} : fundOf(id), mg = raw.marginStock[id] || null, a = analyze({ bars, inst: instDates.length ? inst : [], fund, margin: mg, index: idxClose, level });
    const nm = meta[id]?.name || raw.quotes[id]?.name || desc[id]?.name || id;
    if (!a.ok) { files[`s/${id}`] = { id, name: nm, ok: false, reason: a.reason, bars: bars.map(r => deep(r)) }; continue; }
    const ax = enrich(adjBars), fr = etf || bars.length > 800 ? forecast(ax, { drift, horizons: etf ? HORIZONS : STOCK_HORIZONS }) : null;
    if (sample.includes(id)) for (const v of validate(ax, { horizons: STOCK_HORIZONS.filter(h => [5, 20, 120].includes(h.h)), step: 40, start: 1000, drift })) if (v.ok) { const z = stockVal[v.h] ??= { h: v.h, label: v.label, dd: v.dd, n: 0, ds: 0, db: 0, cov: 0 }; for (const q of ['n', 'ds', 'db']) z[q] += v[q]; z.cov += v.coverage * v.n; }
    deepRow[id] = { score: r1(a.score), tech: r1(a.tech), chip: r1(a.chip), basic: r1(a.basic), risk: r1(a.risk), act: a.act, title: a.title, r20: r1(a.r20), r60: r1(a.r60), d60: r1(a.d60) };
    files[`s/${id}`] = deep({ id, name: nm, etf, ok: true, market: meta[id]?.market || raw.quotes[id]?.mk || '', industry: meta[id]?.industry || (etf ? 'ETF' : ''), themes: (themeOf[id] || []).map(t => ({ id: t.id, name: t.name, note: t.note })), desc: desc[id]?.desc || '', asOf: bars.at(-1)[0], bars: bars.slice(-520), inst: instDates.length ? inst.slice(-60) : [], margin: mg, fund, a, fc: fr, news: raw.news[id] || [] });
  }
  const themeId = id => (themeOf[id] || [])[0]?.id || '';
  const li = instDates.at(-1), rows = Object.keys(raw.quotes).filter(id => meta[id] || deepRow[id]).map(id => { const q = raw.quotes[id], f = fundOf(id), d = deepRow[id]; return { id, name: meta[id]?.name || q.name, ind: meta[id]?.industry || 'ETF', mk: meta[id]?.market || q.mk, th: themeId(id), c: q.c, chg: r2(q.chg != null && q.c !== q.chg ? q.chg / (q.c - q.chg) * 100 : null), amt: r2(yi(q.amt)), pe: f.pe, pb: f.pb, yd: f.yield, epsTTM: f.epsTTM, op: r2(yi(f.opIncome)), pt: r2(yi(f.preTax)), ni: r2(yi(f.netIncome)), rev: r2(yi(f.rev)), ry: r1(f.revYoY), rc: r1(f.revCumYoY), f1: li ? r2(yi(instAmt(id, [li], 0))) : null, t1: li ? r2(yi(instAmt(id, [li], 1))) : null, f5: li ? r2(yi(instAmt(id, i5, 0))) : null, t5: li ? r2(yi(instAmt(id, i5, 1))) : null, ...(d ? { d } : {}) }; });

  // ── 產業資金（全市場當日）──
  const ind = {}; for (const r of rows) { if (r.ind === 'ETF') continue; const z = ind[r.ind] ??= { name: r.ind, amt: 0, w: 0, up: 0, dn: 0, inst: 0, top: [] }; z.amt += r.amt; z.w += (r.chg || 0) * r.amt; r.chg > 0 ? z.up++ : r.chg < 0 ? z.dn++ : 0; z.inst += (r.f1 || 0) + (r.t1 || 0); z.top.push(r); }
  const industries = Object.values(ind).map(z => ({ name: z.name, amt: r1(z.amt), chg: r2(z.amt ? z.w / z.amt : 0), up: z.up, dn: z.dn, inst: r1(z.inst), top: z.top.sort((a, b) => b.amt - a.amt).slice(0, 6).map(r => ({ id: r.id, name: r.name, chg: r.chg, amt: r.amt })) })).sort((a, b) => b.amt - a.amt);

  // ── 美股 ──
  const usRows = [];
  for (const u of US) { const b = raw.usBars?.[u.id]; if (!b) continue; const a = analyze({ bars: b.bars, index: raw.us?.SPX?.map(r => r[4]), level: 2 }); if (!a.ok) continue; const usDrift = raw.us?.SPX ? Math.log(raw.us.SPX.at(-1)[4] / raw.us.SPX[0][4]) / (raw.us.SPX.length - 1) : drift, ax = enrich(b.bars.map((r, k) => { const f = b.adj[k] / r[4]; return [r[0], r[1] * f, r[2] * f, r[3] * f, b.adj[k], r[5]]; })); usRows.push(deep({ ...u, c: a.close, chg: a.chg, r20: a.r20, r60: a.r60, score: a.score, risk: a.risk, act: a.act, title: a.title, asOf: b.bars.at(-1)[0] })); files[`s/US_${u.id}`] = deep({ id: u.id, us: true, ok: true, name: u.name, desc: u.desc, market: '美股', industry: '', themes: [], asOf: b.bars.at(-1)[0], bars: b.bars.slice(-520), inst: [], fund: {}, a, fc: b.bars.length > 800 ? forecast(ax, { drift: usDrift, horizons: ['SPY', 'QQQ'].includes(u.id) ? HORIZONS : STOCK_HORIZONS }) : null, news: [] }); }
  const G = [['SPX', '標普 500'], ['IXIC', '那斯達克'], ['SOX', '費城半導體'], ['TSM', '台積電 ADR'], ['VIX', 'VIX 恐慌指數'], ['TWD', '美元／台幣'], ['TNX', '美 10 年債殖利率'], ['N225', '日經 225'], ['KS11', '韓國 KOSPI']];
  const globals = G.filter(([k]) => raw.us?.[k]?.length > 61).map(([k, name]) => { const b = raw.us[k]; return { k, name, c: r2(b.at(-1)[4]), chg: r2((b.at(-1)[4] / b.at(-2)[4] - 1) * 100), r20: r1((b.at(-1)[4] / b.at(-21)[4] - 1) * 100), date: b.at(-1)[0], spark: b.slice(-40).map(r => r2(r[4])) }; });

  // ── 今日速報（規則產生，不用 AI）──
  const chg = (M.close[i] / M.close[i - 1] - 1) * 100, risks = signals.filter(g => g.side === 'risk' && g.on), bulls = signals.filter(g => g.side === 'bull' && g.on), ti = raw.totalInst?.[last], w1 = fc?.find(f => f.h === 5), m1 = fc?.find(f => f.h === 20), hotT = themes.filter(t => t.score != null).slice(0, 3), coldT = themes.filter(t => t.score != null).slice(-2);
  const upN = rows.filter(r => r.chg > 0 && r.ind !== 'ETF').length, dnN = rows.filter(r => r.chg < 0 && r.ind !== 'ETF').length, brief = [];
  brief.push(`加權指數收 ${say(M.close[i], 2)} 點，${chg >= 0 ? '上漲' : '下跌'} ${Math.abs(chg).toFixed(2)}%${M.amount?.[i] ? `，成交 ${say(yi(M.amount[i]))} 億元` : ''}；上漲 ${upN} 家、下跌 ${dnN} 家${chg > 0.3 && dnN > upN ? '。指數漲但多數股票跌，是權值股在撐' : ''}。`);
  if (ti) brief.push(`外資${ti.f >= 0 ? '買' : '賣'}超 ${say(yi(ti.f), 1)} 億、投信${ti.t >= 0 ? '買' : '賣'}超 ${say(yi(ti.t), 1)} 億、自營商${ti.d >= 0 ? '買' : '賣'}超 ${say(yi(ti.d), 1)} 億元。`);
  brief.push(`指數${s.close[i] > s.ma60[i] ? '在季線之上' : '在季線之下'}（季線 ${say(s.ma60[i])} 點），目前有 ${risks.length} 個下跌徵兆、${bulls.length} 個轉強徵兆。`);
  if (hotT.length) brief.push(`資金目前偏向${hotT.map(t => `「${t.name}」`).join('、')}；退潮的是${coldT.map(t => `「${t.name}」`).join('、')}。`);
  if (w1?.ok && m1?.ok) brief.push(`依目前的波動推估：一週內跌超過 ${w1.dd}% 的機率約 ${(w1.ddP * 100).toFixed(0)}%（平常 ${(w1.ddBase * 100).toFixed(0)}%），一個月內跌超過 ${m1.dd}% 的機率約 ${(m1.ddP * 100).toFixed(0)}%（平常 ${(m1.ddBase * 100).toFixed(0)}%）。`);

  const tail = (m, k, f = v => v) => m ? Object.entries(m).filter(([d]) => d <= last).sort((a, b) => a[0] < b[0] ? -1 : 1).slice(-k).map(([d, v]) => [d, f(v)]) : [];
  out.market = deep({
    demo: !!raw.demo, asOf: last, generatedAt: raw.generatedAt, nextOpen: raw.nextOpen || null, index: { close: M.close[i], chg, pts: M.close[i] - M.close[i - 1], amount: yi(M.amount?.[i]), bars: twii.slice(-520).map((b, k) => [...b.slice(0, 5), M.amount?.[n - Math.min(520, n) + k] ? yi(M.amount[n - Math.min(520, n) + k]) : 0]), ma20: s.ma20[i], ma60: s.ma60[i], ma240: s.ma240[i] },
    light: { level, ...L, fall: lvStat[level].fall, fallGreen: lvStat[3].fall, score: now.score, prev: lv.level[i - 1], since: (() => { let k = 0; for (let j = i; j >= 0 && lv.level[j] === level; j--) k++; return k; })(), hist: lv.level.slice(-120).map((v, k) => [dates[n - 120 + k], v, r1(lv.score[n - 120 + k])]) },
    levels: LEVELS, blocks: BLOCKS.map(b => ({ ...b, v: now.blocks[b.id] })), signals, fc, updown: [upN, dnN], breadth: breadth[i], brief,
    flows: { inst: tail(raw.totalInst, 40, v => [r1(yi(v.f)), r1(yi(v.t)), r1(yi(v.d))]), margin: tail(raw.margin, 120, v => r1(yi(v))), fut: tail(raw.futOI, 120) }, globals, industries, instDate: li || null, instPartial: !!raw.instPartial, failures: raw.failures || [], history: { from: dates[0], days: n },
  });
  out.themes = { asOf: last, themes, bt: deep(themeBT) };
  out.stocks = { asOf: rows.length ? raw.quotes[rows[0].id].date : last, rows };
  out.us = { rows: usRows };
  out.check = deep({ from: dates[0], to: last, index: val, stock: Object.values(stockVal).map(z => ({ h: z.h, label: z.label, dd: z.dd, ok: true, n: z.n, ddSkill: 1 - z.ds / z.db, coverage: z.cov / z.n })), stockN: sample.length, bt, levels: lvStat, theme: themeBT, signals: signals.map(g => ({ id: g.id, side: g.side, name: g.name, st: g.st })) });
  return { ...out, ...files };
}
export { mean, quantile, qualify };
