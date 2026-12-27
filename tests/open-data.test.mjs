import test from 'node:test';
import assert from 'node:assert/strict';
import { chipFor, collectOpen, guardTable } from '../lib/open-data.mjs';
import { revenueYoY, holderChange, moneyGap } from '../web/core/open.js';
globalThis.document = { querySelector: () => null };
const { statementNotes, economyNotes, sourceNotes } = await import('../web/views/economy-open.js');
const { holderRows } = await import('../web/views/chips-open.js');
delete globalThis.document;

const clock = Date.parse('2026-12-01T04:00:00Z');
const guard = (key, next, prev) => guardTable(key, next, prev, clock);
const markets = (tw, otc = tw) => Object.fromEntries([...tw.map((r, i) => [1001 + i, { ...r, market: '上市' }]), ...otc.map((r, i) => [2001 + i, { ...r, market: '上櫃' }])]);

test('上市、上櫃分開看期別與筆數，另一邊更新不能遮掉回退或缺列', () => {
  const r = { ym: '11510', rev: 1 }, old = markets([r, r, r], [r, r, r]);
  const a = { ym: '11511', rev: 0 }, b = { ym: '11509', rev: -1 };
  const mixed = markets([a, a, a], [r, r, r]);
  assert.equal(guard('revenue', mixed, old), mixed);
  assert.throws(() => guard('revenue', markets([a, a, a], [b, b, b]), old));
  assert.throws(() => guard('revenue', markets([a, a, a], [r]), old));
  assert.throws(() => guard('revenue', markets([a, a, a], [])));
  assert.throws(() => guard('revenue', markets([a], [{ ...r, ym: '11513' }])));
  assert.throws(() => guard('revenue', markets([a], [{ ...r, ym: '11601' }])));
  assert.throws(() => guard('revenue', markets([a], [{ ...r, rev: null }])));
  const q = { year: 115, q: 3, eps: 0, netIncome: -1, debt: 120, cur: 0 };
  for (const key of ['eps', 'balance']) {
    const prev = markets([q]), newer = { ...q, q: 4 };
    assert.equal(guard(key, prev), prev);
    for (const bad of [{ q: 0 }, { year: 116 }, { q: 2 }]) assert.throws(() => guard(key, markets([newer], [{ ...q, ...bad }]), prev));
    for (const name of key === 'eps' ? ['netIncome', 'eps'] : ['debt', 'cur']) {
      assert.throws(() => guard(key, markets([q], [{ ...q, [name]: null }]), prev));
    }
  }
});

test('財報欄名變動不能拿代號和日期掩飾空表，個別公司空值、零、負值仍可用', () => {
  const date = { year: 115, q: 3 }, r = { ...date, debt: 0, cur: 110, eps: -1, netIncome: 0 };
  for (const key of ['eps', 'balance']) {
    assert.throws(() => guard(key, markets([date])));
    const partial = markets([r, r, date]);
    assert.equal(guard(key, partial, markets([r, r, r])), partial);
  }
  // 舊快取沒有市場，資產負債也沒有季別。能確認的期別、筆數仍會比對。
  const old = { 1001: { debt: 12, cur: 30 }, 2001: { debt: 5, cur: 8 } };
  const both = markets([r]);
  assert.equal(guard('balance', both, old), both);
  const prev = { 1001: { ym: '11510', rev: 1 }, 2001: { ym: '11510', rev: 1 } };
  const current = markets([{ ym: '2026-11', rev: -5 }]);
  assert.equal(guard('revenue', current, prev), current);
  assert.throws(() => guard('revenue', markets([{ ym: '11509', rev: 1 }]), prev));
});

test('董監按各市場實際月份比對，容許沒有設質資料。舊表只有共同年月', () => {
  const rows = { 1001: [0, 0], 2001: [1, null] }, markets = { 1001: '上市', 2001: '上櫃' };
  const original = { ym: '11509', rows }, d = { markets, months: { 1001: '11509', 2001: '11510' }, rows };
  assert.equal(guard('directors', d, original), d);
  assert.equal(guard('directors', { ...d, ym: '11511', months: undefined }, d).ym, '11511');
  for (const month of ['11508', '11601', null]) assert.throws(() => guard('directors', { ...d, months: { 1001: month, 2001: '11511' } }, d));
  assert.throws(() => guard('directors', { ...d, rows: { ...rows, 2001: [null, 0] } }, d));
});

test('週集保及 ETF 按台灣日曆，不能填入明天、倒退、錯日、缺大半或整批無值', () => {
  const etf = ['主動式 ETF', '', 100, '2026-09-01'], week = [0, 0, 1, 0, 0];
  for (const [key, name, row] of [['tdcc/latest', 'date', week], ['etf', 'at', etf]]) {
    const t = { [name]: '2026-12-01', rows: { '0050': row, '0056': row, '00878': row } };
    assert.equal(guard(key, t), t);
    assert.throws(() => guard(key, { ...t, rows: {} }));
    assert.throws(() => guard(key, { ...t, rows: { '0050': row } }, t));
    assert.throws(() => guard(key, { ...t, rows: { '0050': [null, null, null] } }));
    for (const d of ['2026-12-02', '2026-02-30', '2026-11-30']) assert.throws(() => guard(key, { ...t, [name]: d }, t));
    assert.equal(guardTable(key, t, null, Date.parse('2026-11-30T16:00Z')), t);
    assert.throws(() => guardTable(key, t, null, Date.parse('2026-11-30T15:59Z')));
  }
  const old = { date: '2026-11-24', rows: { '0050': [0, 0, 1] } }, next = { date: '2026-12-01', rows: { '0050': week } };
  assert.equal(guard('tdcc/latest', next, old), next);
  assert.throws(() => guard('tdcc/latest', { ...next, rows: { '0050': [0, 0, 1, 0] } }, old));
});

test('原版 ETF 沒有基金統編，新增後另核對出表日和有效筆數', () => {
  const row = ['主動式 ETF', '', 100, null], at = '2026-11-30';
  const old = { at, rows: { '00400A': row, '00401A': row, '00402A': row } };
  const ids = { asOf: at, rows: { '00400A': '00000001', '00401A': '00000002', '00402A': '00000003' } };
  const next = { ...old, ids };
  assert.equal(guard('etf', next, old), next);
  assert.throws(() => guard('etf', { ...old, ids: { ...ids, asOf: '2027-01-01' } }, next));
  assert.throws(() => guard('etf', { ...old, ids: null }, next));
  const partial = { ...old, ids: { ...ids, rows: { '00400A': '00000001', '00401A': '00000002' } } };
  assert.equal(guard('etf', partial, next), partial);
});

test('離線重算只讀先前的公開數值，24 個來源獨立，無快取時照樣建立舊格式畫面', async () => {
  const read = async k => k === 'open/tw-money' ? { at: 0, data: { asOf: '2026-08-31', rows: [['2026-08-31', null, 1, 2]] } } : null;
  const x = await collectOpen({}, { offline: true, read, now: Date.parse('2026-12-26'), write: async () => assert.fail() });
  assert.equal(x.status.length, 24);
  assert.equal(x.status.filter(r => r.state === 'stored').length, 1);
  assert.equal(x.status.filter(r => r.state === 'empty').length, 23);
  assert.equal(x.money.asOf, '2026-08-31');
  assert.deepEqual(x.funds, {}); assert.deepEqual(x.chips, {});
  const html = sourceNotes({ sources: x.status });
  assert.match(html, /央行貨幣/); assert.match(html, /2026-08-31/); assert.match(html, /未取得/);
  assert.equal(sourceNotes({}), ''); assert.equal(economyNotes({}), ''); assert.equal(statementNotes({}), '');
});
test('換市場後不套用原來的當沖名單和櫃買排名', () => {
  const entry = { day: { market: '上市' }, brokers: { rank: 1 } };
  assert.deepEqual(chipFor(entry, '上市'), { day: entry.day });
  assert.deepEqual(chipFor(entry, '上櫃'), { brokers: entry.brokers });
  assert.equal(chipFor({ brokers: entry.brokers }, '上市'), null);
  assert.equal(chipFor(entry, '美股'), null);
});
test('集保舊快取只有合計人數也可對照。缺週顯示實際日期而非假定是上週', () => {
  const now = ['2026-12-18', 44.25, 35, 890, 21, 10], old = ['2026-12-11', 43, 35, 900];
  assert.deepEqual(holderChange(now, old, 1), { when: '上週', change: 1.25 });
  assert.equal(holderChange(now, old, 5), null); assert.equal(holderChange(now, now, 1), null);
  const html = JSON.stringify(holderRows(now, old));
  assert.match(html, /1\.25 個百分點/); assert.match(html, /-10 人/); assert.match(html, /21 人/);
  assert.match(JSON.stringify(holderRows(now, ['2026-12-04', 20, 9, 10])), /比2026-12-04/);
  assert.match(JSON.stringify(holderRows(null, null)), /沒有可用資料/);
  assert.doesNotMatch(JSON.stringify(holderRows(old, null)), /undefined|NaN|（0 人）/);
});
test('美國財年只比較單季對單季、全年對全年，允許 53 週，基期有歧義就不標', () => {
  const a = { kind: 'q', start: '2026-01-04', end: '2026-04-04', val: 110 };
  const b = { kind: 'q', start: '2024-12-29', end: '2025-03-29', val: 100 };
  assert.equal(revenueYoY(a, [a, b]), 10);
  for (const p of [{ kind: 'y' }, { val: 0 }, { start: '2024-12-01' }, { end: '2025-03-15' }]) assert.equal(revenueYoY(a, [a, { ...b, ...p }]), null);
  assert.equal(revenueYoY(a, [a, b, b]), null);
  const doc = { id: 'MSFT', us: true, statements: { rows: [a, b] } };
  assert.match(statementNotes(doc), /年增 \+10\.00%/); assert.equal(statementNotes({ ...doc, id: '2330' }), '');
  assert.equal(moneyGap(['2026-12-31', null, -2.5, 0]), -2.5);
  assert.equal(moneyGap(['2026-12-31', 3, null, 1]), null);
});
test('缺列或格式錯誤的月報、經濟統計及美股申報，僅停用單一來源', async () => {
  const period = '2026-11-30', today = Date.parse('2026-12-24T04:00Z');
  const record = { start: '2026-07-01', end: '2026-09-30', filed: '2026-10-24', val: 100, accn: '0001045810-26-000001', form: '10-Q', kind: 'q' };
  const cache = {
    'etf-fee': { asOf: period, rows: { '00000001': 0 } },
    'etf-custody': { asOf: period, rows: { '0050': { custody: 90, change: -10, changePct: -10, holders: 10, base: 12 } } },
    'etf-size': { asOf: period, rows: { '00000001': { isin: 'TW0000050004', sizeDay: period, size: 100 } } },
    'etf-div': { asOf: period, rows: { '00000001/2026-11-03/TWD': { ex: '2026-11-03', ccy: 'TWD', amount: 1, pay: '2026-12-01' } } },
    'tw-money': { asOf: period, rows: [[period, 0, -1, 2]] },
    'tw-gdp': { asOf: record.end, rows: [[record.end, 1, 3500, 31]] },
    ...Object.fromEntries(['NVDA', 'MSFT', 'AAPL'].map(id => ['sec-' + id, { asOf: record.end, rows: [record] }])),
  };
  const get = async data => collectOpen({ etf: { ids: { rows: { '0050': '00000001' } } } }, {
    offline: true, now: today, write: () => assert.fail(), read: k => ({ at: today, data: data[k.slice(5)] }),
  });
  const good = await get(cache);
  assert.equal(good.status.filter(s => s.state === 'stored').length, 9);
  assert.equal(good.funds['0050'].holdersChange, -2);
  assert.equal(good.funds['0050'].fee, 0);
  assert.equal(good.funds['0050'].dividends[0].pay, '2026-12-01');
  const bad = {
    'etf-size': { '00000001': { isin: 50, sizeDay: period, size: 123 } },
    'etf-fee': { '00000001': 111 }, 'etf-custody': { '0050': null },
    'etf-div': { '00000001/2026-11-03/TWD': { ex: '2026-11-04', amount: -1, ccy: 'TWD' } },
    'tw-money': [[period, 1, 2, '']], 'tw-gdp': [[record.end, 1, -3500, 31]],
    'sec-NVDA': [{ ...record, filed: '2026-12-25' }], 'sec-AAPL': [null], 'sec-MSFT': [{ ...record, val: -1 }],
  };
  for (const [id, rows] of Object.entries(bad)) {
    const out = await get({ ...cache, [id]: { ...cache[id], rows } });
    assert.equal(out.status.find(s => s.id === id).state, 'empty', id);
    assert.equal(out.status.filter(s => s.state === 'stored').length, 8, id);
  }
});
test('台灣總經兩列保留每月及季度日期，表頭不會把換行標記當文字印出來', () => {
  const html = economyNotes({ money: { rows: [['2026-10-31', 2, 5.1, 4.9]] }, gdp: { rows: [['2026-09-30', 3.5, 5900000, 32]] } });
  assert.doesNotMatch(html, /&lt;br/i);
  for (const t of ['貨幣年增率', '經濟成長率', '2026-10', '2026 年第 3 季', '0.20 個百分點']) assert.ok(html.includes(t));
});

test('公司名單不能只保留一個市場，缺少一整批可用名稱或大幅縮減時沿用原快取', () => {
  const listed = [1, 2, 3].map(i => ({ id: String(1000 + i), market: '上市', name: '上市' + i }));
  const otc = [1, 2, 3].map(i => ({ id: String(2000 + i), market: '上櫃', name: '上櫃' + i }));
  const old = [...listed, ...otc];
  assert.equal(guard('listed', old), old);
  for (const rows of [[], listed, otc, [...listed, otc[0]], [...listed, ...otc.map(r => ({ ...r, name: '' }))]]) {
    assert.throws(() => guard('listed', rows, old));
  }
  const oneMissing = old.slice(1);
  assert.equal(guard('listed', oneMissing, old), oneMissing);
});

test('兩市估值和利潤率現況表獨立檢查缺市場和整欄消失，個別虧損公司沒有本益比可保留', () => {
  for (const [k, row, col] of [['valuation', { pe: 20, pb: 1, yield: 2.5 }, 'pe'], ['ratios', { gm: 20, om: 10, nm: 6 }, 'nm']]) {
    const missing = { ...row, [col]: null }, full = [row, row, row], prev = markets(full);
    const normal = markets(full, [row, row, missing]);
    assert.equal(guard(k, normal, prev), normal);
    assert.throws(() => guard(k, markets(full, []), prev));
    assert.throws(() => guard(k, markets(full, [missing, missing, missing]), prev));
    const legacy = Object.fromEntries(Object.keys(prev).map(id => [id, row]));
    assert.equal(guard(k, normal, legacy), normal);
  }
});

test('首次下載和舊表缺市場別時，各市場仍要有可用本益比和各項獲利率', () => {
  const v = { pe: 15, pb: 1.6, yield: 3 }, g = { gm: 20, om: 10, nm: 8 };
  for (const [key, r, cols] of [['valuation', v, ['pe', 'pb', 'yield']], ['ratios', g, ['gm', 'om', 'nm']]]) {
    for (const col of cols) {
      const partial = { ...r, [col]: null };
      const rows = markets([r, r, r], [partial, partial, partial]);
      const legacy = { 1001: r, 1002: r, 1003: r, 2001: r, 2002: partial, 2003: partial };
      assert.throws(() => guard(key, rows));
      assert.throws(() => guard(key, rows, legacy));
      const good = markets([r, r, r], [partial, r, partial]);
      assert.equal(guard(key, good, legacy), good);
    }
  }
});
