// 提醒與手機推播：判斷、只送一次、紀錄裡不洩漏內容
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { hit, say, now, clean, gap, refit, refitMemo, touched } from '../web/core/alarm.js';
import { parseSpark, quotes } from '../lib/quotes.mjs';
import { merge } from '../web/core/merge.js';
import { ID } from '../web/core/backup.js';
import { decide, marker, parseAlerts, watch } from '../scripts/notify.mjs';
import { saltOf } from '../scripts/lock.mjs';
import { keyOf, ownSalt } from '../web/core/lock.js';
import { box, MAX, pack, readBox, tidy, topicOf, unpack } from '../web/core/push.js';

const r = { id: '2330', name: '台積電', c: 100, chg: -6, vr: 2.5, d20: 1, d60: -2, d240: null }, day = v => /^\d{4}-/.test(v || '');
test('提醒種類：價位、漲跌幅、爆量、跌破均線；沒有資料不算發生', () => { const h = (op, p) => hit({ op, p }, r); assert.deepEqual([h('up', 100), h('up', 101), h('dn', 100), h('dn', 99), h('pd', 5), h('pd', 7), h('pu', 1), h('vol', 2), h('vol', 3), h('ma', 60), h('ma', 20), h('ma', 240)], [true, false, true, false, true, false, false, true, false, true, false, false]); assert.equal(hit({ op: 'constructor', p: 1 }, r), false); assert.equal(hit({ op: 'up', p: 1 }, undefined), false); });
test('提醒的說法', () => { assert.equal(say({ op: 'pd', p: 5 }), '單日跌 5% 以上'); assert.equal(say({ op: 'ma', p: 60 }), '跌破季線'); assert.equal(now({ op: 'ma', p: 60 }, r), '收盤低於季線 2%'); assert.equal(gap({ op: 'up', p: 110 }, r), '還差 10.0%'); });
test('存檔格式檢查', () => { assert.deepEqual(clean({ id: '2330', op: 'ma', p: 60, at: '2026-01-02' }, ID, day), { id: '2330', op: 'ma', p: 60, at: '2026-01-02' }); assert.equal(clean({ id: '2330', op: 'ma', p: 33 }, ID, day), null); assert.equal(clean({ id: '<x>', op: 'up', p: 1 }, ID, day), null); assert.equal(clean({ id: '2330', op: 'toString', p: 1 }, ID, day), null); assert.equal(parseAlerts('{').bad, true); });
const M = (o = {}) => ({ asOf: '2026-12-24', light: { name: '紅燈', level: 0, score: 22, max: 10, since: 44, ...o }, index: { close: 38040.02, chg: 2.06 }, signals: [{ side: 'risk', on: true, name: '跌破季線' }] });
test('同一天只送一次摘要；價位提醒剛發生才送；停損每天提醒', () => {
  const a = { al: [{ id: '2330', op: 'dn', p: 105 }, { id: '2330', op: 'pd', p: 5 }], st: [{ id: '2330', p: 101 }] }, x = decide({ market: M(), rows: [r], ...a }); assert.equal(x.out.length, 3); assert.match(x.out[0].text, /紅燈（22 分）：股票最多放資金的 10%/); assert.match(x.out[1].text, /跌到 105[\s\S]*單日跌 5% 以上/); assert.equal(x.out[2].pri, 5);
  assert.equal(decide({ market: M(), rows: [r], ...a, sent: x.sent }).out.length, 0); const y = decide({ market: { ...M(), asOf: '2026-12-25' }, rows: [r], ...a, sent: x.sent }); assert.equal(y.out.length, 3); assert.doesNotMatch(y.out[1].text, /跌到 105/); assert.match(decide({ market: M({ since: 1 }), rows: [r] }).out[0].text, /燈號改變/);
});
test('報價比大盤晚到：停損和跌幅照那一檔自己的報價日說，同一天的報價只說一次', () => {
  const st = [{ id: '6488', p: 95 }, { id: 'AAPL', p: 95 }], al = [{ id: '6488', op: 'pd', p: 5 }], R = (d, c, chg) => [{ id: '6488', name: '環球晶', c, chg, asOf: d }, { id: 'AAPL', name: '蘋果', c, chg, asOf: d }], go = (o, sent) => decide({ market: M(o), st, al, ...o, sent });
  const a = go({ rows: R('2026-12-23', 100, 0) }, {}); assert.equal(a.out.length, 1, '還沒跌破，只有燈號');
  const b = go({ rows: R('2026-12-24', 94, -6) }, a.sent); assert.equal(b.out.length, 2, '大盤同一天，個股晚到的報價跌破了'); assert.match(b.out[0].text, /單日跌 5% 以上/); assert.match(b.out[1].text, /環球晶[\s\S]*蘋果/);
  assert.equal(go({ rows: R('2026-12-24', 94, -6) }, b.sent).out.length, 0, '同一天再跑一次不重複');
  const c = decide({ market: { ...M(), asOf: '2026-12-25' }, rows: R('2026-12-24', 94, -6), st, al, sent: b.sent }); assert.equal(c.out.length, 1, '大盤換日、個股沒有新報價：不拿舊價再說一次');
  assert.equal(decide({ market: { ...M(), asOf: '2026-12-25' }, rows: R('2026-12-25', 93, -1), st, al, sent: c.sent }).out.length, 1, '新報價還在停損之下，每天提醒'); assert.equal(go({ rows: R('2026-12-24', 94, -6) }, { day: '2026-12-24', on: [] }).out.length, 0, '舊格式的紀錄：今天說過了');
});
test('實際送出：內容到得了，公開紀錄裡看不到股票與主題；沒設定就不送', async () => {
  const got = [], s = createServer((q, a) => { let b = ''; q.on('data', c => b += c).on('end', () => { got.push([q.method, q.url, q.headers['x-title'], b]); a.end('{}'); }); }).listen(0, '127.0.0.1'); await new Promise(f => s.once('listening', f)); const d = mkdtempSync(tmpdir() + '/dd-'); writeFileSync(d + '/market.json', JSON.stringify(M())); writeFileSync(d + '/us.json', '{"rows":[]}'); writeFileSync(d + '/stocks.json', JSON.stringify({ cols: Object.keys(r), rows: [Object.values(r)] }));
  const run = env => new Promise(f => { const p = spawn(process.execPath, ['scripts/notify.mjs'], { env: { ...process.env, OUT_DIR: d, CACHE_DIR: d, NTFY_URL: `http://127.0.0.1:${s.address().port}`, NTFY_TOPIC: '', DD_ALERTS: '', SITE_PASSWORD: '', GITHUB_REPOSITORY: '', ...env } }); let o = ''; p.stdout.on('data', c => o += c); p.on('close', () => f(o)); });
  assert.match(await run({}), /沒有打開手機推播/); assert.match(await run({ NTFY_TOPIC: 'short' }), /10 到 64/); assert.equal(got.length, 0);
  const o = await run({ NTFY_TOPIC: 'dd-abcdefgh1234', DD_ALERTS: JSON.stringify({ al: [{ id: '2330', op: 'dn', p: 105 }] }) }); assert.match(o, /已送出 2 則/); assert.doesNotMatch(o, /台積電|2330|abcdefgh/); assert.equal(got[1][1], '/dd-abcdefgh1234'); assert.match(got[1][3], /台積電/); assert.deepEqual(JSON.parse(readFileSync(d + '/notify.json', 'utf8')), { day: '2026-12-24', on: [marker('dd-abcdefgh1234')('2330|dn|105')], did: {} }); assert.doesNotMatch(readFileSync(d + '/notify.json', 'utf8'), /2330|105/, '別人看得到快取，所以只留編號'); s.close();
});

test('設好停損之後股票才分割或減資：價位換算成現在的股數，不會誤報跌破停損', () => {
  const r = { id: '0050', name: '元大台灣50', c: 50, sp: [['2026-06-18', 0.25]] }, on = '2026-12-24';
  assert.equal(refit(160, '2026-01-05', r, on), 40); assert.equal(refit(300, '2026-01-05', r, on), 75, '目標價'); assert.equal(refit(40, '2026-06-18', r, on), 40, '分割之後設的'); assert.equal(refit(160, '', r, on), 160, '不知道哪天設的就不動'); assert.equal(refit(null, '2026-01-05', r, on), null); assert.equal(refit(160, '2026-01-05', null, on), 160);
  assert.equal(refit(40, '2026-06-10', r, on), 40, '停止交易那幾天設的，已經填新價位'); assert.equal(refit(160, '2026-06-10', r, on), 40, '停止交易那幾天設的，填的是舊價位');
  assert.equal(refit(160, '2026-01-05', r, '2026-06-17'), 160, '分割日還沒到'); assert.equal(refit(8, '2026-01-05', { c: 18.4, sp: [['2026-11-05', 1.8449]] }, on), 14.76, '減資');
  const m = { asOf: on, light: { level: 2, name: '黃燈', title: '', max: 60, since: 5, score: 50 }, signals: [], index: { close: 1, chg: 0 } }, st = [{ id: '0050', p: 160, at: '2026-01-05' }], al = [{ id: '0050', op: 'dn', p: 160, at: '2026-01-05' }, { id: '0050', op: 'pd', p: 5, at: '2026-01-05' }];
  assert.equal(decide({ market: m, rows: [r], st, al }).out.length, 1, '只有每天的燈號'); assert.equal(decide({ market: m, rows: [{ ...r, c: 39 }], st, al }).out.length, 3); assert.equal(parseAlerts(JSON.stringify({ st: [{ id: '0050', p: 160, at: '2026-01-05' }] })).st[0].at, '2026-01-05');
});
test('分割後自動換算的停損，不會蓋掉使用者在別台較晚改的', () => {
  const r = { c: 40, sp: [['2026-06-18', 0.25]] }, on = '2026-12-25', at = d => Date.parse(d + 'T10:00:00+08:00'), old = { stop: 160, target: 300, why: '看好', u: at('2026-01-05') }, auto = refitMemo(old, r, on), S = (m, t) => ({ data: { memo: { 2327: m } }, t: { memo: t } });
  assert.deepEqual([auto.stop, auto.target, auto.why], [40, 75, '看好']); assert.equal(refitMemo(auto, r, on), auto, '不會再換算第二次'); assert.equal(refitMemo(old, r, '2026-06-01'), old, '分割日還沒到');
  const edit = { stop: 45, target: 90, why: '改過', u: at('2026-07-01') }; assert.equal(merge(S(auto, at(on)), S(edit, at('2026-07-01'))).out.data.memo[2327].stop, 45, '分割後改的算新'); assert.equal(merge(S(auto, at(on)), S(old, at('2026-01-05'))).out.data.memo[2327].stop, 40, '別台還是舊的就一起換算');
});

// ── 在自己的網站打開推播：設定加密後寄放在 ntfy，GitHub 執行時取回 ──
const PW = 'Correct-Horse-99x', REPO = 'someone/ddstock', SALT = ownSalt(saltOf(REPO)), KEY = SALT.then(s => keyOf(PW, s)), line = m => JSON.stringify({ event: 'message', message: m });
test('主題名稱由密碼算出來：同一個密碼每次一樣，別的密碼不一樣，長度符合 ntfy 的規定', async () => { const k = await KEY, a = await topicOf(k); assert.equal(a, await topicOf(await keyOf(PW, await SALT))); assert.match(a, /^dd-[a-z2-7]{20}$/); assert.notEqual(a, await topicOf(await keyOf(PW + '1', saltOf(REPO)))); assert.equal(box(a), a + '-x'); });
test('設定加密後寄出：看不到股票代號；解得開、壞掉的和別人亂丟的都略過；取最新的一份', async () => {
  const k = await KEY, o = { u: 100, on: true, al: [{ id: '2330', op: 'dn', p: 2200, at: '2026-12-20' }], st: [{ id: '2454', p: 1000, at: '2026-12-20' }], w: ['2330', '6645'] }, t = await pack(k, o); assert.doesNotMatch(t, /2330|2454|6645/); assert.deepEqual(await unpack(k, t), o); assert.equal(await unpack(await keyOf(PW + '1', saltOf(REPO)), t), null);
  const newer = await pack(k, { ...o, u: 200, on: false }), ack = await pack(k, { ack: 100, at: 5 }), r = await readBox(k, [line('垃圾'), '{壞掉', line(newer), line(t), line(ack), JSON.stringify({ event: 'open' })].join('\n')); assert.deepEqual([r.cfg.u, r.cfg.data.on, r.ack.u], [200, false, 100]); assert.deepEqual(await readBox(k, ''), { cfg: null, ack: null });
});
test('設定只收認得的格式', () => assert.deepEqual(tidy({ u: 5, al: [{ id: '2330', op: 'dn', p: 1, at: '2026-12-20' }, { id: '<b>', op: 'dn', p: 1 }], st: [{ id: '2330', p: -1 }, { id: '2454', p: 5, at: 'x' }], w: ['2330', '2330', '<x>', '0050'], z: 1 }), { u: 5, on: true, al: [{ id: '2330', op: 'dn', p: 1, at: '2026-12-20' }], st: [{ id: '2454', p: 5, at: '' }], w: ['2330', '0050'] }));
test('內容太長：先少放優先補歷史的股票，提醒和停損一個都不少；還是放不下就說清楚', async () => {
  const k = await KEY, big = n => ({ u: 1, on: true, al: Array.from({ length: n }, (_, i) => ({ id: String(1000 + i * 37), op: 'dn', p: 100 + i * 7.35, at: '2026-12-20' })), st: Array.from({ length: n }, (_, i) => ({ id: String(2000 + i * 31), p: 50 + i * 3.15, at: '2026-11-10' })), w: Array.from({ length: 300 }, (_, i) => String(1000 + (i * 7919 + i * i * 31) % 8999)) });
  const t = await pack(k, big(150)), o = await unpack(k, t); assert.ok(t.length <= MAX); assert.deepEqual([o.al.length, o.st.length, o.w.length], [150, 150, 80]); assert.equal((await unpack(k, await pack(k, big(20)))).w.length, 300); await assert.rejects(pack(k, big(200)), /先刪掉一些/);
});
test('整套流程：取回設定、回條、自選交給補歷史、送出推播、改成關閉；公開紀錄看不到股票', async () => {
  const mail = {}, s = createServer((q, a) => { let b = ''; const [u] = q.url.split('?'); q.on('data', c => b += c).on('end', () => { if (q.method === 'POST') { (mail[u] ??= []).push(b); a.end('{}'); } else a.end((mail[u.replace(/\/json$/, '')] || []).map(line).join('\n')); }); }).listen(0, '127.0.0.1'); await new Promise(f => s.once('listening', f));
  try {
    const d = mkdtempSync(tmpdir() + '/dd-'), k = await KEY, topic = await topicOf(k), P = '/' + topic, X = '/' + box(topic), J = f => JSON.parse(readFileSync(`${d}/${f}`, 'utf8')); writeFileSync(d + '/market.json', JSON.stringify(M())); writeFileSync(d + '/us.json', '{"rows":[]}'); writeFileSync(d + '/stocks.json', JSON.stringify({ cols: Object.keys(r), rows: [Object.values(r)] }));
    const run = (args = [], env = {}) => new Promise(f => { const p = spawn(process.execPath, ['--no-warnings', 'scripts/notify.mjs', ...args], { env: { ...process.env, OUT_DIR: d, CACHE_DIR: d, NTFY_URL: `http://127.0.0.1:${s.address().port}`, NTFY_TOPIC: '', DD_ALERTS: '', SITE_URL: '', SITE_PASSWORD: PW, GITHUB_REPOSITORY: REPO, FIRST_FILE: d + '/first.json', GITHUB_OUTPUT: d + '/out', ...env } }); let o = ''; p.stdout.on('data', c => o += c); p.on('close', () => f(o)); }), send = async o => (mail[X] ??= []).push(await pack(k, o));
    assert.match(await run(['--pull']), /沒有打開手機推播/); assert.deepEqual(J('first.json'), []); assert.match(await run(), /沒有打開手機推播/); assert.equal(mail[P], undefined);
    await send({ u: 100, on: true, al: [{ id: '2330', op: 'dn', p: 105, at: '2026-12-20' }], st: [{ id: '2330', p: 101, at: '2026-12-20' }], w: ['2330', '6645'] }); const o1 = await run(['--pull']); assert.match(o1, /收到新的推播設定/); assert.deepEqual(J('first.json'), ['2330', '6645']); assert.doesNotMatch(readFileSync(d + '/push.json', 'utf8'), /2330|6645/, '快取裡存的是加密的'); assert.match(readFileSync(d + '/out', 'utf8'), /changed=true/); assert.match(mail[P][0], /推播接好了/); assert.equal((await readBox(k, mail[X].map(line).join('\n'))).ack.u, 100);
    assert.match(await run(['--pull']), /沒有改變/); assert.equal(mail[P].length, 1, '沒有改就不再打招呼'); const o2 = await run(); assert.match(o2, /已送出 3 則/); assert.doesNotMatch(o1 + o2, /2330|6645|台積電/); assert.match(mail[P].at(-1), /跌破停損[\s\S]*台積電/); assert.match(await run(['--fail']), /失敗通知/);
    await send({ u: 200, on: false }); assert.match(await run(['--pull']), /收到新的推播設定/); assert.deepEqual(J('first.json'), []); const n = mail[P].length; assert.match(await run(), /沒有打開手機推播/); assert.equal(mail[P].length, n); assert.match(await run(['--pull'], { SITE_PASSWORD: '' }), /沒有設定 SITE_PASSWORD/);
  } finally { s.close(); s.closeAllConnections?.(); }
});

// ── 盤中檢查停損和到價 ──
const D0 = '2026-12-24', D1 = '2026-12-28', spark = l => ({ spark: { result: l.map(([symbol, c, h, l, pv, d = D1]) => ({ symbol, response: [{ meta: { regularMarketPrice: c, regularMarketDayHigh: h, regularMarketDayLow: l, chartPreviousClose: pv, regularMarketTime: Date.parse(d + 'T10:35:00+08:00') / 1e3 } }] })) } });
test('盤中碰過就算：看今天的最高和最低；盤中才設的只看現在；均線和爆量盤中不判斷', () => {
  const q = { c: 102, h: 110, l: 98, pv: 100 }, t = o => touched({ at: D0, ...o }, q, D1);
  assert.deepEqual([t({ op: 'dn', p: 99 }), t({ op: 'dn', p: 97 }), t({ op: 'up', p: 109 }), t({ op: 'up', p: 111 }), t({ op: 'pu', p: 10 }), t({ op: 'pd', p: 2 }), t({ op: 'pd', p: 3 }), t({ op: 'ma', p: 20 }), t({ op: 'vol', p: 1 })], [98, null, 110, null, 110, 98, null, null, null]); assert.equal(touched({ op: 'pd', p: 10, at: D0 }, { c: 90, pv: 100 }, D1), 90, '剛好跌 10% 也算');
  assert.equal(t({ op: 'dn', p: 99, s: D1 }), null, '設定之前的低點不算'); assert.equal(t({ op: 'dn', p: 103, s: D1 }), 102); assert.equal(t({ op: 'dn', p: 99, at: D1 }), null); assert.equal(touched({ op: 'dn', p: 103, at: '' }, { c: 102 }, D1), 102, '沒有最高最低就看現價'); assert.equal(touched({ op: 'dn', p: 99 }, undefined, D1), null);
  assert.deepEqual(clean({ id: '2330', op: 'dn', p: 99, at: D0, s: D1 }, ID, day), { id: '2330', op: 'dn', p: 99, at: D0, s: D1 }); assert.equal('s' in clean({ id: '2330', op: 'dn', p: 99, at: D1, s: D0 }, ID, day), false);
});
test('盤中報價：只收今天的；不知道上市還是上櫃就兩種都查；一次最多 20 檔；查不到的略過', async () => {
  assert.deepEqual(Object.keys(parseSpark(spark([['2330.TW', 100, 101, 99, 98], ['6488.TWO', 50, 51, 49, 48, D0]]), D1)), ['2330']); assert.deepEqual(parseSpark(null, D1), {});
  const asked = [], get = async u => { const s = new URL(u).searchParams.get('symbols').split(','); asked.push(s); const l = s.filter(x => /^(2330|1\d{3})\.TW$|^6488\.TWO$/.test(x)); if (!l.length) throw new Error('query1.finance.yahoo.com：HTTP 404'); return spark(l.map(x => [x, 100, 101, 99, 98])); };
  const a = await quotes(['2330', '6488'], { otc: { 2330: false, 6488: true }, day: D1, get }); assert.deepEqual(asked, [['2330.TW', '6488.TWO']]); assert.deepEqual(a['6488'], { c: 100, h: 101, l: 99, pv: 98, at: Date.parse(D1 + 'T10:35:00+08:00'), late: true });
  asked.length = 0; assert.deepEqual(Object.keys(await quotes(['2330', '9999'], { day: D1, get })), ['2330']); assert.deepEqual(asked[0], ['2330.TW', '2330.TWO', '9999.TW', '9999.TWO']); assert.deepEqual(await quotes(['9999'], { otc: { 9999: false }, day: D1, get }), {}, '查無此檔不算錯誤');
  asked.length = 0; const many = Array.from({ length: 45 }, (_, i) => String(1000 + i)); assert.equal(Object.keys(await quotes(many, { otc: Object.fromEntries(many.map(i => [i, false])), day: D1, get })).length, 45); assert.deepEqual(asked.map(x => x.length), [20, 20, 5]); await assert.rejects(quotes(['2330'], { day: D1, get: async () => { throw new Error('query1.finance.yahoo.com：HTTP 429'); } }), /429/);
});
test('有富果金鑰就用即時價；金鑰不對或次數用完，剩下的改用 Yahoo', async () => {
  const f = { symbol: '2330', date: D1, closePrice: 2120, highPrice: 2140, lowPrice: 2095, referencePrice: 2065, previousClose: 2065, lastUpdated: Date.parse(D1 + 'T10:55:00+08:00') * 1e3 }, seen = [], get = bad => async (u, o) => { seen.push([new URL(u).host, o?.headers?.['X-API-KEY']]); if (!/fugle/.test(u)) return spark([['2330.TW', 100, 101, 99, 98], ['2454.TW', 100, 101, 99, 98]].filter(x => u.includes(x[0]))); if (bad || u.endsWith('2454')) throw new Error('api.fugle.tw：HTTP 401'); return f; }, o = { otc: { 2330: false, 2454: false }, day: D1, key: 'K'.repeat(30) };
  const a = await quotes(['2330', '2454'], { ...o, get: get(false) }); assert.deepEqual(a['2330'], { c: 2120, h: 2140, l: 2095, pv: 2065, at: Date.parse(D1 + 'T10:55:00+08:00') }); assert.equal(a['2454'].late, true); assert.ok(seen.every(([h, k]) => (h === 'api.fugle.tw') === !!k), '金鑰只送給富果');
  seen.length = 0; assert.equal(Object.keys(await quotes(['2330', '2454'], { ...o, get: get(true) })).length, 2); assert.equal(seen.filter(x => x[0] === 'api.fugle.tw').length, 1, '被拒絕一次就不再試'); assert.deepEqual(await quotes(['2330'], { ...o, get: async u => /fugle/.test(u) ? { ...f, date: D0 } : spark([]) }), {}, '昨天的報價不算');
});
test('盤中通知：碰到停損最優先，同一件事一天一次；昨天就到的價位不重複；說清楚報價慢多久', () => {
  const at = Date.parse(D1 + 'T10:35:00+08:00'), rows = { 2330: ['台積電', 0, 2120], 2454: ['聯發科', 0, 1200], '0050': ['元大台灣50', 0, 90] }, q = { 2330: { c: 2110, h: 2140, l: 2095, pv: 2120, at, late: true }, 2454: { c: 1130, h: 1190, l: 1130, pv: 1200, at, late: true } }, st = [{ id: '2330', p: 2100, at: D0 }, { id: '2454', p: 1150, at: D0 }, { id: '1101', p: 50, at: D0 }], al = [{ id: '2330', op: 'up', p: 2130, at: D0 }, { id: '2454', op: 'pd', p: 5, at: D0 }, { id: '2454', op: 'dn', p: 1210, at: D0 }, { id: '2330', op: 'ma', p: 60, at: D0 }];
  const a = watch({ q, rows, st, al, day: D1, sent: { day: D0, on: ['2454|dn|1210'] } }); assert.deepEqual(a.out.map(x => x.pri), [5, 4]);
  assert.equal(a.out[0].text, '盤中碰到停損，照計畫賣出\n台積電：最低 2,095，現在 2,110，你設的停損是 2,100\n聯發科：現在 1,130，你設的停損是 1,150\n10:35 的報價，慢約 20 分鐘。下單前先看券商的即時價'); assert.equal(a.out[1].text, '盤中到價\n台積電：最高 2,140，現在 2,110，達到「漲到 2,130」\n聯發科：現在 1,130，達到「單日跌 5% 以上」\n10:35 的報價，慢約 20 分鐘。下單前先看券商的即時價');
  const b = watch({ q, rows, st, al, day: D1, live: a.live, sent: { on: ['2454|dn|1210'] } }); assert.deepEqual([b.out, b.live], [[], a.live]); assert.equal(watch({ q, rows, st, al: [], day: '2026-12-29', live: a.live }).out.length, 1, '隔天還沒處理就再提醒'); assert.equal(watch({ q, rows, st: [{ id: '2330', p: 2105, at: D1 }], day: D1, live: a.live }).out.length, 0, '剛改過的停損只看現在的價格');
  assert.doesNotMatch(watch({ q: { 2330: { ...q[2330], late: undefined } }, rows, st, day: D1 }).out[0].text, /慢約/); assert.deepEqual(watch({ q: {}, rows, st, al, day: D1 }), { out: [], live: { day: D1, k: [] } }); assert.match(watch({ q: { 9999: q[2454] }, st: [{ id: '9999', p: 1150, at: D0 }], day: D1 }).out[0].text, /\n9999：現在/, '沒有對照表也能通知');
});
test('盤中通知：分割或減資當天不會誤報停損；除權息當天說明原因，跌幅用參考價算', () => {
  const at = Date.parse(D1 + 'T09:35:00+08:00'), st = [{ id: '0050', p: 170, at: D0 }], q = { '0050': { c: 47, h: 48, l: 46, pv: 188, at, late: true } }, a = watch({ q, rows: { '0050': ['元大台灣50', 0, 188] }, st, day: D1 }); assert.deepEqual(a.out.map(x => x.pri), [3]); assert.match(a.out[0].text, /元大台灣50今天的價格和昨天差很多，可能是分割或減資/); assert.equal(watch({ q, rows: { '0050': ['元大台灣50', 0, 188] }, st, day: D1, live: a.live }).out.length, 0, '一天說一次');
  assert.equal(watch({ q, rows: { '0050': ['元大台灣50', 0, 47, [[D1, 0.25]]] }, st, day: D1 }).out.length, 0, '對照表已經換算過：170 變成 42.5'); const x = { 2330: { c: 94, h: 96, l: 93, pv: 100, at, late: true } }, rows = { 2330: ['台積電', 0, 100, null, [D1, 6, 0]] }, pd = [{ id: '2330', op: 'pd', p: 5, at: D0 }];
  assert.equal(watch({ q: x, rows, al: pd, day: D1 }).out.length, 0, '扣掉 6 元股利只跌 1%'); assert.equal(watch({ q: x, rows: { 2330: ['台積電', 0, 100] }, al: pd, day: D1 }).out.length, 1); assert.match(watch({ q: x, rows, st: [{ id: '2330', p: 95, at: D0 }], day: D1 }).out[0].text, /今天除權息，股價本來就會往下調/);
});
test('盤中說過的到價，收盤後同一天不再說；停損收盤後還是會提醒', () => { const al = [{ id: '2330', op: 'dn', p: 105 }, { id: '2330', op: 'pd', p: 5 }], st = [{ id: '2330', p: 101 }], live = { day: D0, k: ['2330|dn|105', '2330|pd|5', '2330|st|101'] }, x = decide({ market: M(), rows: [r], al, st, live }); assert.deepEqual(x.out.map(o => o.pri), [3, 5]); assert.deepEqual(x.sent.on, ['2330|dn|105'], '隔天也不重複'); assert.equal(decide({ market: M(), rows: [r], al, st, live: { ...live, day: '2026-12-23' } }).out.length, 3); });
test('整套盤中流程：讀到剛改的設定、只通知一次、不洩漏股票；連不上報價也不會讓流程失敗', async () => {
  const mail = {}, seen = []; let px = [['2330.TW', 2110, 2140, 2095, 2120]], down = false; const s = createServer((q, a) => { let b = ''; const [u, v] = q.url.split('?'); q.on('data', c => b += c).on('end', () => { if (u.startsWith('/v7/')) { seen.push(new URLSearchParams(v).get('symbols')); if (down) { a.statusCode = 403; return a.end('{}'); } const o = spark(px); for (const x of o.spark.result) x.response[0].meta.regularMarketTime = Math.floor(Date.now() / 1e3); return a.end(JSON.stringify(o)); } if (q.method === 'POST') { (mail[u] ??= []).push(b); a.end('{}'); } else a.end((mail[u.replace(/\/json$/, '')] || []).map(line).join('\n')); }); }).listen(0, '127.0.0.1'); await new Promise(f => s.once('listening', f));
  try {
    const d = mkdtempSync(tmpdir() + '/dd-'), k = await KEY, topic = await topicOf(k), P = '/' + topic, X = '/' + box(topic), url = `http://127.0.0.1:${s.address().port}`; writeFileSync(d + '/market.json', JSON.stringify(M())); writeFileSync(d + '/us.json', '{"rows":[]}'); const full = { ...r, c: 2120, mk: '上市', sp: null, ex: null }; writeFileSync(d + '/stocks.json', JSON.stringify({ asOf: D0, cols: Object.keys(full), rows: [Object.values(full)] }));
    const run = (args = [], env = {}) => new Promise(f => { const p = spawn(process.execPath, ['--no-warnings', 'scripts/notify.mjs', ...args], { env: { ...process.env, OUT_DIR: d, CACHE_DIR: d, NTFY_URL: url, YAHOO_URL: url, NTFY_TOPIC: '', DD_ALERTS: '', SITE_URL: '', FUGLE_KEY: '', SITE_PASSWORD: PW, GITHUB_REPOSITORY: REPO, GITHUB_OUTPUT: d + '/out', ...env } }); let o = ''; p.stdout.on('data', c => o += c); p.on('close', c => f([c, o])); }), send = async o => (mail[X] ??= []).push(await pack(k, o));
    assert.match((await run(['--live']))[1], /沒有打開手機推播/); assert.equal(seen.length, 0, '沒打開就不去查報價'); assert.match((await run())[1], /沒有打開手機推播/); assert.equal(JSON.parse(readFileSync(d + '/px.json', 'utf8')).rows[2330][0], '台積電', '還沒打開推播也先存對照表，打開的當天就用得到'); assert.equal(mail[P], undefined, '沒打開就不送'); await send({ u: 100, on: true, al: [{ id: '2330', op: 'up', p: 2130, at: D0 }, { id: 'NVDA', op: 'dn', p: 100, at: D0 }], st: [{ id: '2330', p: 2100, at: D0 }], w: [] }); await run(['--pull']); await run(); assert.deepEqual(JSON.parse(readFileSync(d + '/px.json', 'utf8')).rows, { 2330: ['台積電', 0, 2120, null, null] }); const n0 = mail[P].length;
    const [c1, o1] = await run(['--live']); assert.equal(c1, 0); assert.match(o1, /盤中檢查完成，送出 2 則/); assert.doesNotMatch(o1, /2330|台積電|NVDA|2,100/); assert.deepEqual(seen, ['2330.TW'], '美股盤中不查'); assert.match(mail[P].at(-2), /盤中碰到停損[\s\S]*台積電：最低 2,095/); assert.match(mail[P].at(-1), /盤中到價/); assert.match(readFileSync(d + '/out', 'utf8'), /changed=true/); assert.doesNotMatch(readFileSync(d + '/live.json', 'utf8'), /2330|2100/, '快取裡認不出是哪一檔');
    assert.match((await run(['--live']))[1], /送出 0 則/); assert.equal(mail[P].length, n0 + 2); await send({ u: 200, on: true, al: [], st: [{ id: '2330', p: 2050, at: D0 }], w: [] }); assert.match((await run(['--live']))[1], /送出 0 則/); px = [['2330.TW', 2045, 2140, 2040, 2120]]; assert.match((await run(['--live']))[1], /送出 1 則/, '用的是剛改的停損'); assert.match(mail[P].at(-1), /你設的停損是 2,050/); assert.equal(mail[X].length, 3, '盤中只讀設定，不回條'); down = true; const [c2, o2] = await run(['--live']); assert.equal(c2, 0); assert.match(o2, /::warning::手機推播沒有送出：[^\n]*HTTP 403/); assert.doesNotMatch(o2, /2330/);
  } finally { s.close(); s.closeAllConnections?.(); }
});
test('不會自動更新的內容：到期的每個月提醒一次，沒到期和同一個月不吵', () => {
  const r = { id: '2330', name: '台積電', c: 100, pct: 0 }, todo = [{ t: '新一年的稅率', next: '2027-01' }, { t: '題材名單', next: '2027-03' }], run = (day, prev) => decide({ market: { ...M(), asOf: day }, rows: [r], sent: { day: prev, on: [] }, todo }).out.filter(x => /不會自動更新/.test(x.text));
  assert.equal(run('2026-12-31', '2026-11-30').length, 0, '還沒到期'); const [x] = run('2027-01-04', '2026-12-31'); assert.match(x.text, /新一年的稅率/); assert.doesNotMatch(x.text, /題材名單/); assert.equal(x.pri, 2); assert.equal(run('2027-01-05', '2027-01-04').length, 0, '同一個月不再說'); assert.equal(run('2027-02-01', '2027-01-29').length, 1, '還沒處理，下個月再說一次'); assert.equal(run('2027-01-04', undefined).length, 0, '第一次打開推播先不說');
});
