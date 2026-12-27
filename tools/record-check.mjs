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
// 用真的下載鈕與交易表單。每次確認前，另一頁只改一項，不能被舊備份蓋過。
async function restore(size) {
  const price = S.rows.find(r => r[S.cols.indexOf('id')] === '2330')[S.cols.indexOf('c')];
  const tx = [{ ...STATE.tx[0], i: 'buy1', q: 1, fee: 0, d: S.asOf, p: Math.round(price) }];
  const state = { tx, al: STATE.al, set: { fm: false }, fee: { off: 1 }, notes: [], memo: {}, 'ink.2330': [], 'kc.day': {} };
  const c = await open(layout(size), { state });
  // 讓示意交易在任何測試日期都能編輯，避開表單的未來日期檢查。
  await c.clock.setFixedTime(new Date(S.asOf + 'T15:00:00+08:00'));
  c.setDefaultTimeout(20000);
  const a = await c.newPage(), b = await c.newPage(), errors = [watch(a), watch(b)];
  const get = k => a.evaluate(k => JSON.parse(localStorage.getItem('dd.' + k)), k);
  const put = (k, v) => b.evaluate(([k, v]) => { localStorage['dd.' + k] = JSON.stringify(v); }, [k, v]);
  assert.equal(await visit(a, 'set/data', 20000), false);
  assert.equal(await visit(b, 'watch/al', 20000), false);
  const [file] = await Promise.all([a.waitForEvent('download'), a.click('#dl')]), chunks = [];
  for await (const chunk of await file.createReadStream()) chunks.push(chunk);
  await a.click('summary:has-text("還原備份")');
  const buffer = Buffer.concat(chunks);
  await a.setInputFiles('#bf', { name: 'test.json', mimeType: 'application/json', buffer });
  await a.waitForSelector('#ro button');
  const blocked = async k => {
    const value = await get(k);
    await a.click('#ro button');
    assert.deepEqual(await get(k), value, k + ' 必須保留另一頁的修改');
    assert.deepEqual(await get('al'), STATE.al.slice(1), '不能還原其中一部分');
    assert.equal(await a.locator('#ro button').count(), 0);
    assert.match(await a.innerText('#toast'), /已有變動.*檢查/);
  };
  await b.click('#al li:has(a[href="#s-2330"]) [data-ad]'); await blocked('al');
  await a.click('#rs');
  assert.equal(await visit(b, 'log', 20000), false);
  await b.click('[data-e="buy1"]');
  await b.waitForFunction(() => typeof document.getElementById('ti')?.stock === 'function');
  await b.fill('#tq', '12'); await b.click('dialog button.main');
  await b.waitForSelector('#tq', { state: 'detached' });
  assert.equal((await get('tx'))[0].q, 12); await blocked('tx');
  await a.click('#rs'); await b.fill('#f-off', '0.6'); await b.click('#fee button.main');
  assert.equal((await get('fee')).off, 0.6); await blocked('fee');
  if (size === '390') {
    const change = async (k, v) => { await a.click('#rs'); await put(k, v); await blocked(k); };
    await change('notes', [{ i: 'note1', k: 'note', b: '測試', d: S.asOf }]);
    await change('memo', { 2330: { stop: 10 } });
    await change('set', { ...await get('set'), color: 'cb' });
    await change('kc.day', { ma: true });
    await change('ink.2330', [{ id: 'h1', t: 'h', a: { d: S.asOf, p: 100 } }]);
    const old = data => a.fill('#bk', JSON.stringify({ app: 'ddstock', v: 1, data }));
    await old({ wl: ['2330'] }); await change('wl', ['2603']);
    await put('tx', []); await old({ pos: [{ id: '2330', shares: 1, cost: 50, stop: 40 }] });
    await change('memo', { 2330: { stop: 20 } }); await change('tx', [{ ...tx[0], q: 12 }]);
    await a.click('#rs'); assert.match(await a.innerText('#ro'), /舊版持股/);
    assert.equal(await a.locator('#ro button').count(), 0);
    assert.equal((await get('tx'))[0].q, 12); assert.equal((await get('memo'))['2330'].stop, 20);
    await old({ tx: [{ ...tx[0], i: 'a1' }] }); await a.click('#rs');
    assert.match(await a.innerText('#ro'), /無法讀取/); assert.equal(await a.locator('#ro button').count(), 0);
    assert.equal((await get('tx'))[0].q, 12);
    // 反過來，這台舊版持股還沒轉入時也不能讓新交易藏掉它。
    const pending = [{ id: '2330', shares: 12, cost: 50, stop: 40 }];
    await put('tx', []); await put('pos', pending); await old({ tx }); await a.click('#rs');
    assert.match(await a.innerText('#ro'), /未轉入的舊版持股/);
    assert.equal(await a.locator('#ro button').count(), 0);
    assert.deepEqual(await get('pos'), pending); assert.deepEqual(await get('tx'), []);
    await put('pos', []); await put('tx', [{ ...tx[0], q: 12 }]);
    await a.fill('#bk', buffer.toString());
  }
  // 已重新檢查後，只改畫面暫存或檔案裡沒有的資料，不會覆寫就不該擋。
  await a.click('#rs'); await put('wide', 1); await put('cap', 5000);
  await a.click('#ro button'); await a.waitForSelector('#gs');
  assert.equal((await get('tx'))[0].q, 1); assert.deepEqual(await get('al'), STATE.al);
  assert.equal(await get('cap'), 5000); assert.equal(await get('wide'), 1);
  assert.deepEqual(errors, [[], []]); await c.close();
  console.log('通過 ' + size + ' 的兩頁還原保護、無關變動和重新確認');
}
// 兩個裝置各自補記同一批股利，先用記憶體模擬已連結的私人儲存空間。
async function twicePosted(size, changed = false) {
  const event = (i, t, q, p) => ({ i, t, id: '2330', d: '2026-01-06', q, p, n: '自動補記', u: 10 });
  const account = prefix => [
    { ...event('buy1', 'buy', 10, 100), d: '2026-01-05', n: '' },
    event(prefix + 'div', 'div', 10, 2), event(prefix + 'stk', 'stk', 2, 0),
  ];
  const tx = account('mine'), uid = 'example';
  const c = await open(layout(size), { h: 844, state: { tx, sync: { uid, base: {} } } });
  c.setDefaultTimeout(18000);
  await c.addInitScript(([uid, tx]) => {
    const head = { g: 'one', n: 0, d: JSON.stringify({ app: 'ddstock', v: 1, data: { tx }, t: {} }) };
    const db = new Map([['sync', head]]);
    const doc = k => ({
      async get() { return { exists: db.has(k), data: () => structuredClone(db.get(k)) }; },
      async set(v) { db.set(k, structuredClone(v)); },
      async acquire() { return { acquired: true }; },
    });
    window.claude = { use: async name => name === 'db' ? { collection: () => ({ doc }) } : { id: async () => uid } };
    window.remote = () => JSON.parse(db.get('sync').d).data.tx;
    window.revise = () => {
      const remote = window.remote(); remote[1].p = 3;
      db.set('sync', { g: 'two', n: 0, d: JSON.stringify({ app: 'ddstock', v: 1, data: { tx: remote }, t: {} }) });
    };
  }, [uid, account('away')]);
  const page = await c.newPage(), errors = watch(page);
  try {
    assert.equal(await visit(page, 'acct', 18000), false);
    await page.waitForSelector('#oneEvent');
    const get = () => page.evaluate(() => [JSON.parse(localStorage['dd.tx']), window.remote()]);
    assert.deepEqual((await get()).map(rows => rows.map(x => x.i)), [['buy1', 'minediv', 'minestk'], ['buy1', 'awaydiv', 'awaystk']]);
    assert.match(await page.innerText('#view'), /2330 2026-01-06 配股/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    if (changed) await page.evaluate(() => window.revise());
    await page.click('#oneEvent');
    if (changed) {
      await page.getByText(/確認前有紀錄變動/).waitFor();
      assert.equal(await page.locator('#oneEvent').count(), 0);
      assert.deepEqual((await get()).map(rows => rows.find(x => x.t === 'div').p), [2, 3]);
      await page.click('#allEvents');
      assert.deepEqual((await get()).map(rows => rows.length), [3, 3]);
      await page.click('#allEvents');
    }
    await page.waitForSelector('#allEvents', { state: 'detached' });
    for (const rows of await get()) {
      assert.equal(rows.filter(t => t.t === 'buy').length, 1);
      assert.equal(rows.filter(t => t.t === 'div').reduce((sum, t) => sum + t.q * t.p, 0), changed ? 50 : 20);
      assert.equal(rows.filter(t => t.t === 'stk').length, changed ? 2 : 1);
    }
    assert.deepEqual(errors, []);
    console.log('通過', size, changed ? '雲端更新後再次確認，明選保留不同的兩筆' : '兩台離線補記股利，合併相同項目');
  } finally { await c.close(); }
}

try {
  await twicePosted('390'); await twicePosted('360:xl:easy:light', true); await twicePosted('1280');
  for (const size of ['390', '360:xl:easy:light', '1280']) await restore(size);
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
  await go(a, 'set/data'); await a.click('summary:has-text("還原備份")');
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
