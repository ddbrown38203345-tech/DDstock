// ETF 分類與長期成績、每個月存一筆、個股比較
import test from 'node:test'; import assert from 'node:assert/strict';
import { GROUPS, AVOID, cashYield, groupOf, track, yieldOf, median, summary, dca, irr } from '../web/core/etf.js';
import { align, best, daily, parseIds, peers } from '../web/core/vs.js';
import { analyze, etfKind, BROAD } from '../web/core/stock.js';
import { parseEtf } from '../lib/providers.mjs';
import { rng, walk, weekdaysBack } from '../lib/demo.mjs';

const near = (a, b, e = 0.05) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`), D = weekdaysBack('2026-12-24', 1400), at = f => D.map((d, i) => { const p = f(i, d); return [d, p, p, p, p, 1000]; });

test('分類：代號最後一個字最準，再看官方類型，最後才看名稱；外幣版不重複算', () => {
  const G = { '0050': ['元大台灣50', 'broad'], '00631L': ['元大台灣50正2', 'lev'], '00632R': ['元大台灣50反1', 'inv'], '00635U': ['期元大S&P黃金', 'fut'], '00679B': ['元大美債20年', 'bond'], '00878': ['國泰永續高股息', 'div'], '00646': ['元大S&P500', 'world'], '00881': ['國泰台灣科技龍頭', 'theme'], '00980A': ['主動野村臺灣優選', 'active'], '00625K': ['富邦上証+R', ''] };
  for (const [id, [name, g]] of Object.entries(G)) assert.equal(groupOf(id, name), g, id); assert.equal(groupOf('00770', '國泰北美科技', '國外成分證券指數股票型基金'), 'world'); assert.equal(groupOf('00999', '某某全球品牌高股息', '國內成分證券指數股票型基金'), 'div', '官方說是國內成分就不看名稱');
  for (const g of Object.values(GROUPS)) assert.ok(g[0] && g[1].length > 8); for (const g of AVOID) assert.ok(GROUPS[g]); for (const id of BROAD) assert.equal(groupOf(id), 'broad'); assert.ok(!/穩賺|保證|必賺/.test(JSON.stringify(GROUPS)));
});
test('官方基本資料：代號、類型、追蹤指數、單位數；定期定額排行併進來', () => {
  const r = parseEtf([{ 出表日期: '1151224', 基金代號: '0050', 基金類型: '國內成分證券指數股票型基金', '標的指數/追蹤指數名稱': '臺灣50指數', 上市日期: '0920630', 發行單位數: '1,000' }], []); assert.equal(r.at, '2026-12-24'); assert.ok(r.rows['0050'][0].includes('國內成分')); assert.ok(JSON.stringify(r.rows['0050']).includes('50指數')); assert.deepEqual(Object.keys(parseEtf([], []).rows), []);
});
test('長期成績：每年平均用複利算，最深跌從高點算起；不滿五年要講明', () => {
  const y = i => (Date.parse(D[i]) - Date.parse(D[0])) / 864e5 / 365.25, up = track(at(i => 100 * 1.1 ** y(i))); near(up.r1, 10); near(up.r3, 10); near(up.r5, 10); assert.equal(up.dd, 0); assert.equal(up.full, true);
  const dip = track(at((i, d) => d >= '2026-06-01' && d < '2026-07-01' ? 60 : 100)); assert.equal(dip.dd, -40); const young = track(at(() => 100).slice(-300)); assert.deepEqual([young.r1, young.r3, young.r5, young.full], [0, null, null, false]);
});
test('個股殖利率：官方把股票股利也算進去，近一年有配股的改用實際配的現金', () => { const T = '2026-12-24', d = (day, c, k, x) => [day, c, k, 0, ...(x ? [x] : [])]; assert.equal(cashYield(165.98, [d('2026-08-14', 0, 3.157), d('2026-09-21', 0.0485, 0)], 19.05, T), 0.3); assert.equal(cashYield(9.5, [d('2026-08-14', 0, 0.1)], 50, T), 0, '只配股不配現金就是 0'); assert.equal(cashYield(4.2, [d('2026-07-16', 2.5, 0)], 60, T), 4.2, '沒有配股用官方的'); assert.equal(cashYield(4.2, [d('2024-08-14', 1, 0.5)], 60, T), 4.2, '很久以前的配股不算'); assert.equal(cashYield(undefined, [], 60, T), null); });
test('殖利率：只算最近一年，分割前的配息要換算；沒配過就是空的', () => { const v = yieldOf([['2026-12-01', 1, 0, 0], ['2026-01-05', 4, 0, 0, 0.25], ['2025-12-01', 9, 0, 0], ['2027-01-05', 9, 0, 0]], 50, '2026-12-24'); assert.deepEqual(v, { n: 2, yd: 4 }); assert.deepEqual(yieldOf([], 50, '2026-12-24'), { n: 0, yd: null }); assert.equal(yieldOf([['2026-12-01', 1]], 0, '2026-12-24').yd, null); });
test('各類的中間值：滿五年的不到三檔就不下結論', () => { assert.equal(median([3, null, 1, 2]), 2); assert.equal(median([1, 2, 3, 4]), 2.5); assert.equal(median([]), null); const r = (g, r5) => ({ g, r5, dd: -10, r1: 1, r3: 2, yd: 3 }), s = summary([r('div', 5), r('div', 9), r('div', 7), r('lev', 1), r('lev', null)]); assert.deepEqual(s.map(x => [x.g, x.n, x.n5, x.r5]), [['div', 3, 3, 7], ['lev', 2, 1, null]]); });
test('每個月存一筆：股價不動時只賠手續費和稅，一路漲時賺的比單筆少；最慘的時候有記下來', () => {
  const one = D.map(() => 1), f = dca(at(() => 100), one, { from: '2025-01-01', amt: 5000 }); assert.equal(f.n, 24); assert.equal(f.put, 120000); near(f.v / f.put, (1 - 0.001425 - 0.001) / 1.001425, 1e-6); assert.ok(f.irr < 0 && f.irr > -1); assert.equal(f.rows.at(-1)[0], '2026-12-24'); assert.equal(f.rows.length, 24);
  const y = i => (Date.parse(D[i]) - Date.parse(D[0])) / 864e5 / 365.25, g = dca(at(i => 100 * 1.2 ** y(i)), one, { from: '2022-01-01', rate: 0, tax: 0 }); near(g.irr, 20, 0.3); assert.ok(g.v / g.put < 1.2 ** 5);
  const crash = dca(at((i, d) => d >= '2026-03-02' && d < '2026-04-01' ? 50 : 100), one, { from: '2025-01-01' }); assert.ok(crash.low.r < -40); assert.ok(crash.low.d >= '2026-03-02' && crash.low.d < '2026-04-01'); assert.ok(crash.low.lose < 0); assert.equal(dca(at(() => 1), one, { from: '2030-01-01' }), null);
  // 分割：價格變四分之一、還原係數補回來，結果不受影響
  const s = at((i, d) => d >= '2026-06-18' ? 25 : 100), fac = D.map(d => d >= '2026-06-18' ? 1 : 0.25); near(dca(s, fac, { from: '2025-01-01' }).v, f.v, 1);
});
test('分批投入的平均年報酬：放一年賺一成就是 10%；不到一年不換算', () => { near(irr([['2025-12-24', 1000]], '2026-12-24', 1100), 10, 0.1); near(irr([['2024-12-24', 1000], ['2025-12-24', 1000]], '2026-12-24', 1210 + 1100), 10, 0.1); assert.equal(irr([['2026-06-24', 1000]], '2026-12-24', 1100), null); assert.equal(irr([], '2026-12-24', 1), null); });
test('槓桿和反向 ETF 一律算高風險，也不會叫人買', () => {
  assert.deepEqual(['00631L', '00632R', '00635U', '00679B', '00980A', '0050', '2330'].map(etfKind), ['lev', 'inv', 'fut', 'bond', 'active', 'etf', '']); const b = walk(rng(5), weekdaysBack('2026-12-24', 400), 20, 0.004).map(r => [...r]);
  for (const kind of ['lev', 'inv', 'uslev']) { const a = analyze({ bars: b, kind, level: 3 }); assert.ok(a.ok); assert.ok(a.risk >= 65); assert.equal(a.riskLabel, '高'); assert.equal(a.act, 'avoid'); assert.equal(a.levels.buyLow, null); } assert.ok(analyze({ bars: b, kind: 'etf', level: 3 }).risk < 65);
});

// ── 個股比較 ──
const B = (from, ps) => ps.map((p, i) => [D[D.indexOf(from) + i], p, p, p, p, 1]);
test('放在同一個起點比漲跌：日期對不上時沿用前一天，晚上市的從自己第一天算', () => {
  const s = D[1000], a = B(s, [100, 110, 121, 99]), b = B(s, [50, 55]), c = B(D[1002], [10, 12]), r = align([{ id: 'a', bars: a }, { id: 'b', bars: b }, { id: 'c', bars: c }], s);
  assert.deepEqual(r.rows.map(x => x.slice(1).map(v => v == null ? null : +v.toFixed(1))), [[0, 0, null], [10, 10, null], [21, 10, 0], [-1, 10, 20]]); assert.deepEqual(r.stat.map(x => x.late), [null, null, D[1002]]); near(r.stat[0].dd, (99 / 121 - 1) * 100, 1e-9); assert.equal(align([{ id: 'a', bars: a.slice(0, 1) }], s), null); assert.equal(align([], s), null);
});
test('每天漲跌的數列長度一樣；缺的日子算沒漲跌', () => { const a = B(D[1000], [100, 110, 121]), v = daily([a, [a[0], a[2]].map(b => [...b])], 5); assert.deepEqual(v.map(x => x.length), [2, 2]); near(v[0][0], 0.1, 1e-9); assert.equal(v[1][0], 0); near(v[1][1], 0.21, 1e-9); assert.deepEqual(daily([]), []); });
test('標出比較好的那一格：越大越好、越小越好；一樣、沒得比、不該比的都不標', () => { assert.deepEqual(best([1, 3, null], 1), [false, true, false]); assert.deepEqual(best([1, 3, null], -1), [true, false, false]); assert.deepEqual(best([2, 2], 1), [false, false]); assert.deepEqual(best([2, null], 1), [false, false]); assert.deepEqual(best([1, 2], 0), [false, false]); assert.deepEqual(best([3, 3, 1], 1), [true, true, false], '並列都標'); });
test('網址裡的代號：去掉不認得的和重複的，最多四檔', () => { const ok = x => /^\d{4}$|^NVDA$/.test(x); assert.deepEqual(parseIds('2330, 2454,2330,xxx,nvda,2317,2303', ok), ['2330', '2454', 'NVDA', '2317']); assert.deepEqual(parseIds('', ok), []); assert.deepEqual(parseIds(null, ok), []); });
test('同類股票：先找同族群，沒有族群找同產業，市值大的先', () => { const R = [{ id: '1', th: 'foundry x', ind: '半導體業', cap: 9 }, { id: '2', th: 'foundry', ind: '半導體業', cap: 5 }, { id: '3', th: 'x foundry', ind: '半導體業', cap: 7 }, { id: '4', th: '', ind: '半導體業', cap: 99 }, { id: '5', th: '', ind: 'ETF', cap: 1 }, { id: '6', th: '', ind: 'ETF', cap: 1 }]; assert.deepEqual(peers(R[0], R), ['3', '2']); assert.deepEqual(peers(R[3], R, 1), ['1']); assert.deepEqual(peers(R[4], R), []); assert.deepEqual(peers(null, R), []); });
