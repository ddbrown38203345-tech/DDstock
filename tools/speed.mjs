// G5。npm run demo 後執行 npm run speed。獨立分頁、Chromium 6 倍降速，量到結果實際繪出為止。
// --proof 只核對結果，--ids 另外輸出全部代號供前後比較，--shots 拍下最後一趟的畫面。
// 用攔截本機請求的方式，只把本次測速的股票檔擴成 2,300 筆。離開測速時原檔必須逐位元相同。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { start, layout } from './browser.mjs';

const read = file => readFileSync(new URL(`../web/data/${file}.json`, import.meta.url));
assert.equal(JSON.parse(read('market')).demo, true, '只用示意資料，請先跑 npm run demo');
const original = read('stocks'), source = JSON.parse(original), id = source.cols.indexOf('id');
assert.ok(id >= 0 && source.rows.length > 0 && source.rows.length <= 2300);
const rows = Array.from({ length: 2300 }, (_, i) => {
  if (i < source.rows.length) return source.rows[i];
  const copy = source.rows[i % source.rows.length].slice();
  copy[id] = String(970000 + i);
  return copy;
});
assert.equal(new Set(rows.map(r => r[id])).size, 2300, '代號要獨立，不能讓後面的覆蓋前面');
const body = JSON.stringify({ ...source, rows }), median = list => list.toSorted((a, b) => a - b)[2];
console.log(`示意股票 ${source.rows.length} 檔，測速只在本機瀏覽器中擴成 ${rows.length} 檔`);
const { base, open, watch, stop } = await start();
async function page() {
  const ctx = await open(layout('390'), { h: 844, state: {} });
  await ctx.route(base + 'data/stocks.json', route => route.fulfill({ contentType: 'application/json', body }));
  const p = await ctx.newPage();
  return { ctx, p, errors: watch(p) };
}

async function measure(hash, capture) {
  const { ctx, p, errors } = await page();
  try {
    const cdp = await ctx.newCDPSession(p);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
    await p.addInitScript(() => {
      if (!window.PerformanceObserver.supportedEntryTypes.includes('longtask')) throw Error('瀏覽器無法量測長工作');
      const tasks = window.longTasks = [];
      new window.PerformanceObserver(records => {
        for (const { startTime, duration } of records.getEntries()) tasks.push({ startTime, duration });
      }).observe({ type: 'longtask', buffered: true });
      // 網頁第一次請求開始算，包含下載、解析、篩選、排序與瀏覽器排版。
      const check = () => {
        if (document.querySelector('#view #out .lst tbody tr')) {
          requestAnimationFrame(() => { window.listPaint = window.performance.now(); });
        } else requestAnimationFrame(check);
      };
      requestAnimationFrame(check);
    });
    await p.goto(base + '#' + hash, { waitUntil: 'commit' });
    await p.waitForFunction(() => window.listPaint || document.querySelector('#view h1')?.textContent === '這一頁讀不到');
    await p.waitForTimeout(200); // 讓最後一批 longtask 送到觀察器，等待不算進開啟時間
    const result = await p.evaluate(async () => {
      const end = window.listPaint;
      const times = window.longTasks.filter(t => t.startTime <= end).map(t => t.duration);
      return { open: Math.round(end), longest: Math.max(0, ...times), count: (await (await import('./util.js')).load('stocks')).rows.length };
    });
    assert.deepEqual(errors, []);
    assert.equal(result.count, 2300);
    assert.ok(result.open > 0 && result.longest >= 0, '要等到表格和資料都出現');
    if (capture) await p.screenshot({ path: `shots/g5-${hash}.png` });
    return result;
  } finally { await ctx.close(); }
}

async function benchmark(route) {
  const runs = [];
  for (let i = 0; i < 6; i++) {
    const r = await measure(route, i === 5 && process.argv.includes('--shots'));
    if (i) runs.push(r);
    console.log(route, i ? `第 ${i} 次` : '預熱', '打開', r.open, 'ms，最長工作', r.longest, 'ms');
  }
  const output = key => {
    const values = runs.map(r => r[key]);
    return `[${values.join(', ')}]，中位 ${median(values)} ms`;
  };
  console.log(route, '打開', output('open'));
  console.log(route, '最長工作', output('longest'));
}

// 另開沒有降速的分頁核對清單，以免驗算本身影響計時。
// trail 原本只存 300 檔。保留原本的呼叫，另外核對截斷及分頁之前的完整順序。
async function proof() {
  const { ctx, p, errors } = await page();
  try {
    await p.goto(base + '#about');
    await p.waitForSelector('#view h1');
    const checks = await p.evaluate(async () => {
      const { load, trail, RANK } = await import('./util.js');
      const { run, SETS, widen } = await import('./core/screen.js');
      const { rowFund, qualify } = await import('./core/stock.js');
      const { default: pick } = await import('./views/pick.js');
      const { default: rank, RANKS } = await import('./views/rank.js');
      const { rows } = await load('stocks'), stocks = rows.filter(r => r.ind !== 'ETF').map(widen);
      const result = [], keep = trail.set;
      let all = null;
      trail.set = ids => { all = ids.slice(); keep(ids); };
      const show = async view => {
        const el = document.createElement('div');
        document.body.append(el); await view(el); return el;
      };
      let box = await show(pick);
      const q = s => box.querySelector(s);
      const compare = (name, expected, cap) => {
        const ids = expected.map(r => r.id);
        const visible = Array.from(box.querySelectorAll('#out .lst tbody tr a.nm'), a => a.hash.slice(3));
        if (!all || ids.length !== all.length || all.some((id, i) => id !== ids[i])) throw Error(name + ' 完整名單或排序不同');
        if (visible.length !== Math.min(cap, ids.length) || visible.some((id, i) => id !== ids[i])) throw Error(name + ' 畫面上的排序不同');
        result.push({ name, ids, visible }); all = null;
      };
      const checkPick = (name, items, cap = 50) => {
        const active = q('#out th[aria-sort]'), field = active?.querySelector('button').dataset.sort;
        const dir = active?.getAttribute('aria-sort') === 'descending' ? -1 : 1;
        const value = r => field === 'act' ? RANK[r.act] : r[field];
        const expected = items.toSorted((a, b) => {
          const x = value(a), y = value(b), ax = x == null || x === '', by = y == null || y === '';
          if (ax || by) return Number(ax) - Number(by);
          return x === y ? 0 : x < y ? -dir : dir;
        });
        compare(name, expected, cap);
      };
      checkPick('初始', run(stocks, SETS[0][2]).rows);
      for (const [id, , c] of SETS) {
        q(`#sets [data-set="${id}"]`).click();
        checkPick('選股 ' + id, run(stocks, c).rows);
      }
      q('#edit').click(); q('#zero').click(); checkPick('清除所有條件', stocks);
      for (const key of ['act', 'pe', 'risk', 'score']) {
        for (const nth of [1, 2]) {
          q(`#out [data-sort="${key}"]`).click(); checkPick('排序 ' + key + nth, stocks);
        }
      }
      q('#more').click(); checkPick('再看百檔', stocks, 150);
      const scope = q('#th'), industry = Array.from(scope.options).find(o => o.value.startsWith('i:'));
      scope.value = industry.value; scope.dispatchEvent(new window.Event('change', { bubbles: true }));
      checkPick('只看一個產業', stocks.filter(r => r.ind === industry.value.slice(2)));
      box.remove();
      box = await show(rank);
      for (const mode of ['股票', '通過條件', 'ETF']) {
        const etf = mode === 'ETF', healthy = mode === '通過條件';
        if (etf) q('[data-e="1"]').click();
        if (healthy) q('#ok').click();
        const pass = rows.filter(r => (r.ind === 'ETF') === etf && r.amt >= .3 && (!healthy || qualify(rowFund(r)).pass));
        for (const [, group] of RANKS) {
          q(`#rk [data-g="${group[0][0]}"]`).click();
          for (const [k, , value] of group) {
            if (etf && ['pe', 'rc'].includes(k)) continue;
            q(`#rk [data-k="${k}"]`).click();
            const expected = pass.filter(r => value(r) != null).sort((a, b) => value(b) - value(a));
            compare(mode + ' ' + k, expected, 30);
          }
        }
      }
      return result;
    });
    assert.deepEqual(errors, []);
    const total = checks.reduce((n, c) => n + c.ids.length, 0);
    console.log(`選股、條件、升降冪、分頁、排行與 ETF 共 ${checks.length} 組，逐筆核對 ${total} 個代號和順序，全部一致`);
    if (process.argv.includes('--ids')) console.log('順序', JSON.stringify(checks));
  } finally { await ctx.close(); }
}

try {
  if (!process.argv.includes('--proof')) for (const name of ['pick', 'rank']) await benchmark(name);
  await proof();
} finally {
  await stop();
  assert.deepEqual(read('stocks'), original, '不能改到原始股票檔');
  console.log('原始股票檔逐位元核對相同');
}
