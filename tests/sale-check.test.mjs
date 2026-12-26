import test from 'node:test';
import assert from 'node:assert/strict';
import { saleConflict } from '../web/core/ledger.js';

const buy = { i: 'a', id: '2330', d: '2026-12-02', q: 10, p: 100, t: 'buy' };
const sell = { ...buy, i: 'b', d: '2026-12-04', q: 8, t: 'sell' };

test('補登賣出看當天的實際餘額。今天買的不能拿去填昨天的缺口', () => {
  const before = { ...sell, d: '2026-12-01' };
  assert.deepEqual(saleConflict([buy], before), { i: before.i, id: before.id, d: before.d, q: 8, have: 0 });
  assert.equal(saleConflict([buy], { ...sell, d: buy.d, q: 10 }), null);
  assert.equal(saleConflict([{ ...buy, x: 1 }], sell).have, 0);
});
test('補登或修改不能讓已存在的賣出超出庫存，允許逐筆修正舊錯誤', () => {
  const earlier = { ...sell, i: 'c', d: '2026-12-03', q: 3 };
  assert.equal(saleConflict([buy, sell], earlier).i, sell.i);
  assert.equal(saleConflict([buy, sell], { ...earlier, q: 2 }), null);
  assert.equal(saleConflict([buy, sell], { ...buy, q: 7 }).have, 7);
  assert.equal(saleConflict([buy, sell], { ...buy, id: '2331' }).have, 0);
  const bad = { ...sell, q: 11 };
  assert.equal(saleConflict([buy, bad], sell), null);
  assert.equal(saleConflict([buy, bad], { ...sell, id: '2331', i: 'c' }).id, '2331');
  assert.equal(saleConflict([buy, bad], { ...buy, q: 8 }).i, 'b');
  assert.equal(saleConflict([buy, bad], { ...buy, i: 'c', q: 1 }), null);
});
test('已記和會一起自動補記的分割，都按交易當天的股數核對', () => {
  const cut = { i: 's', t: 'split', id: '2330', d: '2026-12-03', q: 4 }, after = { ...sell, q: 40 };
  assert.equal(saleConflict([buy], after, [cut]), null);
  assert.equal(saleConflict([buy, cut], after), null);
  assert.equal(saleConflict([buy], { ...after, d: '2026-12-02' }, [cut]).have, 10);
  assert.equal(saleConflict([buy, cut, after], { ...cut, q: 3 }).have, 30);
});
