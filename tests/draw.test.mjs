// 專業看圖：畫線工具、復原、分價量、指標總覽和明天的門檻價
import test from 'node:test'; import assert from 'node:assert/strict';
import { MOST, TEXT, TOOLS, ahead, goal, grip, history, hit, odds, profile, shift, style, tidy, turn } from '../web/core/ink.js';
import { readBackup } from '../web/core/backup.js'; import { PANEL } from '../web/core/panels.js';
import { RULES, RULE, edge, prep } from '../web/core/strategy.js'; import { rng, walk, weekdaysBack } from '../lib/demo.mjs';

const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} ≠ ${b}`), P = (d, p) => ({ d, p }), A = P('2026-12-01', 100), B = P('2026-12-10', 90), E = P('2026-12-10', 120);
const back = ink => readBackup(JSON.stringify({ app: 'ddstock', v: 1, data: { 'ink.2330': ink } })).data['ink.2330'];

test('每一種畫線存進備份再還原，一個欄位都不少；舊的三種照樣能用', () => {
  const l = [{ id: 'a1', t: 'h', a: A }, { id: 'a2', t: 'l', a: A, b: B }, { id: 'a3', t: 'f', a: A, b: B }, { id: 'a4', t: 'c', a: A, b: B, e: E, k: 'b', w: 3 }, { id: 'a5', t: 'b', a: A, b: B, s: 1 }, { id: 'a6', t: 'p', a: A, b: B, e: E, z: 1 }, { id: 'a7', t: 'm', a: A, x: '跌破就賣', k: 'o' }];
  assert.deepEqual(back(l), l); assert.deepEqual(Object.keys(TOOLS).filter(k => k !== 'r').sort(), [...new Set(l.map(x => x.t))].sort(), '除了量尺，每一種都要存得起來');
});
test('備份檔裡看不懂的畫線、樣式和超長的文字：不要或改回預設，不會帶進畫面', () => {
  assert.deepEqual(back([{ id: 'x', t: 'c', a: A, b: B }, { id: 'x', t: 'zz', a: A }, { id: 'x', t: 'constructor', a: A }, { id: 'x', t: 'm', a: A, x: '  ' }, { id: 'x', t: 'l', a: A, b: { d: '壞的', p: 1 } }, null]), []);
  const [s] = back([{ id: '<b>1', t: 'm', a: A, x: '長'.repeat(99), k: '__proto__', w: 9, s: 'x', z: 'yes', evil: 1 }]); assert.deepEqual(s, { id: 'b1', t: 'm', a: A, x: '長'.repeat(TEXT) }); assert.deepEqual(style({ k: 'y', w: 2, s: 0, z: 0 }), {}, '預設值不用存');
  assert.equal(tidy({ id: 'q', t: 'r', a: A, b: B }), null, '量尺不存'); assert.equal(MOST, 40);
});
test('風險框：目標先抓停損距離的兩倍，賺賠比照目標算', () => { assert.equal(goal(100, 92), 116); const o = odds(100, 92, 116); near(o.risk, -8); near(o.gain, 16); near(o.rr, 2); assert.equal(odds(100, 100, 120).rr, 0, '停損等於買進價時不能除以零'); });
test('通道：第三點決定另一邊離多遠，兩邊永遠平行；按 Shift 轉到最近的 15 度', () => {
  const [p, q] = shift({ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 5, y: 25 }); assert.deepEqual([p, q], [{ x: 0, y: 20 }, { x: 10, y: 30 }]); assert.deepEqual(shift({ x: 3, y: 0 }, { x: 3, y: 9 }, { x: 3, y: 4 })[0], { x: 3, y: 4 });
  const t = turn({ x: 0, y: 0 }, { x: 100, y: 4 }); near(t.y, 0); near(t.x, Math.hypot(100, 4)); const u = turn({ x: 0, y: 0 }, { x: 10, y: 11 }); near(u.x, u.y);
});
test('點得到每一種圖形，也只有選到的端點才能拖', () => {
  const b = { id: 'b', t: 'b', a: { x: 10, y: 10 }, b: { x: 60, y: 60 } }, c = { id: 'c', t: 'c', a: { x: 0, y: 100 }, b: { x: 50, y: 100 }, e: { x: 20, y: 140 } }, p = { id: 'p', t: 'p', a: { x: 200, y: 50 }, b: { x: 200, y: 80 }, e: { x: 200, y: 10 } }, m = { id: 'm', t: 'm', a: { x: 300, y: 50 }, box: { l: 300, r: 360, t: 40, b: 60 } }, S = [b, c, p, m];
  assert.equal(hit(S, { x: 12, y: 30 }, 400), 'b'); assert.equal(hit(S, { x: 35, y: 35 }, 400), null, '點方框裡面不算，才不會擋住看圖'); assert.equal(hit(S, { x: 390, y: 141 }, 400), 'c', '通道的另一邊往右延伸也點得到'); assert.equal(hit(S, { x: 270, y: 79 }, 400), 'p'); assert.equal(hit(S, { x: 340, y: 45 }, 400), 'm');
  assert.equal(grip(p, { x: 203, y: 82 }), 'b'); assert.equal(grip(p, { x: 240, y: 65 }), ''); assert.equal(grip(m, { x: 300, y: 50 }), '', '文字整塊拖，沒有端點');
});
test('復原和重做：退回去再畫新的，就不能重做舊的；最多記 50 步', () => {
  const h = history([]); assert.equal(h.canUndo, false); h.set([1]); h.set([1, 2]); assert.deepEqual(h.undo(), [1]); assert.equal(h.canRedo, true); assert.deepEqual(h.redo(), [1, 2]); h.undo(); h.set([1, 3]); assert.equal(h.canRedo, false); assert.deepEqual(h.undo(), [1]); assert.deepEqual(h.undo(), []); assert.deepEqual(h.undo(), []);
  for (let i = 0; i < 80; i++) h.set([i]); let n = 0; while (h.canUndo) { h.undo(); n++; } assert.equal(n, 50);
});
test('分價量：每個價位加起來等於總量，跳空沒成交的價位是零', () => {
  const bars = Array.from({ length: 10 }, (_, i) => ['d', 0, i < 5 ? 12 : 32, i < 5 ? 10 : 30, 11, 100]), v = profile(bars, 22); near(v.reduce((s, x) => s + x.v, 0), 1000); near(v[0].v, 250); near(v[10].v, 0); near(v.at(-1).v, 250); assert.deepEqual(profile(bars.slice(0, 3)), []); assert.deepEqual(profile(bars.map(b => [...b.slice(0, 5), 0])), [], '指數沒有量，不畫');
});
test('右邊的空白日期：日線跳過週末，月底不會跳過二月', () => { assert.deepEqual(ahead('2026-12-24', 'D', 3), ['2026-12-25', '2026-12-28', '2026-12-29']); assert.deepEqual(ahead('2026-12-24', 'W', 2), ['2026-12-31', '2027-01-07']); assert.deepEqual(ahead('2026-12-31', 'M', 3), ['2027-01-31', '2027-02-28', '2027-03-31']); });

const days = weekdaysBack('2026-12-24', 700), many = Array.from({ length: 8 }, (_, k) => walk(rng(31 + k), days, 60, 0.02));
test('指標總覽：只有偏多、偏空和沒資料三種，資料不夠的那幾天留空', () => {
  for (const unit of ['D', 'W']) { const l = PANEL.sum.calc({ bars: many[0], unit, chip: {}, days: many[0].length }); assert.equal(l.length, 4, '沒有法人資料就不列'); for (const s of l) { assert.equal(s.v.length, many[0].length); assert.ok(s.v.every(v => [1, -1, null].includes(v)), s.name); } assert.equal(l[1].v[58], null); assert.notEqual(l[1].v[59], null); }
  assert.match(PANEL.sum.how, /不能當成五個人都同意/);
});
test('明天的門檻價：收在那裡就會出現訊號，差一點點就不會', () => {
  let n = 0; for (const b of many) for (const r of RULES) for (const side of ['sell', 'buy']) {
    const e = edge(b, r, side); if (!e || e.now) continue; n++; const c = b.at(-1)[4], vol = b.slice(-20).reduce((s, x) => s + x[5], 0) / 20, on = p => { const x = prep([...b.slice(-520), ['9999-12-31', c, Math.max(c, p), Math.min(c, p), p, vol]]); return !!(side === 'buy' ? r.in : r.out)(x, x.n - 1); };
    assert.ok(on(e.p), `${r.id} ${side} 到了要有訊號`); assert.ok(!on(e.p + (c - e.p) * 0.02), `${r.id} ${side} 還差一點不能有`); assert.ok(Math.abs(e.p / c - 1) <= 0.1 + 1e-9, '台股一天最多一成'); assert.equal(e.up, e.p > c);
  } assert.ok(n > 40, `只試到 ${n} 個`);
});
test('明天的門檻價：要看整根 K 棒的買進規則和資料不夠的股票，不猜', () => { assert.equal(edge(many[0].slice(0, 200), RULE.ma20, 'buy'), null); for (const r of RULES.filter(r => ['kd', 'bos', 'donch'].includes(r.id))) assert.equal(edge(many[0], r, 'buy'), null, r.id); });
