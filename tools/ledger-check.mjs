// 本機示意資料的交易更正。使用獨立瀏覽器內容，絕不連到正式網站或使用真實帳本。
import assert from 'node:assert/strict';
import { readFileSync, mkdirSync } from 'node:fs';
import { start, layout } from './browser.mjs';

assert.equal(JSON.parse(readFileSync(new URL('../web/data/market.json', import.meta.url))).demo, true);
const buy = { i: 'a123456789123', d: '2026-12-23', t: 'buy', id: '2330', q: 10, p: 100, fee: 20, tax: 0, n: '', u: 1 };
const sell = { ...buy, i: 'b123456789123', d: '2026-12-24', t: 'sell', q: 20, p: 110, tax: 6, u: 2 };
const { open, visit, stop, watch } = await start();
const shots = process.argv.includes('--shots');
if (shots) mkdirSync('shots', { recursive: true });
try {
  for (const mode of ['390', '360:xl:easy:light', '1280']) {
    const c = await open(layout(mode), { state: { tx: [buy, sell], hi: 1, set: { fm: false } }, h: 844 });
    const p = await c.newPage(), errors = watch(p);
    p.setDefaultTimeout(9000);
    const records = () => p.evaluate(() => JSON.parse(localStorage['dd.tx']));
    const edit = async row => {
      await p.locator(`[data-e="${row.i}"]`).click();
      await p.waitForFunction(() => !!document.querySelector('#ti')?.stock?.());
    };
    const send = async () => {
      await p.locator('dialog[open] button.main').click();
      if (await p.locator('dialog .oops').getByText(/差很多|休市日|週末/).count()) await p.locator('dialog[open] button.main').click();
    };
    const snap = async label => {
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      if (shots) await p.screenshot({ path: 'shots/' + mode.replaceAll(':', '_') + '-sale-' + label + '.png' });
    };
    assert.equal(await visit(p, 'log'), false);
    const note = p.locator('#out .alert').filter({ hasText: '整筆未計入' });
    assert.match(await note.innerText(), /當時只有 10 股/);
    const gain = p.locator('#out > p').filter({ hasText: '已實現' }).locator('.num').first(); // 1.8.0 起總數寫在交易紀錄最上面那一句，勝率和習慣在績效頁
    assert.equal(await gain.innerText(), '0');
    assert.deepEqual(await records(), [buy, sell]);
    await note.evaluate(e => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await snap('bad');
    await edit(sell);
    await p.fill('#tq', '5'); await p.fill('#td', '2026-12-22');
    await send();
    assert.match(await p.locator('dialog .oops').innerText(), /當時只有 0 股/);
    assert.deepEqual(await records(), [buy, sell]); await snap('date');
    await p.fill('#td', sell.d); await send();
    await p.locator('dialog').waitFor({ state: 'hidden' });
    await note.waitFor({ state: 'detached' });
    const corrected = await records();
    assert.equal(corrected.length, 2); assert.equal(corrected[1].q, 5);
    assert.equal(corrected[1].i, sell.i);
    await p.reload();
    await p.waitForSelector('#out tbody');
    assert.doesNotMatch(await p.locator('#out').innerText(), /未計入/);
    // 原 20 股的稅 6 元恰為自動值，改成 5 股要按 550 元的 0.3% 去尾重算。
    assert.equal(corrected[1].fee, 20); assert.equal(corrected[1].tax, 1);
    assert.equal(await gain.innerText(), '+19'); // 550 − 20 − 1 − 510
    await edit(sell);
    await p.locator('dialog details').filter({ has: p.locator('#tx') }).evaluate(d => { d.open = true; });
    await p.fill('#tx', '6'); await send();
    await p.locator('dialog').waitFor({ state: 'hidden' });
    await p.reload(); await p.waitForSelector('#out tbody');
    const manual = await records();
    assert.equal(manual[1].tax, 6);
    assert.equal(await gain.innerText(), '+14'); // 550 − 20 − 6 − 510，自己填的費稅才保留。
    await edit(buy); await p.fill('#tq', '4'); await send();
    assert.match(await p.locator('dialog .oops').innerText(), /賣出 5 股時只剩 4 股/);
    assert.deepEqual(await records(), manual);
    const other = await c.newPage();
    assert.equal(await visit(other, 'log'), false);
    await other.evaluate(() => { const t = JSON.parse(localStorage['dd.tx']); t[0].n = '另一分頁'; localStorage['dd.tx'] = JSON.stringify(t); });
    await p.locator('dialog [value="drop"]').click();
    assert.match(await p.locator('dialog .oops').innerText(), /另一頁有變動/);
    assert.equal((await records())[0].n, '另一分頁');
    assert.deepEqual(errors, []); await c.close();
    console.log(mode, '超賣不計、先賣後買不通過、更正後重整、修改股數與兩頁刪除保護通過');
  }
  // 同一個瀏覽器的兩個分頁。先讓兩頁都看到提示，再從另一頁處理。
  const first = { ...buy, d: '2025-01-02', q: 100 };
  const c = await open(layout('390'), { state: { tx: [first], memo: { '2317': { stop: 80, u: 1 } }, hi: 1, set: { fm: false } }, h: 844 });
  c.setDefaultTimeout(12000);
  const a = await c.newPage(), b = await c.newPage(), errors = [watch(a), watch(b)];
  const go = async (p, hash) => assert.equal(await visit(p, hash), false);
  const records = () => a.evaluate(() => JSON.parse(localStorage['dd.tx']));
  const dividends = async () => (await records()).filter(t => !t.x && t.t === 'div');
  await go(a, 'hold'); await go(b, 'perf');
  await a.click('#allin'); const added = await dividends();
  assert.equal(added.length, 2);
  await b.click('#allin');
  assert.deepEqual(await dividends(), added, '另一頁按一次補記，不能算兩次');
  await a.click('#toast button');
  assert.equal((await dividends()).length, 0);

  await go(a, 'hold'); await go(b, 'hold');
  await a.click('[data-ms="0"]'); await b.click('[data-ms="0"]');
  assert.equal((await dividends()).length, 1, '分開記也不能重複');
  await go(a, 'perf'); await go(b, 'log');
  // 先填好一筆另一檔的買進，等第一頁補記後才存。
  await b.click('#add'); await b.waitForFunction(() => !!document.querySelector('#ti')?.stock);
  await b.fill('#ti', '2317'); await b.click('#ti-l [data-id="2317"]');
  await b.fill('#td', buy.d); await b.fill('#tq', '20');
  await b.fill('#tp', String(JSON.parse(readFileSync(new URL('../web/data/s/2317.json', import.meta.url))).a.close));
  await a.click('#allin'); assert.equal((await dividends()).length, 2);
  await b.click('dialog[open] button.main');
  const other = (await records()).find(t => t.id === '2317');
  assert.equal(other?.q, 20);
  await a.click('#toast button');
  assert.equal((await dividends()).length, 1);
  assert.deepEqual((await records()).find(t => t.i === other.i), other, '復原補記不能刪掉別頁的買進');

  await go(a, 'log'); await go(b, 'log');
  const button = '[data-e="' + first.i + '"]';
  await a.click(button); await a.click('dialog [value="drop"]');
  assert.equal((await records())[0].x, 1);
  await b.click(button);
  assert.match(await b.innerText('#toast'), /已刪除/);
  assert.equal(await b.locator('dialog').count(), 0, '舊的修改按鈕不能復活已刪除的紀錄');
  assert.equal((await records())[0].x, 1);
  assert.deepEqual(errors, [[], []]); await c.close();
  console.log('兩頁補記不重複，復原不影響另一頁的買進，已刪除的交易不能從舊畫面改回來');
} finally { await stop(); }
