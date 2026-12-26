// 雲端同步的合併規則：兩台裝置各改各的，資料都不能不見
import test from 'node:test';
import assert from 'node:assert/strict';
import { merge, encode, decode, syncable, count, twins, based } from '../web/core/merge.js';

const T = Date.now(), tx = (i, u, o = {}) => ({ i, t: 'buy', id: '2330', d: '2026-01-02', q: 1000, p: 100, fee: 20, tax: 0, n: '', u: T + u, ...o }), S = (data, t = {}) => ({ data, t }), W = (...g) => ({ cur: 0, g: g.map(([n, ...ids]) => ({ n, ids })) });
test('兩邊各記一筆買賣：都留下；同一筆以較新的為準；刪除不會復活', () => {
  const a = S({ tx: [tx('aaaa1', 5), tx('aaaa2', 9, { x: 1 }), tx('aaaa3', 1)] }), b = S({ tx: [tx('aaaa2', 3), tx('aaaa3', 7, { q: 2000 }), tx('bbbb1', 4)] }), r = merge(a, b);
  assert.deepEqual(r.out.data.tx.map(x => x.i), ['aaaa1', 'aaaa2', 'aaaa3', 'bbbb1']); assert.equal(r.out.data.tx[1].x, 1); assert.equal(r.out.data.tx[2].q, 2000); assert.ok(r.up); assert.deepEqual(r.down, ['tx']);
  const again = merge(r.out, r.out); assert.equal(again.up, false); assert.deepEqual(again.down, []); assert.deepEqual(merge(b, a).out.data.tx, r.out.data.tx);
  assert.deepEqual(merge(S({ tx: [tx('aaaa1', -200 * 864e5, { x: 1 }), tx('aaaa2', 0)] }), S({ tx: [] })).out.data.tx.map(x => x.i), ['aaaa2'], '半年前的刪除記號會清掉');
});
test('個股計畫逐檔合併；設定類以最後修改的為準', () => { const r = merge(S({ memo: { 2330: { stop: 90, u: 5 }, 3037: { stop: 1, u: 1 } }, rules: { one: 10 } }, { rules: 10 }), S({ memo: { 3037: { stop: 2, u: 2 } }, rules: { one: 20 } }, { rules: 20 })); assert.deepEqual(r.out.data.memo, { 2330: { stop: 90, u: 5 }, 3037: { stop: 2, u: 2 } }); assert.deepEqual(r.out.data.rules, { one: 20 }); assert.equal(r.out.t.rules, 20); });
test('自選：第一次兩邊都留；之後兩台同時加、刪，各自的動作都算數', () => {
  const g = (a, b, o) => merge(S({ wls: a }, { wls: 2 }), S({ wls: b }, { wls: 1 }), { wls: o }).out.data.wls.g.map(x => [x.n, ...x.ids]);
  assert.deepEqual(g(W(['我的自選', '2330']), W(['我的自選', '2330', '3037'], ['高股息', '0056'])), [['我的自選', '2330', '3037'], ['高股息', '0056']]);
  const o = W(['我的自選', '2330', '3037'], ['高股息', '0056']); assert.deepEqual(g(W(['我的自選', '2330', '2454'], ['高股息', '0056']), W(['我的自選', '3037', '2317'], ['高股息', '0056', '00878']), o), [['我的自選', '2454', '2317'], ['高股息', '0056', '00878']]);
  assert.deepEqual(g(W(['我的自選', '2330', '3037']), W(['我的自選', '2330', '3037'], ['高股息', '0056', '00878']), o), [['我的自選', '2330', '3037'], ['高股息', '00878']], '一台刪了整組、另一台同時加了一檔：新加的留著');
  assert.deepEqual(g(W(['我的自選', '2330', '3037']), W(['我的自選', '2330', '3037'], ['高股息', '0056']), o), [['我的自選', '2330', '3037']]);
});
test('找出兩邊各記過的同一筆：編號不同、內容一樣才算；一天真的買兩次要兩邊都有兩筆', () => {
  assert.deepEqual(twins([tx('aaaa1', 0)], [tx('bbbb1', 0)]), ['aaaa1']); assert.deepEqual(twins([tx('aaaa1', 0)], [tx('aaaa1', 0)]), [], '同一個編號本來就會合併'); assert.deepEqual(twins([tx('aaaa1', 0)], [tx('bbbb1', 0, { p: 100.5 })]), []); assert.deepEqual(twins([tx('aaaa1', 0)], [tx('bbbb1', 0, { x: 1 })]), [], '對方已經刪掉的不算');
  assert.deepEqual(twins([tx('aaaa1', 0), tx('aaaa2', 0)], [tx('bbbb1', 0)]), ['aaaa1'], '只多一筆就只去掉一筆'); assert.deepEqual(twins([tx('aaaa1', 0), tx('aaaa2', 0)], [tx('bbbb1', 0), tx('bbbb2', 0)]), ['aaaa1', 'aaaa2']); assert.deepEqual(twins(), []);
});
test('提醒：刪掉的不會跑回來，兩邊新增的都留', () => { const A = (id, p) => ({ id, op: 'dn', p, at: '2026-12-01' }), r = merge(S({ al: [A('2330', 900), A('3037', 500)] }), S({ al: [A('2330', 900), A('2454', 1000), A('2317', 200)] }), { al: [A('2330', 900), A('2317', 200)] }); assert.deepEqual(r.out.data.al.map(x => x.id).sort(), ['2330', '2454', '3037']); });
test('雲端是空的就整份上傳；這台是空的就整份下載', () => { const a = S({ tx: [tx('aaaa1', 1)], cap: 100 }); let r = merge(a, S({})); assert.ok(r.up); assert.deepEqual(r.down, []); r = merge(S({}), a); assert.equal(r.up, false); assert.deepEqual(r.down.sort(), ['cap', 'tx']); });
test('每台裝置自己的顯示設定不同步；登入憑證絕對不會上傳', () => { for (const k of ['kc.stock', 'watch', 'calc', 'replay', 'hi', 'auth', 'oauth', 'cloud', 'topic', 'tm', 'fm.c.2330', 'sync', 'wcur']) assert.equal(syncable(k), false, k); for (const k of ['tx', 'memo', 'notes', 'rules', 'scr', 'wls', 'al', 'cap', 'set', 'ink.2330']) assert.equal(syncable(k), true, k); });
test('雲端文字來回不變；內容被改壞時不會進到這台', () => {
  const a = S({ tx: [tx('aaaa1', -5)], rules: { one: 15 } }, { tx: 5, rules: 6 }), d = decode(encode(a)); assert.deepEqual(d, a); assert.deepEqual(decode(''), { data: {}, t: {} }); assert.throws(() => decode('{"app":"x"}')); assert.throws(() => decode('不是 JSON'));
  const evil = decode('{"app":"ddstock","v":1,"data":{"tx":[{"i":"<img>","t":"buy"}],"auth":{"rt":"x"},"__proto__":{"x":1}},"t":{"tx":9e15}}'); assert.deepEqual(evil.data, { tx: [] }); assert.ok(evil.t.tx < Date.now() + 1e6); assert.equal({}.x, undefined); assert.deepEqual(count(a.data), { tx: 1, notes: 0, scr: 0, watch: 0, al: 0, memo: 0, sim: 0 });
});
test('模擬帳戶：兩台各下的單都留著，取消的不會跑回來；格式不對的不收', () => {
  const o = (i, u, more = {}) => ({ i, t: 'buy', id: '2330', q: 100, d: '2026-12-24', p: 2120, s: 1930, u, ...more }), r = merge(S({ sim: [o('aaaa1', 1), o('aaaa2', 5, { x: 1, u: Date.now() })], simc: 5e5 }), S({ sim: [o('aaaa2', 2), o('bbbb1', 3)] })); assert.deepEqual(r.out.data.sim.map(x => [x.i, x.x || 0]), [['aaaa1', 0], ['aaaa2', 1], ['bbbb1', 0]]); assert.equal(r.out.data.simc, 5e5);
  const d = decode(encode(S({ sim: [o('aaaa1', 1), o('aaaa3', 1, { t: 'stop', q: 0 }), o('aaaa4', 1, { id: '<img>' }), o('aaaa5', 1, { q: -5 }), o('aaaa6', 1, { t: 'drop' }), o('aaaa7', 1, { d: '昨天' }), o('aaaa8', 1, { id: 'NVDA' })], simc: -3 }))).data; assert.deepEqual(d.sim.map(x => x.i), ['aaaa1', 'aaaa3']); assert.equal(d.simc, undefined);
});
test('同一檔股票在兩台裝置各畫一條線：兩條都留；刪掉的跟著刪；同一條只有一邊移動過就用移動過的', () => {
  const L = (id, p) => ({ id, t: 'h', a: { d: '2026-12-01', p } }), at = (data, t) => ({ data: { 'ink.2330': data }, t: { 'ink.2330': t } }), ids = r => r.out.data['ink.2330'].map(x => x.id).sort(), base = { 'ink.2330': [L('a1', 10), L('b1', 20)] };
  assert.deepEqual(ids(merge(at([L('a1', 10), L('b1', 20), L('mine', 30)], 5), at([L('a1', 10), L('b1', 20), L('yours', 40)], 9), base)), ['a1', 'b1', 'mine', 'yours']);
  assert.deepEqual(ids(merge(at([L('a1', 10)], 5), at([L('a1', 10), L('b1', 20), L('yours', 40)], 9), base)), ['a1', 'yours'], '這台刪掉的 b1 不會跑回來');
  const r = merge(at([L('a1', 11), L('b1', 20)], 5), at([L('a1', 10), L('b1', 22)], 9), base).out.data['ink.2330']; assert.deepEqual(Object.fromEntries(r.map(x => [x.id, x.a.p])), { a1: 11, b1: 22 });
  assert.deepEqual(Object.keys(based({ wls: 1, al: 2, skip: 3, 'ink.2330': 4, tx: 5, memo: 6 })), ['wls', 'al', 'skip', 'ink.2330']);
});
