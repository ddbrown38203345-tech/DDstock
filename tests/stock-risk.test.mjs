import test from 'node:test'; import assert from 'node:assert/strict';
import { CHIP, chipLevel, chipTable, qualify, analyze, riskParts, streak, isCyclic } from '../web/core/stock.js';
import { onTick, positionSize, recover, replay, beta } from '../web/core/risk.js';
import { rng, walk, weekdaysBack } from '../lib/demo.mjs';
const good = { industry: '半導體業', pe: 18, epsTTM: 5, opIncome: 9e8, preTax: 1e9, netIncome: 8e8, rev: 5e8, revCumYoY: 12 };
const fail = q => q.list.filter(c => c.ok !== true).map(c => c.id);
test('兩大條件：合格公司通過', () => assert.equal(qualify(good).pass, true));
test('兩大條件：各種不合格都會被刷掉並說明原因', () => {
  assert.deepEqual(fail(qualify({ ...good, pe: 40 })), ['pe']); assert.deepEqual(fail(qualify({ ...good, pe: null, epsTTM: -1 })), ['pe', 'eps']); assert.deepEqual(fail(qualify({ ...good, opIncome: -1e8 })), ['op', 'nonop']);
  assert.deepEqual(fail(qualify({ ...good, opIncome: 3e8 })), ['nonop']); assert.deepEqual(fail(qualify({ ...good, revCumYoY: -3 })), ['rev']); assert.deepEqual(fail(qualify({ ...good, rev: 1e6 })), ['size']); assert.equal(qualify({ ...good, pe: 40 }, { maxPE: 45 }).pass, true);
});
test('缺資料視為未通過，不會默默放行', () => { const q = qualify({}); assert.equal(q.pass, false); assert.equal(q.missing, true); });
test('金融業不看營業利益，改看稅後淨利', () => { assert.equal(qualify({ ...good, industry: '金融保險業', opIncome: null, preTax: null }).pass, true); assert.equal(qualify({ ...good, industry: '金融保險業', opIncome: null, netIncome: -1 }).pass, false); });
test('不符合的原因帶數字：看得出少了多少；沒成長和衰退分開講', () => { assert.equal(qualify({ ...good, revCumYoY: -5.43 }).why, '今年營收比去年少 5.4%'); assert.equal(qualify({ ...good, revCumYoY: 0 }).why, '今年營收沒有成長'); assert.equal(qualify(good).why, ''); });
test('金融業的月營收含投資損益，不拿來判斷成長；體質分數其餘三項照比例算滿分', () => {
  const f = { ...good, industry: '金融保險業', pe: 12, opIncome: null, preTax: null, revCumYoY: -5.4, revYoY: -30 }, q = qualify(f), b = walk(rng(3), weekdaysBack('2026-12-24', 400), 50, 0.01), basic = o => analyze({ bars: b, level: 3, fund: o }).basic; assert.equal(q.pass, true); assert.match(q.list.find(c => c.id === 'rev').detail, /不適用/);
  assert.equal(Math.round(basic(f)), 100); assert.equal(basic(f), basic({ ...f, revCumYoY: 80, revYoY: 80 }), '營收高低不影響'); assert.ok(basic({ ...f, netIncome: -1 }) < 80); assert.ok(basic({ ...good, pe: 12 }) < 100, '一般公司照原本的算法');
});
test('風險分數就是三項相加，個股頁列出來的和總分對得上', () => {
  const D = weekdaysBack('2026-12-24', 400); for (let k = 0; k < 30; k++) { const a = analyze({ bars: walk(rng(k), D, 50, 0.01 + k / 900), level: 3 }), p = riskParts(a), sum = p.vol + p.mdd + p.far; assert.ok(Math.abs(a.risk - Math.min(100, Math.max(5, sum))) < 1e-9, `${a.risk} ≠ ${sum}`); assert.ok(p.vol >= 0 && p.mdd >= 0 && p.mdd <= 30 && p.far >= 0 && p.far <= 25); }
  assert.deepEqual(riskParts({ vol: 70, mdd: -50, d60: 40 }), { vol: 45, mdd: 30, far: 25 }); assert.deepEqual(riskParts({ vol: 10, mdd: 0, d60: -20 }), { vol: 0, mdd: 0, far: 0 }, '跌到季線下方不算追高');
});
test('指數的說明寫「指數」，不寫「股價」', () => { const b = walk(rng(5), weekdaysBack('2026-12-24', 400), 50, 0.01), say = kind => analyze({ bars: b, level: 3, kind }).reasons.tech.map(r => r[1]).join(); assert.match(say('index'), /指數在月線之/); assert.doesNotMatch(say('index'), /股價/); assert.match(say(''), /股價在月線之/); });
test('連續買賣超天數', () => { assert.equal(streak([[0, 1], [0, -2], [0, 3], [0, 4]], 1), 2); assert.equal(streak([[0, 5], [0, -2], [0, -1]], 1), -2); assert.equal(streak([[0, 5], [0, 0]], 1), 0); });
test('個股分析：停損距離在 4%～12%，紅燈時不會叫人買', () => {
  const D = weekdaysBack('2026-12-24', 400); let buys = 0;
  for (let k = 0; k < 40; k++) { const b = walk(rng(k), D, 50, 0.02), g = analyze({ bars: b, level: 3 }), r = analyze({ bars: b, level: 0 }), s = 1 - g.levels.stop / g.close; assert.ok(s >= 0.0399 && s <= 0.1201); assert.ok(g.score >= 0 && g.score <= 100 && g.risk >= 0 && g.risk <= 100); if (g.act === 'buy') { buys++; assert.equal(r.act, 'watch'); const at = f => analyze({ bars: b, level: 3, flags: [f] }).act; assert.equal(at({ k: 'fresh', from: D.at(-20) }), 'watch', '剛掛牌不久的最多只給觀察'); assert.equal(at({ k: 'punish', from: D.at(-2), to: '2027-01-05', min: 5 }), 'avoid', '處置中的先避開'); } assert.notEqual(r.act, 'buy'); }
  assert.ok(buys > 0); assert.equal(analyze({ bars: walk(rng(1), D.slice(0, 40), 50, 0.02) }).ok, false);
});
test('部位試算：停損時賠的錢不超過設定，三個上限取最小', () => {
  const r = positionSize({ capital: 1e6, riskPct: 1, entry: 100, stop: 92, maxPct: 50 }); assert.ok(r.loss <= 1e4 && r.loss > 9.9e3); assert.equal(r.limit, '每筆最多賠 1%');
  assert.equal(positionSize({ capital: 1e6, entry: 100, stop: 99, maxPct: 20 }).shares, 2000); assert.equal(positionSize({ capital: 1e6, entry: 100, stop: 92, exposureMax: 10, invested: 2e5 }).shares, 0); assert.equal(positionSize({ capital: 1e6, entry: 100, stop: 100 }).ok, false); assert.equal(positionSize({}).ok, false);
});
test('回本幅度', () => { assert.equal(recover(50), 100); assert.equal(Math.round(recover(60)), 150); });
test('出場回放：漲 50% 再跌 60%，移動停利保住獲利、抱著不動大賠', () => {
  const D = weekdaysBack('2026-12-24', 200), px = i => i < 100 ? 100 : i < 130 ? 100 + (i - 100) * 1.7 : Math.max(40, 150 - (i - 130) * 1.9), b = D.map((d, i) => [d, px(i), px(i) * 1.005, px(i) * 0.995, px(i), 1000]), r = replay(b, D[100], null), get = id => r.results.find(x => x.id === id);
  assert.ok(r.peak.pct > 49); assert.ok(get('hold').pct < -55); assert.ok(get('trail15').pct > 20); assert.ok(get('trail15').exit > r.peak.date); assert.ok(get('stop8').pct < 0 && get('stop8').pct > -15); assert.equal(replay(b, '2030-01-01'), null);
});
test('出場回放的固定停損：盤中碰到就賣，跳空跌破用開盤價，跌停鎖死等打開', () => { const D = weekdaysBack('2026-12-24', 60), run = fix => { const r = replay(D.map((d, i) => [d, ...(fix[i] || [100, 101, 99, 100]), 1000]), D[20], 100).results.find(x => x.id === 'stop8'); return [r.held, r.exit, Math.round(r.price * 100) / 100]; }; assert.deepEqual(run({ 30: [98, 99, 90, 97] }), [false, D[30], 92]); assert.deepEqual(run({ 30: [88, 90, 87, 89] }), [false, D[30], 88]); assert.deepEqual(run({ 30: [90, 90, 90, 90], 31: [82, 85, 81, 84] }), [false, D[31], 82]); assert.equal(run({})[0], true); });
test('連動程度：漲跌是大盤兩倍時約等於 2，資料太短不估', () => { const d = Array.from({ length: 120 }, (_, i) => `2026-${String(1 + Math.floor(i / 28)).padStart(2, '0')}-${String(1 + i % 28).padStart(2, '0')}`), r = d.map((_, i) => ((i * 7) % 11 - 5) / 500); let a = 100, b = 100; const A = [], B = []; d.forEach((x, i) => { a *= Math.exp(2 * r[i]); b *= Math.exp(r[i]); A.push([x, a, a, a, a, 1]); B.push([x, b, b, b, b, 1]); }); assert.ok(Math.abs(beta(A, B) - 2) < 1e-6); assert.equal(beta(A.slice(0, 40), B), null); });
test('循環股提醒：看族群、產業，或營收翻倍但本益比極低', () => { assert.ok(isCyclic({ themes: ['mem'] })); assert.ok(isCyclic({ industry: '航運業' })); assert.ok(!isCyclic({ themes: ['robot'], industry: '航運業' })); assert.ok(isCyclic({ themes: ['icd'], pe: 4.6, revYoY: 301 })); assert.ok(!isCyclic({ themes: ['icd'], pe: 13, revYoY: 10 })); assert.ok(!isCyclic({ themes: ['server'], pe: null, revYoY: 200 })); });
test('再穩的股票也不會顯示零風險', () => { const b = walk(rng(3), weekdaysBack('2026-12-24', 400), 50, 0.0005); assert.equal(Math.round(analyze({ bars: b, level: 3 }).risk), 5); assert.equal(analyze({ bars: b, level: 3, turnover: 5e6 }).risk, 40, '一天成交 500 萬元，賣不掉也是風險'); assert.equal(Math.round(analyze({ bars: b, level: 3, turnover: 2e7 }).risk), 5); });

test('籌碼一句話：近 5 天外資加投信占成交量，分成五級', () => {
  assert.deepEqual([10, 9.9, 3, 2.9, -2.9, -3, -9.9, -10, null, NaN].map(chipLevel), [2, 1, 1, 0, 0, -1, -1, -2, null, null]); for (const v of [2, 1, 0, -1, -2]) assert.ok(CHIP[v]);
  // 每天成交 1,000 張；外資前 20 天各賣 100 張、最近 5 天各買 100 張，投信每天買 20 張
  const days = Array.from({ length: 25 }, (_, i) => new Date(Date.UTC(2026, 10, 2) + i * 864e5).toISOString().slice(0, 10)), bars = days.map(d => [d, 10, 11, 9, 10, 1e6]), chip = { f: days.map((_, i) => i < 20 ? -100 : 100), t: days.map(() => 20), d: days.map(() => 0) }, r = chipTable(chip, bars), by = k => r.rows.find(x => x.k === k);
  assert.deepEqual([r.d, r.net, r.pct, r.lv], [days.at(-1), 600, 12, 2]); assert.deepEqual([by('f').d1, by('f').d5, by('f').d20, by('f').run], [100, 500, -1000, 5]); assert.equal(by('t').run, 25); assert.equal(by('d').run, 0);
  // 法人比股價晚一天出來：用有資料的那一天，不會多算一天的成交量；沒有法人資料就沒有表
  const late = chipTable({ ...chip, f: [...chip.f.slice(0, 24), null], t: [...chip.t.slice(0, 24), null], d: [...chip.d.slice(0, 24), null] }, bars); assert.equal(late.d, days[23]); assert.equal(+late.pct.toFixed(6), (100 * 4 - 100 + 20 * 5) / 5000 * 100); assert.equal(chipTable({}, bars), null); assert.equal(chipTable(null, bars), null);
});
test('金額小的時候，每次最低 20 元的手續費也要算進去', () => {
  const o = { capital: 10000, entry: 100, stop: 95, min: 20 }, r = positionSize({ ...o, maxPct: 100 }), cost = q => q * 5 + Math.max(20, q * 100 * 0.001425) + Math.max(20, q * 95 * 0.001425) + q * 95 * 0.003;
  assert.equal(r.shares, 11); assert.ok(cost(11) <= 100 && cost(12) > 100); assert.ok(Math.abs(r.loss - cost(11)) < 1e-9); assert.equal(r.small, true);
  const big = positionSize({ capital: 1e8, entry: 100, stop: 95, maxPct: 100, min: 20 }), same = positionSize({ capital: 1e8, entry: 100, stop: 95, maxPct: 100 }); assert.equal(big.shares, same.shares); assert.equal(big.small, false); assert.equal(positionSize({ capital: 1000, entry: 100, stop: 95, min: 20 }).shares, 0);
});
test('剛好在兩檔中間的價格，一律往上', () => { assert.equal(onTick(50.05), 50.1); assert.equal(onTick(50.25), 50.3); assert.equal(onTick(50.04), 50); });
