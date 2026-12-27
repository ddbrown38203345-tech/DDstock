import test from 'node:test';
import assert from 'node:assert/strict';
import { feeOf, book, value } from '../web/core/ledger.js';
import { positionSize, tick, onTick } from '../web/core/risk.js';
import { income, versus } from '../web/core/perf.js';
import { run } from '../web/core/paper.js';

// G2：測資都是編的。先獨立計算，再把輸入交給 App，不能拿 App 算出的費用、股數等當答案。
const seed = 20261227, count = 2048;
function samples(title, check) {
  test(`${title}（${count} 組）`, () => {
    let state = seed;
    const draw = limit => {
      state = (Math.imul(1664525, state) + 1013904223) >>> 0;
      return Math.floor(limit * state / 2 ** 32);
    };
    for (let i = 0; i < count; i++) {
      try { check(draw, i); } catch (e) {
        e.message = `種子 ${seed}，第 ${i + 1} 組：` + e.message;
        throw e;
      }
    }
  });
}

// 只有除不盡的成本、比率和累加的金額容許浮點誤差。整股、取整後的費用都要完全相等。
const near = (got, want, field) => assert.ok(Math.abs(got - want) < 1e-6, `${field}：${got} ≠ ${want}`);
const dates = [5, 6, 7, 8, 9, 12, 13, 14, 15, 16, 19, 20].map(d => '2026-01-' + String(d).padStart(2, '0'));
const stock = '2330', etf = '0050', bond = '00679B', us = 'AAPL';
const cents = price => Math.round(price * 100);

// 價格先轉成分，台股折數用整數百分比，美股費率用基點（萬分之一）。
function charges(id, price, qty, selling, discount = 100, bp = 0) {
  const amount = cents(price) * qty;
  if (id === us) return { fee: Math.round(amount * bp / 10000) / 100, tax: 0 };
  const fee = Math.max(20, Math.floor(amount * 1425 * discount / 1e10));
  const rate = id === bond ? 0 : id === etf || ['9105', '910322', '910861'].includes(id) ? 1 : 3;
  return { fee, tax: selling ? Math.floor(amount * rate / 100000) : 0 };
}

// 把每一筆買進的成本分開記。賣掉幾成，就從每一筆各拿走幾成，剩下的再加總。
// 另外用現金收支反推已實現損益。配股、分割只改股數，股利另列。
function ledger(rows) {
  const lots = [], rejected = [], sales = [];
  let shares = 0, dividends = 0, cash = 0;
  const basis = () => lots.reduce((sum, c) => sum + c, 0);
  for (const r of rows.filter(r => !r.x).sort((a, b) => a.d.localeCompare(b.d))) {
    const amount = cents(r.p) * r.q / 100, costs = r.fee + r.tax;
    switch (r.t) {
      case 'buy':
        lots.push(amount + costs);
        shares += r.q;
        cash -= amount + costs;
        break;
      case 'sell': {
        if (r.q > shares) { rejected.push({ i: r.i, id: r.id, d: r.d, have: shares, q: r.q }); break; }
        const before = basis();
        for (let j = 0; j < lots.length; j++) lots[j] *= (shares - r.q) / shares;
        shares -= r.q;
        cash += amount - costs;
        sales.push({ i: r.i, q: r.q, gain: amount - costs - before + basis() });
        break;
      }
      case 'div': dividends += amount - costs; break;
      case 'stk': shares += r.q; break;
      case 'split': shares = Math.floor(shares * cents(r.q) / 100); break; // 不足一股的捨去
      default: assert.fail(r.t);
    }
  }
  return { shares, basis: basis(), avg: shares ? basis() / shares : 0, realized: cash + basis(), dividends, rejected, sales };
}

// 另用已知的存託憑證代號核對費用，不能拿正式程式的代號判斷或稅率當答案。
samples('G26 存託憑證賣出千分之一，整股和零股都按成交額捨去到元', (draw, i) => {
  const id = ['9105', '910322', '910861'][i % 3], p = (100 + draw(890)) / 100, q = 1 + draw(12000);
  for (const t of ['buy', 'sell']) assert.deepEqual(feeOf({ id, p, q, t }), charges(id, p, q, t === 'sell'));
});

samples('帳本：費稅、分批買賣、除權息、分割減資、亂序、刪除與超賣', (draw, i) => {
  const id = [stock, etf, bond, us][i % 4], discount = [28, 50, 60, 100][draw(4)], bp = [0, 10, 15, 30][draw(4)];
  const fees = { off: discount / 100, us: bp / 100 }, fx = 31.5;
  const price = () => id === us ? (1000 + draw(30000)) / 100 : (200 + draw(790)) / 10;
  const tx = [];
  function add(t, q, p = 0, extra = {}) {
    const d = dates[tx.length], r = { id, t, d, i: String(tx.length), q, p };
    const expected = t === 'buy' || t === 'sell' ? charges(id, p, q, t === 'sell', discount, bp) : { fee: 0, tax: 0 };
    assert.deepEqual(feeOf(r, fees), expected, JSON.stringify({ r, fees }));
    tx.push({ ...r, ...expected, ...extra });
  }
  const first = 1 + draw(100), second = 500 + draw(4000), sold = 1 + draw(second - 1);
  add('sell', 1 + draw(200), price()); // 這天還沒買
  add('buy', first, price());
  add('buy', second, price());
  add('sell', sold, price());
  add('buy', 100 + draw(1000), price(), { x: 1 });
  add('div', first + second - sold, (100 + draw(500)) / 100, { fee: draw(11) });
  add('stk', 10 + draw(200));
  add('split', [2, 3, 4][draw(3)]);
  add('split', [0.3, 0.5, 0.8][draw(3)]);
  add('buy', 100 + draw(1000), price());
  const left = ledger(tx).shares;
  add('sell', draw(5) ? 1 + draw(left - 1) : left, price());

  const expected = ledger(tx), actual = book(tx.toReversed());
  assert.deepEqual(actual.bad, expected.rejected);
  assert.deepEqual(actual.closed.map(x => [x.i, x.q]), expected.sales.map(x => [x.i, x.q]));
  actual.closed.forEach((x, j) => near(x.pnl, expected.sales[j].gain, '每次賣出損益'));
  near(actual.closed.reduce((s, x) => s + x.pnl, 0), expected.realized, '累計已實現損益');
  near(actual.divs[0].a, expected.dividends, '實收股利');
  assert.equal(actual.hold.length, expected.shares ? 1 : 0);
  if (expected.shares) {
    const h = actual.hold[0];
    assert.equal(h.shares, expected.shares);
    near(h.cost, expected.avg, '平均成本');
    near(h.amt, expected.basis, '剩餘總成本');
    near(h.real, expected.realized, '持股已實現損益');
    near(h.div, expected.dividends, '持股股利');
    const c = price(), sell = charges(id, c, expected.shares, true, discount, bp);
    const pnl = c * expected.shares - sell.fee - sell.tax - expected.basis;
    const row = value(actual.hold, { [id]: { c } }, { fx, fees })[0];
    near(row.gain, (pnl + expected.dividends) * (id === us ? fx : 1), '換成台幣的含息損益');
  }
  // 部分有庫存的超賣：一定要指出哪一筆、當時有幾股，不能多算賣出的股數。
  const over = { ...tx.at(-1), q: left + 1 + draw(2000) }, invalid = [...tx.slice(0, -1), over];
  const report = book(invalid.toReversed());
  assert.deepEqual(report.bad, ledger(invalid).rejected);
  assert.ok(report.closed.filter(x => x.i === over.i).reduce((s, x) => s + x.q, 0) <= left);
});

test('台股手續費最低額、折扣後的整數邊界和主動式債券 ETF 停徵日', () => {
  for (const [q, fee] of [[1473, 20], [1474, 21], [20000, 285]]) {
    assert.equal(feeOf({ t: 'buy', id: stock, q, p: 20 }, { off: 0.5 }).fee, fee);
  }
  for (const [d, tax] of [['2026-12-31', 100], ['2027-01-01', 0]]) {
    assert.equal(feeOf({ t: 'sell', id: '00980D', q: 1000, p: 100, d }).tax, tax);
  }
});

// 升降單位表（分）。每個價格都必須對到最近的合法價，正中間的兩邊都一樣近。
function checkTick(p, isETF) {
  const table = isETF ? [[5000, 1], [Infinity, 5]] :
    [[1000, 1], [5000, 5], [10000, 10], [50000, 50], [100000, 100], [Infinity, 500]];
  const step = table.find(([end]) => p < end)[1], r = p % step, answer = onTick(p / 100, isETF);
  assert.equal(tick(p / 100, isETF), step / 100);
  assert.equal(answer, cents(answer) / 100);
  assert.equal(cents(answer) % step, 0);
  assert.equal(Math.abs(p - cents(answer)), Math.min(r, step - r));
}

test('升降單位：每個級距的前一分、當下和後一分', () => {
  for (const p of [1000, 5000, 10000, 50000, 100000]) {
    for (const delta of [-1, 0, 1]) for (const isETF of [true, false]) checkTick(p + delta, isETF);
  }
});

// 風控試算的參數是費率，部位上限看市值。一股一股加，分別檢查三種上限。
// 金額放大一百萬倍，用整數檢查，另外在 PR 列出改以帳本最低費用結算會差多少。
function size({ capital, entry, stop, riskPct, maxPct, exposureMax, invested }, fee, tax) {
  const million = 1e6;
  for (let q = 1; ; q++) {
    const buy = q * entry, sell = q * stop;
    const loss = buy * (million + fee) - sell * (million - fee - tax);
    if (loss * 100 > capital * riskPct * million || buy * 100 > capital * maxPct || (buy + invested) * 100 > capital * exposureMax) {
      return { shares: q - 1, amount: (q - 1) * entry, loss: (q - 1) * loss / q / million };
    }
  }
}

samples('風控：可買整股、張數、零股、停損損失及升降單位', (draw, i) => {
  const fee = [1425, 855, 500, 0][draw(4)], tax = [3000, 1000, 0][draw(3)];
  const capital = 10000 + draw(500000), entry = 20 + draw(450);
  const input = { capital, entry, stop: entry - 1 - draw(15), riskPct: (1 + draw(4)) / 2, maxPct: [10, 15, 20, 30][draw(4)],
    exposureMax: [10, 30, 55, 80][draw(4)], invested: draw(capital / 2), fee: fee / 1e6, tax: tax / 1e6 };
  const expected = size(input, fee, tax), actual = positionSize(input);
  assert.equal(actual.ok, true);
  assert.equal(actual.shares, expected.shares, JSON.stringify(input));
  assert.equal(actual.lots * 1000 + actual.odd, expected.shares);
  assert.ok(actual.odd >= 0 && actual.odd < 1000);
  assert.equal(actual.amount, expected.amount);
  near(actual.loss, expected.loss, '停損損失');
  near(actual.lossPct, expected.loss * 100 / capital, '損失占資金百分比');
  checkTick(1 + draw(150000), i % 2 === 0);
});

// 逐筆算實領，不能把多次發放加在一起判斷二萬元門檻。金額單位是分。
function dividend(shares, pay, factor) {
  const amount = cents(pay) * shares * factor;
  const nhi = amount >= 2000000 ? Math.round(amount * 211 / 1e6) : 0;
  return { gross: amount / 100, nhi, net: Math.max(0, amount - (nhi + 10) * 100) / 100 };
}

samples('績效：最近一年每次股利、分割換算、補充保費、匯費和每月實領', (draw, i) => {
  const shares = 1 + draw(20000), factor = [1, 0.5, 0.25][draw(3)];
  const a = 1 + draw(800), b = 1 + draw(500);
  const list = [['2025-12-24', 50], ['2025-12-25', a / 100, 0, 0, factor], ['2026-06-01', b / 100], ['2026-12-24', 1], ['2026-12-25', 50]];
  const amount = [19999, 20000, 20001, 5][i % 4];
  const hold = [{ id: stock, shares }, { id: etf, shares: amount }];
  const divs = { [stock]: list, [etf]: [['2026-06-30', 1]] };
  const past = dividend(shares, a / 100, factor), mid = dividend(shares, b / 100, 1);
  const last = dividend(shares, 1, 1), extra = dividend(amount, 1, 1);
  const actual = income(hold, divs, '2026-12-24');
  assert.equal(actual.rows.find(r => r.id === stock).n, 3);
  assert.equal(actual.nhi, past.nhi + mid.nhi + last.nhi + extra.nhi);
  near(actual.gross, past.gross + mid.gross + last.gross + extra.gross, '未扣費用的股利');
  near(actual.net, past.net + mid.net + last.net + extra.net, '全年實領');
  for (let m = 0; m < 12; m++) near(actual.months[m], m === 5 ? mid.net + extra.net : m === 11 ? past.net + last.net : 0, `${m + 1} 月`);
});

// 0050 用可買小數股、按比例收費的假設。把每筆投入分成賣出與留下的兩份，
// 各自按每日還原價的漲跌累乘到出場日，再扣掉賣出費率與千分之一交易稅。
function compare0050(money, start, end, prices, rate) {
  let value = money / (1 + rate);
  for (let k = start + 1; k <= end; k++) value *= prices[k] / prices[k - 1];
  return value - value * rate - value / 1000 - money;
}

const line = (prices, factor = prices.map(() => 1)) => ({ bars: prices.map((p, j) => [dates[j], p, p, p, p]), factor, sp: [] });

samples('績效：兩筆買進、領息、部分賣出，逐日比較持股與含息再投入的 0050', draw => {
  const prices = Array.from({ length: 5 }, () => 90 + draw(21)), index = prices.map(() => 45 + draw(11));
  const factor = [0.95, 0.95, 1, 1, 1], adjusted = index.map((p, j) => p * factor[j]);
  const q1 = 1 + draw(3000), q2 = 1 + draw(3000), total = q1 + q2, sell = 1 + draw(total - 1);
  const discount = [28, 60, 100][draw(3)], rate = 1425 * discount / 1e8;
  function trade(j, t, q, p) {
    return { i: String(j), id: stock, d: dates[j], t, q, p, ...charges(stock, p, q, t === 'sell', discount) };
  }
  const a = trade(0, 'buy', q1, prices[0]), b = trade(1, 'buy', q2, prices[1]), c = trade(3, 'sell', sell, prices[3]);
  const div = { i: '2', id: stock, d: dates[2], t: 'div', q: total, p: 1 + draw(3), fee: 10, tax: 0 };
  const actual = versus([c, b, a, div], { [stock]: line(prices) }, line(index, factor), { fees: { off: discount / 100 } });
  const first = q1 * a.p + a.fee, second = q2 * b.p + b.fee, received = sell * c.p - c.fee - c.tax;
  const ratio = sell / total;
  assert.equal(actual.cost, a.fee + b.fee + c.fee + c.tax + div.fee);
  assert.equal(actual.days.length, prices.length);
  for (let j = 0; j < prices.length; j++) {
    const qty = j === 0 ? q1 : j < 3 ? total : total - sell;
    const exit = charges(stock, prices[j], qty, true, discount);
    const cash = -first - (j >= 1 ? second : 0) + (j >= 2 ? total * div.p - div.fee : 0) + (j >= 3 ? received : 0);
    const gain = cash + qty * prices[j] - exit.fee - exit.tax;
    function benchmark(money, start) {
      return compare0050(money * ratio, start, Math.min(j, 3), adjusted, rate) +
        compare0050(money * (1 - ratio), start, j, adjusted, rate);
    }
    const gain0 = benchmark(first, 0) + (j >= 1 ? benchmark(second, 1) : 0);
    assert.equal(actual.days[j][0], dates[j]);
    near(actual.days[j][1], gain, '持股逐日損益');
    near(actual.days[j][2], gain0, '0050 逐日損益');
    if (j === prices.length - 1) {
      near(actual.gain, gain, '持股總損益');
      near(actual.gain0, gain0, '0050 總損益');
    }
  }
});

// 模擬一張買單，從下一個交易日才看開盤和最低價。現金不足時從一股開始試。
// 用最後的現金加上剩餘股票賣掉後的淨額，核對總資產。
function simulate(capital, order, days, exitDay) {
  let cash = capital, shares = 0;
  const trades = [];
  for (const { d, open, low } of days) {
    if (order.x || d <= order.d) continue;
    if (!shares) {
      if (open <= order.s) break;
      for (let q = 1; q <= order.q; q++) {
        if (open * q + charges(order.id, open, q, false).fee > cash) break;
        shares = q;
      }
      if (!shares) break;
      const debit = open * shares + charges(order.id, open, shares, false).fee;
      cash -= debit;
      trades.push(['buy', d, open, shares, -debit]);
    }
    if (d > exitDay || low <= order.s) {
      const price = d > exitDay ? open : Math.min(open, order.s);
      const sell = charges(order.id, price, shares, true), credit = shares * price - sell.fee - sell.tax;
      cash += credit;
      trades.push(['sell', d, price, shares, credit]);
      shares = 0;
      break;
    }
  }
  const close = days.at(-1).close, sell = charges(order.id, close, shares, true);
  return { cash, shares, trades, total: cash + (shares ? shares * close - sell.fee - sell.tax : 0) };
}

samples('模擬帳戶：次日開盤、停損、跳空、自己賣、取消、等待與現金不足', (draw, i) => {
  const id = [stock, etf, bond][i % 3], p = 80 + draw(120), q = 10 + draw(2000), k = i % 10;
  const order = { i: '1', t: 'buy', d: k === 1 ? dates[2] : dates[0], id, p, q, s: p - 4, x: k === 0 };
  const open = k === 2 ? p - 4 : p + draw(3);
  const days = [
    { d: dates[0], open: p + 2, low: p - 4, close: p },
    { d: dates[1], open, low: k === 2 || k === 3 ? p - 4 : p - 2, close: p },
    { d: dates[2], open: k === 4 ? p - 6 : p + 1, low: k === 4 ? p - 7 : k === 5 ? p - 4 : p - 3, close: p - 1 },
  ];
  const exitDay = k === 6 ? dates[1] : '9999', list = [order];
  if (k === 6) list.push({ i: '2', t: 'sell', id, p, q, d: exitDay });
  const part = 1 + draw(q - 1);
  const capital = k === 7 ? p : k === 8 ? part * open + charges(id, open, part, false).fee + 50 : 1e6;
  const bars = days.map(({ d, open, low, close }) => [d, open, p + 3, low, close]);
  const expected = simulate(capital, order, days, exitDay);
  const actual = run(list, { [id]: { bars, factor: [1, 1, 1], sp: [] } }, line([50, 51, 52]), { cash: capital });
  assert.deepEqual(actual.fills.map(f => [f.t, f.d, f.p, f.q, f.amt]), expected.trades);
  assert.equal(actual.wait.length, k === 1 ? 1 : 0);
  assert.equal(actual.fail.length, k === 2 || k === 7 ? 1 : 0);
  assert.equal(actual.pos[0]?.q ?? 0, expected.shares);
  assert.equal(actual.money, expected.cash);
  assert.equal(actual.total, expected.total);
  assert.equal(actual.gain, expected.total - capital);
  if (expected.trades.length === 2) assert.equal(actual.closed[0].pnl, expected.cash - capital);
});
