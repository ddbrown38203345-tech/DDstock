// G32。只用產品匯出的介面對答案，右手邊的期望值直接依定義從原始行情重算。
// 重跑並列表：G32_TABLE=1 node --test tests/indicators.test.mjs。改成 G32_TABLE=all 可逐筆列出差異。
import test from 'node:test';
import assert from 'node:assert/strict';
import * as api from '../web/core/indicators.js';
import { PANEL } from '../web/core/panels.js';
import { adjust, resample } from '../web/core/kbars.js';
import { analyze } from '../web/core/stock.js';

const sum = a => a.reduce((s, v) => s + v, 0), avg = a => sum(a) / a.length;
const windows = (a, n, op) => a.map((_, i) => i + 1 < n ? null : op(a.slice(i + 1 - n, i + 1)));
const empty = n => Array(n).fill(null);
const column = (bars, j) => bars.map(b => b[j]);

// 平滑初值為第一個完整期間的算術平均。KD 例外，前一個 K、D 設 50。
function smooth(a, n, alpha = 1 / n, start = null) {
  const out = empty(a.length), first = a.findIndex(v => v != null);
  if (first < 0) return out;
  let prev = start;
  for (let i = first; i < a.length; i++) {
    if (prev == null && i < first + n - 1) continue;
    prev = prev == null ? avg(a.slice(first, i + 1)) : prev + (a[i] - prev) * alpha;
    out[i] = prev;
  }
  return out;
}
const expMean = (a, n) => smooth(a, n, 2 / (n + 1));
const change = a => a.map((v, i) => i ? v - a[i - 1] : null);

function reference(b) {
  const high = column(b, 2), low = column(b, 3), c = column(b, 4), v = column(b, 5);
  const ma = n => windows(c, n, avg), mid = ma(20);
  const band = windows(c, 20, a => {
    const m = avg(a);
    return 2 * Math.sqrt(avg(a.map(x => (x - m) ** 2)));
  });
  const where = n => windows(b, n, a => {
    const lo = Math.min(...column(a, 3)), hi = Math.max(...column(a, 2));
    return hi === lo ? 50 : 100 * (a.at(-1)[4] - lo) / (hi - lo);
  });
  const k = smooth(where(9), 3, 1 / 3, 50), d = smooth(k, 3, 1 / 3, 50);
  const delta = change(c);
  const gain = smooth(delta.map(v => v == null ? null : Math.max(0, v)), 14);
  const loss = smooth(delta.map(v => v == null ? null : Math.max(0, -v)), 14);
  const rsi = gain.map((g, i) => g == null ? null : g + loss[i] === 0 ? 50 : 100 * g / (g + loss[i]));
  const fast = expMean(c, 12), slow = expMean(c, 26);
  const dif = slow.map((s, i) => s == null ? null : fast[i] - s), signal = expMean(dif, 9);
  const hist = signal.map((s, i) => s == null ? null : dif[i] - s);
  // Wilder 的真實波幅等同於加入昨收後的最高減最低。第一根沒有昨收。
  const tr = high.map((h, i) => i ? Math.max(c[i - 1], h) - Math.min(c[i - 1], low[i]) : null);
  const atr = smooth(tr, 14), up = change(high), down = change(low).map(x => -x);
  const dir = (a, other) => smooth(a.map((x, i) => !i ? null : x > other[i] && x > 0 ? x : 0), 14)
    .map((x, i) => x == null ? null : atr[i] === 0 ? 0 : 100 * x / atr[i]);
  const pos = dir(up, down), neg = dir(down, up);
  const dx = pos.map((p, i) => p == null ? null : p + neg[i] === 0 ? 0 : 100 * Math.abs(p - neg[i]) / (p + neg[i]));
  const adx = smooth(dx, 14);
  let ob = 0;
  const obv = delta.map((x, i) => ob += Math.sign(x || 0) * v[i]);
  const wr = where(14).map(x => x == null ? null : x - 100);
  const bias = mid.map((m, i) => m == null ? null : 100 * (c[i] - m) / m);
  return { ma, mid, hi: mid.map((x, i) => x == null ? null : x + band[i]), lo: mid.map((x, i) => x == null ? null : x - band[i]),
    k, d, rsi, dif, signal, hist, atr, pos, neg, adx, wr, bias, obv, trail: Math.max(...high.slice(-22)) - 3 * atr.at(-1) };
}

// 目前公開指標和副圖都沒有 CCI。只比兩種獨立驗算法，不能當作 App 已有此功能。
// Lambert CCI(20) 以典型價的平均絕對偏差為分母。沒有偏差時沒有定義。
function cci(bars) {
  return windows(bars.map(b => (b[2] + b[3] + b[4]) / 3), 20, a => {
    if (Math.min(...a) === Math.max(...a)) return null;
    const m = avg(a);
    return (a.at(-1) - m) / (0.015 * avg(a.map(v => Math.abs(v - m))));
  });
}
// 另一種算法全程用整數（單位為一分的三分之一），最後才除。
function cciCents(bars) {
  return windows(bars.map(b => Math.round(sum(b.slice(2, 5)) * 100)), 20, a => {
    const displacement = i => 20 * a[i] - total, total = sum(a);
    const den = sum(a.map((_, i) => Math.abs(displacement(i))));
    return den ? 4000 * displacement(19) / (3 * den) : null;
  });
}

// 可重播的 1,000 組。序列先生成可比價格，分割組另給受測端兩倍價格與除二係數。
function quotes(seed) {
  let state = Math.imul(seed + 20261227, 2654435761);
  const draw = max => Math.floor(((state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 2 ** 32) * max);
  const kind = seed % 6, count = seed === 0 ? 1500 : kind === 1 ? 30 : 90 + draw(211);
  let price = 3000 + draw(25000), t = Date.UTC(2024, 0, 1);
  const b = Array.from({ length: count }, (_, i) => {
    if (kind === 0 && i === 46) t += 14 * 864e5; // 停牌無資料，日期有缺口
    do { t += 864e5; } while ([0, 6].includes(new Date(t).getUTCDay()));
    const date = new Date(t).toISOString().slice(0, 10);
    if (kind === 0 && i >= 12 && i < 29) return [date, ...Array(4).fill(price / 100), 0]; // 沿用平盤
    if (kind === 2 && i >= 16 && i < 25) { price = Math.round(price * 1.1); return [date, ...Array(4).fill(price / 100), draw(1000) + 1]; }
    const open = Math.max(500, price + draw(301) - 150);
    price = Math.max(500, open + draw(451) - 225);
    return [date, open / 100, (Math.max(open, price) + draw(80)) / 100, (Math.min(open, price) - draw(80)) / 100, price / 100, kind === 4 || i % 37 === 0 ? 0 : draw(50000)];
  });
  const q = kind === 3 ? adjust(b.map(([date, o, h, l, c, v], i) => i < count / 2 ? [date, 2 * o, 2 * h, 2 * l, 2 * c, v] : b[i]), b.map((_, i) => i < count / 2 ? 0.5 : 1)) : b;
  return { b, q, draw };
}

// 記下每一個指標有多少非空值、最大絕對差與第一個不符。null 不能拿 0 代替。
function report() {
  const stats = new Map();
  function compare(seed, name, actual, want) {
    if (!stats.has(name)) stats.set(name, { values: 0, max: 0, errors: 0 });
    const s = stats.get(name);
    assert.equal(actual.length, want.length, name);
    for (let i = 0; i < want.length; i++) {
      const a = actual[i], b = want[i];
      if (a === null && b === null) continue;
      const delta = Number.isFinite(a) && Number.isFinite(b) ? Math.abs(a - b) : Infinity;
      s.values++;
      s.max = Math.max(delta, s.max);
      if (delta > 0.0001) {
        s.errors++; s.first ??= { seed, i, actual: a, expected: b };
        if (process.env.G32_TABLE === 'all') console.log('差異', name, seed, i, '實際', a, '應為', b);
      }
    }
  }
  function check() {
    if (process.env.G32_TABLE) for (const [key, row] of stats) console.log(key, row.values, row.max, row.errors);
    assert.deepEqual([...stats].filter(([, s]) => s.errors || !s.values), []);
  }
  return { compare, check };
}

test('G32 技術指標與移動停利，逐根對照 1,000 組行情（含停牌、短期、連漲、分割還原、無量）', () => {
  const { compare, check } = report();
  for (let seed = 0; seed < 1000; seed++) {
    const { b, q } = quotes(seed), h = column(q, 2), l = column(q, 3), c = column(q, 4);
    const ref = reference(b), same = (key, actual, expected) => compare(seed, key, actual, expected);
    for (const n of [5, 10, 20, 60, 120, 240]) same('MA' + n, api.sma(c, n), ref.ma(n));
    for (const n of [12, 26]) same('EMA' + n, api.ema(c, n), expMean(column(b, 4), n));
    const bb = api.boll(c), kd = api.kd(h, l, c), macd = api.macd(c), dmi = api.dmi(h, l, c);
    same('布林中', bb.mid, ref.mid); same('布林上', bb.up, ref.hi); same('布林下', bb.dn, ref.lo);
    same('K', kd.k, ref.k); same('D', kd.d, ref.d); same('RSI', api.rsi(c), ref.rsi);
    for (const key of ['dif', 'signal', 'hist']) same(key, macd[key], ref[key]);
    same('ATR', api.atr(h, l, c), ref.atr); same('+DI', dmi.pdi, ref.pos); same('-DI', dmi.mdi, ref.neg); same('ADX', dmi.adx, ref.adx);
    same('威廉', api.williams(h, l, c), ref.wr); same('OBV', api.obv(c, column(q, 5)), ref.obv); same('乖離', api.bias(c), ref.bias);
    same('CCI（兩套獨立參考值）', cci(q), cciCents(b));
    const actual = analyze({ bars: q, kind: 'us' }); // 未套台股跳動單位，直接核對高點與 ATR
    assert.equal(actual.ok, q.length >= 66);
    if (actual.ok) same('移動停利', [actual.levels.trail], [ref.trail]);
    else assert.equal(actual.levels, undefined);
  }
  check();
});

test('G32 CCI 基準例與連續平盤，各指標不可出現無限大', () => {
  const b = Array.from({ length: 20 }, (_, i) => [i, i, i, i, i, 0]);
  for (const fn of [cci, cciCents]) { assert.ok(Math.abs(fn(b).at(-1) - 9.5 / 0.075) < 1e-10); assert.equal(fn(Array(20).fill(b[9])).at(-1), null); }
  const f = Array(80).fill(15), match = (a, start, value) => assert.deepEqual(a, [...empty(start), ...Array(f.length - start).fill(value)]);
  match(api.rsi(f), 14, 50); match(api.kd(f, f, f).d, 8, 50); match(api.williams(f, f, f), 13, -50); match(api.dmi(f, f, f).adx, 27, 0);
});

// 26 種副圖的公開輸出。整數分為基準，另外以元檢查總覽的「高於」和「等於」分界。
// 週、月另核對期間加總與期末餘額。
test('G32 26 種副圖，1,000 組日線與 40 組週線、月線', () => {
  const { compare, check } = report();
  for (let seed = 0; seed < 1000; seed++) {
    const { b, q, draw } = quotes(seed), daily = b.map(([d, ...v]) => [d, ...v.map((x, j) => j < 4 ? Math.round(x * 100) : x)]);
    const chip = Object.fromEntries(['f', 't', 'd', 'ad', 'm', 'sh', 'wt', 'tbr', 'fut', 'temp', 'br', 'hl']
      .map((k, i) => [k, b.map(() => i < 4 ? draw(4001) - 2000 : draw(101))]));
    const big = daily.filter((_, i) => i % 5 === 3).map(([date]) => [date, draw(41) + 45, draw(40)]);
    for (const unit of seed < 40 ? ['D', 'W', 'M'] : ['D']) {
      const { bars, end } = resample(daily, unit), c = column(bars, 4), vol = column(bars, 5), ref = c.map(() => 1000 + draw(500));
      const ctx = { bars, end, days: daily.length, unit, chip, big, ref };
      const close = k => end.map(i => chip[k][i]);
      const period = k => end.map((e, i) => sum(chip[k].slice(i ? end[i - 1] + 1 : 0, e + 1)));
      const count = a => { let total = 0; return a.map(v => total += v); };
      const f = period('f'), t = period('t'), d = period('d'), a = reference(bars);
      const carry = k => end.map(i => big[Math.floor((i - 3) / 5)]?.[k] ?? null);
      const strength = c.map((v, i) => v * ref[0] * 100 / (c[0] * ref[i]));
      const back = { D: 240, W: 52, M: 12 }[unit];
      const dd = c.map((v, i) => 100 * (v / Math.max(...c.slice(Math.max(0, i + 1 - back), i + 1)) - 1));
      const over = (x, y) => x.map((v, i) => v == null || y[i] == null ? null : v > y[i] ? 1 : -1);
      // 總覽的法人訊號以外資和投信的五期合計判斷，三大法人合計另含自營商。
      const flow = windows(f.map((v, i) => v + t[i]), 5, xs => Math.sign(sum(xs)) || null);
      const expected = {
        vol: [vol, windows(vol, 20, avg)], f: [f], t: [t], d: [d], i3: [f.map((v, i) => v + t[i] + d[i])], fc: [count(f), count(t)],
        m: [close('m')], sh: [close('sh')], big: [carry(1), carry(2)], wt: [close('wt')], tbr: [close('tbr')], fut: [close('fut')],
        temp: [close('temp')], br: [close('br')], ad: [period('ad')], hl: [close('hl')], kd: [a.k, a.d], macd: [a.hist, a.dif, a.signal],
        rsi: [a.rsi], bias: [a.bias], dmi: [a.pos, a.neg, a.adx], obv: [a.obv], wr: [a.wr], dd: [dd], rs: [strength],
        sum: [over(c, a.mid), over(c, a.ma(60)), over(a.dif, a.signal), over(a.k, a.d), flow],
      };
      const prices = PANEL.sum.calc({ ...ctx, bars: resample(q, unit).bars });
      assert.equal(prices.length, expected.sum.length);
      prices.forEach((s, i) => compare(`${seed}/${unit}`, `sum 元 ${s.name}`, s.v, expected.sum[i]));
      for (const [key, want] of Object.entries(expected)) {
        const actual = PANEL[key].calc(ctx);
        assert.equal(actual.length, want.length, key);
        actual.forEach((s, i) => compare(`${seed}/${unit}`, `${key} ${s.name}`, s.v, want[i]));
      }
    }
  }
  check();
});

// 15.3 元與 1,530 分是同樣的平盤。均線、DIF 和訊號線相等時，
// 以分算和以元算應與整元平盤一致，也不能把真的小幅上漲當成相等。
test('G32 總覽不把平盤的浮點尾數當成站上均線或 MACD 翻多', () => {
  const dates = quotes(0).b.slice(0, 120).map(row => row[0]);
  const end = dates.map((_, i) => i), chip = { f: end, t: end, d: end };
  for (const price of [15, 15.3, 27.9, 11.2, 42.8, 103.45]) {
    for (const change of [0, 0.0001, -0.0001]) {
      const bars = dates.map((d, i) => [d, ...Array(4).fill(price + (i === end.at(-1) ? change : 0)), 100]);
      const panels = PANEL.sum.calc({ bars, end, days: dates.length, unit: 'D', chip });
      assert.deepEqual(panels.slice(0, 4).map(s => s.v.at(-1)), Array(4).fill(change > 0 ? 1 : -1), `平盤 ${price} 元，末筆漲跌 ${change}`);
    }
  }
});
