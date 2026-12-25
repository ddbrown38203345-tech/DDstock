import test from 'node:test'; import assert from 'node:assert/strict';
import { highest, lowest, sma, ema, rsi, kd, macd, atr, volatility, quantile, enrich } from '../web/core/indicators.js';
import { forecast, validate } from '../web/core/forecast.js';
import { series, levels, signalStats, backtest, SIGNALS, scoreAt } from '../web/core/market.js';
import { rng, walk, weekdaysBack } from '../lib/demo.mjs';
const bars = (seed = 3, n = 1800, vol = 0.012) => walk(rng(seed), weekdaysBack('2026-12-24', n), 100, vol);

test('均線、EMA 與分位數', () => { assert.deepEqual(sma([1, 2, 3, 4], 2), [null, 1.5, 2.5, 3.5]); assert.equal(ema([2, 2, 2, 2], 3).at(-1), 2); assert.equal(quantile([1, 2, 3, 4, 5], 0.5), 3); });
test('區間最高最低和逐一比對結果相同', () => { const a = bars(9, 400).map(r => r[4]); for (const n of [2, 20, 240]) for (let i = n - 1; i < a.length; i += 7) { const w = a.slice(i - n + 1, i + 1); assert.equal(highest(a, n)[i], Math.max(...w)); assert.equal(lowest(a, n)[i], Math.min(...w)); } assert.equal(highest(a, 20)[18], null); });
test('RSI 極端值與 KD 範圍', () => { const up = Array.from({ length: 40 }, (_, i) => i + 1); assert.equal(rsi(up).at(-1), 100); assert.equal(Math.round(rsi([...up].reverse()).at(-1)), 0); const b = bars(), x = kd(b.map(r => r[2]), b.map(r => r[3]), b.map(r => r[4])); assert.ok(x.k.every(v => v == null || (v >= 0 && v <= 100))); });
test('MACD 柱狀體 = DIF − 訊號線；ATR、波動度為正', () => { const b = bars(), m = macd(b.map(r => r[4])), i = 500; assert.ok(Math.abs(m.hist[i] - (m.dif[i] - m.signal[i])) < 1e-9); assert.ok(atr(b.map(r => r[2]), b.map(r => r[3]), b.map(r => r[4]))[i] > 0); assert.ok(volatility(b.map(r => r[4]))[i] > 0); });
test('預測不偷看未來：竄改 t 之後的價格，t 當天的預測不變', () => {
  const b = bars(), t = 1500, cut = b.map((r, i) => i > t ? r.map((v, k) => k && k < 5 ? v * 3 : v) : r), h = [{ h: 5, label: 'w', dd: 3 }, { h: 20, label: 'm', dd: 5 }, { h: 120, label: 'h', dd: 10 }];
  assert.deepEqual(forecast(enrich(b), { t, horizons: h }), forecast(enrich(cut), { t, horizons: h })); assert.deepEqual(forecast(enrich(b), { t, horizons: h }), forecast(enrich(b.slice(0, t + 1)), { t, horizons: h }));
});
test('預測輸出合理，歷史太短時不給數字', () => { const f = forecast(enrich(bars())); assert.equal(f.length, 7); for (const x of f) if (x.ok) { assert.ok(x.base > 0 && x.base < 1); assert.ok(x.p10 <= x.p50 && x.p50 <= x.p90); assert.ok(x.nEff <= x.n); assert.ok(x.ddP >= 0 && x.ddP <= 1 && x.ddBase >= 0); } assert.equal(forecast(enrich(bars(3, 200))), null); assert.ok(forecast(enrich(bars(3, 300))).every(x => !x.ok)); });
test('漂移調整：暴漲股的一年中間值不會照抄過去漲幅', () => { const b = walk(rng(5), weekdaysBack('2026-12-24', 1800), 10, 0.015, null, 1, 0.002), x = enrich(b), raw = forecast(x).at(-1), adj = forecast(x, { drift: 0.0002 }).at(-1); assert.ok(raw.p50 > 25); assert.ok(adj.p50 < raw.p50 - 20); });
const one = [{ h: 5, label: 'w', dd: 3 }];
test('純亂數行情沒有預測能力（技巧值接近 0），範圍涵蓋約八成', () => { const v = validate(enrich(bars(11, 2600)), { horizons: one, step: 10 })[0]; assert.ok(v.ok && Math.abs(v.ddSkill) < 0.08, String(v.ddSkill)); assert.ok(v.coverage > 0.7 && v.coverage < 0.9, String(v.coverage)); });
test('波動忽大忽小的行情：大跌機率比平常機率準，波動放大時機率變高', () => {
  const R = rng(21), g = () => Math.sqrt(-2 * Math.log(R() || 1e-9)) * Math.cos(6.283185 * R()); let p = 100; const b = weekdaysBack('2026-12-24', 3000).map((d, i) => { p *= Math.exp(g() * (Math.floor(i / 150) % 2 ? 0.02 : 0.006)); return [d, p, p, p, p, 1]; }), x = enrich(b);
  const v = validate(x, { horizons: one, step: 7 })[0]; assert.ok(v.ddSkill > 0.05, String(v.ddSkill)); const [hot] = forecast(x, { t: 2690, horizons: one }), [calm] = forecast(x, { t: 2840, horizons: one }); assert.ok(hot.ddP > calm.ddP * 2, `${hot.ddP} ${calm.ddP}`);
});

const market = (seed, drift) => { const b = walk(rng(seed), weekdaysBack('2026-12-24', 900), 100, 0.006, null, 1, drift); return { date: b.map(r => r[0]), open: b.map(r => r[1]), high: b.map(r => r[2]), low: b.map(r => r[3]), close: b.map(r => r[4]) }; };
test('紅綠燈：長多偏綠、長空一定是紅燈；缺資料的規則回傳 null 而不是假裝沒事', () => {
  const u = series(market(1, 0.003)), d = series(market(1, -0.003)); assert.ok(levels(u).level.filter(v => v === 3).length > 300); assert.equal(levels(d).level.at(-1), 0);
  for (const g of SIGNALS.filter(g => ['fsell', 'fut', 'margin', 'soxweak', 'vix', 'twd', 'narrow'].includes(g.id))) assert.equal(g.on(u, 800), null); assert.ok(scoreAt(u, 800).score >= 0);
});
test('燈號不偷看未來；升級要等、降級立即', () => { const M = market(4, 0.0002), cut = Object.fromEntries(Object.entries(M).map(([k, v]) => [k, v.slice(0, 700)])); assert.deepEqual(levels(series(M)).level.slice(0, 700), levels(series(cut)).level); const lv = levels(series(M)).level; let up = 0; for (let i = 1; i < lv.length; i++) if (lv[i - 1] != null && lv[i] > lv[i - 1]) up++; assert.ok(up > 0); });
test('回測：固定八成水位時，平均水位與最大跌幅符合預期', () => { const s = series(market(2, 0.0004)), lv = s.close.map((_, i) => i < 250 ? null : 3), r = backtest(s, lv, { cost: 0 }), last = r.curve.at(-1); assert.ok(Math.abs(r.avgExposure - 80) < 1e-6); assert.ok(r.rule.mdd > r.hold.mdd); assert.ok(last[1] !== last[2]); assert.equal(Object.keys(signalStats(s)).length, SIGNALS.length); });
