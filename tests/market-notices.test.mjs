import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { demo } from '../lib/demo.mjs';
import { compose } from '../lib/compose.mjs';
import { verify } from '../scripts/verify-data.mjs';
import { parseFlags } from '../lib/providers.mjs';
import { validNotice } from '../lib/market-notices.mjs';
import { calendar } from '../lib/calendar.mjs';
import { cautions } from '../web/core/stock.js';

const id = '9991', last = '2026-12-24';
const row = { SecuritiesCompanyCode: id, CompanyName: '示範電子', Date: '1151224' };
const mode = { ...row, AlteredTrading: 'Ｙ', PeriodicTrading: 'Ｙ', MatchingFrequency: '030' };
const first = { ...row, Date: '1151217', DispositionPeriod: '1151218~1151224', DisposalCondition: '處置措施：達門檻時預收，約每2分鐘撮合一次' };
const second = { ...row, Date: '1151222', DispositionPeriod: '1151223~1151230', DisposalCondition: '處置措施：逐筆預收，約每2分鐘撮合一次' };
const build = (flags, mk = '上櫃') => calendar({ last, raw: { flags, quotes: { [id]: { mk } } }, name: () => row.CompanyName });
const detail = data => build(parseFlags(data)).trading?.[id];
const ends = output => output.events.filter(e => e[1] === 'punish').map(e => e[0]);

test('11396 處置公告期間可重疊，保留兩次公告和收款條件，舊風控只吃一份摘要', () => {
  const flags = parseFlags({ punishO: [second, first, second] });
  assert.deepEqual(flags[id].filter(f => f.k === 'punish'), [{ k: 'punish', from: '2026-12-23', to: '2026-12-30', min: 2 }]);
  const result = build(flags), notices = result.trading[id];
  assert.deepEqual(notices.periods.map(r => [r.date, r.from, r.to, r.min]), [
    ['2026-12-22', '2026-12-23', '2026-12-30', 2], ['2026-12-17', '2026-12-18', last, 2],
  ]);
  assert.match(notices.periods[0].terms, /逐筆預收/);
  assert.match(notices.periods[1].terms, /達門檻時預收/);
  assert.deepEqual(ends(result), [last, '2026-12-30']);
  assert.match(result.events.find(e => e[1] === 'punish')[3], /約每 2 分鐘撮合一次/);
  assert.deepEqual(detail({ punishO: [first, second] }), notices);
  assert.equal(cautions({ flags: flags[id], asOf: last }).filter(x => x[1] === '處置股票').length, 1);
  for (const e of result.events.filter(e => e[1] === 'punish')) {
    assert.match(e[3], /順延/);
    assert.doesNotMatch(e[3], /才成交一次|已解除/);
  }
});

test('11736 獨立看變更、分盤、管理和停止交易，撮合循環原值不代表分盤', () => {
  const m = detail({ modeO: [mode] }).mode;
  assert.deepEqual(m, { date: last, flags: ['變更交易', '分盤交易'], frequency: '030' });
  const blank = { ...mode, PeriodicTrading: '', MatchingFrequency: '025' };
  assert.deepEqual(detail({ modeO: [blank] }).mode.flags, ['變更交易']);
  const other = { ...row, ManagedStock: 'Y', SuspensionOfTrading: 'Ｙ' };
  assert.deepEqual(detail({ modeO: [other] }).mode.flags, ['管理股票', '停止交易']);
  assert.deepEqual(detail({ modeO: [mode, { ...blank, Date: '1151223' }] }).mode, m);
  const periodic = parseFlags({ modeO: [{ ...row, PeriodicTrading: 'Y' }] });
  assert.deepEqual(build(periodic).trading[id].mode.flags, ['分盤交易']);
  assert.deepEqual(cautions({ flags: periodic[id], asOf: last }), cautions({ asOf: last }));
});

test('無效日期、空標記、轉板和可轉債都不能掛出錯誤的上櫃明細', () => {
  for (const Date of ['1150229', '1151232', '???', '']) {
    assert.equal(detail({ modeO: [{ ...mode, Date }], punishO: [{ ...second, Date }] }), undefined);
  }
  for (const DispositionPeriod of ['1151224~1151201', '1150230~1151224', '1151223~', '']) {
    assert.equal(detail({ punishO: [{ ...second, DispositionPeriod }] }), undefined);
  }
  assert.equal(detail({ modeO: [{ ...row, PeriodicTrading: '尚未Y' }] }), undefined);
  assert.deepEqual(parseFlags({ punishO: [{ ...first, SecuritiesCompanyCode: '99911' }] }), {});
  assert.equal(build(parseFlags({ modeO: [mode] }), '上市').trading, undefined);
});

test('舊快取沒有交易明細仍保留摘要，同行事曆迄日只建立一次', () => {
  const old = { [id]: [{ k: 'punish', from: '2026-12-23', to: '2026-12-30', min: 2 }] };
  assert.deepEqual(ends(build(old)), ['2026-12-30']);
  assert.equal(build(old).trading, undefined);
  const result = build(parseFlags({ punishO: [second, { ...second, Date: '1151223', DisposalCondition: '另次公告' }] }));
  assert.equal(result.trading[id].periods.length, 2);
  assert.deepEqual(ends(result), ['2026-12-30']);
});

test('個股和行事曆共用各期公告，數字不猜單位，外部文字轉義', async () => {
  globalThis.document = { querySelector: () => null };
  const { tradingDetail } = await import('../web/views/cal.js');
  delete globalThis.document;
  const result = build(parseFlags({ modeO: [mode], punishO: [first, second] }));
  result.trading[id].periods[1].terms += '<測試&註記>';
  result.names[id] = '<測試>';
  const html = tradingDetail(result, id, true);
  assert.doesNotMatch(html, /<測試|030 分鐘|30 分鐘|才成交一次/);
  for (const text of ['變更交易', '分盤交易', '030', '未標單位', '2026-12-17', '2026-12-22', '約每 2 分鐘撮合', '順延', '&lt;測試&amp;註記&gt;', '&lt;測試&gt;']) {
    assert.ok(html.includes(text), text);
  }
  assert.equal(tradingDetail(null, id), '');
  assert.equal(tradingDetail({ events: [] }, id), '');
  const missing = { ...mode, PeriodicTrading: '', MatchingFrequency: '025' };
  const single = tradingDetail(build(parseFlags({ modeO: [missing] })), id);
  assert.doesNotMatch(single, /分盤交易|處置公告|25 分鐘/);
});

test('壞掉的交易明細不誤當有效資料，也不會蓋掉原本的處置摘要', () => {
  const flags = parseFlags({ modeO: [mode], punishO: [first] });
  const v = flags[id].find(f => f.k === 'trading');
  assert.ok(validNotice(v));
  assert.equal(validNotice({ periods: [] }), false);
  assert.equal(validNotice({ ...v, mode: { ...v.mode, frequency: '30分鐘' } }), false);
  assert.equal(validNotice({ ...v, periods: [null] }), false);
  v.periods[0].from = '2026-02-29';
  assert.equal(validNotice(v), false);
  assert.equal(build(flags).trading, undefined);
  assert.deepEqual(ends(build(flags)), [last]);
});

test('清單或行情只要有一方列為上市，就不套上櫃交易條件與多期處置，舊摘要照常保留', () => {
  const flags = parseFlags({ modeO: [mode], punishO: [first, second] });
  const make = (markets, mk) => calendar({ last, name: v => v, raw: {
    flags, list: markets.map(market => ({ id, market })), quotes: mk ? { [id]: { mk } } : {},
  } });
  for (const result of [make(['上市'], '上櫃'), make(['上櫃'], '上市'), make(['上市']), make(['上市', '上櫃'])]) {
    assert.equal(result.trading, undefined);
    assert.deepEqual(ends(result), ['2026-12-30']);
  }
  for (const result of [make([]), make(['上櫃'])]) {
    assert.deepEqual(result.trading[id].mode.flags, ['變更交易', '分盤交易']);
    assert.deepEqual(ends(result), [last, '2026-12-30']);
  }
});

test('11396 公告日在台北午夜起才可通過核對，允許行情較早、處置期間與 11736 日期在未來', t => {
  const dir = mkdtempSync(join(tmpdir(), 'dd-notices-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const put = (key, data) => {
    const file = join(dir, key + '.json');
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(data));
  };
  const raw = demo(last, { days: 320, stocks: 2, tour: true });
  const future = { ...second, Date: '1151228', DispositionPeriod: '1151229~1160105' };
  raw.flags = parseFlags({ punishO: [first, future], modeO: [{ ...mode, Date: '1151229' }] });
  compose(raw, put);
  const check = now => verify(dir, { now: Date.parse(now) }).find(r => r.name.startsWith('上櫃交易條件'))?.lv;
  assert.equal(check('2026-12-27T15:59:59.999Z'), 'bad');
  assert.equal(check('2026-12-27T16:00:00Z'), 'ok');
  // 舊快取或輸出檔只要有一筆公告日在核對日之後，也不能刊出。
  const cal = build(parseFlags({ punishO: [first, { ...second, Date: '1160107' }] }));
  assert.deepEqual(ends(cal), [last, '2026-12-30']);
  put('cal', cal);
  assert.equal(check('2026-12-29T04:00:00Z'), 'bad');
});
