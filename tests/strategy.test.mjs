// 策略教室：買賣規則、逐筆試算、K 線型態與成績單
import test from 'node:test'; import assert from 'node:assert/strict';
import { BUY, SELL, START, RULES, RULE, PATTERNS, PATTERN, SAYINGS, GRADES, PAT_GRADES, costOf, prep, recap, trades, stateOf, stopAt, spot, structure, harmonic, tally, losing, grade, patGrade } from '../web/core/strategy.js';
import { lab, patience } from '../lib/lab.mjs'; import { rng, walk, weekdaysBack } from '../lib/demo.mjs'; import { enrich, swings } from '../web/core/indicators.js';

const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} ≠ ${b}`), days = weekdaysBack('2026-12-24', 1500), many = Array.from({ length: 6 }, (_, k) => walk(rng(11 + k), days, 60, 0.02)), X = many.map(b => prep(b));
// 一檔平的股票：每天 100 元，只在指定的日子改價格 [開, 高, 低, 收]
const flat = (n, fix = {}) => { const d = weekdaysBack('2026-12-24', n); return d.map((t, i) => [t, ...(fix[i] || [100, 101, 99, 100]), 1e6]); }, once = (i0, o0 = Infinity) => ({ in: (_, i) => i === i0, out: (_, i) => i >= o0 });

test('每條策略和型態的說明都完整，代號不重複，不保證賺錢', () => {
  assert.equal(new Set(RULES.map(r => r.id)).size, RULES.length); assert.equal(new Set(PATTERNS.map(p => p.id)).size, PATTERNS.length); assert.equal(RULE.kd.name, 'KD 低檔黃金交叉'); assert.equal(PATTERN.engU.side, 1);
  for (const r of RULES) { for (const k of ['name', 'one', 'buy', 'sell', 'why', 'trap']) assert.ok(r[k].length > 3, `${r.id} ${k}`); assert.equal(r.see.length, 3, r.id); assert.ok(!/穩賺|必賺|保證|不敗/.test(JSON.stringify(r)), r.id); }
  assert.equal(new Set([...PATTERNS, ...SAYINGS].map(p => p.id)).size, PATTERNS.length + SAYINGS.length); for (const p of SAYINGS) { assert.ok(p.name.length > 3 && p.say.length > 10 && p.def.length > 10 && Math.abs(p.side) === 1, p.id); assert.ok(!/穩賺|必賺|保證|不敗/.test(JSON.stringify(p)), p.id); }
  for (const p of PATTERNS) { assert.ok(p.book.length > 10); assert.ok(p.draw.every(([o, h, l, c]) => h >= Math.max(o, c) && l <= Math.min(o, c) && l >= 0 && h <= 10), p.id); }
});
test('每條策略都真的會出現買進訊號，也會賣出', () => { const more = Array.from({ length: 40 }, (_, k) => prep(walk(rng(11 + k), days, 60, 0.02))); for (const r of RULES) { const t = more.flatMap(x => trades(x, r)).filter(t => !t.wait); // 諧波這類型態很少見，要多看幾檔才找得到
    assert.ok(t.length >= 3, `${r.id} 只有 ${t.length} 筆`); assert.ok(t.some(t => t.why === '賣出訊號'), r.id); for (const q of t) assert.ok(q.x > q.sig && q.i === q.sig + 1 && Number.isFinite(q.r), r.id); } });
test('沒有偷看未來：把後面的資料拿掉，之前的買賣完全一樣', () => {
  for (const cut of [700, 1101]) many.forEach((b, k) => { const y = prep(b.slice(0, cut)); for (const r of RULES) { const pick = l => l.filter(t => !t.wait && !t.open && t.x < cut - 1).map(t => [t.i, t.x, t.r]); assert.deepEqual(pick(trades(y, r)), pick(trades(X[k], r)), `${r.id} ${cut}`); } for (const p of [...PATTERNS, ...SAYINGS]) for (let i = 130; i < cut; i += 7) assert.equal(!!p.at(y, i), !!p.at(X[k], i), p.id); });
});
test('波段轉折點：前後各五根都比較低才算高點，而且要等五根走完才看得到', () => {
  const h = [1, 2, 3, 4, 5, 9, 5, 4, 3, 2, 1, 2, 3, 4, 5, 6, 7], l = h.map(v => v - 1), s = swings(h, l); assert.deepEqual([s.H, s.L], [[5], [10]]); assert.deepEqual([s.nh[9], s.nh[10], s.nl[14], s.nl[15]], [0, 1, 0, 1]);
  const flatTop = swings([1, 2, 3, 4, 5, 9, 9, 4, 3, 2, 1, 0, 0], Array(13).fill(1)); assert.deepEqual(flatTop.H, [5]); // 兩根一樣高，只算第一根
});
test('趨勢結構：高低點都墊高是上升，都下移是下降', () => {
  const wave = (a, b, n = 300) => Array.from({ length: n }, (_, i) => { const p = 100 + a * i + b * Math.sin(i / 20 * 2 * Math.PI); return ['', p, p + 0.5, p - 0.5, p, 1e6]; }), d = weekdaysBack('2026-12-24', 300), of = a => prep(wave(a, 8).map((b, i) => [d[i], ...b.slice(1)])); assert.equal(structure(of(0.1), 290), 1); assert.equal(structure(of(-0.1), 290), -1);
});
test('有目標價的策略：收盤到目標、或跌破看錯的價位，隔天開盤賣', () => {
  const r = { in: (_, i) => i === 260, out: () => false, plan: () => [108, 97] }, [a] = trades(prep(flat(300, { 270: [100, 109, 99, 108.5], 271: [107, 108, 106, 107] })), r, { stop: 0 }), [b] = trades(prep(flat(300, { 270: [99, 99, 96, 96.5], 271: [96, 97, 95, 96] })), r, { stop: 0 }); assert.deepEqual([a.x, a.p1, a.why], [271, 107, '賣出訊號']); assert.deepEqual([b.x, b.p1], [271, 96]);
  assert.ok(trades(prep(flat(300, { 270: [100, 109, 99, 107] })), r, { stop: 0 })[0].open); // 盤中碰到但收盤沒到，不算
});
test('諧波型態：比例對得上才算，跌到 D 點那天才看得到', () => {
  const d = weekdaysBack('2026-12-24', 400), leg = (a, b, n) => Array.from({ length: n }, (_, i) => a + (b - a) * (i + 1) / n), D = 200 - 0.786 * 100, p = [...Array(300).fill(0).map((_, i) => 130 - 0.1 * i), ...leg(100, 200, 20), ...leg(200, 138.2, 14), ...leg(138.2, 170, 12), ...leg(170, D, 14)], b = p.map((v, i) => [d[i], v, v + 0.4, v - 0.4, v, 1e6]), x = prep(b), i = p.length - 1, z = harmonic(x, i);
  assert.equal(z?.name, '加特利'); assert.equal(harmonic(x, i - 6), null); const q = p.map((v, k) => k >= 334 ? v - 25 : v), y = prep(q.map((v, k) => [d[k], v, v + 0.4, v - 0.4, v, 1e6])); assert.equal(harmonic(y, i), null);
});
test('隔天開盤成交，並扣掉手續費和證交稅', () => { const x = prep(flat(300, { 261: [102, 103, 100, 101], 271: [110, 112, 108, 111] })), [t] = trades(x, once(260, 270), { stop: 0 }); assert.equal(t.i, 261); assert.equal(t.x, 271); assert.deepEqual([t.p0, t.p1], [102, 110]); near(t.r, 110 * (1 - SELL) / (102 * (1 + BUY)) - 1); });
test('停損：盤中碰到就用停損價；跳空開在停損下面，用開盤價', () => {
  const [a] = trades(prep(flat(300, { 265: [99, 99, 90, 92] })), once(260), { stop: 0.05 }); near(a.p1, 95); assert.equal(a.why, '停損'); const [b] = trades(prep(flat(300, { 265: [93, 94, 92, 93] })), once(260), { stop: 0.05 }); assert.equal(b.p1, 93);
  assert.ok(trades(prep(flat(300, { 265: [99, 99, 90, 92] })), once(260), { stop: 0 })[0].open); near(stopAt(100, 1), 0.96); near(stopAt(100, 3), 0.925); near(stopAt(100, 9), 0.88); near(stopAt(100, 9, 0.08), 0.92); assert.equal(stopAt(100, 9, 0), 0);
});
test('等收盤才停損：盤中刺破又拉回不賣，收盤跌破才在隔天開盤賣', () => { const x = prep(flat(300, { 265: [99, 99, 90, 97], 268: [96, 96, 92, 93], 269: [90, 92, 89, 91] })), [a] = trades(x, once(260), { stop: 0.05 }), [b] = trades(x, once(260), { stop: 0.05, late: true }); assert.equal(a.x, 265); near(a.p1, 95); assert.deepEqual([b.x, b.p1, b.why], [269, 90, '停損']); });
test('開盤就漲停：買不到，放棄；跌停鎖死：賣不掉，等到打開', () => {
  assert.equal(trades(prep(flat(300, { 261: [110, 110, 110, 110] })), once(260)).length, 0); const lock = { 265: [90, 90, 90, 90], 266: [81, 81, 81, 81], 267: [76, 80, 74, 78] }, [t] = trades(prep(flat(300, lock)), once(260), { stop: 0.05 }); assert.equal(t.x, 267); assert.equal(t.p1, 76);
  const [u] = trades(prep(flat(300, { 271: [90, 90, 90, 90], 272: [85, 88, 84, 86] })), once(260, 270), { stop: 0 }); assert.equal(u.x, 272); assert.equal(u.p1, 85); assert.equal(trades(prep(flat(300, { 261: [110, 110, 110, 110] })), once(260), { cap: 0 }).length, 1); // 美股沒有漲跌幅限制
});
test('今天的狀態：剛出現訊號、還抱著、今天該賣、空手', () => {
  const x = prep(flat(300)), s = r => stateOf(trades(x, r, { stop: 0 }), x); assert.equal(s(once(299)).k, 'buy'); assert.equal(s(once(260)).k, 'hold'); assert.equal(s(once(260, 299)).k, 'sell'); assert.equal(s(once(260, 270)).k, 'none'); assert.equal(s(once(-1)).k, 'none'); assert.ok(trades(x, once(299))[0].k > 0.85);
});
test('統計：勝率、平均、最慘的一段，還有通常會連輸幾次', () => { const t = tally([0.1, -0.05, 0.2, -0.1]); assert.equal(t.win, 0.5); near(t.avg, 0.0375); near(t.up, 0.15); near(t.dn, -0.075); assert.equal(t.worst, -0.1); assert.equal(tally([]).n, 0); assert.ok(losing(0.25) > losing(0.6)); assert.equal(losing(1), 0); assert.equal(losing(0), 50); });
test('評價：差距夠大、不像運氣、前後兩半都成立，才算有優勢', () => {
  const g = (edge, t, h1 = edge, h2 = edge, n = 5000) => grade({ edge, t, h1, h2, n }); assert.equal(g(0.01, 2.5), 'good'); assert.equal(g(0.004, 2.5), 'small'); assert.equal(g(0.01, 1.5), 'none'); assert.equal(g(0.01, 3, -0.01, 0.03), 'none'); assert.equal(g(-0.01, -4), 'bad'); assert.equal(g(-0.001, -2.2), 'none'); assert.equal(g(0.01, 3, 0.01, 0.01, 50), 'none'); assert.equal(g(0.01, NaN), 'none');
  assert.equal(patGrade({ side: 1, gap: 0.01, t: 3, n: 500 }), 'good'); assert.equal(patGrade({ side: -1, gap: 0.01, t: 3, n: 500 }), 'bad'); assert.equal(patGrade({ side: 1, gap: 0.01, t: 1, n: 500 }), 'none'); assert.ok(GRADES.good && PAT_GRADES.bad);
});
test('K 線型態：只找最近幾根，畫在對的那一天', () => { const x = X[0], s = spot(x, 200); assert.ok(s.length > 5); assert.ok(s.every(([i, l]) => i >= x.n - 200 && l.length && l.every(p => p.at(x, i)))); });
test('成績單：欄位完整，今天的清單都是真的有訊號的股票，同樣的輸入結果一樣', () => {
  const D = weekdaysBack('2026-12-24', 1000), S = Array.from({ length: 40 }, (_, k) => [String(1101 + k), walk(rng(50 + k), D, 60, 0.02)]), go = () => { const Z = lab(D, D.map(() => 2)); for (const [id, b] of S) Z.add(id, b, b, enrich(b), { name: '股' + id }); return Z.done({ etf: S[0][1], long: [['甲', S[1][1]]] }); }, r = go();
  assert.equal(r.n, 40); assert.equal(r.asOf, '2026-12-24'); assert.equal(r.rules.length, RULES.length); assert.equal(r.pats.length, PATTERNS.length); assert.deepEqual(r.says.map(p => p.id), SAYINGS.map(p => p.id)); assert.ok(r.says.every(p => PAT_GRADES[p.grade] && p.d10.length === 4)); assert.deepEqual(r.ways.map(w => w.id), ['etf', 'etfl', 'etfy']);
  for (const z of r.rules) { assert.ok(z.n > 0 && z.win >= 0 && z.win <= 100 && z.up > 0 && z.dn < 0 && z.worst <= z.p5 && GRADES[z.grade], z.id); assert.equal(z.port.cagr.length, 3); assert.ok(z.port.cagr[1] <= z.port.cagr[0] && z.port.cagr[0] <= z.port.cagr[2] && z.port.mdd < 0); for (const id of z.now) { const x = prep(S.find(s => s[0] === id)[1]); assert.equal(stateOf(trades(x, RULE[z.id]), x).k, 'buy'); } }
  assert.ok(r.rules.every(z => z.late.worst <= z.late.p5)); for (const k of ['now', 'late']) assert.ok(r.cut[k][0] > 0 && r.cut[k][1] < 0 && r.cut[k][2] <= r.cut[k][1], k);
  assert.ok(!JSON.stringify(r).includes('NaN')); assert.deepEqual(go(), r);
});
test('興櫃時期沒有漲跌幅限制，不算進成績；成交太少的也不算', () => { const D = weekdaysBack('2026-12-24', 1000), b = walk(rng(3), D, 60, 0.02), run = (on, thin) => { const Z = lab(D), raw = thin ? b.map(x => [...x.slice(0, 5), 1000]) : b; Z.add('1101', b, raw, enrich(b), { on }); return Z.done().rules.reduce((s, r) => s + r.n, 0); }; const all = run(''), late = run(D[700]); assert.ok(late > 0 && late < all * 0.6); assert.equal(run('', true), 0); });
test('抱多久才不容易賠：一路上漲的一定都賺，一路下跌的都賠', () => { const D = weekdaysBack('2026-12-24', 1500), up = patience(D.map((d, i) => [d, 0, 0, 0, 100 * 1.001 ** i, 0]), [1, 3]), dn = patience(D.map((d, i) => [d, 0, 0, 0, 100 * 0.999 ** i, 0]), [1, 3]); assert.deepEqual(up.once.map(r => r.slice(0, 2)), [[1, 100], [3, 100]]); assert.deepEqual(dn.once.map(r => r[1]), [0, 0]); assert.deepEqual(dn.dca.map(r => r[1]), [0, 0]); assert.equal(patience(D.slice(0, 200).map(d => [d, 0, 0, 0, 1, 0])).once.length, 0); });
test('單一檔的成績：連續照做的報酬是每一筆乘起來，和從頭抱到尾用同樣的成本比', () => {
  const x = prep(flat(300, { 261: [102, 103, 100, 101], 271: [110, 112, 108, 111], 280: [100, 101, 99, 100], 290: [90, 91, 89, 90] })), T = trades(x, { in: (_, i) => i === 260 || i === 279, out: (_, i) => i === 270 || i === 289 }, { stop: 0, cap: 0 }), q = recap(T, x, { cap: 0 });
  assert.deepEqual([q.n, q.win], [2, 1]); near(q.sum, (1 + T[0].r) * (1 + T[1].r) - 1, 1e-9); near(q.hold, 100 * (1 - SELL) / (x.o[START + 1] * (1 + BUY)) - 1, 1e-9); assert.equal(q.from, x.d[START + 1]); assert.equal(recap([], x).n, 0); assert.equal(recap([], x).sum, 0);
});
test('各種標的用自己的成本：ETF 的證交稅是千分之一，美股沒有漲跌停，指數不算成本', () => { near(costOf('etf').sell, 0.001425 + 0.001); assert.equal(costOf('us').cap, 0); assert.deepEqual([costOf('index').buy, costOf('index').sell, costOf('index').cap], [0, 0, 0]); assert.deepEqual(costOf('stock'), {}); });
test('停牌或沒人成交的日子，買不到也賣不掉；整檔沒有量的指數不受影響', () => {
  const N = START + 20, i = START + 5, halt = (b, ...at) => { for (const j of at) b[j] = [b[j][0], b[j - 1][4], b[j - 1][4], b[j - 1][4], b[j - 1][4], 0]; return b; }, go = (b, r) => trades(prep(b), r, { from: START, stop: 0 });
  assert.equal(go(flat(N), once(i)).length, 1); assert.equal(go(halt(flat(N), i + 1), once(i)).length, 0, '隔天停牌，買不到'); const [t] = go(halt(flat(N, { [i + 7]: [90, 91, 89, 90] }), i + 5, i + 6), once(i, i + 4)); assert.equal(t.x, i + 7, '等到恢復交易那天才賣得掉'); assert.equal(t.p1, 90, '賠多少照恢復交易的價格算');
  const ix = flat(N).map(b => [b[0], 100, 100, 100, 100, 0]); assert.equal(go(ix, once(i)).length, 1, '指數沒有量，照常算');
});
test('跌停鎖死好幾天，等到能賣時已經跌破停損，要算停損', () => {
  const N = START + 20, i = START + 5, fix = {}; let c = 100; for (let k = 2; k <= 5; k++) { c *= 0.9; fix[i + k] = [c, c, c, c]; } fix[i + 6] = [c * 0.92, c * 0.95, c * 0.9, c * 0.93]; const b = flat(N, fix), [t] = trades(prep(b), once(i, i + 1), { from: START }); assert.equal(t.x, i + 6); assert.equal(t.why, '停損'); assert.equal(t.p1, c * 0.92);
  const [n] = trades(prep(flat(N)), once(i, i + 3), { from: START }); assert.equal(n.why, '賣出訊號');
});
