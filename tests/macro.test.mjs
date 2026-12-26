// 總經風向與歷史大跌：不偷看未來、門檻、跌幅與天數、跟著燈號會賠多少
import test from 'node:test'; import assert from 'node:assert/strict';
import { MACRO, WIN, BANDS, DROPS, CASES, bandOf, align, stateOf, macro, drops, newDrops, breaks, cases } from '../web/core/macro.js';
import { rng, walk, weekdaysBack } from '../lib/demo.mjs';

const day = weekdaysBack('2026-12-24', 1200), X = id => MACRO.find(x => x.id === id), bar = (d, c) => [d, c, c * 1.01, c * 0.99, c, 1], line = (d, v) => v.map((c, i) => bar(d[i], c));
const SRC = Object.fromEntries(['DXY', 'TNX', 'IRX', 'HYG', 'IEF', 'VIX'].map((k, i) => [k, walk(rng(31 + i), day, 100, 0.01)])), TW = walk(rng(7), day, 10000, 0.012);

test('台股收盤時，只看得到美國前一天的收盤', () => { const us = [bar('2026-01-05', 1), bar('2026-01-06', 2), bar('2026-01-08', 3)]; assert.deepEqual(align(us, ['2026-01-05', '2026-01-06', '2026-01-07', '2026-01-08', '2026-01-09']), [null, 1, 2, 2, 3]); });
test('順風、逆風的門檻：剛好到門檻才算，方向相反的項目要反過來', () => {
  const v = n => [...Array(WIN).fill(100), n]; assert.equal(stateOf(X('usd'), v(102)).at(-1), -1, '美元漲 2% 是逆風'); assert.equal(stateOf(X('usd'), v(101.9)).at(-1), 0); assert.equal(stateOf(X('usd'), v(98)).at(-1), 1); assert.equal(stateOf(X('cred'), v(102)).at(-1), 1, '信用比往上是順風');
  assert.equal(stateOf(X('y10'), [...Array(WIN).fill(4), 4.31]).at(-1), -1, '殖利率看差幾個百分點'); assert.equal(stateOf(X('y10'), [...Array(WIN).fill(4), 4.2]).at(-1), 0); assert.deepEqual(stateOf(X('vix'), [15, 20, 30, null]), [1, 0, -1, null]); assert.equal(stateOf(X('usd'), [100, 200]).at(-1), null, '不到 60 天算不出來');
});
test('沒有偷看未來：把後面的資料拿掉，之前每一天的分數完全一樣', () => {
  const full = macro(TW, SRC), cut = 1100, less = macro(TW.slice(0, cut), Object.fromEntries(Object.entries(SRC).map(([k, b]) => [k, b.slice(0, cut)]))), at = new Map(full.hist); let n = 0; for (const [d, s] of less.hist) if (at.has(d)) { n++; assert.equal(at.get(d), s, d); } assert.ok(n > 100); assert.equal(full.items.length, 5); assert.equal(full.band, bandOf(full.score));
});
test('分數一定落在其中一段；資料不夠就不列', () => { for (let s = -5; s <= 5; s++) assert.ok(bandOf(s), String(s)); assert.equal(new Set(BANDS.map(b => b[0])).size, BANDS.length); assert.equal(macro(TW, {}), null); const one = macro(TW, { DXY: SRC.DXY, HYG: SRC.HYG }); assert.deepEqual(one.items.map(x => x.id), ['usd'], '信用比缺了公債就不算'); });

// 從 100 跌到 70，再漲回來
const path = [...Array(80).fill(100), 95, 90, 80, 70, 75, 85, 99, 100, 105], D = weekdaysBack('2026-12-24', path.length), T = line(D, path), top = D[79], E = [{ id: 'x', name: '測試', top }];
test('大跌：高點、低點、跌幅、單日最慘、漲回來的日子', () => { const [d] = drops(T, {}, { list: E }); assert.deepEqual([d.top, d.low], [[top, 100], [D[83], 70]]); assert.equal(d.fall, -30); assert.equal(d.need, 42.9); assert.deepEqual(d.worst, [D[83], -12.5]); assert.equal(d.back[0], D[87]); assert.equal(d.now, null); assert.equal(d.m60[0], D[80], '第一天就跌破季線'); assert.equal(d.rule, null, '沒有燈號就不算'); });
test('跟著燈號：轉燈號的隔天才少跌，換股票比例要扣成本', () => {
  const lv = Array(path.length).fill(3); for (let i = 81; i < lv.length; i++) lv[i] = 0; const [d] = drops(T, {}, { list: E, level: lv, cap: [0, 30, 55, 100], cost: 0 }); assert.equal(d.rule, -10, '第 81 天收盤才轉紅燈，那天的跌幅照賠'); assert.deepEqual(d.lamp, [D[81], -10, 0]); const [c] = drops(T, {}, { list: E, level: lv, cap: [0, 30, 55, 100], cost: 0.01 }); assert.ok(c.rule < d.rule);
});
test('還沒漲回來的，寫現在離高點多遠；只算到指定的那天', () => { const t = T.slice(0, 86), [d] = drops(t, {}, { list: E }); assert.equal(d.back, null); assert.equal(d.now, -15); const [e] = drops(T, {}, { list: [{ ...E[0], to: D[81] }] }); assert.deepEqual([e.low[0], e.fall], [D[81], -10]); });
test('名單之後又跌超過 15% 的會自動加上，跌不夠的不加', () => {
  const go = p => newDrops(line(weekdaysBack('2026-12-24', p.length), p), [{ top: weekdaysBack('2026-12-24', p.length)[0] }]); const a = go([100, 90, 101, 110, 95, 90, 111, 100, 112]); assert.equal(a.length, 1); assert.match(a[0].name, /^2026 年 12 月開始的下跌$/); assert.equal(go([100, 90, 101, 110, 100, 111]).length, 0); assert.equal(go([100, 90, 95]).length, 0, '還在上一次裡面'); assert.equal(new Set(DROPS.map(d => d.id)).size, DROPS.length); assert.deepEqual(DROPS.map(d => d.top), DROPS.map(d => d.top).sort());
});
test('跌破季線：站上 20 天以上才跌破的算一次，看後面 60 天又跌多少', () => { const p = []; for (let k = 0; k < 14; k++) p.push(...Array.from({ length: 80 }, (_, i) => 100 + i * 0.2), ...Array(65).fill(k % 7 ? 98 : 85)); const r = breaks(line(weekdaysBack('2026-12-24', p.length), p)); assert.ok(r.n >= 10); assert.ok(r.big < r.n); assert.equal(breaks(T), null, '次數太少不下結論'); });
test('情況對照：用當天或之前最近一次的收盤，缺太久就留白', () => { const d = weekdaysBack('2026-12-24', 6300), tw = d.map((x, i) => bar(x, 100 + i)), r = cases(tw, { GOLD: tw }); assert.deepEqual(r.map(x => x.id), CASES.map(x => x.id)); for (const x of r) { assert.ok(Number.isFinite(x.r[0]), x.id); assert.equal(x.r[2], x.r[0]); assert.equal(x.r[1], null, '沒有資料'); } for (const c of CASES) assert.ok(c.from < c.to && c.what.length > 20 && c.when.length > 5, c.id); });
