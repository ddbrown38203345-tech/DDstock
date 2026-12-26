// 示意資料的速報、持股與選股。先完成 npm run demo 再 node tools/priority.mjs
import assert from 'node:assert/strict';
import { start, layout, STATE } from './browser.mjs';

const { base, open, visit, watch, stop } = await start();
try {
  for (const [mode, off] of [['360:xl:easy:light', []], ['390', []], ['1280', []]]) {
    const c = await open(layout(mode), { state: { ...STATE, set: { ...STATE.set, off } }, h: 844 }), p = await c.newPage(), errors = watch(p);
    p.setDefaultTimeout(6000);
    assert.equal(await visit(p, 'home'), false);
    await p.waitForFunction(() => !document.querySelector('#hw')?.textContent.includes('正在檢查'));
    const card = p.locator('.priority a[href="#s-2330/my"]');
    assert.equal(await card.count(), 1, mode + ' 首頁有停損連結');
    const rect = await card.boundingBox();
    assert.ok(rect.y >= 0 && rect.y + rect.height < 760, mode + ' 急件應在第一屏');
    assert.match(await card.innerText(), /碰到停損/);
    assert.equal(await p.locator('#hw').getByText(/碰到停損|跌破停損還抱著/).count(), 0);
    assert.equal(await p.locator('.kpis').getByText('未實現損益').count(), off.length ? 0 : 1);
    await card.click(); await p.waitForSelector('#my h3'); assert.ok(p.url().endsWith('#s-2330/my'));
    assert.equal(await visit(p, 'hold'), false);
    await p.waitForSelector('.priority');
    assert.ok((await p.locator('.priority a').first().boundingBox()).y < 760);
    assert.deepEqual(errors, []);
    console.log(mode + ' 急件可見、能開計畫、顯示設定有效'); await c.close();
  }
  const c = await open(layout('390'), { state: { hi: 1 } }), p = await c.newPage();
  assert.equal(await visit(p, 'home'), false);
  assert.equal(await p.locator('.priority').count(), 0);
  assert.equal(await p.locator('.lamp').count(), 1);
  console.log('空帳本不顯示急件'); await c.close();
  // 用同一次按鍵開啟「存成我的選股」，核對存進去的是剛輸入的值。
  for (const mode of ['390', '1280']) {
    const ctx = await open(layout(mode)), page = await ctx.newPage(), errors = watch(page);
    page.setDefaultTimeout(9000);
    assert.equal(await visit(page, 'pick'), false);
    for (const s of ['#edit', '#add', '[data-f="pe"]']) await page.click(s);
    const field = page.getByLabel('本益比的數值', { exact: true }), result = page.locator('#out h2').first();
    const old = await result.innerText();
    await field.fill('15');
    const now = await result.innerText();
    assert.notEqual(now, old);
    assert.equal(await field.evaluate(el => el === document.activeElement), true);
    assert.equal(await page.locator('.conds .cl').last().innerText(), now.match(/找到 (.+? 檔)/)[0].replace('找到', '剩'));
    await page.click('#save');
    assert.equal(await page.locator('#sn').count(), 1);
    await page.fill('#sn', '測試上限');
    await page.click('dialog button.main');
    assert.equal(await page.evaluate(() => JSON.parse(localStorage['dd.scr']).find(x => x.n === '測試上限')?.c.find(x => x.f === 'pe')?.v), 15);
    await field.fill(''); await field.blur();
    assert.equal(await field.inputValue(), '15');
    await page.getByLabel('本益比的比較方式', { exact: true }).selectOption('in');
    await field.fill('20'); await field.blur();
    assert.equal(await field.inputValue(), '15');
    assert.equal(await page.getByLabel('本益比的上限', { exact: true }).inputValue(), '20');
    assert.deepEqual(errors, []);
    console.log(mode, old, '→', now, '輸入即更新、第一次點擊存檔、空值還原、上下限對調'); await ctx.close();
  }
  // 故意把族群清單留到離開自選後才回來，確定不會替已卸下的搜尋欄綁定事件。
  const late = await open(layout('390')), tab = await late.newPage(), problems = watch(tab);
  let release;
  const paused = new Promise(resolve => { release = resolve; });
  await tab.route(url => url.origin === new URL(base).origin && url.pathname.endsWith('/themes.json'), async route => {
    await paused; await route.continue();
  });
  try {
    const pending = tab.waitForRequest(req => new URL(req.url()).pathname.endsWith('/themes.json'));
    assert.equal(await visit(tab, 'watch'), false); await pending;
    await tab.waitForSelector('#ai', { state: 'attached' });
    assert.equal(await visit(tab, 'i-TWII'), false);
    assert.equal(await tab.locator('#ai').count(), 0);
    release();
    await tab.evaluate(async () => {
      const url = window.performance.getEntriesByType('resource').find(r => new URL(r.name).pathname.endsWith('/lookup.js')).name;
      await (await import(url)).finderOf();
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    assert.deepEqual(problems, []);
    assert.equal(await visit(tab, 'watch'), false);
    await tab.waitForFunction(() => typeof document.querySelector('#ai')?.stock === 'function');
    await tab.fill('#ai', '2330');
    assert.equal(await tab.evaluate(() => document.querySelector('#ai').stock()?.id), '2330');
    assert.deepEqual(problems, []);
    console.log('切頁後才收到查詢資料不報錯，回自選仍能搜尋');
  } finally { release(); await late.close(); }
} finally { await stop(); }
