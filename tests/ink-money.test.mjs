// G32 畫線。位置用日曆分組，通道用行列式算點到直線距離，股數逐股試算。
import test from 'node:test';
import assert from 'node:assert/strict';
import { fibLevels, goal, odds, shift } from '../web/core/ink.js';
import { hit } from '../web/core/draw.js';
import { resample, slotOf } from '../web/core/kbars.js';
import { positionSize } from '../web/core/risk.js';

const near = (x, y) => assert.ok(Number.isFinite(x) && Math.abs(x - y) < 1e-8, `${x} ≠ ${y}`);
test('G32 黃金分割的七條線，從高點與低點兩種方向回推', () => {
  const parts = [0, 236, 382, 500, 618, 786, 1000];
  for (let i = 0; i < 1000; i++) {
    const a = (15 + i * 41) / 100, b = (77032 - i * 71) / 100, levels = fibLevels(a, b);
    assert.equal(levels.length, parts.length);
    parts.forEach((part, k) => { near(levels[k].r, part / 1000); near(levels[k].p, (part * a + (1000 - part) * b) / 1000); });
  }
});

test('G32 風險框的賺賠比與含費稅股數，逐股試算最低費、折扣、股票及 ETF', () => {
  for (let i = 0; i < 1000; i++) {
    // 全部以分計算。手續費 0.1425%，買賣分開捨去至元，賣出再扣證交稅。
    const buy = 2000 + (i * 277) % 55000, sell = buy - 1 - (i * 37) % 1500;
    const target = buy + (i % 11 + 1) * (buy - sell) / 4;
    const entry = buy / 100, stop = sell / 100, capital = 70000 + (i * 371) % 310000;
    const [id, tax] = [['2330', 3], ['0050', 1], ['00679B', 0]][i % 3];
    const min = i % 5 === 0 ? 1 : 20, off = [10, 6, 3, 8][i % 4];
    const fee = v => Math.max(min, Math.floor(v * 1425 * off / 1000000000));
    const loss = q => !q ? 0 : (buy - sell) * q + 100 * (fee(buy * q) + fee(sell * q) + Math.floor(sell * q * tax / 100000));
    let qty = 0;
    while (loss(qty + 1) <= capital && (qty + 1) * buy <= 20 * capital) qty++;
    const size = positionSize({ id, entry, stop, capital, riskPct: 1, maxPct: 20, d: '2026-11-30', fees: { off: off / 10, min } });
    assert.equal(size.shares, qty, `${i} ${id} 股數`);
    near(size.loss, loss(qty) / 100);
    const o = odds(entry, stop, target / 100);
    near(o.rr, (i % 11 + 1) / 4); near(o.risk, 100 * (sell - buy) / buy); near(o.gain, 100 * (target - buy) / buy);
    near(goal(entry, stop), (3 * buy - 2 * sell) / 100);
  }
});

const height = (a, b, e) => Math.abs((b.y - a.y) * (e.x - a.x) - (b.x - a.x) * (e.y - a.y)) / Math.hypot(b.x - a.x, b.y - a.y);
test('G32 通道平行、寬度等於第三點到第一邊的距離，順著畫和反著畫都相同', () => {
  for (let i = 0; i < 1000; i++) {
    const a = { x: 15, y: i % 171 }, b = { x: 20 + i % 230, y: i % 53 }, e = { x: 2 * i % 300, y: 23 + i % 30 };
    for (const [u, v] of [[a, b], [b, a]]) {
      const [p, q] = shift(u, v, e);
      near(q.x - p.x, v.x - u.x); near(q.y - p.y, v.y - u.y);
      near(height(a, b, p), height(a, b, e)); near(height(p, q, e), 0);
    }
  }
});

test('G32 兩個端點壓到同一根週線，第三點仍決定另一邊的橫向位置', () => {
  const a = { x: 25, y: 90 }, b = { x: 25, y: 140 }, e = { x: 70, y: 111 };
  const [p, q] = shift(a, b, e);
  near(height(a, b, p), 45); near(height(p, q, e), 0);
  assert.equal(hit([{ id: 'w', t: 'c', a, b, e }], e, 180), 'w');
});

test('G32 跨年、月底、閏日與長假，每個成交日的畫線都在正確的週線及月線', () => {
  const days = [];
  for (let t = Date.UTC(2023, 11, 19); t <= Date.UTC(2025, 1, 5); t += 864e5) {
    const d = new Date(t), key = d.toISOString().slice(0, 10);
    if ([0, 6].includes(d.getUTCDay()) || key >= '2024-02-06' && key <= '2024-02-14') continue;
    days.push(key);
  }
  const daily = days.map((d, i) => [d, i + 2, i + 3, i, i + 1, i]);
  for (const unit of ['W', 'M']) {
    const groups = Map.groupBy(days, d => {
      if (unit === 'M') return d.slice(0, 7);
      const date = new Date(d);
      date.setUTCDate(date.getUTCDate() + 5 - date.getUTCDay());
      return date.toISOString().slice(0, 10); // 同一週的週五
    });
    const { bars, end } = resample(daily, unit);
    assert.equal(bars.length, groups.size);
    [...groups.values()].forEach((g, j) => {
      for (const day of g) assert.equal(slotOf(bars, day), j, unit + ' ' + day);
      assert.equal(days[end[j]], g.at(-1));
      assert.equal(bars[j][0], g.at(-1));
    });
  }
});
