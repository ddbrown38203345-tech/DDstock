// 當天收盤：證交所隔天清晨才換成當天的，傍晚先用 Yahoo 補上市股票，隔天換回官方的
import test from 'node:test'; import assert from 'node:assert/strict';
import { early, fromChart, lagging, mergeEarly, settled } from '../lib/early.mjs';

const T = '2026-12-28', P = '2026-12-24', at = (hm, d = T) => Date.parse(`${d}T${hm}:00+08:00`) / 1e3;
const chart = ({ d = T, end = '13:30', c = 103, pv = 100, v = 5000, h = 104, l = 99, o = 101 } = {}) => ({ chart: { result: [{ meta: { gmtoffset: 28800, regularMarketPrice: c, regularMarketTime: at(end, d), regularMarketDayHigh: h, regularMarketDayLow: l, previousClose: pv, regularMarketVolume: v }, timestamp: [at('09:00', d), at(end, d)], indicators: { quote: [{ open: [o, c], close: [o, c] }] } }] } });
const old = { date: P, name: '甲', c: 100, mk: '上市' }, ctx = { last: T, prev: P, old, ex: false };

test('整份還停在前一天才補；只有幾檔舊的是停牌，不補；上市和上櫃分開看', () => {
  const Q = n => Object.fromEntries([0, 1, 2, 3].map(i => [String(1101 + i), { date: i < n ? P : T, mk: '上市' }]));
  assert.deepEqual(lagging(Q(4), T).length, 4); assert.deepEqual(lagging(Q(3), T).length, 3); assert.deepEqual(lagging(Q(1), T), []); assert.deepEqual(lagging({ ...Q(0), 6488: { date: P, mk: '上櫃' } }, T), ['6488'], '櫃買連不上時，只補上櫃'); assert.deepEqual(lagging({ ...Q(4), 6488: { date: T, mk: '上櫃' } }, T).length, 4);
});
test('換成官方行情的格式，標明是先補的；漲跌和官方的前一天比', () => {
  const { quote: q, day } = fromChart(chart(), ctx); assert.deepEqual(q, { date: T, name: '甲', o: 101, h: 104, l: 99, c: 103, v: 5000, amt: 510000, chg: 3, mk: '上市', est: 1 }); assert.equal(day.day.d, T);
  assert.equal(fromChart(chart({ pv: 98 }), ctx).quote.chg, 3, '昨收用官方的'); assert.equal(fromChart(chart({ pv: 98 }), { ...ctx, old: { ...old, date: '2026-12-23' } }).quote.chg, 5, '官方缺一天，才用來源的昨收');
  assert.equal(fromChart(chart(), { ...ctx, ex: true }).quote.chg, null, '除權息當天的參考價不確定，漲跌留空白');
});
test('不是那一天、沒成交、差太多的都不收', () => {
  assert.equal(fromChart(chart({ d: P }), ctx), null); assert.equal(fromChart(chart({ v: 0 }), ctx), null); assert.equal(fromChart(chart({ c: 50, l: 50 }), ctx), null, '超過漲跌停：分割或抓錯'); assert.ok(fromChart(chart({ c: 50, l: 50 }), { ...ctx, ex: true }), '知道那天有分割或除權息就收');
  for (const x of [null, {}, { chart: { result: [{}] } }, { chart: { result: [{ meta: {} }] } }]) assert.equal(fromChart(x, ctx), null);
});
test('還在交易的不收；14:00 以後，最後一筆停在早上的就是當天收盤', () => { assert.equal(fromChart(chart({ end: '11:06' }), ctx), null); assert.equal(fromChart(chart({ end: '11:06' }), { ...ctx, final: true }).quote.c, 103); });

test('一檔一檔查，查不到的不影響其他檔；一直連不上就停', async () => {
  const quotes = { 1101: old, 1102: { ...old, name: '乙' }, 1103: { ...old, name: '丙' } }, seen = [], now = () => Date.parse(`${T}T16:00:00+08:00`);
  const E = await early({ quotes, last: T, prev: P, now, get: async u => { const id = u.match(/chart\/(\w+)\.TW/)[1]; seen.push(id); if (id === '1102') throw new Error('回應 404'); return chart(); } });
  assert.deepEqual(seen, ['1101', '1102', '1103']); assert.deepEqual(Object.keys(E.rows), ['1101', '1103']); assert.equal(E.bad, 1); assert.ok(settled(E, T)); assert.ok(!settled(E, '2026-12-29')); assert.ok(!settled({ ...E, at: Date.parse(`${T}T13:40:00+08:00`) }, T), '收盤前抓的要重抓'); assert.ok(!settled({ ...E, rows: {} }, T));
  let n = 0; const many = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [String(1101 + i), old])), F = await early({ quotes: many, last: T, prev: P, now, get: async () => { n++; throw new Error('逾時'); } }); assert.equal(n, 8); assert.equal(F.bad, 40);
});
test('同一天已經補過的不重查，只查還缺的；上櫃用上櫃的代號', async () => {
  const quotes = { 1101: old, 6488: { ...old, name: '丁', mk: '上櫃' } }, now = () => Date.parse(`${T}T16:00:00+08:00`), seen = [], get = async u => { seen.push(u.match(/chart\/([\w.]+)\?/)[1]); return chart(); };
  const A = await early({ quotes: { 1101: old }, last: T, prev: P, now, get }), B = await early({ quotes, last: T, prev: P, now, get, have: A }); assert.deepEqual(seen, ['1101.TW', '6488.TWO']); assert.deepEqual(Object.keys(B.rows).sort(), ['1101', '6488']); assert.equal(B.rows['6488'].mk, '上櫃'); assert.equal(mergeEarly({ quotes, val: {} }, B).early.mk, '上市、上櫃');
});
test('放進行情：官方已經有的用官方的；本益比跟著當天的價格換算，不改到原本的', () => {
  const raw = { quotes: { 1101: old, 1102: { ...old, date: T, c: 55 } }, val: { 1101: { pe: 10, pb: 2, yield: 5 }, 1102: { pe: 7 } } }, q = { ...fromChart(chart({ c: 110, h: 110 }), ctx).quote }, r = mergeEarly(raw, { date: T, rows: { 1101: q, 1102: q, 9999: q } });
  assert.equal(r.quotes['1101'].c, 110); assert.equal(r.quotes['1102'].c, 55); assert.ok(!r.quotes['9999']); assert.deepEqual(r.val['1101'], { pe: 11, pb: 2.2, yield: 4.55 }); assert.deepEqual(r.val['1102'], { pe: 7 }); assert.deepEqual(r.early, { date: T, n: 1, mk: '上市' });
  assert.equal(raw.quotes['1101'].c, 100); assert.equal(raw.val['1101'].pe, 10); assert.equal(mergeEarly(raw, null), raw); assert.equal(mergeEarly(raw, { date: T, rows: {} }), raw);
});
