// 績效：和「同一天拿一樣的錢買 0050」比較、分割、賣一半、美股換匯、預估股利
import test from 'node:test';
import assert from 'node:assert/strict';
import { tail, under, versus, verdict, versusWord, monthly, income, NHI, WIRE } from '../web/core/perf.js';
import { book, value, offDay } from '../web/core/ledger.js';
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);
const day = i => new Date(Date.UTC(2025, 0, 6 + i)).toISOString().slice(0, 10), K = (closes, o = {}) => ({ bars: closes.map((c, i) => [day(i), c, c, c, c, 1000]), factor: o.factor || closes.map(() => 1), sp: o.sp || [] });
const FREE = { rate: 0, off: 1, min: 0, us: 0 }, tx = (t, id, i, q, p, o = {}) => ({ i: `${String(i).padStart(3, '0')}${t}`, t, id, d: day(i), q, p, fee: 0, tax: 0, ...o });

test('同樣的錢改買 0050：賺賠、每一檔和總和都對', () => {
  const r = versus([tx('buy', '2330', 0, 1000, 100)], { 2330: K([100, 110, 130]) }, K([50, 55, 60]), { fees: FREE }), sell = 0.003, etf = 0.001;
  near(r.gain, 130000 * (1 - sell) - 100000, 1); near(r.gain0, 120000 * (1 - etf) - 100000, 1e-6); assert.equal(r.days.length, 3); near(r.rows[0].pct, r.gain / 1000); near(r.rows[0].pct0, r.gain0 / 1000); assert.equal(r.rows[0].open, true); assert.equal(r.from, day(0)); assert.equal(r.to, day(2)); assert.equal(r.most, 100000);
});
test('賣掉一半，0050 也在同一天賣掉一半；之後的漲跌只算剩下的', () => {
  const T = [tx('buy', '2330', 0, 1000, 100), tx('sell', '2330', 1, 500, 120)], r = versus(T, { 2330: K([100, 120, 60]) }, K([10, 11, 22]), { fees: FREE }), e = 1 - 0.001;
  near(r.gain0, 5000 * 11 * e - 50000 + 5000 * 22 * e - 50000, 1e-6); const v = book(T), h = value(v.hold, { 2330: { c: 60 } }, { fees: FREE })[0]; near(r.gain, v.closed[0].pnl + h.pnl, 1e-6);
});
test('最後一天的賺賠和持股頁完全一致（含手續費、稅、股利、分割）', () => {
  const T = [tx('buy', '2330', 0, 1000, 400, { fee: 570 }), tx('split', '2330', 2, 4, 0), tx('buy', '2330', 3, 1000, 110, { fee: 156 }), tx('div', '2330', 4, 5000, 2, { fee: 10 }), tx('sell', '2330', 5, 2000, 120, { fee: 342, tax: 720 })], bars = [100, 105, 104, 110, 112, 121, 118], k = K(bars, { sp: [[day(2), 0.25]] });
  const r = versus(T, { 2330: k }, K(bars.map(() => 50))), b = book(T), h = value(b.hold, { 2330: { c: 118 } })[0]; assert.equal(b.hold[0].shares, 3000); near(r.gain, b.closed[0].pnl + h.pnl + h.div, 0.01); near(r.cost, 570 + 156 + 10 + 342 + 720);
});
test('分割前買的，每天的市值要接得起來，不會在分割那天突然跳一大截', () => {
  const k = K([100, 100, 100, 100], { sp: [[day(2), 0.25]] }), r = versus([tx('buy', '2330', 0, 1000, 400), tx('split', '2330', 2, 4, 0)], { 2330: k }, K([10, 10, 10, 10]), { fees: FREE }); for (const d of r.days) near(d[1], -1200, 1); near(r.dd, -0.3, 0.001);
});
test('0050 的配息算進去；中途最深跌用當時投入的錢算，後來再加錢不會稀釋', () => {
  const b = { ...K([100, 90, 95]), factor: [0.95, 1, 1] }, r = versus([tx('buy', '2330', 0, 1000, 100)], { 2330: K([100, 100, 100]) }, b, { fees: FREE }); near(r.gain0, 100000 / 95 * 95 * 0.999 - 100000, 1e-6);
  const q = versus([tx('buy', '2330', 0, 1000, 100), tx('buy', '2330', 2, 10000, 50)], { 2330: K([100, 50, 50, 50]) }, K([10, 10, 10, 10]), { fees: FREE }); assert.ok(q.dd < -49.9 && q.dd > -51, String(q.dd));
});
test('美股換成台幣；沒有 K 線的用成本價；0050 資料開始以前買的不比', () => {
  const r = versus([tx('buy', 'NVDA', 0, 10, 100), tx('buy', '9999', 0, 1000, 20)], { NVDA: K([100, 120]) }, K([10, 11]), { fees: FREE, fx: 30 }); near(r.rows.find(x => x.id === 'NVDA').gain, 10 * 20 * 30, 1e-6); const z = r.rows.find(x => x.id === '9999'); assert.equal(z.known, false); near(z.gain, -60, 1);
  const o = versus([{ ...tx('buy', '2330', 0, 1, 1), d: '2010-01-04' }, tx('buy', '2317', 0, 1000, 100)], { 2317: K([100, 101]) }, K([10, 10]), { fees: FREE }); assert.deepEqual(o.old, ['2330']); assert.deepEqual(o.rows.map(x => x.id), ['2317']);
  assert.equal(versus([], {}, K([1, 2])), null); assert.equal(versus([{ ...tx('buy', '2330', 0, 1, 1), d: '2010-01-04' }], {}, K([1, 2])), null);
});
test('資料日之後才買的，先算在最後一天', () => { const r = versus([{ ...tx('buy', '2330', 0, 1000, 100), d: '2030-01-01' }], { 2330: K([90, 100]) }, K([10, 11]), { fees: FREE }); assert.equal(r.days.length, 1); near(r.gain0, -100, 1e-6); });
test('每個月的賺賠加起來等於總賺賠', () => { const m = monthly([['2026-01-30', 100], ['2026-01-31', 120], ['2026-02-10', 90], ['2026-02-27', 80], ['2026-03-02', 200]]); assert.deepEqual(m, [['2026-01', 120], ['2026-02', -40], ['2026-03', 120]]); });
test('預估股利：只看最近一年，2 萬元以上扣補充保費，每筆扣匯費，分割過的先換算', () => {
  const r = income([{ id: '0056', shares: 10000 }, { id: '2330', shares: 1000 }, { id: 'X', shares: 5 }], { '0056': [['2025-01-10', 9, 0], ['2026-03-10', 1, 0], ['2026-06-10', 3, 0]], 2330: [['2026-09-10', 20, 0, 1, 0.25]] }, '2026-12-24');
  const big = 30000; near(r.rows[0].gross, 40000); assert.equal(r.rows[0].nhi, Math.round(big * NHI.rate)); near(r.rows[0].net, 40000 - Math.round(big * NHI.rate) - 2 * WIRE); near(r.rows[1].gross, 5000); assert.equal(r.rows.length, 2); near(r.net, r.rows[0].net + r.rows[1].net); near(r.months[2], 10000 - WIRE); near(r.months.reduce((s, x) => s + x, 0), r.net);
});
test('成交價和那天的股價對不起來會抓出來；分割前的原價和換算後的價格都算對', () => {
  const k = { bars: [[day(0), 100, 105, 98, 103, 1], [day(1), 103, 110, 101, 108, 1], [day(4), 108, 112, 107, 111, 1]], sp: [] };
  assert.equal(offDay(k, day(0), 100), null); assert.equal(offDay(k, day(0), 107.9), null, '零股和盤後會差一點點'); assert.deepEqual(offDay(k, day(0), 120), { d: day(0), lo: 98, hi: 105 }); assert.deepEqual(offDay(k, day(2), 90), { d: day(4), lo: 107, hi: 112 }, '休市日看下一個交易日');
  assert.equal(offDay(k, day(20), 90), null, '沒有資料的日子不判斷'); assert.equal(offDay(null, day(0), 90), null); const s = { ...k, sp: [[day(3), 0.25]] }; assert.equal(offDay(s, day(0), 400), null); assert.equal(offDay(s, day(0), 100), null); assert.deepEqual(offDay(s, day(0), 200), { d: day(0), lo: 392, hi: 420 });
});
test('評語：賠錢時不說多賺；沒照風控規則時，成績再好也先講規則', () => {
  assert.deepEqual([versusWord(5, 3), versusWord(3, 5), versusWord(-3, -5), versusWord(-5, -3), versusWord(-1, 5), versusWord(5, -1)], ['多賺', '少賺', '少賠', '多賠', '少賺', '多賺']);
  const r = { from: '2025-01-01', to: '2026-06-01', gain: 10, gain0: 5, dd: -10, dd0: -20 }, all = [r, { ...r, dd: -30 }, { ...r, gain: 1 }, { ...r, gain: 1, dd: -30 }, { ...r, to: '2025-02-01' }];
  assert.deepEqual(all.map(x => verdict(x)[0]), ['good', 'warning', 'warning', 'serious', 'mute']); assert.match(verdict(r)[2], /維持現在的做法/); assert.match(verdict({ ...r, gain: -5, gain0: -10 })[1], /賠得比較少/);
  for (const x of all) { const [k, , d] = verdict(x, 2, '先處理上面寫的'); assert.ok(k !== 'good' && k !== 'mute', d); assert.match(d, /現在有 2 項沒照風控規則，先處理上面寫的。/); assert.doesNotMatch(d, /維持現在的做法|睡得安穩/); }
  assert.match(verdict({ ...r, from: '2026-01-01' })[2], /不到一年/, '時間短要講');
});
test('低潮有多久：從高點算到回來的那天；最後還沒回去要說', () => {
  const L = v => v.map((x, i) => [`d${i}`, x]); assert.deepEqual(under(L([100, 80, 90, 100])), { n: 3, from: 'd0', to: 'd3', open: false, now: { pct: 0, n: 0 } });
  const o = under(L([100, 80, 90])); assert.equal(o.n, 2); assert.equal(o.open, true); assert.ok(Math.abs(o.now.pct + 10) < 1e-9); assert.equal(under(L([100, 101, 102])).n, 0); const two = under(L([100, 90, 101, 95, 96, 97, 98])); assert.equal(two.n, 4); assert.equal(two.from, 'd2');
});
test('最糟的 5% 日子：不到 100 天不算，取最差的五天平均', () => { assert.equal(tail(Array(99).fill(0)), null); const r = tail([...Array(95).fill(0.01), -0.05, -0.04, -0.03, -0.02, -0.01]); assert.equal(r.n, 5); assert.ok(Math.abs(r.avg + 3) < 1e-9); });
