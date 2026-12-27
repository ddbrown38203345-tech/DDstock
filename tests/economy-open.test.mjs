import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseMoney, parseGdp, parseRevenue } from '../lib/economy-open.mjs';

test('央行欄位按名稱對齊，接受全形、負數和缺值，拒絕同月重複和殘缺的新月份', () => {
  const table = '期間,貨幣總計數 -Ｍ２-年增率,貨幣總計數 -Ｍ１Ａ-年增率,貨幣總計數 -Ｍ１Ｂ-年增率\n2024M02,3.2,2.5,-1.6\n2024M01,0,-,-\n';
  assert.deepEqual(parseMoney(table), { asOf: '2024-02-29', rows: [['2024-01-31', null, null, 0], ['2024-02-29', 2.5, -1.6, 3.2]] });
  for (const line of ['2024M13,1,2,3', '2024M03,1,2,-', '2024M02,3,4,5', '2024M04,1,2,3%']) assert.throws(() => parseMoney(table + line));
  assert.throws(() => parseMoney(table.replace('Ｍ２', 'Ｍ３')));
});
test('主計總處季度原始值才能配在一起，名目 GDP 與實質增長分開，不混入年增率版本', () => {
  const row = (name, val, type = '原始值') => `<Obs><Item>${name}</Item><TIME_PERIOD>2025Q4</TIME_PERIOD><FREQ>Q</FREQ><TYPE>${type}</TYPE><Item_VALUE>${val}</Item_VALUE></Obs>`;
  const growth = row('經濟成長率(%)', '-1'), xml = '<DataSet>' + growth + row('經濟成長率(%)', '50', '年增率(%)') + row('國內生產毛額GDP(名目值，百萬元)', '6000000') + row('平均匯率(元/美元)', '') + '</DataSet>';
  assert.deepEqual(parseGdp(xml).rows, [['2025-12-31', -1, 6000000, null]]);
  for (const x of [xml.replace(growth, ''), xml.replace(growth, growth + growth), xml.slice(0, -3), '<html>暫停服務</html>']) assert.throws(() => parseGdp(x));
});
test('SEC 一季只留最近一次申報，拒絕混幣、累計、同日矛盾或他家公司的資料', () => {
  const first = { start: '2025-02-01', end: '2025-04-30', filed: '2025-05-21', val: 125, accn: '0001045810-25-000001', form: '10-Q' };
  const item = { ...first, form: '10-Q/A', filed: '2025-05-22', val: 127 };
  const data = { cik: 1045810, tag: 'Revenues', taxonomy: 'us-gaap', units: { USD: [item, first, { ...first, start: '2024-11-01' }, { ...item, val: 0, form: '8-K' }] } };
  assert.deepEqual(parseRevenue('NVDA', data), { asOf: item.end, rows: [{ ...item, kind: 'q' }] });
  assert.throws(() => parseRevenue('AAPL', data));
  for (const other of [{ tag: 'Other' }, { units: { EUR: [item] } }, { units: { USD: [item, { ...item, val: 1 }] } }, { units: { USD: [{ ...item, accn: '<script>' }] } }]) assert.throws(() => parseRevenue('NVDA', { ...data, ...other }));
});
