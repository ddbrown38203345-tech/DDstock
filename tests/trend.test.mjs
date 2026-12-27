// 疊在主圖的指標、照規則看趨勢、當日走勢和區塊圖的計算
import test from 'node:test'; import assert from 'node:assert/strict';
import { OVERS, costLine, heikin, last, sar, supertrend, vwap } from '../web/core/over.js';
import { autoLines, checklist, deduct, diverge, gaps, levels, structure, swings } from '../web/core/trend.js';
import { FULL, heatOf, shade, short } from '../web/core/heat.js';
import { rng, walk, weekdaysBack } from '../lib/demo.mjs';

const days = weekdaysBack('2026-12-24', 400), near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} ≠ ${b}`);
// 照指定的轉折價格連出來的走勢
const path = (P, step = 12) => { const out = []; for (let i = 1; i < P.length; i++) for (let k = 0; k < step; k++) { const c = P[i - 1] + (P[i] - P[i - 1]) * (k + 1) / step, o = P[i - 1] + (P[i] - P[i - 1]) * k / step; out.push([days[out.length], o, Math.max(o, c) + 0.2, Math.min(o, c) - 0.2, c, c > o ? 200 : 100]); } return out; };
const many = Array.from({ length: 6 }, (_, k) => walk(rng(71 + k), days, 60, 0.02)), ctx = b => ({ bars: b, unit: 'D', days: b.length, end: b.map((_, i) => i), chip: { f: b.map((_, i) => (i % 5) - 2), t: b.map((_, i) => (i % 3) - 1) } });

test('疊在主圖的每個指標：長度對得上，沒有的位置留空，不會看到以後的資料', () => {
  for (const b of many) for (const o of OVERS) { const c = ctx(b); assert.ok(o.has(c), o.id); assert.ok(o.name && o.how.length > 20, o.id); const L = o.calc(c), cut = ctx(b.slice(0, 300)), S = o.calc({ ...cut, chip: { f: c.chip.f.slice(0, 300), t: c.chip.t.slice(0, 300) } }); L.forEach((l, i) => { assert.equal(l.v.length, b.length); assert.ok(l.v.every(v => v === null || Number.isFinite(v)), `${o.id} ${l.name}`); assert.ok(l.v.at(-1) > 0, l.name); assert.equal(l.v[299], S[i].v[299], `${o.id} 用到以後的資料`); }); }
});
test('SuperTrend 和 SAR：偏多時線在股價下面，偏空時在上面', () => { for (const b of many) for (const x of [supertrend(b), sar(b)]) b.forEach((r, i) => { if (x.v[i] == null) return; if (x.up[i]) assert.ok(x.v[i] <= r[4] + 1e-9); else assert.ok(x.v[i] >= r[4] - 1e-9); }); });
test('VWAP 每個月重算；上一段高低點不會用到這個月', () => { const b = [['2026-10-30', 1, 12, 8, 10, 100], ['2026-11-02', 1, 22, 18, 20, 50], ['2026-11-03', 1, 32, 28, 30, 50]]; assert.deepEqual(vwap(b), [10, 20, 25]); assert.deepEqual(last(b), [[null, 12, 12], [null, 8, 8]]); });
test('法人推算成本：只算買超的那幾天，買越多算越重', () => { const b = Array.from({ length: 30 }, (_, i) => ['d', 1, 10 + i, 10 + i, 10 + i, 1]), v = costLine(b, b.map((_, i) => i === 5 ? 100 : i === 6 ? 300 : -50)); assert.equal(v[18], null, '資料太少不算'); near(v[25], (15 * 100 + 16 * 300) / 400); });
test('平均 K 線：高低包住實體，時間和量不變', () => { for (const [i, r] of heikin(many[0]).entries()) { assert.ok(r[2] >= Math.max(r[1], r[4]) && r[3] <= Math.min(r[1], r[4])); assert.equal(r[0], many[0][i][0]); assert.equal(r[5], many[0][i][5]); } });

test('趨勢結構：高低點都墊高是往上，都降低是往下，收盤跌破前低就算被破壞', () => {
  const up = path([50, 70, 60, 85, 72, 100, 88, 96]), dn = path([100, 80, 90, 65, 76, 50, 62, 55]), S = swings(up);
  assert.equal(structure(up).k, 'up'); assert.equal(structure(up).broke, ''); near(structure(up).key, 87.8, 0.5); assert.equal(structure(dn).k, 'dn'); assert.ok(S.every((s, i) => !i || s.up !== S[i - 1].up), '高低要交錯'); assert.equal(S.at(-1).open, true, '最後一個還沒確定');
  const bad = path([50, 70, 60, 85, 72, 100, 88, 96, 80]); assert.equal(structure(bad).broke, 'dn'); assert.equal(checklist(bad).k, 'turn'); assert.equal(checklist(up).k, 'up'); assert.equal(checklist(dn).k, 'dn'); assert.equal(structure(up.slice(0, 15)), null, '資料太少不判斷');
  for (const b of many) for (const r of checklist(b).rows) assert.ok([1, 0, -1].includes(r.v) && r.why);
});
test('自動趨勢線：畫出來之後，收盤都沒有明顯穿過去；支撐壓力至少碰過兩次', () => {
  let n = 0; for (const b of many) { for (const l of autoLines(b)) { n++; const m = (l.b.p - l.a.p) / (l.b.i - l.a.i); assert.ok(l.up ? m <= 0 : m >= 0); assert.ok(l.hit >= 2); } for (const v of levels(b)) { assert.ok(v.n >= 2); assert.equal(v.up, v.p > b.at(-1)[4]); } } assert.ok(n > 2);
});
test('缺口：補掉的不列，只補一半的縮小；均線扣抵拿的是下一根會離開的那天', () => {
  const flat = Array.from({ length: 30 }, (_, i) => [days[i], 100, 101, 99, 100, 1]), g = [...flat, [days[30], 110, 112, 108, 111, 1], [days[31], 110, 111, 105, 110, 1]]; assert.deepEqual(gaps(g), [{ i: 30, lo: 101, hi: 105, up: true }]); assert.deepEqual(gaps([...g, [days[32], 104, 105, 100, 101, 1]]), []);
  const d = deduct(g, 20); assert.equal(d.i, 12); assert.equal(d.up, true); assert.equal(deduct(g, 99), null);
});
test('背離：股價和 RSI 方向相反才算', () => { for (const b of many) for (const d of diverge(b)) assert.ok(d.up ? d.pb < d.pa : d.pb > d.pa); });

test('區塊圖：每檔只算一次，合起來等於全部；太小的產業合在一起', () => {
  const R = Array.from({ length: 200 }, (_, i) => ({ id: String(1000 + i), name: '股' + i, ind: ['半導體業', '光電業', '電機機械', `小${i % 30}業`][i % 4], th: i % 2 ? 'a b' : '', amt: 200 - i, chg: i % 7 - 3, f1: i % 5 - 2, t1: i % 3 ? null : 1 })), sum = R.reduce((s, r) => s + r.amt, 0);
  for (const by of ['ind', 'th']) for (const mode of ['chg', 'big']) { const H = heatOf([...R, { id: '0050', name: 'ETF', ind: 'ETF', amt: 9999, chg: 1 }], { by, mode, names: { a: '甲', b: '乙' }, most: 40 }), all = H.groups.flatMap(g => [...g.in, ...g.rest]); assert.equal(new Set(all.map(x => x.r.id)).size, all.length, '不能重複'); near(H.groups.reduce((s, g) => s + g.v, 0), H.total, 1e-6); if (mode === 'chg') near(H.total, sum, 1e-6); for (const x of all) assert.ok(Number.isFinite(shade(x, mode))); }
  assert.deepEqual(heatOf([]), { groups: [], total: 0, shown: 0 }); assert.equal(short('電子零組件業'), '電子零組件'); assert.ok(FULL.chg && FULL.big);
});
