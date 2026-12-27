// 1.8.0 檢查時找到的錯誤，每一個都留一條測試，免得又壞掉
import test from 'node:test'; import assert from 'node:assert/strict';
import { HELD, book, dayGain, missing, parsePaste, postings } from '../web/core/ledger.js'; import { health, stance } from '../web/core/health.js'; import { FEE, replay } from '../web/core/risk.js';
import { parseHoldingsByWeek, parseInstOTC } from '../lib/providers.mjs'; import { payouts } from '../lib/etf-open.mjs'; import { sourceDateOK, whyOf } from '../lib/open-cache.mjs'; import { weekdaysBack } from '../lib/demo.mjs'; import { applyEx, mergeEx } from '../lib/series.mjs';; import { decide } from '../scripts/notify.mjs'; import { indexTape } from '../scripts/build-data.mjs';; import { secHeaders } from '../lib/http.mjs';

const T = (t, id, d, q, p = 0, o = {}) => ({ i: t + id + d + q, t, id, d, q, p, ...o }), near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} ≠ ${b}`);

test('美股碎股：分割後的小數要留著；整股反分割的零頭照舊捨去', () => {
  const end = l => postings(l).rows.at(-1).after; near(end([T('buy', 'NVDA', '2024-01-02', 0.35, 900), T('split', 'NVDA', '2024-06-10', 10)]), 3.5); near(end([T('buy', 'NVDA', '2024-01-02', 0.05, 900), T('split', 'NVDA', '2024-06-10', 10)]), 0.5);
  assert.equal(book([T('buy', 'NVDA', '2024-01-02', 0.35, 900), T('split', 'NVDA', '2024-06-10', 10), T('sell', 'NVDA', '2024-07-01', 3.5, 120)]).bad.length, 0, '全部賣掉不能被當成超賣');
  assert.equal(end([T('buy', 'AXTI', '2024-01-02', 101, 5), T('split', 'AXTI', '2024-06-10', 0.1)]), 10); assert.equal(end([T('buy', '2330', '2024-01-02', 1001, 5), T('split', '2330', '2024-06-10', 0.5)]), 500);
});
test('每月配息：記過一筆只抵一次，其他漏記的都要提醒', () => {
  const buy = T('buy', '00929', '2026-01-02', 10000, 18), D = { '00929': [['2026-01-16', 0.1, 0], ['2026-02-20', 0.1, 0], ['2026-03-18', 0.1, 0], ['2026-04-20', 0.1, 0]] }, gone = (...l) => missing([buy, ...l], D, '2026-12-24').map(x => x.d).sort(), div = d => T('div', '00929', d, 10000, 0.1);
  assert.deepEqual(gone(div('2026-04-20')), ['2026-01-16', '2026-02-20', '2026-03-18']); assert.deepEqual(gone(div('2026-02-20'), div('2026-03-18'), div('2026-04-20'), div('2026-01-16')), []);
  assert.deepEqual(gone(div('2026-02-22'), div('2026-03-27'), div('2026-04-27')), ['2026-04-20'], '記的是入帳日（晚一個月）時，少的是還沒入帳的那一次'); assert.deepEqual(missing([buy, div('2026-02-20')], D, '2026-12-24', ['00929|2026-01-16']).map(x => x.d).sort(), ['2026-03-18', '2026-04-20'], '說過不用提醒的不佔名額');
  assert.deepEqual(missing([T('buy', '2330', '2026-01-02', 1000, 900), T('div', '2330', '2026-07-09', 1000, 5)], { 2330: [['2026-06-11', 5, 0]] }, '2026-12-24'), [], '一年一次、晚一個月入帳的照舊');
});
test('貼上多檔：名稱和代號都寫也看得懂，兩欄數字的照舊', () => {
  const find = t => ({ 台積電: { id: '2330', name: '台積電' }, 2330: { id: '2330', name: '台積電' }, 鴻海: { id: '2317', name: '鴻海' } })[t], one = s => { const r = parsePaste(s, find).ok[0]; return [r.id, r.q, r.p]; };
  assert.deepEqual(one('台積電 2330 1000 1850'), ['2330', 1000, 1850]); assert.deepEqual(one('鴻海 2317 3張 180'), ['2317', 3000, 180]); assert.deepEqual(one('鴻海,2317,1000,180'), ['2317', 1000, 180]); assert.deepEqual(one('2330 台積電 1000 1850'), ['2330', 1000, 1850]); assert.deepEqual(one('鴻海 2317 180'), ['2317', 2317, 180], '只有兩個數字時，第一個就是股數');
});
test('一次貼上的舊持股：今天只算今天的漲跌，不會把好幾年的獲利算進來', () => {
  const by = { 2330: { c: 2300, pv: 2280 } }; assert.equal(dayGain([T('buy', '2330', '2026-12-24', 1000, 600, { n: HELD })], by, '2026-12-24')[2330], 20000); assert.equal(dayGain([T('buy', '2330', '2026-12-24', 1000, 2290)], by, '2026-12-24')[2330], 10000, '真的今天買的，從買進價算起');
});
test('健檢：查不到資料的持股寫「待確認」，不能算通過；其他檔真的有問題時照樣指出來', () => {
  const row = o => ({ id: '2330', name: '台積電', value: 1e5, price: 100, stop: 95, pnlPct: 5, group: '半導體', w: '', tr: '', ok2: true, amt: 50, peak: { pct: 5, now: 5 }, known: true, row: { c: 100 }, ...o }), gone = row({ id: '9999', name: '停牌股', known: false, row: {}, ok2: null, amt: null, peak: null, group: '其他' });
  const get = l => Object.fromEntries(health({ rows: l, capital: 1e6 }).list.map(x => [x.k, x])), a = get([row(), gone]); for (const k of ['flag', 'trap', 'back', 'ok2', 'thin']) { assert.equal(a[k].ok, null, k); assert.match(a[k].why, /停牌股查不到資料/); }
  const b = get([row({ w: 'punish' }), gone]); assert.equal(b.flag.ok, false); assert.match(b.flag.why, /台積電/); const c = get([row(), row({ id: 'NVDA', name: '輝達', us: true, ok2: null, amt: null }), row({ id: '0050', name: '元大台灣50', etf: true, ok2: null, group: 'ETF' })]); for (const k of ['flag', 'trap', 'ok2', 'thin']) assert.equal(c[k].ok, true, k + '：美股和 ETF 本來就沒有這些資料');
});
test('到了自己設的目標價要講出來，跌破停損還是最優先', () => { const s = stance({ price: 130, stop: 100, target: 120 }); assert.equal(s.name, '到目標'); assert.match(s.why, /120/); assert.equal(stance({ price: 119, stop: 100, target: 120 }).name, '續抱'); assert.equal(stance({ price: 99, stop: 100, target: 90 }).k, 'out'); });
test('換出場方式的試算：美股沒有台灣的交易稅，ETF 是千分之一', () => {
  const D = weekdaysBack('2026-12-24', 120), b = D.map(d => [d, 100, 100.5, 99.5, 100, 1000]), hold = o => replay(b, D[80], 100, o).results.find(r => r.id === 'hold').pct; near(hold({ id: 'NVDA' }), 0); near(hold({ id: '0050' }), ((1 - FEE - 0.001) / (1 + FEE) - 1) * 100); near(hold({ id: '2330' }), ((1 - FEE - 0.003) / (1 + FEE) - 1) * 100); near(hold({ id: 'NVDA', us: 0.1 }), (0.999 / 1.001 - 1) * 100);
});
test('集保：各級四捨五入多出 0.01 當成 100；一檔對不上只跳過那一檔，很多檔對不上整份不收', () => {
  const H = '資料日期,證券代號,持股分級,人數,股數,占集保庫存數比例%', one = (id, v = {}) => Array.from({ length: 17 }, (_, i) => `20261224,${id},${i + 1},${{ 12: '1,1,0.01', 13: '1,1,0.01', 14: '1,4,0.04', 15: '1,9994,99.95', 17: '4,10000,100', ...v }[i + 1] || '0,0,0'}`), csv = l => [H, ...l.flat()].join('\n'), many = Array.from({ length: 200 }, (_, i) => one(String(1101 + i)));
  assert.deepEqual(parseHoldingsByWeek(csv([one('2330')])).rows[2330].slice(0, 2), [100, 99.95]); const r = parseHoldingsByWeek(csv([...many, one('2330', { 17: '5,10000,100' })])).rows; assert.equal(Object.keys(r).length, 200); assert.equal(r[2330], undefined); assert.throws(() => parseHoldingsByWeek(csv([...many, ...['2330', '2317', '2454'].map(i => one(i, { 17: '5,10000,100' }))])), /合計不符/);
});
test('上櫃法人：欄位改名時整份不收，不會把 0 寫進歷史', () => {
  const row = o => ({ Date: '1151224', SecuritiesCompanyCode: '6488', ...o }), full = { 'ForeignInvestorsInclude MainlandAreaInvestors-Difference': '0', 'SecuritiesInvestmentTrustCompanies-Difference': '3', 'Dealers-Difference': '-2' }; assert.throws(() => parseInstOTC([row({})]), /欄位/); assert.deepEqual(parseInstOTC([row(full)]).rows[6488], [0, 3, -2], '真的是 0 的要留著');
});
test('ETF 配息表：已經有這個月的除息日時，資料日寫今天，整張表才不會被當成未來的退回', () => {
  const t = payouts([{ 基金類型: 'AH11', 基金統編: '00000001', 配息幣別: 'TWD', 除息日: '20261216', 收益分配發放日: '20270111', 每單位分派金額: '1.03' }], '2026-12-27'), at = Date.parse('2026-12-27T03:00:00Z'); assert.equal(t.asOf, '2026-12-27'); assert.equal(sourceDateOK('etf-div', t.asOf, at, at), true); assert.equal(payouts([{ 基金類型: 'AH11', 基金統編: '00000001', 配息幣別: 'TWD', 除息日: '20261116', 收益分配發放日: '', 每單位分派金額: '1' }], '2026-12-27').asOf, '2026-11-30');
});
test('除權息改期：只留新的那天，價格不會還原兩次；已經過去的照留', () => {
  const e = d => ({ date: d, cash: 5 }), l = mergeEx([e('2026-11-02'), e('2026-12-10')], [e('2026-12-17')], '2026-12-08'); assert.deepEqual(l.map(x => x.date), ['2026-11-02', '2026-12-17']); assert.deepEqual(mergeEx([e('2026-12-10')], [e('2026-12-17')], '2026-12-10').length, 2, '已經除過的不能刪');
  const D = ['2026-12-08', '2026-12-09', '2026-12-10', '2026-12-17', '2026-12-18'], b = { bars: D.map((d, i) => [d, 100, 100, 100, i < 3 ? 100 : 95, 10]), adj: D.map((d, i) => i < 3 ? 100 : 95) }; assert.ok(Math.abs(applyEx(b, l.slice(1)).adj[0] - 95) < 1e-9);
});
test('月初提醒：報告沒產生、不是當天，或那一項查不到時，照原本的日期提醒，不能安靜下來', () => {
  const m = { asOf: '2027-01-04', signals: [], index: { close: 28000, chg: 0 }, light: { level: 2, score: 60, since: 2, name: '黃燈', max: 60 } }, todo = [{ k: 'laws', t: '稅率', next: '2027-01' }, { k: 'node', t: '執行環境', next: '2027-04' }], say = upkeep => decide({ market: m, rows: [], sent: { day: '2026-12-31', on: [] }, todo, upkeep }).out.map(x => x.text).filter(t => /不會自動更新/.test(t)).join(), rep = (a, b, asOf = m.asOf) => ({ asOf, rows: [{ k: 'laws', state: a }, { k: 'node', state: b }] });
  for (const u of [undefined, null, {}, rep('正常', '正常', '2026-12-31'), rep('這次查不到', '這次查不到')]) { assert.match(say(u), /稅率/); assert.doesNotMatch(say(u), /執行環境/); } assert.equal(say(rep('正常', '正常')), ''); assert.match(say(rep('正常', '要看')), /執行環境/); assert.doesNotMatch(say(rep('正常', '要看')), /稅率/);
});
test('大盤：已經公布的休市日，就算不在交易日曆的範圍裡，也不能多一根 K 棒', () => {
  const a = Array.from({ length: 1600 }, (_, i) => new Date(Date.UTC(2020, 0, 1) + i * 864e5).toISOString().slice(0, 10)).map(d => [d, 10, 11, 9, 10, 0]), at = new Date(Date.parse(a.at(-1)[0]) + 864e5).toISOString().slice(0, 10), extra = [...a, [at, 10, 10, 10, 10, 0]], tape = h => indexTape({ taiex: a, calendar: [], holidays: h }, { TWII: extra }).last; assert.equal(tape([]), at); assert.equal(tape([[at, '颱風', 1, '']]), a.at(-1)[0]); assert.equal(tape([[at, '開始交易日', 0, '']]), at, '有開盤的紀念日要留著');
});
test('來源失敗的原因：分得出被拒絕、逾時和格式不對，不會把網址或金鑰寫進公開的紀錄', () => {
  assert.equal(whyOf(Error('HTTP 403')), 'HTTP 403'); assert.equal(whyOf(Error('被網站暫時拒絕（HTTP 302）')), 'HTTP 302'); assert.equal(whyOf(Object.assign(Error('The operation was aborted due to timeout'), { name: 'TimeoutError' })), '太久沒回應'); assert.equal(whyOf(Object.assign(Error('fetch failed'), { cause: { code: 'ENOTFOUND' } })), '連不上'); assert.equal(whyOf(Error('資料檢查未通過')), '內容沒通過檢查');
  assert.equal(whyOf(Error('https://x.invalid/?token=abc 讀不懂')), '格式不符'); assert.equal(whyOf(null), '格式不符');
});
test('美國證管會的聯絡信箱：有設才附，格式不對或沒設就用專案網址，不會帶進別的字', () => {
  const ua = v => secHeaders(v)['User-Agent']; assert.equal(ua('dd@example.com'), 'DDstock public filings dd@example.com'); for (const v of ['', undefined, 'abc', 'a@example.com\nX: 1', 'a b@example.com']) assert.match(ua(v), /\(\+https:\/\/github\.com\//);
});
