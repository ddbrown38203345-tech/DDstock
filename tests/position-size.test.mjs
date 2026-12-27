// 人工價位，按買進付款和停損入帳的差額驗算，不用正式的費稅函式推導答案。
import test from 'node:test';
import assert from 'node:assert/strict';
import { positionSize } from '../web/core/risk.js';
import { run, buyExposure } from '../web/core/paper.js';

const order = { capital: 10000, entry: 100, stop: 95 };
test('用足一萬元的 1% 風險額度，11 股賠 98 元，12 股就要賠 103 元', () => {
  const r = positionSize(order);
  assert.equal(r.shares, 11);
  assert.equal(r.loss, 55 + 20 + 20 + 3);
  assert.equal(r.amount, 1100);
  assert.equal(r.lossPct, 0.98);
  assert.equal(positionSize({ ...order, capital: 10299 }).shares, 11);
  assert.equal(positionSize({ ...order, capital: 10300 }).shares, 12);
});

test('零股按一筆買、一筆賣收最低費，買不起一股就不收費', () => {
  const r = positionSize({ ...order, capital: 4499 });
  assert.deepEqual([r.shares, r.odd, r.lots, r.amount, r.loss, r.lossPct], [0, 0, 0, 0, 0, 0]);
  assert.equal(positionSize({ ...order, capital: 4500 }).shares, 1);
  assert.equal(positionSize({ ...order, fees: { min: 0 } }).shares, 18);
  assert.equal(positionSize({ ...order, fees: { min: 50 } }).shares, 0);
});

test('ETF 的賣出稅按代號和交易日套用，費用每筆分開捨去', () => {
  for (const [id, d, tax] of [['2330', '2026-12-31', 57], ['0050', '2026-12-31', 19], ['00679B', '2026-12-31', 0], ['00980D', '2026-12-31', 19], ['00980D', '2027-01-04', 0]]) {
    const r = positionSize({ ...order, id, d, capital: 200000, maxPct: 10 });
    assert.equal(r.shares, 200);
    assert.equal(r.loss, 1000 + 28 + 27 + tax, id + ' ' + d);
  }
});

test('折扣、最低手續費和美股費率各自套用，分幣剛好在上限時不漏買', () => {
  const tw = positionSize({ ...order, capital: 200000, maxPct: 10, fees: { off: 0.6, min: 17 } });
  assert.equal(tw.loss, 1000 + 17 + 17 + 57);
  const us = positionSize({ ...order, id: 'AAPL', fees: { us: 0.12, min: 100 } });
  assert.equal(us.shares, 19);
  assert.equal(us.loss, 95 + 2.28 + 2.17);
  assert.equal(positionSize({ ...order, id: 'AAPL', fees: { us: 0 } }).shares, 20);
  const cents = positionSize({ entry: 9.71, stop: 9.7, capital: 100, riskPct: 0.01, id: 'AAPL' });
  assert.equal(cents.shares, 1); assert.equal(cents.loss, 0.01);
});

test('單檔及大盤上限按市值，資金很大仍能精確找出最後一股', () => {
  const x = { ...order, capital: 1e11, fees: { rate: 0, min: 0 }, id: '00679B' };
  const r = positionSize(x);
  assert.equal(r.shares, 200000000); assert.equal(r.loss, 1e9);
  assert.equal(positionSize({ ...x, maxPct: 5 }).shares, 50000000);
  const full = positionSize({ ...x, exposureMax: 10, invested: 1e10 });
  assert.equal(full.shares, 0); assert.equal(full.loss, 0); assert.match(full.limit, /大盤/);
});

// 逐股試買，價格以分、費率以百萬分之一表示，與正式的搜尋法分開。
test('用整數逐股試買，交叉核對折扣、最低費、ETF 稅及三種上限', () => {
  for (const [id, tax] of [['2330', 3], ['0050', 1], ['00679B', 0]]) {
    for (const [off, rate] of [[1, 1425], [0.6, 855]]) for (const min of [0, 1, 20, 100]) {
      for (const capital of [2300, 10000, 50399, 275000]) for (const stop of [9480, 9990]) {
        const input = { id, fees: { off, min }, capital, entry: 100, stop: stop / 100, exposureMax: 30, invested: 777 };
        const fee = v => Math.max(min, Math.floor(v * rate / 1e8)) * 100;
        let shares = 0, loss = 0;
        for (let q = 1; ; q++) {
          const b = q * 10000, s = q * stop;
          const paid = b + fee(b), received = s - fee(s) - Math.floor(s * tax / 100000) * 100;
          if (paid - received > capital || b > capital * 20 || b + 77700 > capital * 30) break;
          shares = q; loss = (paid - received) / 100;
        }
        const r = positionSize(input);
        assert.deepEqual([r.shares, r.loss, r.lots * 1000 + r.odd], [shares, loss, shares], JSON.stringify(input));
      }
    }
  }
});

test('模擬開盤部分成交，最低手續費與比例費取較高者，不會重複扣款', () => {
  const bars = [['2026-12-23', 99, 100, 98, 99, 1000], ['2026-12-24', 100, 101, 99, 100, 1000]], k = { bars, factor: [1, 1] };
  for (const [cash, want, filled] of [[120, 2, 1], [10020, 101, 100], [10019, 101, 99], [100142, 1001, 1000]]) {
    const r = run([{ i: 'a001', t: 'buy', id: '2330', d: bars[0][0], q: want, p: 99, s: 95 }], { 2330: k }, k, { cash });
    assert.equal(r.fills[0]?.q, filled);
    assert.equal(r.money, cash - filled * 100 - Math.max(20, Math.floor(filled * 100 * 1425 / 1e6)));
  }
});

test('現金或市值上限剛好夠買的分幣價格，不因浮點誤差少一股', () => {
  const r = positionSize({ id: 'AAPL', capital: 147.9, entry: 1.02, stop: 1.01 });
  assert.equal(r.shares, 29);
  assert.equal(r.amount, 29.58);
  const bars = [['2026-12-23', 1, 1.01, 0.99, 1, 1000], ['2026-12-24', 1.01, 1.02, 1, 1.01, 1000]], k = { bars, factor: [1, 1] };
  const paper = run([{ i: 'a002', t: 'buy', id: '2330', d: bars[0][0], q: 6, p: 1, s: 0.95 }], { 2330: k }, k, { cash: 26.06 });
  assert.equal(paper.fills[0].q, 6);
  assert.equal(paper.money, 0);
});

test('明填比例費率的舊試算保留原假設，指定帳本費用時以帳本為準', () => {
  const rates = { ...order, fee: 0, tax: 0 };
  assert.equal(positionSize(rates).shares, 20);
  assert.equal(positionSize({ ...rates, fees: { min: 20 } }).shares, 11);
  assert.equal(positionSize({ ...rates, id: '2330' }).shares, 11);
});

test('加碼前先扣掉帳上同檔市值，大盤上限另扣全部持股', () => {
  const trade = { ...order, riskPct: 3, maxPct: 20, exposureMax: 30, invested: 1800 };
  assert.equal(positionSize({ ...trade, investedHere: 1800 }).shares, 2);
  assert.equal(positionSize({ ...trade, investedHere: 0 }).shares, 12);
  assert.equal(positionSize({ ...trade, investedHere: 1901, invested: 1901 }).shares, 0);
  assert.equal(positionSize({ ...trade, investedHere: 800, invested: 2900 }).shares, 1);
  assert.equal(positionSize({ ...trade, investedHere: 3000, invested: 3000 }).shares, 0);
});

test('模擬買進同檔在途 20 萬已用完單檔額度，換股只能再用大盤剩下的 10 萬', () => {
  const d = '2026-12-24', k = { bars: [[d, 100, 100, 100, 100, 10000]], factor: [1] };
  const pending = { i: 'p001', id: '2330', d, t: 'buy', q: 2000, p: 100, s: 99 };
  const r = run([pending, { ...pending, i: 'p002', x: 1 }], { 2330: k }, k, { cash: 1e6 });
  const size = id => positionSize({ id, capital: r.total, entry: 100, stop: 99, maxPct: 20, exposureMax: 30, ...buyExposure(r, id) });
  assert.deepEqual(buyExposure(r, '2330'), { invested: 200000, investedHere: 200000 });
  assert.equal(size('2330').shares, 0);
  assert.equal(size('0050').shares, 1000);
  assert.deepEqual(buyExposure(null, '2330'), { invested: 0, investedHere: 0 });
});

test('模擬單檔水位合併已持有和待買，待賣和調停損不會預先釋放額度', () => {
  const pending = { id: '0050', t: 'buy', q: 500, p: 100 };
  const r = { pos: [{ id: '0050', v: 120000 }, { id: '2330', v: 30000 }], wait: [pending,
    { ...pending, id: '2317', q: 200 }, { ...pending, t: 'sell' }, { ...pending, t: 'stop' }] };
  const own = buyExposure(r, '0050');
  assert.deepEqual(own, { invested: 220000, investedHere: 170000 });
  const trade = { capital: 1e6, entry: 100, stop: 99, maxPct: 20, exposureMax: 30 };
  assert.equal(positionSize({ ...trade, id: '0050', ...own }).shares, 300);
  assert.equal(positionSize({ ...trade, id: '2330', ...buyExposure(r, '2330') }).shares, 800);
  // 模擬帳戶限台股。美股風控入口先把台幣現金和市值除以同一匯率，核心按美元試算。
  const fx = 32;
  assert.equal(positionSize({ ...trade, id: 'AAPL', capital: 320000 / fx, invested: 60800 / fx, investedHere: 60800 / fx }).shares, 1);
});
