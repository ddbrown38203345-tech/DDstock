// 資料解析、彙整輸出與本機伺服器
import test from 'node:test'; import assert from 'node:assert/strict';
import * as P from '../lib/providers.mjs';
import { compose } from '../lib/compose.mjs'; import { qualify, rowFund } from '../web/core/stock.js'; import { demo } from '../lib/demo.mjs'; import { THEMES } from '../lib/universe.mjs';
import { withRev } from '../web/core/finmind.js'; import { themeBacktest } from '../web/core/themes.js'; import { unpack, padLeft } from '../web/core/kbars.js'; import { INDEX } from '../web/core/indices.js'; import { server } from '../server.mjs'; import { verify } from '../scripts/verify-data.mjs'; import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { dirname, join } from 'node:path';

test('數字與民國日期', () => { assert.equal(P.num('1,234.5'), 1234.5); assert.equal(P.num('--'), null); assert.equal(P.num('除息'), null); assert.equal(P.num('+3.2'), 3.2); assert.equal(P.num('<p>-</p>'), null); assert.equal(P.rocDate('1151224'), '2026-12-24'); assert.equal(P.rocDate('115/12/24'), '2026-12-24'); assert.equal(P.rocDate('20261224'), '2026-12-24'); assert.equal(P.rocDate('亂碼'), null); });

const chart = (ts, o, meta = {}) => ({ chart: { result: [{ meta: { gmtoffset: 28800, ...meta }, timestamp: ts, indicators: { quote: [o], adjclose: [{ adjclose: o.adj || o.close }] } }] } });
test('Yahoo：略過空值、換算當地日期、同日取最後一筆', () => { const t = Date.parse('2026-12-23T01:00:00Z') / 1000, x = P.parseYahoo(chart([t, t + 86400, t + 86400 + 3600], { open: [10, null, 11], high: [12, null, 13], low: [9, null, 10], close: [11, null, 12], volume: [5, null, 6], adj: [10.5, null, 12] })); assert.deepEqual(x.bars, [['2026-12-23', 10, 12, 9, 11, 5], ['2026-12-24', 11, 13, 10, 12, 6]]); assert.deepEqual(x.adj, [10.5, 12]); assert.equal(P.parseYahoo({}), null); });
const yh = (c, { splits = [], divs = [], adj = c, v = 1000, meta = { currency: 'TWD' } } = {}) => { const t = i => Date.parse('2026-01-05T01:00:00Z') / 1000 + i * 86400, b = chart(c.map((_, i) => t(i)), { open: c, high: c, low: c, close: c, volume: c.map((_, i) => v[i] ?? v), adj }, meta); b.chart.result[0].events = { splits: Object.fromEntries(splits.map(([i, a, z]) => [t(i), { date: t(i), numerator: a, denominator: z }])), dividends: Object.fromEntries(divs.map(([i, amount]) => [t(i), { date: t(i), amount }])) }; return P.parseYahoo(b); }, day = i => new Date(Date.UTC(2026, 0, 5 + i)).toISOString().slice(0, 10), close = x => x.bars.map(r => Math.round(r[4] * 100) / 100);
test('Yahoo：配股保留當年的成交價，分割換算成現在的股數，配息還原成當年公告的金額', () => {
  // 原價 105 →（配股 5%）100 →（除息 2 元）98 →（一股變四股）24.5；Yahoo 給的全部往下調過
  const x = yh([25, 25, 24.5, 24.5, 24.6], { splits: [[1, 105, 100], [3, 4, 1]], divs: [[2, 0.5]], adj: [24.5, 24.5, 24.5, 24.5, 24.6], meta: {} }); assert.deepEqual(close(x), [26.25, 25, 24.5, 24.5, 24.6]); assert.deepEqual(x.adj, [24.5, 24.5, 24.5, 24.5, 24.6], '還原價不變'); assert.equal(Math.round(x.bars[0][5] * 1.05), 1000);
  assert.deepEqual(x.sp, [[day(3), 0.25]]); assert.deepEqual(x.div, [[day(1), 0, 0.05, 0], [day(2), 2, 0, 2]], '配息 2 元、除息前 100 元，殖利率 2%');
});
test('Yahoo：清單有分割、價格卻沒調整的會補上，日期差幾天也認得；單獨一天的壞資料不會被當成分割', () => {
  const a = yh([400, 404, 101, 100, 102, 103], { splits: [[4, 4, 1]], meta: {} }); assert.deepEqual(close(a), [100, 101, 101, 100, 102, 103]); assert.deepEqual(a.adj, [100, 101, 101, 100, 102, 103]); assert.deepEqual(a.sp, [[day(2), 0.25]]); assert.equal(a.bars[0][5], 4000);
  const b = yh([100, 101, 25, 99, 100, 101, 102], { splits: [[2, 4, 1]], meta: {} }); assert.deepEqual(close(b), [100, 101, 25, 99, 100, 101, 102]); assert.deepEqual(b.sp, [[day(2), 0.25]]);
  const c = yh([10, 10, 9.6, 9.5], { splits: [[2, 1, 2]] }); assert.deepEqual(c.sp, [[day(2), 2]], '減資'); assert.deepEqual(close(c), [10, 10, 9.6, 9.5]); assert.deepEqual(yh([10, 11]).sp, []);
});
const r3 = l => l.map(v => Math.round(v * 1e3) / 1e3);
test('Yahoo：同一天有現金又有配股，照交易所公式還原；剛好兩倍又有現金的是配股 10 元', () => {
  // 100 元，配 4 元現金和 3 元股票：參考價 (100 − 4) ÷ 1.3＝73.846
  const a = yh([76.923, 73.846, 74], { splits: [[1, 13, 10]], divs: [[1, 4]], adj: [70, 73.846, 74] }); assert.deepEqual(close(a), [100, 73.85, 74]); assert.deepEqual(r3(a.adj), [73.846, 73.846, 74]); assert.deepEqual(a.div, [[day(1), 4, 0.3, 4]]); assert.deepEqual(a.sp, []);
  // 46.8 元配 4 元加 3 元股票後又跌 7%：不能因為跌得多就當成「沒有調整過」
  assert.deepEqual(close(yh([36, 30.5, 32], { splits: [[1, 13, 10]], divs: [[1, 4]] })), [46.8, 30.5, 32]);
  // 台股面額分割一定停牌換股票；沒有停牌的大倍數是配股
  const q = o => yh([50, 50, 50, 50, 50, 50, 50, 51], { splits: [[1, 4, 1]], ...o }); assert.deepEqual(q().div, [[day(1), 0, 3, 0]]); assert.equal(close(q())[0], 200); for (const o of [{ v: [1000, 0, 0, 0, 0, 0, 0, 1000] }, { meta: { currency: 'USD' } }]) assert.deepEqual([q(o).div, q(o).sp], [[], [[day(1), 0.25]]]);
  const b = yh([100, 95, 96], { splits: [[1, 2, 1]], divs: [[1, 10]] }); assert.deepEqual([close(b), r3(b.adj), b.sp, b.div], [[200, 95, 96], [95, 95, 96], [], [[day(1), 10, 1, 5]]]);
});
test('Yahoo：除權前一天那根被多除一次的，乘回去', () => {
  // 每天都在漲跌停內：156 → 164.4 →（配 1 元現金、2.5 元股票，參考價 130.7）136
  const a = yh([120, 124.8, 105.2, 136, 132.5], { splits: [[3, 5, 4]], divs: [[3, 1]], adj: [119, 123.8, 104.4, 136, 132.5] }); assert.deepEqual(close(a), [150, 156, 164.38, 136, 132.5]); assert.ok(Math.abs(a.adj[3] / a.adj[2] - 136 / ((164.375 - 1) / 1.25)) < 1e-3 && Math.abs(a.adj[2] / a.adj[1] - 164.375 / 156) < 2e-3); assert.deepEqual(close(yh([120, 124.8, 131.5, 136, 132.5], { splits: [[3, 5, 4]] })), [150, 156, 164.38, 136, 132.5]);
});
test('Yahoo：減資退還的股款不是股利，還原後等於恢復交易的參考價；停牌中途才跳價的也認得', () => {
  // 14.7 元減資 20%、每股退 2 元：參考價 (14.7 − 2) ÷ 0.8＝15.875。來源把退款多乘了一次 1.25
  const a = yh([18.375, 18.375, 18.375, 15.875, 16], { splits: [[1, 8, 10]], divs: [[1, 2.5]], adj: [16, 18.375, 18.375, 15.875, 16], v: [1000, 0, 0, 1000, 1000] }); assert.deepEqual([a.div, a.sp, r3(a.adj)[0], close(a)[0]], [[], [[day(1), 1.25]], 15.875, 18.38]);
  // 退款記在停牌第一天、分割記在恢復交易那天：是同一件事，不能當成股利
  const m = yh([70, 70, 70, 59, 56], { splits: [[3, 1, 2]], divs: [[1, 10]], adj: [60, 70, 70, 59, 56], v: [1000, 0, 0, 1000, 1000] }); assert.deepEqual([m.div, r3(m.adj)], [[], [60, 60, 60, 59, 56]]);
  // 退款占股價將近一半時，恢復交易後幾天的正常漲跌不能被當成分割
  const t = yh([43.35, 43.35, 23.3, 23, 22.9, 23.1, 22.8, 23, 22.7], { splits: [[1, 33, 100]], divs: [[1, 6.2]], adj: [34, 40, 23.3, 23, 22.9, 23.1, 22.8, 23, 22.7], v: [1000, 0, 1000, 1000, 1000, 1000, 1000, 1000, 1000] }); assert.equal(close(t)[0], 43.35); assert.ok(Math.abs(t.adj[0] - (43.35 - 6.7 / 0.33)) < 1e-6);
  const b = yh([5.2, 5.2, 5.2, 26, 26, 26.1, 26.2, 26.1], { splits: [[1, 1, 5]], v: [1000, 0, 0, 0, 1000, 1000, 1000, 1000] }); assert.deepEqual([close(b), b.sp], [[26, 26, 26, 26, 26, 26.1, 26.2, 26.1], [[day(4), 5]]]);
  // 停牌前兩天已經換算過、停牌期間又寫回舊價格：仍然只換算一次
  assert.deepEqual(close(yh([6.7, 6.7, 28, 28.1, 7, 28.1, 28.4, 27.2], { splits: [[4, 1, 4]], v: [1000, 1000, 1000, 1000, 0, 0, 1000, 1000] })), [26.8, 26.8, 28, 28.1, 28.1, 28.1, 28.4, 27.2]);
  // 來源沒寫退款：減資 50%、停牌前 23 元，恢復交易的參考價是 (23 − 5) ÷ 0.5＝36，不是 46
  assert.equal(r3(yh([46, 46, 34, 34.5], { splits: [[1, 1, 2]], v: [1000, 0, 1000, 1000] }).adj)[0], 36); assert.equal(r3(yh([46, 46, 44, 44.5], { splits: [[1, 1, 2]], v: [1000, 0, 1000, 1000] }).adj)[0], 46, '彌補虧損的減資不動');
  // 23 元減資 10%、退 1 元：參考價 24.44。跌幅沒有超過跌停，靠前一年發過現金股利認出來
  const cut = divs => r3(yh([26, 25.556, 25.556, 24.6, 24.7], { splits: [[2, 9, 10]], divs, v: [1000, 1000, 0, 1000, 1000], adj: [25, 25.556, 25.556, 24.6, 24.7] }).adj)[1]; assert.equal(cut([[1, 0.5]]), 24.445); assert.equal(cut([]), 25.556);
});
test('Yahoo：有配息卻完全沒有還原的補上；剛分割、以前的配息還沒往下調的不會多乘', () => {
  const a = yh([50, 48, 48.5, 48, 48, 48], { divs: [[1, 2]] }); assert.deepEqual([r3(a.adj), a.div], [[48, 48, 48.5, 48, 48, 48], [[day(1), 2, 0, 4]]]);
  assert.deepEqual(yh([20, 19.75, 19.75, 19.75, 19.8], { splits: [[3, 8, 1]], divs: [[1, 2]], adj: [19.75, 19.75, 19.75, 19.75, 19.8], meta: {} }).div, [[day(1), 2, 0, 1.25]]);
});
test('Yahoo：還在交易中的最後一根不當成收盤；匯率除外', () => { const now = Math.floor(Date.now() / 1000), q = { open: [1, 1], high: [1, 1], low: [1, 1], close: [1, 1], volume: [1, 1] }, live = { currentTradingPeriod: { regular: { start: now - 3600, end: now + 3600 } } }; assert.equal(P.parseYahoo(chart([now - 86400, now - 60], q, live)).bars.length, 1); assert.equal(P.parseYahoo(chart([now - 86400, now - 60], q, { ...live, instrumentType: 'CURRENCY' })).bars.length, 2); assert.equal(P.parseYahoo(chart([now - 86400, now - 60], q, { currentTradingPeriod: { regular: { start: now - 7200, end: now - 30 } } })).bars.length, 2); });

test('全市場行情：上市上櫃合併，只留股票與 ETF，沒有成交的略過', () => { const q = P.parseQuotes([{ Date: '1151224', Code: '2330', Name: '台積電', OpeningPrice: '2,100', HighestPrice: '2140', LowestPrice: '2095', ClosingPrice: '2120', TradeVolume: '14,879,000', TradeValue: '31,500,000,000', Change: '55' }, { Date: '1151224', Code: '1101B', Name: '特別股', ClosingPrice: '50' }, { Date: '1151224', Code: '9999', Name: '沒成交', ClosingPrice: '' }], [{ Date: '1151224', SecuritiesCompanyCode: '6488', CompanyName: '環球晶', Open: '400', High: '410', Low: '395', Close: '405', TradingShares: '1000000', TransactionAmount: '405000000', Change: '+5' }]); assert.deepEqual(Object.keys(q).sort(), ['2330', '6488']); assert.equal(q['2330'].date, '2026-12-24'); assert.equal(q['2330'].v, 14879000); assert.equal(q['6488'].mk, '上櫃'); assert.equal(q['6488'].chg, 5); });
test('本益比空白：平常代表虧損；手上完整四季加起來是賺的，就當缺資料，不寫虧損；晚到的報價標出日期', () => {
  const raw = demo('2026-12-24', { days: 300, stocks: 12 }), [a, b, c] = raw.list.map(x => x.id), q = [[20254, 1], [20261, 1], [20262, 1], [20263, 1]];
  for (const id of [a, b, c]) { raw.val[id] = { pe: null, pb: 2, yield: 1 }; raw.eps[id] = { ...raw.eps[id], year: 2026, q: 3 }; }
  const was = raw.finHist, sum = k => q.map(([d, v]) => [d, 1e9, 1e8, 1e8, 1e8, v * k]); raw.finHist = id => id === a ? { q: sum(1), rev: [] } : id === b ? { q: sum(-1), rev: [] } : id === c ? null : was(id);
  raw.quotes[c] = { ...raw.quotes[c], date: '2026-12-23' };
  const S = run(raw).stocks, row = id => Object.fromEntries(S.cols.map((k, i) => [k, S.rows.find(r => r[0] === id)[i]])), why = id => qualify(rowFund(row(id)));
  assert.deepEqual([row(a).ls, row(a).epsTTM, row(b).ls, row(b).epsTTM, row(c).ls], [null, 4, 1, -4, 1]); assert.equal(why(a).pass, false, '缺本益比還是不算通過'); assert.doesNotMatch(why(a).why, /虧損/); assert.equal(why(b).why, '近四季虧損');
  assert.deepEqual([row(a).asOf, row(c).asOf], [null, '2026-12-23']);
});
test('本益比：0、負數與空白都當成沒有本益比', () => { const v = P.parseValuation([{ Code: '2330', PEratio: '21.6', PBratio: '7.86', DividendYield: '1.04' }, { Code: '2409', PEratio: '', PBratio: '0.5', DividendYield: '0' }], [{ SecuritiesCompanyCode: '6488', PriceEarningRatio: '0.00', PriceBookRatio: '2', YieldRatio: '3' }]); assert.equal(v['2330'].pe, 21.6); assert.equal(v['2409'].pe, null); assert.equal(v['6488'].pe, null); });
test('月營收與季報：千元換成元，稅前淨利＝營業利益＋業外', () => { const r = P.parseRevenue([{ 公司代號: '2330', 資料年月: '11511', '營業收入-當月營收': '561910000', '營業收入-去年同月增減(%)': '63.5', '營業收入-上月比較增減(%)': '2', '累計營業收入-當月累計營收': '5000000000', '累計營業收入-前期比較增減(%)': '45.3' }])['2330']; assert.equal(r.rev, 561910000000); assert.equal(r.yoy, 63.5); assert.equal(r.cumYoY, 45.3); const e = P.parseEps([{ 公司代號: '2330', 年度: '115', 季別: '3', '基本每股盈餘(元)': '78.8', 營業收入: '100', 營業利益: '50', 營業外收入及支出: '-10', 稅後淨利: '35' }])['2330']; assert.deepEqual([e.year, e.q, e.eps, e.opIncome, e.preTax, e.netIncome], [115, 3, 78.8, 50000, 40000, 35000]); });
test('上櫃法人：用欄位全名對齊，不會抓到不含陸資的那一欄', () => { const r = P.parseInstOTC([{ Date: '1151224', SecuritiesCompanyCode: '6488', 'Foreign Investors include Mainland Area Investors (Foreign Dealers excluded)-Difference': '1', 'Foreign Investors Include Mainland Area Investors - Difference': '70', 'SecuritiesInvestmentTrustCompanies-Difference': '8', 'Dealers-Difference': '-9' }, { Date: '1151224', SecuritiesCompanyCode: '70001P' }]); assert.deepEqual(r, { date: '2026-12-24', rows: { 6488: [70, 8, -9] } }); });
test('FinMind：法人、期貨、融資、營收、季報', () => {
  const r = [['Foreign_Investor', 10, 4], ['Foreign_Dealer_Self', 1, 0], ['Investment_Trust', 0, 2], ['Dealer_self', 3, 1], ['Dealer_Hedging', 1, 1]].map(([name, buy, sell]) => ({ date: '2026-12-24', name, buy, sell }));
  assert.deepEqual(P.parseInstStock([...r, { date: '2026-12-23', name: 'Investment_Trust', buy: 5, sell: 0 }]), [['2026-12-23', 0, 5, 0], ['2026-12-24', 7, -2, 2]]); assert.deepEqual(P.parseTotalInst([...r, { date: '2026-12-24', name: 'total', buy: 99, sell: 0 }]), { '2026-12-24': { f: 7, t: -2, d: 2 } });
  assert.deepEqual(P.parseFutures([{ date: 'd', institutional_investors: '外資', long_open_interest_balance_volume: 5, short_open_interest_balance_volume: 9 }, { date: 'd', institutional_investors: '投信', long_open_interest_balance_volume: 1, short_open_interest_balance_volume: 0 }]), { d: -4 });
  assert.deepEqual(P.parseMarginHist([{ date: 'd', MarginPurchaseTodayBalance: 3, ShortSaleTodayBalance: 1 }]), [['d', 3, 1]]); assert.deepEqual(P.parseRevHist([{ revenue_year: 2026, revenue_month: 11, revenue: 9 }, { revenue_year: 2025, revenue_month: 12, revenue: 7 }, { revenue_year: 2026, revenue_month: 12, revenue: 0 }]), [[202512, 7], [202611, 9]]);
  assert.deepEqual(P.parseFinHist([['Revenue', 100], ['GrossProfit', 40], ['OperatingIncome', 30], ['IncomeAfterTaxes', 20], ['EPS', 1.5]].map(([type, value]) => ({ date: '2026-09-30', type, value }))), [[20263, 100, 40, 30, 20, 1.5]]);
  assert.deepEqual(withRev([[20262, null, 1, 1, 1, 1], [20263, null, 1, 1, 1, 1], [20264, 5, 1, 1, 1, 1]], [[202604, 1], [202605, 2], [202606, 3], [202607, 1], [202608, 2]]), [[20262, 6, 1, 1, 1, 1], [20263, null, 1, 1, 1, 1], [20264, 5, 1, 1, 1, 1]], '銀行沒有單季營收：三個月都有才補，缺一個月就不補');
});
test('財務體質：負債比、流動比、質押', () => { const b = P.parseBalance([{ 公司代號: '2330', 資產總計: '100', 負債總計: '30', 流動資產: '50', 流動負債: '20', 每股參考淨值: '270' }])['2330']; assert.deepEqual(b, { debt: 30, cur: 250, bvps: 270 }); assert.deepEqual(P.parsePledge([{ 公司名稱: '3040      遠見  99.36\r\n1101      台泥  12.5' }]), { 3040: 99.36, 1101: 12.5 }); });
test('交易所警示：同一檔留最晚的處置期間，並讀出撮合分鐘數', () => { assert.equal(P.cnNum('二十五'), 25); assert.equal(P.cnNum('十'), 10); assert.equal(P.cnNum('兩'), 2); const f = P.parseFlags({ punishL: [{ Code: '3037', DispositionPeriod: '115/12/10～115/12/23', Detail: '約每五分鐘撮合一次' }, { Code: '3037', DispositionPeriod: '115/12/21～116/01/05', Detail: '約每二十分鐘撮合一次' }], noticeO: [{ SecuritiesCompanyCode: '6488', Date: '1151224', TradingInformation: '漲幅異常' }], modeO: [{ SecuritiesCompanyCode: '5314', SuspensionOfTrading: 'Ｙ' }] }); assert.deepEqual(f['3037'], [{ k: 'punish', from: '2026-12-21', to: '2027-01-05', min: 20 }]); assert.equal(f['6488'][0].k, 'notice'); assert.equal(f['5314'][0].k, 'stop'); });
test('除權息預告與內部人轉讓', () => { const e = P.parseExDiv([{ Code: '2330', Date: '1160105', CashDividend: '6.5', StockDividendRatio: '' }], [])['2330']; assert.deepEqual(e, [{ date: '2027-01-05', cash: 6.5, stock: 0, sub: 0, price: 0 }]); const i = P.parseInsider([{ 公司代號: '2330', 預定轉讓方式: '一般交易', '預定轉讓總股數-自有持股': '1,000', 申報人身分: '董事' }, { 公司代號: '2330', 預定轉讓方式: '贈與', '預定轉讓總股數-自有持股': '9,000', 申報人身分: '董事' }]); assert.deepEqual(i, { 2330: { shares: 1000, who: ['董事'] } }); });
test('集保：400 張以上＝第 12 到 15 級，1000 張以上＝第 15 級', () => { const t = P.parseTDCC('\uFEFF資料日期,證券代號,持股分級,人數,股數,占集保庫存數比例%\n' + [[11, 5, 1.1], [12, 4, 2.02], [13, 3, 3], [14, 2, 4], [15, 9, 60.5], [17, 99, 100]].map(([l, p, r]) => `20261219,2330  ,${l},${p},1,${r}`).join('\n')); assert.deepEqual(t, { date: '2026-12-19', rows: { 2330: [69.52, 60.5, 99] } }); });
test('族群名單沒有重複代號，每檔都有簡介', () => { for (const t of THEMES) { const s = t.stocks.map(x => x.id); assert.equal(new Set(s).size, s.length, t.name); for (const x of t.stocks) assert.ok(/^\d{4,6}[A-Z]?$/.test(x.id) && x.name && x.desc, x.id); } });

const run = raw => { const f = {}; compose(raw, (k, v) => { f[k] = JSON.parse(JSON.stringify(v)); }); return f; }, raw = demo('2026-12-24', { days: 1500, stocks: 60 }), out = run(raw);
test('輸出完整，沒有 NaN 或無限大', () => {
  for (const k of ['market', 'themes', 'stocks', 'us', 'check', 's/3037', 'k/3037', 's/US_NVDA', 'k/US_NVDA', ...INDEX.flatMap(x => [`s/IX_${x.k}`, `k/IX_${x.k}`])]) assert.ok(out[k], k);
  const walk = (v, p) => { if (typeof v === 'number') assert.ok(Number.isFinite(v), p); else if (v && typeof v === 'object') for (const k in v) walk(v[k], p + '.' + k); }; compose(raw, (k, v) => { if (k !== 'stocks') walk(v, k); }); assert.equal(out.market.fc.length, 7); assert.equal(out.market.signals.length, 22); assert.equal(out.market.index.bars.length, 130); assert.deepEqual(out.market.index.bars.at(-1).slice(0, 1), ['2026-12-24']);
});
test('K 線檔：解壓後和原始價格一致，籌碼對得上日期', () => {
  const { bars, factor } = unpack(out['k/3037'].k), src = raw.bar('3037'); assert.equal(bars.length, src.bars.length); for (const i of [0, 700, 1499]) { assert.equal(bars[i][0], src.bars[i][0]); for (const c of [1, 2, 3, 4]) assert.ok(Math.abs(bars[i][c] - src.bars[i][c]) <= 0.0051, `${i} ${c}`); assert.ok(Math.abs(factor[i] - src.factor[i]) < 1e-3); }
  const inst = raw.chip('3037').inst, f = padLeft(out['k/3037'].f, bars.length); for (const [d, v] of [inst[0], inst[150], inst.at(-1)]) assert.equal(f[bars.findIndex(b => b[0] === d)], Math.round(v / 1000)); assert.equal(f[bars.findIndex(b => b[0] === inst[0][0]) - 1] ?? null, null);
});
test('總表：欄位數一致、漲跌幅和 K 線相符', () => { const { cols, rows } = out.stocks; assert.ok(rows.length > 40); for (const r of rows) assert.equal(r.length, cols.length); const r = Object.fromEntries(cols.map((c, i) => [c, rows.find(x => x[0] === '3037')[i]])), b = raw.bar('3037').bars; assert.ok(Math.abs(r.chg - (b.at(-1)[4] / b.at(-2)[4] - 1) * 100) < 0.01); assert.equal(r.th.split(' ')[0], 'abf'); });
test('美股的槓桿 ETF：標成槓桿型、有警示、不叫人買；其他美股照常', () => { const x = out['s/US_AXTX'], y = out['s/US_NVDA'], r = out.us.rows.find(r => r.id === 'AXTX'); assert.equal(x.kind, 'lev'); assert.equal(x.a.act, 'avoid'); assert.ok(x.a.risk >= 65); assert.match(x.a.title, /單一股票的槓桿 ETF/); assert.match(x.warn[0][1], /槓桿型 ETF/); assert.deepEqual([r.act, r.lev], ['avoid', 1]); assert.equal(y.kind, undefined); assert.deepEqual(y.warn, []); assert.equal(out.us.rows.find(r => r.id === 'NVDA').lev, undefined); });
test('缺少任何一種外部資料仍可運作，缺的項目標示無資料', () => { const o = run({ ...raw, amount: null, totalInst: null, margin: null, futOI: null, us: {}, chip: () => null, rev: {}, eps: {}, val: {}, ratios: {}, balance: {}, marginStock: {}, news: {}, usBars: {}, finHist: () => null, otc: null, big: null }), s = Object.fromEntries(o.market.signals.map(g => [g.id, g.on])); assert.equal(s.fsell, null); assert.equal(s.soxweak, null); assert.ok(o.market.light.level >= 0); assert.equal(o['s/3037'].a.qualify.pass, false); assert.equal(o['s/3037'].a.chip, null); assert.equal(o['s/IX_SOX'], undefined); });
test('發布前檢查：示意資料、過期資料、收盤價對不上都會被擋下', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dd-')), put = (k, v) => { const f = join(dir, k + '.json'); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, JSON.stringify(v)); }, bad = o => verify(dir, o).filter(x => x.lv === 'bad').map(x => x.name), now = Date.parse('2026-12-25T02:00:00Z');
  try {
    assert.deepEqual(verify(dir).map(x => x.lv), ['bad']); for (const k in out) put(k, out[k]); assert.ok(bad({ now }).includes('是真實資料，不是示意資料')); assert.ok(!bad({ now }).includes('K 棒的高低與日期順序正確'));
    const cache = join(dir, 'c'); put('c/tradingDates', { data: ['2026-12-24', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'] }); assert.ok(!bad({ now, cache }).includes('大盤資料是最近的交易日')); assert.ok(bad({ now: Date.parse('2026-12-31T02:00:00Z'), cache }).includes('大盤資料是最近的交易日'));
    const S = structuredClone(out.stocks), c = S.cols.indexOf('c'); S.rows.forEach(r => { r[c] *= 1.05; }); put('stocks', S); assert.ok(bad({ now }).includes('最後一根 K 棒和官方收盤相同'));
    // 族群裡的股票改名或下市：只提醒，不擋發布，而且說得出是哪一檔
    const N = structuredClone(out.stocks), all = THEMES.flatMap(t => t.stocks.map(s => [s.id, s.name])); N.rows = [...new Map(all)].map(([id, name]) => { const r = N.rows[0].slice(); r[N.cols.indexOf('id')] = id; r[N.cols.indexOf('name')] = name; return r; }); const list = () => { put('stocks', N); return verify(dir, { now }).find(x => x.name === '族群名單和官方名單一致'); };
    assert.equal(list().lv, 'ok'); N.rows = N.rows.filter(r => r[0] !== '2408'); N.rows.find(r => r[0] === '2330')[N.cols.indexOf('name')] = '新名字'; const m = list(); assert.equal(m.lv, 'warn'); assert.match(m.note, /2330 台積電 改名為 新名字/); assert.match(m.note, /2408 南亞科 沒有行情/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test('族群太少時不給回測結論', () => { assert.equal(themeBacktest([], [1, 2, 3], [1, 1, 1]).ok, false); });
test('伺服器：擋路徑穿越、找不到回 404、沒有對外代抓的介面', async () => { await new Promise(r => server.listen(0, '127.0.0.1', r)); const u = `http://127.0.0.1:${server.address().port}`; try { assert.equal((await fetch(u + '/')).status, 200); assert.ok([403, 404].includes((await fetch(u + '/..%2fpackage.json')).status)); assert.equal((await fetch(u + '/api/live?ids=2330')).status, 404); assert.equal((await fetch(u + '/nope')).status, 404); } finally { server.close(); server.closeAllConnections(); } });
test('掛牌日期、減資參考價的解析', () => {
  const l = P.parseList([{ 公司代號: '7861', 公司簡稱: '貝爾威勒', 產業別: '28', 上市日期: '20261218', '已發行普通股數或TDR原股發行股數': '73200000' }], [{ SecuritiesCompanyCode: '6938', CompanyAbbreviation: '藍新資訊', SecuritiesIndustryCode: '30', DateOfListing: '20261023', IssueShares: '100' }, { SecuritiesCompanyCode: '1240', CompanyAbbreviation: '茂生農經', SecuritiesIndustryCode: '33' }]);
  assert.deepEqual(l.map(r => [r.id, r.on]), [['7861', '2026-12-18'], ['6938', '2026-10-23'], ['1240', null]]); assert.equal(l[0].shares, 73200000);
  assert.deepEqual(P.parseCut([{ date: '2026-11-16', ClosingPriceonTheLastTradingDay: 50, PostReductionReferencePrice: 90, ExrightReferencePrice: -1 }, { date: '2020-01-02', ClosingPriceonTheLastTradingDay: 40, PostReductionReferencePrice: 50, ExrightReferencePrice: 48 }, { date: '2019-01-02', ClosingPriceonTheLastTradingDay: 0, PostReductionReferencePrice: 5, ExrightReferencePrice: -1 }]), { '2026-11-16': 1.8, '2020-01-02': 1.2 });
  assert.deepEqual(P.parseExRef([{ date: '2026-06-02', before_price: 80, after_price: 76 }, { date: '2025-06-02', before_price: 0, after_price: 76 }, { date: '2026-10-27', before_price: 109, after_price: 106.15, reference_price: 109 }]), { '2026-06-02': 0.95, '2026-10-27': 1 }, '現金增資除權：當天漲跌以前一天收盤計算');
});
test('剛掛牌不久：頁面會提醒、總表有標記，而且不會給「可以買」', () => {
  const files = {}, raw = demo('2026-12-24', { days: 700, stocks: 12 }), last = raw.twii.at(-1)[0], id = raw.list[0].id; raw.list[0].on = last; const emit = (k, v) => { files[k] = v; }; compose(raw, emit); const s = files[`s/${id}`]; assert.ok(s.warn.some(w => w[1] === '剛掛牌不久')); assert.notEqual(s.a?.act, 'buy'); const c = files.stocks.cols, r = files.stocks.rows.find(x => x[c.indexOf('id')] === id); assert.match(r[c.indexOf('w')] || '', /fresh/);
  const o = raw.list[1].id; assert.ok(!files[`s/${o}`].warn.some(w => w[1] === '剛掛牌不久'));
});
test('同一天配息又配股：來源把現金除了倍數的乘回公告金額，本來就整齊的不動', () => {
  const cash = (amount, a, z, meta) => yh([100, 100, 95, 95, 95], { splits: [[2, a, z]], divs: [[2, amount]], ...(meta ? { meta } : {}) }).div[0][1];
  assert.equal(cash(1.165049, 1.03, 1), 1.2); assert.equal(cash(1.363636, 2.2, 1), 3); assert.equal(cash(2.5, 1.2, 1), 2.5); assert.equal(cash(5.9904, 1.05, 1), 5.9904, '乘回去是 6.29，不夠整齊就照來源'); assert.equal(cash(1.165049, 1.03, 1, { currency: 'USD' }), 1.165);
});
test('公司基本資料：全名、成立日、官網；網址看不懂的不放', () => {
  const [a, b] = P.parseList([{ 公司代號: '7861', 公司簡稱: '貝爾威勒', 公司名稱: '貝爾威勒電子股份有限公司', 產業別: '28', 成立日期: '20040826', 上市日期: '20261218', 網址: 'www.example.com.tw' }], [{ SecuritiesCompanyCode: '6938', CompanyAbbreviation: '藍新資訊', CompanyName: '藍新資訊股份有限公司', DateOfIncorporation: '20000101', SecuritiesIndustryCode: '30', WebAddress: '無' }]);
  assert.deepEqual([a.full, a.est, a.web], ['貝爾威勒電子股份有限公司', '2004-08-26', 'http://www.example.com.tw']); assert.deepEqual([b.full, b.est, b.web], ['藍新資訊股份有限公司', '2000-01-01', '']);
  for (const [v, w] of [['https://example.com/zh-tw/', 'https://example.com/zh-tw/'], ['http://www.example.com　', 'http://www.example.com'], ['javascript:alert(1)', ''], ['www.example.com" onclick="x', ''], ['-', ''], [undefined, '']]) assert.equal(P.siteOf(v), w, String(v));
});
