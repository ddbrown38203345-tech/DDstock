// 避雷名單、和自己的過去比、現金流健檢、放空與當沖
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTraps } from '../lib/providers.mjs';
import { recent, kinds, trapWarn, mergeTraps } from '../web/core/trap.js';
import { cautions } from '../web/core/stock.js';
import { hit, widen } from '../web/core/screen.js';
import { health } from '../web/core/health.js';
import { parsePER, parseCash, parseStockpile, parseShorts } from '../web/core/finmind.js';
import { band, restate, prefer, cashCheck, shorts } from '../web/core/value.js';

const T = parseTraps({
  fine: [{ 出表日期: '1151225', 發函日期: '1150504', 股票代號: '6706', 違規事由: '未依規定\r\n公告', 裁處情形: '處徐○○罰鍰新臺幣24萬元' }, { Date: '1151226', 發函日期: '1150701', SecuritiesCompanyCode: '6026', 違規事由: '內控缺失', 裁處情形: '處新臺幣30萬元罰鍰。' }, { 發函日期: '', 股票代號: '9999' }],
  late: [{ 發函日期: '1151215', 股票代號: '6706', 違規事由: '晚公告', '裁罰金額(萬)': '3.0' }, { 發函日期: '1150119', SecuritiesCompanyCode: '8084', 違規事由: '晚公告', 裁罰金額: '10.0' }],
  own: [{ 公司代號: '1516', 經營權異動日期: '1150629', 經營權異動說明: '董事過半變動' }, { 公司代號: '', 經營權異動日期: '', 經營權異動說明: '' }],
  biz: [{ 年度: '115', 季別: '3', SecuritiesCompanyCode: '1593', 營業範圍重大變更說明: '●處分廠房\n●新增業務\n' }],
  dir: [{ 出表日期: '1150819', 連續不足達3個月: '2515', '107/10-12連續不足達4個月': '', 連續不足逾1年以上: '1435 3490' }],
  need: [{ 出表日期: '1150819', 公司代號: '1435', 全體董事應持有股數: '8386804', 全體董事不足股數: '8298804', 全體監察人應持有股數: '0', 全體監察人不足股數: '' }, { Date: '1150819', SecuritiesCompanyCode: '3490', 全體董事不包含獨立董事應持有股數: '4400515', 全體董事不包含獨立董事不足股數: '533070', 全體監察人不足股數: '' }],
});
test('避雷名單：上市和上櫃的欄名都認得，換行不會把字切斷，空白列不算', () => {
  assert.deepEqual(Object.keys(T).sort(), ['1435', '1516', '1593', '3490', '6026', '6706', '8084']); assert.deepEqual(T['6706'], [{ k: 'fine', d: '2026-05-04', t: '處徐○○罰鍰新臺幣24萬元。未依規定公告' }, { k: 'late', d: '2026-12-15', t: '違約金 3 萬元。晚公告' }]); assert.equal(T['6026'][0].t, '處新臺幣30萬元罰鍰。內控缺失');
  assert.deepEqual(T['1593'], [{ k: 'biz', d: '2026-09-30', t: '處分廠房；新增業務' }]); assert.deepEqual(T['1435'], [{ k: 'dir', d: '2026-08-19', t: '董事照規定要有 8,387 張，還差 8,299 張', n: 13 }]); assert.equal(T['3490'][0].n, 13);
});
test('避雷名單：只留最近一年，董監持股看最新名單；同一種只講最近一次', () => {
  const l = [{ k: 'fine', d: '2026-05-04', t: '甲' }, { k: 'fine', d: '2026-10-08', t: '乙' }, { k: 'own', d: '2025-12-01', t: '丙' }, { k: 'dir', d: '2025-01-01', t: '丁', n: 7 }, { k: '亂寫', d: '2026-12-01', t: '戊' }]; assert.deepEqual(kinds(l, '2026-12-24'), ['fine', 'dir']); assert.equal(recent(l, '2026-12-24')[0].t, '乙');
  const w = trapWarn(l, '2026-12-24'); assert.equal(w.length, 2); assert.match(w[0][2], /最近一年 2 次。2026\/10\/08：乙。/); assert.equal(w[1][0], 'serious'); assert.match(w[1][1], /連續 7 個月/); assert.match(w[1][2], /官方還沒有更新的/); assert.deepEqual(trapWarn(undefined, '2026-12-24'), []);
  assert.ok(trapWarn([{ k: 'fine', d: '2026-12-01', t: '長'.repeat(300) }], '2026-12-24')[0][2].length < 160);
});
test('避雷名單：官方換年度之後，舊的還留一年；董監持股補足了就拿掉；同一筆不重複', () => {
  const old = { 1101: [{ k: 'fine', d: '2026-03-01', t: '甲' }, { k: 'late', d: '2025-01-01', t: '太舊' }, { k: 'dir', d: '2026-08-19', t: '不足' }], 1102: [{ k: 'dir', d: '2026-08-19', t: '不足' }] }, m = mergeTraps(old, { 1101: [{ k: 'fine', d: '2026-03-01', t: '甲' }, { k: 'own', d: '2027-01-05', t: '換人' }] }, '2027-01-10');
  assert.deepEqual(m, { 1101: [{ k: 'fine', d: '2026-03-01', t: '甲' }, { k: 'own', d: '2027-01-05', t: '換人' }] }); assert.deepEqual(mergeTraps(null, null, '2027-01-10'), {});
});
test('避雷名單接到個股警示、選股條件和持股健檢；ETF 不列', () => {
  const w = cautions({ traps: T['6706'], asOf: '2026-12-24' }); assert.deepEqual(w.map(x => x[1]), ['被金管會裁罰過', '被交易所或櫃買中心罰過違約金']); assert.equal(cautions({ traps: T['6706'], asOf: '2026-12-24', etf: true }).length, 0); assert.equal(hit(widen({ tr: 'fine' }), { f: 'notrap' }), false); assert.equal(hit(widen({ tr: null }), { f: 'notrap' }), true);
  const row = o => ({ id: '6706', name: '惠特', group: 'a', value: 1e5, paid: 1e5, price: 100, cost: 100, stop: 95, pnlPct: 0, ...o }), g = l => health({ rows: l, capital: 1e6 }).list.find(x => x.k === 'trap'); assert.equal(g([row({ tr: 'fine late' })]).ok, false); assert.match(g([row({ tr: 'fine late' })]).why, /惠特：被金管會罰、被罰違約金/); assert.equal(g([row({ tr: '' })]).ok, true);
});

test('FinMind：本益比每週留最後一天，虧損的 0 當成沒有', () => { assert.deepEqual(parsePER([{ date: '2026-12-14', PER: 20, PBR: 3 }, { date: '2026-12-18', PER: 21, PBR: 3.1 }, { date: '2026-12-21', PER: 0, PBR: 3.2 }]), [['2026-12-18', 21, 3.1], ['2026-12-21', null, 3.2]]); });
test('FinMind：現金流是從年初累計，要換成單季；少了前一季就不猜', () => {
  const r = (date, o, x) => [{ date, type: 'CashFlowsFromOperatingActivities', value: o }, { date, type: 'PropertyAndPlantAndEquipment', value: x }]; assert.deepEqual(parseCash([...r('2026-03-31', 10, -4), ...r('2026-06-30', 25, -9), ...r('2026-12-31', 60, -20)]), [[20261, 10, -4], [20262, 15, -5], [20264, null, null]]);
  assert.deepEqual(parseStockpile([{ date: '2026-09-30', type: 'Inventories', value: 5 }, { date: '2026-09-30', type: 'AccountsReceivableNet', value: 7 }, { date: '2026-09-30', type: 'BillsReceivableNet', value: 1 }, { date: '2026-06-30', type: 'TotalAssets', value: 9 }]), [[20262, null, null], [20263, 5, 8]]);
});

const days = (n, end = '2026-12-24') => Array.from({ length: n }, (_, i) => new Date(Date.parse(end) - (n - 1 - i) * 7 * 864e5).toISOString().slice(0, 10));
test('和自己的過去比：現在的倍數排在第幾；資料不到兩年不下結論', () => {
  const D = days(200), bars = D.map(d => [d, 0, 0, 0, 100, 1]), rows = D.map((d, i) => [d, 10 + i / 10, 2]), b = band(rows, bars, 1); assert.equal(b.word, '很貴'); assert.ok(b.rank > 0.98); assert.equal(b.years, 4); assert.ok(Math.abs(b.q[2] - 19.95) < 0.1); assert.ok(Math.abs(b.pts[0][2] - 10) < 1e-9); assert.equal(band(rows.slice(-90), bars, 1), null);
  const loss = band(rows.map((r, i) => i > 150 ? [r[0], null, 2] : r), bars, 1); assert.equal(loss.now, null); assert.equal(loss.word, ''); assert.equal(prefer(loss, b, false), 2, '現在虧損看淨值比'); assert.equal(prefer(b, b, false), 1); assert.equal(prefer(b, b, true), 2, '循環股看淨值比'); assert.equal(prefer(b, null, true), 1); assert.equal(prefer(null, null, false), 0);
});
test('減資後交易所還沒換算每股淨值的那幾個月，照減資比例換算回來；沒有分割的不動', () => {
  const p = [['2022-09-02', 200, 214, 200 / 214], ['2022-09-23', 158, 85.4, 1.85], ['2022-11-04', 139, 85.3, 1.63], ['2022-11-11', 150, 254, 0.59], ['2022-11-18', 150, 255, 0.59]], r = restate(p, [['2022-09-07', 2.5]]); assert.deepEqual(r.map(x => +x[3].toFixed(2)), [0.93, 0.74, 0.65, 0.59, 0.59]); assert.deepEqual(r.map(x => x[4] || 0), [0, 1, 1, 0, 0]); assert.deepEqual(restate(p, []), p); assert.equal(p[1][3], 1.85, '不改到原本的資料');
  assert.deepEqual(restate([['2025-01-03', 100, 10, 10], ['2025-01-10', 101, 10, 10.1]], [['2025-01-08', 0.1]]).map(x => x[3]), [10, 10.1], '交易所已經換算好的不重複換算');
});
const Q8 = [20251, 20252, 20253, 20254, 20261, 20262, 20263], F8 = [20244, ...Q8].map(q => [q, 100, 40, 20, 10, 1]);
test('現金流健檢：現金收得進來、存貨和帳款用天數和去年比', () => {
  const ok = cashCheck({ cash: Q8.map(q => [q, 12, -5]), pile: [[20253, 60, 50], [20263, 62, 52]], fin: F8 }); assert.deepEqual(ok.list.map(x => [x.id, x.ok]), [['cash', true], ['free', true], ['inv', true], ['ar', true]]); assert.deepEqual(ok.ttm, [40, 48, 28]); assert.deepEqual(ok.years, [[2025, 40, 48, 28]]);
  const bad = cashCheck({ cash: Q8.map(q => [q, -2, -5]), pile: [[20253, 60, 50], [20263, 90, 90]], fin: F8 }), by = Object.fromEntries(bad.list.map(x => [x.id, x])); assert.equal(by.cash.name, '帳上有賺，現金卻在流出'); assert.equal(by.free.ok, null, '一年不夠花先不算沒通過'); assert.equal(by.inv.ok, false); assert.match(by.inv.why, /137 天，去年同期 91 天/); assert.equal(by.ar.ok, false);
  const loss = cashCheck({ cash: Q8.map(q => [q, 1, 0]), pile: [], fin: F8.map(r => [r[0], 100, 40, 20, -10, -1]) }); assert.deepEqual(loss.list.map(x => [x.id, x.ok]), [['cash', null], ['free', true]]);
});
test('現金流健檢：說明和表格的小數進位一樣', () => { assert.match(cashCheck({ cash: [20251, 20252, 20253, 20254].map(q => [q, 10, -22.4125]), fin: [] }).list[0].why, /不夠 49\.7 億/); });
test('現金流健檢：缺資料就少講一項，不補；金融業不適用', () => { assert.equal(cashCheck({ cash: [[20263, 5, -1]], fin: F8 }), null); assert.equal(cashCheck({}), null); assert.deepEqual(cashCheck({ cash: Q8.map(q => [q, 12, -5]), fin: [] }).list.map(x => x.id), ['free']); assert.equal(cashCheck({ industry: '金融保險業' }).fin, true); });
test('借券、當沖、外資持股：減資前的張數換算成現在的，當沖比不超過 100%', () => {
  const D = days(30), bars = D.map(d => [d, 0, 0, 0, 50, 2e6]), rows = parseShorts(D.map((d, i) => ({ date: d, SBLShortSalesCurrentDayBalance: i < 10 ? 4e6 : 2e6 })), D.map(d => ({ date: d, Volume: 1e6 })), D.map((d, i) => ({ date: d, ForeignInvestmentSharesRatio: 20 + i })));
  const r = shorts(rows, bars.map((b, i) => i < 10 ? [...b.slice(0, 5), 2e6] : b), [[D[10], 2]], 50); assert.equal(r.L[0][1], 2000); assert.equal(r.sbl.v, 2000); assert.equal(r.sbl.d20, 0); assert.equal(r.sbl.pct, 2); assert.equal(r.sbl.days, 1); assert.equal(r.day.a5, 50); assert.equal(r.fr.v, 49); assert.equal(r.fr.d20, 20); assert.equal(r.fr.d240, null);
  assert.equal(shorts(parseShorts(null, [{ date: D[0], Volume: 9e9 }], undefined), bars, []).day.v, 100); assert.equal(shorts([], bars, []), null);
});
