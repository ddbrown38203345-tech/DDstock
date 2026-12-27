import test from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../web/core/alarm.js';
import { readBackup } from '../web/core/backup.js';
import { decode, encode, merge } from '../web/core/merge.js';
import { tidy } from '../web/core/push.js';
import { decide, parseAlerts, watch } from '../scripts/notify.mjs';

const id = '1234', d1 = '2026-01-29', d2 = '2026-01-30', d3 = '2026-02-02', d4 = '2026-02-23', d5 = '2026-02-24';
const series = (days = [d1, d2, d3], factor = days.map(() => 1), sp = []) => ({ bars: days.map(d => [d, 100, 105, 95, 100, 100]), factor, sp });
const trend = { id: 'rising', t: 'l', a: { d: d1, p: 90 }, b: { d: d2, p: 94 } };
const make = (shape = trend, K = series(), options = {}) => A.lineAlarms(id, shape, K, { unit: 'D', adj: true, close: 100, ...options });
const quote = (c, line = series([d1, d2, d3, d4])) => ({ id, name: '示意', c, asOf: line.bars.at(-1)[0], line });
const market = { asOf: d4, light: { level: 2, name: '黃燈', max: 60, since: 3, score: 50 }, signals: [], index: { close: 1, chg: 0 } };
const close = (a, r, more = {}) => decide({ market, rows: [r], al: [a], sent: { day: market.asOf }, ...more });
const live = (a, q, { line = series(), ex = null, ...more } = {}) => watch({ q: { [id]: q }, rows: { [id]: ['示意', 0, 100, line.sp, ex] }, lines: { [id]: line }, day: d4, al: [a], ...more });

test('上升趨勢線遇長假只多一根日線，剛好碰到和穿過都提醒', () => {
  const [a] = make();
  assert.equal(a.op, 'lineDn');
  assert.equal(A.linePrice(a, quote(101)), 102);
  assert.equal(A.hit(a, quote(102)), true);
  assert.equal(A.hit(a, quote(102.01)), false);
  assert.equal(A.hit(a, quote(101)), true);
  assert.match(A.say(a, quote(100)), /跌破.*趨勢線.*01-29.*01-30.*102/);
  assert.match(A.gap(a, quote(103)), /還差/);
  assert.deepEqual(make({ ...trend, a: trend.b, b: trend.a }), [a]);
});

test('下降趨勢線向上突破，直線、預估未來日和歷史不足都不猜', () => {
  const [a] = make({ ...trend, a: { d: d1, p: 110 }, b: { d: d2, p: 106 } });
  assert.equal(a.op, 'lineUp');
  assert.equal(A.hit(a, quote(97.99)), false);
  assert.equal(A.hit(a, quote(98)), true);
  assert.equal(A.hit(a, quote(99)), true);
  assert.equal(A.hit(a, { c: 999 }), false);
  assert.equal(A.hit(a, quote(100, series([d2, d3, d4]))), false);
  assert.deepEqual(make({ ...trend, b: { d: d1, p: 92 } }), []);
  assert.deepEqual(make({ ...trend, b: { d: d4, p: 92 } }), []);
});

test('兩點在同一根週線或月線不算斜率，跨年、長假按有報價的週月數', () => {
  const start = '2025-12-26', before = series([start, d1, d2]), after = series([start, d1, d2, d3, d4, d5]);
  for (const unit of ['W', 'M']) {
    assert.deepEqual(make(trend, series(), { unit }), []);
    const [a] = make({ ...trend, a: { d: start, p: 90 } }, before, { unit });
    assert.equal(A.linePrice(a, quote(100, after)), unit === 'W' ? 102 : 98);
  }
});

test('通道上下緣各存兩個點，價格在中間時分別向上和向下', () => {
  const channel = { ...trend, t: 'c', e: { d: d3, p: 106 } }, alerts = make(channel);
  assert.deepEqual(alerts.map(a => a.op).sort(), ['lineDn', 'lineUp']);
  const lower = alerts.find(a => a.op === 'lineDn'), upper = alerts.find(a => a.op === 'lineUp');
  assert.equal(A.linePrice(lower, quote(90)), 102);
  assert.equal(A.linePrice(upper, quote(90)), 110);
  assert.match(A.say(lower), /通道下緣/);
  assert.match(A.say(upper), /通道上緣/);
  assert.equal(make({ ...channel, e: { d: d3, p: 98 } }).length, 1);
});

test('通道下緣向前推會變負，仍能用最近兩根有正價的週線設提醒', () => {
  const weeks = Array.from({ length: 15 }, (_, i) => new Date(Date.UTC(2026, 2, 6 + 7 * i)).toISOString().slice(0, 10));
  const K = series(weeks.slice(0, 14)), channel = { t: 'c', id: 'shift', a: { d: weeks[0], p: 20 }, b: { d: weeks[1], p: 22 }, e: { d: weeks[13], p: 22 } };
  const alerts = make(channel, K, { unit: 'W', close: 23 });
  assert.deepEqual(alerts.map(a => [A.readLine(a).edge, a.op, A.linePrice(a, quote(23, K))]), [['u', 'lineUp', 46], ['d', 'lineDn', 22]]);
  const lower = alerts[1];
  assert.equal(A.linePrice(lower, quote(23, series(weeks))), 24);
  assert.equal(A.hit(lower, quote(24, series(weeks))), true);
  assert.deepEqual([A.readLine(lower).p1, A.readLine(lower).p2], [20, 22]);
  assert.equal(make({ ...channel, e: { d: weeks[13], p: 1 } }, K, { unit: 'W', close: 23 }).length, 1, '只有一個正價點，不猜第二點');
});

test('中間除息先還原第一點，之後除息或分割兩點都調整，原設定不會重複換算', () => {
  const [a] = make({ ...trend, a: { d: d1, p: 100 } }, series([d1, d2, d3], [0.9, 1, 1]));
  const cash = quote(95, series([d1, d2, d3, d4], [0.81, 0.9, 0.9, 1]));
  const split = quote(52, series([d1, d2, d3, d4], [0.9, 1, 1, 1], [[d4, 0.5]]));
  for (let i = 0; i < 2; i++) {
    assert.equal(A.linePrice(a, cash), 91.8);
    assert.equal(A.hit(a, cash), false);
    assert.equal(A.linePrice(a, split), 51);
    assert.equal(A.hit(a, split), false);
    assert.equal(A.hit(a, { ...split, c: 51 }), true);
  }
  const combined = quote(48, series([d1, d2, d3, d4], [0.81, 0.9, 0.9, 1], [[d1, 0.5], [d4, 0.5]]));
  assert.equal(A.linePrice(a, combined), 45.9);
  // 兩點之間已經分割，畫線所用的 K 棒和價位已按新股數換算，不可再折半。
  const earlier = [[d2, 0.5]], [afterSplit] = make(trend, series([d1, d2, d3], [1, 1, 1], earlier));
  assert.equal(A.linePrice(afterSplit, quote(101, series([d1, d2, d3, d4], [1, 1, 1, 1], earlier))), 102);
});

test('盤中看當日高低，今天新設只看現價，收盤與隔日不重複', () => {
  const [a] = make(), q = { c: 104, h: 105, l: 102, pv: 100 };
  const first = live(a, q);
  assert.deepEqual(first.out.map(o => o.pri), [4]);
  assert.match(first.out[0].text, /最低 102.*現在 104.*跌破.*趨勢線.*102/);
  assert.equal(live({ ...a, s: d4 }, q).out.length, 0);
  assert.equal(live({ ...a, s: d4 }, { ...q, c: 101 }).out.length, 1);
  assert.equal(live(a, q, { live: first.live }).out.length, 0);
  const x = close(a, quote(101), { live: first.live });
  assert.equal(x.out.length, 0);
  assert.equal(close(a, quote(101), { sent: x.sent }).out.length, 0);
  const y = close(a, quote(103), { sent: x.sent });
  assert.equal(y.out.length, 0);
  assert.match(close(a, quote(101), { sent: y.sent }).out[0].text, /收盤 101.*跌破.*102/);
});

test('盤中除息當天用新參考價換算，已更新的資料不再扣，週線同週不多算一根', () => {
  const [a] = make(), ex = [d4, 10, 0], q = { c: 94, h: 95, l: 93, pv: 100, late: true };
  assert.equal(live(a, q, { ex }).out.length, 0);
  assert.match(live(a, { ...q, l: 91 }, { ex }).out[0].text, /91\.8/);
  const line = series([d1, d2, d3, d4], [0.9, 0.9, 0.9, 1]);
  assert.match(live(a, { ...q, l: 91 }, { line, ex }).out[0].text, /91\.8/);
  const [w] = make({ ...trend, b: { d: d3, p: 94 } }, series(), { unit: 'W' });
  assert.match(live(w, { ...q, l: 97 }, { line: series([d1, d2, d3, d4]), day: d5 }).out[0].text, /週線.*98/);
  assert.equal(live(a, { ...q, c: 52, l: 50 }).out[0].pri, 3);
});

test('備份、推播與兩台同步保留兩條同價的線和舊提醒，超過一百個拒絕整份', () => {
  const [a] = make(), [b] = make({ ...trend, id: 'other' }), old = { id, op: 'dn', p: 98, at: d3 };
  const al = [a, b, old], state = al => ({ data: { al }, t: { al: 1 } }), restore = al => readBackup(encode(state(al)));
  assert.deepEqual(restore(al).data.al, al);
  assert.deepEqual(decode(encode(state(al)), { strict: true }).data.al, al);
  assert.deepEqual(tidy({ al }).al, al);
  assert.deepEqual(parseAlerts(JSON.stringify({ al })).al, al);
  assert.deepEqual(merge(state([b, old]), state([a, old])).out.data.al, [a, old, b]);
  assert.deepEqual(merge(state([b, old]), state(al), { al }).out.data.al, [b, old]);
  for (const p of [null, 'bad', a.p + '|more', {}, '0', []]) assert.equal(restore([{ ...a, p }]).incomplete, true);
  const hundred = Array.from({ length: 100 }, (_, i) => make({ ...trend, id: 'line' + i })[0]);
  assert.deepEqual(restore(hundred).data.al, hundred);
  assert.match(restore([...hundred, a]).limit, /100/);
  assert.throws(() => merge(state(hundred), state([a])), /100/);
});

test('同一條線重設會更新，不會覆蓋別條或別檔。刪線時可只刪當時勾選的提醒', async () => {
  await import('./dom.mjs');
  const { alarms, store } = await import('../web/util.js');
  const [a] = make(), [b] = make({ ...trend, id: 'other' }), c = { ...a, id: '9999' }, [changed] = make({ ...trend, b: { d: d2, p: 102 } });
  const other = { ...trend, id: 'other' };
  store.raw('al', [a, b, c]);
  assert.equal(alarms.add(changed), '');
  assert.deepEqual(alarms.all().map(a => a.p), [b.p, c.p, changed.p]);
  assert.equal(alarms.unlinked(id, [trend, other], [trend, other]).length, 0);
  const selected = alarms.unlinked(id, [trend, other], [other]);
  assert.deepEqual(selected.map(x => x.p), [changed.p]);
  store.raw('al', [a, b, c]);
  assert.match(alarms.removeLines(selected), /已有變動/);
  assert.deepEqual(alarms.all(), [a, b, c]);
  assert.equal(alarms.removeLines(alarms.unlinked(id, [trend, other], [other])), '');
  assert.deepEqual(alarms.all(), [b, c]);
  const full = Array.from({ length: 100 }, (_, i) => ({ id: String(1000 + i), op: 'dn', p: 50, at: d1 }));
  store.raw('al', full);
  assert.match(alarms.add(a), /100/);
  assert.deepEqual(alarms.all(), full);
  store.del('al');
});

test('分割前舊線重選不會蓋掉已換算的提醒，重畫新線仍可設定', async t => {
  await import('./dom.mjs');
  const { alarms, store } = await import('../web/util.js');
  t.after(() => store.del('al'));
  const [old] = make(), days = [d1, d2, d3, d4], K = series(days, undefined, [[d4, 0.5]]);
  store.raw('al', [old]);
  assert.equal(A.linePrice(old, quote(52, K)), 51);
  const [stale] = make(trend, K, { close: 52 });
  assert.equal(stale.op, 'lineUp');
  assert.match(alarms.add(stale, K), /重畫/);
  assert.deepEqual(alarms.all(), [old]);
  assert.equal(alarms.lineWarning(id, trend.id, K), '分割或減資後，請重畫再設提醒。原提醒已保留');
  assert.equal(alarms.lineWarning('9999', trend.id, K), '');
  assert.equal(alarms.lineWarning(id, trend.id, series(days, undefined, [[d3, 0.5], [d5, 2]])), '');
  const [newLine] = make({ ...trend, id: 'new', a: { d: d1, p: 45 }, b: { d: d2, p: 47 } }, K, { close: 52 });
  assert.equal(alarms.add(newLine, K), '');
  assert.equal(alarms.add(newLine, K), '');
  assert.deepEqual(alarms.all().map(a => [a.op, A.linePrice(a, quote(52, K))]), [['lineDn', 51], ['lineDn', 51]]);
});

test('有分割紀錄卻缺 K 棒時，重選不拋錯，也不能寫掉原提醒', async t => {
  await import('./dom.mjs');
  const { alarms, store } = await import('../web/util.js');
  t.after(() => store.del('al'));
  const [old] = make(), changed = { ...old, op: 'lineUp' };
  store.raw('al', [old]);
  for (const bars of [[], undefined]) {
    const K = { bars, factor: [], sp: [[d4, 0.5]] };
    assert.match(alarms.lineWarning(id, trend.id, K), /缺少交易資料/);
    assert.match(alarms.add(changed, K), /缺少交易資料/);
    assert.deepEqual(alarms.all(), [old]);
  }
});

test('選好趨勢線之後另一頁更改、新增或刪除同一筆提醒，舊按鈕不能覆蓋', async t => {
  await import('./dom.mjs');
  const { alarms, store } = await import('../web/util.js');
  const key = 'ink.' + id, [a] = make(), [changed] = make({ ...trend, b: { d: d2, p: 102 } });
  t.after(() => { store.del('al'); store.del(key); });
  store.raw(key, [trend]);
  for (const [before, after] of [[[a], [changed]], [[], [changed]], [[a], []], [[a], [{ ...a, s: d5 }]]]) {
    store.raw('al', after);
    assert.match(alarms.add(a, series(), { shape: trend, alerts: before }), /已有變動/);
    assert.deepEqual(alarms.all(), after);
  }
});

test('另一頁移動或刪除畫線要重新確認，變更樣式、其他檔或通道另一側仍可繼續', async t => {
  await import('./dom.mjs');
  const { alarms, store } = await import('../web/util.js');
  const key = 'ink.US_DDFK', shape = { ...trend, t: 'c', e: { d: d3, p: 106 } };
  const [lower, upper] = make(shape).map(a => ({ ...a, id: 'DDFK' })), other = { ...lower, id };
  const shown = { shape, alerts: [] };
  t.after(() => { store.del('al'); store.del(key); });
  store.raw('al', [upper, other]);
  for (const lines of [[], [{ ...shape, a: { ...shape.a, p: 85 } }], [{ ...shape, e: { d: d3, p: 110 } }]]) {
    store.raw(key, lines);
    assert.match(alarms.add(lower, series(), shown), /畫線已有變動/);
    assert.deepEqual(alarms.all(), [upper, other]);
  }
  store.raw(key, [{ ...shape, k: 'b', w: 3 }]);
  assert.equal(alarms.add(lower, series(), shown), '');
  assert.deepEqual(alarms.all().map(x => x.id + x.p), [upper, other, lower].map(x => x.id + x.p));
});

test('分割前只畫線沒設提醒，隔天一拆四才設定，518 應為 129.5，重開不重複換算', () => {
  const s = { ...trend, a: { d: d1, p: 500, at: d3 }, b: { d: d2, p: 506, at: d3 } };
  const original = structuredClone(s), K = series([d1, d2, d3, d4], undefined, [[d4, .25], [d5, 2]]);
  for (const adj of [true, false]) {
    const [a] = make(s, K, { close: 130, adj });
    assert.equal(A.linePrice(a, quote(130, K)), 129.5);
    assert.equal(a.op, 'lineDn');
    assert.equal(A.hit(a, quote(129.5, K)), true);
    assert.equal(A.hit(a, quote(129.51, K)), false);
    const later = series([d1, d2, d3, d4, d5], undefined, K.sp);
    assert.equal(A.linePrice(a, quote(265, later)), 262);
    const [again] = make(s, later, { close: 265, adj });
    assert.equal(A.linePrice(again, quote(265, later)), 262);
    assert.deepEqual(s, original);
  }
});

test('通道三點可以分別在分割前後拖曳，後來補畫舊日期不多乘，除息與價格倍數各算一次', () => {
  const K = series([d1, d2, d3, d4], [.9, .9, .9, 1], [[d4, .5]]);
  const s = { ...trend, t: 'c', a: { d: d1, p: 90, at: d3 }, b: { d: d2, p: 47, at: d4 }, e: { d: d3, p: 54, at: d4 } };
  const prices = adj => make(s, K, { close: 50, adj }).map(a => A.linePrice(a, quote(50, K))).sort((x, y) => x - y);
  assert.deepEqual(prices(false), [51, 56]);
  assert.deepEqual(prices(true), [45.9, 50.4]);
  assert.deepEqual(make({ ...s, a: { ...s.a, at: d5 } }, K), [], '較新的圖不能拿舊行情推算');
  assert.deepEqual(make(s, { ...K, sp: [[d4, 0]] }), [], '無效的分割倍率不能當成沒分割');
});

test('端點價格基準日可備份、換裝置和合併。舊線不補猜測的日期，無效日期阻止還原', () => {
  const key = 'ink.' + id, shape = { ...trend, t: 'c', a: { ...trend.a, at: d3 }, b: { ...trend.b, at: d3 }, e: { d: d3, p: 105, at: d4 } };
  const old = { ...trend, id: 'old' }, state = lines => ({ data: { [key]: lines }, t: { [key]: 1 } });
  const current = state([shape, old]), raw = encode(current);
  assert.deepEqual(readBackup(raw).data, current.data);
  assert.deepEqual(decode(raw, { strict: true }).data, current.data);
  assert.deepEqual(merge(state([old]), state([shape])).out.data[key].find(x => x.id === shape.id), shape);
  for (const at of ['2026-02-30', true, 1, 'not-a-date', ['2026-12-24']]) {
    const bad = encode(state([{ ...shape, b: { ...shape.b, at } }]));
    assert.equal(readBackup(bad).incomplete, true);
    assert.throws(() => decode(bad, { strict: true }));
  }
});

test('舊線沒有基準日，分割後不能猜舊價，重畫的新線用當時資料日期而非端點日期', async t => {
  await import('./dom.mjs');
  const { alarms, store } = await import('../web/util.js');
  const key = 'ink.' + id, K = series([d1, d2, d3, d4], undefined, [[d4, .5]]);
  t.after(() => { store.del('al'); store.del(key); });
  store.raw('al', []);
  store.raw(key, [trend]);
  assert.match(alarms.lineWarning(id, trend.id, K, trend), /重畫/);
  assert.match(alarms.add(make(trend, K)[0], K, { shape: trend, alerts: [] }), /重畫/);
  assert.deepEqual(alarms.all(), []);
  const shape = { ...trend, a: { ...trend.a, at: d4 }, b: { ...trend.b, at: d4 } };
  const [a] = make(shape, K, { close: 103 });
  assert.equal(A.linePrice(a, quote(103, K)), 102);
  assert.equal(alarms.lineWarning(id, shape.id, K, shape), '');
  store.raw(key, [{ ...shape, b: { ...shape.b, at: d3 } }]);
  assert.match(alarms.add(a, K, { shape, alerts: [] }), /畫線已有變動/);
  store.raw(key, [shape]);
  assert.equal(alarms.add(a, K, { shape, alerts: [] }), '');
});

test('通道下緣提醒已按分割換算，原提醒不改，仍能首次設定上緣', async t => {
  await import('./dom.mjs');
  const { alarms, store } = await import('../web/util.js');
  const key = 'ink.' + id, shape = { ...trend, t: 'c', a: { d: d1, p: 100, at: d3 }, b: { d: d2, p: 100, at: d3 }, e: { d: d3, p: 110, at: d3 } };
  const [original] = make(shape, series(), { close: 105 }), shown = { shape, alerts: [original] };
  const K = series([d1, d2, d3, d4], undefined, [[d4, .5]]);
  const [lower, upper] = make(shape, K, { close: 52.5 });
  t.after(() => { store.del('al'); store.del(key); });
  store.raw(key, [shape]); store.raw('al', [original]);
  assert.equal(alarms.lineWarning(id, shape.id, K, shape), '');
  assert.match(alarms.lineWarning(id, shape.id, K, shape, lower), /原提醒已保留/);
  assert.match(alarms.add(lower, K, shown), /原提醒已保留/);
  assert.equal(alarms.lineWarning(id, shape.id, K, shape, upper), '');
  assert.equal(alarms.add(upper, K, shown), '');
  assert.deepEqual(alarms.all()[0], original);
  assert.deepEqual(alarms.all().map(a => A.linePrice(a, quote(52.5, K))), [50, 55]);
});

test('舊行情頁在新頁設好之後才重選通道，不能把突破改回分割前的跌破', async t => {
  await import('./dom.mjs');
  const { alarms, store } = await import('../web/util.js');
  const key = 'ink.' + id, days = ['2025-12-12', '2026-01-08', '2026-01-22'], at = days[2];
  const shape = { id: 'chan', t: 'c', a: { d: days[0], p: 102, at }, b: { d: days[1], p: 102, at }, e: { d: at, p: 110, at } };
  const old = series(days), current = series([...days, d3], undefined, [[d3, .25]]);
  const alerts = ['W', 'M'].map(unit => make(shape, current, { close: 25, unit })[0]);
  t.after(() => { store.del('al'); store.del(key); });
  store.raw(key, [shape]);
  for (const [i, unit] of ['W', 'M'].entries()) {
    store.raw('al', alerts);
    const [lower, upper] = make(shape, old, { close: 105, unit });
    assert.equal(A.linePrice(alerts[i], quote(25, current)), 25.5);
    assert.equal(alerts[i].op, 'lineUp');
    assert.equal(lower.op, 'lineDn');
    // 此時才重選，畫面和儲存中的提醒相同，但行情已經落後。
    assert.match(alarms.lineWarning(id, shape.id, old, shape, lower), /行情.*重新整理/);
    assert.match(alarms.add(lower, old, { shape, alerts }), /行情.*重新整理/);
    assert.deepEqual(alarms.all(), alerts);
    assert.equal(alarms.lineWarning(id, shape.id, current, shape, alerts[i]), '');
    for (const other of [upper, make(shape, old, { unit: 'D' })[0], { ...lower, id: '9999' }]) {
      assert.equal(alarms.lineWarning(other.id, shape.id, old, shape, other), '');
    }
  }
});

test('畫線備份的端點不是有效日曆日期，不可悄悄遺失畫線', () => {
  for (const d of ['2025-02-30', '2026-13-01', [d1]]) {
    const raw = encode({ data: { ['ink.' + id]: [{ ...trend, a: { ...trend.a, d } }] } });
    assert.equal(readBackup(raw).incomplete, true);
    assert.throws(() => decode(raw, { strict: true }));
  }
});

test('同檔畫線編號重複或清理後相同，必須先停下，避免同步時兩條變成一條', () => {
  for (const other of [trend.id, 'ris-ing']) {
    const raw = encode({ data: { ['ink.' + id]: [trend, { ...trend, id: other, b: { d: d2, p: 110 } }] } });
    assert.equal(readBackup(raw).incomplete, true);
    assert.throws(() => decode(raw, { strict: true }));
  }
  const across = { ['ink.' + id]: [trend], 'ink.9999': [trend] };
  assert.deepEqual(decode(encode({ data: across }), { strict: true }).data, across);
});

test('舊頁面改色、清空或復原不能蓋掉剛同步的端點與價格基準', async t => {
  await import('./dom.mjs');
  const { saveInk, store } = await import('../web/util.js');
  const { history } = await import('../web/core/ink.js');
  const key = 'ink.' + id, start = [trend], past = history(start);
  t.after(() => store.del(key));
  store.raw(key, start);
  const blue = [{ ...trend, k: 'b' }];
  assert.equal(saveInk(id, past, blue), '');
  const remote = [{ ...trend, b: { ...trend.b, p: 52, at: d4 } }];
  store.raw(key, remote);
  for (const edit of [[], [{ ...trend, k: 'g' }], 'undo']) {
    assert.match(saveInk(id, past, edit), /畫線已有變動/);
    assert.deepEqual(store.get(key), remote);
    assert.deepEqual(past.now, blue);
    assert.equal(past.canRedo, false);
  }
});

test('畫線寫入失敗，復原和重做的位置不前進，之後還能再試', async t => {
  await import('./dom.mjs');
  const { saveInk, store } = await import('../web/util.js');
  const { history } = await import('../web/core/ink.js');
  const key = 'ink.' + id, past = history([]), raw = store.raw;
  t.after(() => { store.raw = raw; store.del(key); });
  const fail = (edit, before) => {
    store.raw = () => false;
    assert.match(saveInk(id, past, edit), /不允許儲存/);
    store.raw = raw;
    assert.deepEqual(store.get(key, []), before);
    assert.deepEqual(past.now, before);
  };
  fail([trend], []);
  assert.equal(past.canUndo, false);
  assert.equal(saveInk(id, past, [trend]), '');
  fail('undo', [trend]);
  assert.ok(past.canUndo && !past.canRedo);
  assert.equal(saveInk(id, past, 'undo'), '');
  fail('redo', []);
  assert.ok(!past.canUndo && past.canRedo);
  assert.equal(saveInk(id, past, 'redo'), '');
  assert.deepEqual(store.get(key), [trend]);
});

test('對數圖比例斜率，顯示的線價與線性圖分開', () => {
  const [a] = make({ ...trend, a: { d: d1, p: 100 }, b: { d: d2, p: 110 } }, series(), { log: true });
  assert.equal(A.linePrice(a, quote(100)), 133.1);
  assert.equal(A.hit(a, quote(133.1)), true);
  assert.equal(A.hit(a, quote(133.09)), false);
});

test('模擬收盤、手機盤中取價、再收盤。全市場日曆不包含私人設定，提醒不重複', async t => {
  const { execFile } = await import('node:child_process'), { promisify } = await import('node:util');
  const { createServer } = await import('node:http'), { randomUUID } = await import('node:crypto');
  const { mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os'), { pack } = await import('../web/core/kbars.js');
  const dir = mkdtempSync(tmpdir() + '/line-check-'), messages = [], got = [];
  mkdirSync(dir + '/k'); t.after(() => rmSync(dir, { recursive: true, force: true }));
  const server = createServer((req, res) => {
    if (req.method === 'POST') {
      let text = ''; req.on('data', chunk => { text += chunk; }); req.on('end', () => { messages.push(text); res.end('{}'); });
    } else {
      got.push(req.url);
      const meta = { regularMarketTime: Math.floor(Date.now() / 1000), regularMarketPrice: 103, regularMarketDayHigh: 104, regularMarketDayLow: 101, previousClose: 100 };
      res.end(JSON.stringify({ spark: { result: [{ symbol: '1234.TW', response: [{ meta }] }] } }));
    }
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  t.after(() => { server.close(); server.closeAllConnections(); });
  const url = `http://127.0.0.1:${server.address().port}`, topic = randomUUID();
  const dayAt = n => new Date(Date.now() + 288e5 - n * 864e5).toISOString().slice(0, 10);
  const day = dayAt(0), dates = [dayAt(3), dayAt(2), dayAt(1)];
  const [a] = make({ ...trend, a: { d: dates[0], p: 90 }, b: { d: dates[1], p: 94 } }, series(dates));
  const write = (f, x) => writeFileSync(dir + '/' + f + '.json', JSON.stringify(x));
  const load = f => readFileSync(dir + '/' + f + '.json', 'utf8');
  const publish = (days, c) => {
    const asOf = days.at(-1), bars = series(days).bars;
    write('market', { ...market, asOf });
    write('stocks', { asOf, cols: ['id', 'name', 'c'], rows: [[id, '示意', c], ['5678', '示意二', c]] });
    for (const code of [id, '5678']) write('k/' + code, { k: pack(bars) });
  };
  const send = async (...args) => {
    // 日期演練也要讓模擬行情與讀取它的子程序用同一個時鐘。
    const { NODE_OPTIONS, DD_YEAR_DAYS } = process.env;
    const env = { NODE_OPTIONS, DD_YEAR_DAYS, OUT_DIR: dir, CACHE_DIR: dir, NTFY_URL: url, YAHOO_URL: url, NTFY_TOPIC: topic, DD_ALERTS: JSON.stringify({ al: [a] }) };
    const { stdout } = await promisify(execFile)(process.execPath, ['scripts/notify.mjs', ...args], { env });
    assert.doesNotMatch(stdout, /示意|1234|rising|warning/);
  };
  publish(dates, 100);
  await send();
  assert.deepEqual(Object.keys(JSON.parse(load('px')).lines), [id, '5678']);
  assert.doesNotMatch(load('px'), /rising|lineDn/);
  await send('--live');
  assert.ok(got[0].includes('1234.TW'));
  assert.match(messages.at(-1), /盤中到價.*\n示意：最低 101，現在 103.*趨勢線.*102/);
  assert.doesNotMatch(load('live'), /rising|lineDn|示意/);
  await send('--live');
  publish([...dates, day], 101);
  await send();
  assert.equal(messages.filter(text => text.includes('趨勢線')).length, 1);
  assert.doesNotMatch(load('notify'), /rising|lineDn|示意/);
});

test('遇到缺價、K 棒還沒更新或還原係數缺漏，不用零或舊資料判斷', () => {
  const [a] = make();
  assert.equal(close(a, quote(0)).out.length, 0);
  assert.equal(close(a, { ...quote(100), asOf: d5 }).out.length, 0);
  assert.equal(close(a, quote(90, { bars: series([d1, d2, d3, d4]).bars })).out.length, 0);
  const cash = { c: 95, l: 94, pv: 100, late: true };
  assert.equal(live(a, cash, { ex: [d4, 0, 1] }).out.length, 0);
  assert.equal(live(a, { ...cash, pv: 90, late: false }, { ex: [d4, 0, 1] }).out.length, 0);
  assert.equal(live(a, { ...cash, pv: 90, late: false, l: 91 }, { ex: [d4, 0, 1] }).out.length, 1);
});

test('不看提醒的頁面不用等整批個股歷史，首頁和自選共用一次下載', async t => {
  await import('./dom.mjs');
  const { store, all, alarms } = await import('../web/util.js'), { pack } = await import('../web/core/kbars.js');
  const [a] = make(), k = pack(series([d1, d2, d3, d4]).bars);
  const before = location.hash, previous = globalThis.fetch, requests = [];
  t.after(() => { location.hash = before; globalThis.fetch = previous; store.del('al'); });
  globalThis.fetch = async url => {
    requests.push(url);
    if (url.endsWith('stocks.json')) return Response.json({ asOf: d4, rows: [{ id, c: 102 }] });
    if (url.endsWith('us.json')) return Response.json({ rows: [] });
    return Response.json({ id, k });
  };
  store.raw('al', [a, make({ ...trend, id: 'another' })[0]]);
  location.hash = '#etf'; await all();
  const charts = () => requests.filter(url => url.includes('/k/')).length;
  assert.equal(charts(), 0);
  location.hash = '#home'; const home = await all();
  assert.equal(alarms.hit(a, home[id]), true);
  assert.equal(charts(), 1);
  location.hash = '#watch/al'; await all();
  assert.match(alarms.say(a), /線價 102/);
  assert.equal(charts(), 1);
});

test('一百條不同的示意線可裝進同一封推播設定，手機回讀仍是同一對價格與日期', async () => {
  const { pack, unpack, MAX } = await import('../web/core/push.js');
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  let seed = 1731;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const dates = Array.from({ length: 260 }, (_, i) => new Date(Date.UTC(2025, 0, i + 1)).toISOString().slice(0, 10));
  const K = series(dates), al = Array.from({ length: 100 }, (_, i) => {
    const d1 = dates[Math.floor(rand() * 100)], d2 = dates[130 + Math.floor(rand() * 100)], p = 40 + rand() * 210;
    const id = (1735690000000 + Math.round(rand() * 999999999)).toString(36) + Math.round(rand() * 9999).toString(36);
    const shape = { id, t: 'l', a: { d: d1, p }, b: { d: d2, p: p + rand() * 2 } };
    const [a] = A.lineAlarms(String(2000 + i), shape, K, { unit: 'D', adj: true, close: p + 1 });
    const line = A.readLine(a);
    assert.equal(line.d1, d1); assert.equal(line.d2, d2);
    assert.ok(Math.abs(line.p1 - p) <= 5.001e-9 && Math.abs(line.p2 - shape.b.p) <= 5.001e-9);
    return a;
  });
  const text = await pack(key, { u: 1, on: true, al, w: [], st: [] });
  assert.ok(text.length <= MAX);
  assert.deepEqual(tidy(await unpack(key, text)).al, al);
});
