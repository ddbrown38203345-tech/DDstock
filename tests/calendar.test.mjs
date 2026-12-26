// 行事曆：結算日、公布期限、休市、除權息與處置的日期推算
import test from 'node:test';
import assert from 'node:assert/strict';
import { settleDays, dueDays, calendar, KINDS } from '../lib/calendar.mjs';
import { addDays, alive, byDay, dayWord, isRest, lastOpen, openWord, restDays, toICS, weeks, when } from '../web/core/dates.js';

test('台指期每月第三個星期三結算；遇到休市順延到下一個交易日', () => {
  assert.deepEqual(settleDays('2026-12-24', new Set(), 3), ['2027-01-20', '2027-02-17', '2027-03-17']); assert.deepEqual(settleDays('2026-12-16', new Set(), 1), ['2026-12-16'], '結算當天還要看得到'); assert.deepEqual(settleDays('2026-12-17', new Set(), 1), ['2027-01-20']);
  assert.deepEqual(settleDays('2027-02-01', new Set(['2027-02-17', '2027-02-18', '2027-02-19']), 1), ['2027-02-22'], '連假順延還要跳過週末'); assert.deepEqual(settleDays('2026-04-01', new Set(), 2), ['2026-04-15', '2026-05-20'], '1 號就是星期三的月份');
});
test('下次開盤：開盤當天、收盤資料還沒進來時，寫清楚現在看到的是哪一天', () => {
  const w = (today, hm) => openWord('2026-12-24', '2026-12-28', today, hm);
  assert.equal(w('2026-12-26', '10:00'), '下次開盤 12/28（一）'); assert.equal(w('2026-12-28', '08:59'), '今天 9 點開盤'); assert.equal(w('2026-12-28', '09:00'), '今天盤中，這裡是 12/24 收盤的資料'); assert.equal(w('2026-12-28', '13:30'), '今天已經收盤，這裡還是 12/24 的資料');
  assert.equal(w('2026-12-29', '08:00'), '這裡還是 12/24 的資料'); assert.equal(openWord('2026-12-24', null, '2026-12-28', '10:00'), '', '不知道哪天開盤就不寫');
});
test('日期：跨年又超過兩個月的寫出年份，剛過去的只寫月日', () => {
  const w = d => dayWord(d, '2027-01-05'); assert.deepEqual(['2026-12-31', '2026-06-09', '2027-01-04', '2027-12-01', '2028-01-01', '2026-06-09T09:00:00', '', null].map(w), ['12/31', '2026/6/9', '1/4', '12/1', '2028/1/1', '2026/6/9', '', '']); assert.equal(dayWord('2027-01-10', '2026-12-26'), '1/10', '下個月雖然跨年，不用寫年份');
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
  assert.deepEqual(of('hol'), [['2027-01-01', 'hol', null, '元旦，休市一天'], ['2027-02-05', 'hol', null, '春節，休市到 2/7', '2027-02-07']]); assert.deepEqual(of('halt'), [['2026-12-24', 'halt', '2330', '12/22～12/28 停止融券（除息）', '2026-12-28']]); assert.deepEqual(of('punish'), [['2027-01-04', 'punish', '1101', '處置最後一天，期間約每 20 分鐘才成交一次']]);
});
test('全部照日期排好；每檔都有名稱；沒有任何資料時也不會壞', () => {
  const r = make({ meetings: [['2330', '2027-05-20', '常會', true]], conf: [['2454', '2027-01-15', '14:00', '法說'], ['2330', '2026-12-31', '', '']] }); assert.deepEqual(r.events.map(x => x[0]), r.events.map(x => x[0]).slice().sort()); assert.deepEqual(r.names, { 2330: '名2330', 2454: '名2454' }); assert.ok(r.events.some(x => x[1] === 'meet' && x[3] === '股東常會，改選董監事')); assert.ok(r.events.every(x => KINDS[x[1]]));
  const none = make({}); assert.ok(none.events.length > 0); assert.ok(none.events.every(x => x[2] === null));
});
test('官方休市表換成明年之後，今年剩下的休市日從交易日曆補上；週末不算', () => {
  const H = [['2027-01-01', '元旦', true]], of = o => make(o).events.filter(x => x[1] === 'hol').map(x => [x[0], x[3]]); assert.deepEqual(of({ holidays: H, nextOpen: '2026-12-28' }), [['2026-12-25', '行憲紀念日，休市一天'], ['2027-01-01', '元旦，休市一天']]);
  assert.deepEqual(of({ holidays: H, nextOpen: '2026-12-25' }), [['2027-01-01', '元旦，休市一天']]); assert.deepEqual(of({ holidays: [['2026-12-25', '行憲紀念日', true]], nextOpen: '2026-12-28' }), [['2026-12-25', '行憲紀念日，休市一天']]); assert.deepEqual(of({}), []);
});
test('法說會公告只留時間和主辦的券商，不照抄整句', () => {
  const of = (time, title) => make({ conf: [['2330', '2027-01-14', time, title]] }).events.find(x => x[1] === 'conf')[3];
  assert.equal(of('14:30', '本公司受邀參加由兆豐證券舉行之法人座談會'), '14:30　兆豐證券主辦'); assert.equal(of('14:00', '本公司舉辦線上法人說明會'), '14:00　線上'); assert.equal(of('', ''), '時間看公告'); assert.equal(of('14:00', '公告本公司第四季法人說明會召開日期'), '14:00');
});
test('休市日把連假中間的日子也算進去；週末不用另外列', () => {
  const r = restDays([['2027-02-05', 'hol', null, '春節', '2027-02-09'], ['2027-01-01', 'hol', null, '元旦'], ['2027-01-04', 'due', null, '營收']]); assert.deepEqual([...r].sort(), ['2027-01-01', '2027-02-05', '2027-02-06', '2027-02-07', '2027-02-08', '2027-02-09']);
  assert.ok(isRest('2027-02-08', r)); assert.ok(isRest('2027-01-02', r), '星期六'); assert.ok(!isRest('2027-01-04', r)); assert.equal(restDays(undefined).size, 0);
  assert.equal(lastOpen('2027-01-03', r), '2026-12-31', '週日往前跳過週末和元旦'); assert.equal(lastOpen('2027-01-04', r), '2027-01-04', '有開市就是當天'); assert.equal(lastOpen('2027-02-09', r), '2027-02-04', '春節連假');
});
test('事件離今天多久：已經開始、還沒結束的寫進行中，最後一天要講', () => {
  const h = ['2026-12-24', 'halt', '6488', '12/24～12/28 停止融券', '2026-12-28']; assert.equal(when(h, '2026-12-26').when, '進行中，到 12/28'); assert.equal(when(h, '2026-12-28').when, '今天是最後一天'); assert.equal(when(h, '2026-12-23').when, '明天'); assert.ok(alive(h, '2026-12-28')); assert.ok(!alive(h, '2026-12-29'));
  const e = ['2027-01-05', 'ex', '2330', '現金 5 元']; assert.deepEqual(when(e, '2026-12-26'), { date: '1/5（二）', when: '10 天後', on: false }); assert.equal(when(e, '2027-01-05').when, '今天'); assert.equal(when(e, '2027-01-07').when, '2 天前'); assert.ok(!alive(e, '2027-01-06'));
});
test('月曆：從那一週的星期日開始連續幾週，跨月、跨年都對；連假每一天都有', () => {
  const g = weeks('2026-12-26'); assert.equal(g.length, 35); assert.equal(g[0], '2026-12-20', '星期日開頭'); assert.equal(g.indexOf('2027-01-01') % 7, 5, '2027/1/1 是星期五'); assert.equal(g.at(-1), '2027-01-23'); assert.equal(new Set(g).size, 35); assert.equal(weeks('2026-12-27', 2)[0], '2026-12-27', '當天就是星期日');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01'); const m = byDay([['2027-02-05', 'hol', null, '春節', '2027-02-07'], ['2027-02-05', 'due', null, '營收']]); assert.equal(m['2027-02-05'].length, 2); assert.equal(m['2027-02-07'].length, 1); assert.equal(m['2027-02-08'], undefined);
});
test('手機行事曆檔：時間換成世界時、整天事件到隔天為止、特殊字元跳脫、每行不超過 75 位元組', () => {
  const s = toICS([{ uid: 'conf-2330-2027-01-14', d: '2027-01-14', time: '14:00', title: '台積電 法說會', note: '第一行\n第二行; 含,逗號' }, { uid: 'hol', d: '2027-02-05', to: '2027-02-07', title: '春節休市' + '很長的說明'.repeat(12) }], { stamp: Date.UTC(2026, 11, 26, 1, 2, 3) });
  assert.match(s, /^BEGIN:VCALENDAR\r\nVERSION:2\.0\r\n/); assert.match(s, /DTSTART:20270114T060000Z\r\nDTEND:20270114T070000Z/); assert.match(s, /DTSTART;VALUE=DATE:20270205\r\nDTEND;VALUE=DATE:20270208/); assert.match(s, /DTSTAMP:20261226T010203Z/); assert.match(s, /DESCRIPTION:第一行\\n第二行\\; 含\\,逗號/); assert.match(s, /TRIGGER:-PT18H\r\n/, '下午兩點的前一天晚上八點'); assert.match(s, /TRIGGER:-PT4H\r\n/);
  for (const l of s.split('\r\n')) assert.ok(Buffer.byteLength(l) <= 75, l); assert.ok(s.replace(/\r\n /g, '').includes('很長的說明'.repeat(12)), '折行接回來一個字都不少'); assert.equal((s.match(/BEGIN:VEVENT/g) || []).length, 2); assert.match(s, /UID:conf-2330-2027-01-14@ddstock/);
});
