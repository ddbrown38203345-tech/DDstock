import { test } from 'node:test';
import assert from 'node:assert/strict';
import { marketErrors, quoteErrors, pairedErrors, investmentErrors, earningsGap, quarterlyCheck } from '../lib/integrity.mjs';

const r = { id: '1101', name: '示意', c: 101, pv: 100, chg: 1, risk: 0, cap: 123, roe: 4.5, ni: -0.45, pb: 1.22, rev: 0.3, yd: 3.01, debt: 102, dir: 32, f1: -1.01, t1: 0 };
const s = { id: r.id, name: r.name, days: 2, asOf: '2026-12-22', a: { close: 101 }, cap: 123.4, dir: { pct: 32.05 }, fund: { roe: 4.4501, netIncome: -45100000, pb: 1.22, rev: 30000000, yield: 3.01, debt: 101.6 } };
const k = { id: r.id, name: r.name, k: { s: 100, u: 1000, d0: '2026-12-21', g: '1', p: [10000, 10000, 0, 0, 100, 0, 0, 0], v: [100, 50] }, f: [-1000], t: [0] };
const valid = (...args) => assert.deepEqual(pairedErrors(...args), []);

test('總表價量和風險：漲幅可因新上市超過一成，先核對參考價與四捨五入', () => {
  for (const x of [r, { c: 1.23, pv: 1.12, chg: 9.7 }, { c: 187, pv: 100, chg: 87 }, { c: 100, pv: null, chg: null }]) assert.deepEqual(quoteErrors(x), []);
  for (const bad of [{ c: 1010 }, { c: null }, { pv: 0 }, { chg: 87 }, { chg: '1' }, { risk: -50 }, { debt: -1 }]) assert.ok(quoteErrors({ ...r, ...bad }).length);
});
test('總表、明細與 K 線相互核對；負債比可能逾百、季報允許虧損和空值', () => {
  valid(r, s, k);
  valid({ ...r, debt: null, ni: null }, { ...s, fund: { ...s.fund, debt: null, netIncome: null } }, k);
  for (const bad of [{ name: '錯' }, { cap: s.cap * 10000 }, { asOf: '2026-12-21' }, { a: { close: 10 } }, { dir: { pct: 135 } }]) assert.ok(pairedErrors(r, { ...s, ...bad }, k).length);
  for (const bad of [{ rev: 3e4 }, { netIncome: 45100000 }, { pb: 122 }, { yield: 301 }, { debt: -15 }, { roe: 0.045 }, { rev: null }]) assert.ok(pairedErrors(r, { ...s, fund: { ...s.fund, ...bad } }, k).length);
  for (const bad of [{ u: 1000000 }, { s: 10 }, { v: [100] }, { g: '' }]) assert.ok(pairedErrors(r, s, { ...k, k: { ...k.k, ...bad } }).length);
  assert.ok(pairedErrors(r, s, { ...k, f: [-1000000] }).length);
  valid({ ...r, f1: null }, s, { ...k, f: [null] });
  valid({ ...r, c: 123 }, s, k, '2026-12-23'); // 停牌或資料日不同，不拿隔日總表核對昨日 K 棒
});
test('大盤與燈號：比較同日的成交金額與法人，不能把休市日補成零', () => {
  const m = { total: 10, updown: [4, 6], light: { id: 'orange', level: 1, max: 30 }, index: { close: 20100, amount: 4567.3 }, flows: { inst: [['2026-12-22', [-25, 0, 1]]] } };
  const ix = { f: [-25], t: [0], d: [1] }, bars = [['2026-12-21', 0, 0, 0, 20101, 4566], ['2026-12-22', 0, 0, 0, 20100, 4567]];
  const check = p => marketErrors({ ...m, ...p }, ix, bars);
  assert.deepEqual(check({}), []);
  assert.deepEqual(check({ flows: { inst: [['2026-12-20', [-3, 2, 1]]] } }), []);
  for (const bad of [{ index: { ...m.index, close: 20101 } }, { index: { ...m.index, amount: 4567300 } }, { flows: { inst: [['2026-12-22', [25, 0, 1]]] } }, { light: { ...m.light, max: 180 } }, { updown: [5, 6] }]) assert.ok(check(bad).length);
});
test('海外數值檢查：利率可以是負數，美元和波動指數不能是負數', () => {
  const check = (v, c) => investmentErrors([{ id: 'usd', v }, { id: 'fed', v: -1 }], [{ id: 'ABC', c, asOf: s.asOf }], () => ({ ...s, id: 'ABC' }));
  assert.deepEqual(check(100, r.c), []); assert.ok(check(-1, r.c).length); assert.ok(check(100, r.c * 32).length);
});
test('分別列出每股盈餘與營收差異，保留原本的兩個容忍值與幣別', () => {
  const t = { eps: -2, sales: 10e8 };
  assert.deepEqual(earningsGap(t, -2.1, 10.19), []);
  assert.deepEqual(earningsGap(t, -1.8, 10.2), ['每股盈餘']);
  assert.deepEqual(earningsGap(t, -2, 9.79), ['營收']);
  assert.deepEqual(earningsGap(t, 2, 1), ['每股盈餘', '營收']);
  assert.deepEqual(earningsGap({ eps: null, sales: null }, 2, 1), []);
});

test('法人用大盤資料日定位，前一天的 100 張與 50 張不會拿去比隔天的空格', () => {
  const marketDay = k.k.d0, quoteDay = s.asOf;
  const detail = { ...s, instDate: marketDay }, chip = { ...k, f: [100, null], t: [50, null] };
  const row = { ...r, f1: 0.10, t1: 0.05 }, missing = [];
  valid(row, detail, chip, quoteDay, marketDay, missing);
  assert.match(missing.join(), /法人日和行情日不同/);
  assert.ok(pairedErrors({ ...row, f1: 100 }, detail, chip, quoteDay, marketDay).includes('外資股數與金額'));
  assert.ok(pairedErrors(row, detail, chip, quoteDay, quoteDay).length);
  valid({ ...row, f1: null, t1: null }, detail, chip, quoteDay, quoteDay);
  assert.ok(pairedErrors(row, { ...detail, instDate: '2026-12-19' }, chip, quoteDay, marketDay).length);
});

test('同日法人金額消失與實際為零分開，來源缺欄不填零，停牌不比隔天收盤', () => {
  const detail = { ...s, instDate: s.asOf }, missing = [];
  valid(r, detail, k, s.asOf, s.asOf);
  assert.ok(pairedErrors({ ...r, f1: null }, detail, k, s.asOf, s.asOf).length);
  assert.ok(pairedErrors({ ...r, t1: null }, detail, k, s.asOf, s.asOf).length);
  valid(r, detail, { ...k, t: [null] }, s.asOf, s.asOf, missing);
  assert.match(missing.join(), /投信缺股數/);
  valid({ ...r, c: 108, f1: null, t1: null }, detail, k, '2026-12-23', '2026-12-23', missing);
  assert.match(missing.join(), /行情與 K 線不同日/);
});

test('總表與明細分別驗算買進區、停損、評分、日數和財務欄位', () => {
  const row = { ...r, risk: 80, score: 40, days: 2, act: 'avoid', stop: 95, lo: 96, hi: 98, ry: -5, rc: 7, epsTTM: -2.25, pl: 12, gm: -1 };
  const detail = { ...s, ok: true, a: { ...s.a, risk: 79.6, score: 40.25, act: 'avoid', levels: { stop: 95, buyLow: 96, buyHigh: 98 } }, fund: { ...s.fund, revYoY: -5.02, revCumYoY: 7.04, epsTTM: -2.25, pledge: 12.49, gm: -1.04 } };
  valid(row, detail, k);
  for (const delta of [{ risk: 79 }, { score: 39 }, { days: null }, { act: 'buy' }, { stop: 9.5 }, { lo: 99 }, { hi: 90 }, { ry: 5 }, { rc: -7 }, { epsTTM: 2.25 }, { pl: null }, { gm: 1 }]) {
    assert.ok(pairedErrors({ ...row, ...delta }, detail, k).length, JSON.stringify(delta));
  }
  for (const delta of [{ pl: 101 }, { score: 120 }, { cap: -10 }]) assert.ok(quoteErrors({ ...row, ...delta }).length);
  // 減資後股本可能與董監持股資料不同月，若兩頁都寫了同一數字則列為需查基期。
  const warnings = [];
  valid({ ...row, dir: 120 }, { ...detail, dir: { pct: 120 } }, k, s.asOf, undefined, warnings);
  assert.match(warnings.join(), /發行股數基期/);
});

test('非抽查股票也要逐根檢查日期、成交量與高低價差的格式', () => {
  for (const delta of [{ d0: '2026-11-31' }, { v: [-1, 5] }, { v: [5, null] }, { p: [10000, 10000, -1, 0, 100, 0, 0, 0] }, { g: ['1'] }]) {
    assert.ok(pairedErrors(r, s, { ...k, k: { ...k.k, ...delta } }).length);
  }
});

test('大盤漲跌幅、點數、家數、法人涵蓋及燈號與實際欄位相符', () => {
  const date = s.asOf, index = { close: 101.0049, chg: 1.0099, pts: 1.0098, amount: 100 };
  const m = { asOf: date, total: 2, updown: [0, 1], light: { id: 'orange', level: 1, max: 30, score: 40.35 }, index, instN: 2, instDate: date };
  const ix = { lv: [1], temp: [40] }, counts = { up: 0, down: 1, inst: 1 };
  const check = delta => marketErrors({ ...m, ...delta }, ix, [[k.k.d0, 0, 0, 0, 100, 0], [date, 0, 0, 0, 101, 100]], counts);
  assert.deepEqual(check({}), []);
  for (const delta of [{ index: { ...index, chg: -8 } }, { index: { ...index, pts: -1 } }, { updown: [1, 0] }, { instN: 0, instDate: null }, { instDate: k.k.d0 }, { light: { ...m.light, score: 90 } }]) assert.ok(check(delta).length);
});

test('美股明細同日對照原幣價格、前收、評分和停損，日漲幅不套用台股限制', () => {
  const row = { id: 'ABC', asOf: s.asOf, c: 75, pv: 50, chg: 50, risk: 75, score: 65, stop: 70, act: 'hold' };
  const read = () => ({ id: 'ABC', ok: true, asOf: s.asOf, a: { close: 75, chg: 50, risk: 75, score: 65, act: 'hold', levels: { stop: 70 } } });
  assert.deepEqual(investmentErrors([], [row], read), []);
  for (const delta of [{ risk: -100 }, { risk: 65 }, { score: null }, { chg: 500 }, { pv: 40 }, { stop: 20 }, { asOf: k.k.d0 }]) assert.ok(investmentErrors([], [{ ...row, ...delta }], read).length);
  assert.ok(investmentErrors([], [row, row], read).length);
});

test('累計季報缺一欄仍核對另一欄，缺季與重複季都不能當作零', () => {
  const t = { year: 115, q: 2, eps: 2, sales: 1e8 }, a = [20261, 1, null, null, null, 2], b = [20262, 0, null, null, null, 0];
  assert.deepEqual(quarterlyCheck(t, [b, a]), { checked: true, bad: [], missing: [] });
  assert.deepEqual(quarterlyCheck(t, [a, [20262, 1, null, null, null, null]]), { checked: true, bad: ['營收'], missing: ['每股盈餘'] });
  for (const q of [[a], [a, a], [a, [20262, null, null, null, null, null]]]) assert.deepEqual(quarterlyCheck(t, q), { checked: false, bad: [], missing: ['每股盈餘', '營收'] });
});

test('單季 120 萬元顯示 0.01 億，先核對每季取整，再以元比對官方累計', () => {
  const t = { year: 115, q: 1, sales: 1_200_000 }, shown = [[20261, 0.01]], history = { q: [[20261, 1_200_000]] };
  assert.deepEqual(quarterlyCheck(t, shown, history), { checked: true, bad: [], missing: [] });
  // 只有顯示值，不能以可能取整為由放寬原本的 2%。
  assert.deepEqual(quarterlyCheck(t, shown).bad, ['營收']);
  assert.deepEqual(quarterlyCheck(t, [[20261, 0.02]], history).bad, ['營收']);
  assert.deepEqual(quarterlyCheck({ ...t, eps: 1 }, [[20261, 0.01, null, null, null, 2]], history).bad, ['每股盈餘']);
  const both = { q: [[20261, 1_200_000], [20262, 1_800_000]] }, cum = { ...t, q: 2, sales: 3_000_000 };
  assert.deepEqual(quarterlyCheck(cum, [[20262, 0.02], [20261, 0.01]], both).bad, []);
  assert.deepEqual(quarterlyCheck(cum, [[20261, 0.02], [20262, 0.01]], both).bad, ['營收']);
});

test('取整後看似相等仍查出原始營收超標，正負 2% 邊界不變', () => {
  const t = { year: 115, q: 1, sales: 1_000_000 };
  const check = sales => quarterlyCheck(t, [[20261, 0.01]], { q: [[20261, sales]] }).bad;
  for (const sales of [980_000, 1_020_000]) assert.deepEqual(check(sales), []);
  for (const sales of [979_999, 1_020_001]) assert.deepEqual(check(sales), ['營收']);
  assert.deepEqual(quarterlyCheck(t, [[20261, 0.1]], { q: [[20261, 10_000_000]] }).bad, ['營收']);
  assert.deepEqual(quarterlyCheck({ ...t, sales: 0 }, [[20261, 0]], { q: [[20261, 1]] }).bad, ['營收']);
  assert.deepEqual(quarterlyCheck({ ...t, sales: -120_000 }, [[20261, 0]], { q: [[20261, -120_000]] }).bad, []);
});

test('金融業以完整三個月補季營收，末季以官方累計反推時仍核對顯示但註明欠獨立來源', () => {
  const t = { year: 115, q: 1, sales: 1_200_000 }, bank = { q: [[20261, null]], rev: [[202601, 300_000], [202602, 400_000], [202603, 500_000]] };
  assert.deepEqual(quarterlyCheck(t, [[20261, 0.01]], bank), { checked: true, bad: [], missing: [] });
  assert.deepEqual(quarterlyCheck(t, [[20261, 0.01]], { ...bank, rev: bank.rev.slice(1) }).bad, ['營收']);
  const cum = { ...t, q: 2, sales: 2_400_000 }, q = [[20261, 0.01], [20262, 0.01]];
  assert.deepEqual(quarterlyCheck(cum, q, bank), { checked: false, bad: [], missing: ['營收（末季由累計推回）'] });
  assert.deepEqual(quarterlyCheck(cum, [q[0], [20262, 0.02]], bank), { checked: true, bad: ['營收'], missing: [] });
  assert.deepEqual(quarterlyCheck(cum, q, { q: [[20261, 1_200_000], [20261, 1_200_000]] }).bad, ['營收']);
});

test('分割與減資事件直接對照兩頁，不依漲跌幅推測，也不混淆空陣列和缺省', () => {
  const sp = [[s.asOf, 0.5]];
  valid(r, s, { ...k, sp: [] });
  valid({ ...r, sp }, s, { ...k, sp });
  assert.ok(pairedErrors(r, s, { ...k, sp }).includes('分割與減資紀錄'));
  assert.ok(pairedErrors({ ...r, sp }, s, { ...k, sp: [[s.asOf, 2]] }).includes('分割與減資紀錄'));
});
