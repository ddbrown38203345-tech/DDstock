// 哪種買法最賺：用算得出答案的價格，一筆一筆核對
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { buyWays, withDividend, yearly } from '../lib/buy.mjs'; import { rng, walk, weekdaysBack } from '../lib/demo.mjs';

const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} ≠ ${b}`), days = weekdaysBack('2026-12-24', 2000), flat = f => days.map((d, i) => { const p = f(i, d); return [d, p, p, p, p, 0]; }), of = (r, k, id) => r[k].find(x => x.id === id);

test('每月存錢的年報酬：照同一個報酬率存，算回來要一樣', () => {
  for (const y of [-0.2, 0, 0.05, 0.3]) { const m = (1 + y) ** (1 / 12) - 1; let v = 0; for (let k = 0; k < 60; k++) v = (v + 1) * (1 + m); near(yearly(60, v), y, 1e-6); }
});
test('價格不動：每種買法都只賠手續費，沒買的一毛都不賠', () => {
  const r = buyWays(flat(() => 100)); assert.equal(r.years, 3); assert.ok(r.n >= 24);
  for (const id of ['once', 'split']) assert.deepEqual([of(r, 'once', id).mid, of(r, 'once', id).hurt], [-0, -0.1], id);
  for (const k of ['once', 'dca']) { const d = of(r, k, 'dip'); assert.deepEqual([d.mid, d.hurt, d.low, d.high], [0, 0, 0, 0], '沒有跌兩成，錢一直留著'); }
  assert.equal(of(r, 'once', 'ma').mid, 0, '沒有站上年線就不買'); assert.equal(of(r, 'dca', 'lo').mid, of(r, 'dca', 'hi').mid);
});
test('一路上漲：越早買越賺，等大跌的一直沒買', () => {
  const r = buyWays(flat(i => 100 * 1.0004 ** i)), g = (k, id) => of(r, k, id); assert.ok(g('once', 'once').mid > g('once', 'split').mid && g('once', 'split').mid > g('once', 'dip').mid); assert.equal(g('once', 'dip').mid, 0);
  assert.equal(g('once', 'once').top, 100); assert.equal(g('dca', 'dca').top, 100); assert.equal(g('dca', 'dip').beat, 0); assert.equal(g('dca', 'stop').mid, g('dca', 'dca').mid, '沒有大跌，停扣和不停扣一樣');
  assert.ok(g('dca', 'lo').mid > g('dca', 'hi').mid); assert.equal(g('dca', 'lo').beat, 0, '一路上漲，最低點就是月初那天，和每月固定買平手'); assert.equal(g('dca', 'hi').beat, 0); assert.ok(!('top' in g('dca', 'lo')), '做不到的買法不參加排名');
});
test('跌兩成才買：不偷看當天收盤，隔天開盤才成交，和手算的一樣', () => {
  // 100 元，第 700 天起跌到 75，最後 300 天漲到 150。開始得早的都等到跌了才買
  const b = flat(i => i < 700 ? 100 : i < 1700 ? 75 : 150), r = buyWays(b), d = of(r, 'once', 'dip'); b[700][1] = 100; const s = buyWays(b); near(of(s, 'once', 'dip').high, d.high, 1e-9);
  near(d.high, Math.round(((150 / 75 / 1.001425) ** (1 / 3) - 1) * 1000) / 10); assert.ok(d.beat > 0);
});
test('照燈號：紅燈只放一成，沒有燈號的日子沿用前一天；沒給燈號就不列', () => {
  const b = flat(i => 100 * 0.9995 ** i), cap = [10, 30, 55, 80], red = buyWays(b, { level: b.map((_, i) => i < 200 ? null : i % 7 ? 0 : null), cap }), r = of(red, 'once', 'lamp'); assert.ok(r.hurt > of(red, 'once', 'once').hurt / 5 && r.beat === 100); assert.equal(of(red, 'dca', 'lamp').mid, 0, '一直紅燈就一直存著');
  assert.equal(of(buyWays(b), 'once', 'lamp'), undefined);
});
test('同樣的輸入得到同樣的結果，數字有先後；資料太短就不做', () => {
  const b = walk(rng(5), days, 100, 0.012), cut = b.slice(0, 1800), a = buyWays(cut), c = buyWays([...cut]); assert.deepEqual(a, c); assert.equal(buyWays(b.slice(0, 700)), null); assert.equal(buyWays(b.slice(0, 200)), null);
  for (const k of ['once', 'dca']) for (const w of a[k]) assert.ok(w.low <= w.mid && w.mid <= w.high && w.hurt <= 0, w.id);
});
test('含股息的指數：用同一天的比例換算，缺的那天跳過', () => {
  assert.deepEqual(withDividend([['a', 10, 12, 8, 10, 5], ['b', 10, 11, 9, 10, 5], ['c', 1, 1, 1, 2, 0]], [['a', 20], ['c', 6]]), [['a', 20, 24, 16, 20, 0], ['c', 3, 3, 3, 6, 0]]); assert.deepEqual(withDividend(null, null), []);
  // 2026/12/29 正式更新才發現：Yahoo 給的是整根日 K，成交量是 0，被當成收盤價，整個 S&P 500 就不見了
  assert.deepEqual(withDividend([['a', 10, 12, 8, 10, 5]], [['a', 19, 21, 18, 20, 0]]), [['a', 20, 24, 16, 20, 0]]);
});
test('頁面照算出來的結果寫：沒有「一定」「保證」，也說清楚限制', () => {
  const s = readFileSync(new URL('../web/views/buy.js', import.meta.url), 'utf8'); assert.doesNotMatch(s, /穩賺|必賺|保證賺|不敗/); for (const w of ['不代表以後也是', '內部費用', '重疊', '燈號的規則是現在訂的']) assert.ok(s.includes(w), w);
});
