// G24。只用虛構公司、公告和本機資料，不送推播。
import test from 'node:test';
import assert from 'node:assert/strict';
import { activeMember, basics, members, profiles, topics, secNames } from '../lib/upkeep.mjs';

const day = '2026-12-24', OK = '正常', LOOK = '要看', MISS = '這次查不到';
const listed = [
  { id: '9001', name: '示範甲', full: '示範甲公司', industry: '食品', amt: 12, cap: 360 },
  { id: '9002', name: '示範乙', full: '示範乙公司', industry: '生技', amt: 51, cap: 230 },
];
const one = { 9001: '甲的業務', 9002: '乙的業務' };
test('1 新公司簡介依成交額從高到低，不能把沒有名單當成全部補齊', () => {
  assert.equal(basics(listed, one).state, OK);
  const missing = basics(listed, { 9001: ' ', 9002: '' });
  assert.equal(missing.state, LOOK);
  assert.match(missing.items[0], /9002/); assert.match(missing.items[1], /9001/);
  assert.equal(basics([], one).state, MISS);
  assert.equal(basics(listed, null).state, MISS);
});

const registry = [{ id: '9001', name: '示範甲' }, { id: '9002', name: '示範乙' }];
const us = [{ id: 'EX', name: '示意美股' }], sec = { EX: { cik: 123, name: 'Demo Corp', exchange: 'NYSE' } };
test('2 族群採官方簡稱，有舊報價但已離開正式名單的不再參與。ETF 有獨立名單', () => {
  const meta = Object.fromEntries(listed.map(r => [r.id, r]));
  const quotes = { 9001: {}, 9199: {}, '00999': {} };
  assert.equal(activeMember('9001', meta, quotes, true), true);
  assert.equal(activeMember('9199', meta, quotes, true), false);
  assert.equal(activeMember('00999', meta, quotes, true), true);
  assert.equal(activeMember('9002', meta, quotes, true), false);
  assert.equal(activeMember('9199', {}, quotes, false), true, '來源整批中斷不能當成全數下市');
  const args = { listed, registry, us, observed: us, sec };
  assert.equal(members(args).state, OK);
  const change = members({ ...args, registry: [{ id: '9001', name: '舊名甲' }, { id: '9199', name: '舊名丙' }] });
  assert.equal(change.state, LOOK);
  assert.match(change.items.join(' '), /示範甲/);
  assert.match(change.items.join(' '), /9199/);
  assert.match(change.items.join(' '), /9002/);
  assert.equal(members({ ...args, listed: null }).state, MISS);
  const pool = Array.from({ length: 201 }, (_, i) => ({ id: String(i + 1000), name: '公司' + i, cap: 202 - i }));
  assert.equal(members({ ...args, listed: [...pool].reverse(), registry: pool.slice(0, 200) }).state, OK);
});
test('2 美國官方改名只對同一家公司更新，一次漏列或來源不全不視為下市', () => {
  const filed = { fields: ['cik', 'name', 'ticker', 'exchange'], data: [[123, 'Demo Corp', 'EX', 'NYSE']] };
  assert.deepEqual(secNames(filed, us), sec);
  assert.equal(secNames({ ...filed, data: [] }, us), null);
  const args = { listed, registry, us, observed: us, previous: sec };
  const change = members({ ...args, sec: { EX: { ...sec.EX, name: 'New Corp' } } });
  assert.equal(change.state, LOOK);
  assert.equal(change.aliases.EX, 'New Corp');
  assert.equal(members({ ...args, sec: { EX: { ...sec.EX, cik: 222, name: 'Other Corp' } } }).aliases.EX, undefined);
  assert.equal(members({ ...args, sec: null }).state, MISS);
  assert.equal(members({ ...args, sec: {} }).state, MISS);
  assert.deepEqual(members({ ...args, sec: null }).retired, []);
  assert.deepEqual(members({ ...args, sec: {} }).retired, []);
  assert.deepEqual(members({ ...args, sec: {}, observed: [] }).retired, ['EX']);
});

const monthly = amount => Array.from({ length: 6 }, (_, k) => [[202506 + k, 200], [202606 + k, amount]]).flat();
test('3 舊簡介比對官方全名、產業、經營權、本業和連續半年營收，缺月不能拼接', () => {
  const args = { listed, one, day, reports: { 9001: monthly(230), 9002: monthly(220) }, traps: [] };
  const saved = profiles(args).seen;
  assert.equal(profiles({ ...args, previous: saved }).state, OK);
  const changed = [{ ...listed[0], full: '甲改名', industry: '觀光' }, listed[1]];
  const result = profiles({ ...args, previous: saved, listed: changed, reports: { ...args.reports, 9002: monthly(300) }, traps: [{ id: '9002', l: [{ k: 'own' }, { k: 'biz' }] }] });
  assert.equal(result.state, LOOK);
  for (const reason of ['全名', '產業', '營收', '經營權', '本業']) assert.ok(result.items.join(' ').includes(reason));
  for (const rev of [monthly(100).slice(2), monthly(200).map(([p]) => [p, 0]), monthly(90).map(([p, a]) => [p - 100, a])]) {
    assert.ok(!profiles({ ...args, previous: saved, reports: { ...args.reports, 9002: rev } }).items.join(' ').includes('營收'));
  }
  assert.equal(profiles({ ...args, previous: saved, reports: { ...args.reports, 9002: monthly(100) } }).state, LOOK);
  assert.equal(profiles({ ...args, previous: saved, reports: null, traps: null }).state, MISS);
});
test('4 公告限最近 90 天，同家公司重複出現只算一次，已有的題材不再列出', () => {
  const item = (id, d = day) => [d, '10:00', id, '公告本公司推出 NeoLaser 模組'];
  const same = [item('9001'), item('9002'), item('9001'), item('9003', '2026-09-25'), item('9004', '2026-12-25')];
  assert.equal(topics(day, same, ['模組']).state, OK);
  const hits = same.concat([item('9003', '2026-09-26')]);
  assert.equal(topics(day, hits, ['模組']).state, LOOK);
  assert.match(topics(day, hits, ['模組']).items.join(' '), /NeoLaser.*3 家/i);
  assert.equal(topics(day, hits, ['模組', 'NEOLASER']).state, OK);
  assert.equal(topics(day, null, ['模組']).state, MISS);
});

test('2 重算後改名套用於名單和個股，舊行情還在的下市代號不進族群平均', async () => {
  const { compose } = await import('../lib/compose.mjs');
  const { demo } = await import('../lib/demo.mjs');
  const raw = demo(day, { days: 700, stocks: 12 }), files = {};
  raw.usBars = {};
  const old = raw.list.pop().id, first = raw.list[0].id;
  raw.list[0].name = '示意新名';
  const { stocks, themes } = compose(raw, (k, v) => { files[k] = v; });
  const names = Object.fromEntries(stocks.rows.map(r => [r[stocks.cols.indexOf('id')], r[stocks.cols.indexOf('name')]]));
  assert.equal(names[first], '示意新名');
  assert.equal(files['s/' + first].name, '示意新名');
  assert.ok(themes.themes.length > 0);
  assert.ok(themes.themes.some(t => files['s/T_' + t.id].mem.some(x => x[0] === first)));
  assert.ok(themes.themes.every(t => files['s/T_' + t.id].mem.every(x => x[0] !== old)));
  assert.deepEqual(files['s/' + old].themes, []);
});

import { trading, lawSource, laws, allowLaw } from '../lib/upkeep.mjs';

const trade = (i, overrides = {}) => ({ id: String(3000 + i), date: day, c: 50, previous: 50, v: 1, ...overrides });
test('5 成交價不合升降單位或超過一成，21 家才提醒，同一家公司只算一次', () => {
  const normal = Array.from({ length: 22 }, (_, i) => trade(i, { c: 55 }));
  assert.equal(trading(day, normal).state, OK);
  const off = Array.from({ length: 21 }, (_, i) => trade(i, { c: 50.02, o: 51.02, h: 52.02, l: 49.02 }));
  assert.equal(trading(day, off.slice(0, 20)).state, OK);
  assert.equal(trading(day, [...off.slice(0, 20), off[0]]).state, OK);
  assert.equal(trading(day, off).state, LOOK);
  assert.equal(trading(day, normal.map(r => ({ ...r, h: 55.1 }))).state, LOOK);
  assert.equal(trading(day, normal.map(r => ({ ...r, l: 44.9 }))).state, LOOK);
  for (const key of ['fresh', 'ex', 'split']) assert.equal(trading(day, normal.map(r => ({ ...r, c: 70, [key]: true }))).state, OK);
  assert.equal(trading(day, normal.map(r => ({ ...r, c: 70, etf: true }))).state, OK);
  assert.equal(trading(day, normal.map(r => ({ ...r, v: 0 }))).state, MISS);
  assert.equal(trading(day, normal.map(r => ({ ...r, date: '2026-12-23' }))).state, MISS);
  assert.equal(trading(day, []).state, MISS);
});
const allow = 'User-agent: *\nDisallow: /\nAllow: /LawClass/LawAll.aspx\n';
const lawPage = (name, articles) => '<a id="hlLawName">' + name + '</a><tr id="trLNNDate"><td>民國 115 年 1 月 2 日</td></tr>' +
  articles.map(a => '<div class="row"><a name="' + a + '">條次</a><div class="law-article"><div class="line-0000">示意內容第' + a + '段</div></div></div>').join('');
test('6 只在明確允許時讀法規全文。比對日期和條文，其他網頁內容不會造成誤報', () => {
  assert.ok(allowLaw(allow));
  for (const text of ['', 'User-agent: *\nDisallow: /', 'User-agent: other\nAllow: /LawClass/LawAll.aspx', allow + 'Disallow: /LawClass/LawAll.aspx?pcode=G0340078']) assert.ok(!allowLaw(text));
  const spec = { name: '測試條例', articles: ['2', '2-1'] }, page = lawPage(spec.name, spec.articles);
  const source = lawSource(page, spec);
  assert.equal(source.date, '2026-01-02');
  assert.deepEqual(lawSource(page + '<footer>日期不同</footer>', spec), source);
  assert.equal(lawSource(page.replace('測試條例', '別的法規'), spec), null);
  assert.equal(lawSource(page.replace('name="2-1"', 'name="4"'), spec), null);
  const set = [source, source, source];
  assert.equal(laws(set, set).state, OK);
  assert.equal(laws([source, { ...source, date: '2026-11-01' }, source], set).state, LOOK);
  assert.equal(laws([lawSource(page.replace('示意內容', '示意改過'), spec), source, source], set).state, LOOK);
  assert.equal(laws(null, set).state, MISS);
  assert.equal(laws([null, source, source], set).state, MISS);
  assert.equal(laws(set, null).state, MISS);
  assert.equal(laws(null, set, true).state, LOOK, '禁止讀取且到期時仍須人工確認');
});

test('5 只有正常價位卻沒有比價基準時，不能宣稱兩項都正常', () => {
  assert.equal(trading(day, [trade(0, { previous: null })]).state, MISS);
  assert.ok(!allowLaw(allow + 'Disallow: /LawClass/LawAll.aspx'));
});
