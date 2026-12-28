// 當天走勢與盤中快照：時間對得上格子、來源給錯就不放、壓縮再打開要一樣、一批失敗不影響其他批
import test from 'node:test'; import assert from 'node:assert/strict';
import { clockOf, fitDay, holdNow, nowRows, packBoard, parseDay, readSpark, slowQuote, unpackTick } from '../web/core/day.js'; import { dayOfAll, symOf } from '../lib/intraday.mjs';

const at = (hm, d = '2026-12-24') => Date.parse(`${d}T${hm}:00+08:00`) / 1e3, spark = (pts, m = {}) => ({ symbol: '2330.TW', response: [{ meta: { gmtoffset: 28800, regularMarketPrice: pts.at(-1)?.[1] ?? 1, regularMarketTime: at('13:30'), regularMarketDayLow: 0, previousClose: 100, regularMarketVolume: 1e6, ...m }, timestamp: pts.map(p => at(p[0])), indicators: { quote: [{ close: pts.map(p => p[1]) }] } }] });
test('每 5 分鐘一格：09:00 是第 0 格、13:30 是最後一格，中間沒成交留空，盤後的不收', () => {
  const x = readSpark(spark([['09:00', 100], ['09:10', 101.234], ['13:30', 102], ['14:30', 999]])); assert.deepEqual([x.day.d, x.day.a, x.day.z, x.day.p.length], ['2026-12-24', 540, 810, 55]); assert.deepEqual(x.day.p.slice(0, 3), [100, null, 101.23]); assert.equal(x.day.p.at(-1), 102); assert.equal(x.l, null, '最低價是 0 就當沒有');
  assert.equal(readSpark(spark([['09:00', 100]])), null, '只有一點畫不出線'); assert.equal(readSpark(spark([])), null); assert.equal(readSpark(null), null); assert.equal(readSpark(spark([['09:00', 1], ['09:05', 1]], { regularMarketPrice: 0 })), null);
  const us = readSpark({ response: [{ meta: { gmtoffset: -18000, regularMarketPrice: 5, regularMarketTime: 1 }, timestamp: [Date.parse('2026-12-24T14:30:00Z') / 1e3, Date.parse('2026-12-24T21:00:00Z') / 1e3], indicators: { quote: [{ close: [4, 5] }] } }] }); assert.deepEqual([us.day.d, us.day.a, us.day.z, us.day.p.length], ['2026-12-24', 570, 960, 79]);
  assert.deepEqual(Object.keys(parseDay({ spark: { result: [{ ...spark([['09:00', 1], ['09:05', 2]]), symbol: '6488.TWO' }, { symbol: 'X.TW', response: [] }] } })), ['6488']);
});
test('放進網站前要和官方收盤核對：不同天、差太多、沒有參考價都不放', () => {
  const day = readSpark(spark([['09:00', 100], ['13:25', 102]])).day, o = { d: '2026-12-24', c: 102.5, pv: 99 }, f = fitDay(day, o); assert.deepEqual([f.p.length, f.p.at(-1), f.pv], [55, 102.5, 99]); assert.ok(f.p.every(v => v === null || v > 0)); assert.equal(day.p.length, 54, '不能改到原本的');
  assert.equal(fitDay(day, { ...o, d: '2026-12-23' }), null); assert.equal(fitDay(day, { ...o, c: 110 }), null); assert.equal(fitDay(day, { ...o, c: 0 }), null); assert.equal(fitDay(null, o), null); assert.equal(fitDay({ ...day, pv: null }, { ...o, pv: 0 }), null); assert.equal(fitDay(day, { ...o, pv: 0 }).pv, 100, '官方沒有參考價就用來源的');
});
test('快照壓縮再打開：每一點都一樣，低價股的小數不會不見', () => {
  for (const [pv, pts] of [[100, [100, 100.5, null, 99.95]], [12.35, [12.35, 12.4, null, 12.3]], [2300, [2295, 2305, 2310]]]) { const p = pts.map((v, i) => [`09:${String(i * 5).padStart(2, '0')}`, v]).filter(x => x[1] != null), q = { 1: readSpark(spark(p, { previousClose: pv })) }, { live, tick } = packBoard(q), d = unpackTick(tick[1], { d: '2026-12-24' }); assert.deepEqual(d.p, q[1].day.p); assert.equal(d.pv, pv); assert.equal(live[1][0], p.at(-1)[1]); assert.ok(Math.abs(live[1][1] - (p.at(-1)[1] / pv - 1) * 100) < 0.006); assert.equal(live[1][2], +(1e6 * p.at(-1)[1] / 1e8).toFixed(2)); }
  assert.equal(unpackTick(undefined, { d: 'x' }), null); assert.deepEqual(nowRows([{ id: '1', c: 1, name: '甲' }, { id: '2', c: 2 }], { 1: [5, 1.5, 9] }), [{ id: '1', c: 5, name: '甲', chg: 1.5, amt: 9 }]); assert.equal(clockOf(at('13:47') * 1e3), '13:47');
});
test('一次查 20 檔；查不到的那批跳過，一直失敗就停，不會無限重試', async () => {
  const list = Array.from({ length: 45 }, (_, i) => [String(1000 + i), symOf(String(1000 + i), i % 2)]), urls = [], good = async u => { urls.push(u); return { spark: { result: decodeURIComponent(u.split('symbols=')[1].split('&')[0]).split(',').map(s => ({ ...spark([['09:00', 1], ['09:05', 2]]), symbol: s })) } }; };
  assert.equal(Object.keys(await dayOfAll(list, { get: good })).length, 45); assert.equal(urls.length, 3); assert.equal(symOf('2330', false), '2330.TW'); assert.equal(symOf('6488', true), '6488.TWO'); assert.equal(symOf('NVDA'), 'NVDA');
  let n = 0; const part = await dayOfAll(list, { get: async u => { if (n++ === 1) throw new Error('HTTP 404'); return good(u); } }); assert.equal(Object.keys(part).length, 25); let k = 0; const many = Array.from({ length: 400 }, (_, i) => [String(1000 + i), 'x' + i]); await assert.rejects(dayOfAll(many, { get: async () => { k++; throw new Error('HTTP 500'); } }), /500/); assert.equal(k, 4); assert.deepEqual(await dayOfAll(list, { get: good, stop: () => true }), {});
});

test('快照的一檔換成報價格式：昨收用快照裡的，舊的快照沒有就從漲跌倒推；沒有報價回傳 null', () => {
  const B = { at: 5, day: '2026-12-28' }; assert.deepEqual(slowQuote('2330', [103, 3, 10, 100], B), { id: '2330', p: 103, trial: null, ref: 100, chg: 3, at: 5, day: '2026-12-28', slow: true });
  assert.ok(Math.abs(slowQuote('2330', [103, 3, 10], B).ref - 100) < 1e-9); assert.equal(slowQuote('2330', undefined, B), null); assert.equal(slowQuote('2330', [0, 0, 0, 1], B), null);
});
test('持股用快照算今天賺賠：沒有報價的不列入，全部沒有就是 null', () => { const H = [{ id: '2330', shares: 1000 }, { id: '1101', shares: 500 }, { id: 'NVDA', shares: 3 }]; assert.deepEqual(holdNow(H, { 2330: [103, 3, 10, 100], 1101: [20, -1, 1, 21] }), { v: 113000, day: 2500, n: 2 }); assert.equal(holdNow(H, {}), null); assert.equal(holdNow(H, undefined), null); assert.equal(holdNow([], { 2330: [1, 1, 1, 1] }), null); });
