// 新的公開資料只在示意站內操作。工具和資料一起來自同一個專案，不查外站、不改產出檔。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { layout, start } from './browser.mjs';

const market = JSON.parse(readFileSync(new URL('../web/data/market.json', import.meta.url)));
assert.equal(market.demo, true, '請先執行 npm run demo');
const { asOf, generatedAt } = market;
const { open, watch, visit, stop, base } = await start();
try {
  for (const size of ['390', '360:xl:easy:light', '1280']) {
    const c = await open(layout(size), { state: { set: { fm: false } } }), p = await c.newPage(), errors = watch(p);
    const away = [];
    p.setDefaultTimeout(8000);
    p.on('request', req => {
      const url = new URL(req.url());
      if (/^https?:$/.test(url.protocol) && url.origin !== new URL(base).origin) away.push(url.hostname);
    });
    const verify = async () => {
      assert.deepEqual(errors, []);
      const text = await p.locator('#view').innerText();
      assert.doesNotMatch(text, /NaN|undefined|Infinity/);
      // HTML 標記不分大小寫，數值要區分，以免誤判 Finance 中的 nan。
      assert.doesNotMatch(text, /<(?:br|small|b|span)\b[^>]*>/i);
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), size + ' ' + p.url());
    };
    const page = async hash => {
      assert.equal(await visit(p, hash), false, hash);
      await verify();
    };
    const history = async (name, before, after) => {
      const d = p.locator(`[data-series="${name}"]`), area = d.locator('[data-history]');
      await d.locator('summary').click(); await area.getByText(before).first().waitFor();
      await d.locator('select').selectOption('2025');
      assert.match(await area.innerText(), after);
      await verify();
    };
    await page('s-1815/chip');
    const chip = p.locator('#tp-chip');
    const text = await chip.innerText();
    assert.match(text, /上櫃熱門股第 2 名/);
    assert.match(text, /整家券商合計/); assert.match(text, /買量前五/); assert.match(text, /賣量前五/);
    assert.match(text, /190,000 股/); assert.match(text, /10\.25%/);
    assert.match(text, /0\.50 個百分點/); assert.match(text, /集保總人數/);
    assert.match(text, /融券賣出成交 12 張/); assert.match(text, /借券賣出成交 32 張/);
    const usage = text.match(/上櫃融資融券使用率排行第 8，公布使用率 ([0-9.]+%)/);
    assert.ok(usage); assert.equal(usage[1], text.match(/融資使用率\s+([0-9.]+%)\s+按融資餘額與限額計算/)[1]);
    assert.equal(await p.locator('#sh').innerText(), '');
    await p.locator('#short-history summary').click();
    assert.match(await p.locator('#sh').innerText(), /關掉/);
    await p.locator('#tb-fund').click();
    const fund = p.locator('#tp-fund');
    await fund.getByText('同業比較（含本公司）').click();
    assert.match(await fund.innerText(), /上櫃半導體業/);
    assert.match(await fund.innerText(), /2026 年第 3 季末/);
    await fund.getByText('查看資產與負債金額').click();
    assert.match(await fund.innerText(), /流動資產/);
    await verify();
    await page('s-2330/chip');
    assert.doesNotMatch(await chip.innerText(), /上櫃熱門股|買量前五|賣量前五/);
    assert.match(await chip.innerText(), /這期沒有可用資料/);
    await page('inst');
    const market = p.locator('#market-activity'), brokers = market.locator('[data-activity-brokers]');
    await market.locator(':scope > summary').click();
    assert.match(await market.innerText(), /合計買超 9\.00 億元/);
    assert.match(await market.innerText(), /占上櫃成交股數 30\.00%/);
    await brokers.locator('summary').click();
    await brokers.locator('[data-brokers]').getByText('甲券商', { exact: false }).first().waitFor();
    assert.match(await brokers.innerText(), /共 1 筆/);
    await brokers.locator('select').selectOption('branches');
    await brokers.locator('input').fill('9991');
    const results = await brokers.locator('[data-brokers]').innerText();
    assert.match(results, /共 2 筆/); assert.match(results, /甲券商中山二 9991/);
    assert.doesNotMatch(results, /<br>|<small>/);
    await verify();
    await brokers.locator('input').fill('找不到的券商');
    assert.match(await brokers.innerText(), /共 0 筆/); assert.match(await brokers.innerText(), /換個名稱/);
    await market.locator('summary').filter({ hasText: '持股比率前 20 名' }).click();
    assert.match(await market.innerText(), /原表未附資料日/); await verify();
    await page('etf');
    const sort = p.locator('#tb [data-sort="fee"]'), first = p.locator('#tb tbody tr').first();
    await sort.click(); assert.equal(await first.getAttribute('data-go'), '#s-006208');
    await sort.click(); assert.equal(await first.getAttribute('data-go'), '#s-0050');
    await verify();
    await page('s-0050');
    await p.locator('summary').filter({ hasText: 'ETF 月報' }).click();
    const month = await p.locator('#tp-top').innerText();
    assert.match(month, /0\.01345%/); assert.match(month, /12,000 戶/);
    assert.match(month, /不能當年費率/); await verify();
    await page('macro');
    assert.match(await p.locator('#view').innerText(), /0\.20 個百分點/);
    await history('money', '2026-10', /2025-12/);
    await history('gdp', '2026 年第 3 季', /61,700\.00 億元/);
    await page('s-us-AAPL');
    assert.equal(await p.locator('#tb-chip').count(), 0);
    assert.match(await p.locator('#tp-top').innerText(), /年增 \+5\.00%/);
    await history('statements', '2026-11-15', /2025-11-15/);
    assert.equal(await p.locator('[data-series="statements"] a[href*="sec.gov/Archives"]').count(), 0);
    await page('about/data');
    const about = await p.locator('#view').innerText();
    const stamp = new Date(generatedAt).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', hour12: false }).replace(/\s/g, ' ');
    assert.ok(about.includes('收盤資料日為 ' + asOf));
    assert.ok(about.replace(/\s/g, ' ').includes('本次更新於台北時間 ' + stamp + ' 開始'));
    assert.match(about, /補充的籌碼及市場統計\s*每隔至少 6 小時/);
    assert.match(about, /ETF 月報、台灣總經、SEC 營收\s*每隔至少 24 小時/);
    assert.deepEqual(away, []);
    console.log(size, '上櫃券商、借券、集保、同業、償債、上市缺值、上櫃法人與同碼據點查詢、ETF 排序及月報、總經和 SEC 換年均通過');
    await c.close();
  }
} finally { await stop(); }
