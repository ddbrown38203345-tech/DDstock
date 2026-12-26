// 在同一份本機資料上交錯操作，並用假的雲端核對上限。不需要帳號或網路。
import './dom.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeBackup, readBackup } from '../web/core/backup.js';
import { merge, encode, decode } from '../web/core/merge.js';
import { syncOnce } from '../web/core/sync.js';
const { lists, alarms, store } = await import('../web/util.js');
const ids = n => Array.from({ length: n }, (_, i) => String(3000 + i));
const group = (n, ids) => ({ n, ids }), watch = (...g) => ({ cur: 0, g });
const alert = p => ({ id: '2330', op: 'up', p, at: '2026-12-24' });
const alerts = n => ids(n).map(Number).map(alert);
const backup = data => readBackup(JSON.stringify(makeBackup(Object.keys(data), k => data[k])));
const state = data => ({ data, t: {} });
const full = watch(group('長期', ids(300)));
test('滿 300 檔不接受第 301 檔。重複的代號不占名額，順序不變', () => {
  assert.ok(lists.save(full));
  assert.match(lists.star('2330')[0], /300 檔/);
  assert.match(lists.group('長期', ['3001', '2330'])[0], /300 檔/);
  assert.deepEqual(lists.all(), full);
  assert.match(lists.group('長期', ['3001'])[0], /已/);
  assert.deepEqual(lists.all(), full);
});
test('舊版已超額的群組仍可逐步移出，其他群組可照常使用', () => {
  store.raw('wls', watch(group('長期', ids(302)), group('短期', [])));
  const renamed = lists.all(); renamed.g[0].n = '原本的清單'; assert.ok(lists.save(renamed));
  lists.star('3000'); assert.deepEqual(lists.all().g[0].ids, ids(302).slice(1));
  lists.group('短期', ['2330']); assert.deepEqual(lists.all().g[1].ids, ['2330']);
  assert.match(lists.star('1101')[0], /300 檔/);
  lists.star('3001'); assert.ok(backup({ wls: lists.all() }).ok);
});
test('復原星號或群組不能蓋掉另一分頁的新自選', () => {
  for (const change of [() => lists.star('2330'), () => lists.group('長期', ['2454'])]) {
    lists.save(watch(group('長期', ['2330'])));
    const [, undo] = change(); lists.star('1101');
    const changed = lists.all(); undo[1](); assert.deepEqual(lists.all(), changed);
  }
});
test('舊按鈕依照畫面那筆提醒刪除，順序改變時也不會刪錯。復原保留其他分頁的修改', () => {
  const [a, b, c] = alerts(3);
  store.raw('al', [a, b]); store.raw('al', [b]);
  assert.match(alarms.del(a)[0], /已有變動/); assert.deepEqual(alarms.all(), [b]);
  store.raw('al', [c, b]); const [, undo] = alarms.del(b);
  assert.deepEqual(alarms.all(), [c]); undo[1](); assert.deepEqual(alarms.all(), [c, b]);
  const [, back] = alarms.del(c); store.raw('al', [a, b]); back[1]();
  assert.deepEqual(alarms.all(), [a, b]);
});
test('舊版超額備份先拒絕整份還原，不能先裁掉自選、群組或提醒', () => {
  for (const [data, limit] of [[{ wls: watch(group('長期', ids(301))) }, 300], [{ wl: ids(301) }, 300], [{ wls: watch(...ids(13).map(id => group(id, []))) }, 12], [{ al: alerts(101) }, 100]]) {
    const r = backup({ ...data, cap: 50000 }); assert.equal(r.ok, false); assert.ok(r.reason.includes(String(limit))); assert.equal(r.data, undefined);
  }
  const data = { wls: full, al: alerts(100) }; assert.deepEqual(backup(data).data, data);
});
test('雲端讀入超額資料先報錯。合併以去重後計數，不能把第 13 組併進第一組', () => {
  assert.throws(() => decode(encode(state({ al: alerts(101) }))), /100/);
  assert.throws(() => merge(state({ wls: full }), state({ wls: watch(group('長期', ['2330'])) })), /300/);
  const twelve = watch(...ids(12).map(id => group(id, [id])));
  assert.throws(() => merge(state({ wls: twelve }), state({ wls: watch(group('新增', ['2330'])) })), /12/);
  const data = { wls: full, al: alerts(100) }; assert.deepEqual(merge(state(data), state(data)).out.data, data);
});
// 同步只用記憶體。兩邊各自沒超過上限，合起來才會超過。
function device(here, there) {
  const data = structuredClone(here), P = { read: async () => ({ text: encode(state(there)) }), write: async () => { P.writes++; }, writes: 0 };
  const store = { keys: () => Object.keys(data), get: (k, d) => data[k] ?? d, raw: (k, v) => { data[k] = v; return true; }, del: k => delete data[k] };
  return { P, data, run: choice => syncOnce({ store, P, uid: 'test', choice }) };
}
test('兩邊合併超額時不寫任一端。使用者明選用這台或雲端，仍能完成初次同步', async () => {
  const here = { al: alerts(100) }, there = { al: [alert(5000)] };
  const h = device(here, there);
  await assert.rejects(h.run('all'), /100/); assert.equal(h.P.writes, 0); assert.deepEqual(h.data, here);
  assert.equal((await h.run('here')).state, 'ok'); assert.equal(h.P.writes, 1); assert.deepEqual(h.data.al, here.al);
  const c = device(here, there);
  assert.equal((await c.run('cloud')).state, 'ok'); assert.equal(c.P.writes, 0); assert.deepEqual(c.data.al, there.al);
});
test('個股星號顯示加入，另一頁先加入同一檔，再按不能變成移除', () => {
  const shown = watch(group('長期', []));
  lists.save(shown); lists.star('2330');
  assert.match(lists.star('2330', null, shown)[0], /已有變動/);
  assert.deepEqual(lists.all().g[0].ids, ['2330']);
  const old = lists.all(); lists.group('短期', ['2330']);
  assert.match(lists.star('2330', null, old)[0], /已有變動/);
  assert.deepEqual(lists.all().g.map(g => g.ids), [['2330'], ['2330']]);
});
test('單一舊版自選清單還原為群組，並存新舊清單時保留新群組和原本順序', () => {
  const wl = ['2330', '0050', '1101'];
  assert.equal(backup({ wl: null }).data.wls, undefined);
  assert.deepEqual(backup({ wl }).data.wls, watch(group('我的自選', wl)));
  assert.deepEqual(backup({ wl, wls: full }).data.wls, full);
});
test('已連結的兩台裝置合併超額，不能覆寫現有內容或上次同步的清單', async () => {
  const local = { wls: full, sync: { uid: 'test', base: { wls: watch(group('長期', ids(299))) } } };
  const h = device(local, { wls: watch(group('長期', [...ids(299), '2330'])) });
  await assert.rejects(h.run(), /300 檔/); assert.equal(h.P.writes, 0); assert.deepEqual(h.data, local);
});
test('提醒已滿 100 筆時保留第一筆，相同條件仍可重新設定', () => {
  const hundred = alerts(100);
  store.raw('al', hundred);
  assert.match(alarms.add(alert(9999)), /100 個/);
  assert.deepEqual(alarms.all(), hundred);
  assert.equal(alarms.add(hundred[0]), '');
  assert.equal(alarms.all().length, 100);
  assert.deepEqual(alarms.all().map(x => x.p), [...hundred.slice(1), hundred[0]].map(x => x.p));
});
test('從個股移除星號，按復原能恢復原本分組和各組手排順序', () => {
  const W = watch(group('長期', ['1101', '2330', '0050']), group('短期', ['2330', '2454']));
  lists.save(W);
  const [msg, undo] = lists.star('2330');
  assert.match(msg, /2 個自選群組/);
  assert.deepEqual(lists.all().g.map(g => g.ids), [['1101', '0050'], ['2454']]);
  undo[1](); assert.deepEqual(lists.all(), W);
});
test('舊裝置只有 wl，不能讓雲端的群組蓋過本機清單', async () => {
  const here = { wl: ['2330'] }, h = device(here, { wls: full });
  await assert.rejects(h.run(), /舊版自選/); assert.equal(h.P.writes, 0); assert.deepEqual(h.data, here);
});
const trade = n => ({ i: 'test' + n, id: '2330', t: n ? 'sell' : 'buy', d: '2026-12-24', q: n ? 1 : 5000, p: 100, u: n + 1 });
test('帳本剛好五千筆能完整讀回，再多一筆要明確拒絕，不能把第一筆買進截掉', () => {
  const tx = Array.from({ length: 5000 }, (_, i) => trade(i)), first = backup({ tx });
  assert.equal(first.data.tx.length, 5000); assert.equal(first.data.tx[0].i, 'test0');
  const extra = { tx: [...tx, trade(5000)] }, tooMany = backup(extra);
  assert.equal(tooMany.ok, false); assert.match(tooMany.reason, /5000/); assert.equal(tooMany.data, undefined);
  assert.throws(() => decode(encode(state(extra))), /5000/);
});
test('跨裝置合併交易在去重後才看上限，超限時不改任何一邊', async () => {
  const tx = Array.from({ length: 5000 }, (_, i) => trade(i)), here = { tx };
  const ok = merge(state(here), state({ tx: [trade(2)] }));
  assert.equal(ok.out.data.tx.length, 5000);
  const h = device(here, { tx: [trade(5000)] });
  await assert.rejects(h.run('all'), /5000/); assert.equal(h.P.writes, 0); assert.deepEqual(h.data, here);
});
test('備份的筆記、模擬單、舊持股及其他清單不會悄悄截短', () => {
  for (const [k, max] of [['pos', 200], ['sim', 2000], ['notes', 1000], ['scr', 60], ['skip', 300], ['ink.2330', 40]]) {
    const r = backup({ [k]: Array(max + 1).fill({}), cap: 5000 });
    assert.equal(r.ok, false, k); assert.ok(r.limit.includes(String(max))); assert.equal(r.data, undefined);
  }
  assert.equal(backup({ memo: Object.fromEntries(ids(1001).map(id => [id, {}])) }).ok, false);
  const labels = n => Array.from({ length: n }, (_, i) => ({ id: 'x' + i }));
  assert.throws(() => merge(state({ 'ink.2330': labels(40) }), state({ 'ink.2330': [{ id: 'y' }] })), /40/);
  assert.throws(() => merge(state({ skip: ids(300) }), state({ skip: ['2330'] })), /300/);
});
test('同步前遇到讀不完整的紀錄或尚未轉入的舊版持股，兩邊都不改', async () => {
  const good = { tx: [trade(0)] }, bad = { tx: [{ ...trade(1), i: 'a1' }] };
  assert.ok(backup(bad).incomplete);
  for (const [a, b] of [[good, bad], [bad, good], [{ pos: [{ id: '2330', cost: 100, shares: 10, stop: 90 }] }, good]]) {
    const h = device(a, b);
    await assert.rejects(h.run('all'), /暫停同步/); assert.equal(h.P.writes, 0); assert.deepEqual(h.data, a);
  }
});
