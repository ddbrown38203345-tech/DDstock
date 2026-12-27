import test from 'node:test';
import assert from 'node:assert/strict';
import { book, dayGain, feeOf, live, value, withCuts } from '../web/core/ledger.js';
import { versus } from '../web/core/perf.js';
import { onTick } from '../web/core/risk.js';
import { quote } from '../web/core/live.js';

// 只用人工金額。交易日、順序和費稅都明列，避免再拿帳本的答案驗算帳本。
const dates = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'];
const row = (i, day, t, q, p, fee = 0, tax = 0, id = '2330') => ({ i, d: dates[day], t, q, p, fee, tax, id });
const line = (prices, sp = []) => ({ bars: prices.map((p, i) => [dates[i], p, p, p, p]), factor: prices.map(() => 1), sp });
const base = line([100, 105, 110, 95]), buy = row('a', 0, 'buy', 10, 100, 20), bad = row('b', 1, 'sell', 20, 110, 20, 6);
const near = (v, want) => assert.ok(Math.abs(v - want) < 1e-7, `${v} ≠ ${want}`);

test('超賣保留原始紀錄和警告，整筆不認列，績效、費稅和 0050 比較都與未輸入這筆相同', () => {
  const tx = [bad, buy], original = structuredClone(tx), b = book(tx);
  assert.deepEqual(b.bad, [{ i: 'b', d: dates[1], id: '2330', q: 20, have: 10 }]);
  assert.deepEqual(b.closed, []);
  assert.equal(b.hold[0].shares, 10);
  assert.equal(b.hold[0].amt, 1020);
  assert.equal(b.hold[0].real, 0);
  assert.deepEqual(book(tx, dates[0]).bad, []);
  assert.deepEqual(dayGain(tx, { 2330: { pv: 100, c: 108, asOf: dates[1] } }, dates[1]), { 2330: 80 });
  // 台股那檔的報價還停在前一天：今天的漲跌還不知道，不拿昨天的來算。美股本來就和台股不同天，照自己最近一天算
  assert.deepEqual(dayGain(tx, { 2330: { pv: 100, c: 108, asOf: dates[1] } }, dates[2]), {});
  assert.deepEqual(dayGain(tx.map(t => ({ ...t, id: 'NVDA' })), { NVDA: { pv: 100, c: 108, asOf: dates[1] } }, dates[2]), { NVDA: 80 });
  const K = { 2330: line([100, 108, 95, 110]) }, actual = versus(tx, K, base);
  assert.deepEqual(actual, versus([buy], K, base));
  assert.equal(actual.cost, 20);
  assert.equal(actual.gain, 57); // 1,100 − 20 − 3 − 1,020
  assert.deepEqual(tx, original);
  assert.deepEqual(live(tx), [buy, bad]);
});

test('逐日期和同日輸入順序驗庫存，前面的超賣不抵消後面的合法賣出', () => {
  const sale = row('c', 1, 'sell', 4, 107, 20, 1), extra = row('d', 1, 'buy', 15, 105, 20);
  const later = row('e', 2, 'sell', 21, 115, 20, 7), deleted = { ...extra, i: '0', x: 1 };
  const tx = [later, extra, sale, bad, deleted, buy], today = book(tx, dates[1]);
  assert.deepEqual(today.bad.map(b => [b.i, b.have]), [['b', 10]]);
  assert.equal(today.hold[0].shares, 21);
  assert.equal(today.closed[0].pnl, -1); // 428 − 20 − 1 − 408
  assert.equal(book(tx).hold.length, 0);
  assert.deepEqual(dayGain(tx, { 2330: { pv: 100, c: 108 } }, dates[1]), { 2330: 121 }); // 80 − 4 ＋ 45
  const K = { 2330: line([100, 108, 115, 112]) };
  assert.deepEqual(versus(tx, K, base), versus([buy, sale, extra, later], K, base));
  const outOfOrder = [row('z', 1, 'buy', 20, 100), bad];
  assert.equal(book(outOfOrder).bad[0].have, 0);
  assert.deepEqual(dayGain(outOfOrder, { 2330: { pv: 100, c: 108 } }, dates[1]), { 2330: 160 });
});

test('超賣發生在分割前不能借用未來股數，分割當日可售新股數，已還原 K 線不重複換算', () => {
  const cut = row('c', 2, 'split', 4, 0), sale = row('d', 2, 'sell', 30, 27, 20, 2);
  const tx = [sale, cut, bad, buy], K = { 2330: line([25, 25, 28, 29], [[dates[2], 0.25]]) };
  const b = book(tx);
  assert.deepEqual(b.bad.map(x => [x.i, x.have]), [['b', 10]]);
  assert.equal(b.hold[0].shares, 10);
  assert.equal(b.closed[0].pnl, 23); // 810 − 22 − 765
  assert.equal(dayGain(tx, { 2330: { pv: 25, c: 28 } }, dates[2])[2330], 90);
  const r = versus(tx, K, base);
  near(r.days[0][1], -43);
  near(r.gain, 38); // 23 ＋ 290 − 20 − 255
  assert.deepEqual(r, versus([buy, cut, sale], K, base));
  assert.deepEqual(r, versus(withCuts([buy, bad, sale], [cut]), K, base));
  assert.deepEqual(r, versus([buy, bad, sale], K, base));
});

test('手填減資、配股與當天賣出按整股算，K 線缺少分割欄也照帳本股數', () => {
  const cut = row('b', 1, 'split', 0.35, 0), stock = row('c', 1, 'stk', 2, 0);
  const over = row('d', 1, 'sell', 6, 230, 20, 4), sale = row('e', 1, 'sell', 5, 220, 20, 3);
  const tx = [sale, over, stock, cut, buy];
  assert.equal(book(tx).bad[0].have, 5);
  assert.equal(book(tx).closed[0].pnl, 57);
  assert.equal(dayGain(tx, { 2330: { pv: 200, c: 210 } }, dates[1])[2330], 100);
  for (const K of [{}, { 2330: line([100, 210, 215, 220]) }, { 2330: line([100 / 0.35, 210, 215, 220], [[dates[1], 1 / 0.35]]) }]) {
    const r = versus(tx, K, base);
    near(r.gain, 57);
    assert.equal(r.rows[0].open, false);
    assert.equal(r.cost, 43);
  }
});

test('連續分割之間只可賣當時持股，已按新股數輸入或選過不用補記就不再換算', () => {
  const K = { 2330: line([25, 25, 25, 25], [[dates[1], 0.5], [dates[3], 0.5]]) };
  const cuts = [row('s', 1, 'split', 2, 0), row('t', 3, 'split', 2, 0)];
  const over = row('c', 2, 'sell', 21, 50, 20, 3), half = row('d', 2, 'sell', 10, 50, 20, 1);
  const tx = [buy, over, half], b = book([...tx, ...cuts]);
  assert.equal(b.bad[0].have, 20);
  assert.equal(b.hold[0].shares, 20);
  const r = versus(tx, K, base);
  assert.deepEqual(r, versus([buy, half, ...cuts], K, base));
  near(r.gain, -62); // 兩筆成交與最後估賣各 20 元費用，實賣和估賣各 1 元交易稅
  const adjusted = row('a', 0, 'buy', 40, 25, 20);
  near(versus([adjusted], K, base).gain, -43);
  near(versus([buy], K, base, { cuts: [] }).gain, -790); // 已選不用補記，仍為 10 股
});

test('00980D 未實現損益按報價日或大盤資料日套用既有稅率，跨年不提前免稅', () => {
  const held = book([row('a', 0, 'buy', 1000, 100, 0, 0, '00980D')]).hold;
  const gain = (asOf, date) => value(held, { '00980D': { c: 100, asOf: date } }, { fees: { min: 0, rate: 0 }, asOf })[0].pnl;
  assert.equal(gain('2026-12-31'), -100);
  assert.equal(gain('2027-01-01'), 0);
  assert.equal(gain('2027-01-01', '2026-12-31'), -100);
  const q = { symbol: '00980D', closePrice: 100, lastUpdated: Date.parse('2026-12-31T16:01:00Z') };
  assert.equal(gain(quote({ ...q, date: '2026-12-31' }).day), -100);
  assert.equal(gain(quote(q).day), 0); // 台灣時間已跨年
});

test('美股費率按整數美分四捨五入，半美分前後不跨界', () => {
  for (const t of ['buy', 'sell']) {
    const cost = (q, p, us) => feeOf({ id: 'AAPL', t, q, p }, { us }).fee;
    assert.equal(cost(1, 90, 0.35), 0.32);
    assert.equal(cost(1.5, 60, 0.35), 0.32);
    assert.equal(cost(1, 89.999999, 0.35), 0.31);
    assert.equal(cost(1, 90.000001, 0.35), 0.32);
    assert.equal(cost(1, 90, 0.3499999999999999), 0.31);
    assert.equal(cost(1e-7, 900000000, 0.35), 0.32);
    assert.equal(cost(1, 90, 0), 0);
  }
});

test('正好半檔一律往上，邊界前後依台股與 ETF 各自的升降單位', () => {
  for (const [p, lo, hi, etf] of [[1.005, 1, 1.01], [9.995, 9.99, 10], [10.025, 10, 10.05], [49.975, 49.95, 50], [50.05, 50, 50.1], [50.25, 50.2, 50.3], [100.25, 100, 100.5], [500.5, 500, 501], [1002.5, 1000, 1005], [49.995, 49.99, 50, true], [50.025, 50, 50.05, true]]) {
    assert.equal(onTick(p, etf), hi);
    assert.equal(onTick(p - 1e-8, etf), lo);
    assert.equal(onTick(p + 1e-8, etf), hi);
  }
});

test('一股 0050 帳本按最低費，基準可買小數股、按比例計費，保留原設計', () => {
  const K = line([100, 100]), r = versus([row('a', 0, 'buy', 1, 100, 20, 0, '0050')], { '0050': K }, K);
  assert.equal(r.gain, -40);
  near(r.gain0, 120 * (1 - 0.001425 - 0.001) / (1 + 0.001425) - 120);
});

test('另一頁賣出配到的股票後，復原整批股利不能讓成交消失或讓停損復活', async () => {
  await import('./dom.mjs');
  const { mine } = await import('../web/book.js'), { store } = await import('../web/util.js');
  const { missing, saleConflict } = await import('../web/core/ledger.js');
  const initial = () => {
    store.del('tx'); store.del('memo');
    mine.put(buy); mine.setMemo(buy.id, { stop: 90 });
    const extra = missing(mine.tx(), { 2330: [[dates[1], 1, 0.1]] }, dates[3]);
    assert.deepEqual(extra.map(t => [t.t, t.q]), [['div', 10], ['stk', 1]]);
    return mine.addBatch(extra);
  };
  const added = initial(), sale = row('sale', 2, 'sell', 11, 110);
  assert.equal(saleConflict(mine.tx(), sale), null);
  mine.put(sale); // 另一頁把 10 股加上剛補的 1 股全賣出
  const before = mine.tx(), plan = mine.memo(buy.id);
  assert.equal(plan.stop, null);
  assert.match(mine.undoBatch(added), /賣出.*超過/);
  assert.deepEqual(mine.tx(), before);
  assert.deepEqual(mine.memo(buy.id), plan);
  assert.equal(mine.calc().closed.length, 1);
  assert.deepEqual(mine.calc().bad, []);

  // 只賣 10 股時可以整批復原。另一檔原有超賣也不妨礙復原。
  const safe = initial();
  mine.put({ ...sale, q: 10 });
  mine.put({ ...sale, i: 'other', id: '2317' });
  assert.equal(mine.undoBatch(safe), '');
  assert.deepEqual(mine.calc().bad.map(b => b.id), ['2317']);
  assert.equal(mine.calc().closed[0].q, 10);
  assert.deepEqual(mine.calc().divs, []);
  assert.equal(mine.calc().hold.length, 0);

  // 舊備份已含超賣時，也不能再把可賣股數從 11 降到 10。
  const previous = initial();
  mine.put({ ...sale, q: 12 });
  assert.match(mine.undoBatch(previous), /賣出.*超過/);
  assert.equal(mine.calc().bad[0].have, 11);
  store.del('tx'); store.del('memo');
});

async function localLedger(t) {
  await import('./dom.mjs');
  const { mine } = await import('../web/book.js'), { store } = await import('../web/util.js');
  const original = store.raw, clear = () => { for (const k of store.keys()) store.del(k); };
  clear();
  t.after(() => { store.raw = original; clear(); });
  return { mine, store, original };
}

test('上限計入刪除記號，交易和分割、整批貼上和補股利都必須全部放得下', async t => {
  const { mine, store } = await localLedger(t);
  const { readBackup } = await import('../web/core/backup.js'), { encode } = await import('../web/core/merge.js');
  const first = { ...buy, i: 'buy1', n: '', u: Date.now() };
  const tx = [first, ...Array.from({ length: 4998 }, (_, i) => ({ ...first, i: 'gone' + i, x: 1 }))];
  const sale = row('sell1', 3, 'sell', 10, 110), split = row('cut1', 1, 'split', 2, 0);
  const pair = [row('div1', 2, 'div', 10, 2), row('stk1', 2, 'stk', 1, 0)];
  store.raw('tx', tx); mine.setMemo(first.id, { stop: 90 });
  const times = store.get('tm'), plan = mine.memo(first.id);
  assert.match(mine.addIssue(2), /5000.*已刪除.*新增 2 筆/);
  assert.equal(mine.addBatch(pair), null);
  assert.equal(mine.add([first, first]), false);
  assert.equal(mine.put(sale, [split]), false);
  assert.deepEqual(mine.tx(), tx);
  assert.deepEqual(store.get('tm'), times);
  assert.deepEqual(mine.memo(first.id), plan);
  assert.equal(mine.addIssue(1), '');
  const added = mine.addBatch(pair.slice(0, 1));
  assert.equal(mine.tx().length, 5000);
  assert.equal(mine.undoBatch(added), '');
  assert.equal(live(mine.tx()).length, 1);
  assert.equal(mine.put(sale), false);
  assert.equal(mine.put({ ...buy, i: 'buy2' }), false);
  assert.equal(mine.put({ ...first, q: 20 }, [split]), false);
  assert.equal(mine.tx()[0].q, 10);
  assert.equal(mine.put({ ...first, q: 20 }), true);
  const valid = readBackup(encode({ data: { tx: mine.tx() } }));
  assert.equal(valid.ok, true);
  assert.equal(valid.data.tx.length, 5000);
  assert.equal(valid.data.tx[0].q, 20);
  // 已超限的舊帳本也不能用截斷的方式修改。
  store.raw('tx', [...mine.tx(), { ...first, i: 'extra' }]);
  assert.equal(mine.put({ ...first, q: 30 }), true);
  assert.equal(mine.tx().length, 5001);
  assert.equal(mine.tx().at(-1).i, 'extra');
  assert.equal(mine.add([first]), false);
});

test('同步重排交易欄位後仍可復原補記，內容變更時整批保留', async t => {
  const { mine, store } = await localLedger(t);
  const { syncOnce } = await import('../web/core/sync.js'), { encode } = await import('../web/core/merge.js');
  const first = { ...buy, i: 'buy1', n: '', u: 1 }, other = { ...first, i: 'buy2', id: '2317' };
  store.raw('tx', [first]); store.raw('sync', { uid: 'test', at: 1, base: {} });
  const pair = [row('div1', 2, 'div', 10, 2), row('stk1', 2, 'stk', 1, 0)];
  const added = mine.addBatch(pair);
  const text = encode({ data: { tx: [first, other] }, t: { tx: 1 } });
  const P = { read: async () => ({ text, rev: '1' }), write: async () => {} };
  const result = await syncOnce({ store, P, uid: 'test' });
  assert.equal(result.state, 'ok');
  assert.deepEqual(mine.tx().find(r => r.i === added[0].i), added[0]);
  assert.equal(mine.undoBatch(added), '');
  assert.deepEqual(live(mine.tx()), [first, other]);
  const next = mine.addBatch(pair);
  assert.equal(mine.put({ ...next[0], p: 3 }), true);
  const before = mine.tx();
  assert.match(mine.undoBatch(next), /已有變動/);
  assert.deepEqual(mine.tx(), before);
});

test('舊持股轉入任一步無法儲存，保留原件和既有計畫，重試只轉入一次', async t => {
  const { mine, store, original } = await localLedger(t);
  const old = [{ id: '2330', shares: 10, cost: 100, stop: 90 }, { id: '2317', shares: 20, cost: 75 }];
  for (const failed of ['tx', 'memo']) {
    const memo = { 2330: { why: '保留', u: 1 } }, times = { memo: 1, set: 2 };
    store.del('tx'); store.raw('pos', old); store.raw('memo', memo); store.raw('tm', times);
    store.raw = function (k, v) { return k !== failed && original.call(this, k, v); };
    assert.deepEqual(mine.tx(), []);
    assert.match(mine.addIssue(0), /原始資料已保留/);
    assert.equal(mine.put(buy), false);
    assert.equal(mine.add([buy]), false);
    assert.deepEqual(store.get('pos'), old);
    assert.deepEqual(store.get('memo'), memo);
    assert.deepEqual(store.get('tm'), times);
    assert.equal(store.get('tx', null), null);
    store.raw = original;
    const tx = mine.tx();
    assert.deepEqual(tx.map(r => [r.id, r.q, r.p]), [['2330', 10, 100], ['2317', 20, 75]]);
    assert.equal(mine.memo('2330').stop, 90);
    assert.equal(mine.memo('2330').why, '保留');
    assert.equal(store.get('pos', null), null);
    assert.deepEqual(mine.tx(), tx);
  }
});

test('最近刪除只復原畫面上的版本，不能把另一頁已改過再刪的交易帶回來', async t => {
  const { mine, store, original } = await localLedger(t);
  const sale = { ...row('sell1', 3, 'sell', 4, 110), n: '', x: 1, u: 1 };
  store.raw('tx', [buy, sale]);
  const shown = mine.tx()[1];
  assert.equal(mine.back(shown.i, shown), true);
  assert.equal(mine.back(shown.i, shown), false);
  assert.equal(mine.put({ ...mine.tx()[1], q: 8 }), true);
  assert.equal(mine.drop(sale.i), true);
  const latest = mine.tx()[1];
  assert.equal(mine.back(shown.i, shown), false);
  assert.equal(mine.back(shown.i, { ...latest, u: latest.u - 1 }), false);
  assert.deepEqual(mine.tx()[1], latest);
  assert.equal(mine.calc().hold[0].shares, 10);
  store.raw = function (k, v) { return k !== 'tx' && original.call(this, k, v); };
  assert.equal(mine.back(latest.i, latest), false);
  assert.deepEqual(mine.tx()[1], latest);
  store.raw = original;
  assert.equal(mine.back(latest.i, Object.fromEntries(Object.entries(latest).reverse())), true);
  assert.equal(mine.calc().hold[0].shares, 2);
});

test('先刪舊賣單、再賣完，不能復原舊單排擠後面的賣出，也不能直接刪除原買進', async t => {
  const { mine, store } = await localLedger(t);
  const entry = row('buy1', 0, 'buy', 10, 100), old = row('sell1', 1, 'sell', 8, 110), later = row('sell2', 2, 'sell', 10, 120);
  store.raw('tx', [entry, old]);
  assert.ok(mine.drop(old.i));
  const gone = mine.tx()[1];
  assert.ok(mine.put(later));
  const before = mine.tx();
  assert.equal(mine.calc().closed[0].pnl, 200);
  assert.match(mine.changeDeleted(old.i, false, gone), /復原.*2330.*2026-12-03.*超過/);
  assert.equal(mine.back(old.i, gone), false);
  assert.equal(mine.drop(entry.i), false);
  assert.deepEqual(mine.tx(), before);
  assert.equal(mine.calc().closed[0].pnl, 200);
  assert.ok(mine.drop(later.i)); assert.ok(mine.back(old.i, gone));
  assert.equal(mine.calc().closed[0].pnl, 80);
});
test('買進和失去依據的自動分割一起刪除，不可部分寫入，原來的其他超賣不妨礙更正', async t => {
  const { mine, store, original } = await localLedger(t);
  const entry = row('buy1', 0, 'buy', 10, 100), split = { ...row('split1', 1, 'split', 2, 0), n: '自動補記' };
  const wrong = row('warn1', 1, 'sell', 1, 200, 0, 0, '2454');
  store.raw('tx', [entry, split, wrong, row('sale1', 2, 'sell', 15, 100)]);
  assert.equal(mine.drop(entry.i), false);
  assert.equal(mine.drop(split.i), false);
  assert.ok(mine.drop('sale1'));
  const before = mine.tx();
  store.raw = function (k, v) { return k !== 'tx' && original.call(this, k, v); };
  assert.equal(mine.drop(entry.i), false);
  assert.deepEqual(mine.tx(), before);
  store.raw = original;
  assert.ok(mine.drop(entry.i));
  assert.deepEqual(mine.tx().filter(x => x.x).map(x => x.i), ['buy1', 'split1', 'sale1']);
  assert.deepEqual(mine.tx()[2], wrong);
});

test('補買或配股不能讓舊超賣排擠有效賣出，表單、整批貼上和補記都指出受影響的日期', async t => {
  const { mine, store } = await localLedger(t);
  const { saleConflict } = await import('../web/core/ledger.js');
  const original = [row('buy1', 0, 'buy', 10, 120), row('warn1', 2, 'sell', 11, 90), row('sale1', 3, 'sell', 10, 140)];
  const one = row('buy2', 1, 'buy', 1, 120), other = { ...one, id: '2317' };
  const cash = row('cash1', 1, 'div', 10, 2), stock = row('stock1', 1, 'stk', 1, 0);
  store.raw('tx', original);
  const plan = { 2330: { stop: 90, u: 1 } }; store.raw('memo', plan);
  for (const next of [one, stock]) {
    assert.deepEqual(saleConflict(original, next), { i: 'sale1', id: '2330', d: dates[3], q: 10, have: 0 });
    assert.equal(mine.put(next), false);
  }
  for (const list of [[other, one], [cash, stock]]) {
    assert.match(mine.tryAdd(list).error, /2330.*2026-12-04.*賣出.*整批未寫入/);
    assert.equal(mine.addBatch(list), null);
    assert.deepEqual(mine.tx(), original);
    assert.deepEqual(store.get('memo'), plan);
    assert.deepEqual(mine.calc().bad.map(x => x.i), ['warn1']);
    assert.deepEqual(mine.calc().closed.map(x => [x.i, x.pnl]), [['sale1', 200]]);
  }
  // 不牽涉庫存的補記可照常進行。兩筆買進要合併判斷，不能只測第一筆。
  assert.ok(mine.add([cash, other]));
  assert.ok(mine.add([one, { ...one, q: 10 }]));
  assert.deepEqual(mine.calc().bad, []);
  assert.deepEqual(mine.calc().closed.map(x => [x.i, x.pnl]), [['warn1', -330], ['sale1', 200]]);
  assert.equal(mine.calc().divs[0].a, 20);
});

test('補記股利後又撤銷、重補，最近刪除不能把同一次現金和配股再算一次', async t => {
  const { mine } = await localLedger(t);
  const { missing } = await import('../web/core/ledger.js');
  mine.put(buy);
  const pending = () => missing(mine.tx(), { 2330: [[dates[1], 2, 0.1]] }, dates[3]).map(x => ({ ...x, n: '自動補記' }));
  const added = mine.addBatch(pending());
  assert.equal(mine.undoBatch(added), '');
  const deleted = mine.tx().filter(x => x.x);
  assert.equal(deleted.length, 2);
  assert.ok(mine.add(pending()));
  const before = mine.tx();
  for (const x of deleted) assert.match(mine.changeDeleted(x.i, false, x), /2330.*2026-12-02.*相同.*沒有復原/);
  assert.deepEqual(mine.tx(), before);
  assert.equal(mine.calc().hold[0].shares, 11);
  assert.deepEqual(mine.calc().divs.map(x => x.a), [20]);
});

test('同檔兩次分割，已重補的那次不再復原，另一次可正常復原', async t => {
  const { mine, store } = await localLedger(t);
  const first = { ...row('split1', 1, 'split', 2, 0), n: '自動補記' };
  const second = { ...row('split2', 3, 'split', 3, 0), n: '自動補記' };
  store.raw('tx', [buy, first, second]);
  assert.equal(mine.drop(buy.i), true);
  const gone = mine.tx();
  assert.ok(gone.every(x => x.x));
  assert.ok(mine.back(buy.i, gone[0]));
  assert.ok(mine.add([{ ...first, n: '' }]));
  assert.match(mine.changeDeleted(first.i, false, gone[1]), /2330.*2026-12-02.*分割/);
  assert.ok(mine.back(second.i, gone[2]));
  assert.equal(mine.calc().hold[0].shares, 60);
});

test('正常手動分筆交易即使同日同額，也能刪除後復原', async t => {
  const { mine, store } = await localLedger(t);
  const rows = [row('buy1', 0, 'buy', 10, 100), row('sale1', 1, 'sell', 4, 120), row('cash1', 2, 'div', 6, 2)];
  for (const x of rows) {
    const tx = [buy, x, { ...x, i: x.i + 'b' }];
    store.raw('tx', tx);
    assert.ok(mine.drop(x.i));
    assert.ok(mine.back(x.i, mine.tx()[1]));
    assert.deepEqual(mine.calc(), book(tx));
  }
});

test('自動換算整數併股保留完整比例，合法賣出不會因為差一股被整筆排除', async () => {
  const { missing, saleConflict } = await import('../web/core/ledger.js');
  for (const m of [3, 4, 5, 6, 7, 9, 10]) {
    const entry = row('buy01', 0, 'buy', 1000 * m, 30), price = 30 * m;
    const K = { 2330: line([price, price, price + 1, price + 2], [[dates[1], m]]) };
    const sale = row('sell01', 2, 'sell', 1000, price + 1);
    const cuts = missing([entry], {}, dates[3], [], K);
    const before = withCuts([entry], cuts);
    assert.equal(book(before).hold[0].shares, 1000, m + ' 股併 1 股');
    assert.equal(saleConflict(before, sale), null);
    assert.equal(saleConflict(before, { ...sale, q: 1001 }).have, 1000);
    const b = book([...before, sale]);
    assert.deepEqual(b.bad, []);
    assert.deepEqual(b.hold, []);
    near(b.closed[0].pnl, 1000);
    near(versus([entry, sale], K, base).gain, 1000);
    const dividend = missing([entry], { 2330: [[dates[2], 2, 0]] }, dates[3], [], K);
    assert.equal(dividend.find(x => x.t === 'div').q, 1000);
    assert.equal(book(JSON.parse(JSON.stringify(before))).hold[0].shares, 1000);
  }
});

test('併股後不足一股的尾數仍捨去，舊帳本或手填的比例不推算成整數併股', async () => {
  const { missing } = await import('../web/core/ledger.js');
  const entry = row('buy01', 0, 'buy', 2999, 30);
  const K = { 2330: line([90, 90, 91, 92], [[dates[1], 3.0001]]) };
  const cuts = missing([entry], {}, dates[3], [], K);
  assert.equal(book(withCuts([entry], cuts)).hold[0].shares, 999);
  const manual = row('cut01', 1, 'split', 0.333333, 0);
  assert.equal(book([{ ...entry, q: 3000 }, manual]).hold[0].shares, 999);
  assert.deepEqual(missing([entry, manual], {}, dates[3], [], K), []);
});
