import test from 'node:test'; import assert from 'node:assert/strict';
import { pack, unpack, adjust, exDays, resample, roll, padLeft, byDate, carry, indexOf, slotOf, periodKey, dayNo, dayStr } from '../web/core/kbars.js';
import { boll, bias, williams, obv, dmi, drawdown, sma, ema, macd } from '../web/core/indicators.js';
import { walk, rng, weekdaysBack } from '../lib/demo.mjs';
const tick = b => b.map(r => [r[0], ...r.slice(1, 5).map(v => Math.round(v * 100) / 100), Math.round(r[5] / 1000) * 1000]);
const bars = tick(walk(rng(3), weekdaysBack('2026-12-24', 900), 100, 0.02));
test('壓縮後還原，價格、日期、量完全一樣；檔案明顯變小', () => {
  const k = pack(bars, { lot: 1000 }), x = JSON.parse(JSON.stringify(k)), u = unpack(x); assert.deepEqual(u.bars, bars); assert.ok(u.factor.every(f => f === 1));
  assert.ok(JSON.stringify(k).length < JSON.stringify(bars).length * 0.55); assert.deepEqual(unpack(pack([])).bars, []); assert.deepEqual(unpack(null).bars, []);
});
test('壓縮：長假、停牌幾個月、零股小量都不會跑掉', () => { const b = [['2020-01-20', 10, 10.5, 9.9, 10.1, 300], ['2020-01-30', 10, 10, 9, 9.5, 12000], ['2021-06-01', 9.5, 9.5, 9.5, 9.5, 0]]; const u = unpack(JSON.parse(JSON.stringify(pack(b, { lot: 1000 })))).bars; assert.deepEqual(u, b); });
test('還原權息：除息日前的價格往下調，報酬率連續', () => {
  const b = [['2026-12-08', 100, 101, 99, 100, 1000], ['2026-12-09', 100, 102, 99, 100, 1000], ['2026-12-10', 95, 97, 95, 96, 1000]], adj = [95, 95, 96], u = unpack(pack(b, { adj })), a = adjust(u.bars, u.factor);
  assert.ok(Math.abs(a[0][4] - 95) < 1e-3); assert.equal(a[2][4], 96); assert.ok(Math.abs(a[1][2] - 96.9) < 1e-3); const e = exDays(u.bars, u.factor); assert.equal(e.length, 1); assert.equal(e[0].date, '2026-12-10'); assert.ok(Math.abs(e[0].pct - 5) < 1e-3);
});
test('週線：週一起算、開高低收與量正確、跨年那週不會切成兩根', () => {
  const b = [['2025-12-29', 10, 12, 9, 11, 1], ['2025-12-31', 11, 15, 11, 14, 2], ['2026-01-02', 14, 14, 8, 9, 3], ['2026-01-05', 9, 10, 9, 10, 4]], w = resample(b, 'W'); assert.deepEqual(w.bars, [['2026-01-02', 10, 15, 8, 9, 6], ['2026-01-05', 9, 10, 9, 10, 4]]); assert.deepEqual(w.end, [2, 3]);
  assert.equal(periodKey.W('2026-12-21'), periodKey.W('2026-12-27')); assert.notEqual(periodKey.W('2026-12-20'), periodKey.W('2026-12-21')); assert.equal(dayStr(dayNo('2024-02-29')), '2024-02-29');
});
test('月線、季線：根數、量總和與日線一致，原始資料不被改動', () => {
  const copy = JSON.stringify(bars); for (const u of ['W', 'M', 'Q']) { const m = resample(bars, u); assert.equal(m.bars.reduce((s, b) => s + b[5], 0), bars.reduce((s, b) => s + b[5], 0), u); assert.equal(m.bars.at(-1)[4], bars.at(-1)[4]); assert.equal(Math.max(...m.bars.map(b => b[2])), Math.max(...bars.map(b => b[2]))); assert.equal(m.bars.length, new Set(bars.map(b => periodKey[u](b[0]))).size); }
  assert.equal(JSON.stringify(bars), copy);
});
test('籌碼換算：買賣超加總、餘額取期末；沒資料是 null 不是 0', () => { assert.deepEqual(roll([null, null, 3, 4, null], [1, 3, 4], 'sum'), [null, 7, null]); assert.deepEqual(roll([1, 2, 3, null], [1, 3], 'last'), [2, 3]); assert.deepEqual(padLeft([1, 2], 4), [null, null, 1, 2]); assert.deepEqual(padLeft([1, 2, 3], 2), [2, 3]); });
test('日期對齊與查找', () => { const b = [['2026-01-05'], ['2026-01-09'], ['2026-01-16']]; assert.deepEqual(byDate(b, [['2026-01-09', 5]]), [null, 5, null]); assert.deepEqual(carry(b, [['2026-01-09', 5]]), [null, 5, 5]); assert.equal(indexOf(b, '2026-01-10'), 1); assert.equal(indexOf(b, '2026-01-01'), -1); assert.equal(slotOf(b, '2026-01-06'), 1); assert.equal(slotOf(b, '2027-01-01'), 2); });
test('布林、乖離、威廉、OBV、DMI、離高點', () => {
  const C = bars.map(b => b[4]), H = bars.map(b => b[2]), L = bars.map(b => b[3]), i = 500, b = boll(C), s = C.slice(i - 19, i + 1), m = s.reduce((a, x) => a + x) / 20, sd = Math.sqrt(s.reduce((a, x) => a + (x - m) ** 2, 0) / 20);
  assert.ok(Math.abs(b.up[i] - (m + 2 * sd)) < 1e-6 && Math.abs(b.dn[i] - (m - 2 * sd)) < 1e-6); assert.ok(Math.abs(bias(C)[i] - (C[i] / m - 1) * 100) < 1e-6);
  const w = williams(H, L, C); assert.ok(w.slice(13).every(v => v <= 0 && v >= -100)); assert.deepEqual(obv([1, 2, 2, 1], [5, 6, 7, 8]), [0, 6, 6, -2]);
  const up = Array.from({ length: 80 }, (_, k) => 10 + k), d = dmi(up.map(v => v + 1), up.map(v => v - 1), up); assert.ok(d.pdi.at(-1) > d.mdi.at(-1) && d.adx.at(-1) > 90); assert.equal(d.adx[26], null); assert.ok(d.adx[27] != null);
  const dd = drawdown(C, 240); for (let k = 300; k < 320; k++) assert.ok(Math.abs(dd[k] - (C[k] / Math.max(...C.slice(k - 239, k + 1)) - 1) * 100) < 1e-9);
});
