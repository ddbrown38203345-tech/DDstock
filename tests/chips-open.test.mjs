// 官方欄位名稱搭配小樣本。固定輸入，不連外。
import './dom.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { marginSnapshot } from '../web/core/open.js';
import { calendar } from '../lib/calendar.mjs';
import { openCache } from '../lib/open-cache.mjs';
import { verifyOpen } from '../lib/verify-open.mjs';
import { parseMargin, parseExDiv, parseActiveBrokers, parseHalts, parseHoldingsByWeek } from '../lib/providers.mjs';
import { chipsOpen, parseChipOpen, marginDay, dailyMargin } from '../lib/chips-open.mjs';
import { chipsNotes } from '../web/views/chips-open.js';

const date = '2026-12-24';
const stock = { Date: '1151224', SecuritiesCompanyCode: '1815' };
const broker = (i, buy, sell) => ({
  Date: '20261224', StockRanking: '1', SecuritiesCompanyCodeAndCompanyName: '範例公司(1815)',
  SecuritiesFirmsRanking: String(i), SecuritiesFirmsCode: '券商' + i, TotalPurchaseShares: String(buy), TotalSellShares: String(sell),
});
const sample = [broker(1, 90, 55), broker(2, '1,000', 0), broker(3, 70, 305), broker(4, 1, 200), broker(5, 45, 25), broker(6, 2, 100)];

test('上櫃熱門股各取買量、賣量前五家，分開排，不拿原排行或淨額替代', () => {
  const r = parseActiveBrokers([...sample, { ...broker(7, 2000, 9999), Date: '1151223' }, broker(8, '', 2000)]);
  assert.equal(r.asOf, date);
  assert.deepEqual(r.rows['1815'], { rank: 1,
    buy: [['券商2', 1000], ['券商1', 90], ['券商3', 70], ['券商5', 45], ['券商6', 2]],
    sell: [['券商3', 305], ['券商4', 200], ['券商6', 100], ['券商1', 55], ['券商5', 25]] });
  assert.throws(() => parseActiveBrokers([sample[0], sample[0]]), /重複/);
  assert.deepEqual(parseActiveBrokers([{ ...sample[0], Date: '1150230' }]).rows, {});
});

test('降成原因與恢復日按筆保留，停券沿用行事曆來源，舊快取不補造資料日', async () => {
  const a = { ...stock, ReductionDate: '1151207', TradeResumptionDate: '', ReasonShareholdingOverconcentration: '○' };
  const adjust = parseChipOpen('adjust', [a, { ...a, TradeResumptionDate: '1151218', ReasonAbnormalTradeVolumeSixDaysOutOfTen: '○' }]);
  const halts = parseHalts([], [{ ...stock, ShortSaleSuspensionStartDate: '1151228', ShortSaleSuspensionEndDate: '1160104', Reason: '股東會' }]);
  halts.push(['0050', '2026-12-01', '2026-12-18', '']);
  const rows = await chipsOpen(async key => key === 'chips-adjust' ? adjust : null, { halts });
  assert.deepEqual(rows['1815'].adjust.items, [
    { start: '2026-12-07', resume: null, why: '股權過度集中' },
    { start: '2026-12-07', resume: '2026-12-18', why: '10 日內有 6 日成交量異常、股權過度集中' },
  ]);
  assert.deepEqual(rows['1815'].halt, { asOf: date, items: [{ start: '2026-12-28', end: '2027-01-04', why: '股東會' }] });
  assert.equal(rows['0050'], undefined);
});

test('券差費率依每檔最後券差日和股數加權，不把舊日借券股數混進來', () => {
  const fee = (q, r) => ({ ...stock, ' LendingVolume': q, LendingFee: r });
  const rows = parseChipOpen('fee', [fee(1000, 0.1), { ...fee(3000, 6), Date: '1151210' }, fee(3000, 0.2), { ...fee(2000, 5), Date: '1151201', SecuritiesCompanyCode: '3105' }]).rows;
  assert.deepEqual(rows['1815'], { asOf: date, shares: 4000, low: 0.1, high: 0.2, weighted: 0.175 });
  assert.equal(rows['3105'].asOf, '2026-12-01');
});

test('借券增減用兩日餘額相減，僑外資持股比率保留百分比尺度', () => {
  const s = { ...stock, SecuritiesBorrowingBalancePreviousDay: '12,345', SecuritiesBorrowingBalanceOfTheMarketDay: '0', SecuritiesBorrowingSale: '12000' };
  assert.deepEqual(parseChipOpen('short', [s]).rows['1815'], { shares: 0, change: -12345 });
  assert.deepEqual(parseChipOpen('short', [{ ...s, SecuritiesBorrowingBalancePreviousDay: '' }]).rows, {});
  const f = { ...stock, 'CurrentlySharesOC/FIHeld': '4,200', 'PercentageOfSharesOC/FMIHeld': '12.45%', Note: '禁止投資' };
  assert.deepEqual(parseChipOpen('foreign', [f]).rows['1815'], { shares: 4200, pct: 12.45, note: '禁止投資' });
});

test('單一來源無資料時其他欄位仍可用。上市、上櫃當沖名單各自保留日期和標記', async () => {
  const seen = new Set(), rows = await chipsOpen(async (key, hours) => {
    assert.equal(hours, 6); assert.ok(!seen.has(key)); seen.add(key);
    if (key === 'chips-day-otc') return parseChipOpen('day-otc', [{ 資料日期: '1151224', 證券代號: '1815', 暫停現股賣出後現款買進當沖註記: '＊' }]);
    if (key === 'chips-day-tw') return parseChipOpen('day-tw', [{ Date: '1151228', Code: '0050', Suspension: '' }]);
    return null;
  });
  assert.deepEqual(rows['1815'], { day: { asOf: date, market: '上櫃', mark: '＊' } });
  assert.deepEqual(rows['0050'], { day: { asOf: '2026-12-28', market: '上市', mark: '' } });
  assert.match(chipsNotes({ market: '上櫃', extraChip: rows['1815'] }), /暫停先賣後買/);
  assert.doesNotMatch(chipsNotes({ market: '上市', extraChip: rows['0050'] }), /券商|分點/);
});

test('只有上櫃熱門股才出現券商表，券商名稱以文字顯示', () => {
  const b = parseActiveBrokers([{ ...sample[0], SecuritiesFirmsCode: '<範例>' }]);
  const extraChip = { brokers: { asOf: b.asOf, ...b.rows['1815'] } };
  assert.equal(chipsNotes({ market: '上市', extraChip }), '');
  assert.equal(chipsNotes({ market: '上櫃' }), '');
  const html = chipsNotes({ market: '上櫃', extraChip });
  assert.match(html, /整家券商合計，沒有分點明細/); assert.match(html, /&lt;範例&gt;/); assert.doesNotMatch(html, /<範例>/);
});

// 第 1、12、15 級各 5、3、2 人。第 16 級的 1 人已計入前述級距，股數須扣回。
const header = '資料日期,證券代號,持股分級,人數,股數,占集保庫存數比例%';
const weekly = Array.from({ length: 17 }, (_, i) => {
  const k = i + 1, values = { 1: '5,200,20', 12: '3,300,30', 15: '2,501,50.10', 16: '1,1,0.1', 17: '10,"1,000",100' };
  return `20261224,0050  ,${k},${values[k] || '0,0,0'}`;
});
const csv = (l, h = header) => '\uFEFF' + [h, ...l].join('\r\n');
test('集保一週各級順序不影響人數和持股比例，零人級距保留零', () => {
  const zero = weekly.map((r, i) => i === 0 ? '20261224,0050,1,10,1000,100' : i === 16 ? r : `20261224,0050,${i + 1},0,0,0`);
  assert.deepEqual(parseHoldingsByWeek(csv(weekly.toReversed())), { date: '2026-12-24', rows: { '0050': [80.1, 50.1, 10, 5, 2] } });
  assert.deepEqual(parseHoldingsByWeek(csv(zero)).rows['0050'], [0, 0, 10, 0, 0]);
});
test('集保級距少一列、重複、缺人數、缺比例、混入另一週或與合計不符，不能假裝零', () => {
  for (const l of [
    [], weekly.slice(1), weekly.slice(0, 16), weekly.toSpliced(12, 1), [...weekly, weekly[11]], [...weekly, ...weekly, ...weekly],
    weekly.with(14, '20261224,0050,15,2,501,'), weekly.with(14, '20261224,0050,15,,501,50.10'), weekly.with(16, '20261224,0050,17,11,1000,100'),
    weekly.with(15, '20261224,0050,16,1,2,0.1'), weekly.with(9, '20261217,0050,10,0,0,0'),
  ]) assert.throws(() => parseHoldingsByWeek(csv(l)), /集保/);
  assert.throws(() => parseHoldingsByWeek(csv(weekly, header.replace('人數', '數量'))), /欄位/);
});


test('上市停券取得失敗時，仍更新上櫃。若有舊合表，只沿用未更新的一邊', async () => {
  const { halts } = await import('../lib/providers.mjs');
  const calls = [], old = [['2330', '2026-12-08', '2026-12-11', '原本'], ['1815', '2026-12-24', '2026-12-25', '已過期']];
  const use = async (key, hours, fn) => { calls.push(key); assert.equal(hours, 6); return fn().catch(() => null); };
  const json = async url => {
    if (url.endsWith('BFI84U')) throw new Error('中斷');
    return [{ Date: '1151225', SecuritiesCompanyCode: '1815', ShortSaleSuspensionStartDate: '1151228', ShortSaleSuspensionEndDate: '1160104', Reason: '新' }];
  };
  assert.deepEqual(await halts(use, { old, market: { 2330: '上市', 1815: '上櫃' }, json }), [old[0], ['1815', '2026-12-28', '2027-01-04', '新', '2026-12-25']]);
  assert.deepEqual(calls, ['halts/tw', 'halts/otc']);
  assert.equal(await halts(async () => null, { old }), old);
  assert.deepEqual(await halts(use, { old, json: async () => [] }), []);
});

test('11387 上櫃融資採用原表交易日，沒有上市推定日仍可累積。停市、舊檔、跨市場不得猜日', () => {
  const tw = { 股票代號: '9991', 融資今日餘額: '0', 融資限額: '200' };
  const otc = { ...stock, MarginPurchaseBalance: '21', MarginPurchaseQuota: '100' };
  const days = new Set(['2026-12-23', date]), prior = '2026-12-23';
  const both = parseMargin([tw], [otc]);
  assert.equal(marginDay(both['1815'], '上櫃', prior, days), date);
  assert.equal(marginDay(both['1815'], '上櫃', null, days), date);
  assert.equal(marginDay(both['9991'], '上市', prior, days), prior);
  assert.equal(marginDay(both['1815'], '上市', prior, days), null);
  assert.equal(marginDay({ bal: 22 }, '上櫃', prior, days), null);
  assert.equal(marginDay({ bal: 22, asOf: '2026-12-25' }, '上櫃', prior, days), null);
  assert.equal(marginDay({ bal: null }, '上市', prior, days), null);
  assert.deepEqual(parseMargin([], [{ ...otc, Date: '1150231' }]), {});
  assert.deepEqual(parseMargin([{ ...tw, 股票代號: '1815' }], [otc]), {});
  const verify = margin => verifyOpen({ stocks: new Map([['s/1815', { market: '上櫃', margin }]]), now: Date.parse(date) });
  assert.deepEqual(verify(both['1815']), []);
  assert.ok(verify({ ...both['1815'], asOf: '2026-12-25' }).length);
  assert.ok(verify(both['9991']).length);
});

test('融資序列尾端為空時顯示真正日期。當日官方表比歷史更新時，不把兩期錯接為 20 日', () => {
  const bars = Array.from({ length: 22 }, (_, i) => ['2026-12-' + String(i + 1).padStart(2, '0')]);
  const vs = [...Array.from({ length: 21 }, (_, i) => i + 1), null];
  assert.deepEqual(marginSnapshot(vs, bars, {}), { date: '2026-12-21', change: 20, value: 21 });
  assert.deepEqual(marginSnapshot(vs, bars, { bal: 0, asOf: '2026-12-22' }), { date: '2026-12-22', change: null, value: 0 });
  assert.deepEqual(marginSnapshot([2, null], bars, { bal: 0, asOf: '2026-12-20' }), { date: '2026-12-21', value: 2, change: null });
  assert.equal(marginSnapshot([null], bars, { bal: null }), null);
});

test('11634 保留除息日期和未公告狀態，零、缺值與不可能日期分開', () => {
  const ex = { SecuritiesCompanyCode: '00999B', CashDividend: '尚未公告', ExRrightsExDividendDate: '1160104' };
  const exdiv = parseExDiv([], [ex, { ...ex, CashDividend: '0', ExRrightsExDividendDate: '1160105' }, { ...ex, ExRrightsExDividendDate: '1160231' }]);
  const rows = exdiv['00999B'];
  assert.equal(rows.length, 2); assert.equal(rows[0].cash, null); assert.equal(rows[0].pending, true);
  assert.equal(rows[1].cash, 0); assert.equal(rows[1].pending, undefined);
  assert.ok(calendar({ last: date, raw: { exdiv }, name: v => v }).events.some(r => r[0] === '2027-01-04' && r[3] === '現金股利尚未公告'));
  assert.ok(verifyOpen({ stocks: new Map([['s/00999B', { exdiv: [{ ...rows[0], cash: 0 }] }]]) }).length);
});

test('換算 20 日融資增減必須有兩端 K 線日期，不能用陣列長度猜', () => {
  const seq = Array.from({ length: 23 }, (_, i) => i);
  assert.deepEqual(marginSnapshot(seq, [], null), { date: null, value: 22, change: null });
  assert.deepEqual(marginSnapshot(seq, [['2026-12-24']], null), { date: '2026-12-24', value: 22, change: null });
});

test('同日調整只採上櫃明確日期，融券漏值保留原紀錄，上市推定日不覆蓋', () => {
  const row = { market: '上櫃', asOf: date, bal: 11, short: null }, days = new Set([date]), cached = [date, 1, 3];
  const next = (r, was) => dailyMargin(r, r.market, date, days, was);
  assert.deepEqual(next(row, cached), [date, 11, 3]);
  assert.deepEqual(next({ ...row, short: 0 }, cached), [date, 11, 0]);
  assert.equal(next({ ...row, market: '上市' }, cached), null);
  assert.equal(next(row, [date, 11, 3]), null);
  assert.equal(next(row, ['2026-12-25', 20, 3]), null);
});

const chipTable = (row, extra = {}) => ({ asOf: date, rows: { 1815: row, ...extra } });
const sale = { marginLots: 0, marginAmount: 0, borrowedLots: 2, borrowedAmount: 45000 };
const usage = { rank: 20, pct: 0 };
const fee = { asOf: date, shares: 1000, low: 0.1, weighted: 0.15, high: 0.2 };
async function cachedChips(tables, updates, recent = []) {
  const now = Date.parse(date), status = [], written = [], warnings = [];
  const use = openCache({
    now, status, warnings, offline: !updates,
    read: async key => {
      const kind = key.slice('open/chips-'.length);
      return { at: now - (recent.includes(kind) ? 1 : 7) * 3600e3, data: tables[kind] };
    },
    write: async key => written.push(key),
  });
  const rows = await chipsOpen((key, hours, load, check) => use(key, hours, async () => updates?.[key.slice('chips-'.length)], check));
  const states = Object.fromEntries(status.map(s => [s.id.slice('chips-'.length), s.state]));
  return { rows, states, written, warnings };
}

test('籌碼快取壞一表只略過該表，其他來源保留各自日期、空註記和零值', async () => {
  const { rows, states, written } = await cachedChips({
    sale: chipTable(sale, { 9991: null }), usage: chipTable(usage), short: chipTable({ shares: 0, change: -1000 }),
    foreign: chipTable({ shares: 0, pct: 0 }), brokers: parseActiveBrokers(sample),
    'day-tw': { ...chipTable({ market: '上市', mark: '' }), asOf: '2026-12-28' },
    'day-otc': chipTable({ market: '上櫃', mark: '＊' }),
    adjust: chipTable({ items: [{ start: date, resume: null, why: '' }] }),
    fee: chipTable(fee, { 9991: { ...fee, asOf: '2026-12-01' } }),
  });
  assert.equal(states.sale, 'empty');
  assert.equal(Object.values(states).filter(v => v === 'stored').length, 8);
  assert.equal(rows['1815'].sale, undefined); assert.equal(rows['1815'].usage.pct, 0);
  assert.equal(rows['1815'].otherDay.asOf, '2026-12-28'); assert.equal(rows['1815'].otherDay.mark, '');
  assert.deepEqual(Object.keys(rows['9991']), ['fee']); assert.equal(rows['9991'].fee.asOf, '2026-12-01');
  assert.deepEqual(written, []);
});

test('籌碼快取拒收錯市場、無效日期、缺欄、錯單位及矛盾數值', async () => {
  const b = parseActiveBrokers(sample).rows['1815'];
  for (const [kind, table] of [
    ['sale', chipTable({ ...sale, borrowedAmount: 0 })], ['sale', chipTable({ ...sale, borrowedLots: 0.5 })],
    ['sale', chipTable({ ...sale, marginAmount: null })], ['sale', chipTable({ ...sale, asOf: '2026-12-23' })],
    ['usage', chipTable({ rank: 1, pct: 122 })], ['usage', chipTable({ rank: 21, pct: 10 })],
    ['short', chipTable({ shares: 1, change: 2 })], ['short', chipTable({ shares: 5, change: '1' })],
    ['foreign', chipTable({})], ['foreign', chipTable({ shares: 1, pct: '10%' })],
    ['day-otc', chipTable({ market: '上市', mark: '' })], ['day-tw', chipTable({ market: '上市' })],
    ['adjust', chipTable({ items: [{ start: '2026-02-30' }] })], ['adjust', chipTable({ items: [{ start: date, resume: '2026-12-01' }] })],
    ['fee', chipTable({ ...fee, asOf: null })], ['fee', chipTable({ ...fee, asOf: '2026-12-25' })],
    ['fee', chipTable({ ...fee, asOf: '2026-12-23' })], ['fee', chipTable({ ...fee, low: 0, weighted: -0.000001 })],
    ['fee', chipTable({ ...fee, weighted: 0.3 })], ['fee', chipTable({ ...fee, shares: 0 })],
    ['brokers', chipTable(b, { 9991: b })], ['brokers', chipTable({ ...b, buy: b.buy.toReversed() })],
    ['brokers', chipTable({ ...b, sell: [['甲', 12], ['甲', 2]] })],
    ['usage', chipTable(usage, { invalid: usage })], ['usage', { asOf: date, rows: [usage] }],
  ]) {
    const { states, rows } = await cachedChips({ [kind]: table });
    assert.equal(states[kind], 'empty', kind); assert.deepEqual(rows, {});
  }
});

test('籌碼更新遇到壞新表沿用上期，壞舊表可修復，其他來源正常換日', async () => {
  const old = { sale: chipTable(sale), usage: chipTable({ ...usage, pct: 122 }), foreign: chipTable({ shares: 12, pct: 2 }) };
  for (const table of Object.values(old)) table.asOf = '2026-12-23';
  const { rows, states, written, warnings } = await cachedChips(old, {
    sale: chipTable({ ...sale, borrowedLots: null }), usage: chipTable(usage), foreign: chipTable({ shares: 15, pct: 2.5 }),
  }, ['usage']);
  assert.equal(states.sale, 'stale'); assert.equal(states.usage, 'fresh'); assert.equal(states.foreign, 'fresh');
  assert.deepEqual(rows['1815'].sale, { ...sale, asOf: '2026-12-23' });
  assert.deepEqual(rows['1815'].usage, { ...usage, asOf: date }); assert.equal(rows['1815'].foreign.shares, 15);
  assert.deepEqual(written.sort(), ['open/chips-foreign', 'open/chips-usage']);
  assert.ok(warnings.some(w => w.name === 'open/chips-sale' && w.stale));
});

const notice = { ...stock, SecuritiesCompanyCode: '00999B', ShortSaleSuspensionStartDate: '1151228', ShortSaleSuspensionEndDate: '1160104', Reason: '股東會' };
const period = ['00999B', '2026-12-28', '2027-01-04', '股東會', date];
const legacy = ['9991', '2026-12-23', '2026-12-25', '除息'];
const broken = [null, '錯誤', [], period.with(1, '2027-02-30'), period.with(2, '2026-12-26'), period.with(4, '2026-02-29'), period.with(4, null), period.with(4, '9999-12-31')];

test('20198 不把 2 月 30 日、顛倒的起迄日或錯誤資料日送進行事曆，保留跨年預告和閏日', () => {
  const tw = { Code: '9991', StartDate: '1170229', EndDate: '1170229', Reason: '除息' };
  const rows = parseHalts([tw, { ...tw, EndDate: '1170230' }], [notice,
    { ...notice, ShortSaleSuspensionStartDate: '1160230', ShortSaleSuspensionEndDate: '1160307' },
    { ...notice, ShortSaleSuspensionEndDate: '1151227' }, { ...notice, Date: '1150229' }, { ...notice, Date: '' }, { ...notice, Date: '1151225' },
  ], date);
  assert.deepEqual(rows, [['9991', '2028-02-29', '2028-02-29', '除息'], period]);
});

test('停券合表和分市場快取有壞列仍保留有效列。舊四欄只列行事曆，個股不補猜資料日', async () => {
  const { halts } = await import('../lib/providers.mjs');
  const raw = { halts: [...broken, legacy, period] };
  const events = calendar({ last: date, raw, name: v => v }).events.filter(r => r[1] === 'halt');
  assert.deepEqual(events.map(r => [r[2], r[0], r[4]]), [['9991', date, '2026-12-25'], ['00999B', '2026-12-28', '2027-01-04']]);
  const chips = await chipsOpen(async () => null, raw);
  assert.deepEqual(chips, { '00999B': { halt: { asOf: date, items: [{ start: period[1], end: period[2], why: period[3] }] } } });
  assert.deepEqual(await halts(async () => null, { old: raw.halts }), [legacy, period]);
  const cached = async key => key === 'halts/tw' ? broken : [null, period];
  assert.deepEqual(await halts(cached, { old: raw.halts, market: { 9991: '上市' } }), [legacy, period]);
  assert.deepEqual(await halts(async () => ({}), { old: {} }), []);
});

test('停券新回應整份格式錯誤時不寫壞快取，空名單可清除舊預告，另一市場照常更新', async () => {
  const { halts } = await import('../lib/providers.mjs');
  const tw = [{ Code: '9991', StartDate: '1151228', EndDate: '1160104', Reason: '更新' }];
  for (const response of [[null], {}, [{ ...notice, Date: '' }], [{ ...notice, Date: '99991231' }],
    [{ ...notice, ShortSaleSuspensionStartDate: '1160230', ShortSaleSuspensionEndDate: '1160307' }], [], [notice]]) {
    const writes = [], use = async (key, hours, load) => {
      try { const next = await load(); writes.push(key); return next; } catch { return null; }
    };
    const old = period.with(3, '原公告');
    const rows = await halts(use, { old: [legacy, old], market: { 9991: '上市' }, json: async url => url.endsWith('BFI84U') ? tw : response });
    const accepted = response.length === 0 || response[0] === notice;
    assert.deepEqual(writes.sort(), accepted ? ['halts/otc', 'halts/tw'] : ['halts/tw']);
    assert.deepEqual(rows, [['9991', '2026-12-28', '2027-01-04', '更新'], ...(!accepted ? [old] : response.length ? [period] : [])]);
  }
});

test('清單或行情只要有一方列為上市，就不套上櫃停券預告，四欄舊表和上市預告仍保留', () => {
  const id = period[0], halts = [legacy.with(0, id), period];
  const ends = (markets, mk) => calendar({ last: date, name: v => v, raw: {
    halts, list: markets.map(market => ({ id, market })), quotes: mk ? { [id]: { mk } } : {},
  } }).events.filter(e => e[1] === 'halt').map(e => e[4]);
  for (const result of [ends(['上市'], '上櫃'), ends(['上櫃'], '上市'), ends(['上市']), ends(['上市', '上櫃'])]) {
    assert.deepEqual(result, [legacy[2]]);
  }
  for (const result of [ends([]), ends(['上櫃'])]) assert.deepEqual(result, [legacy[2], period[2]]);
});

test('停券表同時有已過和未來回補日，逐筆按公告表日期提示', () => {
  const show = start => chipsNotes({ market: '上櫃', extraChip: { halt: { asOf: '2026-12-26', items: [{ start, end: '2026-12-31' }] } } });
  const old = show('2026-12-22');
  assert.match(old, /最後回補日早於資料日/);
  assert.doesNotMatch(old, /賣出預告/);
  for (const d of ['2026-12-26', '2026-12-28']) {
    assert.doesNotMatch(show(d), /最後回補日早於資料日/);
    assert.ok(show(d).includes(d));
  }
});
