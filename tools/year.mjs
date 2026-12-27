// npm run year。全程使用假的回應與系統暫存目錄；不接受指定網站、快取、帳號或金鑰。
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';
import { demo, weekdaysBack, MADE } from '../lib/demo.mjs';
import { makeMeter, plus } from '../lib/fill.mjs';
import { ghosts, withQuote } from '../lib/series.mjs';
import { unpack } from '../web/core/kbars.js';

const start = performance.now(), root = mkdtempSync(join(tmpdir(), 'dd-year-')), cache = join(root, 'cache');
process.env.CACHE_DIR = cache;
process.env.FIRST_FILE = join(root, 'empty.json');
process.env.OUT_DIR = join(root, 'rehearsal');
const first = '2026-12-25', day = i => plus(first, i), at = d => Date.parse(d + 'T17:43:00+08:00');
const read = (dir, name) => JSON.parse(readFileSync(join(dir, name + '.json'), 'utf8'));
const quiet = () => {};
let clock = at(day(-1)), payload;
Date.now = () => clock;
globalThis.fetch = async url => {
  assert.equal(url, 'https://test.invalid/source');
  return new Response(payload);
};

// 只撥子程序的時鐘。測試伺服器只准用回環位址，npm 不下載、不檢查更新。保留原本所有斷言。
async function future() {
  const f = join(root, 'clock.mjs');
  writeFileSync(f, `const D = Date, offset = Number(process.env.DD_YEAR_DAYS) * 86400000;
    const nativeNow = D.now, now = () => nativeNow() + offset;
    D.now = now;
    globalThis.Date = new Proxy(D, {
      construct(t, a) { return a.length ? new t(...a) : new t(now()); },
      apply() { return new D(now()).toString(); }
    });
    // 失敗的測試若留下本機伺服器，超時仍須以失敗結束，不能把沒跑完當成通過。
    if (process.env.NODE_TEST_CONTEXT && process.argv[1]?.endsWith('.test.mjs')) {
      setTimeout(() => { console.error('演練測試逾時'); process.exit(1); }, Math.max(1, +process.env.DD_YEAR_END - nativeNow())).unref();
    }
    const request = globalThis.fetch;
    globalThis.fetch = (u,o) => {
      if (!['localhost','127.0.0.1','[::1]'].includes(new URL(u.url || u).hostname)) throw new Error('演練期間禁止連外');
      return request(u,o);
    };
  `);
  const results = await Promise.allSettled([1, 2, 3].map(async years => {
    const days = Math.round(365.25 * years);
    const env = { PATH: process.env.PATH, HOME: root, npm_config_offline: 'true', npm_config_update_notifier: 'false',
      DD_YEAR_DAYS: String(days), DD_YEAR_END: String(Math.floor(performance.timeOrigin) + 175000), NODE_OPTIONS: '--import=' + pathToFileURL(f).href };
    let log;
    try { log = (await promisify(execFile)('npm', ['test'], { encoding: 'utf8', env, maxBuffer: 12e6 })).stdout; }
    catch (e) { console.error((e.stdout || '').split('\n').filter(s => /^not ok|^✖|^  error:|^# fail/.test(s)).join('\n')); throw new Error('往後 ' + days + ' 天的 npm test 沒有通過'); }
    const n = Number(/(?:#|ℹ) tests (\d+)/.exec(log)?.[1]);
    assert.ok(n > 0); assert.match(log, /(?:#|ℹ) fail 0\b/);
    assert.match(log, /(?:#|ℹ) skipped 0\b/); assert.ok(log.includes('pass ' + n));
    return '時鐘往後 ' + days + ' 天，npm test 通過 ' + n + '/' + n;
  }));
  for (const r of results) { if (r.status === 'rejected') throw r.reason; console.log(r.value); }
}

// 人為指定的休市情節，不是預測明年的行事曆。模擬的補班日是週六，交易所仍休市。
const closed = ['2026-12-25', '2027-01-01', ...Array.from({ length: 9 }, (_, i) => plus('2027-02-03', i)), '2027-08-09', '2028-01-03'];
const open = d => ![0, 6].includes(new Date(d).getUTCDay()) && !closed.includes(d);
const dates = Array.from({ length: 445 }, (_, i) => day(i - 22)).filter(open);
const source = (key, i) => key === 'totalInst' ? i === 15 : key === 'totalMargin' ? i >= 30 && i < 37 : key === 'futures' && i >= 1 && i <= 365;

function checkUS(parseYahoo) {
  const before = clock;
  for (const [d, h] of [['2027-03-12', 21], ['2027-03-15', 20], ['2027-11-05', 20], ['2027-11-08', 21]]) {
    const end = Date.parse(d + 'T00:00:00Z') / 1000 + h * 3600, start = end - 6.5 * 3600;
    const quote = { open: [30, 31], high: [30, 32], low: [29, 31], close: [30, 32] };
    const data = { chart: { result: [{ meta: { gmtoffset: (16 - h) * 3600, currentTradingPeriod: { regular: { start, end } } },
      timestamp: [start - 7 * 86400, start], indicators: { quote: [quote] } }] } };
    clock = end * 1000 - 1; assert.equal(parseYahoo(data).bars.at(-1)[0], plus(d, -7));
    clock++; assert.equal(parseYahoo(data).bars.at(-1)[0], d);
  }
  clock = before;
}

// 跑真正的 care 決策、API 路徑及方法。測試替身記住上次收到啟用的日期，不替 GitHub 保證服務。
async function upkeep(care, i, last, enabled, retry = false) {
  const runs = [{ id: 1, status: 'completed', conclusion: 'success', updated_at: last }];
  if (retry) runs.unshift({ id: 2, status: 'completed', conclusion: 'failure', run_attempt: 1 });
  const workflows = ['care', 'update', 'fill', 'watch', 'manual'].map((k, j) => ({
    id: j + 1, state: j === 4 ? 'disabled_manually' : i - enabled[j] >= 60 ? 'disabled_inactivity' : 'active', path: '.github/workflows/' + k + '.yml'
  }));
  const posts = [], put = [];
  const get = async (url, { method }) => {
    const path = new URL(url).pathname.split('/actions/')[1];
    if (method === 'GET') {
      if (path === 'workflows/update.yml/runs') return Response.json({ workflow_runs: runs });
      if (path === 'runs/2/jobs') return Response.json({ jobs: [{ steps: [{ name: '抓取資料', conclusion: 'failure' }] }] });
      assert.equal(path, 'workflows'); return Response.json({ workflows });
    }
    if (method === 'PUT') { const j = +/^workflows\/(\d+)\/enable$/.exec(path)[1] - 1; enabled[j] = i; put.push(j); }
    else { assert.equal(method, 'POST'); posts.push(path); }
    return new Response(null, { status: 204 });
  };
  await care({ repo: 'test/demo', now: clock, get, log: quiet });
  assert.deepEqual(put, [0, 1, 2, 3]); assert.deepEqual(posts, retry ? ['runs/2/rerun-failed-jobs'] : []);
}

async function run() {
  // 先指定空白快取和假的 fetch 再匯入，避免碰到使用者的環境。
  const { stage, use, indexTape } = await import('../scripts/build-data.mjs');
  const { verify } = await import('../scripts/verify-data.mjs');
  const { decide, send } = await import('../scripts/notify.mjs');
  const { care } = await import('../scripts/care.mjs');
  const { compose } = await import('../lib/compose.mjs');
  const { parseQuotes, parseInstOTC, parseYahoo } = await import('../lib/providers.mjs');
  const { readCache, writeCache, failures, getJSON } = await import('../lib/http.mjs');
  checkUS(parseYahoo);
  const active = join(root, 'rehearsal'), enabled = [0, 0, 0, 0];
  const raw = demo(day(-1), { stocks: 8, days: 300, tour: true });
  // 五家虛構公司，保留一段滾動的價格與法人歷史。每次都由 compose 重算並寫進空白的暫存目錄。
  raw.ids = MADE.map(r => r.id); raw.core = new Set(raw.ids);
  raw.usBars = {}; raw.extra = {}; raw.us = {};
  raw.holidays = closed.map(d => [d, d === '2027-08-09' ? '模擬颱風' : '假日', 1]);
  const previous = weekdaysBack(day(-1), 1250 + raw.twii.length).slice(0, -raw.twii.length);
  const confirmed = [...previous.map(d => [d, 9000, 9000, 9000, 9000, 1]), ...raw.twii];
  const quotes = Object.fromEntries(raw.ids.map(id => [id, raw.quotes[id]]));
  let lastDate = day(-1), sends = 0, shifted = 0, stuck = 0, rollbacks = 0, sent = {}, checks = 0;
  const alerts = [], stopped = [], history = [], counter = { totalInst: 0, totalMargin: 0, futures: 0 };
  const smallSample = new Set(['是真實資料，不是示意資料', '加權指數歷史完整', '各天期的機率與範圍合理', '個股數量足夠', '追蹤名單都有 K 線', 'K 線抽查的檔數足夠', '國際指數大多有資料', '族群輪動有結果', '策略成績的數字合理', '每句口訣都有成績', '歷史大跌的數字合理', '排行的歷史成績合理', 'ETF 專區的數字合理']);
  const inst = (s, j) => ({ SecuritiesCompanyCode: s.id, Date: lastDate.replaceAll('-', ''), 'ForeignInvestorsIncludeMainlandAreaInvestors-Difference': 100 + j, 'Dealers-Difference': -10, 'SecuritiesInvestmentTrustCompanies-Difference': 0 });
  const pseudo = async data => { payload = JSON.stringify(data); return getJSON('https://test.invalid/source', { tries: 1 }); };
  let yesterday = at(day(-1));
  for (let i = 0; i < 400; i++) {
    const today = day(i); clock = at(today); failures.length = 0;
    const stamp = new Date(clock).toISOString(), fresh = open(today);
    if (i === 378) {
      // 在全年故障演練結束後另做全失。原始假來源仍在，快取內累積的歷史確實不在了。
      for (const name of ['tdcc/dates', 'dirHist', 'confAll', 'newsAll']) assert.ok(await readCache(name));
      rmSync(cache, { recursive: true }); sent = {};
      for (const name of ['tdcc/dates', 'dirHist', 'confAll', 'newsAll', 'quotes']) assert.equal(await readCache(name), null);
    }
    const prev = confirmed.at(-1)[4], c = +(prev + Math.sin(i) * 40).toFixed(2);
    if (fresh) {
      shifted++; lastDate = today;
      confirmed.push([today, prev, Math.max(prev, c) + 2, Math.min(prev, c) - 1, c, 3e11]);
      for (const [j, q] of Object.values(quotes).entries()) {
        const price = +(q.c * (1 + Math.sin(i + j) * 0.01)).toFixed(2);
        Object.assign(q, { date: today, o: q.c, h: Math.max(price, q.c), l: Math.min(price, q.c), chg: price - q.c, c: price, v: 100000, amt: price * 100000 });
      }
    }
    const next = dates.find(d => d > lastDate), values = Object.entries(quotes);
    const l = values.filter(([, q]) => q.mk === '上市').map(([Code, q]) => ({ Code, Name: q.name, Date: q.date.replaceAll('-', ''), OpeningPrice: q.o, HighestPrice: q.h, LowestPrice: q.l, ClosingPrice: q.c, TradeVolume: q.v, TradeValue: q.amt, Change: q.chg }));
    const o = values.filter(([, q]) => q.mk === '上櫃').map(([SecuritiesCompanyCode, q]) => ({ SecuritiesCompanyCode, CompanyName: q.name, Date: q.date.replaceAll('-', ''), Open: q.o, High: q.h, Low: q.l, Close: q.c, TradingShares: q.v, TransactionAmount: q.amt, Change: q.chg }));
    raw.quotes = await use('quotes', 2, async () => parseQuotes(...await pseudo([l, o])));
    assert.equal(Object.keys(raw.quotes).length, MADE.length);
    const calendar = await use('tradingDates', 24, async () => dates.filter(d => d >= day(i - 20)));
    const fake = !fresh ? [[today, prev, prev, prev, prev, 0]] : [];
    const tape = indexTape({ taiex: confirmed, calendar, holidays: raw.holidays }, { TWII: fake });
    assert.equal(tape.nextOpen, next, today); assert.equal(tape.last, lastDate, today);
    assert.equal(tape.twii.length, 1550 + shifted); raw.twii = tape.twii.slice(-300); raw.nextOpen = tape.nextOpen;
    raw.generatedAt = stamp; raw.amount[lastDate] = 3e11; raw.feed.at = stamp;
    for (const id of raw.ids) {
      const b = raw.bar(id), newer = withQuote(b, raw.quotes[id]);
      b.bars = newer.bars.slice(-300); b.adj = newer.adj.slice(-300); b.factor = b.bars.map((r, k) => b.adj[k] / r[4]);
      assert.equal(ghosts(b.bars, tape.cal), null, today); assert.equal(b.bars.at(-1)[0], lastDate);
    }
    for (const [key, prop, value] of [['totalInst', 'totalInst', { f: i * 1e5, t: -1e5, d: 3e5 }], ['totalMargin', 'margin', 5e10 + i], ['futures', 'futOI', i - 1000]]) {
      const before = await readCache(key), bad = source(key, i);
      raw[prop] = await use(key, 3, async () => {
        if (bad) throw new Error('模擬來源暫停');
        return { ...raw[prop], [lastDate]: value };
      });
      const item = await readCache(key);
      if (bad) {
        counter[key]++; assert.deepEqual(item, before); assert.deepEqual(raw[prop], before.data);
        assert.equal(failures.find(x => x.name === key)?.stale, new Date(before.at).toISOString());
      } else assert.equal(item.at, clock);
    }
    // 改欄位、全部為零、攔腰截斷、回 HTML。用正式解析器、HTTP 驗證及快取。
    const mode = [60, 70, 80, 90].indexOf(i), prior = await readCache('instOTC');
    const table = await use('instOTC', 2, async () => {
      const input = [...MADE, ...MADE.map((s, j) => ({ ...s, id: String(9800 + j) }))].map(inst);
      if (mode === 0) for (const r of input) { r.changed = r['Dealers-Difference']; delete r['Dealers-Difference']; }
      if (mode === 1) for (const r of input) for (const k of Object.keys(r)) if (k.endsWith('Difference')) r[k] = 0;
      if (mode === 2) input.length /= 2;
      if (mode === 3) { payload = '<html>查詢忙碌</html>'; return getJSON('https://test.invalid/source', { tries: 1 }); }
      return parseInstOTC(input);
    });
    if (mode >= 0) { assert.deepEqual(table, prior.data); assert.deepEqual(await readCache('instOTC'), prior); assert.ok(failures.some(x => x.name === 'instOTC')); }
    else assert.equal(table.date, lastDate);
    if (i === 93) {
      const m = makeMeter({ limit: 2 }); let calls = 0;
      const ask = () => { calls++; return Promise.resolve(1); };
      for (let j = 0; j < 5; j++) await m.call(ask);
      assert.equal(calls, 2); await writeCache('fm-used', m.book);
      const again = makeMeter({ limit: 2, book: await readCache('fm-used') }); await again.call(ask); assert.equal(calls, 2);
      assert.equal(await again.pause(clock + 1800000, quiet), false);
      assert.equal(await again.pause(clock + 3900000, async ms => { clock += ms; }), true);
      await again.call(ask); assert.equal(calls, 3); clock = at(today); stopped.push(today);
    }
    for (const name of ['tdcc/dates', 'dirHist', 'confAll', 'newsAll']) {
      const list = await readCache(name) || []; list.push(today); await writeCache(name, list);
      if (i === 378) assert.deepEqual(list, [today]);
    }
    raw.failures = [...failures];
    if (i === 120 || i === 240) {
      const saved = read(active, 'market');
      assert.throws(() => stage(active, emit => {
        emit('market', { interrupted: true });
        if (i === 120) throw new Error('模擬斷電');
        stage(active, emit2 => emit2('market', { overlap: true }));
      }), i === 120 ? /模擬斷電/ : /更新中/);
      assert.deepEqual(read(active, 'market'), saved); rollbacks++;
    }
    // 正式檢查不能放行示意資料。只在本機的演練目錄切換版本，逐天斷言小樣本的限制、所有關鍵結果。
    const { out } = stage(active, (emit, dir) => {
      const nextBatch = compose(raw, emit);
      const list = verify(dir, { now: clock, cache }), failed = list.filter(x => x.lv === 'bad').map(x => x.name);
      assert.ok(failed.includes('是真實資料，不是示意資料'));
      assert.deepEqual(failed.filter(k => !smallSample.has(k)), [], today + ' 出現額外的阻擋項目');
      assert.equal(list.find(x => x.name === '大盤資料是最近的交易日')?.lv, 'ok', today);
      for (const key of ['主要檔案都讀得到', '個股總表、明細、K 線及基本面單位一致', '大盤和指數 K 線、法人及燈號互相符合', '沒有停市日的假 K 棒', '行事曆日期與種類正確', 'K 棒的高低與日期順序正確', '最後一根 K 棒和官方收盤相同', 'K 線都更新到最新一天', '公開資料來源、公司、籌碼、集保、ETF、美元營收與總經的日期和數值合理']) {
        const result = list.find(x => x.name === key); assert.equal(result?.lv, 'ok', today + ' ' + key + ' ' + result?.note);
      }
      checks += list.length; for (const name of failed) if (!history.includes(name)) history.push(name);
      return nextBatch;
    });
    const snapshot = read(active, 'market');
    assert.equal(snapshot.asOf, lastDate); assert.equal(snapshot.generatedAt, stamp); assert.equal(snapshot.nextOpen, next);
    assert.ok(snapshot.demo); assert.equal(out.stocks.rows.length, MADE.length);
    for (const id of raw.ids) assert.equal(unpack(read(active, 'k/' + id).k).bars.at(-1)[0], lastDate);
    const rows = out.stocks.rows.map(r => Object.fromEntries(out.stocks.cols.map((k, j) => [k, r[j]])));
    const result = decide({ market: snapshot, rows, sent });
    sends += await send(result.out, { base: 'https://test.invalid', get: async (_, { body }) => {
      if (body.includes('連續 3 次')) {
        assert.ok(body.includes(day(i - 3)), '應列出來源最後取得的台北日期');
        alerts.push(i);
      }
      return { ok: true };
    } });
    sent = await writeCache('notify', result.sent);
    assert.equal(decide({ market: snapshot, rows, sent: await readCache('notify') }).out.length, 0);
    await upkeep(care, i, new Date(yesterday).toISOString(), enabled, i === 120);
    if (!fresh) stuck++;
    yesterday = clock;
    if (i % 100 === 99) console.log(today + ' 已完成 ' + (i + 1) + ' 天');
  }
  assert.deepEqual(counter, { totalInst: 1, totalMargin: 7, futures: 365 });
  assert.deepEqual(alerts, [3, 32]); assert.equal(rollbacks, 2); assert.equal(stopped.length, 1);
  assert.equal(shifted + stuck, 400); assert.deepEqual(enabled, [399, 399, 399, 399]);
  console.log('400 天共 ' + shifted + ' 個開市日、' + stuck + ' 個休市日。每日演練切換、通知與排程自救均通過。');
  console.log('完整檢查 ' + checks + ' 項。正式發布拒絕 400 次，示意小樣本觸發的項目為 ' + history.join('、'));
  console.log('斷訊 1、7、365 天，來源提醒在第 ' + alerts.join('、') + ' 天（首日為 0），送到本機替身共 ' + sends + ' 則。');
  console.log('改欄、全零、半份、網頁、額度用完、全失重建、跨年、春節、颱風、補班、美股夏令、更新中斷和重疊、超過 60 天均已核對。');
}

try {
  const results = await Promise.allSettled([run(), future()]);
  for (const r of results) if (r.status === 'rejected') throw r.reason;
  const seconds = (performance.now() - start) / 1000;
  console.log('離線演練完成，用時 ' + seconds.toFixed(2) + ' 秒'); assert.ok(seconds < 180, '超過三分鐘');
} finally { rmSync(root, { recursive: true, force: true }); }
