// 模擬帳戶：成交價、停損、除權息、分割、漲跌停都要和真的市場一樣，而且不能偷看後面的資料
import test from 'node:test';
import assert from 'node:assert/strict';
import { run, openDay, dueDay } from '../web/core/paper.js';
import { restDays } from '../web/core/dates.js';

const D = ['2026-01-05', '2026-01-06', '2026-01-07', '2026-01-08', '2026-01-09', '2026-01-12'];
const K = (rows, factor = null, sp = []) => ({ bars: rows.map((r, i) => [D[i], ...r, 1000]), factor: factor || rows.map(() => 1), sp });
const flat = K(D.map(() => [100, 100.5, 99.5, 100])), free = { rate: 0, min: 0 }, tax = v => Math.floor(v * 0.003 + 1e-6), // 手續費當 0，交易稅照扣
  near = (a, b, e = 0.01) => assert.ok(Math.abs(a - b) <= e, `${a} 應該是 ${b}`);
const buy = (o = {}) => ({ i: 'a001', t: 'buy', id: '2330', q: 1000, d: D[0], p: 100, s: 95, ...o });

test('下一個交易日用開盤價成交，扣手續費；還沒有新資料就是等待中', () => {
  const k = K([[100, 101, 99, 100], [102, 104, 101, 103], [103, 106, 103, 105]]), r = run([buy()], { 2330: k }, flat), p = r.pos[0];
  assert.equal(p.q, 1000); near(p.amt, 102000 + 145); near(r.money, 1e6 - 102145); assert.equal(p.first, D[1]); assert.equal(p.c, 105); assert.equal(r.fills[0].p, 102);
  near(p.pnl, 105000 - 149 - 315 - 102145); near(r.total, 1e6 + p.pnl); assert.equal(r.wait.length, 0);
  const w = run([buy({ d: D[5] })], { 2330: k }, flat); assert.equal(w.wait.length, 1); assert.equal(w.total, 1e6); assert.equal(w.days.length, 0);
});
test('停損：碰到就賣，跳空跌破用開盤價，買進當天也算', () => {
  const a = run([buy()], { 2330: K([[100, 101, 99, 100], [100, 101, 97, 98], [98, 99, 94, 96]]) }, flat, { fees: free }); assert.equal(a.closed[0].p, 95); assert.equal(a.closed[0].how, 'stop'); assert.equal(a.pos.length, 0); assert.equal(a.closed[0].d, D[2]); near(a.closed[0].after, (96 / 95 - 1) * 100);
  const b = run([buy()], { 2330: K([[100, 101, 99, 100], [100, 101, 97, 98], [91, 93, 90, 92]]) }, flat, { fees: free }); assert.equal(b.closed[0].p, 91);
  const c = run([buy()], { 2330: K([[100, 101, 99, 100], [100, 101, 94, 99], [99, 99, 98, 99]]) }, flat, { fees: free }); assert.equal(c.closed[0].d, D[1]); assert.equal(c.closed[0].p, 95); assert.equal(c.closed[0].days, 0);
});
test('買不到的情況：漲停鎖死、開盤就跌破停損、錢不夠', () => {
  const up = run([buy()], { 2330: K([[100, 101, 99, 100], [110, 110, 110, 110], [112, 113, 111, 112]]) }, flat); assert.match(up.fail[0].why, /漲停/); assert.equal(up.pos.length, 0); assert.equal(up.fail[0].on, D[1]);
  const open = run([buy()], { 2330: K([[100, 101, 99, 100], [110, 110, 105, 108]]) }, flat); assert.equal(open.pos.length, 1); // 有打開過就買得到
  const dn = run([buy()], { 2330: K([[100, 101, 99, 100], [94, 96, 93, 95]]) }, flat); assert.match(dn.fail[0].why, /跌破停損/); assert.equal(dn.money, 1e6);
  const less = run([buy({ q: 20000 })], { 2330: K([[100, 101, 99, 100], [100, 101, 99, 100]]) }, flat); assert.ok(less.fills[0].less); assert.ok(less.pos[0].q > 9900 && less.pos[0].q < 10000); assert.ok(less.money >= 0 && less.money < 101);
  assert.match(run([buy()], { 2330: K([[100, 101, 99, 100], [100, 101, 99, 100]]) }, flat, { cash: 90 }).fail[0].why, /錢不夠/);
});
test('跌停鎖死賣不掉，隔天打開才賣；停損也一樣', () => {
  const k = K([[100, 101, 99, 100], [100, 101, 99, 100], [90, 90, 90, 90], [81, 81, 81, 81], [80, 84, 79, 82]]);
  const s = run([buy()], { 2330: k }, flat, { fees: free }); assert.equal(s.closed[0].d, D[4]); assert.equal(s.closed[0].p, 80);
  const m = run([buy({ s: 0 }), { i: 'a002', t: 'sell', id: '2330', q: 1000, d: D[1], p: 100 }], { 2330: k }, flat, { fees: free }); assert.equal(m.closed[0].d, D[4]); assert.equal(m.closed[0].how, 'self');
});
test('自己賣一部分、調高停損、賣掉之後的單不成立', () => {
  const k = K([[100, 101, 99, 100], [100, 101, 99, 100], [110, 112, 109, 111], [111, 112, 107, 110], [110, 111, 109, 110]]);
  const r = run([buy(), { i: 'a002', t: 'sell', id: '2330', q: 400, d: D[1], p: 100 }, { i: 'a003', t: 'stop', id: '2330', s: 108, q: 0, d: D[2], p: 111 }, { i: 'a004', t: 'sell', id: '2330', q: 600, d: D[3], p: 110 }], { 2330: k }, flat, { fees: free });
  assert.deepEqual(r.closed.map(c => [c.q, c.p, c.how]), [[400, 110, 'self'], [600, 108, 'stop']]); near(r.closed[0].pnl, 4000 - tax(44000)); near(r.closed[1].pnl, 4800 - tax(64800)); assert.match(r.fail[0].why, /沒有這檔/); near(r.total, 1e6 + 8800 - tax(44000) - tax(64800));
});
test('除息：現金入帳、停損跟著往下調；配股會變多', () => {
  const k = K([[100, 101, 99, 100], [100, 101, 99, 100], [95.5, 96, 91, 95], [95, 96, 94, 95]], [0.95, 0.95, 1, 1]), r = run([buy()], { 2330: k }, flat, { fees: free, divs: { 2330: [[D[2], 5, 0, 5, 1]] } });
  assert.equal(r.closed.length, 0); near(r.pos[0].s, 90); near(r.money, 9e5 + 5000); near(r.total, 1e6 - tax(95000)); near(r.pos[0].div, 5000);
  const s = run([buy({ s: 0 })], { 2330: K([[100, 101, 99, 100], [100, 101, 99, 100], [91, 92, 90, 90.91]]) }, flat, { fees: free, divs: { 2330: [[D[2], 0, 0.1, 9, 1]] } }); assert.equal(s.pos[0].q, 1100); near(s.total, 1e6 + 1 - tax(100001));
  assert.equal(run([buy({ d: D[2], s: 0 })], { 2330: k }, flat, { fees: free, divs: { 2330: [[D[2], 5, 0, 5, 1]] } }).pos[0].div, 0); // 除息日之後才買的沒有
});
test('之後遇到分割：舊的單用當時的股數和價格，算出來的錢不變', () => {
  const k = K([[25, 25.2, 24.8, 25], [25, 25.5, 24.9, 25], [26, 26.2, 25.5, 26]], null, [[D[2], 0.25]]), r = run([buy()], { 2330: k }, flat, { fees: free });
  assert.equal(r.pos[0].q, 4000); near(r.pos[0].s, 23.75); near(r.pos[0].amt, 1e5); near(r.total, 1e6 + 4000 - tax(104000));
});
test('不偷看：把後面的資料拿掉，前面每一天的總資產都一樣', () => {
  const rows = [[100, 101, 99, 100], [101, 104, 100, 103], [103, 105, 96, 97], [97, 99, 93, 94], [94, 98, 93, 97], [97, 99, 96, 98]], list = [buy({ s: 94 }), { i: 'a002', t: 'buy', id: '2330', q: 2000, d: D[2], p: 97, s: 92 }, { i: 'a003', t: 'sell', id: '2330', q: 2000, d: D[4], p: 97 }], full = run(list, { 2330: K(rows) }, flat);
  for (let n = 2; n <= 6; n++) { const cut = run(list, { 2330: K(rows.slice(0, n)) }, { ...flat, bars: flat.bars.slice(0, n), factor: flat.factor.slice(0, n) }); assert.deepEqual(cut.days, full.days.slice(0, n - 1)); }
});
test('和全部買 0050 比：同一天開盤買、扣手續費和稅，最深跌從本金算起', () => {
  const b = K([[100, 100, 100, 100], [100, 111, 100, 110], [110, 110, 98, 99]]), r = run([buy({ s: 0, q: 1 })], { 2330: K([[100, 101, 99, 100], [100, 101, 99, 100], [100, 101, 99, 100]]) }, b);
  near(r.days[0][2], 1e6 / 1.001425 * 1.1 * (1 - 0.001425 - 0.001) - 1e6, 1); near(r.dd0, (99 / 110 - 1) * 100, 0.01); assert.equal(r.from, D[1]); assert.equal(r.to, D[2]);
});
test('9 點以前下的單當天開盤成交，之後的下一個交易日；跳過週末和休市', () => {
  const t = s => Date.parse(s + '+08:00'), rest = restDays([['2026-12-25', 'hol', null, '行憲紀念日']]);
  assert.equal(openDay(t('2026-12-28T08:59:00')), '2026-12-27'); assert.equal(openDay(t('2026-12-28T09:00:00')), '2026-12-28'); assert.equal(dueDay('2026-12-27', rest), '2026-12-28'); assert.equal(dueDay('2026-12-28', rest), '2026-12-29'); assert.equal(dueDay('2026-12-24', rest), '2026-12-28');
});
test('取消的單、壞掉的單不影響；同一檔加碼用比較高的停損，不會往下調', () => {
  const k = K([[100, 101, 99, 100], [100, 101, 99, 100], [105, 106, 104, 105]]), r = run([buy(), buy({ i: 'a002', d: D[1], s: 99 }), buy({ i: 'a003', x: 1 }), { i: 'zz', t: 'what', id: '1', d: D[0] }], { 2330: k }, flat, { fees: free });
  assert.equal(r.pos[0].q, 2000); assert.equal(r.pos[0].s, 99); assert.equal(run([buy(), buy({ i: 'a002', d: D[1], s: 90 })], { 2330: k }, flat, { fees: free }).pos[0].s, 95); near(r.pos[0].cost, 102.5); assert.equal(run([], {}, flat).total, 1e6); assert.equal(run([buy()], {}, flat).wait.length, 1);
});
test('停牌的日子不成交：買單和停損都等到恢復交易', () => {
  const k = K([[100, 101, 99, 100], [100, 100, 100, 100], [104, 105, 103, 104], [104, 104, 104, 104], [80, 82, 79, 81]]); k.bars[1][5] = 0; k.bars[3][5] = 0; const r = run([buy({ s: 95 })], { 2330: k }, flat); assert.equal(r.fills[0].d, D[2], '買單等到有交易的那天'); assert.equal(r.fills[0].p, 104); assert.equal(r.closed[0].d, D[4]); assert.equal(r.closed[0].p, 80, '跳空跌破，用恢復交易的開盤價');
});
