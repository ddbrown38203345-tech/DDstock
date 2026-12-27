import { test } from 'node:test';
import assert from 'node:assert/strict';
import { etfList, etfOpen } from '../lib/etf-open.mjs';
import { compose } from '../lib/compose.mjs';
import { rng, walk, weekdaysBack } from '../lib/demo.mjs';
import { verifyOpen } from '../lib/verify-open.mjs';
import { openCsv } from '../lib/open-csv.mjs';

// 只用自訂的測試資料，不會送出請求。
const id = (s, k) => ({ 出表日期: '1151225', 基金代號: s, 基金統一編號: k });
const files = {
  list: [id('0050', '00000001'), id('006205', '00000002'), id('00625K', '00000002')],
  43476: '年月,基金類型別,統編,基金ISIN Code,基金規模日期,基金級別規模_金額,基金規模(依基金別)_金額,基金規模幣別,基金計價幣別\n' +
    '202611,(AH11) 股票,00000001,TW0000050004,20261130,"200,000",330000,台幣,TWD\n' +
    '202611,(AL11) 股票,00000002,TW0000062058,20261130,60000,60000,USD,USD\n' +
    '202611,(AH22) 債券,00000003,TW00000687C1,20261130,123,123,台幣,USD',
  46443: '年月,類型代號,基金統編,合計_比率\n202611,AH11,00000001,0.01135\n202611,AL11,00000002,0\n202611,AH22,00000003,0.03',
  160547: '基金類型,基金統編,配息幣別,除息日,收益分配發放日,每單位分派金額\n' +
    'AH11,00000001,TWD,20261108,20261211,1.03\nAH11,00000001,TWD,20261108,20261211,1.03\n' +
    'AL11,00000002,USD,20261105,,0.0255\nAH22,00000003,USD,20261131,20261225,0.03',
  58207: '資料年月,證券代號,本月底保管數,前月底保管數,增減百分比,集保戶數\n202611 ,0050  ,110,100,10,20\n202611,00687C,500,0,100,0\n202611,00625K,,123,0,15',
};
async function load(input = {}, history = {}) {
  const data = { ...files, ...input }, cache = {}, failed = [];
  const use = async (key, ttl, refresh) => {
    assert.equal(ttl, 24);
    try { cache[key] = await refresh(history[key] ?? null); }
    catch { failed.push(key); cache[key] = history[key] ?? null; }
    return cache[key];
  };
  const rows = await etfOpen(use, { ids: etfList(data.list), text: async u => data[u.includes('tdcc') ? '58207' : u.match(/\/(\d+)投信/)[1]] });
  return { rows, cache, failed };
}

test('開放資料 CSV 可讀取 BOM、逗號、雙引號、欄內換行及空值', () => {
  assert.deepEqual(openCsv('\uFEFF代號,名稱,金額,備註\r\n0050 ,"月""報\r\n說明","2,345",\r\n'), [{ 代號: '0050', 名稱: '月"報\n說明', 金額: '2,345', 備註: '' }]);
  assert.throws(() => openCsv('a,b\n1,"少了引號'));
});

test('開放資料 CSV 不接受缺漏、重複欄名或欄數錯誤', () => {
  for (const text of ['', 'a,,c\n1,2,3', 'a,  ,c', 'a,b, a \n1,2,3', 'a,"a"', 'a,b\n1', 'a,b\n1,2,3', 'a,b\n1,"2"3']) assert.throws(() => openCsv(text), /CSV/);
  assert.deepEqual(openCsv('a,b\n,\n\n'), [{ a: '', b: '' }]);
});

test('ETF 月報採正式代號和級別，除息和發放日分開，不能把 ISIN 轉成代號', async () => {
  const { rows, cache, failed } = await load();
  assert.deepEqual(failed, []); assert.deepEqual(Object.keys(cache).sort(), ['etf-custody', 'etf-div', 'etf-fee', 'etf-size']);
  assert.equal(etfList(files.list).asOf, '2026-12-25'); assert.equal(etfList([]), null);
  assert.deepEqual(rows['0050'], { sizeDay: '2026-11-30', size: 200000, feeDay: '2026-11-30', fee: 0.01135, dividends: [{ ex: '2026-11-08', pay: '2026-12-11', ccy: 'TWD', amount: 1.03 }], custodyDay: '2026-11-30', custody: 110, change: 10, changePct: 10, holders: 20 });
  assert.deepEqual(rows['006205'], { feeDay: '2026-11-30', fee: 0, dividends: [{ ex: '2026-11-05', ccy: 'USD', amount: 0.0255 }] });
  assert.deepEqual(rows['00625K'], { custodyDay: '2026-11-30', holders: 15 });
  assert.deepEqual(rows['00687C'], { custodyDay: '2026-11-30', custody: 500, change: 500, holders: 0 });
  const none = await load({ list: [], 58207: '' }); assert.deepEqual(none.rows, {});
  const old = await load({ list: null }); assert.equal(old.rows['0050'].holders, 20); assert.equal(old.rows['0050'].fee, undefined);
});

test('ETF 月表遇到歧義、空白、級別錯誤與矛盾資料不顯示猜測值', async () => {
  const dupe = await load({ list: [...files.list, id('00500', '00000001')] });
  assert.equal(dupe.rows['0050'].size, undefined); assert.equal(dupe.rows['00500'], undefined);
  const other = await load({ 46443: files[46443].replace('0.01135', ''), 160547: files[160547].replaceAll('00000001,', '00000001A,') });
  assert.equal(other.rows['0050'].fee, undefined); assert.equal(other.rows['0050'].dividends, undefined);
  const conflict = await load({ 43476: files[43476] + '\n202611,(AH11) 股票,00000001,TW0000050004,20261130,98,98,台幣,TWD' });
  assert.equal(conflict.rows['0050'].size, undefined);
});

test('ETF 集保戶數只比連續月份，同月更正和跳月份不能被認成月增減', async () => {
  const first = await load(), csv = files[58207].replaceAll('202611', '202612').replace('10,20', '10,25');
  const dec = await load({ 58207: csv }, first.cache); assert.equal(dec.rows['0050'].holdersChange, 5); assert.equal(dec.rows['00687C'].holdersChange, 0);
  const again = await load({ 58207: csv.replace('10,25', '10,18') }, dec.cache); assert.equal(again.rows['0050'].holdersChange, -2);
  const jan = await load({ 58207: csv.replaceAll('202612', '202701') }, again.cache); assert.equal(jan.rows['0050'].holdersChange, 7);
  const gap = await load({ 58207: csv.replaceAll('202612', '202701') }, first.cache); assert.equal(gap.rows['0050'].holdersChange, undefined);
});

test('ETF 月表各自更新，缺表使用上期原日期，零基期保留變動量', async () => {
  const first = await load(), next = await load({ 46443: '<html>', 58207: files[58207].replaceAll('202611', '202612') }, first.cache);
  assert.deepEqual(next.failed, ['etf-fee']); assert.equal(next.rows['0050'].feeDay, '2026-11-30'); assert.equal(next.rows['0050'].custodyDay, '2026-12-31');
  assert.equal(next.rows['00687C'].change, 500); assert.equal(next.rows['00687C'].changePct, undefined);
});

test('ETF 月報跳脫顯示文字，標示期間、幣別與授權，空值不顯示', async () => {
  globalThis.document = { querySelector: () => null };
  try {
    const { etfNotes } = await import('../web/views/etf-open.js'), { rows } = await load();
    assert.equal(etfNotes(null), ''); assert.equal(etfNotes({ fee: 0 }), '');
    const html = etfNotes(rows['006205']); assert.match(html, /0\.00000%/); assert.match(html, /0\.0255 USD/); assert.match(html, /data.gov.tw\/license/);
    assert.match(etfNotes(rows['00687C']), /上月為零/);
    const injected = etfNotes({ dividends: [{ ex: '<svg>', ccy: '<b>', amount: 1, pay: '<img>' }] });
    assert.doesNotMatch(injected, /<svg>|<img>/); assert.match(injected, /&lt;b&gt;/);
  } finally { delete globalThis.document; }
});

test('ETF 市價估算依該檔報價日，不能誤標大盤日期或最後一根 K 線的日期', () => {
  const id = '0050', days = weekdaysBack('2026-12-24', 266), bars = days.slice(-42, -2).map(d => [d, 99, 100, 99, 100, 1e5]);
  const raw = {
    list: [], ids: [id], core: new Set([id]), twii: walk(rng(2), days, 20000, 0.01),
    quotes: { [id]: { c: 120, name: '示意台灣50', chg: 1, amt: 1e9, date: '2026-12-23', mk: '上市' } },
    etf: { at: '2026-12-25', rows: { [id]: ['國內成分證券', '臺灣50指數', 1e8, '2003-06-30'] } },
    val: {}, eps: {}, rev: {}, flags: {}, feed: {},
    bar: () => ({ bars, factor: bars.map(() => 1), adj: bars.map(x => x[4]), div: [] }), chip: () => ({}), finHist: () => ({}),
  };
  const files = {}, out = compose(raw, (k, v) => { files[k] = v; }), row = out.etf.rows[0];
  assert.equal(out.etf.asOf, '2026-12-24'); assert.equal(files['s/0050'].asOf, '2026-12-22');
  assert.equal(row.priceDay, '2026-12-23'); assert.equal(row.sz, 120);
  const check = priceDay => verifyOpen({ etfs: [{ ...row, priceDay }], now: Date.parse('2026-12-27T00:00Z') });
  assert.deepEqual(check(row.priceDay), []); assert.deepEqual(check(null), []);
  assert.match(check('2026-12-28').join(), /ETF 行情日/);
});
