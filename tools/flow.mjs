// npm run demo && npm run flow。用獨立的瀏覽器操作示意資料，外部連線由 browser.mjs 擋掉。
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { canSave } from '../web/core/backup.js';
import { layout, start } from './browser.mjs';

const t0 = Date.now(), { base, open, watch, stop } = await start();
try {
  const ctx = await open(layout('390'), { state: { hi: 1, set: { fm: false } } });
  ctx.setDefaultTimeout(5000);
  const p = await ctx.newPage(), errors = watch(p);
  // 固定在示意資料最後一天收盤後，跨年仍看得到「今年已實現」，模擬單也還沒成交。
  await p.clock.setFixedTime(new Date('2026-12-24T16:00:00+08:00'));
  const el = s => p.locator(s), click = s => el(s).click(), fill = (s, v) => el(s).fill(String(v));
  const visible = (s, text) => el(s).filter({ hasText: text }).waitFor({ state: 'visible' });
  const tab = name => click(`#tabs a[href="#${name}"]`);
  // 1.8.0 起「更多」收在左上角的選單裡
  const more = async name => { await click('#menu'); await click('#drawer a[href="#more"]'); await click(`#view a[href="#${name}"]`); };
  const submit = () => click('dialog[open] button.main');
  const stock = async (field, code) => {
    await p.waitForFunction(id => typeof document.getElementById(id)?.stock === 'function', field);
    await fill('#' + field, code);
    await click(`#${field}-l button[data-id="${code}"]`);
  };
  async function step(action, run) {
    try {
      await run();
      assert.deepEqual(errors, []);
      console.log('✓ ' + action);
    } catch (e) {
      throw new Error(`${action}（${p.url()}）${errors.join('、')}`, { cause: e });
    }
  }

  await step('開啟 390 寬的示意持股頁（請先跑 npm run demo）', async () => {
    await p.goto(base + '#hold');
    await visible('#notice', '示意資料');
    await el('#first').waitFor();
    assert.equal(await p.evaluate(() => innerWidth), 390);
  });

  // 買進手續費 100，平均成本 (200 × 354 + 100) / 200 = 354.5。
  // 賣一半的已實現損益 = 36,500 − 52 手續費 − 109 稅 − 35,450 成本 = 889。
  const holding = (id, text) => visible(`#hl article:has(a[href="#s-${id}/my"]) small`, text);
  const half = async () => {
    await holding('2303', /^100 股，成本 354\.5$/);
    await visible('#out .kpis > div:has-text("今年已實現") b', /^\+889$/);
  };
  await step('1 買進聯電 200 股，核對股數和含手續費的成本', async () => {
    await click('#add');
    await stock('ti', '2303');
    await fill('#td', '2026-12-23');
    await fill('#tq', 200);
    await fill('#tp', 354);
    await submit();
    await click('dialog[open]:has(#ps) [data-close]'); // 先不填買進後的計畫
    await holding('2303', /^200 股，成本 354\.5$/);
  });
  await step('1 賣一半，核對剩下的股數、成本和今年已實現損益', async () => {
    await click('[data-act="sell"][data-id="2303"]');
    await fill('#td', '2026-12-24');
    await fill('#tq', 100);
    await fill('#tp', 365);
    await submit();
    await half();
  });
  const sale = el('#out tbody tr').filter({ hasText: '賣出 100 股' });
  await step('1 從交易紀錄刪掉賣出那筆，確認只剩買進', async () => {
    await click('.sub a[href="#log"]');
    await sale.locator('[data-e]').click();
    await click('dialog[open] [value="drop"]');
    await visible('summary', '最近刪除的 1 筆');
    assert.equal(await sale.count(), 0);
    await visible('#out tbody tr', '買進 200 股');
    await visible('#out p:has-text("已實現")', /賣出 0 筆，已實現 0 元/);
  });
  await step('1 復原剛刪掉的賣出紀錄，回持股頁再核對', async () => {
    await el('summary').filter({ hasText: '最近刪除' }).click();
    await click('li:has-text("聯電 賣出 100 股") [data-b]');
    await sale.waitFor();
    await tab('hold');
    await half();
  });

  await step('2 一次貼三行持股，指出中間那行股數錯誤', async () => {
    await click('#many');
    await click('#pp');
    await ctx.grantPermissions(['clipboard-write'], { origin: base });
    await p.evaluate(() => navigator.clipboard.writeText('0050 1張 105\n2330 錯誤 2000\n2317,30,1500'));
    await p.keyboard.press('ControlOrMeta+v');
    await visible('#pr', '看懂 2 檔');
    await visible('#pr .serious', '2330 錯誤 2000：股數或成本看不懂');
  });
  await step('2 加入兩筆正確的持股，錯的那筆不能加入', async () => {
    await submit();
    await holding('0050', /^1,000 股，成本 105\.0$/);
    await holding('2317', /^30 股，成本 1,500$/);
    // 看不懂的那一行留在視窗裡讓人改，不能默默丟掉
    assert.match(await el('dialog .oops').innerText(), /已加入 2 筆/); assert.match(await el('#pp').inputValue(), /2330/); await el('dialog [data-close]').click();
    await half();
    assert.equal(await el('#hl article').count(), 3);
    assert.equal(await el('#hl a[href="#s-2330/my"]').count(), 0);
  });

  const group = el('#gs [data-g]').filter({ hasText: '測試群組' });
  const order = async ids => {
    // 牆（預設）是一格一張圖，清單是一列一檔，兩種都要照同樣的順序
    await el('#out .wall a[data-w], #out tbody tr[data-go]').first().waitFor();
    assert.deepEqual(await el('#out .wall a[data-w], #out tbody tr[data-go]').evaluateAll(rows => rows.map(r => r.dataset.go || '#s-' + r.dataset.w)), ids.map(id => '#s-' + id));
  };
  await step('3 加聯電到自選', async () => {
    await tab('watch');
    await stock('ai', '2303');
    await order(['2303']);
  });
  await step('3 建立新群組，加入台積電', async () => {
    await click('#gs [data-x="new"]');
    await fill('#nm', '測試群組');
    await click('#gt button.main');
    await stock('ai', '2330');
    await order(['2330']);
  });
  await step('3 把聯電移到新群組，確認原群組清空', async () => {
    await click('#gs [data-g="0"]');
    await click('#gt [data-x="edit"]');
    await el('li[data-id="2303"] [data-mv]').selectOption({ label: '測試群組' });
    await visible('#out', '這個群組還沒有股票');
    await group.click();
    await order(['2330', '2303']);
  });
  await step('3 用鍵盤把聯電往上移一格，重新整理後順序不變', async () => {
    await click('#gt [data-x="edit"]');
    await el('li[data-id="2303"] [data-grip]').press('ArrowUp');
    await click('#gt [data-x="done"]');
    await order(['2303', '2330']);
    await p.reload();
    await order(['2303', '2330']);
  });
  await step('3 設定聯電漲到 400 元提醒', async () => {
    await stock('ax', '2303');
    await click('#alf > button');
    await fill('#bp', 400);
    await submit();
    await visible('#al li:has(a[href="#s-2303"])', '漲到 400');
  });
  await step('3 刪掉到價提醒，確認清單是空的', async () => {
    await p.getByRole('button', { name: '刪除提醒：聯電漲到 400', exact: true }).click();
    await visible('#al', '還沒有設定提醒');
  });
  await step('3 把 K 線牆改成週線，再回清單', async () => {
    // 還原後會自動進自選頁並寫入設定，用非預設週期才能抓到設定遺失。
    await click('#gt [data-v="wall"]');
    await click('#gt [data-u="W"]');
    await el('#gt [data-u="W"][aria-pressed="true"]').waitFor();
    await click('#gt [data-v="list"]');
    await order(['2303', '2330']);
  });

  const saved = el('#sets [data-my]').filter({ hasText: '低風險測試' });
  await step('4 把選股的風險上限從 50 分改為 37 分', async () => {
    await tab('pick');
    await click('[data-set="safe"]');
    await visible('#tags', '風險分數 50分 以下');
    await click('#edit');
    const risk = p.getByLabel('風險分數的數值', { exact: true });
    await risk.fill('37');
    await risk.press('Tab');
    await visible('#tags', '風險分數 37分 以下');
  });
  await step('4 存成自己的組合，再切回原條件', async () => {
    await click('#save');
    await fill('#sn', '低風險測試');
    await submit();
    await saved.waitFor();
    await click('[data-set="safe"]');
    await visible('#tags', '風險分數 50分 以下');
  });
  await step('4 重新整理後選回自己的組合，核對儲存的條件', async () => {
    await p.reload();
    await saved.click();
    await visible('#tags', '風險分數 37分 以下');
    assert.equal(await saved.getAttribute('aria-pressed'), 'true');
  });
  await step('4 刪除自己的選股組合，重新整理後也要消失', async () => {
    await click('#sets [data-del]');
    await saved.waitFor({ state: 'detached' });
    await p.reload();
    await el('[data-set="safe"]').waitFor();
    assert.equal(await saved.count(), 0);
  });

  // 比對所有可備份欄位，連刪除標記、順序和修改時間也要一樣。不比對捲動位置等裝置暫存。
  const records = async () => {
    const entries = await p.evaluate(() => Object.entries(localStorage).filter(([k]) => k.startsWith('dd.')));
    return Object.fromEntries(entries.map(([k, v]) => [k.slice(3), JSON.parse(v)]).filter(([k]) => canSave(k)));
  };
  const download = async () => {
    const [file] = await Promise.all([p.waitForEvent('download'), click('#view #dl')]);
    return { name: file.suggestedFilename(), mimeType: 'application/json', buffer: await readFile(await file.path()) };
  };
  let original, backup;
  await step('5 下載備份，確認包含剛才的交易、自選和所有可備份資料', async () => {
    await more('set'); await click('[data-tab="data"]');
    original = await records();
    assert.equal(original.tx.length, 4);
    assert.deepEqual(original.wls.g[1].ids, ['2303', '2330']);
    assert.equal(original.watch.unit, 'W');
    assert.deepEqual(original.al, []);
    backup = await download();
    assert.deepEqual(JSON.parse(backup.buffer).data, original);
  });
  await step('5 清除測試瀏覽器的全部紀錄，確認回到第一次使用', async () => {
    await click('#cl');
    await p.getByRole('button', { name: '確定清除，救不回來' }).click();
    await el('#hi').waitFor();
    assert.deepEqual(await records(), {});
  });
  await step('5 選取剛下載的檔案還原，比對全部可備份紀錄', async () => {
    await more('set'); await click('[data-tab="data"]');
    await p.getByText('還原備份', { exact: true }).click();
    await el('#bf').setInputFiles(backup);
    await visible('#ro', '自選 2 檔、買賣與股利紀錄 4 筆');
    await click('#ro button.main');
    await group.waitFor();
    assert.deepEqual(await records(), original);
  });
  await step('5 核對還原後的自選、持股和重新下載的完整備份', async () => {
    await group.click();
    await order(['2303', '2330']);
    await tab('hold');
    await half();
    await more('set'); await click('[data-tab="data"]');
    assert.deepEqual(JSON.parse((await download()).buffer), JSON.parse(backup.buffer));
  });

  const pending = el('#out li').filter({ hasText: '聯電 買進 2 股，停損 350.0' });
  await step('6 在模擬帳戶下單，核對等待中的股數和停損價', async () => {
    await more('paper');
    await click('#go');
    await stock('pi', '2303');
    await fill('#ps', 350);
    await fill('#pq', 2);
    await submit();
    await pending.waitFor();
  });
  await step('6 取消模擬單，重新整理後確認沒有未成交的單', async () => {
    await p.reload();
    await pending.getByRole('button', { name: '取消' }).click();
    await el('#go').waitFor();
    await p.reload();
    await el('#go').waitFor();
    assert.equal(await el('#out [data-x]').count(), 0);
  });

  // 100 萬的 1% 可承擔 1 萬元。計入雙邊手續費和賣出稅，每股風險各為 10.54075 和 20.4965 元。
  await step('7 買進價 100、停損價 90，核對最多能買的股數', async () => {
    await tab('hold');
    await click('.sub a[href="#risk"]');
    await fill('#cap', 1000000);
    await fill('#ent', 100);
    await fill('#stp', 90);
    await visible('#res .price', /^948 股$/);
  });
  await step('7 只把停損價改成 80，股數要跟著降到 487 股', async () => {
    await fill('#stp', 80);
    await visible('#res .price', /^487 股$/);
  });

  await step('8 打開畫面設定', () => more('set'));
  const look = [['size', 'xl', '特大字'], ['mode', 'easy', '簡易版'], ['theme', 'light', '淺色'], ['color', 'us', '綠漲紅跌']];
  const option = (k, v) => el(`#view [data-look="${k}:${v}"]`);
  const applied = async (k, v) => {
    assert.equal(await option(k, v).getAttribute('aria-pressed'), 'true', k);
    assert.equal(await el('html').getAttribute('data-' + k), v, k);
  };
  for (const [k, v, name] of look) await step('8 切換成' + name, async () => {
    assert.equal(await option(k, v).getAttribute('aria-pressed'), 'false');
    await option(k, v).click();
    await applied(k, v);
  });
  await step('8 重新整理後，四項設定都要保留且生效', async () => {
    await p.reload();
    for (const [k, v] of look) await applied(k, v);
  });

  const pageAt = async (hash, heading) => {
    await p.waitForURL(base + '#' + hash);
    await visible('#view h1', heading);
  };
  await step('9 從自選清單點進聯電', async () => {
    await tab('watch');
    await group.click();
    await click('#out a[href="#s-2303"]');
    await pageAt('s-2303', '聯電 2303');
  });
  await step('9 上一頁回到自選股，順序不變', async () => {
    await p.goBack();
    await pageAt('watch', '自選股');
    await order(['2303', '2330']);
  });
  await step('9 下一頁回到聯電', async () => {
    await p.goForward();
    await pageAt('s-2303', '聯電 2303');
  });
  await step('9 新分頁直接打開帶台積電代號的網址', async () => {
    const direct = await ctx.newPage(), err = watch(direct);
    await direct.goto(base + '#s-2330');
    await direct.getByRole('heading', { name: '台積電 2330' }).waitFor();
    await direct.locator('#rec').waitFor();
    assert.deepEqual(err, []);
    await direct.close();
  });

  const dialog = el('dialog[open]');
  await step('10 開啟多檔持股視窗，Tab 和 Shift+Tab 在視窗內移動', async () => {
    await tab('hold');
    await click('#many');
    await el('dialog [data-close]:focus').waitFor();
    await p.keyboard.press('Tab');
    await el('dialog #pp:focus').waitFor();
    await p.keyboard.press('Shift+Tab');
    await el('dialog [data-close]:focus').waitFor();
  });
  await step('10 按 Esc 關閉視窗，焦點回到原按鈕', async () => {
    await p.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    await el('#many:focus').waitFor();
  });
  await step('10 再開一次，按視窗外的背景關閉', async () => {
    await click('#many');
    await dialog.waitFor();
    const box = await dialog.boundingBox();
    assert.ok(box.y > 20, '視窗上面沒有可點的背景');
    await p.mouse.click(box.x + box.width / 2, box.y / 2);
    await dialog.waitFor({ state: 'detached' });
    await el('#many:focus').waitFor();
  });
  await step('12 上面的「學習」打開買法比較，換市場和換錢的來源，結論跟著換；總經也連得過去', async () => {
    await tab('buy'); await visible('#view h1', '哪種買法最賺'); await el('#tabs a[data-t=learn][aria-current]').waitFor(); const say = () => el('#bw>p').first().textContent(), a = await say(); assert.match(a, /賺最多/); assert.equal(await el('#bw .tag').count(), 1, '賺最多的只能有一個');
    await click('#bm [data-v="2"]'); const b = await say(); assert.notEqual(b, a); await click('#bk [data-v="once"]'); await visible('#bw', '一次買完'); assert.equal(await el('#bw h3').count(), 0, '一筆錢不用挑日子'); await click('#ll [data-v="2"]'); await visible('#lo', '含股息');
    await more('macro'); await click('#view .links a[href="#buy"]'); await visible('#view h1', '哪種買法最賺');
  });
  await step('11 速報的小K 說市場情緒，點牠換一句；小盾說持股的狀況', async () => {
    await tab('home'); await visible('#pal-k', '市場情緒'); assert.match(await el('#pal-d .tag').textContent(), /^(危險|小心|還差一步|留意|目前沒事)$/); const was = await el('#pal-k .pal-t b').textContent();
    await click('#pal-k .sp'); assert.notEqual(await el('#pal-k .pal-t b').textContent(), was, '點了沒有換一句'); await click('#pal-k [data-nx]'); assert.equal(await p.evaluate(() => document.activeElement?.matches('[data-nx]')), true, '換一句之後，鍵盤的位置跑掉了');
  });
  await step('11 第一次打開的頁面會帶路，收起來就不再出現，設定可以再來一次', async () => {
    await more('trap'); await visible('.pal', '帶路'); await click('.pal [data-ok]'); await el('.pal').waitFor({ state: 'detached' }); await p.reload(); await visible('#view h1', '避雷名單'); await p.waitForTimeout(300); assert.equal(await el('.pal').count(), 0, '重新整理後又出現了');
    await more('set'); await click('#tpa'); await more('trap'); await visible('.pal', '帶路');
  });
  await step('11 在設定關掉小精靈，每一頁都不出現，也不留空白', async () => {
    await more('set'); await click('[data-look="pal:off"]'); await tab('home'); await visible('.lamp h1', '燈'); assert.equal(await el('.pal:visible, .pals:visible, .perch:visible').count(), 0, '關掉之後還看得到'); await more('set'); await click('[data-look="pal:"]'); await tab('home'); await visible('#pal-k', '市場情緒');
  });
  // 1.19.0：說明隨時叫得出來；小視窗貼著底部、鍵盤打開時讓開；從主畫面打開時往下拉就更新
  await step('13 標題旁的「?」：按了馬上看到說明，速報和個股也有，再按一次收起來', async () => {
    await tab('home'); await click('.lamp h1 .ask'); await visible('.lamp .pal-detail', '資金的幾成'); await click('.lamp h1 .ask'); await el('.lamp .pal').waitFor({ state: 'detached' }); assert.ok(!(await p.title()).includes('?'), '問號跑進標題');
    await p.goto(base + '#s-2330'); await click('h1 .ask'); await visible('.pal-detail', '會賠多少'); await click('.pal .pal-x'); assert.equal(await el('h1 .ask').getAttribute('aria-expanded'), 'false');
  });
  await step('13 手機的小視窗貼著底部，鍵盤打開時移到鍵盤上面，按鈕都按得到', async () => {
    await tab('hold'); await click('#add'); const at = () => p.evaluate(() => { const r = document.querySelector('dialog[open]').getBoundingClientRect(); return [r.left, innerWidth - r.right, innerHeight - r.bottom, r.top].map(Math.round); });
    await p.waitForFunction(() => document.querySelector('dialog[open]')?.getAnimations().length === 0); const a = await at(); assert.deepEqual(a.slice(0, 3), [0, 0, 0]); assert.ok(a[3] >= 20);
    await p.evaluate(() => document.documentElement.style.setProperty('--kb', '300px')); const b = await at(); assert.equal(b[2], 300); assert.ok(b[3] >= 20, '上面被推出畫面'); await el('dialog[open] button.main').scrollIntoViewIfNeeded(); assert.ok(await el('dialog[open] button.main').isVisible());
    await p.evaluate(() => document.documentElement.style.setProperty('--kb', '0px')); await click('dialog[open] [data-close]');
  });
  await step('13 從主畫面打開，在最上面往下拉就更新；拉太短、橫著滑、不在最上面都不算', async () => {
    const q = await ctx.newPage(), oops = watch(q); let n = 0; await q.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true })); q.on('request', r => { if (r.url().includes('/market.json')) n++; });
    await q.goto(base + '#home'); await q.waitForSelector('.lamp h1'); await q.waitForSelector('#pull', { state: 'attached' });
    const pull = (dx, dy) => q.evaluate(([dx, dy]) => { const t = document.querySelector('.lamp h1'), go = (type, x, y) => t.dispatchEvent(new globalThis.TouchEvent(type, { bubbles: true, touches: type === 'touchend' ? [] : [new globalThis.Touch({ identifier: 1, target: t, clientX: x, clientY: y })] })); go('touchstart', 200, 200); for (let i = 1; i <= 8; i++) go('touchmove', 200 + dx * i / 8, 200 + dy * i / 8); const word = document.querySelector('#pull').innerText; go('touchend'); return word; }, [dx, dy]);
    n = 0; assert.match(await pull(0, 80), /往下拉更新/); await pull(240, 30); await q.evaluate(() => scrollTo(0, 300)); await pull(0, 260); await q.waitForTimeout(200); assert.equal(n, 0, '不該更新的時候更新了');
    await q.evaluate(() => scrollTo(0, 0)); await q.waitForFunction(() => scrollY === 0); assert.match(await pull(0, 260), /放開就更新/); await q.locator('#pull', { hasText: '已經是最新' }).waitFor(); assert.ok(n >= 1, '沒有去問有沒有新資料'); await q.locator('#pull').waitFor({ state: 'hidden' });
    // 收盤資料換新了：整頁重新載入
    await q.route('**/market.json', async r => { const a = await r.fetch(), j = await a.json(); await r.fulfill({ json: { ...j, generatedAt: 'new' } }); }); const again = q.waitForEvent('load'); await pull(0, 260); await again; assert.deepEqual(oops, []); await q.close();
  });
} finally {
  await stop();
}
const seconds = (Date.now() - t0) / 1000;
assert.ok(seconds <= 90, `操作測試用了 ${seconds} 秒，超過 90 秒`);
console.log(`390 寬度：13 個流程全部通過（${seconds.toFixed(2)} 秒）`);
