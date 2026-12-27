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
  return { P, data, run: (choice, review) => syncOnce({ store, P, uid: 'test', choice, review }) };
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
  for (const [k, max] of [['pos', 200], ['sim', 2000], ['notes', 1000], ['scr', 60], ['skip', 300], ['ink.2330', 60]]) {
    const r = backup({ [k]: Array(max + 1).fill({}), cap: 5000 });
    assert.equal(r.ok, false, k); assert.ok(r.limit.includes(String(max))); assert.equal(r.data, undefined);
  }
  assert.equal(backup({ memo: Object.fromEntries(ids(1001).map(id => [id, {}])) }).ok, false);
  const labels = n => Array.from({ length: n }, (_, i) => ({ id: 'x' + i }));
  assert.throws(() => merge(state({ 'ink.2330': labels(60) }), state({ 'ink.2330': [{ id: 'y' }] })), /60/);
  // 略過的股利沒有畫面可以整理，超過時留最新的，不能讓整個同步停掉
  const skips = (y, n) => Array.from({ length: n }, (_, i) => `2330|${y}-${String(1 + i % 12).padStart(2, '0')}-${String(1 + Math.floor(i / 12)).padStart(2, '0')}`), both = merge(state({ skip: skips(2025, 200) }), state({ skip: skips(2026, 200) })).out.data.skip;
  assert.equal(both.length, 300); assert.ok(skips(2026, 200).every(x => both.includes(x)), '新的一筆都不能少');
});
test('同步前遇到讀不完整的紀錄或尚未轉入的舊版持股，兩邊都不改', async () => {
  const good = { tx: [trade(0)] }, bad = { tx: [{ ...trade(1), i: 'a1' }] };
  assert.ok(backup(bad).incomplete);
  for (const [a, b] of [[good, bad], [bad, good], [{ pos: [{ id: '2330', cost: 100, shares: 10, stop: 90 }] }, good]]) {
    const h = device(a, b);
    await assert.rejects(h.run('all'), /暫停同步/); assert.equal(h.P.writes, 0); assert.deepEqual(h.data, a);
  }
});

test('同份帳本的交易編號重複，還原和同步必須先停下。不同裝置的同一筆仍能更新', async () => {
  const buy = trade(0), good = { tx: [trade(1)] };
  for (const second of [{ ...buy, t: 'div', p: 2, u: 2 }, { ...buy, x: 1, u: 3 }, buy]) {
    const bad = { tx: [buy, second] };
    assert.ok(backup(bad).incomplete);
    for (const [here, there] of [[bad, good], [good, bad]]) {
      const h = device(here, there);
      await assert.rejects(h.run('all'), /暫停同步/);
      assert.equal(h.P.writes, 0); assert.deepEqual(h.data, here);
    }
  }
  const h = device({ tx: [buy] }, { tx: [{ ...buy, p: 102, u: 2 }] });
  assert.equal((await h.run('all')).state, 'ok');
  assert.deepEqual(h.data.tx.map(t => [t.i, t.p]), [[buy.i, 102]]);
  const same = backup({ tx: [buy, { ...buy, i: 'test2' }] });
  assert.ok(!same.incomplete); assert.equal(same.data.tx.length, 2);
});

test('缺少買價不能變成零成本獲利。買賣和現金股利的單價、股數都要是有效正數', async () => {
  for (const t of ['buy', 'sell', 'div']) for (const k of ['p', 'q']) {
    for (const value of [null, undefined, '', '  ', 0, -1, true, false, [10], {}, '0x10', '1e999']) {
      const bad = { tx: [{ ...trade(0), t, [k]: value }, trade(1)] };
      assert.ok(backup(bad).incomplete, t + ' ' + k + ' ' + JSON.stringify(value));
      assert.throws(() => decode(encode(state(bad)), { strict: true }), /暫停同步/);
    }
  }
  const bad = { tx: [{ ...trade(0), p: null }, trade(1)] }, ok = { tx: [trade(3)] };
  for (const [here, there] of [[bad, ok], [ok, bad]]) {
    const h = device(here, there);
    await assert.rejects(h.run('all'), /暫停同步/);
    assert.equal(h.P.writes, 0); assert.deepEqual(h.data, here);
  }
});

test('舊備份保留期初成本、分割倍數、配股零價及現金股利小數', () => {
  const old = backup({ pos: [{ id: '2330', shares: '12', cost: '100.50', stop: 90 }] });
  assert.ok(!old.incomplete);
  assert.deepEqual(old.data.pos, [{ id: '2330', shares: 12, cost: 100.5, stop: 90 }]);
  const data = { tx: [
    { ...trade(0), n: '期初持股', p: '100.50', q: '12' },
    { ...trade(1), t: 'split', q: 0.5, p: 0 },
    { ...trade(2), t: 'stk', q: 2, p: '0' },
    { ...trade(3), t: 'div', q: '8', p: '0.025' },
    { ...trade(4), t: 'buy', id: 'AAPL', q: '1e-7', p: '80' },
  ] };
  const r = backup(data); assert.ok(!r.incomplete);
  assert.deepEqual(r.data.tx.map(x => [x.q, x.p]), [[12, 100.5], [0.5, 0], [2, 0], [8, 0.025], [1e-7, 80]]);
  assert.deepEqual(decode(encode(state(data)), { strict: true }).data.tx, r.data.tx);
});

test('期初股數與成本不可用布林或陣列代替，備份仍相容未填單價的配股和分割', () => {
  const old = { id: '2330', shares: 10, cost: 100 };
  for (const change of [{ cost: [100] }, { shares: true }, { cost: null }, { cost: 1e308, shares: 1e308 }]) {
    assert.ok(backup({ pos: [{ ...old, ...change }] }).incomplete);
  }
  const tx = [{ ...trade(0), t: 'stk', p: null }, { ...trade(1), t: 'split', p: undefined }];
  assert.deepEqual(decode(encode(state({ tx })), { strict: true }).data.tx.map(t => t.p), [0, 0]);
  assert.ok(backup({ tx: [{ ...trade(0), q: 1e308, p: 1e308 }] }).incomplete);
  assert.ok(backup({ tx: [{ ...trade(0), i: ['test0'] }] }).incomplete);
  assert.ok(backup({ tx: [{ ...trade(0), i: '1234' }, { ...trade(1), i: 1234 }] }).incomplete);
});

// 相同的一筆配息或分割可能由兩台離線各自補記，回到線上前仍須各自保留原帳本。
const connected = tx => ({ sync: { uid: 'test', base: {} }, tx });
const posting = (i, t, extra = {}) => ({ i, t, id: '2330', d: '2026-01-06', q: t === 'div' ? 10 : 2, p: t === 'div' ? 2 : 0, n: '自動補記', ...extra });
test('已連結的兩邊補記同一批配息，先詢問。只留一份仍保留兩筆真正的同價買進', async () => {
  const side = prefix => [posting(prefix + 'div', 'div'), posting(prefix + 'stk', 'stk'), posting(prefix + 'buy', 'buy', { p: 100, n: '' })];
  const here = connected(side('here')), there = { tx: side('away').reverse() }, h = device(here, there);
  const ask = await h.run();
  assert.equal(ask.state, 'ask'); assert.ok(ask.events.same); assert.equal(ask.events.here, 2);
  assert.deepEqual(h.data, here); assert.equal(h.P.writes, 0);
  assert.equal((await h.run('eventsOne', ask.review)).state, 'ok');
  assert.equal(h.P.writes, 1);
  assert.deepEqual(h.data.tx.map(t => t.t).sort(), ['buy', 'buy', 'div', 'stk']);
  assert.equal(h.data.tx.filter(t => t.t === 'div').reduce((v, t) => v + t.p * t.q, 0), 20);
});
test('不同的配股、不同備註或費稅只可明選都保留。相同買賣不另跳股利確認', async () => {
  for (const change of [{ p: 3 }, { q: 9 }, { n: '另外一筆' }, { fee: 1 }, { tax: 2 }]) {
    const here = connected([posting('here', 'div')]), there = { tx: [posting('away', 'div', change)] };
    const h = device(here, there), ask = await h.run();
    assert.equal(ask.events.same, false);
    assert.equal((await h.run('eventsOne', ask.review)).state, 'ask');
    assert.equal(h.P.writes, 0);
    assert.equal((await h.run('eventsAll', ask.review)).state, 'ok');
    assert.equal(h.data.tx.length, 2);
  }
  for (const t of ['buy', 'sell']) {
    const h = device(connected([posting('here', t, { p: 130 })]), { tx: [posting('away', t, { p: 130 })] });
    assert.equal((await h.run()).state, 'ok'); assert.equal(h.data.tx.length, 2);
  }
});
test('不重複的事件、已刪除的紀錄與相同編號正常同步', async () => {
  for (const other of [posting('away', 'div'), posting('away', 'stk', { id: '2331' }), posting('away', 'stk', { d: '2026-01-07' }),
    posting('here', 'stk'), posting('away', 'stk', { x: 1, u: Date.now() })]) {
    const h = device(connected([posting('here', 'stk')]), { tx: [other] });
    assert.equal((await h.run()).state, 'ok');
  }
});
test('確認前雲端修正分割或寫入衝突，不能套用上次的選擇', async () => {
  for (const conflict of [false, true]) {
    const here = connected([posting('here', 'split')]), there = { tx: [posting('away', 'split')] };
    const h = device(here, there), ask = await h.run();
    assert.ok(ask.events.same);
    if (conflict) h.P.write = async () => { there.tx[0].q = 3; throw Object.assign(new Error('別台更新'), { conflict: true }); };
    else there.tx[0].q = 3;
    const again = await h.run(conflict ? 'eventsAll' : 'eventsOne', ask.review);
    assert.equal(again.state, 'ask'); assert.ok(again.changed); assert.equal(again.events.same, false);
    assert.deepEqual(h.data, here); assert.equal(h.P.writes, 0);
  }
});
test('首次合併兩邊的內容改了，重新詢問。上傳途中更正的買入也不被原先的去重選擇刪除', async () => {
  const a = posting('here', 'buy', { q: 10, p: 100, n: '' }), b = { ...a, i: 'away' };
  const h = device({ tx: [a], al: [alert(101)] }, { tx: [b] });
  const ask = await h.run();
  assert.equal(ask.twin, 1);
  h.data.tx[0].q = 11;
  assert.equal((await h.run('both', ask.review)).state, 'ask'); assert.equal(h.P.writes, 0);
  h.data.tx[0].q = 10;
  h.P.write = async () => { h.data.tx[0].q = 11; };
  await assert.rejects(h.run('both', ask.review), /原本相同的紀錄有變動/);
  assert.equal(h.data.tx[0].q, 11); assert.equal(h.data.sync, undefined);
});
test('上傳途中才在本機補記同一筆股利，不會在寫回時算兩次', async () => {
  const h = device({ ...connected([]), al: [alert(101)] }, { tx: [posting('away', 'div')] });
  h.P.write = async () => { h.data.tx.push(posting('here', 'div')); };
  await assert.rejects(h.run(), /新增了可能重複的股利/);
  assert.deepEqual(h.data.tx.map(t => t.i), ['here']);
  assert.equal((await h.run()).state, 'ask');
});

test('自選清單不能略過不認得的代號後繼續還原，也不能把空值當股票', () => {
  for (const bad of ['錯字', '', 'a/b', null, false, ['2330'], {}]) {
    const mixed = ['2330', bad, '0050'];
    for (const data of [{ wl: mixed }, { wls: watch(group('長期', ['NVDA']), group('短期', mixed)) }]) {
      assert.ok(backup(data).incomplete, JSON.stringify(data));
    }
  }
  for (const bad of [{ wl: '2330' }, { wls: {} }, { wls: watch(null) }, { wls: watch(group('原組', '2330')) }]) assert.ok(backup(bad).incomplete);
});

test('提醒中夾入不認得的條件、錯誤代號或非金額時，不能讓剩下的項目蓋掉原提醒', () => {
  for (const change of [{ id: ' ' }, { id: ['2330'] }, { op: 'unknown' }, { op: ['up'] }, { p: 0 }, { p: true }, { p: [123] }]) {
    const data = { al: [alert(101), { ...alert(102), ...change }] };
    assert.ok(backup(data).incomplete, JSON.stringify(change));
  }
  assert.ok(backup({ al: {} }).incomplete);
});

test('自選或提醒只讀到一部分時，雲端和本機任一端有問題都先不寫', async () => {
  const good = { wls: watch(group('我的', ['2330'])), al: [alert(100)] };
  for (const bad of [{ wls: watch(group('舊的', ['0050', '?'])) }, { al: [alert(101), alert(0)] }]) {
    for (const [here, there] of [[bad, good], [good, bad]]) {
      const h = device(here, there);
      await assert.rejects(h.run('all'), /暫停同步/);
      assert.equal(h.P.writes, 0); assert.deepEqual(h.data, here);
    }
  }
});

test('舊自選的純數字、重複代號、空群組及字串提醒價格仍可讀，已有新群組時以新清單為準', () => {
  const old = backup({ wl: [2330, '2330', '0050', 'NVDA'], al: [alert('123.5')] });
  assert.ok(!old.incomplete);
  assert.deepEqual(old.data.wls.g[0].ids, ['2330', '0050', 'NVDA']);
  assert.deepEqual(old.data.al, [alert(123.5)]);
  const wls = watch(group('尚未加入', []), group('海外', ['AAPL', 'BRK.B', '^TWII']));
  const current = backup({ wls, wl: ['?'], al: [] });
  assert.ok(!current.incomplete);
  assert.deepEqual(current.data.wls, wls);
  assert.ok(!backup({ wl: [] }).incomplete);
});
