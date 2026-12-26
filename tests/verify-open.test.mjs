// 驗證發布時使用的檔案形狀。資料來源不在本機時，不需要網路也能測。
import test from 'node:test';
import assert from 'node:assert/strict';
import { openFiles, verifyOpen } from '../lib/verify-open.mjs';

const now = Date.parse('2026-12-27T04:00:00Z'), d = '2026-12-24', month = '2026-11-30', q = '2026-09-30';
const checked = '2026-12-27T01:00:00Z';
const check = data => verifyOpen({ now, ...data });
const stock = s => check({ stocks: new Map([['s/1815', s]]) });
const bad = errors => assert.ok(errors.length, '資料損壞時要擋下');
const ok = errors => assert.deepEqual(errors, []);

test('舊版沒有選填來源可以發布，個股明細與已抽驗 K 線不為新欄位重讀', () => {
  const reads = [], files = openFiles(name => { reads.push(name); return { big: [[d, 50, 25, 1000]] }; });
  files.read('s/2330'); files.read('k/2330'); files.read('s/2330');
  assert.deepEqual(files.readBig('2330'), [[d, 50, 25, 1000]]);
  ok(check(files.collect(['2330', '0050', 'IX_TWII'], [{ id: 'AAPL' }])));
  assert.deepEqual(reads, ['s/2330', 'k/2330', 's/0050', 'k/0050', 's/US_AAPL']);
  ok(check({ market: { sources: [] }, macro: { money: null, gdp: null } }));
});

test('來源日期、快取狀態和重複來源。當沖適用日可晚於收盤日，舊券差可早於最新資料日', () => {
  const item = { id: 'chips-day-tw', asOf: '2026-12-28', checked, state: 'stored' };
  const from = (...sources) => check({ market: { sources } });
  ok(from(item, { id: 'etf-fee', asOf: null, checked: null, state: 'empty' }, { id: 'chips-fee', asOf: d, checked, state: 'stale' }));
  bad(from(item, item));
  for (const change of [{ id: 'chips-fee' }, { state: 'empty' }, { checked: null }, { state: '?' }, { asOf: '2026-02-30' }, { asOf: '2028-12-28' }]) bad(from({ ...item, ...change }));
  const day = { market: '上市', asOf: item.asOf, mark: 'Y' }, stocks = new Map([['s/2330', { market: '上市', extraChip: { day } }]]);
  ok(check({ stocks, market: { sources: [item] } }));
  bad(check({ stocks, market: { sources: [{ ...item, asOf: d }] } }));
});

test('用各表取得日檢查統計日，只有上市當沖可預告最多 21 天，無日期表須同日', () => {
  const source = { id: 'chips-sale', asOf: d, state: 'stored', checked: '2026-12-23T16:00:00Z' };
  const from = changes => check({ market: { sources: [{ ...source, ...changes }] } });
  ok(from({})); ok(from({ checked: d + 'T00:00:00+08:00' }));
  bad(from({ checked: '2026-12-23T15:59:59Z' }));
  bad(from({ checked: '2026-12-27T16:00Z' }));
  ok(from({ id: 'chips-day-tw', asOf: '2027-01-14' }));
  bad(from({ id: 'chips-day-tw', asOf: '2027-01-15' }));
  ok(from({ checked: null, legacyAt: 0 }));
  bad(from({ checked: null })); bad(from({ checked: null, legacyAt: 1 }));
  bad(from({ checked: null, legacyAt: 0, state: 'fresh' }));
  const industry = { asOf: d, undated: true, rows: [['電子', 1, 25, 250, 1000]] };
  const report = changes => check({ market: { activity: true, sources: [{ ...source, id: 'market-industry', ...changes }] }, activity: { industry } });
  ok(report({})); bad(report({ checked })); bad(report({ checked: null, legacyAt: 0 }));
});

test('SEC 申報日可以在期末之後，不能晚於上次取得申報的日期', () => {
  const r = { start: '2026-07-01', end: q, kind: 'q', form: '10-Q', filed: month, val: 123456, accn: '0000320193-26-012345' };
  const stocks = new Map([['s/US_AAPL', { id: 'AAPL', us: true, statements: { asOf: q, rows: [r] } }]]);
  const filing = checked => check({ market: { sources: [{ id: 'sec-AAPL', asOf: q, state: 'stale', checked }] }, stocks });
  ok(filing('2026-11-29T16:00:00Z'));
  bad(filing('2026-11-29T15:59:59Z'));
});

test('ETF 規模日與除息日即使同月，也不能晚於來源的資料日。發放日可預告', () => {
  const sizeDay = '2026-11-27', dividends = [{ ex: sizeDay, pay: '2027-01-12', ccy: 'TWD', amount: 1 }];
  for (const [id, monthly] of [['etf-size', { sizeDay, size: 123 }], ['etf-div', { dividends }]]) {
    const report = asOf => check({ market: { sources: [{ id, asOf, state: 'stored', checked: asOf + 'T00:00:00Z' }] }, etfs: [{ id: '0050', monthly }] });
    ok(report(month));
    bad(report('2026-11-26'));
  }
});

test('公司和同業各用自己的報表日期，負營收、負債超過資產及零質押合法', () => {
  const ym = '2026-11', period = '2026-Q3', market = '上櫃', group = { market, industry: '半導體業', count: 5 };
  const item = {
    market, fund: { ym: '11511', epsYear: 115, epsQ: 3, debt: 150, cur: 250 },
    company: { revenue: { ym, yearAgo: -100 }, profit: period, directors: { ym, held: 300, pledged: 0 }, balance: { period, assets: 200, liabilities: 300, currentAssets: 500, currentLiabilities: 200 } },
    peers: { revenue: { ...group, ym, base: 4, up: 2 }, profit: { ...group, period, gain: 2, loss: 2 } },
  };
  ok(stock(item));
  for (const change of [
    x => { x.peers.revenue.up = 5; }, x => { x.peers.profit.gain = 4; }, x => { x.peers.profit.period = '2025-Q3'; },
    x => { x.peers.revenue.market = '上市'; }, x => { x.company.revenue.ym = '2026-13'; }, x => { x.company.revenue.cum = '100'; },
    x => { x.company.balance.currentAssets *= 1000; }, x => { x.company.directors.pledged = 301; }, x => { x.company.financial = true; },
  ]) { const x = structuredClone(item); change(x); bad(stock(x)); }
});

test('上櫃熱門股只接受各自排列的前五家，移到上市時不能沿用舊市場資料', () => {
  const rank = { asOf: d, rank: 1, buy: [['甲', 500], ['乙', 400]], sell: [['乙', 700], ['甲', 350]] };
  const chips = (extraChip, market = '上櫃') => stock({ market, extraChip });
  ok(chips({ brokers: rank, foreign: { asOf: d, shares: 0, pct: 0 }, short: { asOf: d, shares: 15, change: -20 } }));
  bad(chips({ brokers: rank }, '上市'));
  for (const change of [{ rank: 31 }, { sell: [['甲', 2], ['甲', 1]] }, { buy: rank.buy.toReversed() }, { sell: [['丙', 0.5]] }, { buy: [] }]) bad(chips({ brokers: { ...rank, ...change } }));
  bad(chips({ short: { asOf: d, shares: 15, change: 16 } }));
  bad(chips({ foreign: { asOf: d, shares: 15, pct: 101 } }));
  const fee = { asOf: '2026-12-17', shares: 1000, low: 0.1, high: 0.2, weighted: 0.15 };
  ok(chips({ fee, halt: { asOf: d, items: [{ start: '2026-12-28', end: '2027-01-04' }] }, adjust: { asOf: d, items: [{ start: d, resume: null }] } }));
  bad(chips({ fee: { ...fee, weighted: 0.3 } }));
  bad(chips({ halt: { asOf: d, items: [{ start: d, end: month }] } }));
  bad(chips({ adjust: { asOf: d, items: [{ start: d, resume: '2026-12-20' }] } }));
});

test('集保舊四欄與新六欄可同時出現，兩種大戶人數和百分比都要有順序', () => {
  const weekly = rows => check({ weeks: new Map([['0050', rows]]) });
  const complete = [d, 0, 0, 150, 0, 0];
  ok(weekly([[month, 20, 5, 100], complete]));
  for (const row of [[d, 1, 2, 100, 10, 2], [d, 1, 0, 100, null, 0], [d, 1, 0, 100, 200, 0], [d, 2, 1, 100, 2, 3], [d, 0, 0, 0, 0]]) bad(weekly([row]));
  bad(weekly([complete, complete])); bad(weekly([null]));
  bad(check({ market: { big: month }, weeks: new Map([['0050', [complete]]]) }));
});

test('ETF 專區與個股資料一致，前月為零時不憑空產生變動率，除息日期和配息幣別要完整', () => {
  const m = { sizeDay: '2026-11-27', size: 1e10, custodyDay: month, custody: 1050, change: 50, changePct: 5, holders: 55, holdersChange: -2,
    feeDay: month, fee: 0.01345, dividends: [{ ex: d, pay: '2027-01-15', ccy: 'TWD', amount: 0.7 }] };
  const fund = (monthly, copy = monthly) => check({ etfs: [{ id: '0050', monthly }], stocks: new Map([['s/0050', { etf: true, monthly: copy }]]) });
  ok(fund(m)); ok(fund({ custodyDay: month, custody: 500, change: 500 }));
  bad(fund(m, { ...m, fee: 0.0135 }));
  for (const change of [{ changePct: 0.05 }, { change: 1050, changePct: 100 }, { holdersChange: 80 }, { size: -1 }, { custodyDay: d }, { feeDay: null }, { dividends: [{ ex: d, ccy: '台幣', amount: 1 }] }, { dividends: [{ ex: d, pay: month, ccy: 'TWD', amount: 1 }] }]) bad(fund({ ...m, ...change }));
});

test('單季與全年美元營收有不同期間，真實資料要有申報檔案編號', () => {
  const r = { start: '2026-07-01', end: q, kind: 'q', form: '10-Q', filed: month, val: 123456, accn: '0000320193-26-012345' };
  const filings = (rows, demo = false) => check({ market: { demo }, stocks: new Map([['s/US_AAPL', { id: 'AAPL', us: true, statements: { asOf: q, rows } }]]) });
  ok(filings([r])); ok(filings([{ ...r, accn: undefined }], true));
  for (const change of [{ filed: '2026-08-31' }, { start: '2026-04-01' }, { kind: 'y' }, { accn: 'xxx' }, { val: 12.34 }]) bad(filings([{ ...r, ...change }]));
  bad(filings([r, r]));
});

test('總經按月末、季末遞增，容許歷史缺值，不能把缺少的最新必要值當零', () => {
  const gdp = { asOf: q, rows: [[q, -1, 6100000, 31]] }, money = { asOf: month, rows: [[q, null, null, null], [month, null, 0, 3]] };
  ok(check({ macro: { gdp, money } }));
  for (const macro of [
    { gdp: { asOf: month, rows: [[month, 3, 100, 10]] } }, { gdp: { ...gdp, rows: [[q, 2, -1, 10]] } },
    { gdp: { ...gdp, rows: [[q, 2, 10, 0]] } }, { money: { ...money, rows: [[month, null, null, 5]] } },
    { money: { ...money, rows: money.rows.toReversed() } }, { money: { ...money, asOf: d } },
  ]) bad(check({ macro }));
});
