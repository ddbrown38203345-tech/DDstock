import test from 'node:test';
import assert from 'node:assert/strict';
import { activityOpen, parseActivity, validActivity } from '../lib/activity-open.mjs';
import { openCache } from '../lib/open-cache.mjs';
import { parseChipOpen } from '../lib/chips-open.mjs';
import { chipFor } from '../lib/open-data.mjs';
import { verifyOpen } from '../lib/verify-open.mjs';
globalThis.document = { querySelector: () => null };
const { activityNotes, bindActivity } = await import('../web/views/activity-open.js');
const { chipsNotes } = await import('../web/views/chips-open.js');
delete globalThis.document;

// 仿原表的欄位與尺度。金額、代號和名稱皆為測試用。
const day = '2026-12-24', collected = '2026-12-25', now = Date.parse('2026-12-26T00:00Z');
const desk = (Investor, buy, sell) => ({
  Date: '1151224', Investor, PurchaseAmount: String(buy * 1e8), SaleAmount: String(sell * 1e8), Net: String((buy - sell) * 1e8),
});
test('11743 外資自營商只計一次，買、賣、淨額各自和上櫃合計對帳', () => {
  const rows = [
    desk('外資及陸資合計', 10, 8), desk('外資及陸資(不含自營商)', 8, 7), desk('外資自營商', 2, 1),
    desk('投信', 2, 3), desk('自營商合計', 4, 2), desk('自營商(自行買賣)', 3, 1), desk('自營商(避險)', 1, 1),
  ];
  const all = desk('三大法人合計*', 14, 12), inst = parseActivity('inst', [...rows, all]);
  const html = activityNotes({ inst });
  assert.equal((html.match(/<tr>/g) || []).length, 3);
  assert.match(html, /合計買超 2\.00 億元/);
  assert.match(html, /賣超 1\.00 億元/);
  for (const bad of [desk(all.Investor, 16, 13), desk(all.Investor, 16, 14), { ...all, Net: '0' }, { ...all, Date: '1151223' }]) {
    assert.throws(() => parseActivity('inst', [...rows, bad]));
  }
});

const daily = {
  Date: '1151224', DayTradingVolume: '123456', DayTradingVolumeOfTheMarket: '24.33%',
  DayTradingValueOfBuys: '210000000', DayTradingValueOfBuyOfTheMarket: '55.56%',
  DayTradingValueOfSells: '190000000', DayTradingValueOfSellsOfTheMarket: '58.57%',
};
test('11627 當沖按日期排序，股數、買進額、賣出額的分母不能混用', () => {
  const intraday = parseActivity('intraday', [daily, { ...daily, Date: '1151223' }]);
  assert.equal(intraday.asOf, day);
  assert.deepEqual(intraday.rows.at(-1), [day, 123456, 24.33, 21e7, 55.56, 19e7, 58.57]);
  assert.match(activityNotes({ intraday }), /123,456 股.*24\.33%.*2\.10 億元.*55\.56%.*1\.90 億元.*58\.57%/);
  assert.equal(validActivity('intraday', { ...intraday, asOf: collected }), false);
  assert.throws(() => parseActivity('intraday', [daily, daily]));
  for (const bad of [{ Date: '' }, { DayTradingValueOfBuys: '' }, { DayTradingVolumeOfTheMarket: '101%' }, { DayTradingValueOfSellsOfTheMarket: '0.6' }]) {
    assert.throws(() => parseActivity('intraday', [{ ...daily, ...bad }]));
  }
});

test('17250 同代碼不同據點、同排名都保留，搜尋範圍和 11739 總公司分開', () => {
  const base = { Date: '1151224', Ranking: '1', DayClosingRatio: '1.23%', CurrentMonthClosingRatio: '2.45%' };
  const branch = { ...base, Code: '999X', Name: '甲<東>' };
  const branches = parseActivity('branches', [branch, { ...branch, Name: '甲西' }, { ...branch, Ranking: '3', Name: '甲南' }]);
  const hq = parseActivity('hq', [{ ...base, FinancialInstitutionsCode: '999X', FinancialInstitutionsName: '甲總' }]);
  assert.throws(() => parseActivity('branches', [branch, branch]));
  const which = { value: 'branches' }, input = { value: ' 999x ' }, list = {};
  const fold = { open: true, querySelector: k => k === 'select' ? which : k === 'input' ? input : list };
  bindActivity({ querySelector: () => fold }, { branches, hq });
  fold.ontoggle();
  assert.match(list.innerHTML, /共 3 筆.*甲&lt;東&gt;.*1\.23%.*2\.45%.*甲西.*甲南/s);
  assert.doesNotMatch(list.innerHTML, /甲總|<東>|&lt;br|&lt;small/);
  which.value = 'hq'; which.onchange();
  assert.match(list.innerHTML, /共 1 筆.*甲總/s);
  input.value = '甲西'; input.oninput();
  assert.match(list.innerHTML, /找不到/);
});

const fund = { Rank: '1', Code: '00123B', Name: '債券<ETF>', SharesHeldPer: '20.50', SharesHeld: '205', ShareNumber: '1000' };
const group = { IndustryCat: 'ETF', Numbers: '22', Percentage: '37.5', ForeignMainlandAreaShare: '375', ShareNumber: '1000' };
test('11656、11655 未提供資料日，ETF 占比另標取得日，拒收重複代號和超額股數', () => {
  const ownership = parseActivity('ownership', [fund], collected);
  const industry = parseActivity('industry', [group], collected);
  assert.deepEqual(ownership, { asOf: collected, undated: true, rows: [[1, '00123B', fund.Name, 20.5, 205, 1000]] });
  assert.equal(validActivity('industry', { ...industry, undated: false }), false);
  const html = activityNotes({ ownership, industry });
  assert.equal((html.match(/原表未附資料日/g) || []).length, 2);
  assert.match(html, /2026-12-25 取得/);
  assert.match(html, /債券&lt;ETF&gt; 00123B.*20\.50%/);
  assert.match(html, /ETF.*22 檔.*37\.50%/);
  assert.throws(() => parseActivity('ownership', [fund]));
  assert.throws(() => parseActivity('ownership', [fund, { ...fund, Rank: '2' }], collected));
  // 比例看似只差 0.01 個百分點，仍不可能持有超過發行總數。
  const over = { ...group, Percentage: '100', ForeignMainlandAreaShare: '10001', ShareNumber: '10000' };
  assert.throws(() => parseActivity('industry', [over], collected));
});

test('各表獨立讀取，沿用上次取得日，發布前攔下缺表和日期不合的資料', async () => {
  const ownership = parseActivity('ownership', [fund], collected);
  const activity = await activityOpen(async (id, hours) => {
    assert.equal(hours, 6);
    if (id === 'market-ownership') return ownership;
    if (id === 'market-intraday') return { asOf: day, rows: [] };
    return null;
  }, now);
  assert.deepEqual(activity, { ownership });
  const market = { activity: true, sources: [{ id: 'market-ownership', state: 'stale', asOf: collected, checked: collected + 'T01:00Z' }] };
  assert.deepEqual(verifyOpen({ market, activity, now }), []);
  assert.ok(verifyOpen({ market, now }).length);
  assert.ok(verifyOpen({ market, activity: { ownership: { ...ownership, asOf: day } }, now }).length);
});

test('有市場來源就要有對應的表和顯示標記，未取得的來源和舊版可省略', () => {
  const activity = { ownership: parseActivity('ownership', [fund], collected) };
  const source = { id: 'market-ownership', state: 'stored', asOf: collected, checked: collected + 'T01:00Z' };
  const check = (sources, enabled) => verifyOpen({ market: { activity: enabled, sources }, activity, now });
  assert.deepEqual(check([source, { id: 'market-industry', state: 'empty' }], true), []);
  assert.ok(check([source, { ...source, id: 'market-industry' }], true).length);
  assert.ok(check([source], false).length);
  assert.ok(check([source], 'false').length);
  assert.ok(check([source], undefined).length);
  assert.deepEqual(verifyOpen({ market: { sources: [{ id: 'market-ownership', state: 'empty' }] }, now }), []);
  assert.deepEqual(verifyOpen({ market: {}, now }), []);
});

test('兩份無統計日的表取得時跨台北午夜，日期跟各自成功的時間一致', async () => {
  const mem = new Map(), status = [];
  let t = Date.parse('2026-12-24T15:59:57Z');
  const db = { read: async key => mem.get(key), write: async (key, value) => mem.set(key, value) };
  const use = openCache({ ...db, now: () => t, status });
  const selected = (id, ...args) => ['market-ownership', 'market-industry'].includes(id) ? use(id, ...args) : null;
  const json = async url => { t += 2000; return url.endsWith('sort_20') ? [fund] : [group]; };
  const activity = await activityOpen(selected, () => t, json);
  assert.equal(activity.ownership.asOf, day);
  assert.equal(activity.industry.asOf, collected);
  assert.deepEqual(status.map(s => s.checked), ['2026-12-24T15:59:59.000Z', '2026-12-24T16:00:01.000Z']);
  assert.deepEqual(verifyOpen({ market: { activity: true, sources: status }, activity, now }), []);
  const offline = openCache({ ...db, offline: true, now });
  assert.deepEqual(await activityOpen(offline, now, json), activity);
  for (const at of [0, Date.parse('2026-12-25T01:00:00Z')]) {
    mem.get('open/market-ownership').at = at;
    assert.deepEqual(await activityOpen(offline, now, json), { industry: activity.industry });
  }
  const fixed = await activityOpen((id, _, load) => id === 'market-ownership' ? load() : null, now, json);
  assert.equal(fixed.ownership.asOf, '2026-12-26');
});

const stock = { Date: '1151224', SecuritiesCompanyCode: '00999B' };
const trade = { ...stock, ShortSaleVolume: '15', ShortSaleAmount: '300000', SBLVolume: '669', SBLAmount: '60210000' };
const used = { ...stock, Rank: '2', UsageRatio: '72.31' };
test('17249 上櫃融券借券成交張數與餘額股數分開，20212 使用率保留原尺度', () => {
  const sale = parseChipOpen('sale', [trade, { ...trade, Date: '1151223', ShortSaleVolume: '3' }]).rows['00999B'];
  const usage = parseChipOpen('usage', [{ ...used, Date: '1151223' }]).rows['00999B'];
  assert.deepEqual(sale, { marginLots: 15, marginAmount: 300000, borrowedLots: 669, borrowedAmount: 60210000 });
  assert.deepEqual(usage, { rank: 2, pct: 72.31 });
  const extraChip = { sale: { ...sale, asOf: day }, usage: { ...usage, asOf: '2026-12-23' }, short: { shares: 35000, change: 700, asOf: day } };
  assert.equal(chipFor(extraChip, '上市'), null);
  const html = chipsNotes({ market: '上櫃', extraChip });
  assert.match(html, /2026-12-23.*第 2.*72\.31%/);
  assert.match(html, /2026-12-24.*15 張.*300,000 元.*669 張.*0\.60 億元/);
  assert.match(html, /餘額 35,000 股/);
  const check = (market, x) => verifyOpen({ stocks: new Map([['s/00999B', { market, extraChip: x }]]), now });
  assert.deepEqual(check('上櫃', extraChip), []);
  assert.ok(check('上市', extraChip).length);
  assert.ok(check('上櫃', { usage: { ...extraChip.usage, rank: 21 } }).length);
  assert.ok(check('上櫃', { sale: { ...extraChip.sale, borrowedLots: 0 } }).length);
});

test('成交空白和零張有金額不能補成零，明載零張零元仍保留', () => {
  const zero = { ...trade, SBLVolume: '0', SBLAmount: '0' };
  assert.equal(parseChipOpen('sale', [zero]).rows['00999B'].borrowedLots, 0);
  for (const bad of [{ Date: '' }, { ShortSaleAmount: '' }, { ShortSaleVolume: '0' }, { SBLVolume: '0' }]) {
    const { rows } = parseChipOpen('sale', [{ ...trade, ...bad }, { ...zero, SecuritiesCompanyCode: '0000' }]);
    assert.deepEqual(Object.keys(rows), ['0000']);
  }
  for (const bad of [{ Rank: '21' }, { UsageRatio: '' }, { UsageRatio: '100.5' }]) {
    assert.deepEqual(parseChipOpen('usage', [{ ...used, ...bad }]).rows, {});
  }
});

test('上櫃法人總額無誤時，原表有附的小計仍須單獨對帳', () => {
  const main = [desk('外資及陸資(不含自營商)', 8, 7), desk('投信', 2, 3), desk('自營商合計', 4, 2), desk('三大法人合計*', 14, 12)];
  const f = [desk('外資自營商', 2, 1), desk('外資及陸資合計', 10, 8)];
  const o = [desk('自營商(自行買賣)', 3, 1), desk('自營商(避險)', 1, 1)];
  assert.ok(parseActivity('inst', [...main, ...f, ...o]));
  for (const a of [f, o]) {
    const bad = { ...a[1], PurchaseAmount: String(+a[1].PurchaseAmount + 1), Net: String(+a[1].Net + 1) };
    assert.throws(() => parseActivity('inst', [...main, a[0], bad]));
  }
});

test('分市場統計尚未回來，仍能看個股排行，離頁後不寫入舊畫面', async t => {
  const { setImmediate: nextTurn } = await import('node:timers/promises');
  const { default: render } = await import('../web/views/inst.js');
  const request = Promise.withResolvers(), target = { isConnected: true, innerHTML: '' };
  const market = { asOf: day, activity: true, flows: { inst: [], fut: [], margin: [] } };
  t.mock.method(globalThis, 'fetch', async name => {
    if (name === 'data/activity.json') return request.promise;
    if (name === 'data/market.json') return Response.json(market);
    if (name === 'data/stocks.json') return Response.json({ rows: [{ id: '9991', name: '測試甲', f1: 3 }] });
    throw new Error('只接受本機範例');
  });
  globalThis.document = { createElement: () => ({}) };
  t.after(() => { delete globalThis.document; });
  const rank = { addEventListener() {} }, flow = {};
  const box = { querySelector: k => k === '#rank' ? rank : k === '#flow' ? flow : k === '#inst' ? { replaceWith() {} } : target, querySelectorAll: () => [] };
  const first = render(box);
  await nextTurn();
  assert.match(box.innerHTML, /收盤價.*估/);
  assert.match(rank.innerHTML, /測試甲/);
  assert.match(flow.innerHTML, /測試甲/);
  target.isConnected = false;
  request.resolve(Response.json({ ownership: parseActivity('ownership', [fund], collected) }));
  await first;
  await nextTurn();
  assert.equal(target.innerHTML, '');
});

test('離線只顯示與各自來源日期相符的表，來源狀態與舊版示意站分開處理', async () => {
  const { fillActivity } = await import('../web/views/activity-open.js');
  const intraday = parseActivity('intraday', [daily]), industry = parseActivity('industry', [group], collected);
  const fresh = { id: 'market-intraday', state: 'stale', asOf: day };
  const absent = { id: 'market-industry', state: 'empty', asOf: null };
  const render = async (sources, payload = { intraday, industry }) => {
    const slot = { isConnected: true, querySelector: () => null };
    await fillActivity(slot, sources, Promise.resolve(payload));
    return slot.innerHTML;
  };
  const both = await render(undefined);
  assert.match(both, /上櫃當沖/);
  assert.match(both, /原表未附資料日/);
  const partial = await render([fresh, absent]);
  assert.match(partial, /上櫃當沖/);
  assert.doesNotMatch(partial, /原表未附資料日/);
  const newer = await render([{ ...fresh, asOf: collected }, { ...absent, state: 'fresh', asOf: collected }]);
  assert.doesNotMatch(newer, /上櫃當沖/);
  assert.match(newer, /原表未附資料日/);
  const mismatch = { intraday: { asOf: day, rows: [['2026-12-23', 2300, 5, 120000, 2, 140000, 3]] } };
  for (const payload of [null, {}, mismatch, { intraday: { asOf: day, rows: [] } }, Promise.reject(new Error('連線中斷'))]) {
    assert.doesNotMatch(await render([fresh], payload), /market-activity/);
  }
});
