// 盤中快照：只收今天的、除權息用參考價比、配股的先不放；太少檔就不換；上鎖後打得開
import test from 'node:test'; import assert from 'node:assert/strict';
import { base, board, boardUS, put, putUS, usOpen } from '../scripts/board.mjs'; import { fromB64, keyOf, unseal } from '../web/core/lock.js'; import { unpackTick } from '../web/core/day.js';

const day = '2026-12-24', at = (hm, d = day) => Date.parse(`${d}T${hm}:00+08:00`) / 1e3, one = (sym, d, pv, a, b) => ({ symbol: sym, response: [{ meta: { gmtoffset: 28800, regularMarketPrice: b, regularMarketTime: at('13:30', d), previousClose: pv, regularMarketVolume: 1e7 }, timestamp: [at('09:00', d), at('13:30', d)], indicators: { quote: [{ close: [a, b] }] } }] });
test('除權息當天和參考價比；有配股的先不放；其他天照常', () => { const x = { pv: 100, c: 98 }; assert.equal(base(['甲', 0, 100, [], [day, 3, 0]], x, day).pv, 97); assert.equal(base(['甲', 0, 100, [], [day, 3, 1]], x, day), null); assert.equal(base(['甲', 0, 100, [], ['2026-12-25', 3, 0]], x, day).pv, 100); assert.equal(base(undefined, x, day).pv, 100); assert.equal(base(['甲', 0, 100, [], [day, 200, 0]], x, day), null); });
test('只收今天的報價，上市上櫃的代號不會弄錯，上鎖後打得開', async () => {
  const seen = [], get = async u => { const s = decodeURIComponent(u.split('symbols=')[1].split('&')[0]).split(','); seen.push(...s); return { spark: { result: s.map(k => one(k, k.startsWith('1101') ? '2026-12-23' : day, 100, 100, 103)) } }; };
  const b = await board({ 2330: ['甲', false], 6488: ['乙', true], 1101: ['丙', false] }, { day, get }); assert.deepEqual(seen.sort(), ['1101.TW', '2330.TW', '6488.TWO', '^TWII', '^TWOII']); assert.equal(b.n, 2); assert.deepEqual(b.live['2330'], [103, 3, 10.3, 100]); assert.deepEqual(b.ix, { TWII: [103, 100], TPEX: [103, 100] }); assert.ok(!b.live['^TWII'], '指數不混在個股裡'); assert.equal(b.at, at('13:30') * 1e3);
  const key = await keyOf('only-for-test-0000', new Uint8Array(16), 1000), out = {}; await put({ patch: async (p, v) => { out[p] = v; } }, key, b, day); assert.deepEqual(Object.keys(out).sort(), ['site/live', 'site/tick'], '只能寫這兩格'); assert.ok(!JSON.stringify(out).includes('103'));
  assert.deepEqual(JSON.parse(await unseal(key, fromB64(out['site/live'].d), 'live')).ix.TWII, [103, 100]);
  const T = JSON.parse(await unseal(key, fromB64(out['site/tick'].d), 'tick')); assert.equal(T.day, day); assert.deepEqual(unpackTick(T.rows['6488'], { d: day }).p.filter(v => v != null), [100, 103]);
});
test('美股快照：標普 500 剛有成交才算開盤中；指數和個股分開放，上鎖後打得開', async () => {
  const T = h => Date.parse(`2026-12-28T${h}:00-05:00`) / 1e3, us = (sym, a, b, h = '10:30') => ({ symbol: sym, response: [{ meta: { gmtoffset: -18000, regularMarketPrice: b, regularMarketTime: T(h), previousClose: 100, regularMarketVolume: 1e7 }, timestamp: [T('09:30'), T(h)], indicators: { quote: [{ close: [a, b] }] } }] }), get = h => async u => ({ spark: { result: decodeURIComponent(u.split('symbols=')[1].split('&')[0]).split(',').map(s => us(s, 101, 103, h)) } }), now = T('10:35') * 1e3;
  const b = await boardUS({ now, get: get('10:30'), list: [{ id: 'NVDA' }] }); assert.equal(b.day, '2026-12-28'); assert.deepEqual(b.live.NVDA.slice(0, 2), [103, 3]); assert.deepEqual(b.ix.SPX, [103, 100]); assert.ok(!Object.keys(b.live).some(k => k[0] === '^'));
  assert.equal(await boardUS({ now: T('16:50') * 1e3, get: get('16:00'), list: [{ id: 'NVDA' }] }), null, '收盤了'); assert.equal(usOpen(null, now), false);
  const key = await keyOf('only-for-test-0000', new Uint8Array(16), 1000), out = {}; await putUS({ patch: async (p, v) => { out[p] = v; } }, key, b); assert.deepEqual(Object.keys(out), ['site/us']); const o = JSON.parse(await unseal(key, fromB64(out['site/us'].d), 'us')); assert.equal(unpackTick(o.tick.NVDA, { d: o.day, a: 570, z: 960 }).p.at(-1), 103); assert.ok(!JSON.stringify(out).includes('103'));
});
