// G24。只用虛構公司、公告和本機資料，不送推播。
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { weekly, run } from '../scripts/upkeep.mjs';
import { decide } from '../scripts/notify.mjs';
import { activeMember, basics, members, profiles, topics, secNames, trading, lawSource, laws, allowLaw, LAW, lifecycle, stories } from '../lib/upkeep.mjs';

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

const calendar = { v22: { lts: '2024-10-29', end: '2027-04-30' }, v23: { end: '2025-06-01' }, v24: { lts: '2025-10-28', end: '2028-04-30' }, v26: { lts: '2026-10-28', end: '2029-04-30' } };
test('7 Node 剛好 120 天還不試，119 天才試下一個仍在支援的長期版，分辨未試、失敗、通過', () => {
  assert.equal(lifecycle('2026-12-31', 22, calendar).state, OK);
  const next = lifecycle('2027-01-01', 22, calendar);
  assert.equal(next.state, LOOK);
  assert.equal(next.next, 24);
  assert.match(next.why, /119 天/);
  assert.match(next.why, /還沒試/);
  assert.match(lifecycle('2027-01-01', 22, calendar, { major: 24, ok: true }).why, /通過/);
  assert.match(lifecycle('2027-01-01', 22, calendar, { major: 24, ok: false }).why, /沒通過/);
  assert.match(lifecycle('2027-01-01', 22, calendar, { major: 26, ok: true }).why, /還沒試/);
  assert.match(lifecycle('2027-05-01', 22, calendar).why, /已停止/);
  assert.equal(lifecycle(day, 22, null).state, MISS);
  assert.equal(lifecycle(day, 22, { v22: { end: '2027-02-30' } }).state, MISS);
});
test('8 歷史大跌要有故事，缺資料與跌幅為零分開處理', () => {
  const event = { id: 'd261102', top: ['2026-11-02', 100], fall: -24.3 };
  assert.equal(stories([event], { d261102: { one: '經過', why: '原因' } }).state, OK);
  const missing = stories([event], {});
  assert.equal(missing.state, LOOK);
  assert.match(missing.items[0], /2026-11-02.*-24.3%/);
  assert.equal(stories(null, {}).state, MISS);
  assert.equal(stories([event], null).state, MISS);
  assert.equal(stories([{ ...event, fall: null }], {}).state, MISS);
});

const week = 7 * 86400000, start = Date.parse('2027-01-01T00:00:00Z');
test('每週讀一次官方資料，先存嘗試日期再連線。無網路和不允許讀的網站都不能報正常', async () => {
  const events = [], request = async url => {
    events.push(url);
    if (url.endsWith('robots.txt')) return allow;
    if (url.endsWith('schedule.json')) return JSON.stringify(calendar);
    if (url.includes('sec.gov')) return '{}';
    const source = LAW.find(x => url.endsWith(x.id));
    return lawPage(source.name, source.articles);
  };
  const config = { now: start, major: 22, request, save: async () => { events.push('存'); }, wait: async () => {}, trial: async major => ({ major, ok: true }) };
  const a = await weekly(config);
  assert.equal(events[0], '存');
  assert.equal(a.trial.major, 24);
  assert.equal(a.laws.filter(Boolean).length, 3);
  assert.ok(events.indexOf('https://law.moj.gov.tw/robots.txt') < events.findIndex(u => u.includes('/LawClass/')));
  const count = events.length;
  assert.deepEqual(await weekly({ ...config, previous: a, now: start + week - 1 }), a);
  assert.equal(events.length, count);
  let attempts = 0;
  const b = await weekly({ ...config, previous: a, now: start + week, request: async () => { attempts++; throw new Error('離線'); } });
  assert.ok(attempts > 0);
  assert.equal(lifecycle(day, 22, b.calendar).state, MISS);
  assert.equal(laws(b.laws, a.laws).state, MISS);
  const calls = attempts;
  await weekly({ ...config, previous: b, now: start + week + 1, request: async () => { attempts++; } });
  assert.equal(attempts, calls);
  let banned = 0;
  await weekly({ ...config, request: async url => { if (url.includes('/LawClass/')) banned++; return 'User-agent: *\nDisallow: /'; } });
  assert.equal(banned, 0);
  await weekly({ ...config, offline: true, request: async () => { attempts++; } });
  assert.equal(attempts, calls);
});
test('八項皆有狀態和依據。示意檔跑兩次會比對上次全名，不聯網，不改任何原檔', async () => {
  const root = mkdtempSync(join(tmpdir(), 'dd-upkeep-')), cache = join(root, 'cache'), put = (k, obj) => writeFileSync(join(root, k + '.json'), JSON.stringify(obj));
  let calls = 0;
  const runDemo = () => run({ dir: root, cache, now: Date.parse(day), request: async () => { calls++; throw new Error('不能連網'); } });
  try {
    mkdirSync(join(root, 's'));
    put('market', { demo: true, asOf: day, lastDays: [day] });
    put('stocks', { asOf: day, cols: ['id', 'name', 'ind', 'c', 'pv', 'amt', 'cap'], rows: [['1101', '示意公司', '食品', 60, 60, 10, 220]] });
    put('us', { rows: us });
    put('s/1101', { who: ['舊的示意全名'], rev: monthly(180) });
    put('trap', { rows: [] }); put('news', { co: [[day, '', '1101', '示例']] });
    put('macro', { drops: [{ id: 'd261203', top: ['2026-12-03'], fall: -27.3 }] });
    const before = readFileSync(join(root, 'stocks.json'), 'utf8');
    const first = await runDemo();
    assert.equal(first.rows.length, 8);
    assert.ok(first.rows.every(x => [OK, LOOK, MISS].includes(x.state) && x.why));
    assert.equal(first.rows.find(x => x.k === 'node').state, MISS);
    put('s/1101', { who: ['新的示意全名'], rev: monthly(180) });
    const second = await runDemo();
    assert.ok(second.rows.find(x => x.k === 'profiles').items.join('').includes('全名'));
    assert.deepEqual(JSON.parse(readFileSync(join(root, 'upkeep.json'), 'utf8')), second);
    assert.equal(readFileSync(join(root, 'stocks.json'), 'utf8'), before);
    assert.equal(calls, 0);
    put('market', { asOf: day });
    const offline = await run({ dir: root, cache, now: Date.parse(day), offline: true });
    assert.equal(offline.rows.length, 8);
    assert.equal(offline.rows.find(x => x.k === 'laws').state, MISS);
    assert.equal(offline.rows.find(x => x.k === 'basics').state, MISS);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
test('月初推播列「要看」和到期卻查不到的，正常和同月第二次不打擾', () => {
  const todo = [{ k: 'basics', t: '新公司', next: '2027-02' }, { k: 'stories', t: '大跌', next: '2027-01' }, { k: 'laws', t: '法規', next: '2027-01' }];
  const upkeep = { asOf: '2027-01-04', rows: [{ k: 'basics', state: LOOK }, { k: 'stories', state: OK }, { k: 'laws', state: MISS }] };
  const check = prior => decide({ market: { asOf: upkeep.asOf, signals: [], index: { close: 17800, chg: 0 }, light: { level: 2, score: 60, since: 2, name: '示意燈', max: 50 } }, rows: [], sent: { day: prior, on: [] }, todo, upkeep });
  const text = check('2026-12-30').out.map(x => x.text).join('\n');
  assert.match(text, /新公司/); assert.match(text, /法規/, '到期又查不到，不能當成正常'); assert.doesNotMatch(text, /大跌/);
  assert.ok(!check('2027-01-03').out.some(x => x.text.includes('新公司')));
});

test('首週斷線、次週取得基準、第三週才能比較。比對結果和公司異動保留到人工核對', async () => {
  const root = mkdtempSync(join(tmpdir(), 'dd-upkeep-history-')), cache = join(root, 'cache');
  const put = (k, v) => writeFileSync(join(root, k + '.json'), JSON.stringify(v));
  const dt = Date.parse('2026-11-01T00:00:00Z');
  let name = '舊的示意全名', changed = false;
  const request = async url => {
    if (url.endsWith('robots.txt')) return allow;
    if (url.endsWith('schedule.json')) return JSON.stringify(calendar);
    if (url.includes('sec.gov')) return '{}';
    const spec = LAW.find(x => url.endsWith(x.id));
    const html = lawPage(spec.name, spec.articles);
    return changed && spec.id === 'G0340078' ? html.replace('示意內容', '已調整條文') : html;
  };
  const runWeek = async (i, offline = false) => {
    put('cache/listed', { data: [{ id: '1101', name: '示意公司', full: name, industry: '食品' }] });
    const answer = await run({ dir: root, cache, now: dt + i * week, request: offline ? async () => { throw new Error('沒有連線'); } : request, wait: async () => {} });
    return Object.fromEntries(answer.rows.map(x => [x.k, x]));
  };
  try {
    mkdirSync(cache); mkdirSync(join(root, 's')); put('market', { asOf: day });
    put('stocks', { asOf: day, cols: ['id', 'name', 'ind', 'c', 'pv', 'amt', 'cap'], rows: [['1101', '示意公司', '食品', 60, 60, 10, 220]] });
    put('s/1101', { rev: monthly(180) }); put('trap', { rows: [] });
    assert.equal((await runWeek(0, true)).laws.state, MISS);
    assert.equal((await runWeek(1)).laws.state, MISS);
    assert.equal((await runWeek(1)).laws.state, MISS, '同一份來源不能拿來跟自己比較');
    assert.equal((await runWeek(2)).laws.state, OK);
    name = '新的示意全名'; changed = true;
    const now = await runWeek(3);
    assert.equal(now.laws.state, LOOK);
    assert.equal(now.profiles.state, LOOK);
    const again = await runWeek(3);
    assert.equal(again.laws.state, LOOK);
    assert.equal(again.profiles.state, LOOK);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('4 中文題材不能因斷詞漏掉矽光子或氫能，也不要把公告套語列成題材', () => {
  const rows = ['本公司投入矽光子及氫能研發', '宣布推出矽光子、氫能', '公告取得矽光子訂單，布局氫能'].map((title, i) => [day, '12:30', String(9001 + i), title]);
  const hits = topics(day, rows, ['機器人']).items.join(' ');
  assert.match(hits, /矽光子，3 家/);
  assert.match(hits, /氫能，3 家/);
  assert.doesNotMatch(hits, /光子，3 家.*光子，3 家/);
  assert.equal(topics(day, rows, ['矽光子', '氫能']).state, OK);
  const admin = rows.map(([d, t, id]) => [d, t, id, '公告本公司董事會決議通過盈餘分派案']);
  assert.equal(topics(day, admin, ['機器人']).state, OK);
});

test('當天來源失敗不可把舊快取算成正常，未連線也不能宣稱已核對年度法規', async () => {
  const root = mkdtempSync(join(tmpdir(), 'dd-upkeep-old-')), cache = join(root, 'cache');
  const put = (k, value) => writeFileSync(join(root, k + '.json'), JSON.stringify(value));
  try {
    mkdirSync(cache);
    put('market', { asOf: day, failures: ['listed', 'quotes', 'traps', 'revenue', 'bulletin2'].map(name => ({ name, stale: day })) });
    put('stocks', { asOf: day, cols: ['id', 'name', 'ind', 'c', 'pv', 'amt', 'cap'], rows: [['1101', '示意公司', '食品', 60, 60, 10, 220]] });
    put('cache/listed', { data: [{ id: '1101', name: '示意公司', industry: '食品' }] });
    put('cache/quotes', { data: { 1101: { date: day, c: 60, v: 500 } } });
    put('cache/newsAll', { co: [[day, '', '1101', '公告本公司例行事項']] });
    const answer = await run({ dir: root, cache, now: start, offline: true });
    for (const key of ['basics', 'ticks', 'topics', 'profiles', 'laws']) assert.equal(answer.rows.find(x => x.k === key).state, MISS, key);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('既有流程只加一次維護，排在算好資料與驗證之間，有超時保護且不影響發布', () => {
  const y = readFileSync(new URL('../.github/workflows/update.yml', import.meta.url), 'utf8');
  assert.equal(y.match(/npm run upkeep/g).length, 1);
  const i = y.indexOf('npm run data'), j = y.indexOf('npm run upkeep'), k = y.indexOf('npm run verify');
  assert.ok(i < j && j < k);
  const step = y.slice(y.lastIndexOf('      - name:', j), k);
  assert.match(step, /continue-on-error: true/);
  assert.match(step, /timeout\b.*\b2[0-8]s npm run upkeep/);
  assert.doesNotMatch(step, /secrets\.|permissions:|git push/);
});

test('同週法規快取格式壞了仍輸出八項，不把空清單當成完成核對，也不重抓', async () => {
  const root = mkdtempSync(join(tmpdir(), 'dd-upkeep-bad-week-')), cache = join(root, 'cache');
  const valid = LAW.map(r => lawSource(lawPage(r.name, r.articles), r));
  const file = join(cache, 'upkeep.json');
  let calls = 0;
  try {
    mkdirSync(cache);
    writeFileSync(join(root, 'market.json'), JSON.stringify({ asOf: day }));
    const node = { ['v' + process.versions.node.split('.')[0]]: { end: '2028-04-30' } };
    for (const malformed of [{}, '改欄名', [], [true], valid.map(r => ({ ...r, content: {} })), valid.map(r => ({ ...r, date: '2026-02-30' }))]) {
      writeFileSync(file, JSON.stringify({ week: { at: start, calendar: node, laws: malformed, sec: [] }, latest: valid }));
      for (const offline of [true, false]) {
        const answer = await run({ dir: root, cache, now: start + 1, offline, request: async () => { calls++; throw Error('同週不能重試'); } });
        assert.equal(answer.rows.length, 8);
        assert.equal(answer.rows.find(x => x.k === 'laws').state, MISS);
        assert.equal(answer.rows.find(x => x.k === 'node').state, OK);
        assert.deepEqual(answer.sources.laws.map(r => r.date), [null, null, null]);
        assert.equal(JSON.parse(readFileSync(file)).week.at, start);
      }
    }
    assert.equal(calls, 0);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('舊比對資料或週快取個別欄位損壞，不讓其他來源整批消失或誤報變動', async () => {
  const root = mkdtempSync(join(tmpdir(), 'dd-upkeep-bad-ref-')), cache = join(root, 'cache');
  const put = (k, v) => writeFileSync(join(root, k + '.json'), JSON.stringify(v));
  const now = Date.parse(day), rules = LAW.map(r => lawSource(lawPage(r.name, r.articles), r));
  try {
    mkdirSync(cache);
    put('market', { asOf: day });
    put('stocks', { asOf: day, cols: ['id', 'name', 'ind', 'c', 'pv', 'amt', 'cap'], rows: [['1101', '示意公司', '食品', 60, 60, 10, 220]] });
    put('cache/listed', { data: [{ id: '1101', name: '示意公司', full: '示意公司全名', industry: '食品' }] });
    put('us', { rows: [] });
    const corrupt = rules.map(r => ({ name: r.name, content: {} }));
    put('cache/upkeep', { week: { at: now, calendar: [], laws: rules, sec: {}, trial: '未核對' }, latest: corrupt, seen: null, sec: null, aliases: null });
    const answer = await run({ dir: root, cache, now, offline: true });
    assert.equal(answer.rows.length, 8);
    assert.equal(answer.rows.find(x => x.k === 'node').state, MISS);
    assert.equal(answer.rows.find(x => x.k === 'laws').state, MISS);
    assert.equal(answer.rows.find(x => x.k === 'basics').state, OK);
    assert.match(answer.rows.find(x => x.k === 'members').why, /這次查不到美國官方名單/);
    assert.deepEqual(answer.sources.laws.map(r => r.date), rules.map(r => r.date));
    put('cache/upkeep', { week: { at: now, laws: [rules[0], {}, rules[2]] }, latest: rules, seen: { 1101: { full: {}, industry: '食品' } } });
    const partial = await run({ dir: root, cache, now, offline: true });
    assert.equal(partial.rows.length, 8);
    assert.equal(partial.rows.find(x => x.k === 'profiles').state, MISS);
    assert.equal(partial.rows.find(x => x.k === 'laws').state, MISS);
    assert.deepEqual(partial.sources.laws.map(r => r.date), [rules[0].date, null, rules[2].date]);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
