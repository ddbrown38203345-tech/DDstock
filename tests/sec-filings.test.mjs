// G28 本機驗收。沒有連到 SEC，真實公司不用負面示例。
import assert from 'node:assert/strict';
import test from 'node:test';
import { parseTickers, parseFilings, collectFilings, exampleFilings } from '../lib/sec-filings.mjs';
import { health, filingText, filingLink } from '../web/core/health.js';
import { MADE } from '../lib/demo.mjs';

const day = '2026-12-27', cik = '0000987654', accn = '0000987654-26-000001';
const row = (form, items = '', date = '2026-10-08', n = 1) => [form, items, date, accn.slice(0, -6) + String(n).padStart(6, '0')];
const columns = rows => Object.fromEntries(['form', 'items', 'filingDate', 'accessionNumber'].map((key, k) => [key, rows.map(r => r[k])]));
const report = (...rows) => ({ cik, filings: { recent: columns(rows), files: [] } });
const valid = report(row('8-K', '5.02,9.01'));
const tickers = { 0: { ticker: 'FAKE', cik_str: +cik }, 1: { ticker: 'TEST.X', cik_str: 12345 } };
const outcome = (...rows) => parseFilings(report(...rows), cik, day);
const portfolio = sec => health({ rows: [{ id: 'FAKE', name: '示意公司', value: 3000, price: 50, cost: 40, stop: 42, us: true, row: { sec } }], capital: 20000 }).list.find(o => o.k === 'sec');

test('用官方代號對照，補齊十位 CIK，點與連字號相容，不能誤配或猜編號', () => {
  const m = parseTickers(tickers);
  assert.equal(m.FAKE, cik); assert.equal(m['TEST-X'], '0000012345'); assert.equal(m.UNKNOWN, undefined);
  assert.equal(parseTickers({ ...tickers, 2: { ticker: 'FAKE', cik_str: 72 }, 3: tickers[0] }).FAKE, undefined);
  for (const x of [{}, null, { 0: { ticker: 'FAKE', cik_str: -2 } }, { 0: { ticker: 'FAKE', cik_str: '123abc' } }]) assert.throws(() => parseTickers(x));
});

for (const [form, item, label, adverse] of [
  ['8-K', '4.02', /財報.*(相信|採信|依據)/, true],
  ['8-K', '3.01', /下市/, true],
  ['8-K', '1.03', /破產或被接管/, true],
  ['8-K', '4.01', /會計師/, false],
  ['NT 10-K', '', /年報.*(延|遲)/, true],
  ['NT 10-Q', '', /季報.*(延|遲)/, true],
]) test(form + ' ' + item + ' 對照個股、持股健檢、官方連結與申報日', () => {
  const sec = outcome(row(form, item)), r = sec.rows[0];
  assert.equal(sec.rows.length, 1); assert.equal(r.date, '2026-10-08');
  assert.match(filingText(r), label);
  assert.equal(filingLink(sec, r), 'https://www.sec.gov/Archives/edgar/data/987654/000098765426000001/0000987654-26-000001-index.html');
  const check = portfolio(sec);
  assert.equal(check.ok, adverse ? null : true);
  assert.equal(check.attention, adverse); assert.equal(check.lv, adverse ? 'warning' : null);
  assert.match(check.why, label); assert.match(check.why, /2026-10-08/);
  assert.equal(check.links[0].url, filingLink(sec, r));
  assert.doesNotMatch(check.why + check.todo, /該賣|賣出|加碼/);
});

test('健檢直接連到 SEC 申報，日期與公司代號可見，同一份申報只列一次', async () => {
  await import('./dom.mjs');
  const { secLinks } = await import('../web/views/hold.js');
  const sec = outcome(row('8-K', '4.02, 3.01'), row('8-K', '4.01', '2026-08-06', 2));
  const html = secLinks(portfolio(sec));
  assert.equal(html.match(/<a /g)?.length, 2);
  for (const r of sec.rows) {
    assert.ok(html.includes('href="' + filingLink(sec, r) + '"'));
    assert.ok(html.includes(r.date));
  }
  assert.match(html, /FAKE/); assert.match(html, /SEC 原文/);
  assert.equal(html.match(/target="_blank" rel="noopener" referrerpolicy="no-referrer"/g)?.length, 2);
  assert.equal(secLinks(portfolio({ ...sec, unavailable: true })), html);
});

test('健檢同時有最新及前次的公司，逐筆標註沿用，只連到原來的那份申報', async () => {
  await import('./dom.mjs');
  const { secLinks } = await import('../web/views/hold.js');
  const fresh = outcome(row('8-K', '4.02')), old = { ...outcome(row('8-K', '3.01', '2026-10-04', 2)), unavailable: true, asOf: '2026-12-19' };
  const a = portfolio(fresh), b = portfolio(old);
  const links = [...a.links, { ...b.links[0], id: 'OTHER' }];
  const html = secLinks({ ...a, links }, { FAKE: { sec: fresh }, OTHER: { sec: old } });
  const [first, second] = html.split('</a>');
  assert.doesNotMatch(first, /上次|沿用/);
  assert.match(second, /OTHER/); assert.match(second, /2026-10-04/); assert.match(second, /上次查到 2026-12-19/);
  assert.ok(second.includes('href="' + b.links[0].url + '"'));
});

test('健檢缺申報或其他項目不產生連結，只能連 SEC 官方申報索引', async () => {
  await import('./dom.mjs');
  const { secLinks } = await import('../web/views/hold.js');
  assert.equal(secLinks(portfolio({ unavailable: true })), '');
  assert.equal(secLinks(portfolio(outcome(row('10-K')))), '');
  assert.equal(secLinks(undefined), '');
  const record = portfolio(outcome(row('8-K', '4.01'))), item = record.links[0];
  assert.equal(secLinks({ ...record, k: 'other' }), '');
  assert.equal(secLinks({ ...record, links: [{ ...item, url: item.url.replace('sec.gov', 'sec.gov.invalid') }] }), '');
  assert.doesNotMatch(secLinks({ ...record, links: [{ ...item, id: '<b>EX</b>' }] }), /<b>EX/);
});

test('剛好滿一年、閏年、修正案、多個項次與重複申報，不看事件日，不把相似數字當成目標', () => {
  const r = report(row('8-K', '4.02, 3.01,4.02', '2025-12-27'), row('8-K', '4.02, 3.01', '2025-12-27'),
    row('8-K', '1.03', '2025-12-26', 2), row('8-K/A', '4.01,9.01', '2026-12-27', 3),
    row('10-Q', '4.02', '2026-12-27', 4), row('8-K', '14.02,3.010,4.12', '2026-12-27', 5));
  r.filings.recent.reportDate = Array(6).fill('2025-11-30');
  const s = parseFilings(r, cik, day); assert.equal(s.rows.length, 3);
  assert.equal(s.rows[0].form, '8-K/A'); assert.equal(s.rows[0].date, day);
  assert.deepEqual(s.rows.slice(1).map(x => x.item).sort(), ['3.01', '4.02']);
  assert.equal(portfolio(s).ok, null); assert.equal(portfolio(s).attention, true);
  assert.equal(portfolio(s).lv, 'warning');
  const leap = parseFilings(report(row('NT 10-Q', '', '2023-02-28'), row('NT 10-K', '', '2023-03-01', 2)), cik, '2024-02-29');
  assert.deepEqual(leap.rows.map(x => x.date), ['2023-03-01']);
});

test('資料缺欄、截斷、對錯公司、格式異常與超前日期不得誤報平安', () => {
  for (const x of [{}, null, { ...valid, cik: 12345 }, report(), report(row('8-K', '4.02', '2026-02-30')), report(row('8-K', '1.03', '2026-12-28')), report(['8-K', '1.03', day, '../x'])]) {
    assert.throws(() => parseFilings(x, cik, day));
  }
  const partial = structuredClone(valid); partial.filings.recent.items = [];
  assert.throws(() => parseFilings(partial, cik, day));
  assert.equal(filingLink({ cik: '8/../a' }, { accn }), '');
  assert.equal(filingLink({ cik }, { accn: 'javascript:0' }), '');
  const no = parseFilings(valid, cik, day);
  assert.deepEqual(no.rows, []); assert.equal(portfolio(no).ok, true); assert.match(portfolio(no).why, /最近一年沒有這幾種申報/);
  assert.equal(portfolio({ unavailable: true }).ok, null);
  assert.match(portfolio({ unavailable: true }).why, /這次查不到/);
  assert.equal(portfolio(undefined), undefined);
});

const make = () => {
  const entries = new Map(), calls = [];
  const run = (options = {}) => collectFilings({
    ids: ['FAKE', 'UNKNOWN'], today: day, read: async k => structuredClone(entries.get(k)), write: async (k, v) => entries.set(k, structuredClone(v)),
    json: async (url, opt) => { calls.push(url); assert.equal(opt.tries, 1); assert.match(opt.headers['User-Agent'], /DDstock.*github\.com/);
      return url.endsWith('company_tickers.json') ? tickers : report(row('8-K', '3.01')); },
    ...options,
  });
  return { run, calls, entries };
};

test('清單和每個 CIK 在同一天不重抓，無對照留白，沒有網路時保留舊結果和日期', async () => {
  const c = make(), s = await c.run();
  assert.equal(s.UNKNOWN, undefined); assert.equal(s.FAKE.rows.length, 1);
  assert.deepEqual(c.calls, ['https://www.sec.gov/files/company_tickers.json', 'https://data.sec.gov/submissions/CIK0000987654.json']);
  assert.deepEqual(await c.run(), s); assert.equal(c.calls.length, 2);
  const stale = await c.run({ today: '2026-12-28', json: async () => { throw Error('暫停'); } });
  assert.equal(stale.FAKE.asOf, day); assert.equal(stale.FAKE.unavailable, true);
  assert.equal(stale.FAKE.rows.length, 1); assert.match(portfolio(stale.FAKE).why, /這次查不到/);
  const expired = await c.run({ today: '2028-03-01', offline: true });
  assert.equal(expired.FAKE.rows.length, 0); assert.equal(portfolio(expired.FAKE).ok, null);
  assert.equal(c.calls.length, 2);
});

test('第一天連不到，明列查不到，離線、限流及損壞都不會中斷其他行情', async () => {
  const c = make(); const empty = await c.run({ offline: true });
  assert.equal(empty.FAKE.unavailable, true); assert.deepEqual(c.calls, []);
  const limited = await c.run({ ids: ['FAKE', 'TEST-X'], json: async url => {
    if (url.endsWith('company_tickers.json')) return tickers;
    c.calls.push(url); throw Error('HTTP 429');
  } });
  assert.equal(limited.FAKE.unavailable, true); assert.equal(limited['TEST-X'].unavailable, true);
  assert.equal(c.calls.length, 1);
  const bad = await make().run({ json: async () => null, read: async () => { throw Error('讀不到'); }, write: async () => { throw Error('唯讀'); } });
  assert.equal(bad.FAKE.unavailable, true);
});

test('最近欄位不足一年時納入該期間的官方分冊，分冊不完整要標記查不到', async () => {
  const split = structuredClone(valid);
  const name = 'CIK0000987654-submissions-001.json';
  split.filings.files.push({ name, filingTo: '2026-08-01' });
  const urls = [], load = async url => {
    if (url.endsWith('company_tickers.json')) return tickers;
    urls.push(url); return url.endsWith(name) ? columns([row('NT 10-Q', '', '2026-07-22', 3)]) : split;
  };
  const r = await make().run({ json: load });
  assert.equal(r.FAKE.rows[0].form, 'NT 10-Q'); assert.equal(urls.at(-1), 'https://data.sec.gov/submissions/' + name);
  split.filings.files[0].name = 'https://other.invalid/x.json';
  assert.equal((await make().run({ json: load })).FAKE.unavailable, true);
});

test('示範警訊只能屬於五家虛構公司，沒有虛構官方連結', () => {
  const fake = exampleFilings(day);
  assert.deepEqual(Object.keys(fake).sort(), MADE.map(r => r.id).sort());
  for (const { id } of MADE) { assert.ok(fake[id].demo); assert.equal(filingLink(fake[id], fake[id].rows[0]), ''); }
});

test('SEC 拒絕或限流後，同日重算也不會改抓下一家公司，次日才再試', async () => {
  for (const status of [403, 429]) {
    const c = make(), ids = ['FAKE', 'TEST-X']; let count = 0;
    const json = async url => {
      if (url.endsWith('company_tickers.json')) return tickers;
      count++; throw Error('HTTP ' + status);
    };
    for (let i = 0; i < 3; i++) await c.run({ ids, json });
    assert.equal(count, 1);
    await c.run({ ids, today: '2026-12-28', json });
    assert.equal(count, 2);
  }
});

test('官方清單本身有效但一檔也對不到時留白，舊快取損壞不能當成沒申報', async () => {
  const c = make();
  const blank = await c.run({ ids: ['UNKNOWN'] });
  assert.deepEqual(blank, {});
  const h = make(); await h.run();
  const cache = h.entries.get('sec-filings');
  cache.companies[cik].value.rows[0].accn = [accn];
  const doc = await h.run({ offline: true });
  assert.equal(doc.FAKE.unavailable, true);
  assert.equal(doc.FAKE.rows, undefined);
});

test('沒有美國營收表也會列申報日、項次與 SEC 原文，缺資料、無命中、過期三種要分開', async () => {
  globalThis.document = { querySelector: () => null };
  const { statementNotes } = await import('../web/views/economy-open.js');
  delete globalThis.document;
  const card = sec => statementNotes({ us: true, id: 'FAKE', sec });
  const s = outcome(row('8-K', '3.01'), row('NT 10-K', '', '2026-10-09', 2));
  assert.equal(card(undefined), '');
  assert.equal(statementNotes({ us: false, sec: s }), '');
  assert.match(card(s), /美股重要申報/);
  assert.match(card(s), /3\.01/); assert.match(card(s), /年報/);
  assert.match(card(s), /2026-10-08/);
  assert.ok(card(s).includes('href="' + filingLink(s, s.rows[0]) + '"'));
  assert.match(card(s), /referrerpolicy="no-referrer"/);
  assert.match(card(outcome(row('8-K', '8.01'))), /最近一年沒有這幾種申報/);
  for (const d of [{ unavailable: true }, { unavailable: true, asOf: day, rows: [] }, { ...s, unavailable: true }]) {
    assert.match(card(d), /這次查不到/); assert.doesNotMatch(card(d), /最近一年沒有這幾種申報/);
    if (d.asOf) assert.ok(card(d).includes(d.asOf));
  }
  const fake = structuredClone(s);
  fake.rows[0].form = '<b>外部內容</b>'; fake.rows[0].accn = '不合法';
  assert.doesNotMatch(card(fake), /<b>外部內容<\/b>|不合法/);
  assert.doesNotMatch(card({ ...s, demo: true }), /href=/);
});

test('單輪時間不足時，下次先查尚未查到的公司，不讓後段永遠缺資料', async () => {
  const c = make(), ids = ['FAKE', 'TEST-X'], found = [];
  let elapsed = 0;
  const json = async url => {
    if (url.endsWith('company_tickers.json')) return tickers;
    const id = /CIK(\d{10})/.exec(url)[1];
    found.push(id); elapsed += 241000;
    return { ...valid, cik: id };
  };
  const opts = { ids, json, clock: () => elapsed };
  const one = await c.run(opts);
  assert.deepEqual(found, [cik]); assert.equal(one['TEST-X'].unavailable, true);
  const two = await c.run({ ...opts, today: '2026-12-28' });
  assert.deepEqual(found, [cik, '0000012345']);
  assert.equal(two.FAKE.unavailable, true); assert.equal(two.FAKE.asOf, day);
  assert.equal(two['TEST-X'].asOf, '2026-12-28');
});

test('不接受以陣列偽裝的公司編號或收件編號，也不把未知格式的申報當成正常', () => {
  assert.throws(() => parseTickers({ 0: { ticker: 'FAKE', cik_str: [123] } }));
  assert.equal(filingLink({ cik: [cik] }, { accn }), '');
  assert.equal(filingLink({ cik }, { accn: [accn] }), '');
  assert.throws(() => outcome(row('8-K ', '1.03')));
  assert.throws(() => outcome(row('nt 10-q')));
});

test('彙整時美股總表和個股頁共用一份核對結果，示意與真實輸出互相隔離', async () => {
  const { compose } = await import('../lib/compose.mjs');
  const { demo } = await import('../lib/demo.mjs');
  const raw = demo('2026-12-24', { days: 320, stocks: 12, tour: true }), id = Object.keys(raw.usBars)[0];
  raw.usBars = { [id]: raw.usBars[id] };
  raw.sec = { [id]: { asOf: '2026-12-24', rows: [] } };
  for (const example of [true, false]) {
    const files = {};
    raw.demo = example;
    const out = compose(raw, (k, v) => { if (k === 's/US_' + id) files.doc = v; });
    const expected = example ? undefined : raw.sec[id];
    assert.equal(out.us.rows.length, 1);
    assert.deepEqual(out.us.rows[0].sec, expected);
    assert.deepEqual(files.doc.sec, expected);
    assert.deepEqual(out.us.examples, example ? exampleFilings('2026-12-24') : undefined);
  }
});

test('公司有重要申報仍要留意，但不能在績效算成持有人違反風控', () => {
  const row = { id: 'FAKE', name: '示意公司', value: 3000, price: 50, cost: 40, stop: 42, us: true, amt: 1, group: '美股', row: { c: 50 } };
  const rules = () => health({ rows: [row], capital: 20000 }).list;
  const failures = () => rules().filter(x => x.ok === false).map(x => x.k);
  assert.deepEqual(failures(), []);
  row.row.sec = outcome(['8-K', '3.01', '2026-10-08', accn]);
  const check = rules().find(x => x.k === 'sec');
  assert.equal(check.lv, 'warning'); assert.match(check.name, /重要申報/); assert.equal(check.links.length, 1);
  assert.deepEqual(failures(), []);
  row.stop = 52;
  assert.ok(failures().includes('hit'));
});

test('美股總覽先列要核對的申報，不由較新的會計師異動蓋過；自選或持有時有提示', async () => {
  globalThis.document = { querySelector: () => null };
  const { special } = await import('../web/views/us.js');
  delete globalThis.document;
  const sec = outcome(row('8-K', '4.01', '2026-11-30'), row('8-K', '4.02', '2026-11-20', 2));
  const card = (s, ids) => special({ rows: [{ id: 'FAKE', name: '示意公司', sec: s }] }, false, new Set(ids));
  const alert = card(sec, ['FAKE']);
  assert.match(alert, /2026-11-20/); assert.match(alert, /不能再採信/);
  assert.match(alert, /有 1 檔待核對/); assert.ok(alert.includes(filingLink(sec, sec.rows[1])));
  assert.doesNotMatch(card(sec, []), /有 1 檔待核對/);
  assert.doesNotMatch(card(outcome(row('8-K', '4.01')), ['FAKE']), /待核對/);
});

test('昨天仍在一年內的申報今天消失或換了項次，不能報沒有，恢復、滿一年後再依新清單', async () => {
  const filing = row('8-K', '4.02', '2026-01-04', 2), simple = row('10-Q'), newest = row('10-Q', '', '2026-12-28', 3);
  for (const missing of [[simple], [newest, simple], [row('8-K', '9.01', '2026-01-04', 2), simple]]) {
    const c = make();
    const read = async (today, rows) => (await c.run({ today, json: async url => url.endsWith('company_tickers.json') ? tickers : report(...rows) })).FAKE;
    const first = await read(day, [filing, simple]);
    const partial = await read('2026-12-28', missing);
    assert.equal(partial.unavailable, true); assert.equal(partial.asOf, day);
    assert.deepEqual(partial.rows, first.rows);
    assert.match(portfolio(partial).why, /這次查不到/); assert.doesNotMatch(portfolio(partial).why, /沒有這幾種申報/);
    assert.deepEqual((await c.run({ today: '2026-12-28', offline: true })).FAKE, partial);
    const back = await read('2026-12-29', [newest, simple, filing]);
    assert.equal(back.unavailable, undefined); assert.equal(back.asOf, '2026-12-29');
    const edge = await read('2027-01-04', [newest, simple]);
    assert.equal(edge.unavailable, true); assert.equal(edge.rows.length, 1);
    const past = await read('2027-01-05', [newest, simple]);
    assert.equal(past.unavailable, undefined); assert.equal(past.rows.length, 0);
  }
});

test('8-K 第 3.01 項也可能只是換交易所，不能從項次推斷收到警告或已下市', () => {
  const n = outcome(row('8-K', '3.01'));
  for (const s of [filingText(n.rows[0]), portfolio(n).why]) {
    assert.match(s, /轉換交易所|更換交易所/);
    assert.match(s, /上市資格|下市/);
    assert.doesNotMatch(s, /收到.*通知|已經下市|即將下市|一定下市/);
  }
});

test('8-K 第 4.02 項可能只限單一期間，也可能已更正，不指稱歷年報表全部失效', () => {
  const s = filingText(outcome(row('8-K', '4.02')).rows[0]);
  assert.match(s, /部分|特定/); assert.match(s, /期間/); assert.match(s, /更正/);
});
