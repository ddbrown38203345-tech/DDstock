// G33 以獨立的暫存目錄重現。這個測試不啟動工作流程，也不碰開發中的資料。
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { weekdaysBack } from '../lib/demo.mjs';

const root = mkdtempSync(join(tmpdir(), 'dd-year-test-'));
process.env.CACHE_DIR = root;
test.after(() => rmSync(root, { recursive: true, force: true }));
const { decide } = await import('../scripts/notify.mjs');
const { again, indexTape, stage, use } = await import('../scripts/build-data.mjs');
const { writeCache, readCache, failures, getJSON } = await import('../lib/http.mjs');
const { makeMeter } = await import('../lib/fill.mjs');
const { parseQuotes, parseInstOTC } = await import('../lib/providers.mjs');

test('同一來源連續第三次才提醒，重跑同版不重複，恢復後重新計數', () => {
  const m = { asOf: '2027-01-05', light: {}, signals: [], index: {} }, failed = { name: '表甲', error: '原始訊息', stale: '2027-01-04T22:47:00.000Z' };
  let sent = { day: m.asOf };
  const go = (i, list = [failed]) => {
    const r = decide({ market: { ...m, generatedAt: new Date(Date.parse(m.asOf) + i * 36e5).toISOString(), failures: list }, rows: [], sent });
    sent = JSON.parse(JSON.stringify(r.sent)); return r.out.map(o => o.text).join('');
  };
  assert.equal(go(1, [failed, failed]), ''); assert.equal(go(2), ''); assert.equal(go(2), '');
  const msg = go(3); assert.match(msg, /連續 3 次/); assert.match(msg, /2027-01-05/); assert.doesNotMatch(msg, /原始訊息/);
  assert.equal(go(3), ''); assert.equal(go(4), ''); assert.equal(go(5, []), '');
  assert.equal(go(6), ''); assert.equal(go(7), ''); assert.match(go(8), /連續 3 次/);
});

test('沿用日看取得時間，不能把過期資料寫成最新收盤日，復原後紀錄回到原格式', () => {
  const m = { asOf: '2027-02-16', light: {}, signals: [], index: {} };
  const batch = { ...m, failures: [{ name: '表乙', stale: '2027-02-10T20:23:00Z' }] };
  let r = { sent: { day: m.asOf } };
  for (let i = 1; i <= 3; i++) r = decide({ market: { ...batch, generatedAt: '2027-02-16T0' + i + ':00:00Z' }, rows: [], sent: r.sent });
  assert.match(r.out[0].text, /2027-02-11/);
  assert.deepEqual(decide({ market: m, rows: [], sent: r.sent }).sent, { day: m.asOf, on: [], did: {} });
});

test('超過官方最後收盤的空白 K 棒，連假、颱風假要排除，補班仍看開市日曆', () => {
  const days = weekdaysBack('2027-02-02', 1520), a = days.map(d => [d, 18, 20, 17, 19, 82]);
  const later = ['2027-02-03', '2027-02-05', '2027-02-06', '2027-02-08', '2027-02-10', '2027-02-11', '2027-02-12', '2027-02-13'];
  const raw = { taiex: a, calendar: [...days.slice(-20), '2027-02-11', '2027-02-12', '2027-02-15'], holidays: [['2027-02-11', '臨時休市', 1]] };
  const tape = indexTape(raw, { TWII: [...a, ...later.slice(0, 6).map(d => [d, 19, 19, 19, 19, 0])] });
  assert.equal(tape.last, days.at(-1)); assert.deepEqual(tape.cal, days); assert.equal(tape.nextOpen, '2027-02-12');
  const open = indexTape({ ...raw, calendar: [...days.slice(-20), '2027-02-13', '2027-02-15'] }, { TWII: a });
  assert.equal(open.nextOpen, '2027-02-13', '如果交易所指明週六開市，不要只用星期判斷');
  assert.equal(indexTape({ taiex: a, calendar: [] }, {}).last, days.at(-1));
});

const make = (n, fn) => Array.from({ length: n }, (_, i) => fn(String(6000 + i), i));
const listed = make(12, Code => ({ Code, Date: '1160105', ClosingPrice: '10', TradeVolume: '1500', TradeValue: '15000' }));
const otc = make(12, (_, i) => ({ SecuritiesCompanyCode: String(7000 + i), Date: '1160105', Close: '20', TradingShares: '1200', TransactionAmount: '24000' }));
const inst = otc.map(r => ({ ...r, 'ForeignInvestorsIncludeMainlandAreaInvestors-Difference': '90', 'SecuritiesInvestmentTrustCompanies-Difference': '0', 'Dealers-Difference': '-50' }));
const rows = make(20, (id, i) => [id, { market: i % 2 ? '上市' : '上櫃', rev: 120, ym: '11511' }]);
const good = { quotes: parseQuotes(listed, otc), instOTC: parseInstOTC(inst), revenue: Object.fromEntries(rows) };
for (const [name, variants] of Object.entries({
  quotes: [parseQuotes(listed, otc.map(r => ({ ...r, Close: undefined }))), parseQuotes(listed.slice(0, 6), otc), parseQuotes(listed, otc.map(r => ({ ...r, TradingShares: 0 }))), parseQuotes(listed, otc.map(r => ({ ...r, Date: '1151231' })))],
  instOTC: [parseInstOTC([]), parseInstOTC(inst.slice(0, 6)), parseInstOTC(inst.map(r => ({ ...r, 'ForeignInvestorsIncludeMainlandAreaInvestors-Difference': '0', 'Dealers-Difference': '0' })))],
  revenue: [Object.fromEntries(rows.map(([id, r]) => [id, { ...r, rev: 0 }]))],
})) test(name + ' 缺欄、整欄歸零、只回一半或日期倒退就沿用上次，不能破壞原檔', async () => {
  const old = { data: good[name], at: Date.parse('2026-01-05T09:43:00Z') };
  await writeCache(name, old);
  for (const value of variants) {
    const before = failures.length;
    const kept = await use(name, 0, async () => value, false);
    assert.deepEqual(kept, old.data); assert.deepEqual(await readCache(name), old); assert.equal(failures.length, before + 1);
    assert.equal(failures.at(-1).stale, new Date(old.at).toISOString());
  }
});

test('剛才沒抓到的，同一次更新裡再試一次：補到就用新的、清單上劃掉；還是不行就沿用，只記一筆；沒失敗過的不多抓', async () => {
  const name = 'instOTC', old = good.instOTC, next = { ...old, date: '2027-01-06' }, mine = () => failures.filter(f => f.name === name); failures.length = 0;
  await writeCache(name, { data: old, at: Date.now() - 5 * 36e5 }); assert.equal(await again(name, () => assert.fail('沒失敗過'), old, false), old);
  const kept = await use(name, 2, async () => { throw new Error('逾時'); }, false); assert.deepEqual(kept, old); assert.equal(mine().length, 1);
  assert.deepEqual(await again(name, async () => { throw new Error('還是逾時'); }, kept, false), old); assert.equal(mine().length, 1); assert.equal(mine()[0].error, '還是逾時');
  assert.equal((await again(name, async () => next, kept, false)).date, '2027-01-06'); assert.equal(mine().length, 0); assert.equal((await readCache(name)).data.date, '2027-01-06');
  failures.push({ name, error: '逾時' }); assert.equal(await again(name, () => assert.fail('離線不抓'), old, true), old); failures.length = 0;
});

test('兩次更新不能共用同一個暫存目錄，中斷後可以從完整舊版再來一次', () => {
  const dir = join(root, 'out'), get = () => JSON.parse(readFileSync(join(dir, 'market.json'), 'utf8'));
  stage(dir, emit => emit('market', 1));
  assert.throws(() => stage(dir, emit => { emit('market', 2); stage(dir, nested => nested('market', 3)); }), /更新中/);
  assert.equal(get(), 1);
  renameSync(dir, dir + '.old');
  assert.throws(() => stage(dir, emit => { emit('market', 4); throw new Error('模擬中斷'); }), /模擬中斷/);
  assert.ok(existsSync(dir)); assert.equal(get(), 1);
  stage(dir, emit => emit('market', 5)); assert.equal(get(), 5);
});

const offline = out => spawnSync(process.execPath, [
  '--import=data:text/javascript,' + encodeURIComponent('globalThis.fetch = async () => process.exit(73);'),
  fileURLToPath(new URL('../scripts/build-data.mjs', import.meta.url)), '--no-fetch',
], { cwd: root, encoding: 'utf8', env: { PATH: process.env.PATH, OUT_DIR: out, CACHE_DIR: join(root, 'empty') } });

test('舊版剛改名就中斷，下一次即使快取全失也要先放回去，重算失敗不留鎖', () => {
  const out = join(root, 'early');
  stage(out, emit => { emit('market', 1); emit('s/example', 2); });
  renameSync(out, out + '.old');
  const run = offline(out);
  assert.equal(run.status, 1); assert.match(run.stderr, /大盤歷史資料不足/);
  assert.ok(existsSync(join(out, 'market.json')));
  assert.equal(readFileSync(join(out, 's/example.json'), 'utf8'), '2');
  assert.ok(!existsSync(out + '.lock'));
});

test('中斷後只產生維護報告，不能把它當成完成版而刪除舊行情', () => {
  const out = join(root, 'summary');
  stage(out, emit => { emit('market', 1); emit('s/example', 2); });
  renameSync(out, out + '.old'); mkdirSync(out);
  writeFileSync(join(out, 'upkeep.json'), '{}');
  assert.throws(() => stage(out, emit => { emit('market', 3); throw Error('中斷'); }), /中斷/);
  assert.ok(existsSync(join(out, 'market.json')));
  assert.equal(readFileSync(join(out, 's/example.json'), 'utf8'), '2');
  assert.ok(!existsSync(join(out, 'upkeep.json')));
  stage(out, emit => emit('market', 4));
  assert.equal(readFileSync(join(out, 'market.json'), 'utf8'), '4');
});

test('維護只寫到 upkeep.tmp 就被中斷，下一輪重算失敗仍能看見上一版行情', () => {
  const out = join(root, 'half-report');
  stage(out, emit => emit('market', 1));
  renameSync(out, out + '.old'); mkdirSync(out); writeFileSync(join(out, 'upkeep.tmp'), '{');
  assert.throws(() => stage(out, () => { throw Error('中斷'); }), /中斷/);
  assert.equal(readFileSync(join(out, 'market.json'), 'utf8'), '1');
});

test('兩人同時看見前一次的過期鎖，後接手者不能把正在寫入的新鎖移除', t => {
  const out = join(root, 'race'), lock = out + '.lock';
  stage(out, emit => emit('market', 1));
  const dead = spawnSync(process.execPath, ['-e', '']).pid, kill = process.kill;
  writeFileSync(lock, String(dead));
  // A 讀完舊鎖、查程序生死的時候，B 已接手，且寫好第一份資料。
  t.mock.method(process, 'kill', (pid, signal) => {
    if (pid === dead && !existsSync(out + '.new')) {
      writeFileSync(lock + '.b', String(process.pid)); renameSync(lock + '.b', lock);
      mkdirSync(out + '.new'); writeFileSync(join(out + '.new', 'market.json'), '2');
    }
    return kill(pid, signal);
  });
  assert.throws(() => stage(out, emit => emit('market', 3)), /更新中/);
  assert.equal(readFileSync(lock, 'utf8'), String(process.pid));
  assert.equal(readFileSync(join(out + '.new', 'market.json'), 'utf8'), '2');
  assert.equal(readFileSync(join(out, 'market.json'), 'utf8'), '1');
});

test('接手過期鎖時再次中斷，下一次仍能重建，不讓另一個接手者同時動手', () => {
  const out = join(root, 'interrupted-rescue'), lock = out + '.lock', guard = lock + '.take';
  const dead = spawnSync(process.execPath, ['-e', '']).pid;
  writeFileSync(lock, String(dead)); writeFileSync(guard, String(process.pid));
  assert.throws(() => stage(out, emit => emit('market', 1)), /更新中/);
  assert.equal(readFileSync(lock, 'utf8'), String(dead));
  writeFileSync(guard, String(dead));
  stage(out, emit => emit('market', 2));
  assert.equal(readFileSync(join(out, 'market.json'), 'utf8'), '2');
  for (const file of [lock, guard, guard + '.take']) assert.ok(!existsSync(file));
});

test('另一輪更新不能邊抓資料邊搶走上輪的鎖或碰到上輪的暫存目錄', () => {
  const out = join(root, 'active');
  stage(out, emit => {
    emit('market', 1);
    const run = offline(out);
    assert.equal(run.status, 1); assert.match(run.stderr, /資料正在更新中/);
    assert.doesNotMatch(run.stdout, /大盤與國際指數/);
    assert.ok(existsSync(out + '.lock')); assert.ok(existsSync(join(out + '.new', 'market.json')));
  });
  assert.equal(readFileSync(join(out, 'market.json'), 'utf8'), '1');
});

test('只復原能確認的舊行情，不刪來路不明的檔案，也不猜無效的程序編號', () => {
  const out = join(root, 'manual');
  stage(out, emit => emit('market', 1)); renameSync(out, out + '.old');
  mkdirSync(out); writeFileSync(join(out, 'unrelated.txt'), 'preserved');
  assert.throws(() => stage(out, emit => emit('market', 2)), /核對新舊目錄/);
  assert.equal(readFileSync(join(out + '.old', 'market.json'), 'utf8'), '1');
  assert.equal(readFileSync(join(out, 'unrelated.txt'), 'utf8'), 'preserved');
  assert.ok(!existsSync(out + '.lock'));
  writeFileSync(out + '.lock', '');
  assert.throws(() => stage(out, emit => emit('market', 2)), /核對寫入程序/);
  assert.ok(existsSync(join(out + '.old', 'market.json')));
});

test('同名快取同時寫，不能捨棄另一個正在寫的檔案', async () => {
  const values = Array.from({ length: 12 }, (_, i) => ({ n: i, value: String(i).repeat(40000) }));
  await Promise.all(values.map(v => writeCache('parallel', v)));
  const got = await readCache('parallel'); assert.deepEqual(got, values[got.n]);
});

test('測試伺服器的埠號含 404 時，HTTP 403 仍是來源錯誤，真正 404 才視作沒報價', async t => {
  const { quotes } = await import('../lib/quotes.mjs');
  let status = 403;
  t.mock.method(globalThis, 'fetch', async () => new Response('{}', { status }));
  const run = port => quotes(['9901'], { otc: { 9901: false }, day: '2027-01-05',
    get: () => getJSON('http://127.0.0.1:' + port + '/source', { tries: 1 }) });
  await assert.rejects(run(30401), /HTTP 403/);
  await assert.rejects(run(40403), /HTTP 403/);
  status = 404;
  assert.deepEqual(await run(40404), {});
});

test('FinMind HTTP 429 或內容說額度用完，和 402 一樣停止，不繞過限額', async t => {
  let calls = 0, mode = 429, now = Date.parse('2026-05-01T06:00:00Z');
  t.mock.method(Date, 'now', () => now);
  t.mock.method(globalThis, 'fetch', async () => { calls++; return mode === 429 ? new Response('', { status: 429 }) : Response.json({ status: mode, msg: '暫時無法提供' }); });
  const meter = makeMeter({ limit: 10 }), read = () => getJSON('https://api.finmindtrade.com/api/v4/data', { tries: 1 });
  await meter.call(read); assert.equal(meter.left, 0); await meter.call(read); assert.equal(calls, 1);
  now += 61 * 60000; mode = 402;
  const meter2 = makeMeter({ limit: 10 }); await meter2.call(read); assert.equal(meter2.left, 0); assert.equal(calls, 2);
});

test('同一小時換一次執行仍要等，FinMind 暫停時其他來源仍可用', async t => {
  let calls = 0, now = Date.parse('2028-01-01T00:00:00Z');
  t.mock.method(Date, 'now', () => now);
  t.mock.method(globalThis, 'fetch', async u => {
    if (new URL(u).hostname === 'other.invalid') return Response.json({ ok: 1 });
    calls++; return calls === 1 ? new Response('', { status: 403 }) : Response.json({ status: 200, data: [] });
  });
  const url = 'https://api.finmindtrade.com/api/v4/data';
  await assert.rejects(getJSON(url), /403/); now += 10 * 60000;
  const fresh = await import('../lib/http.mjs?new-run');
  await assert.rejects(fresh.getJSON(url), /upper limit/);
  assert.equal(calls, 1); assert.deepEqual(await fresh.getJSON('https://other.invalid/'), { ok: 1 });
  now += 51 * 60000; assert.equal((await fresh.getJSON(url)).status, 200); assert.equal(calls, 2);
});
