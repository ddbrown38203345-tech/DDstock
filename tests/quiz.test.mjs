// 看圖練習：買賣結果、出題範圍、成績單
import test from 'node:test'; import assert from 'node:assert/strict';
import { BACK, HOLD, ZERO, pickDay, play, report, room, tally } from '../web/core/quiz.js';
import { FEE, TAX } from '../web/core/risk.js';
import { analyze } from '../web/core/stock.js';
import { readBackup } from '../web/core/backup.js';
import { rng, walk, weekdaysBack } from '../lib/demo.mjs';

const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} ≠ ${b}`), COST = (FEE * 2 + TAX) * 100, D = weekdaysBack('2026-12-24', 60), flat = (fix = {}) => D.map((d, i) => [d, ...(fix[i] || [100, 101, 99, 100]), 1]);
test('隔天開盤買、第 20 天收盤賣，扣掉手續費和稅', () => { const r = play(flat({ 11: [102, 103, 101, 102], 30: [110, 116, 109, 115] }), 10, 0.08); assert.deepEqual([r.buy, r.entry, r.exit, r.how, r.n], [D[11], 102, D[30], 'time', HOLD]); near(r.pct, (115 / 102 - 1) * 100 - COST); near(r.pct, r.held); near(r.top, (116 / 102 - 1) * 100); near(r.low, (99 / 102 - 1) * 100); });
test('盤中碰到停損就用停損價賣；跳空跌破用開盤價，賠得比停損多；賣掉之後漲回來也不算', () => {
  const a = play(flat({ 14: [98, 98, 90, 97], 30: [120, 121, 119, 120] }), 10, 0.05); assert.deepEqual([a.how, a.price, a.n, a.exit], ['stop', 95, 4, D[14]]); near(a.pct, -5 - COST); near(a.held, 20 - COST);
  const b = play(flat({ 14: [80, 82, 78, 81] }), 10, 0.05); assert.equal(b.price, 80); near(b.pct, -20 - COST); const c = play(flat({ 11: [100, 100, 94, 96] }), 10, 0.05); assert.equal(c.n, 1, '買進當天就跌到停損');
});
test('後面不到 20 天、或那天沒有成交，不出題', () => { assert.equal(play(flat(), 40, 0.05), null); assert.ok(play(flat(), 39, 0.05)); assert.equal(play(flat({ 11: [0, 0, 0, 0] }), 10, 0.05), null); });
test('出題的日子：前面夠算季線，後面看得到結果；太短的股票不出題', () => {
  for (const u of [0, 0.5, 0.999999]) { const i = pickDay(500, () => u); assert.ok(i >= BACK && i + HOLD < 500); } assert.equal(pickDay(BACK + HOLD + 2), -1); assert.ok(pickDay(BACK + HOLD + 3) >= BACK); const b = walk(rng(3), weekdaysBack('2026-12-24', 500), 50, 0.02), r = rng(8);
  for (let k = 0; k < 60; k++) { const i = pickDay(b.length, r); assert.ok(analyze({ bars: b.slice(0, i + 1), level: 3 }).ok); assert.ok(play(b, i, 0.08)); }
});
test('停損距離和個股頁用同一套：2.5 倍震幅，最近 4%、最遠 12%', () => { near(room(100, 1), 0.04); near(room(100, 3), 0.075); near(room(100, 9), 0.12); const b = walk(rng(4), weekdaysBack('2026-12-24', 400), 50, 0.02), a = analyze({ bars: b, level: 3 }); near(1 - a.levels.stop / a.close, room(a.close, a.atr), 1e-9); });
test('成績：買和跳過分開算，每題都買的平均當對照', () => {
  let s = {}; for (const [b, p] of [[1, 10], [1, -6], [0, -8], [0, 4]]) s = tally(s, !!b, p); assert.deepEqual(s, { n: 4, all: 0, buy: 2, sum: 4, win: 1, up: 10, down: -6, skip: 2, dodge: 1 }); const r = report(s); assert.equal(r.avg, 2); assert.equal(r.base, 0); assert.equal(r.rate, 50); assert.equal(r.up, 10); assert.equal(r.down, -6); assert.match(r.tips[0], /再做 16 題/);
  assert.equal(report({}), null); assert.match(report({ ...ZERO, n: 3, skip: 3 }).head, /還沒有買過/); assert.equal(report({ ...ZERO, n: 3, skip: 3 }).rate, null);
});
test('建議跟著成績走，不會說一定賺', () => {
  const S = o => report({ ...ZERO, ...o }).tips.join(''); assert.match(S({ n: 30, all: 30, buy: 10, sum: 30, win: 5, up: 60, down: -30, skip: 20 }), /有幫助[\s\S]*賺的比賠的大/); assert.match(S({ n: 30, all: 60, buy: 10, sum: -10, win: 5, up: 10, down: -20, skip: 20 }), /還差[\s\S]*賠的比賺的大/); assert.match(S({ n: 30, all: 30, buy: 29, sum: 30, win: 15, up: 90, down: -60, skip: 1 }), /差不多[\s\S]*每題都買/);
});
test('成績放進備份，格式不對的變成 0', () => { const q = readBackup(JSON.stringify({ app: 'ddstock', v: 1, data: { quiz: { ...ZERO, n: 3, sum: -2.5, win: 'x', z: 1 } } })).data.quiz; assert.deepEqual(q, { ...ZERO, n: 3, sum: -2.5 }); });
