// 官方欄位名稱搭配小樣本。固定輸入，不連外。
import './dom.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { parseActiveBrokers, parseHalts, parseHoldingsByWeek } from '../lib/providers.mjs';
import { chipsOpen, parseChipOpen } from '../lib/chips-open.mjs';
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
