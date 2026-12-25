import test from 'node:test'; import assert from 'node:assert/strict';
import { pack, unpack, adjust, exDays, resample, roll, padLeft, byDate, carry, indexOf, slotOf, periodKey, dayNo, dayStr, later, asNow, epsNow, moves, alignChip } from '../web/core/kbars.js';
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
test('分割過的股票：分得出填的是分割前的原價，還是已經換算過的價格', () => {
  const sp = [['2025-06-18', 0.25]], K = { bars: [['2025-01-02', 0, 0, 0, 50], ['2025-07-01', 0, 0, 0, 48]], sp }; assert.equal(later(sp, '2025-06-17'), 0.25); assert.equal(later(sp, '2025-06-18'), 1); assert.equal(later(undefined, '2025-01-01'), 1);
  assert.equal(asNow(K, '2025-01-02', 198), 0.25); assert.equal(asNow(K, '2025-01-02', 51), 1); assert.equal(asNow(K, '2025-07-01', 200), 1, '分割之後買的不用換'); assert.equal(asNow(null, '2025-01-02', 198), 1); assert.equal(asNow(K, '2025-01-02', 0), 1);
});
test('分割過的股票：以前的法人張數和每股盈餘換算成現在的股數；財報已經回頭調整過的不重複換算', () => {
  const sp = [['2025-08-14', 0.25]], bars = [['2025-08-01', 1, 1, 1, 1, 1], ['2025-08-20', 1, 1, 1, 1, 1], ['2025-08-21', 1, 1, 1, 1, 1]]; assert.deepEqual(alignChip(bars, [['2025-08-01', 100], ['2025-08-20', 100], ['2025-08-21', null]], false, 1, sp), [[400, 100, null]]); assert.deepEqual(alignChip(bars, [['2025-08-01', 100]], true, 1), [[100, null, null]]);
  // 淨利 50、舊股數 5 → 每股 10 元；現在 20 股。第二季的財報已經用新股數算
  const q = [[20251, 0, 0, 0, 50, 10], [20252, 0, 0, 0, 60, 3], [20253, 0, 0, 0, 40, 2], [20244, 0, 0, 0, -10, -2]]; assert.deepEqual(epsNow(q, sp, 20).map(r => r[5]), [2.5, 3, 2, -0.5]); assert.deepEqual(epsNow(q, [], 20), q); assert.equal(epsNow([[20251, 0, 0, 0, 50, null]], sp, 20)[0][5], null); assert.equal(epsNow([[20251, 0, 0, 0, null, 10]], sp, null)[0][5], 2.5, '沒有股數可以比就照分割換算');
});
test('配股兩成以上也要換算每股盈餘，不然會像獲利突然腰斬；小額配股照公布的', () => {
  const div = [['2025-08-01', 1, 0.1], ['2026-09-02', 0, 1.9828], ['2025-09-03', 0, 0.25]]; assert.deepEqual(moves([['2025-09-01', 0.8]], div).map(e => [e[0], +e[1].toFixed(4)]), [['2025-09-01', 0.8], ['2026-09-02', 0.3353]], '小額不算；和分割同一件事的不重複'); assert.deepEqual(moves(null, null), []);
  // 緯穎 2026 年：第一、二季用舊股數，第三季（配股後）用新股數。億元與億股
  const q = [[20261, 0, 0, 0, 141.1, 75.95], [20262, 0, 0, 0, 149.7, 80.43], [20263, 0, 0, 0, 233.6, 41.46]], r = epsNow(q, moves([], div), 5.58).map(x => x[5]); assert.deepEqual(r, [25.46, 26.96, 41.46]); assert.ok(Math.abs(r.reduce((a, b) => a + b) - 94.04) < 0.3, '加起來接近官方的累計 94.04 元');
  // 第二季財報在 8 月公布，7 月的配股已經算進去；隔年又配一次，只換算後面那次。股數 10 → 12.5 → 15.625
  assert.deepEqual(epsNow([[20251, 0, 0, 0, 100, 10], [20252, 0, 0, 0, 100, 8], [20262, 0, 0, 0, 100, 6.4]], [['2025-07-15', 0.8], ['2026-07-15', 0.8]], 15.625).map(x => x[5]), [6.4, 6.4, 6.4]);
});
