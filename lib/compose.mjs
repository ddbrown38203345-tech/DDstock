// 把原始資料算成畫面要用的 JSON。純函式：同樣的輸入一定得到同樣的結果，方便測試與檢查。
// 個股一次只處理一檔、算完就交給 emit 輸出，全市場兩千多檔也不會把記憶體用光。
import { activeMember } from './upkeep.mjs';
import { companyMarkets, companyOpen, industryOpen, marketReports } from './company-open.mjs';
import { revenueSeries } from '../web/core/open.js';
import { exampleFilings } from './sec-filings.mjs';
import { chipFor } from './open-data.mjs';
import { fitDay } from '../web/core/day.js';
import { sma, highest, lowest, mean, enrich, quantile } from '../web/core/indicators.js';
import { forecast, validate, HORIZONS, STOCK_HORIZONS } from '../web/core/forecast.js';
import { series, SIGNALS, BLOCKS, LEVELS, scoreAt, levels, signalStats, levelStats, backtest } from '../web/core/market.js';
import { analyze, qualify, cautions, streak, etfKind, marginRate } from '../web/core/stock.js';
import { holding } from '../web/core/crowd.js';
import { cashYield, groupOf, track, yieldOf, summary } from '../web/core/etf.js';
import { adjust, pack, alignChip, epsNow, moves } from '../web/core/kbars.js';
import { INDEX } from '../web/core/indices.js';
import { macro, drops, cases, breaks, BANDS } from '../web/core/macro.js';
import { mergeRev, mergeFin } from './series.mjs';
import { withRev } from '../web/core/finmind.js';
import { composeThemes, collector } from './themes.mjs';
import { calendar } from './calendar.mjs';
import { lab } from './lab.mjs'; import { codeOf } from '../web/core/span.js'; import { buyWays, withDividend } from './buy.mjs';
import { dedupe, risk } from '../web/core/news.js';
import { THEMES, GROUPS, US, US_GROUPS } from './universe.mjs';
import { vixTest, usMarket } from '../web/core/vix.js';
import { kinds, recent } from '../web/core/trap.js';

const round = d => { const k = 10 ** d; return v => v == null || !Number.isFinite(v) ? null : Math.round(v * k) / k; }, r0 = round(0), r1 = round(1), r2 = round(2);
const deep = o => typeof o === 'number' ? (Number.isFinite(o) ? Math.round(o * 1e4) / 1e4 : null) : Array.isArray(o) ? o.map(deep) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, deep(v)])) : o;
const yi = v => v == null ? null : v / 1e8, isEtf = id => /^00/.test(id);
const say = (v, d = 0) => Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });

// 美股收盤晚於台股：歷史一律用「台股當天以前」的美股收盤，最後一天才用目前拿得到的最新值
function alignUS(bars, dates) {
  if (!bars?.length) return null; const out = []; let k = 0;
  for (const d of dates) { while (k < bars.length && bars[k][0] < d) k++; out.push(k ? bars[k - 1][4] : null); }
  out[out.length - 1] = bars.at(-1)[4]; return out;
}
const byDate = (m, dates) => m && Object.keys(m).length ? dates.map(d => m[d] ?? null) : null;
// 去掉前面整段沒有資料的部分；畫面再靠右對齊補回來
// 目前的正負號維持幾天：正數＝已經翻正幾天，負數＝已經翻負幾天
const runLen = a => { let n = 0; for (let k = a.length - 1; k >= 0 && a[k] != null; k--) { const g = Math.sign(a[k]) || 1; if (!n) n = g; else if (Math.sign(n) === g) n += g; else break; } return n || null; };
// 連續幾年有配息：今年還沒配的，從去年算起
// 配息以官方除權息公告的金額為準，沒有公告資料的年份用股價來源推算的
const paid = (div, off = []) => div?.map(d => { const e = off.find(x => x.date === d[0]); return e?.cash > 0 && Math.abs(e.cash / (d[1] || e.cash) - 1) < 0.1 ? [d[0], e.cash, d[2], d[1] && d[3] ? Math.round(d[3] * e.cash / d[1] * 1e3) / 1e3 : d[3] || 0, ...d.slice(4)] : d; });
const divYears = (div, y) => { if (!div?.length) return div ? 0 : null; const has = new Set(div.filter(d => d[1] > 0 || d[2] > 0).map(d => +d[0].slice(0, 4))); let n = 0, k = has.has(y) ? y : y - 1; while (has.has(k)) { n++; k--; } return n; };
const trim = a => { if (!a) return null; const i = a.findIndex(v => v != null); return i < 0 ? null : a.slice(i); };

export function compose(input, emit = () => {}) {
  const current = companyMarkets(input), raw = marketReports(input, current);
  const twii = raw.twii, dates = twii.map(b => b[0]), n = dates.length, i = n - 1, last = dates[i], ids = raw.ids;
  const themeOf = {}, desc = {}, meta = Object.fromEntries((raw.list || []).map(r => [r.id, r])), pos = new Map(dates.map((d, k) => [d, k]));
  for (const t of THEMES) for (const s of t.stocks) {
    if (!activeMember(s.id, meta, raw.quotes, raw.list?.length)) continue;
    (themeOf[s.id] ??= []).push(t); desc[s.id] = s;
  }
  // 掛牌不到 60 個交易日：均線和機率的參考性較低，最多只給「觀察」
  const young = dates[Math.max(0, i - 59)], flagsOf = id => { const on = meta[id]?.on; return [...(raw.flags?.[id] || []).filter(f => f.k !== 'trading'), ...(on && on > young ? [{ k: 'fresh', from: on }] : [])]; };

  // ── 第一輪：全市場廣度，順便留下族群股的收盤與成交金額 ──
  const W = Math.min(n, 2440), off = n - W, wd = dates.slice(-W), al = {}, C = collector(W), up = new Array(n).fill(0), tot = new Array(n).fill(0), adv = new Array(n).fill(0), hilo = new Array(n).fill(0);
  for (const id of ids) {
    const b = raw.bar(id); if (!b?.bars.length) continue;
    if (!isEtf(id)) {
      const m60 = sma(b.adj, 60), hi = highest(b.adj, 240), lo = lowest(b.adj, 240);
      b.bars.forEach((r, k) => { const p = pos.get(r[0]); if (p == null || p < off || !k) return; adv[p] += Math.sign(r2(b.adj[k]) - r2(b.adj[k - 1])); if (k >= 59) { tot[p]++; if (b.adj[k] > m60[k]) up[p]++; } if (k >= 239) hilo[p] += b.adj[k] >= hi[k] ? 1 : b.adj[k] <= lo[k] ? -1 : 0; });
    }
    if (themeOf[id]) {
      const m = new Map(b.bars.map((r, k) => [r[0], k])), z = al[id] = { id, close: new Array(W).fill(null), amount: new Float64Array(W), open: new Float64Array(W), high: new Float64Array(W), low: new Float64Array(W) }, m60 = sma(b.adj, 60); let p = null;
      wd.forEach((d, i) => { const k = m.get(d); if (k == null) { z.close[i] = z.open[i] = z.high[i] = z.low[i] = p; return; } const r = b.bars[k], f = b.adj[k] / r[4]; z.close[i] = p = b.adj[k]; z.open[i] = r[1] * f; z.high[i] = r[2] * f; z.low[i] = r[3] * f; z.amount[i] = r[4] * r[5]; if (m60[k] != null) for (const t of themeOf[id]) C.above(t.id, i, p > m60[k]); });
    }
  }
  const enough = k => tot[k] >= 40, breadth = tot.map((t, k) => enough(k) ? up[k] / t * 100 : null);

  // ── 大盤 ──
  const M = {
    date: dates, open: twii.map(b => b[1]), high: twii.map(b => b[2]), low: twii.map(b => b[3]), close: twii.map(b => b[4]),
    amount: byDate(raw.amount, dates), foreign: byDate(raw.totalInst && Object.fromEntries(Object.entries(raw.totalInst).map(([d, v]) => [d, v.f])), dates),
    margin: byDate(raw.margin, dates), futOI: byDate(raw.futOI, dates), breadth,
    sox: alignUS(raw.us?.SOX, dates), vix: alignUS(raw.us?.VIX, dates), twd: alignUS(raw.us?.TWD, dates),
  };
  const s = series(M), lv = levels(s), now = scoreAt(s, i), level = lv.level[i], L = LEVELS[level], stats = signalStats(s);
  const signals = SIGNALS.map(g => { const on = g.on(s, i); let since = 0; if (on) for (let j = i; j >= 0 && g.on(s, j); j--) since++; return { id: g.id, side: g.side, name: g.name, why: g.why, on, since, val: on == null ? null : g.val(s, i), st: stats[g.id] }; });
  const X = enrich(twii), fc = forecast(X), val = validate(X), lvStat = levelStats(s, lv.level), bt = backtest(s, lv.level), drift = Math.log(twii[i][4] / twii[245][4]) / (i - 245);

  // ── 第二輪：個股 ──
  const px = id => raw.quotes[id]?.c ?? 0, calLast = dates.slice(-6), flow = {}, cashY = {}, ttm = {}; // cashY：現金殖利率；ttm：最近四季每股盈餘加總（有完整四季才算），虧損的公司沒有本益比可以倒推
  const fundOf = id => { const v = raw.val[id] || {}, r = raw.rev[id] || {}, e = raw.eps[id] || {}, g = raw.ratios?.[id] || {}, b = raw.balance?.[id] || {}, c = px(id); return { industry: meta[id]?.industry, pe: v.pe ?? null, pb: v.pb ?? null, yield: cashY[id] ?? v.yield ?? null, roe: v.pe > 0 && v.pb > 0 ? v.pb / v.pe * 100 : null, epsTTM: v.pe > 0 ? r2(c / v.pe) : ttm[id] ? r2(ttm[id]) : null, loss: raw.val[id] && !(v.pe > 0) && !(ttm[id] > 0) ? 1 : 0, /* 本益比空白就是虧損（證交所的規則），除非手上完整四季加起來是賺的：那就當缺資料 */ epsYear: e.year ?? null, epsQ: e.q ?? null, eps: e.eps ?? null, opIncome: e.opIncome ?? null, preTax: e.preTax ?? null, netIncome: e.netIncome ?? null, sales: e.sales ?? null, ym: r.ym ?? null, rev: r.rev ?? null, revYoY: r.yoy ?? null, revMoM: r.mom ?? null, revCumYoY: r.cumYoY ?? null, gm: g.gm ?? null, om: g.om ?? null, nm: g.nm ?? null, ratioPeriod: g.period ?? null, debt: b.debt ?? null, cur: b.cur ?? null, bvps: b.bvps ?? null, pledge: raw.pledge?.[id] ?? null, insider: raw.insider?.[id] ?? null }; };
  const year = +last.slice(0, 4), dirYm = raw.directors?.ym;
  const lastMonth = ym => { const v = +ym; return !v ? null : v % 100 === 1 ? v - 89 : v - 1; };
  const capOf = id => meta[id]?.shares > 0 && px(id) ? px(id) * meta[id].shares / 1e8 : null, dirOf = id => { const v = raw.directors?.rows?.[id], sh = meta[id]?.shares; return v && sh > 0 ? v[0] / sh * 100 : null; };
  const idxClose = M.close, stockVal = {}, rowOf = {}, hold = {}, sampleEvery = Math.max(1, Math.floor(ids.length / 60)), bigDates = Object.keys(raw.big || {}).sort(); let sampleN = 0, covered = 0; const officialN = { core: [0, 0], all: [0, 0] }; /* 日 K 已換成官方逐日成交的檔數、總檔數 */ const divs = {}, cuts = {}; // cuts：每一次分割與減資，讓使用者設的停損、提醒價位和持股股數能換算
  // 公司公告：[日期, 時間, 主旨, 要留意的原因]
  // 公司公告累積 90 天：個股頁看得到全部，新聞頁只放最近兩週，檔案才不會太大
  const near = new Date(Date.parse(last + 'T00:00:00Z') - 14 * 864e5).toISOString().slice(0, 10), coOf = {}; for (const [d, t, id, title] of raw.feed?.co || []) (coOf[id] ??= []).push([d, t, title, risk(title)]);
  const peers = industryOpen(raw), open = raw.open || {};
  const LB = lab(dates, lv.level), EL = []; let e50 = null; // 策略教室的成績單：只算普通股，0050 拿來當對照
  ids.forEach((id, seq) => {
    const b = raw.bar(id); if (!b?.bars.length) return; const etf = isEtf(id), { bars, factor } = b, adj = adjust(bars, factor), end = bars.at(-1)[0], q = raw.quotes[id] || {}, name = meta[id]?.name || q.name || desc[id]?.name || id;
    for (const k of raw.core?.has(id) ? ['core', 'all'] : ['all']) { officialN[k][1]++; if (b.off) officialN[k][0]++; }
    const c = raw.chip(id) || {}, ci = alignChip(bars, c.inst, c.full, 3, b.sp), cm = alignChip(bars, c.mg, false, 2, b.sp), kind = etf ? etfKind(id) : 'stock', h = etf ? {} : raw.finHist(id) || {}, sh = meta[id]?.shares, fin = etf ? [] : epsNow(mergeFin(withRev(h.q || [], h.rev || []), raw.eps[id], raw.ratios?.[id], moves(b.sp, b.div, 0), sh), moves(b.sp, b.div), sh), flags = flagsOf(id), exdiv = (raw.exdiv?.[id] || []).filter(e => e.date > last), mg = raw.marginStock?.[id] || null;
    const q4 = fin.slice(-4), at4 = v => Math.floor(v / 10) * 4 + v % 10; if (q4.length === 4 && at4(q4[3][0]) - at4(q4[0][0]) === 3 && q4.every(r => r[5] != null) && q4[3][0] >= (raw.eps[id]?.year || 0) * 10 + (raw.eps[id]?.q || 0)) ttm[id] = q4.reduce((x, r) => x + r[5], 0);
    const dv = paid(b.div, raw.exAll?.[id]); cashY[id] = etf ? yieldOf(dv, px(id), last).yd : cashYield(raw.val[id]?.yield, dv, px(id), last);
    const fund = etf ? {} : fundOf(id);
    // ETF 專區：長期報酬、最深跌、配息、規模（發行單位數 × 收盤價）
    const eg = etf ? groupOf(id, name, raw.etf?.rows?.[id]?.[0]) : ''; if (etf) { const x = raw.etf?.rows?.[id] || [], g = eg, y = yieldOf(dv, px(id), last), on = x[3] || bars[0][0]; if (g && px(id) && adj.length > 20) EL.push({ id, g, monthly: open.funds?.[id], ix: x[1] || '', priceDay: q.date || null, sz: x[2] ? r1(x[2] * px(id) / 1e8) : null, on, hot: raw.etf?.hot?.find(h => h[0] === id)?.[1] ?? null, ...track(adj), ...y }); }
    if (!etf && b.div) divs[id] = divYears(b.div, year);
    // 近幾日買賣超金額（元）。只有資料日期跟得上大盤時才拿來排行
    const inst = ci ? ci[0].map((v, k) => [bars[bars.length - ci[0].length + k][0], v, ci[1][k], ci[2][k]]).filter(r => r[1] != null) : [], idate = inst.at(-1)?.[0] || null, fresh = idate === last;
    const amt = (k, m) => { const l = inst.slice(-60).filter(r => r[0] >= (calLast.at(-m) || last)); return l.length ? l.reduce((a, r) => a + r[k], 0) * (px(id) || bars.at(-1)[4]) : null; };
    const near = idate >= calLast.at(-2), l20 = near ? inst.slice(-20) : [], v20 = bars.slice(-20).reduce((x, r) => x + r[5], 0), of20 = k => l20.length >= 15 ? l20.reduce((x, r) => x + r[k], 0) : null;
    flow[id] = { f1: fresh ? amt(1, 1) : null, t1: fresh ? amt(2, 1) : null, f5: near ? amt(1, 5) : null, t5: near ? amt(2, 5) : null, f20: of20(1) == null ? null : of20(1) * px(id), t20: of20(2) == null ? null : of20(2) * px(id), fp: v20 && of20(1) != null ? of20(1) / v20 * 100 : null, tp: v20 && of20(2) != null ? of20(2) / v20 * 100 : null, fs: near && inst.length >= 3 ? streak(inst, 1) : null, ts: near && inst.length >= 3 ? streak(inst, 2) : null }; if (fresh) covered++;
    if (themeOf[id] && ci) { const s0 = bars.length - ci[0].length; for (const t of themeOf[id]) C.member(t.id); ci[0].forEach((v, k) => { if (v == null) return; const r = bars[s0 + k], p = pos.get(r[0]); if (p == null || p < off) return; for (const t of themeOf[id]) C.inst(t.id, p - off, r[4], v, ci[1][k], ci[2][k]); }); }
    const turnover = mean(bars.slice(-20).map(r => r[4] * r[5])), a = analyze({ bars: adj, inst: inst.slice(-60), fund, margin: mg, index: idxClose, level, flags, turnover, kind }), warn = cautions({ flags, traps: raw.traps?.[id], fund, exdiv, asOf: last, etf, turnover, kind });
    const big = bigDates.map(d => raw.big[d][id] ? [d, ...raw.big[d][id].map((v, i) => i < 2 && v > 100 && v <= 100.05 ? 100 : v) /* 以前存的，小數誤差當成 100 */] : null).filter(Boolean); hold[id] = holding({ big, margin: cm?.[0], dates: bars.map(r => r[0]), last, near: calLast.at(-2) });
    let fcst = null;
    if (a.ok) {
      const ax = enrich(adj); if (/^[1-9]\d{3}$/.test(id)) LB.add(id, adj, bars, ax, { on: meta[id]?.on || '', name, inst: c.full ? inst : null }); if (id === '0050') e50 = adj; fcst = etf || bars.length > 800 ? forecast(ax, { drift, horizons: etf ? HORIZONS : STOCK_HORIZONS }) : null;
      if (!etf && bars.length > 2000 && seq % sampleEvery === 0) { sampleN++; for (const v of validate(ax, { horizons: STOCK_HORIZONS.filter(h => [5, 20, 120].includes(h.h)), step: 40, start: 1000, drift })) if (v.ok) { const z = stockVal[v.h] ??= { h: v.h, label: v.label, dd: v.dd, n: 0, ds: 0, db: 0, cov: 0 }; for (const k of ['n', 'ds', 'db']) z[k] += v[k]; z.cov += v.coverage * v.n; } }
      const j = adj.length - 1, cl = ax.close[j], back = k => j >= k ? (cl / ax.close[j - k] - 1) * 100 : null, vprev = bars.slice(-21, -1).map(r => r[5]), top = Math.max(...ax.close.slice(-240)); let hiD = 0, loD = 0; for (let k = j - 1; k >= Math.max(0, j - 480) && ax.close[k] <= cl; k--) hiD++; for (let k = j - 1; k >= Math.max(0, j - 480) && ax.close[k] >= cl; k--) loD++;
      rowOf[id] = { r5: r1(a.r5), r240: r1(back(240)), d20: r1(a.d20), d240: ax.ma240[j] ? r1((cl / ax.ma240[j] - 1) * 100) : null, off: r1((cl / top - 1) * 100), hiD, loD, vr: vprev.length >= 20 && mean(vprev) > 0 ? r2(bars.at(-1)[5] / mean(vprev)) : null, rsi: r0(a.rsi), kv: r0(a.k), kx: runLen(ax.kd.k.slice(-120).map((v, k, z) => v == null ? null : v - ax.kd.d[j - z.length + 1 + k])), mx: runLen(ax.macd.hist.slice(-120)), hz: codeOf(ax), bull: cl > ax.ma5[j] && ax.ma5[j] > ax.ma20[j] && ax.ma20[j] > ax.ma60[j] ? 1 : 0, atr: r1(a.atrPct), vol: r0(a.vol), mdd: r0(a.mdd), days: bars.length, score: r0(a.score), tech: r0(a.tech), chip: r0(a.chip), basic: r0(a.basic), cv: a.big?.lv ?? null, risk: r0(a.risk), act: a.act, title: a.title, r20: r1(a.r20), r60: r1(a.r60), d60: r1(a.d60), stop: r2(a.levels.stop), lo: r2(a.levels.buyLow), hi: r2(a.levels.buyHigh) };
    }
    const rev = etf ? [] : mergeRev(h.rev || [], raw.rev[id]);
    const dirPrevYm = lastMonth(raw.directors?.months?.[id] ?? dirYm);
    const details = etf ? { monthly: open.funds?.[id] } : { company: companyOpen(raw, id), peers: peers[id] };
    const extraChip = chipFor(open.chips?.[id], current.get(id));
    // ETF 費用率保留來源精度，不能用技術指標的四位小數替它取整。
    emit(`s/${id}`, { ...details, rev: revenueSeries(rev), ...(extraChip && { extraChip }), ...deep({ id, name, etf, kind, ...(eg ? { eg } : {}), ok: a.ok, reason: a.reason, market: meta[id]?.market || q.mk || '', industry: meta[id]?.industry || (etf ? 'ETF' : ''), themes: (themeOf[id] || []).map(t => ({ id: t.id, name: t.name, note: t.note })), desc: desc[id]?.desc || '', ...(meta[id]?.full && { who: [meta[id].full, meta[id].est || '', meta[id].on || '', meta[id].web || ''] }), asOf: end, days: bars.length, off: !!b.off, on: meta[id]?.on > bars[0][0] ? meta[id].on : null, instDate: idate, full: !!c.full, margin: mg, fund, warn, exdiv, div: paid(b.div, raw.exAll?.[id])?.slice(-40) || [], cap: r1(capOf(id)), dir: dirOf(id) == null ? null : { pct: dirOf(id), prev: dirPrevYm && raw.dirHist?.[dirPrevYm]?.[id] != null ? raw.dirHist[dirPrevYm][id] / meta[id].shares * 100 : null, ym: raw.directors?.months?.[id] || dirYm }, a: a.ok ? a : null, fc: fcst, news: (coOf[id] || []).slice(0, 40), hl: raw.feed?.st?.[id]?.slice(0, 15), fin: fin.map(r => [r[0], ...r.slice(1, 5).map(v => r2(yi(v))), r[5]]), histOk: !!h.q }) });
    const lots = a => a?.map(v => v == null ? null : Math.round(v / 1000)); const walk = fitDay(raw.day?.[id]?.day, { d: end, c: bars.at(-1)[4], pv: q.date === end && q.chg != null && q.c !== q.chg ? q.c - q.chg : 0 }); emit(`k/${id}`, { id, name, k: b.k || pack(bars, { adj: b.adj, lot: 1000 }), ...(walk ? { day: walk } : {}), ...(b.sp?.length ? { sp: b.sp } : {}), ...(ci ? { f: lots(ci[0]), t: lots(ci[1]), d: lots(ci[2]) } : {}), ...(cm ? { m: cm[0].map(r0), sh: cm[1].map(r0) } : {}), ...(big.length ? { big } : {}) });
    if (b.sp?.length) cuts[id] = b.sp;
  });

  // ── 策略教室：每條規則的成績，以及今天出現訊號的股票 ──
  const lampOf = b => { const m = new Map(dates.map((d, k) => [d, lv.level[k]])); return b.map(x => m.get(x[0]) ?? null); }, caps = LEVELS.map(x => x.max), twTotal = withDividend(twii, raw.twTotal);
  // 哪種買法最賺：指數用含股息的那一種，沒有就不算，不拿不含股息的來湊
  const buy = [['e50', '0050', e50 || [], lampOf(e50 || [])], ['tw', '台股大盤', twTotal, lampOf(twTotal)], ['us', 'S&P 500', withDividend(raw.us?.SPX, raw.usTotal), null]].flatMap(([k, name, b, level]) => { const v = b.length > 700 && buyWays(b, { level, cap: caps }); return v ? [{ k, name, ...v }] : []; });
  const LAB = LB.done({ etf: e50, long: [['加權指數', twii], ['S&P 500', raw.us?.SPX], ['0050', e50]].filter(x => x[1]?.length > 500) }); LAB.buy = buy; const today = l => { const o = {}; for (const r of l) for (const id of r.now) (o[id] ??= []).push(r.id); return o; }, sgOf = today(LAB.rules), kpOf = today(LAB.pats);

  // ── 族群 ──
  const idxW = M.close.slice(-W), totW = M.amount ? M.amount.slice(-W).map(v => v || 0) : wd.map((_, k) => Object.values(al).reduce((a, x) => a + x.amount[k], 0)); if (!totW[W - 1]) totW[W - 1] = totW[W - 2];
  // ── 選股與排行用的總表：欄名只寫一次，檔案小一半 ──
  const objs = Object.keys(raw.quotes).filter(id => meta[id] || rowOf[id] || isEtf(id)).map(id => { // 剛上市的 ETF 還算不出燈號，也要搜尋得到
    const q = raw.quotes[id], f = fundOf(id), d = rowOf[id] || {}, w = flow[id] || {}, mg = raw.marginStock?.[id], e = (raw.exdiv?.[id] || []).find(x => x.date > last);
    // 除權息當天官方不給漲跌，用還原後的價格算
    let chg = q.chg != null && q.c !== q.chg ? q.chg / (q.c - q.chg) * 100 : null; if (chg == null) { const b = raw.bar(id), k = b?.bars.length; chg = k > 1 && b.bars[k - 1][0] === q.date ? (b.adj[k - 1] / b.adj[k - 2] - 1) * 100 : null; }
    return { id, name: meta[id]?.name || q.name, ind: meta[id]?.industry || 'ETF', mk: meta[id]?.market || q.mk, th: (themeOf[id] || []).map(t => t.id).join(' '), c: q.c, asOf: q.date && q.date !== last ? q.date : null, chg: r2(chg), pv: q.chg != null && q.c !== q.chg ? r2(q.c - q.chg) : chg == null ? null : r2(q.c / (1 + chg / 100)), amt: r2(yi(q.amt)), pe: f.pe, pb: f.pb, yd: f.yield, epsTTM: f.epsTTM, ls: f.loss || null, op: r2(yi(f.opIncome)), pt: r2(yi(f.preTax)), ni: r2(yi(f.netIncome)), rev: r2(yi(f.rev)), ry: r1(f.revYoY), rc: r1(f.revCumYoY), gm: r1(f.gm), roe: r1(f.roe), debt: r0(f.debt), pl: r0(f.pledge), f1: r2(yi(w.f1)), t1: r2(yi(w.t1)), f5: r2(yi(w.f5)), t5: r2(yi(w.t5)), f20: r2(yi(w.f20)), t20: r2(yi(w.t20)), fp: r1(w.fp), tp: r1(w.tp), fs: w.fs, ts: w.ts, ...hold[id], cap: r0(capOf(id)), mu: marginRate(mg), dir: r1(dirOf(id)), dy: divs[id] ?? null, sp: cuts[id] || null, ok2: qualify(f).pass, w: [...new Set(flagsOf(id).filter(x => !(x.k === 'punish' && x.to <= last)).map(x => x.k))].join(' ') || null, tr: kinds(raw.traps?.[id], last).join(' ') || null, ex: e ? [e.date, e.cash ?? null, e.stock || e.sub ? 1 : 0] : null, core: raw.core?.has(id) ? 1 : 0, ...d, sg: sgOf[id]?.join(' ') || null, kp: kpOf[id]?.join(' ') || null };
  });
  const cols = ['id', 'name', 'ind', 'mk', 'th', 'c', 'pv', 'chg', 'amt', 'pe', 'pb', 'yd', 'epsTTM', 'ls', 'op', 'pt', 'ni', 'rev', 'ry', 'rc', 'gm', 'roe', 'debt', 'pl', 'f1', 't1', 'f5', 't5', 'fp', 'tp', 'fs', 'ts', 'bg', 'bw', 'hw', 'm5', 'cap', 'mu', 'dir', 'dy', 'w', 'tr', 'ex', 'sp', 'core', 'score', 'tech', 'chip', 'basic', 'cv', 'risk', 'act', 'title', 'r20', 'r60', 'd60', 'stop', 'lo', 'hi', 'r5', 'r240', 'd20', 'd240', 'off', 'hiD', 'loD', 'vr', 'rsi', 'kv', 'kx', 'mx', 'bull', 'hz', 'atr', 'vol', 'mdd', 'days', 'sg', 'kp', 'asOf'];

  // ── 產業資金（全市場當日）──
  const ind = {}; for (const r of objs) { if (r.ind === 'ETF') continue; const z = ind[r.ind] ??= { name: r.ind, amt: 0, w: 0, up: 0, dn: 0, inst: 0, top: [] }; z.amt += r.amt; z.w += (r.chg || 0) * r.amt; r.chg > 0 ? z.up++ : r.chg < 0 ? z.dn++ : 0; z.inst += (r.f1 || 0) + (r.t1 || 0); z.top.push(r); }
  const industries = Object.values(ind).map(z => ({ name: z.name, amt: r1(z.amt), chg: r2(z.amt ? z.w / z.amt : 0), up: z.up, dn: z.dn, inst: r1(z.inst), top: z.top.sort((a, b) => b.amt - a.amt).slice(0, 6).map(r => ({ id: r.id, name: r.name, chg: r.chg, amt: r.amt })) })).sort((a, b) => b.amt - a.amt);

  // ── 指數、匯率、利率 ──
  const indices = [];
  for (const x of INDEX) {
    const src = x.k === 'TWII' ? twii.map((b, k) => [...b.slice(0, 5), M.amount?.[k] ? yi(M.amount[k]) : 0]) : x.k === 'TPEX' ? (raw.otc || []).filter(r => r[1] > 0 && r[2] > 0 && r[3] > 0).map(r => [...r.slice(0, 5), yi(r[5])]) : (raw.us?.[x.k] || []).map(b => [...b.slice(0, 5), x.vol ? (b[5] || 0) / 1e6 : 0]);
    if (src.length < 62) continue; const e = src.at(-1), price = !x.plain, a = price ? analyze({ bars: src, level: 2, kind: 'index' }) : null, ex = enrich(src);
    indices.push({ k: x.k, name: x.name, group: x.group, c: e[4], chg: r2((e[4] / src.at(-2)[4] - 1) * 100), r20: r1((e[4] / src.at(-21)[4] - 1) * 100), date: e[0], spark: src.slice(-40).map(r => r2(r[4])) });
    emit(`s/IX_${x.k}`, deep({ id: x.k, index: true, name: x.name, group: x.group, how: x.how, asOf: e[0], from: src[0][0], c: e[4], chg: (e[4] / src.at(-2)[4] - 1) * 100, r20: (e[4] / src.at(-21)[4] - 1) * 100, r60: (e[4] / src.at(-61)[4] - 1) * 100, ma20: ex.ma20.at(-1), ma60: ex.ma60.at(-1), ma240: ex.ma240.at(-1), hi: Math.max(...src.slice(-240).map(r => r[2])), lo: Math.min(...src.slice(-240).map(r => r[3])), tech: a?.ok ? a.tech : null, reasons: a?.ok ? a.reasons.tech : [], fc: x.k === 'TWII' ? fc : price && src.length > 800 ? forecast(ex, {}) : null }));
    const own = x.k !== 'TWII' ? {} : Object.fromEntries(Object.entries({
      f: byDate(raw.totalInst && Object.fromEntries(Object.entries(raw.totalInst).map(([d, v]) => [d, r1(yi(v.f))])), dates), t: byDate(raw.totalInst && Object.fromEntries(Object.entries(raw.totalInst).map(([d, v]) => [d, r1(yi(v.t))])), dates), d: byDate(raw.totalInst && Object.fromEntries(Object.entries(raw.totalInst).map(([d, v]) => [d, r1(yi(v.d))])), dates),
      m: M.margin?.map(v => r0(yi(v))), fut: M.futOI, br: breadth.map(r0), ad: adv.map((v, k) => enough(k) ? v : null), hl: hilo.map((v, k) => enough(k) && k >= off + 240 ? v : null), temp: lv.score.map(r0), lv: lv.level,
    }).map(([k, v]) => [k, trim(v)]).filter(([, v]) => v));
    emit(`k/IX_${x.k}`, { id: x.k, index: true, name: x.name, k: pack(src, { scale: 10 ** x.dp }), ...own });
  }

  // ── 總經風向與歷次大跌 ──
  const src = { ...raw.us, ...raw.extra }, MC = macro(twii, src), VT = vixTest({ ...src, TWII: twii }), macroOut = deep({ asOf: MC?.asOf || last, ...(MC || { items: [], n: 0 }), drops: drops(twii, src, { level: lv.level, cap: LEVELS.map(x => x.max) }), cases: cases(twii, src), breaks: breaks(twii), vix: VT });

  // ── 美股 ──
  // 和台股完全分開判斷：只看美股自己的大盤，不看台股燈號
  const usRows = [], UM = usMarket(src, VT), gn = Object.fromEntries(US_GROUPS), spx = raw.us?.SPX, usDrift = spx ? Math.log(spx.at(-1)[4] / spx[0][4]) / (spx.length - 1) : drift;
  for (const u of US) {
    const b = raw.usBars?.[u.id]; if (!b?.bars.length) continue; const factor = b.bars.map((r, k) => b.adj[k] / r[4]), adj = adjust(b.bars, factor), a = analyze({ bars: adj, index: spx?.map(r => r[4]), level: UM?.lv ?? 2, kind: u.lev ? 'uslev' : 'us' }); if (!a.ok) continue;
    const sec = raw.demo ? undefined : raw.sec?.[u.id];
    usRows.push(deep({ ...u, sec, ind: gn[u.g], amt: b.bars.length < 20 ? null : r1(mean(b.bars.slice(-20).map(r => r[4] * r[5])) / 1e8), c: a.close, pv: adj.at(-2)[4], chg: a.chg, r20: a.r20, r60: a.r60, score: a.score, risk: a.risk, act: a.act, title: a.title, hz: codeOf(enrich(adj)), stop: a.levels.stop, asOf: b.bars.at(-1)[0], sp: b.sp || [] }));
    emit(`s/US_${u.id}`, { sec, statements: open.filings?.[u.id], ...deep({ id: u.id, us: true, ok: true, name: u.name, desc: u.desc, market: '美股', industry: gn[u.g], themes: [], asOf: b.bars.at(-1)[0], days: b.bars.length, fund: {}, ...(u.lev && { kind: 'lev' }), warn: u.lev ? cautions({ kind: 'uslev' }) : [], exdiv: [], a, fc: b.bars.length > 800 ? forecast(enrich(adj), { drift: usDrift, horizons: u.g === 'etf' && !u.lev ? HORIZONS : STOCK_HORIZONS }) : null, news: [], rev: [], fin: [] }) });
    const walk = fitDay(raw.day?.[u.id]?.day, { d: b.bars.at(-1)[0], c: b.bars.at(-1)[4] }); emit(`k/US_${u.id}`, { id: u.id, us: true, name: u.name, k: pack(b.bars, { adj: b.adj, lot: 1000 }), ...(walk ? { day: walk } : {}), ...(b.sp?.length ? { sp: b.sp } : {}) });
  }

  // ── 族群 ──
  const { list: themes, bt: themeBT } = composeThemes({ al, dates: wd, idxW, totW, C, rows: Object.fromEntries(objs.map(o => [o.id, o])), us: usRows, drift, last }, (k, v) => emit(k, deep(v)));

  // ── 今日速報（規則產生，不用 AI）──
  const chg = (M.close[i] / M.close[i - 1] - 1) * 100, scored = themes.filter(t => t.score != null), hotT = scored.slice(0, 3), coldT = scored.slice(-2);
  const upN = objs.filter(r => r.chg > 0 && r.ind !== 'ETF').length, dnN = objs.filter(r => r.chg < 0 && r.ind !== 'ETF').length, brief = [], hl = hilo[i], pun = objs.filter(r => /punish/.test(r.w || '')).length;
  // 指數、家數、法人金額看板上都有，這裡只說看板看不出來的事
  brief.push(`${chg > 0.3 && dnN > upN ? '指數漲，但多數股票是跌的，靠大型股在撐。' : chg < -0.3 && upN > dnN ? '指數跌，但多數股票是漲的，只有大型股在跌。' : ''}指數在季線${s.close[i] > s.ma60[i] ? '之上' : '之下'}（季線 ${say(s.ma60[i])} 點），全市場有 ${breadth[i] == null ? '—' : breadth[i].toFixed(0)}% 的股票站上季線。`);
  if (hotT.length) brief.push(`資金目前偏向${hotT.map(t => `「${t.name}」`).join('、')}；退潮的是${coldT.map(t => `「${t.name}」`).join('、')}。`);
  if (Math.abs(hl) >= 60 || pun >= 25) brief.push([hl <= -60 ? `創一年新低的股票比創新高的多 ${-hl} 家，賣壓擴散中` : hl >= 60 ? `創一年新高的股票比創新低的多 ${hl} 家，漲勢擴散中` : '', pun >= 25 ? `目前有 ${pun} 檔處置股，投機氣氛偏熱` : ''].filter(Boolean).join('；') + '。');

  const tail = (m, k, f = v => v) => m ? Object.entries(m).filter(([d]) => d <= last).sort((a, b) => a[0] < b[0] ? -1 : 1).slice(-k).map(([d, v]) => [d, f(v)]) : [], sinceLv = (() => { let k = 0; for (let j = i; j >= 0 && lv.level[j] === level; j--) k++; return k; })();
  const market = deep({
    demo: !!raw.demo, activity: !!open.activity, sources: open.status, asOf: last, generatedAt: raw.generatedAt, ...(raw.early && { early: raw.early }), nextOpen: raw.nextOpen || null, index: { close: M.close[i], chg, pts: M.close[i] - M.close[i - 1], amount: yi(M.amount?.[i]), ma20: s.ma20[i], ma60: s.ma60[i], ma240: s.ma240[i], spark: M.close.slice(-60), bars: twii.slice(-130).map(b => b.slice(0, 5)) },
    macro: MC && { score: MC.score, n: MC.n, band: MC.band, name: BANDS.find(b => b[0] === MC.band)[3], now: MC.bands[MC.band], base: MC.base, on: MC.items.filter(x => x.s).map(x => [x.id, x.s]) },
    light: { level, ...L, fall: lvStat[level].fall, fallGreen: lvStat[3].fall, score: now.score, prev: lv.level[i - 1], since: sinceLv, hist: lv.level.slice(-120).map((v, k) => [dates[n - 120 + k], v, r1(lv.score[n - 120 + k])]) },
    levels: LEVELS, blocks: BLOCKS.map(b => ({ ...b, v: now.blocks[b.id] })), signals, fc, updown: [upN, dnN], breadth: breadth[i], breadthN: tot[i], hilo: hl, brief,
    flows: { inst: tail(raw.totalInst, 40, v => [r1(yi(v.f)), r1(yi(v.t)), r1(yi(v.d))]), margin: tail(raw.margin, 120, v => r1(yi(v))), fut: tail(raw.futOI, 120) }, indices, industries, groups: GROUPS, lastDays: dates.slice(-10), instDate: covered ? last : null, instN: covered, total: objs.filter(r => r.ind !== 'ETF').length, big: bigDates.at(-1) || null, official: officialN, failures: raw.failures || [], history: { from: dates[0], days: n },
  });
  const out = {
    market, themes: { asOf: last, themes, bt: deep(themeBT) }, cal: { asOf: last, ...calendar({ last, raw, name: id => meta[id]?.name || raw.quotes[id]?.name || id }) }, stocks: { asOf: objs.length ? raw.quotes[objs[0].id].date : last, cols, rows: objs.map(o => cols.map(c => o[c] ?? null)) }, us: { rows: usRows, examples: raw.demo ? exampleFilings(last) : undefined, groups: US_GROUPS, mk: UM && deep(UM) }, macro: { ...macroOut, money: open.money, gdp: open.gdp },
    check: deep({ from: dates[0], to: last, index: val, stock: Object.values(stockVal).map(z => ({ h: z.h, label: z.label, dd: z.dd, ok: true, n: z.n, ddSkill: 1 - z.ds / z.db, coverage: z.cov / z.n })), stockN: sampleN, bt, levels: lvStat, theme: themeBT, signals: signals.map(g => ({ id: g.id, side: g.side, name: g.name, st: g.st })) }), lab: LAB,
    etf: { asOf: last, at: raw.etf?.at || null, rows: EL, groups: summary(EL), top: raw.etf?.top || [] },
    trap: { asOf: last, rows: Object.entries(raw.traps || {}).filter(([id]) => raw.quotes[id]).map(([id, l]) => ({ id, l: recent(l, last) })).filter(r => r.l.length) },
    news: { at: raw.feed?.at || null, asOf: last, mk: { tw: [], intl: [], ex: [], ...raw.feed?.mk, hot: dedupe(Object.values(raw.feed?.st || {}).flat()).slice(0, 60) }, co: (raw.feed?.co || []).filter(r => meta[r[2]] && r[0] >= near) },
  };
  // 三大法人頁才讀進券商與類股的名單。速報維持小檔案。
  if (open.activity) out.activity = open.activity;
  for (const k in out) emit(k, out[k]); return out;
}
export { mean, quantile, qualify };
