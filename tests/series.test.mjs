import test from 'node:test'; import assert from 'node:assert/strict'; import { readFile } from 'node:fs/promises';
import { ghosts, exFactor, tidy, withQuote, holes, patch, keepOld, applyEx, jumped, mergeRows, mergeRev, mergeFin, unsplit, still, suspect, rebuild, carry, fixDiv, etfDiv, oddDiv, toNow, addSp, trusted, climbs, lately } from '../lib/series.mjs';
import * as P from '../lib/providers.mjs'; import { getText } from '../lib/http.mjs';
const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} ≠ ${b}`);
const B = { bars: [['2026-12-18', 10, 11, 9, 10, 5], ['2026-12-22', 10, 11, 9, 10, 5], ['2026-12-23', 10, 11, 9, 10, 0]], adj: [9, 9, 10] };
test('除權息參考價和交易所公布的一致', () => { near(285 * exFactor(285, { sub: 0.04380951, price: 158 }), 279.67, 0.01); near(62.4 * exFactor(62.4, { sub: 0.10779602, price: 48 }), 60.99, 0.015); near(2120 * exFactor(2120, { cash: 7.000001 }), 2112.99, 0.02); near(100 * exFactor(100, { cash: 2, stock: 0.05 }), 98 / 1.05); assert.equal(exFactor(100, { sub: 0.1, price: null }), 1); assert.equal(exFactor(20, { sub: 0.2, price: 20 }), 1); });
test('刪掉停市日的假 K 棒；日曆開始之前的保留', () => { const t = tidy({ bars: [['1999-01-05', 1, 1, 1, 1, 1], ...B.bars], adj: [1, ...B.adj] }, ['2026-12-18', '2026-12-21', '2026-12-22']); assert.deepEqual(t.bars.map(r => r[0]), ['1999-01-05', '2026-12-18', '2026-12-22']); assert.equal(t.adj.length, 3); });
test('官方收盤補最後一根、同日更正、較舊的不動', () => { const q = { date: '2026-12-24', o: 1, h: 2, l: 1, c: 2, v: 3 }; assert.equal(withQuote(B, q).bars.length, 4); assert.equal(withQuote(B, { ...q, date: '2026-12-23' }).bars.at(-1)[4], 2); assert.equal(withQuote(B, { ...q, date: '2026-12-01' }), B); assert.equal(B.bars.length, 3); });
test('找出漏掉的日子並補進去，還原係數不會斷', () => { const cal = ['2026-12-18', '2026-12-21', '2026-12-22', '2026-12-23']; assert.deepEqual(holes(B, cal, '2026-01-01'), ['2026-12-21']); const p = patch(B, [['2026-12-21', 10, 12, 10, 12, 7], ['2026-12-22', 99, 99, 99, 99, 9]]); assert.equal(p.bars.length, 4); near(p.adj[1], 12 * 0.9); assert.equal(p.bars[2][4], 10); assert.deepEqual(keepOld({ bars: [B.bars[0], B.bars[2]], adj: [9, 10] }, B).bars, B.bars); });
test('除權息：來源沒還原才自己算，已還原的不重複', () => { const b = { bars: [['2026-12-22', 100, 100, 100, 100, 1], ['2026-12-23', 95, 96, 95, 96, 1]], adj: [100, 96] }, e = [{ date: '2026-12-23', cash: 4 }], a = applyEx(b, e); near(a.adj[0], 96); assert.equal(a.adj[1], 96); assert.deepEqual(applyEx(a, e).adj, a.adj); assert.ok(jumped({ bars: [['a', 1, 1, 1, 100, 1], ['b', 1, 1, 1, 50, 1]] })); assert.ok(!jumped(b)); });
test('逐日資料接續：去重、排序、限制長度', () => assert.deepEqual(mergeRows([['a', 1], ['c', 3]], [['b', 2], ['c', 9]], 2), [['b', 2], ['c', 9]]));
test('月營收接上最新一個月，跨年一月也正確', () => { assert.deepEqual(mergeRev([[202611, 5]], { ym: '11601', rev: 110, mom: 10, yoy: 100 }).map(r => [r[0], Math.round(r[1])]), [[202601, 55], [202611, 5], [202612, 100], [202701, 110]]); assert.deepEqual(mergeRev([], null), []); });
test('單季獲利＝累計扣前幾季；前幾季缺就不算', () => {
  const h = [[20261, 100, 50, 30, 20, 2], [20262, 100, 50, 30, 30, 3]], e = { year: 115, q: 3, sales: 330, opIncome: 100, netIncome: 999, eps: 9 }; assert.deepEqual(mergeFin(h, e, { gm: 50 }).at(-1), [20263, 130, 65, 40, 40, 4], '官方累計淨利含少數股東，改用每股盈餘乘股數（10）');
  assert.equal(mergeFin(h.slice(1), e).length, 1); assert.deepEqual(mergeFin([], { year: 115, q: 1, sales: 5, eps: 1, opIncome: 1, netIncome: 1 }), [[20261, 5, null, 1, 1, 1]]); assert.deepEqual(mergeFin([[20261, 1, 1, 1, -5, -0.5]], { year: 115, q: 2, sales: 2, opIncome: 2, netIncome: 1, eps: 0.1 }).at(-1).slice(4), [6, 0.6], '前一季虧損');
  // 信驊 2026-07-07 配股一成：第二季財報已經用新股數，只有第一季要換算。直接減會少算成 44.73，公布的是 48.13（淨利 20.0）。億元、億股
  const x = [[20261, 1, 1, 1, 14.1, 37.41], [20262, 1, 1, 1, 18.4, 44.27]], y = { year: 115, q: 3, sales: 4, opIncome: 4, netIncome: 52.6, eps: 126.41 }, r = mergeFin(x, y, null, [['2026-07-07', 1 / 1.1]], 0.4156).at(-1); assert.equal(r[5], 48.13); near(r[4], 20, 0.02);
});
test('風險警示：處置期間、撮合分鐘、中文數字、變更交易', () => {
  const f = P.parseFlags({ punishL: [{ Code: '6614', DispositionPeriod: '115/12/21～115/12/30', Detail: '（約每二十分鐘撮合一次）' }], punishO: [{ SecuritiesCompanyCode: '3259', DispositionPeriod: '1151224~1151231', DisposalCondition: '(約每25分鐘撮合一次)' }, { SecuritiesCompanyCode: '3259', DispositionPeriod: '1151218~1151224', DisposalCondition: '(約每2分鐘撮合一次)' }], noticeL: [{ Code: '' }], noticeO: [{ SecuritiesCompanyCode: '3081', Date: '1151224', TradingInformation: '本益比過高' }], nearL: [{ Code: '040615' }], alterL: [{ Code: '3593' }], modeO: [{ SecuritiesCompanyCode: '4804', SuspensionOfTrading: 'Ｙ' }, { SecuritiesCompanyCode: '3064', AlteredTrading: 'Ｙ' }, { SecuritiesCompanyCode: '1234', AlteredTrading: '' }] });
  assert.deepEqual(f['6614'], [{ k: 'punish', from: '2026-12-21', to: '2026-12-30', min: 20 }]); assert.equal(f['3259'][0].min, 25); assert.equal(f['3259'][0].to, '2026-12-31'); assert.equal(f['3259'].length, 1); assert.equal(f['3081'][0].k, 'notice'); assert.equal(f['3593'][0].k, 'alter'); assert.equal(f['4804'][0].k, 'stop'); assert.equal(f['3064'][0].k, 'alter'); assert.equal(f['1234'], undefined); assert.equal(f['040615'], undefined);
  assert.deepEqual(['二', '五', '十', '十五', '二十', '二十五', '45', 'x'].map(P.cnNum), [2, 5, 10, 15, 20, 25, 45, null]);
});
test('櫃買法人、質押、內部人轉讓、體質、集保分級的解析', () => {
  const o = P.parseInstOTC([{ Date: '1151224', SecuritiesCompanyCode: '6488', 'Foreign Investors include Mainland Area Investors (Foreign Dealers excluded)-Difference': '1', 'ForeignInvestorsInclude MainlandAreaInvestors-Difference': '109', 'SecuritiesInvestmentTrustCompanies-Difference': '-2', 'Dealers-Difference': '3', 'ForeignDealers-Difference': '7' }]); assert.deepEqual(o, { date: '2026-12-24', rows: { 6488: [109, -2, 3] } });
  assert.deepEqual(P.parsePledge([{ 公司名稱: '3040      遠見  99.36\r\n2530      華建  92.69\r\n' }]), { 3040: 99.36, 2530: 92.69 });
  const I = (how, n) => ({ 公司代號: '6285', 申報人身分: '經理人本人', '預定轉讓方式及股數-轉讓方式': how, '預定轉讓總股數-自有持股': n }); assert.deepEqual(P.parseInsider([I('信託', '330000'), I('一般交易', '5,000'), I('', '')]), { 6285: { shares: 5000, who: ['經理人本人'] } });
  const b = P.parseBalance([{ 公司代號: '2330', 資產總計: '200', 負債總計: '60', 流動資產: '100', 流動負債: '40', 每股參考淨值: '9.5' }]); assert.deepEqual(b, { 2330: { debt: 30, cur: 250, bvps: 9.5 } }); assert.equal(P.parseRatios([{ SecuritiesCompanyCode: '6488', 毛利率: '20.48', 營業利益率: '9.87', 稅後純益率: '16.29' }])['6488'].gm, 20.48);
  const t = P.parseTDCC('\uFEFF資料日期,證券代號,持股分級,人數,股數,占集保庫存數比例%\n20261219,2330  ,11,1,1,3\n20261219,2330  ,12,1,1,2.5\n20261219,2330  ,15,1,1,80.25\n20261219,2330  ,17,"1000",1,100\n'); assert.deepEqual(t, { date: '2026-12-19', rows: { 2330: [82.75, 80.25, null || 0] } });
});
test('財報歷史：單季、歸屬母公司淨利優先', () => assert.deepEqual(P.parseFinHist([{ date: '2026-09-30', type: 'Revenue', value: 9 }, { date: '2026-09-30', type: 'EPS', value: 1.5 }, { date: '2026-09-30', type: 'IncomeAfterTaxes', value: 4 }, { date: '2026-09-30', type: 'EquityAttributableToOwnersOfParent', value: 3 }, { date: '2026-06-30', type: 'Other', value: 1 }]), [[20263, 9, null, null, 3, 1.5]]));
test('條款禁止用程式下載的網站，底層直接擋下，程式裡也沒有引用', async () => { await assert.rejects(getText('https://www.twse.com.tw/rwd/zh/fund/T86'), /條款/); await assert.rejects(getText('https://mis.twse.com.tw/stock/api/getStockInfo.jsp'), /條款/); for (const f of ['lib/providers.mjs', 'scripts/build-data.mjs', 'server.mjs']) assert.ok(!/https:\/\/(www|mis)\.twse\.com\.tw/.test(await readFile(new URL('../' + f, import.meta.url), 'utf8')), f); });
test('來源漏掉分割：接近整數倍的跳動會自動還原，一般漲跌與新上市的大波動不動它', () => {
  const B = c => c.map((v, i) => [`2026-01-${String(i + 1).padStart(2, '0')}`, v, v, v, v, 1]), run = c => unsplit(B(c), c)?.adj ?? null, ok = (a, b) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-9, `${a} ≠ ${b}`));
  ok(run([1490, 74.5, 75]), [74.5, 74.5, 75]); ok(run([18, 189, 180, 18.5]), [18, 18.9, 18, 18.5]); ok(run([10, 21, 22]), [20, 21, 22]); assert.equal(run([100, 110, 99, 90]), null); assert.equal(run([245.5, 184, 180]), null); assert.equal(run([609, 795]), null);
  const u = unsplit([...B([1490, 74.5, 75])].map((r, i) => i ? r : [...r.slice(0, 5), 10]), [1400, 70, 75]); assert.deepEqual(u.sp, [['2026-01-02', 0.05]]); assert.deepEqual(u.bars.map(r => r[4]), [74.5, 74.5, 75], '成交價也換算成現在的股數'); assert.equal(u.bars[0][5], 200, '成交股數跟著變多');
  // 掛牌前（興櫃）：好幾個月的假平線之後跳一倍、或真的一天大漲，都不是分割；停牌幾天後變成一半才是
  const day = i => new Date(Date.UTC(2020, 0, 1 + i)).toISOString().slice(0, 10), line = (n, p, q) => [[day(0), p, p, p, p, 9], ...Array.from({ length: n }, (_, i) => [day(i + 1), p, p, p, p, 0]), [day(n + 1), q, q, q, q, 9], [day(n + 2), q, q, q, q, 9]], cut = (n, p, q, on) => { const b = line(n, p, q); return unsplit(b, b.map(r => r[4]), on)?.sp ?? null; };
  assert.equal(cut(64, 58.6, 111.8, '2020-12-25'), null, '6751 在 2020-07-28'); assert.equal(cut(0, 161.5, 298, '2026-05-08'), null, '7772 在 2026-04-20'); assert.deepEqual(cut(6, 48.45, 25.8, '2024-10-02'), [[day(7), 0.5]], '6919 在 2024-03-29'); assert.deepEqual(cut(64, 2.6, 13.1, '1996-02-08'), [[day(65), 5]], '掛牌後停牌很久才恢復的照舊');
});

// ── 用官方資料校正來源的歷史 ──
const D = i => new Date(Date.UTC(2026, 0, 5 + i)).toISOString().slice(0, 10), row = (i, c, v = 1e6) => [D(i), c, c, c, c, v], same = (a, b, t = '') => { assert.equal(a.length, b.length, t); a.forEach((v, i) => assert.ok(Math.abs(v / b[i] - 1) < 2e-3, `${t} 第 ${i} 個：${v} ≠ ${b[i]}`)); };
test('停牌期間沒有成交：還原價沿用停牌前，恢復交易那天才反映減資', () => {
  // 100 元、減資後參考價 95：來源把還原點放在停牌第一天
  const bars = [row(0, 100), row(1, 100), row(2, 100, 0), row(3, 100, 0), row(4, 90)], adj = [95, 95, 100, 100, 90]; same(still(bars, adj), [95, 95, 95, 95, 90]); assert.equal(still(bars, [95, 95, 95, 95, 90]), null, '本來就對的不動');
  assert.equal(still(bars.slice(0, 4), adj.slice(0, 4)), null, '還在停牌：最後一天要等於現價'); assert.equal(still([row(0, 10), row(1, 11, 0)], [10, 11]), null, '價格有變的不算');
});
test('可疑的跳動：超過漲跌停才算；上市初期、冷門股不算', () => {
  const b = (c, v) => ({ bars: c.map((x, i) => row(i, x, v)), adj: c }); assert.equal(suspect(b([100, 110, 99])), null); assert.equal(suspect(b([100, 110, 95])), D(2)); assert.equal(suspect(b([100, 110, 95]), D(2)), null, '起算日之前的不看'); assert.equal(suspect(b([100, 110, 95], 5e3)), null, '一天 5 張的冷門股');
});
test('用官方資料重建：補缺日、換掉假平盤，除息的還原保留', () => {
  // 官方：100 101 102 103（第 3 天除息 2 元）101 100；來源漏第 1 天、第 2 天是假平盤
  const rows = [100, 101, 102, 101, 100].map((c, i) => row(i, c)), f = 100 / 102, y = { bars: [row(0, 100), row(2, 100, 0), row(3, 101), row(4, 100)], adj: [100 * f, 100 * f, 101, 100] }, r = rebuild(y, rows);
  assert.deepEqual(r.bars.map(x => x[4]), [100, 101, 102, 101, 100]); same(r.adj, [100 * f, 101 * f, 102 * f, 101, 100], '除息'); assert.equal(suspect(r), null);
});
test('來源還原錯誤：官方原價沒有超過漲跌停，就用官方的', () => {
  // 來源把前三天誤乘 0.7
  const rows = [90, 95, 100, 108, 110].map((c, i) => row(i, c)), y = { bars: [63, 66.5, 70, 108, 110].map((c, i) => row(i, c)), adj: [63, 66.5, 70, 108, 110] }; assert.equal(suspect(y), D(3)); same(rebuild(y, rows).adj, [90, 95, 100, 108, 110]); assert.equal(suspect(rebuild(y, rows)), null);
});
test('真的減資：用官方參考價接起來；沒有參考價時維持來源的', () => {
  // 50 元停牌，減資後參考價 95，恢復交易收 90（−5.3%）；來源用 104 還原
  const rows = [row(0, 49), row(1, 50), row(4, 90), row(5, 92)], y = { bars: [row(0, 101.92), row(1, 104), row(2, 104, 0), row(3, 104, 0), row(4, 90), row(5, 92)], adj: [101.92, 104, 104, 104, 90, 92] };
  const r = rebuild(y, rows, { [D(4)]: 95 / 50 }); assert.deepEqual(r.bars.map(x => x[4]), [49, 50, 50, 50, 90, 92], '停牌日沿用前一天、量是 0'); same(r.adj, [93.1, 95, 95, 95, 90, 92]); assert.equal(suspect(r), null); same(rebuild(y, rows).adj, [101.92, 104, 104, 104, 90, 92], '沒有參考價');
  // 配股：來源已經還原，官方原價下跌 16.7%，不是錯誤
  const s = { bars: [row(0, 100), row(1, 100), row(2, 101)], adj: [100, 100, 101] }; same(rebuild(s, [row(0, 120), row(1, 120), row(2, 101)]).adj, [100, 100, 101], '配股');
});
test('官方資料比來源短或舊：前後的日子都保留，還原連續', () => {
  const y = { bars: [70, 70, 70, 100, 101, 102].map((c, i) => row(i, c)), adj: [70, 70, 70, 100, 101, 102] }, r = rebuild(y, [row(1, 100), row(2, 100), row(3, 100), row(4, 101)]); assert.equal(r.bars.length, 6); same(r.adj, [100, 100, 100, 100, 101, 102]); assert.deepEqual(rebuild(y, [row(1, 100)]), y, '只有一筆不處理');
});
test('重建過的歷史，重抓來源時不會被舊錯誤蓋回去，新的除息會反映', () => {
  const old = { bars: [90, 95, 100].map((c, i) => row(i, c)), adj: [90, 95, 100] }, f = 0.95, fresh = { bars: [63, 66.5, 100, 96].map((c, i) => row(i, c)), adj: [63 * f, 66.5 * f, 100 * f, 96] }, r = carry(fresh, old);
  assert.deepEqual(r.bars.map(x => x[4]), [90, 95, 100, 96]); same(r.adj, [85.5, 90.25, 95, 96]); assert.deepEqual(carry(fresh, { bars: [row(9, 5)], adj: [5] }), fresh, '沒有共同的日子就用新的');
  // 0050 在 2026-12-21：官方有、來源漏掉，剛好又是原本的最後一天
  const h = carry({ bars: [row(0, 90), row(1, 95), row(3, 98)], adj: [81, 85.5, 98] }, { bars: [row(0, 90), row(1, 95), row(2, 99)], adj: [90, 95, 99] }); assert.deepEqual(h.bars.map(x => [x[0], x[4]]), [[row(0)[0], 90], [row(1)[0], 95], [row(2)[0], 99], [row(3)[0], 98]]); same(h.adj, [81, 85.5, 99, 98]);
});
test('有完整的官方除權息表：以官方為準，來源多算或算錯的都不採用', () => {
  // 官方：第 2 天除息，82 → 參考價 77.19，收 78.5；來源多算了一次 13% 的配股
  const rows = [80.7, 82, 78.5, 78.4].map((c, i) => row(i, c)), k = 72.53 / 82, y = { bars: [71.38, 72.53, 78.5, 78.4].map((c, i) => row(i, c)), adj: [71.38 * 0.934, 72.53 * 0.934, 78.5, 78.4] }, g = 77.19 / 82; assert.ok(k < 0.9); assert.equal(suspect(y), D(2)); const r = rebuild(y, rows, { [D(2)]: g }, true); same(r.adj, [80.7 * g, 82 * g, 78.5, 78.4]); assert.equal(suspect(r), null);
  // 除權當天漲停：來源的參考價算低了 0.6%，看起來像超過漲停
  const z = [99, 99.1, 92.6].map((c, i) => row(i, c)), q = { bars: [88.39, 88.48, 92.6].map((c, i) => row(i, c)), adj: [83.59, 83.68, 92.6] }; same(rebuild(q, z, { [D(2)]: 84.2 / 99.1 }, true).adj, [99 * 84.2 / 99.1, 84.2, 92.6]);
});
test('除息當天剛好沒有成交：還原算在下一個成交日，不會漏掉', () => {
  const rows = [row(0, 50), row(1, 50), row(4, 48.5)], y = { bars: [row(0, 50), row(1, 50), row(2, 50, 0), row(3, 50, 0), row(4, 48.5)], adj: [50, 50, 50, 50, 48.5] }, r = rebuild(y, rows, { [D(2)]: 0.96 }, true); same(r.adj, [48, 48, 48, 48, 48.5]); same(rebuild(y, rows, { [D(2)]: 0.96, [D(4)]: 0.5 }, true).adj, [24, 24, 24, 24, 48.5], '中間有兩次');
});
test('歷年配息：以官方參考價為準，去掉不存在的配股和減資退款，掛牌前的保留', () => {
  const bars = [82, 78.5, 99.1, 92.6, 50, 46].map((c, i) => row(i, c)), ex = { [D(1)]: 77.19 / 82, [D(3)]: 84.19 / 99.1 }, o = { upto: D(5) };
  assert.deepEqual(fixDiv([[D(1), 4.806, 0.1306], [D(3), 4.8, 0.12], [D(5), 4.58, 0]], ex, bars, o), [[D(1), 4.806, 0, 5.861], [D(3), 4.8, 0.12, 4.844]], '官方表沒有的整筆拿掉');
  assert.deepEqual(fixDiv([[D(3), 4.8, 0.05]], ex, bars, o), [[D(3), 4.8, 0.1201, 4.844]], '配股比例不對就換成官方反推的');
  assert.deepEqual(fixDiv([[D(1), 4.25, 0]], ex, bars, o), [[D(1), 4.81, 0, 5.866]], '現金被縮小就換成官方的');
  assert.deepEqual(fixDiv([[D(1), 1, 0.1], [D(5), 0, 0.05]], ex, bars, { from: D(2), upto: D(4) }), [[D(1), 1, 0.1], [D(5), 0, 0.05]], '掛牌前和還沒涵蓋的日期不動');
  assert.deepEqual(fixDiv([[D(1), 4.806, 0]], ex, toNow(bars, [[D(4), 0.25]]), { ...o, sp: [[D(4), 0.25]] }), [[D(1), 4.806, 0, 5.861]], '後來分割過：金額和殖利率用當時的股價算');
  const dv = [[D(1), 1, 0.1]]; assert.equal(fixDiv(dv, null, bars, o), dv); assert.equal(fixDiv(null, ex, bars, o), null);
});
test('分割與減資：官方原價換算成現在的股數，還原價不變；對不上的分割不採用', () => {
  // 100 → 一股變四股 → 25；第 1 天除息 2%
  const rows = [102, 100, 25, 26].map((c, i) => row(i, c)), y = { bars: [25.5, 25, 25, 26].map((c, i) => row(i, c)), adj: [24.99, 25, 25, 26] }, r = rebuild(y, rows, { [D(1)]: 0.98, [D(2)]: 0.25 }, true, [[D(2), 0.25], [D(3), 0.5]]);
  assert.deepEqual(r.sp, [[D(2), 0.25]], '第 3 天沒有對應的跳動'); same(r.bars.map(x => x[4]), [25.5, 25, 25, 26]); same(r.bars.map(x => x[5]), [4e6, 4e6, 1e6, 1e6]); same(r.adj, [24.99, 25, 25, 26]); assert.equal(suspect(r), null);
  assert.deepEqual(toNow(rows, []), rows); assert.deepEqual(toNow(rows, [[D(2), 0.25]]).map(x => x[4]), [25.5, 25, 25, 26]);
});
test('上次之後又分割：留存的舊價格會一起換算，不會變成假的大跌', () => {
  const old = { bars: [96, 98, 100].map((c, i) => row(i, c)), adj: [96, 98, 100] }, fresh = { bars: [row(0, 24), row(2, 25), row(3, 26)], adj: [24, 25, 26] };
  const a = keepOld(fresh, old); assert.deepEqual(a.bars.map(x => x[4]), [24, 24.5, 25, 26], '補回來的那天'); same(a.adj, [24, 24.5, 25, 26]); const b = carry(fresh, old); assert.deepEqual(b.bars.map(x => x[4]), [24, 24.5, 25, 26]); same(b.adj, [24, 24.5, 25, 26]); assert.equal(suspect(b), null);
});
test('分割清單合併：前後半個月內算同一件事，照日期排好', () => assert.deepEqual(addSp([['2026-09-01', 0.05]], [['2026-08-27', 0.05], ['2020-01-02', 2]]), [['2020-01-02', 2], ['2026-09-01', 0.05]]));
test('ETF 配息照官方的日期：重複記的、多出來的拿掉，日期差一天的改正，漏掉的補上；分割過的用當時的股價', () => {
  const bars = Array.from({ length: 9 }, (_, i) => row(i, i < 7 ? 25 : 24)), sp = [[D(6), 0.25]], ex = { [D(1)]: 0.98, [D(5)]: 0.99, [D(7)]: 0.96 };
  const dv = [[D(1), 2, 0, 2], [D(2), 2, 0, 2], [D(4), 1, 0, 1], [D(8), 0.5, 0, 2]]; assert.deepEqual(etfDiv(dv, ex, bars, { upto: D(7), sp }), [[D(1), 2, 0, 2], [D(5), 1, 0, 1], [D(7), 1, 0, 4], [D(8), 0.5, 0, 2]]); assert.equal(etfDiv(dv, null, bars), dv);
  assert.ok(trusted(dv, ex) === false && trusted(dv.slice(0, 1), ex) && trusted([], {}) && !trusted(dv, {}) && trusted([], ex) && trusted([[D(1), 0, 0.1]], ex), '官方表涵蓋一半以上才採用');
});
test('配息和還原價互相對帳：金額或還原價有一個錯就列出來，晚幾天才調整的不算', () => {
  const bars = Array.from({ length: 8 }, (_, i) => row(i, 100)), adj = k => bars.map((r, i) => i < k ? 98 : 100); assert.deepEqual(oddDiv({ bars, adj: adj(2) }, [[D(2), 2, 0, 2]]), []); assert.deepEqual(oddDiv({ bars, adj: adj(3) }, [[D(2), 2, 0, 2]]), []); assert.deepEqual(oddDiv({ bars, adj: adj(2) }, [[D(2), 5, 0, 5]]), [D(2)]); assert.deepEqual(oddDiv({ bars, adj: adj(2) }, [[D(2), 0, 0.05, 0]]), [D(2)]);
});
test('用官方資料重建時，掛牌前（興櫃）的除權息官方表沒有列，照來源的留著', () => {
  const rows = Array.from({ length: 6 }, (_, i) => row(i, i < 2 ? 100 : i < 4 ? 97 : 95)), adj = rows.map((r, i) => r[4] * (i < 2 ? 0.97 * 0.98 : i < 4 ? 0.98 : 1)), b = { bars: rows, adj }, f = r => r.adj.map((v, i) => Math.round(v / r.bars[i][4] * 1e4) / 1e4);
  assert.deepEqual(f(rebuild(b, rows, {}, true, [], D(3))), [0.97, 0.97, 1, 1, 1, 1]); assert.deepEqual(f(rebuild(b, rows, {}, true)), [1, 1, 1, 1, 1, 1]); assert.deepEqual(f(rebuild(b, rows, { [D(4)]: 0.98 }, true, [], D(3))), [0.9506, 0.9506, 0.98, 0.98, 1, 1]);
});
// 掛牌前（興櫃）：官方交易到下午三點，來源常只記到一點半，六成的日子差 1% 到 4%。wob：固定的假雜訊；src：來源的資料，f 是來源的還原係數
const wob = i => i % 5 < 2 ? 1 : 1 + [0.012, -0.02, 0.036][i % 3] * (i % 7 < 4 ? 1 : -0.6), factors = b => b.adj.map((v, i) => v / b.bars[i][4]), src = (rows, on, f = () => 1, k = () => 1) => { const px = rows.map((r, i) => r[4] * k(i) * (i < on ? wob(i) : 1)); return { bars: px.map((c, i) => row(i, c)), adj: px.map((c, i) => c * f(i)) }; };
test('掛牌前兩邊收盤價常差一點：不能當成股價調整，誤差才不會累積；配息、配股照來源的', () => {
  const rows = Array.from({ length: 80 }, (_, i) => row(i, 100 + Math.sin(i / 6) * 8)), f = i => i < 20 ? 0.96 * 0.8 : i < 30 ? 0.96 : 1, r = rebuild(src(rows, 60, f), rows, {}, true, [], D(60)); // 第 20 天配股兩成五、第 30 天除息 4%
  factors(r).forEach((v, i) => near(v, f(i), 1e-9)); assert.equal(climbs(r), null); assert.deepEqual(r.bars.map(x => x[4]), rows.map(x => x[4])); factors(rebuild(src(rows, 60, f), rows, {}, false, [], D(60))).forEach((v, i) => near(v, f(i), 1e-9)); // 沒有官方表也一樣
});
test('掛牌前整段都差同一個倍數的是現金增資，和掛牌後一樣不調整；真的分割才換算', () => {
  const rows = Array.from({ length: 80 }, (_, i) => row(i, 100)); factors(rebuild(src(rows, 60, undefined, i => i < 40 ? 0.93 : 1), rows, {}, true, [], D(60))).forEach(v => near(v, 1, 1e-9));
  const cut = rows.map((r, i) => i < 40 ? row(i, 1000) : r), r = rebuild(src(cut, 60, undefined, i => i < 40 ? 0.1 : 1), cut, {}, true, [[D(40), 0.1]], D(60)); r.bars.forEach(x => near(x[4], 100, 1e-9)); factors(r).forEach(v => near(v, 1, 1e-9));
});
test('掛牌首日沒有漲跌幅限制：真的大跌不能當成除權；來源那天的價格記錯也不受影響；還沒有掛牌後的資料也可以算', () => {
  const rows = Array.from({ length: 60 }, (_, i) => row(i, i < 40 ? 245 : 187)), y = src(rows, 40); y.bars[40] = row(40, 245); y.adj[40] = 245; for (const full of [true, false]) { const r = rebuild(y, rows, {}, full, [], D(40)); factors(r).forEach(v => near(v, 1, 1e-9)); assert.equal(r.bars[40][4], 187); }
  factors(rebuild(src(rows, 60), rows, {}, true, [], D(61))).forEach(v => near(v, 1, 1e-9)); const first = rows.slice(40); factors(rebuild({ bars: [row(40, 245), ...first.slice(1)], adj: [245, ...first.slice(1).map(x => x[4])] }, first, {}, true, [], D(40))).forEach(v => near(v, 1, 1e-9)); // 從掛牌日才有資料
});
test('比官方更早、又在掛牌前的日子：來源的價格整段低了 9%（現金增資），接起來不會有假的跳動；換股成立的公司也接得上', () => {
  const rows = Array.from({ length: 60 }, (_, i) => row(i, 200)), y = src(rows, 40, i => i < 20 ? 0.97 : 1, i => i < 30 ? 0.91 : 1), r = rebuild(y, rows.slice(5), {}, true, [], D(40)); assert.equal(r.bars.length, 60); r.bars.slice(0, 5).forEach((x, i) => near(x[4] / 200, wob(i), 0.02)); factors(r).forEach((v, i) => near(v, i < 20 ? 0.97 : 1, 1e-9));
  // 掛牌那天一股換成原本的兩股：掛牌前只有來源的資料，已經換算過；官方從掛牌那天開始
  const z = { bars: rows.map((x, i) => i < 30 ? row(i, 198) : x), adj: rows.map((x, i) => (i < 30 ? 198 : 200) * (i < 10 ? 0.95 : 1)) }, q = rebuild(z, rows.slice(30), {}, true, [[D(30), 2]], D(30)); assert.equal(q.bars.length, 60); near(q.bars[29][4], 198, 1e-9); factors(q).forEach((v, i) => near(v, i < 10 ? 0.95 : 1, 1e-9));
});
test('來源記了分割、官方的表沒有：採用了就要連還原價一起換算', () => {
  const rows = [100, 100, 108, 109].map((c, i) => row(i, c)), m = 1.15, y = { bars: [115, 115, 108, 109].map((c, i) => row(i, c)), adj: [115, 115, 108, 109] }; for (const on of ['', D(0), D(2)]) { const r = rebuild(y, rows, {}, true, [[D(2), m]], on); same(r.bars.map(x => x[4]), [115, 115, 108, 109]); same(r.adj, [115, 115, 108, 109], on); assert.equal(climbs(r), null); }
});
test('掛牌以後照舊：減資只在恢復交易前幾天反映在來源的價格裡，也要算進去', () => {
  const rows = [40, 39.9, 40.1, 40, 39.8, 40, 44.4, 43.6].map((c, i) => row(i, c)), k = 1.136, px = rows.map((r, i) => i < 3 || i > 5 ? r[4] : r[4] * k), y = { bars: px.map((c, i) => row(i, c)), adj: px.map((c, i) => c) }, r = rebuild(y, rows, {}, true, [[D(6), k]]); assert.deepEqual(r.sp, [[D(6), k]]);
  same(r.adj, rows.map((x, i) => i < 6 ? x[4] * k : x[4])); same(r.bars.map(x => x[4]), r.adj);
});
test('減資退還現金、恢復交易又跌停：原價只漲 16%，仍然是減資，要換算成現在的股數', () => {
  const m = 1 / 0.7, rows = [31.1, 31.1, 36.15, 33.75].map((c, i) => row(i, c)), y = { bars: [31.1 * m, 31.1 * m, 36.15, 33.75].map((c, i) => row(i, c)), adj: [31.1 * m * 0.9035, 31.1 * m * 0.9035, 36.15, 33.75] }, r = rebuild(y, rows, {}, true, [[D(2), m]]);
  assert.deepEqual(r.sp, [[D(2), m]]); near(r.bars[1][4], 31.1 * m, 1e-6); near(r.adj[1], 31.1 * m * 0.9035, 1e-6); assert.equal(climbs(r), null); assert.equal(rebuild(y, [31.1, 31.1, 32, 33.75].map((c, i) => row(i, c)), {}, true, [[D(2), m]]).sp.length, 0, '沒有超過漲停的不算');
});
test('還原係數往回變大就是算錯：漏了減資，或把雜訊當成調整', () => {
  const b = f => ({ bars: f.map((_, i) => row(i, 100)), adj: f.map(v => v * 100) }); assert.equal(climbs(b([0.9, 0.95, 0.95, 1])), null); assert.equal(climbs(b([0.9, 0.95, 0.93, 1])), D(2)); assert.equal(climbs(b([1.005, 1, 1])), null, '四捨五入的誤差'); assert.equal(climbs(b([1])), null);
});
test('颱風臨時休市：官方寫原定的除息日、來源寫恢復交易那天，算同一筆；來源差幾天的以官方日期為準', () => {
  const bars = [row(0, 100), row(1, 100), row(4, 96), row(5, 96), row(6, 96)], ex = { [D(3)]: 0.96 }, o = { upto: D(6) }, one = [[D(4), 4, 0, 4]];
  assert.deepEqual(fixDiv([[D(4), 4, 0]], ex, bars, o), one); assert.deepEqual(fixDiv([[D(5), 4, 0]], ex, bars, o), one, '差一天'); assert.deepEqual(fixDiv([[D(4), 4, 0], [D(5), 4, 0]], ex, bars, o), one, '已經有人認的不會再認一次');
  assert.ok(trusted(one, ex, bars)); assert.deepEqual(etfDiv(one, ex, bars, o), one);
});
test('同一天配息又配股：現金被除過倍數的，用官方參考價找出公告的金額', () => {
  const bars = [row(0, 1465), row(1, 715)], ex = { [D(1)]: 715 / 1465 }, o = { upto: D(1) }, right = [[D(1), 35, 1, 2.389]]; assert.deepEqual(fixDiv([[D(1), 17.5, 1]], ex, bars, o), right); assert.deepEqual(fixDiv([[D(1), 35, 1]], ex, bars, o), right);
});
test('漏掉的分割：來源某一天寫錯、沒有漲跌幅限制的 ETF 盤中漲一倍、離譜的倍數，都不當成分割', () => {
  const U = b => unsplit(b, b.map(r => r[4])), c = u => u.bars.map(r => +r[4].toFixed(4));
  // 南光 2025-01-10：那一天的價格多乘 100，成交量是對的
  const a = U([['2025-01-08', 41.5, 41.5, 41, 41.1, 41], ['2025-01-09', 41.35, 41.4, 40.9, 41.2, 107], ['2025-01-10', 4335, 4335, 4175, 4215, 320], ['2025-01-13', 42.5, 43.2, 41.9, 42, 278], ['2025-01-14', 42, 42, 41.45, 41.45, 87]]);
  assert.deepEqual(a.sp, []); assert.deepEqual(c(a), [41.1, 41.2, 42.15, 42, 41.45]); assert.deepEqual(a.bars.map(r => Math.round(r[5])), [41, 107, 320, 278, 87]); assert.ok(a.adj.every((v, i) => Math.abs(v - a.bars[i][4]) < 1e-9));
  // 00668K 2026-12-21：沒有成交的那天混進另一個幣別的價格，沿用前一天
  const k = U([['2026-12-17', 17.52, 17.52, 17.52, 17.52, 2], ['2026-12-18', 17.91, 17.91, 17.91, 17.91, 2], ['2026-12-21', 60.15, 60.15, 60.15, 60.15, 0], ['2026-12-22', 18.23, 18.23, 18.23, 18.23, 2]]); assert.deepEqual(k.sp, []); assert.deepEqual(c(k), [17.52, 17.91, 17.91, 18.23]); assert.equal(k.bars[2][5], 0); assert.equal(k.adj[2], k.adj[1]);
  // 00887 2024 年 10 月：盤中真的漲一倍，隔天跌一半
  assert.equal(U([['2024-10-01', 12.26, 13, 12.04, 12.35, 8], ['2024-10-04', 13.11, 19.5, 13.11, 17.95, 27], ['2024-10-07', 18.11, 38.83, 18.11, 38.83, 83], ['2024-10-08', 31.43, 33, 19.81, 20, 122], ['2024-10-11', 25.3, 25.3, 21.15, 22.15, 16], ['2024-10-14', 12.49, 18.66, 8.5, 10.86, 105]]), null);
  // 光耀 2022-05-05：更早的價格差了快一萬倍，只換算價格，不能叫人補記「1 股變 9,654 股」
  const g = U([['2022-05-03', 205000, 207500, 202000, 207500, 10], ['2022-05-04', 209500, 209500, 205500, 209000, 10], ['2022-05-05', 20.9, 21.7, 20.9, 21.65, 111]]); assert.deepEqual(g.sp, []); assert.ok(g.bars[1][4] > 20 && g.bars[1][4] < 23);
  // 真的分割還是要認得，前後兩次分割也不會被當成寫錯
  assert.deepEqual(U([['2026-01-02', 200, 202, 198, 200, 1], ['2026-01-05', 50, 51, 49, 50, 4]]).sp, [['2026-01-05', 0.25]]); assert.deepEqual(U([['2026-01-02', 200, 202, 198, 200, 1], ['2026-01-05', 50, 51, 49, 50, 4], ['2026-01-06', 50, 51, 49, 50, 4], ['2026-01-07', 25, 25.5, 24.5, 25, 8]]).sp, [['2026-01-05', 0.25], ['2026-01-07', 0.5]]);
});
test('離開市場好幾年又回來的股票：只留回來之後的價格，開頭沒有成交的也不要；中間只停牌幾個月的不動', () => {
  const b = (d, c, v = 1000) => [d, c, c, c, c, v]; assert.equal(lately([b('2019-01-03', 2.7), b('2019-01-04', 2.3), b('2024-12-26', 2.3, 0), b('2024-12-27', 2.3, 0), b('2024-12-31', 44.4), b('2025-01-02', 49.3)]), 4);
  assert.equal(lately([b('2024-01-03', 20), b('2024-08-01', 22), b('2024-08-02', 23)]), 0); assert.equal(lately([]), 0);
});
test('快取裡停市日的假 K 棒會清掉；有量的、日曆範圍外的都不動', () => {
  const cal = ['2026-10-21', '2026-10-22', '2026-10-27'], bar = (d, v) => [d, 10, 10, 10, 10, v]; assert.deepEqual(ghosts([bar('2026-10-20', 0), bar('2026-10-21', 5), bar('2026-10-22', 0), bar('2026-10-23', 0), bar('2026-10-27', 5), bar('2026-10-28', 0)], cal), [true, true, true, false, true, true]);
  assert.equal(ghosts([bar('2026-10-22', 5), bar('2026-10-23', 7)], cal), null, '有量就不是假的，留給檢查去看'); assert.equal(ghosts([bar('2026-10-23', 0)], []), null, '沒有日曆就不刪');
});
