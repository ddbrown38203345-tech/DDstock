import test from 'node:test'; import assert from 'node:assert/strict';
import { qualify, analyze, streak, isCyclic } from '../web/core/stock.js';
import { positionSize, recover, replay, beta, cost } from '../web/core/risk.js';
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
test('連續買賣超天數', () => { assert.equal(streak([[0, 1], [0, -2], [0, 3], [0, 4]], 1), 2); assert.equal(streak([[0, 5], [0, -2], [0, -1]], 1), -2); assert.equal(streak([[0, 5], [0, 0]], 1), 0); });
test('個股分析：停損距離在 4%～12%，紅燈時不會叫人買', () => {
  const D = weekdaysBack('2026-12-24', 400); let buys = 0;
  for (let k = 0; k < 40; k++) { const b = walk(rng(k), D, 50, 0.02), g = analyze({ bars: b, level: 3 }), r = analyze({ bars: b, level: 0 }), s = 1 - g.levels.stop / g.close; assert.ok(s >= 0.0399 && s <= 0.1201); assert.ok(g.score >= 0 && g.score <= 100 && g.risk >= 0 && g.risk <= 100); if (g.act === 'buy') { buys++; assert.equal(r.act, 'watch'); } assert.notEqual(r.act, 'buy'); }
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
test('連動程度：漲跌是大盤兩倍時約等於 2，資料太短不估', () => { const d = Array.from({ length: 120 }, (_, i) => `2026-${String(1 + Math.floor(i / 28)).padStart(2, '0')}-${String(1 + i % 28).padStart(2, '0')}`), r = d.map((_, i) => ((i * 7) % 11 - 5) / 500); let a = 100, b = 100; const A = [], B = []; d.forEach((x, i) => { a *= Math.exp(2 * r[i]); b *= Math.exp(r[i]); A.push([x, a, a, a, a, 1]); B.push([x, b, b, b, b, 1]); }); assert.ok(Math.abs(beta(A, B) - 2) < 1e-6); assert.equal(beta(A.slice(0, 40), B), null); });
test('循環股提醒：看族群、產業，或營收翻倍但本益比極低', () => { assert.ok(isCyclic({ themes: ['mem'] })); assert.ok(isCyclic({ industry: '航運業' })); assert.ok(!isCyclic({ themes: ['robot'], industry: '航運業' })); assert.ok(isCyclic({ themes: ['icd'], pe: 4.6, revYoY: 301 })); assert.ok(!isCyclic({ themes: ['icd'], pe: 13, revYoY: 10 })); assert.ok(!isCyclic({ themes: ['server'], pe: null, revYoY: 200 })); });
test('再穩的股票也不會顯示零風險', () => { const b = walk(rng(3), weekdaysBack('2026-12-24', 400), 50, 0.0005); assert.equal(Math.round(analyze({ bars: b, level: 3 }).risk), 5); assert.equal(analyze({ bars: b, level: 3, turnover: 5e6 }).risk, 40, '一天成交 500 萬元，賣不掉也是風險'); assert.equal(Math.round(analyze({ bars: b, level: 3, turnover: 2e7 }).risk), 5); });
