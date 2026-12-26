// 用同一個瀏覽器的兩個分頁重現自選、提醒與備份的衝突。全部是本機示意資料。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { start, layout, STATE } from './browser.mjs';

const read = name => JSON.parse(readFileSync('web/data/' + name + '.json', 'utf8'));
assert.ok(read('market').demo, '請先執行 npm run demo');
const S = read('stocks'), ids = S.rows.map(r => r[S.cols.indexOf('id')]).filter(x => x !== '2330').slice(0, 300);
assert.equal(new Set(ids).size, 300);
const single = { n: '觀察', ids: ['2330'] }, full = { n: '已滿', ids }, groups = (...g) => ({ cur: 0, g });
const { open, visit, watch, stop } = await start();
try {
  const c = await open(layout('390'), { h: 844, state: { wls: groups(single), al: STATE.al, hi: 1, cap: 5000, set: { fm: false } } });
  c.setDefaultTimeout(20000);
  const a = await c.newPage(), b = await c.newPage(), errors = [watch(a), watch(b)];
  const go = async (p, h) => { assert.equal(await visit(p, h, 20000), false, h); };
  const put = (k, v) => a.evaluate(([k, v]) => { localStorage['dd.' + k] = JSON.stringify(v); }, [k, v]);
  const get = k => a.evaluate(k => JSON.parse(localStorage['dd.' + k]), k);
  const pick = async name => {
    await a.waitForFunction(k => typeof document.getElementById(k)?.stock === 'function', name);
    await a.fill('#' + name, '2330'); await a.click('#' + name + '-l [data-id="2330"]');
  };
  const msg = async re => assert.match(await a.innerText('#toast'), re);
  const undo = '#toast button', inStock = '#my [data-ad]', inWatch = id => '#al li:has(a[href="#s-' + id + '"]) [data-ad]';
  await go(a, 's-2330/my'); await go(b, 'watch/al');
  await b.click(inWatch('2330')); await a.click(inStock); await msg(/已有變動/);
  assert.deepEqual(await get('al'), STATE.al.slice(1), '過時的 2330 按鈕不能刪除 2603');
  await b.click(undo); assert.deepEqual(await get('al'), STATE.al);
  await a.reload(); await a.click(inStock); await b.click(inWatch('2603'));
  assert.deepEqual(await get('al'), [], '點選的提醒移到前面仍可正確刪除');
  await a.click(undo); await msg(/已有變動/); assert.deepEqual(await get('al'), []);
  await put('al', STATE.al); await go(a, 'watch/al'); await go(b, 's-1101');
  await b.click('#bell'); await b.fill('#bp', '500'); await a.click(inWatch('2330')); await b.click('dialog button.main');
  await a.click(undo); await msg(/已有變動/); assert.deepEqual((await get('al')).map(x => x.id), ['2603', '1101']);
  await go(a, 's-2330'); await a.click('#wl'); await b.click('#wl'); await a.click(undo); await msg(/已有變動/);
  assert.deepEqual((await get('wls')).g[0].ids, ['1101']);
  await go(a, 'watch'); await a.click('[data-x="edit"]'); await a.click('[data-x="name"]'); await a.fill('#nm', '舊名稱');
  await b.click('#wl'); await a.click('#gt button.main'); await msg(/已有變動/);
  assert.deepEqual(await get('wls'), groups({ n: '觀察', ids: [] }));
  console.log('通過：提醒刪除、兩頁復原及改名');
  const original = groups({ n: '最安全優先', ids: ['2330'] });
  await put('wls', original); await go(a, 'pick'); await a.click('[data-ok="1"]');
  const chosen = await a.locator('#out tr[data-go]').evaluateAll(rows => rows.map(x => x.dataset.go.slice(3)));
  assert.ok(chosen.length && !chosen.includes('1101') && !chosen.includes('2330') && chosen.length <= 50);
  await a.click('#wl'); await b.reload(); await b.click('#wl'); await a.click('dialog [value="keep"]');
  assert.deepEqual((await get('wls')).g[0].ids, ['2330', '1101', ...chosen]);
  await a.click(undo); assert.deepEqual((await get('wls')).g[0].ids, ['2330', '1101']);
  await a.click('#wl'); await b.click('#wl'); await a.click('dialog [value="swap"]'); await msg(/已有變動/);
  assert.deepEqual(await get('wls'), original);
  await a.click('#wl'); await a.click('dialog [value="swap"]'); assert.deepEqual((await get('wls')).g[0].ids, chosen);
  await b.click('#wl'); await a.click(undo); await msg(/已有變動/);
  assert.deepEqual((await get('wls')).g[0].ids, [...chosen, '1101']);
  const listed = S.rows.map(r => r[S.cols.indexOf('id')]).filter(id => !chosen.includes(id)).slice(0, 301 - chosen.length);
  const many = groups({ n: '最安全優先', ids: listed });
  await put('wls', many); await a.click('#wl'); await a.click('dialog [value="keep"]');
  await msg(/300 檔/); assert.deepEqual(await get('wls'), many, '整批合併超額時，原群組和順序不變');
  console.log('通過：選股合併、取代與復原');
  await b.close();
  const move = groups(single, full); await put('wls', move); await go(a, 'watch'); await a.click('[data-x="edit"]');
  await a.selectOption('li[data-id="2330"] [data-mv]', '1'); await msg(/300 檔/); assert.deepEqual(await get('wls'), move);
  const only = groups(full); await put('wls', only); await a.reload();
  for (const h of ['watch', 'risk', 's-2330']) {
    await go(a, h);
    // 低速裝置重畫 300 檔可能比提示顯示時間久，從按下前就開始記錄實際出現的提示。
    await a.evaluate(() => {
      window.notices = [];
      new MutationObserver(records => {
        for (const r of records) for (const node of r.addedNodes) if (node.id === 'toast') window.notices.push(node.textContent);
      }).observe(document.body, { childList: true });
    });
    if (h === 'watch') await pick('ai');
    else if (h === 'risk') { await pick('sid'); await a.click('#res [data-do="wl"]'); }
    else await a.click('#wl');
    assert.deepEqual(await get('wls'), only, h);
    const notices = await a.evaluate(() => window.notices);
    assert.match(notices.join(' '), /300 檔/, h); assert.doesNotMatch(notices.join(' '), /已加入/, h);
  }
  const large = groups({ n: '已滿', ids: [...ids, '2330'] });
  const paste = wls => a.fill('#bk', JSON.stringify({ app: 'ddstock', v: 1, data: { wls, cap: 7000 } }));
  await go(a, 'set'); await a.click('summary:has-text("還原備份")');
  await paste(only); await a.click('#rs'); await a.waitForSelector('#ro button');
  await paste(large); assert.equal(await a.locator('#ro button').count(), 0, '換備份後不能沿用舊的確認鈕');
  await a.click('#rs'); assert.match(await a.innerText('#ro'), /300 檔/); assert.equal(await a.locator('#ro button').count(), 0);
  assert.equal(await get('cap'), 5000); assert.deepEqual(await get('wls'), only);
  await paste(only); await a.click('#rs'); await put('wls', original); await a.click('#ro button');
  await msg(/已有變動/); assert.equal(await get('cap'), 5000); assert.deepEqual(await get('wls'), original);
  await a.click('#rs'); await a.click('#ro button'); await a.waitForSelector('#gs'); await a.reload(); await a.waitForSelector('#gs');
  assert.equal(await get('cap'), 7000); assert.deepEqual(await get('wls'), only);
  assert.deepEqual(errors, [[], []]); await c.close();
  console.log('通過：第 301 檔、移動、超額備份與正常還原');
} finally { await stop(); }
