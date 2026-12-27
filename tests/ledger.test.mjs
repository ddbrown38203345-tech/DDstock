// 持股帳本與健檢：成本、損益、股利、貼上與匯出、每一條規則
import test from 'node:test';
import assert from 'node:assert/strict';
import { book, canBuy, dupes, dayGain, value, peak, stats, missing, withCuts, offDay, parsePaste, toCSV, feeOf, taxRate, live, newId } from '../web/core/ledger.js';
import { health, alike, stance } from '../web/core/health.js';

let k = 0; const T = (t, id, d, q, p, o = {}) => ({ i: String(++k).padStart(6, '0'), t, id, d, q, p, ...o }), near = (a, b, e = 0.01) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);

test('手續費與交易稅：最低 20 元、ETF 千分之一、債券 ETF 免稅、美股不算', () => {
  assert.deepEqual(feeOf({ t: 'buy', id: '2330', q: 1000, p: 1000 }), { fee: 1425, tax: 0 }); assert.deepEqual(feeOf({ t: 'sell', id: '2330', q: 1000, p: 1000 }), { fee: 1425, tax: 3000 }); assert.equal(feeOf({ t: 'buy', id: '2330', q: 1, p: 1000 }).fee, 20); assert.equal(feeOf({ t: 'sell', id: '0050', q: 1000, p: 100 }).tax, 100); assert.equal(feeOf({ t: 'buy', id: '2330', q: 1000, p: 1000 }, { off: 0.6 }).fee, 855); assert.deepEqual(feeOf({ t: 'sell', id: 'NVDA', q: 10, p: 100 }), { fee: 0, tax: 0 });
  assert.equal(taxRate('00679B'), 0); assert.equal(taxRate('00981A', '2026-12-01'), 0.1); assert.equal(taxRate('00980D', '2026-12-01'), 0.1); assert.equal(taxRate('00980D', '2027-01-04'), 0);
});
test('平均成本含手續費；賣出後成本不變，已實現損益扣掉費稅', () => {
  const r = book([T('buy', '2330', '2026-01-02', 1000, 100, { fee: 100 }), T('buy', '2330', '2026-02-02', 1000, 200, { fee: 200 }), T('sell', '2330', '2026-03-02', 500, 300, { fee: 50, tax: 450 })]), h = r.hold[0];
  near(h.cost, 150.15); assert.equal(h.shares, 1500); near(r.closed[0].pnl, 500 * 300 - 500 - 500 * 150.15); assert.equal(r.closed[0].days, 59);
});
test('賣光再買回來，成本與買進日重新算；賣超過持有會被指出來', () => {
  const r = book([T('buy', '2330', '2026-01-02', 1000, 100), T('sell', '2330', '2026-02-02', 1000, 120), T('buy', '2330', '2026-03-02', 1000, 90), T('sell', '2454', '2026-03-03', 10, 90)]); assert.equal(r.hold.length, 1); assert.equal(r.hold[0].first, '2026-03-02'); assert.equal(r.hold[0].cost, 90); assert.equal(r.bad.length, 1); assert.equal(r.bad[0].id, '2454');
});
test('配股、分割只改股數，總成本不變；刪除的紀錄不算；同一天先買後賣', () => {
  const r = book([T('buy', '0050', '2025-01-02', 1000, 200), T('split', '0050', '2025-06-18', 4, 0), T('stk', '0050', '2025-08-01', 100, 0), T('buy', '0050', '2025-09-01', 9999, 1, { x: 1 })]); assert.equal(r.hold[0].shares, 4100); near(r.hold[0].amt, 200000);
  const d = book([T('buy', '2330', '2026-01-02', 1000, 100), T('sell', '2330', '2026-01-02', 1000, 101)]); assert.equal(d.hold.length, 0); assert.equal(d.bad.length, 0);
});
test('估值：美股換成台幣，今日損益用昨收算', () => { const a = [T('buy', '2330', '2026-01-02', 1000, 100), T('buy', 'NVDA', '2026-01-02', 10, 100)], P = { 2330: { c: 110, pv: 100, chg: 10 }, NVDA: { c: 120, pv: 120, chg: 0 } }, h = book(a).hold, v = value(h, P, { fx: 32, gain: dayGain(a, P, '2026-12-24') }); near(v[0].today, 10000); near(v[1].value, 38400); near(v[1].pnl, 6400); assert.ok(v[0].pnl < 10000 && v[0].pnl > 9000); });
test('最多曾經賺多少：用還原價算，除息不會被當成下跌', () => { const bars = [['2026-01-02', 0, 0, 0, 100], ['2026-01-05', 0, 0, 0, 150], ['2026-01-06', 0, 0, 0, 90], ['2026-01-07', 0, 0, 0, 99]], h = book([T('buy', '2330', '2026-01-02', 1000, 100)]).hold[0], p = peak(h, bars, [0.9, 0.9, 1, 1]); near(p.pct, 50); assert.equal(p.d, '2026-01-05'); near(p.now, 10); });
test('分割前買的：最多曾經賺多少不會算錯，並提醒補記分割；股數已經換算過的，舊配息也跟著換算', () => {
  const K = { bars: [['2025-01-02', 0, 0, 0, 50], ['2025-06-18', 0, 0, 0, 60], ['2025-12-01', 0, 0, 0, 55]], factor: [1, 1, 1], sp: [['2025-06-18', 0.25]] }, dv = { '0050': [['2025-03-03', 2.7, 0, 1.4, 0.25], ['2025-07-21', 0.36, 0, 0.7]] }, KK = { '0050': K };
  // 原價 200 買 1000 股，還沒記分割
  const a = [T('buy', '0050', '2025-01-02', 1000, 200)], h = book(a).hold[0]; near(peak(h, K.bars, K.factor, K.sp).now, 10); const m = missing(a, dv, '2025-12-31', [], KK); assert.deepEqual(m.map(x => [x.t, x.d, x.q, x.p]), [['split', '2025-06-18', 4, 0], ['div', '2025-07-21', 4000, 0.36], ['div', '2025-03-03', 1000, 2.7]], '分割之後的股利用分割後的股數算');
  // 還沒補記也先照新的股數算：1,000 股、成本 200 變成 4,000 股、成本 50，不會變成大賠
  const w = book(withCuts(a, m.filter(x => x.t === 'split'))).hold[0]; assert.equal(w.shares, 4000); near(w.cost, 50); assert.equal(withCuts(a, []), a); assert.equal(a.length, 1, '不會動到使用者的紀錄');
  // 記了分割：股數變四倍，不再提醒
  const b = [...a, T('split', '0050', '2025-06-20', 4, 0)]; near(peak(book(b).hold[0], K.bars, K.factor, K.sp).now, 10); assert.deepEqual(missing(b, dv, '2025-12-31', [], KK).map(x => [x.t, x.q, x.p]), [['div', 4000, 0.36], ['div', 1000, 2.7]]);
  // 直接用券商現在的股數和成本記
  const c = [T('buy', '0050', '2025-01-02', 4000, 50)]; near(peak(book(c).hold[0], K.bars, K.factor, K.sp).now, 10); assert.deepEqual(missing(c, dv, '2025-12-31', [], KK).map(x => [x.t, x.q, x.p]), [['div', 4000, 0.36], ['div', 4000, 0.675]]);
  assert.equal(missing(a, dv, '2025-12-31', ['0050|2025-06-18', '0050|2025-07-21', '0050|2025-03-03'], KK).length, 0);
  // 按過「不用，股數已經是新的」：分割前的股利也用換算後的金額
  assert.deepEqual(missing(a, dv, '2025-12-31', ['0050|2025-06-18'], KK).map(x => [x.t, x.q, x.p]), [['div', 1000, 0.36], ['div', 1000, 0.675]]);
});
test('分割過兩次、只記了一次：沒記的那次還是要提醒，記過的不再提醒', () => {
  const K = { X: { bars: [['2024-01-02', 0, 0, 0, 10], ['2024-06-03', 0, 0, 0, 12], ['2025-06-02', 0, 0, 0, 13]], sp: [['2024-06-03', 0.25], ['2025-06-02', 0.5]] } }, a = [T('buy', 'X', '2024-01-02', 100, 80)], ask = l => missing(l, {}, '2025-12-31', [], K).map(x => [x.d, x.q]);
  assert.deepEqual(ask(a), [['2025-06-02', 2], ['2024-06-03', 4]]); assert.deepEqual(ask([...a, T('split', 'X', '2024-06-03', 4, 0)]), [['2025-06-02', 2]]); assert.deepEqual(ask([...a, T('split', 'X', '2025-06-02', 2, 0)]), [['2024-06-03', 4]]); assert.deepEqual(ask([...a, T('split', 'X', '2024-06-03', 4, 0), T('split', 'X', '2025-06-02', 2, 0)]), []);
  assert.equal(book(withCuts(a, missing(a, {}, '2025-12-31', [], K))).hold[0].shares, 800);
});
test('成績統計：勝率、平均賺賠、賺賠比', () => { const s = stats([{ pnl: 200, pct: 20, days: 10 }, { pnl: -50, pct: -5, days: 3 }, { pnl: -50, pct: -5, days: 5 }]); near(s.win, 1 / 3); assert.equal(s.gain, 20); assert.equal(s.loss, -5); assert.equal(s.pf, 2); assert.equal(stats([]).win, null); });
test('漏記的股利：除息前持有才算，已記過或說不用的不再提醒', () => {
  const tx = [T('buy', '2330', '2026-01-02', 1000, 100), T('sell', '2330', '2026-08-01', 1000, 100)], d = { 2330: [['2025-12-01', 5, 0], ['2026-03-17', 6, 0.05], ['2026-09-16', 7, 0]] }, m = missing(tx, d, '2026-12-24'); assert.deepEqual(m.map(x => [x.t, x.d, x.q, x.p]), [['div', '2026-03-17', 1000, 6], ['stk', '2026-03-17', 50, 0]]);
  assert.equal(missing([...tx, T('div', '2330', '2026-04-10', 1000, 6), T('stk', '2330', '2026-05-10', 50, 0)], d, '2026-08-15').length, 0); assert.equal(missing(tx, d, '2026-12-24', ['2330|2026-03-17']).length, 0);
});
test('一次貼上多檔：認得名稱、張數、千分位；看不懂的列出來', () => { const N = { 2330: '台積電', 台積電: '台積電' }, r = parsePaste('2330 1,000 1850\n台積電\t2張\t1,900.5\n2330 台積電 500 100\n9999 1 1\n2330 abc', t => N[t] ? { id: '2330', name: '台積電' } : null); assert.deepEqual(r.ok.map(x => [x.q, x.p]), [[1000, 1850], [2000, 1900.5], [500, 100]]); assert.equal(r.bad.length, 2); });
test('匯出 CSV：備註不會被試算表當成公式，逗號與引號有跳脫', () => { const s = toCSV([T('buy', '2330', '2026-01-02', 1000, 100, { n: '=HYPERLINK("x")' }), T('sell', '2330', '2026-01-03', 1, 1, { n: 'a,"b"' })], () => '台積電'); assert.ok(s.startsWith('\ufeff日期')); assert.ok(s.includes(`"'=HYPERLINK(""x"")"`)); assert.ok(s.includes('"a,""b"""')); });
test('編號依時間遞增，排序穩定', () => { assert.ok(newId(1e12) < newId(2e12)); assert.deepEqual(live([T('sell', 'A', '2026-01-02', 1, 1), T('buy', 'A', '2026-01-01', 1, 1)]).map(t => t.t), ['buy', 'sell']); });

const row = o => ({ id: '2330', name: '台積電', group: '晶圓代工', value: 100000, paid: 100000, price: 100, cost: 100, stop: 95, pnlPct: 0, peak: { pct: 0, now: 0 }, w: '', ok2: true, etf: false, amt: 10, down: 0, cyc: false, ...o }), bad = (r, x) => r.list.find(c => c.k === x)?.ok === false;
test('健檢：沒有持股時不會壞掉；一切正常時全部通過', () => { assert.equal(health({ rows: [] }).list.length, 0); const r = health({ rows: [row()], capital: 1e6, light: { name: '綠燈', max: 90 } }); assert.deepEqual(r.list.filter(c => c.ok === false), []); assert.equal(r.expo, 10); });
test('健檢：每一條規則都抓得到', () => {
  const g = (o, x) => bad(health({ rows: [row(o), row({ id: '1101', name: '台泥', group: '水泥' })], capital: 1e6, light: { name: '紅燈', max: 20 } }), x);
  assert.ok(g({ price: 94 }, 'hit')); assert.ok(g({ w: 'punish' }, 'flag')); assert.ok(!g({ w: 'notice' }, 'flag')); assert.ok(g({ stop: null }, 'stop')); assert.ok(!g({ stop: null, etf: true }, 'stop')); assert.ok(g({ peak: { pct: 50, now: 5 } }, 'back')); assert.ok(!g({ peak: { pct: 50, now: 40 } }, 'back')); assert.ok(g({ value: 3e5 }, 'one')); assert.ok(g({ value: 5e5 }, 'group')); assert.ok(g({ value: 3e5 }, 'level')); assert.ok(g({ value: 9e5, stop: 80 }, 'all')); assert.ok(g({ ok2: false }, 'ok2')); assert.ok(g({ down: 1, pnlPct: -5 }, 'down')); assert.ok(g({ amt: 0.1 }, 'thin')); assert.ok(g({ pnlPct: -30 }, 'deep'));
  const c = health({ rows: [row()], capital: 1e6, crash: -2e5, like: { avg: 0.8, eff: 1.2 } }); assert.ok(bad(c, 'crash') && bad(c, 'like')); assert.equal(health({ rows: [row({ price: 94, w: 'punish', stop: 95 })], capital: 1e6 }).list[0].lv, 'critical');
});
test('健檢：同一檔只講一次。循環股沒設停損時，併在「還沒設停損價」一起講', () => {
  const g = l => health({ rows: l, capital: 1e6 }).list, two = g([row({ id: '2603', name: '長榮', cyc: true, stop: null }), row({ stop: null })]), at = (l, k) => l.find(c => c.k === k); assert.match(at(two, 'stop').why, /長榮、台積電還沒有停損價。其中長榮是景氣循環股/); assert.equal(at(two, 'cyc'), undefined);
  assert.match(at(g([row({ id: '2603', name: '長榮', cyc: true, stop: null })]), 'stop').why, /它是景氣循環股/); const ok = g([row({ id: '2603', name: '長榮', cyc: true })]); assert.equal(at(ok, 'cyc').ok, true); assert.equal(at(ok, 'stop').ok, true);
});
test('健檢：不符合兩大條件時，寫出每一檔真正的原因', () => { const l = [row({ ok2: false, why2: '本益比 40 倍，太貴' }), row({ id: '1101', name: '台泥', ok2: false, why2: '今年營收比去年少 5.4%' }), row({ id: '2882', name: '國泰金' })], w = health({ rows: l, capital: 1e6 }).list.find(c => c.k === 'ok2').why; assert.match(w, /台積電：本益比 40 倍，太貴；台泥：今年營收比去年少 5\.4%。/); assert.doesNotMatch(w, /國泰金|轉型/); });
test('走勢相似度：完全同向等於一檔，互不相關等於兩檔', () => { const a = [1, -1, 1, -1, 1, -1, 1, -1], b = [1, 1, -1, -1, 1, 1, -1, -1]; near(alike([a, a], [1, 1]).eff, 1); near(alike([a, b], [1, 1]).eff, 2); assert.equal(alike([a], [1]), null); });

// ── 1.3 起的規則 ──
test('今日損益：前一天就有的算收盤減昨收，今天買的算收盤減買價，今天賣的算賣價減昨收；資料日之後的先不算', () => {
  const P = { 2330: { c: 110, pv: 100 } }, day = '2026-12-24', g = a => dayGain(a, P, day)[2330]; assert.equal(g([T('buy', '2330', '2026-12-01', 1000, 90)]), 10000); assert.equal(g([T('buy', '2330', day, 1000, 104)]), 6000); assert.equal(g([T('buy', '2330', '2026-12-01', 1000, 90), T('sell', '2330', day, 400, 108)]), 9200); assert.equal(g([T('buy', '2330', '2026-12-25', 1000, 104)]), undefined);
  assert.equal(g([T('buy', '2330', '2026-12-01', 250, 400), T('split', '2330', day, 4, 0)]), 10000, '分割那天用換算後的股數'); assert.deepEqual(dayGain([T('buy', '1234', '2026-12-01', 1, 1)], P, day), {}, '沒有報價的不算'); assert.equal(dayGain([T('buy', '2330', '2026-12-23', 10, 90)], { 2330: { c: 110, pv: 100, asOf: '2026-12-23' } }, day)[2330], 200, '各檔照自己的資料日');
});
test('手續費：小數誤差不會少一元；美股用自己填的費率', () => { assert.equal(feeOf({ t: 'buy', id: '2330', q: 1000, p: 200, d: '2026-01-02' }).fee, 285); assert.equal(feeOf({ t: 'sell', id: '2330', q: 1000, p: 200, d: '2026-01-02' }).tax, 600); assert.deepEqual(feeOf({ t: 'buy', id: 'NVDA', q: 10, p: 100, d: '2026-01-02' }, { us: 0.1 }), { fee: 1, tax: 0 }); assert.deepEqual(feeOf({ t: 'div', id: '2330', q: 1000, p: 5 }), { fee: 0, tax: 0 }); });
test('分割之後不足一股的捨去；1 拆 4 用參考價回推有一點誤差時，提醒記的倍數是整數', () => { assert.equal(book([T('buy', '2330', '2026-01-02', 1001, 100), T('split', '2330', '2026-02-02', 0.3, 0)]).hold[0].shares, 300); const K = { 2330: { bars: [['2026-01-02', 0, 0, 0, 25]], sp: [['2026-02-02', 0.249987]] } }; assert.equal(missing([T('buy', '2330', '2026-01-02', 1000, 100)], {}, '2026-12-24', [], K)[0].q, 4); });
test('一次貼上：用逗號分開、數字裡又有千分位逗號也看得懂', () => { const find = s => ({ 2330: { id: '2330', name: '台積電' }, 台積電: { id: '2330', name: '台積電' } })[s], one = s => parsePaste(s, find).ok[0]; for (const s of ['2330,1,000,1,850', '2330 1,000 1,850', '2330,1000,1850', '台積電\t1張\t1,850', '2330 台積電 1,000 1,850']) assert.deepEqual([one(s)?.q, one(s)?.p], [1000, 1850], s); });
test('成交價和那天的股價差太多會提醒；分割前的原價也接受；沒有那天附近的資料就不判斷', () => { const K = { bars: [['2026-01-05', 100, 105, 95, 100], ['2026-02-02', 50, 52, 49, 50]], sp: [['2026-02-02', 0.5]] }; assert.equal(offDay(K, '2026-01-05', 101), null); assert.equal(offDay(K, '2026-01-05', 200), null, '分割前的原價'); assert.deepEqual(offDay(K, '2026-01-05', 150), { d: '2026-01-05', lo: 190, hi: 210 }); assert.equal(offDay(K, '2026-02-02', 60).hi, 52); assert.equal(offDay(K, '2020-01-01', 1), null); assert.equal(offDay(null, '2026-01-05', 1), null); });
test('健檢：沒填總資金時，占比類的規則不算通過也不算違規；其他照常檢查', () => { const r = health({ rows: [row({ value: 9e5, stop: null })], capital: 0, light: { name: '紅燈', max: 10 } }), at = k => r.list.find(c => c.k === k); for (const k of ['one', 'group', 'level', 'all']) { assert.equal(at(k).ok, null, k); assert.match(at(k).why, /總資金/); } assert.equal(at('stop').ok, false); assert.equal(at('hit').ok, true); });
test('持股只有三種說法：碰到停損出場最優先；沒設停損又賠超過自己上限的先減碼；其餘續抱', () => {
  const k = o => stance({ price: 100, ...o }); assert.equal(k({ stop: 100 }).k, 'out'); assert.equal(k({ stop: 120, w: 'punish' }).k, 'out', '跌破停損比什麼都優先'); assert.equal(k({ stop: 90, w: 'punish' }).k, 'cut'); assert.equal(k({ stop: 90, trail: 105, peak: { pct: 30 } }).k, 'cut'); assert.equal(k({ stop: 90, trail: 105, peak: { pct: 10 } }).k, 'keep', '賺不多時不用移動停利'); assert.equal(k({ kind: 'lev' }).k, 'cut'); assert.equal(k({ kind: 'lev', etf: true, stop: 90 }).k, 'keep');
  assert.equal(k({ pnlPct: -9 }).k, 'cut'); assert.match(k({ pnlPct: -9 }).why, /賠 9\.0%，超過你最多容忍的 8%/); assert.equal(k({ pnlPct: -9, limit: 10 }).k, 'keep'); assert.equal(k({ pnlPct: -30, etf: true }).k, 'keep', 'ETF 看大盤燈號'); assert.equal(k({ act: 'avoid' }).k, 'cut'); assert.equal(k({ act: 'avoid', stop: 90 }).k, 'keep'); assert.match(k({ stop: 90 }).why, /再跌 10\.0% 就到停損 90/); assert.match(k({}).why, /還沒有停損價/);
});
test('買得起幾股：最低手續費只收一次，也不會少算一股', () => {
  const f = { off: 1 }; assert.equal(canBuy(10020, '2330', 100, f), 100); assert.equal(canBuy(120, '2330', 100, f), 1); assert.equal(canBuy(119, '2330', 100, f), 0); assert.equal(canBuy(0, '2330', 100, f), 0); assert.equal(canBuy(1000, 'AAPL', 100, { us: 0 }), 10);
  for (const [m, p] of [[53210, 87.3], [999999, 1205], [20033, 20]]) { const q = canBuy(m, '2330', p, f), pay = k => k * p + feeOf({ t: 'buy', id: '2330', q: k, p }, f).fee; assert.ok(pay(q) <= m && pay(q + 1) > m, `${m} ${p}`); }
});
test('賣得比手上多：只認手上有的，手續費和稅也只算那一部分', () => { const b = book([{ i: '1', t: 'buy', id: '2330', d: '2026-01-02', q: 10, p: 100, fee: 20, tax: 0 }, { i: '2', t: 'sell', id: '2330', d: '2026-01-05', q: 20, p: 110, fee: 20, tax: 6 }]); assert.equal(b.bad.length, 1); assert.equal(b.closed[0].q, 10); near(b.closed[0].pnl, 1100 - 13 - 1020); });
test('美股手續費半美分進位，不受小數誤差影響', () => assert.equal(feeOf({ id: 'AAPL', t: 'buy', q: 1, p: 90 }, { us: 0.35 }).fee, 0.32));
test('貼上多檔：認得出重複的，同一檔不同價不算重複', () => {
  const x = (id, q, p) => ({ id, q, p }), tx = [{ i: '1', t: 'buy', id: '2330', d: '2026-01-02', q: 1000, p: 900 }, { i: '2', t: 'buy', id: '2454', d: '2026-01-02', q: 1000, p: 1000, x: 1 }];
  assert.deepEqual(dupes([x('2330', 1000, 900), x('2330', 1000, 950), x('0050', 1000, 60), x('0050', 1000, 60), x('0050', 1000, 61), x('2454', 1000, 1000)], tx, [{ id: '2330' }]), ['same', 'twice', '', 'same', 'twice', '']); assert.deepEqual(dupes([x('2330', 500, 900)], tx, [{ id: '2330' }]), ['have']);
});
test('每一檔帶來多少起伏：加起來是 1；一樣的兩檔各一半；互相抵消的是負的', () => {
  const a = [1, -1, 1, -1, 1, -1], b = [1, 1, -1, -1, 1, -1]; assert.deepEqual(alike([a, a], [1, 1]).part.map(v => +v.toFixed(6)), [0.5, 0.5]); const p = alike([a.map(v => v * 3), b], [1, 1]).part; near(p[0] + p[1], 1); assert.ok(p[0] > 0.7); assert.ok(alike([a.map(v => v * 3), a.map(v => -v)], [1, 1]).part[1] < 0);
});
test('部位占一天成交太多，也算不容易賣掉', () => { const c = health({ rows: [row({ value: 2e7, amt: 1 })], capital: 1e9 }); assert.ok(bad(c, 'thin')); assert.match(c.list.find(x => x.k === 'thin').why, /20%/); assert.ok(!bad(health({ rows: [row({ value: 5e6, amt: 1 })], capital: 1e9 }), 'thin')); });
