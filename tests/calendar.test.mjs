// 行事曆：結算日、公布期限、休市、除權息與處置的日期推算
import test from 'node:test';
import assert from 'node:assert/strict';
import { settleDays, dueDays, calendar, KINDS } from '../lib/calendar.mjs';

test('台指期每月第三個星期三結算；遇到休市順延到下一個交易日', () => {
  assert.deepEqual(settleDays('2026-12-24', new Set(), 3), ['2027-01-20', '2027-02-17', '2027-03-17']); assert.deepEqual(settleDays('2026-12-16', new Set(), 1), ['2026-12-16'], '結算當天還要看得到'); assert.deepEqual(settleDays('2026-12-17', new Set(), 1), ['2027-01-20']);
  assert.deepEqual(settleDays('2027-02-01', new Set(['2027-02-17', '2027-02-18', '2027-02-19']), 1), ['2027-02-22'], '連假順延還要跳過週末'); assert.deepEqual(settleDays('2026-04-01', new Set(), 2), ['2026-04-15', '2026-05-20'], '1 號就是星期三的月份');
});
test('營收與財報公布期限：跨年月份正確，過去的不列', () => {
  const d = dueDays('2026-12-24', 5); assert.ok(d.every(x => x[0] >= '2026-12-24')); assert.match(d.find(x => x[0] === '2027-01-10')[1], /^12 月營收/); assert.match(d.find(x => x[0] === '2027-02-10')[1], /^1 月營收/); assert.match(d.find(x => x[0] === '2027-03-31')[1], /全年財報/); assert.match(d.find(x => x[0] === '2027-05-15')[1], /第一季/); assert.deepEqual(dueDays('2026-08-01', 0).map(x => x[0]), ['2026-08-10', '2026-08-14']);
});
const make = raw => calendar({ last: '2026-12-24', raw, name: id => '名' + id });
test('除權息說明：現金、配股、現增各自寫清楚；已經過去的不列', () => {
  const e = make({ exdiv: { 2330: [{ date: '2026-12-24', cash: 5 }, { date: '2027-01-05', cash: 5.00001 }], 2002: [{ date: '2027-01-06', stock: 0.05 }], 3008: [{ date: '2027-01-07', cash: 1.5, stock: 0.1, sub: 0.2, price: 88 }], 9999: [{ date: '2027-01-08' }] } }).events.filter(x => x[1] === 'ex');
  assert.deepEqual(e, [['2027-01-05', 'ex', '2330', '現金 5 元'], ['2027-01-06', 'ex', '2002', '配股'], ['2027-01-07', 'ex', '3008', '現金 1.5 元、配股、現金增資，每股 88 元'], ['2027-01-08', 'ex', '9999', '除權息']]);
});
test('連續放假合併成一列；停止融券已經開始的列在今天；處置列出解除日', () => {
  const r = make({ holidays: [['2027-01-01', '元旦', true], ['2027-02-04', '封關', false], ['2027-02-05', '春節', true], ['2027-02-06', '春節', true], ['2027-02-07', '春節', true]], halts: [['2330', '2026-12-22', '2026-12-28', '除息'], ['2317', '2026-12-01', '2026-12-05', '']], flags: { 1101: [{ k: 'punish', to: '2027-01-04', min: 20 }, { k: 'notice', to: '2027-01-04' }], 1102: [{ k: 'punish', to: '2026-12-20' }] } }), of = k => r.events.filter(x => x[1] === k);
  assert.deepEqual(of('hol'), [['2027-01-01', 'hol', null, '元旦，休市一天'], ['2027-02-05', 'hol', null, '春節，休市到 2/7']]); assert.deepEqual(of('halt'), [['2026-12-24', 'halt', '2330', '12/22～12/28 停止融券（除息）']]); assert.deepEqual(of('punish'), [['2027-01-04', 'punish', '1101', '處置到今天為止，期間約每 20 分鐘撮合一次']]);
});
test('全部照日期排好；每檔都有名稱；沒有任何資料時也不會壞', () => {
  const r = make({ meetings: [['2330', '2027-05-20', '常會', true]], conf: [['2454', '2027-01-15', '14:00', '法說'], ['2330', '2026-12-31', '', '']] }); assert.deepEqual(r.events.map(x => x[0]), r.events.map(x => x[0]).slice().sort()); assert.deepEqual(r.names, { 2330: '名2330', 2454: '名2454' }); assert.ok(r.events.some(x => x[1] === 'meet' && x[3] === '股東常會，改選董監事')); assert.ok(r.events.every(x => KINDS[x[1]]));
  const none = make({}); assert.ok(none.events.length > 0); assert.ok(none.events.every(x => x[2] === null));
});
test('官方休市表換成明年之後，今年剩下的休市日從交易日曆補上；週末不算', () => {
  const H = [['2027-01-01', '元旦', true]], of = o => make(o).events.filter(x => x[1] === 'hol').map(x => [x[0], x[3]]); assert.deepEqual(of({ holidays: H, nextOpen: '2026-12-28' }), [['2026-12-25', '行憲紀念日，休市一天'], ['2027-01-01', '元旦，休市一天']]);
  assert.deepEqual(of({ holidays: H, nextOpen: '2026-12-25' }), [['2027-01-01', '元旦，休市一天']]); assert.deepEqual(of({ holidays: [['2026-12-25', '行憲紀念日', true]], nextOpen: '2026-12-28' }), [['2026-12-25', '行憲紀念日，休市一天']]); assert.deepEqual(of({}), []);
});
