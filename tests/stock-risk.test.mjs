import test from 'node:test'; import assert from 'node:assert/strict';
import { qualify, analyze, streak, isCyclic } from '../web/core/stock.js';
import { positionSize, recover, replay, portfolio, cost } from '../web/core/risk.js';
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
test('持股體檢：停損、集中度、水位都會警示；損益含費稅', () => {
  const r = portfolio([{ name: 'A', theme: 'ABF 載板', shares: 1000, cost: 100, price: 80, stop: 90 }, { name: 'B', theme: 'ABF 載板', shares: 1000, cost: 50, price: 60, stop: null, trail: 65 }], { capital: 2e5, exposureMax: 30 }), t = r.alerts.map(a => a.join()).join('\n');
  assert.equal(r.alerts[0][0], 'critical'); assert.match(t, /A 已跌破停損/); assert.match(t, /B 跌破移動停利/); assert.match(t, /B 沒有設停損/); assert.match(t, /ABF 載板/); assert.match(t, /持股水位 70%/); assert.equal(r.rows[0].pnl, -20000 - cost(100, 80, 1000));
});
test('循環股提醒：看族群、產業，或營收翻倍但本益比極低', () => { assert.ok(isCyclic({ theme: 'mem' })); assert.ok(isCyclic({ industry: '航運業' })); assert.ok(!isCyclic({ theme: 'robot', industry: '航運業' })); assert.ok(isCyclic({ theme: 'icd', pe: 4.6, revYoY: 301 })); assert.ok(!isCyclic({ theme: 'icd', pe: 13, revYoY: 10 })); assert.ok(!isCyclic({ theme: 'server', pe: null, revYoY: 200 })); });
