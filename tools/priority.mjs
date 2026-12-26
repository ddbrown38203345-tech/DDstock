// 示意資料的速報、持股與選股。先完成 npm run demo 再 node tools/priority.mjs
import assert from 'node:assert/strict';
import { start, layout, STATE } from './browser.mjs';

const { open, visit, watch, stop } = await start();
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
} finally { await stop(); }
