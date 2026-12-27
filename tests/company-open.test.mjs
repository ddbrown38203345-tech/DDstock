// 全部使用人造小數據。只驗算既有下載資料的解析及個股顯示，不發出請求。
import './dom.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRevenue, parseBalance, parseEps, parseDirectors, parseValuation, parseRatios } from '../lib/providers.mjs';
import { companyMarkets, companyOpen, industryOpen, marketReports } from '../lib/company-open.mjs';
import { chipFor } from '../lib/open-data.mjs';
import { mergeRev, mergeFin } from '../lib/series.mjs';
import { qualify, marginRate } from '../web/core/stock.js';
import { revenueSeries, revenueGrowth } from '../web/core/open.js';
import { companyNotes, directorNotes, revenueAmount } from '../web/views/company-open.js';

const id = '9991', row = { 公司代號: id }, quarter = { ...row, 年度: '115', 季別: '3' };
const month = { ...row, 資料年月: '11511', '營業收入-當月營收': '125,000', '營業收入-上月營收': '100000', '營業收入-去年當月營收': '62500', '累計營業收入-當月累計營收': '800000', '累計營業收入-去年累計營收': '500000' };
const income = { ...quarter, '基本每股盈餘(元)': '-0.40', 營業利益: '12000', 稅後淨利: '-2000' };
const balance = { ...quarter, 流動資產: '30000', 流動負債: '40000', 資產總計: '200000', 負債總計: '150000' };
const dir = { ...row, 資料年月: '11511', 職稱: '董事本人', 姓名: 'A1', 目前持股: '10000', 設質股數: '7500' };
const text = h => h.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const view = raw => {
  const r = raw.rev?.[id] || {}, e = raw.eps?.[id] || {}, b = raw.balance?.[id] || {};
  return { company: companyOpen(raw, id), fund: { rev: r.rev, ym: r.ym, revYoY: r.yoy, revMoM: r.mom, revCumYoY: r.cumYoY, opIncome: e.opIncome, netIncome: e.netIncome, eps: e.eps, epsYear: e.year, epsQ: e.q, debt: b.debt, cur: b.cur } };
};

test('月營收與前三季損益分開標期，千元只轉一次，EPS 維持元', () => {
  const s = view({ rev: parseRevenue([month]), eps: parseEps([income]), balance: parseBalance([balance]) });
  assert.deepEqual(s.company.revenue, { ym: '2026-11', previous: 1e8, yearAgo: 62500000, cum: 8e8, priorCum: 5e8 });
  assert.equal(s.company.profit, '2026-Q3'); assert.equal(s.company.balance.assets, 2e8);
  const t = text(companyNotes(s));
  for (const v of ['11 月營收 1.25 億元', '年增 +100.00%（自算）', '月增 +25.00%（自算）', '累計年增 +60.00%（自算）', '前 3 季稅後淨利 -0.02 億元', '每股盈餘 -0.40 元', '負債比 75.00%', '流動比 75.00%']) assert.ok(t.includes(v), v);
});

test('官方年增優先，零基期不能算，負基期清楚標出', () => {
  const show = (base, reported) => text(companyNotes(view({ rev: parseRevenue([{ ...month, '營業收入-去年當月營收': base, '營業收入-去年同月增減(%)': reported }]) })));
  assert.match(show('50000', '75'), /年增 \+75.00% /);
  assert.match(show('0', '999'), /年增基期為 0/); assert.doesNotMatch(show('0', '999'), /999/);
  assert.match(show('-50000', '350'), /公告值，基期為負/);
  const missing = show('', '');
  assert.doesNotMatch(missing, /NaN|Infinity|去年同月營收| 年增 /);
  assert.match(missing, /累計年增 \+60.00%/);
});

test('不混合不同市場或不同季別。同一季不同出表日不影響財報所屬期間', () => {
  const eps = parseEps([], [{ ...income, 出表日期: '1151024' }]), b = parseBalance([], [{ ...balance, 出表日期: '1151111' }]);
  assert.equal(eps[id].market, '上櫃');
  const c = companyOpen({ eps, balance: b }, id);
  assert.equal(c.profit, c.balance.period);
  const t = text(companyNotes(view({ eps, balance: parseBalance([], [{ ...balance, 季別: '2' }]) })));
  assert.match(t, /前 3 季稅後淨利/); assert.match(t, /第 2 季末/);
  assert.equal(companyOpen({ eps, balance: parseBalance([balance], []) }, id), null);
  assert.equal(companyOpen({ eps, list: [{ id, market: '上市' }] }, id), null);
  assert.equal(parseRevenue([month], [month])[id], undefined);
});

test('新舊資料任意排序只取最新一期，矛盾的同一期資料不任選，缺值不用舊值猜', () => {
  const older = { ...month, 資料年月: '11510', '營業收入-當月營收': '90' };
  for (const list of [[older, month], [month, older], [month, month]]) assert.equal(parseRevenue(list)[id].rev, 125000000);
  assert.equal(parseRevenue([month, { ...month, '營業收入-當月營收': '321' }, older])[id], undefined);
  assert.equal(parseEps([income, { ...income, 稅後淨利: '123' }])[id], undefined);
  assert.equal(parseBalance([balance, { ...balance, 流動資產: '0' }])[id], undefined);
  assert.equal(parseRevenue([older, { ...month, '營業收入-當月營收': '' }])[id].rev, null);
  for (const v of ['11500', '11513', '1151x', '2026/11/31']) assert.equal(parseRevenue([{ ...month, 資料年月: v }])[id], undefined);
  assert.equal(parseBalance([{ ...balance, 季別: '5' }])[id], undefined);
});

test('分母缺漏與金融業不硬套一般業比率，0 元淨利仍可顯示', () => {
  const b = parseBalance([{ ...balance, 流動負債: '0', 資產總計: '' }])[id];
  assert.equal(b.cur, null); assert.equal(b.debt, null);
  for (const industry of ['金融業', '金融保險業']) {
    const s = view({ eps: parseEps([{ ...income, 產業別: industry, 稅後淨利: '0' }]), balance: parseBalance([balance]) });
    assert.equal(s.company.balance, undefined); assert.match(text(companyNotes(s)), /稅後淨利 0.00 億元/);
    assert.doesNotMatch(text(companyNotes(s)), /負債比 \d|流動比 \d|營業利益/);
  }
});

test('董事兼任只算一次，排除代表人及關係人，兩市月份各自顯示，不保留姓名', () => {
  const a = { ...dir, 內部人關係人設質股數: '99999' }, b = { ...dir, 公司代號: '9992', 資料年月: '11510' };
  const d = parseDirectors([a, { ...a, 職稱: '董事長本人' }, { ...a, 姓名: 'B2', 職稱: '董事之法人代表人' }, { ...a, 姓名: 'C3', 職稱: '獨立董事本人', 目前持股: '5000', 設質股數: '0' }], [b]);
  assert.equal(d.ym, null); assert.equal(d.months['9992'], '11510'); assert.deepEqual(d.rows[id], [15000, 7500]);
  const company = companyOpen({ directors: d }, id);
  assert.equal(company.directors.ym, '2026-11');
  assert.doesNotMatch(JSON.stringify({ d, company }), /姓名|A1|B2|C3/);
  assert.match(text(directorNotes({ company })), /設質比率（自算） 50.00%/);
  const t = text(directorNotes({ company, fund: { pledge: 0 } }));
  assert.match(t, /董監事質押（公告） 0.00%/); assert.doesNotMatch(t, /自算/);
});

test('跨月不重複累計，缺設質、分母為零或設質超過持股不報自算比例', () => {
  const d = parseDirectors([dir, { ...dir, 資料年月: '11510', 姓名: 'B2' }]);
  assert.deepEqual(d.rows[id], [10000, 7500]);
  assert.equal(parseDirectors([dir, { ...dir, 目前持股: '999' }]).rows[id], undefined);
  assert.equal(parseDirectors([{ ...dir, 資料年月: '11520' }]).rows[id], undefined);
  for (const o of [{ 設質股數: '' }, { 設質股數: '12000' }, { 目前持股: '0', 設質股數: '0' }]) {
    const item = companyOpen({ directors: parseDirectors([{ ...dir, ...o }]) }, id);
    assert.doesNotMatch(directorNotes({ company: item }), /自算|Infinity|NaN/);
  }
});

test('舊快取及空資料可開啟，不將不合格的數字或文字帶進畫面', () => {
  assert.equal(companyOpen({}, id), null);
  assert.equal(companyNotes({}), ''); assert.equal(directorNotes({}), '');
  const old = { fund: { rev: 1e8, ym: '11511', debt: 30, cur: 250 }, dir: { pct: 15 } };
  assert.match(text(companyNotes(old)), /11 月營收 1.00 億元/); assert.match(text(companyNotes(old)), /季別未提供/);
  assert.match(text(directorNotes(old)), /董監事持股 15.00%/);
  const bad = { fund: { ym: '<img>', rev: 3, debt: -15, cur: Infinity }, dir: { pct: 135 } };
  assert.equal(companyNotes(bad), ''); assert.equal(directorNotes(bad), '');
});

test('同業統計按市場、報表的產業名稱和期間分組，不將同季不同月份合併', () => {
  const revenue = (code, base, extra) => ({ ...month, 公司代號: code, 產業別: '建材營造', '營業收入-去年當月營收': base, ...extra });
  const profit = (code, net, extra) => ({ ...income, 公司代號: code, 產業別: '建材營造', 稅後淨利: net, ...extra });
  const raw = {
    list: [{ id, industry: '建材營造業', market: '上市' }],
    rev: parseRevenue([revenue(id, '100000'), revenue('9992', '125000'), revenue('9993', '0'), revenue('9994', '-10'), revenue('9995', ''), revenue('9996', '1', { 資料年月: '11510' }), revenue('9997', '1', { 產業別: '造紙工業' })], [revenue('9998', '1')]),
    eps: parseEps([profit(id, '-1'), profit('9992', '0'), profit('9993', '3'), profit('9994', ''), profit('9995', '2', { 季別: '2' }), profit('9996', '2'), profit('9997', '2', { 產業別: '造紙工業' })], [profit('9998', '2')])
  };
  const groups = industryOpen(raw), peers = groups[id];
  assert.deepEqual(peers.revenue, { market: '上市', industry: '建材營造', ym: '2026-11', count: 5, base: 2, up: 1 });
  assert.deepEqual(peers.profit, { market: '上市', industry: '建材營造', period: '2026-Q3', count: 4, gain: 2, loss: 1 });
  assert.equal(groups['9996'].revenue.count, 1);
  assert.equal(groups['9998'].profit.count, 1);
  assert.equal(groups['9994'].profit, undefined);
  const s = { ...view(raw), peers }, t = text(companyNotes(s));
  for (const v of ['同業比較（含本公司）', '2026 年 11 月，上市建材營造有 5 家', '為正的 2 家中，營收年增 1 家（50.0%）', '2026 年前 3 季，上市建材營造有 4 家', '獲利 2 家（50.0%）', '虧損 1 家（25.0%）', '損益兩平 1 家']) assert.ok(t.includes(v), v);
  assert.doesNotMatch(companyNotes({ ...s, market: '上櫃' }), /同業比較/);
  assert.doesNotMatch(companyNotes({ ...s, fund: { ...s.fund, ym: '11510', epsQ: 4 } }), /同業比較/);
});

test('同業資料缺漏、市場不合與零基期都不捏造比例，營收與季報產業分開辨認', () => {
  assert.deepEqual(industryOpen({}), {});
  const raw = { list: [{ id, industry: '建材營造業', market: '上市' }], rev: parseRevenue([month], []), eps: parseEps([{ ...income, 產業別: '其他' }], []) };
  delete raw.rev[id].yearAgo;
  const peers = industryOpen(raw)[id];
  assert.equal(peers.revenue.industry, '建材營造業');
  assert.equal(peers.profit.industry, '其他');
  const t = companyNotes({ ...view(raw), peers });
  assert.match(t, /沒有去年同月營收為正的資料/);
  assert.doesNotMatch(t, /NaN|Infinity/);
  assert.deepEqual(industryOpen({ ...raw, quotes: { [id]: { mk: '上櫃' } } }), {});
  assert.deepEqual(industryOpen({ ...raw, list: [...raw.list, { id, market: '上櫃' }] }), {});
  peers.profit.industry = '<b>合成產業</b>';
  assert.match(companyNotes({ ...view(raw), peers }), /&lt;b&gt;合成產業/);
});

test('櫃買欄位及西元日期沿用原走勢的民國年月，正式資料缺期不借用別期', () => {
  const api = { SecuritiesCompanyCode: id, Year: '2026', 季別: '3', 稅後淨利: '120', 基本每股盈餘: '2.3' };
  const e = parseEps([], [api])[id], r = parseRevenue([], [{ ...month, 資料年月: '2026/11' }])[id];
  assert.deepEqual([e.year, e.q, e.netIncome, e.eps, r.ym], [115, 3, 120000, 2.3, '11511']);
  const b = parseBalance([], [{ ...api, 資產總計: '1000', 負債總計: '300' }])[id];
  assert.deepEqual([b.year, b.q, b.debt], [115, 3, 30]);
  assert.equal(parseRevenue([], [{ ...month, 資料年月: '' }])[id], undefined);
  assert.equal(parseBalance([], [{ ...balance, 年度: '', 季別: '' }])[id], undefined);
  assert.equal(companyOpen({ list: [{ id, market: '上櫃' }, { id, market: '上市' }], eps: { [id]: e } }, id), null);
  const d = parseDirectors([dir, { ...dir, 資料年月: '2026-11' }]);
  assert.equal(d.ym, '11511'); assert.deepEqual(d.rows[id], [10000, 7500]);
  const old = directorNotes({ dir: { ym: '11510', pct: 12 }, company: companyOpen({ directors: d }, id) });
  assert.match(old, /2026 年 10 月/);
  assert.doesNotMatch(old, /2026 年 11 月|自算/);
});

test('轉上市後排除上櫃營收，當期同市場季報仍可用，不改選股條件或原始快取', () => {
  const rev = { ym: '11511', rev: 8e8, yoy: 300, cumYoY: 200, market: '上櫃' };
  const eps = { year: 115, q: 3, opIncome: 1e8, preTax: 1e8, netIncome: 8e7, market: '上市' };
  const raw = { list: [{ id, market: '上市', industry: '其他' }], quotes: { [id]: { mk: '上市', c: 100 } }, val: { [id]: { pe: 10 } }, rev: { [id]: rev }, eps: { [id]: eps } };
  const check = data => qualify({ pe: data.val[id].pe, epsTTM: 10, ...data.eps[id], rev: data.rev[id]?.rev, revCumYoY: data.rev[id]?.cumYoY });
  const original = structuredClone(raw), filtered = marketReports(raw);
  assert.equal(check(raw).pass, true);
  assert.equal(check(filtered).pass, false); assert.equal(check(filtered).missing, true);
  assert.equal(filtered.rev[id], undefined); assert.equal(filtered.eps[id], eps);
  assert.deepEqual(companyOpen(filtered, id), { profit: '2026-Q3' });
  assert.equal(industryOpen(filtered)[id].profit.count, 1);
  const old = [[202610, 7e8]];
  assert.deepEqual(mergeRev(old, filtered.rev[id]), old);
  assert.deepEqual(raw, original);
  const matched = marketReports({ ...raw, rev: { [id]: { ...rev, market: '上市' } } });
  assert.equal(check(matched).pass, true);
  assert.deepEqual(mergeRev(old, matched.rev[id]).at(-1), [202611, 8e8]);
});

test('錯市場的累計損益、償債和董監股數不帶到現況，也不補成最新一季', () => {
  const raw = { quotes: { [id]: { mk: '上櫃' } }, eps: parseEps([{ ...income, 季別: '1' }], []), balance: parseBalance([balance], []), directors: parseDirectors([dir], []), rev: parseRevenue([], [month]) };
  const data = marketReports(raw), hist = [[20254, 1e8, 1e7, 1e6, 1e5, 0.1]];
  assert.equal(mergeFin(hist, raw.eps[id]).length, 2);
  assert.deepEqual(mergeFin(hist, data.eps[id]), hist);
  assert.equal(data.balance[id], undefined);
  assert.equal(data.directors.rows[id], undefined); assert.equal(data.directors.markets[id], undefined);
  assert.equal(companyOpen(data, id).revenue.ym, '2026-11');
  assert.deepEqual(raw.directors.rows[id], [10000, 7500]);
});

test('市場無法判定時不混用兩市報表，未附市場的舊快取和相同市場保留原值', () => {
  const eps = parseEps([income], []), rev = parseRevenue([], [month]);
  const conflicting = marketReports({ eps, rev });
  assert.deepEqual(conflicting.eps, {}); assert.deepEqual(conflicting.rev, {});
  const moving = marketReports({ eps, rev, list: [{ id, market: '上櫃' }], quotes: { [id]: { mk: '上市' } } });
  assert.deepEqual(moving.eps, {}); assert.deepEqual(moving.rev, {});
  for (const data of [
    { eps: parseEps([income]), rev: parseRevenue([month]), balance: parseBalance([balance]), directors: parseDirectors([dir]) },
    { eps, rev: parseRevenue([month], []), quotes: { [id]: { mk: '上市' } }, directors: parseDirectors([dir], []) },
    { rev: {}, eps: {} }
  ]) assert.deepEqual(marketReports(data), data);
});

test('現況有兩個市場時，個股不套用上櫃券商排名或當沖資格', () => {
  const entry = { day: { market: '上櫃' }, brokers: { rank: 1 } }, listed = { id, market: '上市' }, otc = { id, market: '上櫃' };
  const chips = raw => chipFor(entry, companyMarkets(raw).get(id));
  assert.equal(chips({ list: [otc], quotes: { [id]: { mk: '上市' } } }), null);
  assert.equal(chips({ list: [listed, otc], quotes: { [id]: { mk: '上櫃' } } }), null);
  assert.deepEqual(chips({ list: [otc], quotes: { [id]: { mk: '上櫃' } } }), entry);
});

test('公告有零或負數的營收時，個股歷史保留符號，不從年增率倒推正數', () => {
  const r = { ym: '11511', market: '上市', rev: 3000, yearAgo: -2000, previous: 0, yoy: 250, mom: 100 };
  assert.deepEqual(mergeRev([], r), [[202511, -2000], [202610, 0], [202611, 3000]]);
  assert.deepEqual(mergeRev([], { ym: '11601', rev: 0, previous: -25 }), [[202612, -25], [202701, 0]]);
  assert.deepEqual(mergeRev([], { ym: '11501', rev: -500, yearAgo: 500 }), [[202501, 500], [202601, -500]]);
  assert.deepEqual(mergeRev([], { ...r, yearAgo: undefined, previous: null }), [[202611, 3000]]);
  assert.deepEqual(mergeRev([[202511, 1000]], r)[0], [202511, 1000]);
});

test('融資有額度但未公布餘額時，清單與明細不可列為零使用率', () => {
  for (const bal of [undefined, null, -1, '0', NaN]) assert.equal(marginRate({ bal, limit: 33835 }), null);
  assert.equal(marginRate({ bal: 0, limit: 33835 }), 0);
  assert.equal(marginRate({ bal: 1, limit: 0 }), null);
  assert.equal(marginRate({ bal: 8515, limit: 10000 }).toFixed(2), '85.15');
});

test('營收歷史先用元比較，萬元與微額基期不取成零，公告和圖表同一口徑', () => {
  const hist = revenueSeries([[202511, 3400000], [202609, -25000], [202610, 2000], [202611, 7599000]]);
  assert.deepEqual(hist, [[202511, 0.034], [202609, -0.00025], [202610, 0.00002], [202611, 0.07599]]);
  assert.equal(revenueGrowth(hist).at(-1)[2].toFixed(1), '123.5');
  assert.equal(revenueAmount(-25000), '-2.50 萬元');
  assert.equal(revenueAmount(2000), '2,000 元');
  const shown = yearAgo => revenueGrowth(hist, { revenue: { ym: '2026-11', yearAgo } }, { revYoY: 123.45 }).at(-1).slice(2);
  assert.deepEqual(shown(0), [null, '基期為 0']);
  assert.deepEqual(shown(-1), [123.45, '公告值，基期為負']);
  assert.deepEqual(shown(3400000), [123.45, '']);
  assert.equal(revenueGrowth([[202511, -1], [202611, 2]]).at(-1)[2], null);
});

test('新下載的本益比和獲利率保留市場，同一代號不可借用另一市場的數字', () => {
  const listed = { Code: id, PEratio: '40', PBratio: '2', DividendYield: '1' };
  const otc = { SecuritiesCompanyCode: id, PriceEarningRatio: '10', PriceBookRatio: '4', YieldRatio: '3' };
  const a = { ...row, 毛利率: '25', 營業利益率: '15', 稅後純益率: '8' };
  const b = { SecuritiesCompanyCode: id, 毛利率: '50', 營業利益率: '30', 稅後純益率: '16' };
  assert.deepEqual(parseValuation([listed], [otc]), {});
  assert.deepEqual(parseRatios([a], [b]), {});
  const old = { val: parseValuation([], [otc]), ratios: parseRatios([], [b]) };
  const check = market => marketReports({ list: [{ id, market }], ...old });
  assert.equal(check('上市').val[id], undefined); assert.equal(check('上市').ratios[id], undefined);
  assert.equal(check('上櫃').val[id].pe, 10); assert.equal(check('上櫃').ratios[id].gm, 50);
  const now = { val: parseValuation([listed], []), ratios: parseRatios([a], []) };
  assert.equal(now.val[id].market, '上市'); assert.equal(now.ratios[id].market, '上市');
  const ok = marketReports({ quotes: { [id]: { mk: '上市' } }, ...now });
  assert.equal(100 / ok.val[id].pe, 2.5); assert.equal(ok.ratios[id].nm, 8);
  const moving = marketReports({ quotes: { [id]: { mk: '上櫃' } }, list: [{ id, market: '上市' }], ...now });
  assert.deepEqual([moving.val, moving.ratios], [{}, {}]);
});

test('估值或財務比率在同市場有矛盾就略過該代號，重複的相同列仍可用，舊表可讀', () => {
  const v = { Code: id, PEratio: '12' }, g = { ...row, 毛利率: '40' };
  assert.equal(parseValuation([v, v], [])[id].pe, 12);
  assert.equal(parseRatios([g, g], [])[id].gm, 40);
  assert.deepEqual(parseValuation([v, { ...v, PEratio: '20' }, v], []), {});
  assert.deepEqual(parseRatios([g, { ...g, 毛利率: '20' }, g], []), {});
  const old = { val: { [id]: { pe: 12 } }, ratios: parseRatios([g]) };
  assert.equal(old.ratios[id].gm, 40);
  assert.deepEqual(marketReports(old), old);
});

test('融資餘額一張除以六萬張，不顯示為零，也要分得出真零和無法計算', async () => {
  const { marginUsage } = await import('../web/views/chips-open.js');
  for (const limit of [60000, 27268, 20001]) assert.equal(marginUsage({ bal: 1, limit }), '低於 0.01%');
  assert.equal(marginUsage({ bal: 1, limit: 20000 }), '0.01%');
  assert.equal(marginUsage({ bal: 0, limit: 60000 }), '0.00%');
  assert.equal(marginUsage({ bal: 1, limit: 0 }), null);
  assert.equal(marginUsage({ bal: null, limit: 40000 }), null);
  assert.equal(marginUsage({ bal: 6, limit: 10555 }), '0.06%');
});

test('個股分析和選股保留很低的使用率，篩選時不先四捨五入，等於上限仍符合', async () => {
  const { analyze, marginLabel } = await import('../web/core/stock.js');
  const { hit } = await import('../web/core/screen.js');
  const bars = Array.from({ length: 90 }, (_, i) => [new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), 100, 101, 99, 100, 100000]);
  const inst = bars.slice(-20).map(([d]) => [d, 100, -50]);
  const reason = margin => analyze({ bars, inst, margin }).reasons.chip.map(r => r[1]).find(s => s.includes('融資使用率'));
  const tiny = { bal: 1, limit: 60000 };
  assert.equal(reason(tiny), '融資使用率 低於 0.01%');
  assert.equal(reason({ bal: 0, limit: 60000 }), '融資使用率 0.00%');
  assert.equal(reason({ bal: null, limit: 60000 }), undefined);
  assert.equal(marginLabel(marginRate(tiny)), '低於 0.01%');
  const check = (bal, limit, v) => hit({ mu: marginRate({ bal, limit }) }, { f: 'mu', op: '<=', v });
  assert.equal(check(1, 60000, 0), false);
  assert.equal(check(14, 100, 14), true);
  assert.equal(check(201, 1000, 20), false);
  assert.equal(check(null, 100, 0), false);
});

test('兩市財務比率有零營收時不顯示，營益率四捨五入至零仍照原表', () => {
  const a = { ...quarter, '營業收入(百萬元)': '0.00', 毛利率: '0.00', 營業利益率: '0.00', 稅後純益率: '0.00' };
  const b = { SecuritiesCompanyCode: id, Year: '115', 季別: '3', 營業收入百萬元: '0.00', 毛利率: '0.00', 營業利益率: '0.00', 稅後純益率: '0.00' };
  for (const r of [parseRatios([a], [])[id], parseRatios([], [b])[id]]) {
    assert.deepEqual([r.gm, r.om, r.nm], [null, null, null]);
    assert.equal(r.period, '2026-Q3');
  }
  const ok = parseRatios([], [{ ...b, 營業收入百萬元: '514.53', 毛利率: '-3.42', 稅後純益率: '-5.52' }])[id];
  assert.deepEqual([ok.gm, ok.om, ok.nm], [-3.42, 0, -5.52]);
  assert.equal(parseRatios([{ ...a, '營業收入(百萬元)': '1,100.00' }], [])[id].om, 0);
});

test('毛利率取自比率表自己的季度，跨季不與累計營收相乘', () => {
  const eps = { year: 115, q: 1, sales: 10000 };
  const get = q => parseRatios([{ ...quarter, 季別: q, '營業收入(百萬元)': '0.01', 毛利率: '21' }], [])[id];
  assert.equal(mergeFin([], eps, get('1'))[0][2], 2100);
  assert.equal(mergeFin([], eps, get('3'))[0][2], null);
  assert.equal(mergeFin([], { ...eps, sales: 0 }, { gm: 0 })[0][2], null);
  assert.equal(get('5'), undefined);
});

test('比率表重抓後不接受未來季度或整個市場的季度倒退', async () => {
  const { guardTable } = await import('../lib/open-data.mjs');
  const row = { gm: 18, om: 7, nm: 3, period: '2026-Q3' };
  const table = period => ({ 9991: { ...row, market: '上市' }, 9992: { ...row, market: '上櫃', period } });
  const clock = Date.parse('2026-12-01T00:00Z'), good = table('2026-Q3');
  assert.equal(guardTable('ratios', good, null, clock), good);
  assert.throws(() => guardTable('ratios', table('2026-Q2'), good, clock));
  assert.throws(() => guardTable('ratios', table('2027-Q1'), null, clock));
  assert.throws(() => guardTable('ratios', table('2026-Q7'), null, clock));
});

test('個股分開顯示毛利率和營益率的缺值，保留小數第二位及正負號', async () => {
  const { marginPair, ratioLabel } = await import('../web/views/company-open.js');
  assert.equal(marginPair({ gm: 10.23, om: -0.01 }), '10.23%／-0.01%');
  assert.equal(marginPair({ gm: null, om: 0.02 }), '—／0.02%');
  assert.equal(marginPair({ gm: 0, om: null }), '0.00%／—');
  assert.equal(marginPair({ gm: null, om: null }), '—');
  assert.equal(ratioLabel('2026-Q3'), '2026 年前 3 季');
  assert.equal(ratioLabel('2026-Q4'), '2026 年全年');
  assert.equal(ratioLabel('2026-Q1'), '2026 年第 1 季');
  for (const s of [undefined, '2026-Q5', '<img src=x>']) assert.equal(ratioLabel(s), '');
});

test('新下載的比率表只收有年度和季別的列，不拿同表的其他公司推算期別', () => {
  const good = { ...quarter, 毛利率: '18.87', 營業利益率: '0', 稅後純益率: '5.71' };
  const lost = { 公司代號: '9992', 毛利率: '18.87', 營業利益率: '0', 稅後純益率: '5.71' };
  const otc = { SecuritiesCompanyCode: '9993', Year: '115', 毛利率: '11' };
  const result = parseRatios([good, lost], [otc], { requirePeriod: true });
  assert.deepEqual(Object.keys(result), [id]);
  assert.equal(result[id].period, '2026-Q3');
  const eps = { year: 115, q: 1, sales: 1000000 };
  assert.equal(mergeFin([], eps, result['9992'])[0][2], null);
  assert.equal(mergeFin([], eps, { gm: 18.87, market: '上市' })[0][2], null);
  assert.equal(mergeFin([], eps, { gm: 18.87, market: '上市', period: '2026-Q1' })[0][2], 188700);
});

test('損益表的基本每股盈餘與稅後淨利各照公告，正負不同或每股為零才加說明', () => {
  const show = (netIncome, eps, epsQ = 3) => text(companyNotes({ fund: { epsYear: 115, epsQ, netIncome, eps } }));
  for (const pair of [[-5927399000, 5.05], [150749000, -0.44]]) {
    const line = show(...pair);
    assert.match(line, /正負不同/);
    assert.match(line, /歸屬母公司業主/);
    assert.ok(line.includes(pair[1].toFixed(2) + ' 元'));
  }
  assert.match(show(-440000, 0), /每股盈餘為 0.00 元，稅後淨利仍有金額/);
  for (const pair of [[0, 0], [10000, null], [-440000, -0.1], [1000000, 2], [null, 0], [-440000, 1, null]]) {
    assert.doesNotMatch(show(...pair), /正負不同|稅後淨利仍有金額/);
  }
});
