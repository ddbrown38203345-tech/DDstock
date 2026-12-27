// 同頁記帳、另一頁更正股數時重算可買額度。只用本機示意行情與全新的假帳。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { start, layout } from './browser.mjs';

const data = name => JSON.parse(readFileSync(new URL('../web/data/' + name + '.json', import.meta.url)));
const m = data('market'), s = data('stocks');
assert.equal(m.demo, true);
const rows = s.rows.map(r => Object.fromEntries(s.cols.map((k, i) => [k, r[i]])));
const first = rows.find(r => r.c > 148 && r.c < 155 && r.act === 'watch' && r.core && !r.sp && !r.id.startsWith('0'));
assert.ok(first && m.light.max === 30, '請使用 npm run demo 的完整示意行情');
const expected = Math.floor((3000 - 13 * first.c) / 213);
const { open, visit, watch, stop } = await start();
try {
  for (const mode of ['390', '360:xl:easy:light', '1280']) {
    const c = await open(layout(mode), { state: { tx: [], cap: 10000, memo: { [first.id]: { stop: 148, u: 1 } }, hi: 1, set: { fm: false } } });
    const a = await c.newPage(), b = await c.newPage(), errors = [watch(a), watch(b)];
    c.setDefaultTimeout(12000);
    const pick = async (id, price, stopPrice) => {
      await a.fill('#sid', id);
      await a.click(`#sid-l [data-id="${id}"]`);
      await a.fill('#ent', String(price));
      await a.fill('#stp', String(stopPrice));
    };
    const send = async p => {
      await p.locator('dialog[open] button.main').click();
      if (await p.locator('dialog .oops').getByText(/差很多|休市日|週末/).count()) await p.locator('dialog[open] button.main').click();
      await p.locator('dialog[open]').waitFor({ state: 'hidden' });
    };
    const amount = async n => a.locator('#res .price').filter({ hasText: new RegExp('^' + n + ' 股$') }).waitFor();
    assert.equal(await visit(a, 'risk'), false);
    await pick(first.id, 150, 148);
    await amount(13);
    await a.click('#res [data-do=buy]');
    await a.waitForFunction(() => !!document.querySelector('#ti')?.stock?.());
    await a.fill('#td', m.asOf);
    await send(a);
    await a.locator('#res').getByText('這次不要買').waitFor();
    assert.match(await a.innerText('#res'), /已從單檔上限扣除/);
    await pick('2404', 213, 210);
    await amount(expected);
    assert.equal(await visit(b, 'log'), false);
    await b.locator('[data-e]').first().click();
    await b.waitForFunction(() => !!document.querySelector('#ti')?.stock?.());
    await b.fill('#tq', '80');
    await send(b);
    await a.locator('#res').getByText('總資金好像填錯了').waitFor();
    assert.equal(await a.locator('#res .price').count(), 0);
    await a.reload();
    await a.locator('#res').getByText('總資金好像填錯了').waitFor();
    assert.equal(await a.evaluate(() => Number(localStorage['dd.cap'])), 10000);
    assert.deepEqual(errors, [[], []]);
    console.log(mode, '買 13 股，同檔剩 0 股，第二檔剩', expected, '股。另一頁改記 80 股時會停算，重整與帳本一致。');
    await c.close();
  }
} finally { await stop(); }
