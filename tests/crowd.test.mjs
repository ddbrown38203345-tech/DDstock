// 大戶與散戶、法人買賣時同時發生的事：只用官方數字、缺資料就不下結論
import test from 'node:test'; import assert from 'node:assert/strict';
import { LISTS, byGroup, crowd, holding, pickBy } from '../web/core/crowd.js';
import { facts, flowBy } from '../web/core/why.js';

const base = { ind: '半導體業', amt: 5, cv: 0, bg: 30, bw: 0, hw: 0, m5: 0, r5: 0 }, dates = Array.from({ length: 10 }, (_, i) => `2026-12-${String(14 + i).padStart(2, '0')}`);
test('大戶與融資的變化：和上一週比，隔太久、太舊或太少都留空', () => {
  const W = [['2026-12-11', 40, 30, 1000], ['2026-12-18', 41, 30.55, 980]], o = { dates, last: '2026-12-23', near: '2026-12-22' };
  assert.deepEqual(holding({ ...o, big: W, margin: [100, 100, 200, 200, 200, 200, 200, 200, 200, 210] }), { bg: 30.6, bw: 0.55, hw: -2, m5: 5 });
  assert.deepEqual(holding({ ...o, big: [['2026-11-27', 40, 30, 1000], W[1]] }), { bg: 30.6, bw: null, hw: null, m5: null }, '中間缺一週不能當成一週的變化');
  assert.deepEqual(holding({ ...o, big: W, last: '2027-01-20' }), { bg: null, bw: null, hw: null, m5: null }, '太舊就不用');
  assert.equal(holding({ ...o, margin: Array(10).fill(30) }).m5, null, '融資太少，差幾張就是好幾成'); assert.equal(holding({ ...o, margin: [300, 300, 300, 300, 300, 300, 300, 300, null, null] }).m5, null, '兩天沒有更新就不算'); assert.equal(holding({ ...o, margin: [...Array(9).fill(300), null] }).m5, 0, '晚上才公布，差一天可以');
});
test('四項互相抵銷；只有一項有資料就不下結論，剛好兩項要同方向', () => {
  const k = o => crowd({ ...base, ...o }).k;
  assert.equal(k({ cv: 1, bw: 0.3 }), 'in'); assert.equal(k({ cv: -2, m5: 3 }), 'out'); assert.equal(k({ cv: 2, bw: 1, hw: 1, m5: 3 }), 'mix'); assert.equal(k({ hw: -1, m5: -3 }), 'in', '人數變少、融資減少都偏大戶'); assert.equal(k({ cv: 1, bw: 0.29 }), 'mix');
  assert.equal(crowd({ cv: 2, m5: -9 }).k, 'in', '集保還沒滿兩週時，靠法人和融資'); assert.equal(crowd({ cv: 2, m5: 9 }).k, 'mix'); assert.equal(crowd({ cv: 2, m5: 0 }).k, 'mix'); assert.equal(crowd({ cv: 2 }).k, 'none'); assert.equal(crowd({ m5: -9 }).k, 'none'); assert.equal(crowd({}).n, 0); assert.ok(crowd(base).rows.every(x => x.how && x.text)); assert.equal(Object.is(crowd({ ...base, hw: 0 }).rows[2].v, -0), false);
});
test('清單不含 ETF 和成交太少的；股價和籌碼反方向才進中間兩張', () => {
  const R = [{ ...base, id: '1', cv: 2, bw: 1, r5: -5 }, { ...base, id: '2', cv: 2, bw: 1, r5: 5 }, { ...base, id: '3', cv: -2, m5: 9, r5: 4 }, { ...base, id: '4', cv: 2, bw: 1, ind: 'ETF' }, { ...base, id: '5', cv: 2, bw: 1, amt: 0.1 }], ids = k => pickBy(R, k).map(r => r.id);
  assert.deepEqual(ids('in'), ['1', '2']); assert.deepEqual(ids('dip'), ['1']); assert.deepEqual(ids('hot'), ['3']); assert.deepEqual(ids('out'), ['3']); assert.ok(Object.values(LISTS).every(x => x[2]));
  const G = byGroup([...Array(6)].map((_, i) => ({ ...base, id: String(i), cv: i < 4 ? 2 : 0, bw: i < 4 ? 1 : 0 })), r => [r.ind]); assert.deepEqual([G[0].n, G[0].in, G[0].out], [6, 4, 0]); assert.deepEqual(byGroup(R, r => [r.ind]), [], '檔數太少不列');
});
test('同時發生的事：只列查得到的，不寫原因；方向相反也要說出來', () => {
  const r = { id: '1', f1: 5, fs: 5, t1: -1, ex: ['2026-12-30', 1, 0], ry: 35.2, hiD: 300, vr: 2.4, m5: -8 }, group = { name: '甲', rows: [r, ...[1, 1, 1, -1].map((v, i) => ({ id: 'g' + i, f1: v }))] }, L = facts(r, 'f', { group, last: '2026-12-24', chg: 2 });
  assert.deepEqual(L.slice(0, 3), ['外資連買 5 天', '投信反過來賣超', '同族群「甲」另外 4 檔有 3 檔也買超，像是整個族群一起動']); assert.ok(L.some(x => x.includes('12/30 除權息'))); assert.ok(L.some(x => x.includes('多 35%'))); assert.ok(L.some(x => x.includes('大盤當天漲 2.0%')));
  assert.ok(!L.some(x => /因為|所以|將會|看好/.test(x)), '不能寫成原因或預測'); assert.deepEqual(facts({ id: '2', f1: -1, fs: -1 }, 'f'), []); assert.deepEqual(facts({ id: '2', f1: -1, fs: 4 }, 'f'), [], '今天賣超就不能說連買');
});
test('錢往哪裡：每群相加等於全部，ETF 不算，領頭的方向要一致', () => {
  const R = [{ id: '1', ind: '甲', f1: 5, t1: 1 }, { id: '2', ind: '甲', f1: -2, t1: null }, { id: '3', ind: '乙', f1: -3, t1: 0 }, { id: '4', ind: 'ETF', f1: 99, t1: 0 }, { id: '5', ind: '乙', f1: null, t1: null }], L = flowBy(R, r => [r.ind], '1');
  assert.deepEqual(L.map(z => [z.g, z.v, z.n, z.buy, z.L.map(x => x[0].id)]), [['甲', 4, 2, 1, ['1']], ['乙', -3, 1, 0, ['3']]]);
});
