// 看圖工具的操作檢查：npm run draw。用滑鼠和手指真的畫一遍，核對存下來的內容；也檢查視窗會不會弄丟打好的字、同一筆會不會記兩次
// 先跑 npm run demo。加一個資料夾名稱可以留下截圖，例如 node tools/draw.mjs shots
import assert from 'node:assert/strict'; import { start, layout } from './browser.mjs'; import { TOOLS } from '../web/core/ink.js';
const { open, visit, stop, watch } = await start(), out = process.argv[2], get = (p, k) => p.evaluate(k => JSON.parse(localStorage['dd.' + k] || '[]'), k);

// 工具收在分組裡：這一組現在放的就是它就直接點，不是就打開那一組再選
const choose = async (p, t) => { const b = p.locator(`.kc-ink [data-tool="${t}"]`); if (await b.count()) return b.click(); await p.click(`.kc-ink [data-fly="${TOOLS[t].g}"]`); await p.click(`.kc-fly [data-tool="${t}"]`); };
const center = async p => { await p.locator('.kc-plot').evaluate(e => e.scrollIntoView({ block: 'center' })); await p.waitForTimeout(120); };

async function drawing(mode) {
  const c = await open(layout(mode), { h: mode === '1280' ? 900 : 844 }), p = await c.newPage(), err = watch(p); p.setDefaultTimeout(8000); await visit(p, 's-2330/k'); await p.waitForSelector('.kc-plot canvas');
  const ink = () => get(p, 'ink.2330'), last = async () => (await ink()).at(-1), shot = n => out && p.screenshot({ path: `${out}/${n}-${mode}.png` }), press = k => p.click(`[data-do=${k}]`);
  if (mode !== '1280') { await press('tools'); await press('bar'); } const plot = p.locator('.kc-plot'); await plot.evaluate(e => e.scrollIntoView({ block: 'center' })); await p.waitForTimeout(300);
  const box = async () => plot.boundingBox(), W = (await box()).width, X = f => f * (W - 70), tool = async t => { await choose(p, t); await center(p); }, set = async (pop, k) => { await p.click(`[data-pop=${pop}]`); await p.click(`[data-ink="${k}"]`); }, tap = async (x, y) => { const b = await box(); await p.mouse.click(b.x + x, b.y + y); await p.waitForTimeout(80); };
  const drag = async (x, y, x2, y2) => { const b = await box(); await p.mouse.move(b.x + x, b.y + y); await p.mouse.down(); await p.mouse.move(b.x + (x + x2) / 2, b.y + (y + y2) / 2); await p.mouse.move(b.x + x2, b.y + y2); await p.mouse.up(); await p.waitForTimeout(100); };

  await tool('l'); await tap(X(.1), 260); await tap(X(.5), 180); assert.equal((await last()).t, 'l', '連點兩下要畫得出趨勢線，不能被當成雙擊');
  await tool('c'); await tap(X(.3), 150); await tap(X(.7), 120); await tap(X(.5), 220); assert.ok((await last()).e, '平行通道要三個點');
  await tool('b'); await tap(X(.6), 80); await tap(X(.8), 200); assert.equal((await last()).t, 'b');
  await press('snap'); await tool('h'); await tap(X(.5), 100); await press('snap'); assert.equal((await last()).t, 'h');
  await tool('m'); await tap(X(.2), 90); await p.fill('.kc-write input', '跌破 <b>這裡</b> 就賣'); await p.click('.kc-write button:not([data-no])'); assert.equal((await last()).x, '跌破 <b>這裡</b> 就賣');
  await tool('p'); await tap(X(.75), 180); await tap(X(.75), 120); assert.match(await p.locator('.kc-tip').innerText(), /停損要比買進價低/); await tap(X(.75), 230); const box1 = await last(); assert.ok(box1.t === 'p' && box1.b.p < box1.a.p && box1.a.p < box1.e.p, '風險框：停損 < 買進 < 目標'); await shot('draw');

  await drag(X(.75), 230, X(.75), 260); const box2 = await last(); assert.ok(box2.b.p < box1.b.p && box2.a.p === box1.a.p, '拖停損只改停損'); await press('undo'); assert.deepEqual(await last(), box1, '復原'); await press('redo'); assert.deepEqual(await last(), box2, '重做');
  const n = (await ink()).length; await press('clear'); assert.equal((await ink()).length, 0); await press('undo'); assert.equal((await ink()).length, n, '清除全部也能復原');
  await tap(X(.05), 100); await set('k', 'k:b'); await set('w', 'w:3'); await set('s', 's:1'); const h = (await ink()).find(s => s.t === 'h'); assert.deepEqual([h.k, h.w, h.s], ['b', 3, 1], '顏色、粗細、線型'); await shot('look');
  await p.click('[data-ink=z]'); await drag(X(.05), 100, X(.05), 150); assert.equal((await ink()).find(s => s.t === 'h').a.p, h.a.p, '鎖住就拖不動'); await press('clear'); assert.equal((await ink()).length, 1, '鎖住的不會被清掉'); await press('undo');
  await press('hide'); await tap(X(.5), 180); assert.ok(await p.locator('.kc-float').isHidden(), '藏起來就點不到'); await press('hide'); await p.reload(); await p.waitForSelector('.kc-plot canvas'); assert.equal((await ink()).length, n, '重新整理後還在');
  // 趨勢線提醒用同一組實際畫出的日期和價格。重新整理後再到自選核對。
  const before = (await get(p, 'al')).length;
  await tool('l'); await plot.evaluate(e => e.scrollIntoView({ block: 'center' })); await p.waitForTimeout(300);
  await tap(X(.16), 171); await tap(X(.48), 160);
  const line = await last(), button = p.locator('[data-ink="line:0"]');
  const latest = await p.evaluate(async () => (await (await import('/util.js')).loadK('2330')).bars.at(-1)[0]);
  for (const s of (await ink()).filter(s => s.t === 'l' || s.t === 'c')) {
    for (const q of [s.a, s.b, s.e].filter(Boolean)) assert.equal(q.at, latest, '每個點都要記錄畫圖時最後一根日 K 的日期');
  }
  assert.match(await button.innerText(), /跌破時提醒我|突破時提醒我/);
  await shot('line-alert'); await button.click();
  const items = await get(p, 'al');
  assert.equal(items.length, before + 1); assert.equal(items.at(-1).p.split(':')[0], line.id);
  await p.reload(); await p.waitForSelector('.kc-plot canvas');
  assert.deepEqual(await last(), line); assert.deepEqual(await get(p, 'al'), items);
  // 選著同一條線切換週期、還原和對數，提示與存入的提醒都要跟著新圖。
  await tool('l'); await plot.evaluate(e => e.scrollIntoView({ block: 'center' })); await p.waitForTimeout(300);
  await tap(X(.12), 205); await tap(X(.63), 155);
  const selected = await last();
  const checkTip = async (adj, log) => {
    const expected = await p.evaluate(async ({ selected, adj, log }) => {
      const { loadK, n } = await import('/util.js'), { lineAlarms, linePrice } = await import('/core/alarm.js');
      const K = await loadK('2330'), close = K.bars.at(-1)[4];
      const [a] = lineAlarms('2330', selected, K, { unit: 'W', adj, log, close });
      return { label: (a.op === 'lineDn' ? '跌破' : '突破') + '時提醒我 ' + n(linePrice(a, { line: K, asOf: a.at }), 2), p: a.p };
    }, { selected, adj, log });
    assert.equal(await button.innerText(), expected.label, '提示應按目前的週期、還原和對數設定重算');
    return expected.p;
  };
  await p.click('[data-unit=W]'); await checkTip(true, false);
  await press('adj'); await checkTip(false, false);
  await press('log');
  const weekly = await checkTip(false, true);
  await button.click(); assert.equal((await get(p, 'al')).at(-1).p, weekly, '不必重選就能存下切換後的週線提醒');
  await visit(p, 'watch/al'); await p.waitForSelector('#al [data-ad]');
  assert.match(await p.locator('#al').innerText(), /日線趨勢線.*線價/);
  console.log(`✓ ${mode} 畫線、設提醒、重新整理還在`);
  assert.deepEqual(err, []); await c.close(); return `${mode} 畫線`;
}
// 每一種工具都用滑鼠畫一次，存下來的種類和點數要對；重新整理後一個都不能少
async function every() {
  const c = await open(layout('1280'), { h: 950 }), p = await c.newPage(), err = watch(p); p.setDefaultTimeout(8000); await visit(p, 's-2330/k'); await p.waitForSelector('.kc-plot canvas'); await center(p); await p.click('[data-do=snap]');
  const plot = p.locator('.kc-plot'), b = await plot.boundingBox(), W = b.width - 80, ink = () => get(p, 'ink.2330'); let n = 0;
  for (const [t, x] of Object.entries(TOOLS)) {
    if (['zm', 'r'].includes(t)) continue; await choose(p, t); const k = n++ % 6, at = i => [b.x + 60 + (k * 0.05 + i * 0.1) * W, b.y + [250, 170, 215, 130, 200, 160, 240][i % 7]];
    if (x.free) { await p.mouse.move(...at(0)); await p.mouse.down(); for (let i = 1; i < 5; i++) await p.mouse.move(...at(i), { steps: 3 }); await p.mouse.up(); }
    else { const P = t === 'p' ? [[0, 0], [0, 50]] : t === 'ps' ? [[0, 0], [0, -50]] : null, one = at(0); for (let i = 0; i < (x.many ? 4 : P ? 2 : x.points); i++) { await p.mouse.click(...(P ? [one[0] + P[i][0], b.y + 170 + P[i][1]] : at(i))); await p.waitForTimeout(25); } if (x.many) await p.click('[data-do=done]'); }
    if (await p.locator('.kc-write').isVisible()) { await p.fill('.kc-write input', '字'); await p.keyboard.press('Enter'); } await p.waitForTimeout(40);
    const l = await ink(); assert.equal(l.length, n, `${x.name}（${t}）沒有存下來`); assert.equal(l.at(-1).t, t); await p.keyboard.press('Escape');
  }
  await p.reload(); await p.waitForSelector('.kc-plot canvas'); assert.equal((await ink()).length, n); if (out) await p.screenshot({ path: `${out}/every.png` }); assert.deepEqual(err, []); await c.close(); return `${n} 種工具都畫得出來、存得住`;
}
// 專業看圖的其他操作：按住拖著畫、快捷鍵、複製貼上、右鍵選單、物件清單、圖表類型、版面、比較、重播、存圖
async function pro() {
  const c = await open(layout('1280'), { h: 950 }), p = await c.newPage(), err = watch(p); p.setDefaultTimeout(8000); await visit(p, 's-2330/k'); await p.waitForSelector('.kc-plot canvas'); await center(p);
  const plot = p.locator('.kc-plot'), ink = () => get(p, 'ink.2330'), saved = () => get(p, 'kc.stock'), menu = async t => { await p.locator('.kc-bar summary', { hasText: t }).click(); }, shut = () => p.keyboard.press('Escape'), b = await plot.boundingBox(), W = b.width - 80, go = (x, y) => p.mouse.move(b.x + x * W, b.y + y), hit = (x, y, o) => p.mouse.click(b.x + x * W, b.y + y, o), len = async (n, t) => assert.equal((await ink()).length, n, t);
  await choose(p, 'l'); await go(.2, 220); await p.mouse.down(); await go(.3, 200); await go(.4, 150); await p.mouse.up(); await p.waitForTimeout(80); await len(1, '按住拖一下就畫好一條'); await shut();
  await plot.focus(); await p.keyboard.press('Alt+h'); await hit(.5, 120); await len(2, 'Alt+H 水平線'); await p.keyboard.press('Control+c'); await p.keyboard.press('Control+v'); await len(3, '複製、貼上'); await p.keyboard.press('Delete'); await len(2, '刪除鍵'); await p.keyboard.press('Control+z'); await len(3, '復原'); await p.keyboard.press('Control+y'); await len(2, '重做'); await shut();
  await hit(.75, 300, { button: 'right' }); await p.waitForSelector('.kc-ctx:not([hidden])'); await shut(); assert.ok(await p.locator('.kc-ctx').isHidden());
  await menu('物件'); assert.equal(await p.locator('.kc [data-obj]').count(), 2, '物件清單'); await p.locator('.kc [data-at^="i:"]').first().click(); assert.ok((await ink()).some(s => s.i), '可以個別藏起來'); await shut();
  for (const t of ['o', 'ha', 'b', 'l', 's', 'a', 'z', 'c']) { await menu('圖表'); await p.check(`[data-type=${t}]`); await shut(); assert.equal((await saved()).type, t); assert.ok(await p.locator('.kc-plot canvas').count()); }
  for (let i = 0; i < 5; i++) { await menu('版面'); await p.click(`[data-set="${i}"]`); await shut(); } await menu('版面'); await p.fill('[data-g=setn]', '我的 <b>版面</b>'); await p.click('[data-do=saveset]'); assert.equal((await get(p, 'kt'))[0].n, '我的 <b>版面</b>'); assert.equal(await p.locator('[data-own] b').count(), 0, '名稱不能變成網頁元素'); await shut();
  await menu('指標'); for (const x of await p.locator('[data-over]').all()) await x.check(); await shut(); await menu('看趨勢'); for (const x of await p.locator('[data-auto]').all()) await x.check(); await shut(); assert.match(await p.locator('[data-g=check]').innerText(), /不是預測/); if (out) await p.screenshot({ path: `${out}/pro.png` });
  for (const u of ['W', 'M', 'D']) await p.click(`[data-unit=${u}]`); for (const k of ['pct', 'log', 'inv', 'inv', 'log', 'auto']) await p.click(`.kc-base [data-do=${k}]`); for (const x of await p.locator('[data-span]').all()) await x.click();
  await menu('比較'); await p.fill('[data-g=cmpq]', '鴻海'); await p.click('[data-do=addcmp]'); await p.waitForSelector('[data-uncmp]'); assert.match(await p.locator('.kc-ma').innerText(), /鴻海/); await p.fill('[data-g=cmpq]', '沒有這一檔啦'); await p.click('[data-do=addcmp]'); await p.waitForTimeout(150); assert.match(await p.locator('.kc-tip').innerText(), /找不到/); await p.click('[data-uncmp]'); await shut();
  await center(p); await p.click('[data-do=replay]'); await p.waitForTimeout(80); const q = await plot.boundingBox(); await p.mouse.click(q.x + W * .5, q.y + 200); await p.waitForTimeout(150); const day = () => p.locator('.kc-read').innerText(), d1 = await day(); await p.click('[data-do=trade]'); for (let i = 0; i < 4; i++) await p.click('[data-do=step]'); await p.waitForTimeout(80); assert.notEqual(await day(), d1, '重播往前走'); await p.click('[data-do=trade]'); assert.match(await p.locator('.kc-rep').innerText(), /%/); await p.click('.kc-rep [data-do=replay]'); assert.ok(await p.locator('.kc-rep').isHidden());
  const [file] = await Promise.all([p.waitForEvent('download'), p.click('[data-do=shot]')]); assert.match(file.suggestedFilename(), /^2330-\d{4}-\d\d-\d\d\.png$/); assert.deepEqual(err, []); await c.close(); return '拖著畫、快捷鍵、右鍵、版面、比較、重播、存圖';
}
async function finger() {
  const c = await open(layout('390'), { h: 844 }), p = await c.newPage(), err = watch(p); p.setDefaultTimeout(8000); await visit(p, 's-2330/k'); await p.waitForSelector('.kc-plot canvas'); await p.click('[data-do=tools]'); await p.click('[data-do=bar]'); await p.mouse.move(0, 0); await p.locator('.kc-plot').evaluate(e => e.scrollIntoView({ block: 'center' })); await p.waitForTimeout(300);
  const q = await p.locator('.kc-plot').boundingBox(), cd = await c.newCDPSession(p), t = (type, x, y) => cd.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: q.x + x, y: q.y + y }] }), last = async () => (await get(p, 'ink.2330')).at(-1);
  const day = () => p.locator('.kc-read').innerText(), now = await day(); await p.touchscreen.tap(q.x + 100, q.y + 150); await p.waitForTimeout(150); assert.notEqual(await day(), now, '點一下看那天的數值'); await p.touchscreen.tap(q.x + 100, q.y + 150); await p.waitForTimeout(150); assert.equal(await day(), now, '再點一次取消');
  await choose(p, 'p'); await center(p); await p.touchscreen.tap(q.x + 200, q.y + 150); await p.waitForTimeout(80); await p.touchscreen.tap(q.x + 200, q.y + 210); await p.waitForTimeout(150); const a = await last(), y = await p.evaluate(() => scrollY); await t('touchStart', 200, 210); for (const v of [215, 225, 240, 250]) await t('touchMove', 202, v); await t('touchEnd'); await p.waitForTimeout(200); assert.ok((await last()).b.p < a.b.p, '手指拖得動停損'); assert.equal(await p.evaluate(() => scrollY), y, '拖的時候頁面不能跟著捲');
  await p.click('[data-ink=plan]'); await p.waitForSelector('dialog #ps'); const b = await last(); assert.ok(Math.abs(+await p.inputValue('#ps') / b.b.p - 1) < 0.2 && +await p.inputValue('#pgo') > +await p.inputValue('#ps'), '停損和目標帶進計畫'); assert.deepEqual(err, []); await c.close(); return '手指拖曳、帶進計畫';
}
// 同一檔開兩個分頁：舊頁手上是舊的整張圖，存回去會蓋掉新頁剛畫的線
async function twoTabs() {
  const c = await open(layout('1280'), { h: 900 }), a = await c.newPage(), b = await c.newPage(), err = watch(a), err2 = watch(b), ids = async p => (await get(p, 'ink.2330')).map(s => s.id);
  const ready = async p => { await p.waitForSelector('.kc-plot canvas'); await p.locator('.kc-plot').evaluate(e => e.scrollIntoView({ block: 'center' })); await p.waitForTimeout(300); };
  const line = async (p, y) => { await p.bringToFront(); await choose(p, 'h'); const q = await p.locator('.kc-plot').boundingBox(); await p.mouse.click(q.x + 200, q.y + y); await p.waitForTimeout(150); };
  for (const p of [a, b]) { p.setDefaultTimeout(8000); await visit(p, 's-2330/k'); await ready(p); }
  await line(a, 90); const one = await ids(a); assert.equal(one.length, 1);
  await line(b, 150); assert.deepEqual(await ids(b), one, '舊頁不能蓋掉新頁畫的線'); assert.match(await b.locator('.kc-tip').innerText(), /請重新整理/);
  await b.reload(); await ready(b); await line(b, 150); const two = await ids(b); assert.deepEqual([two.length, two[0]], [2, one[0]], '重新整理後兩條都在');
  assert.deepEqual([...err, ...err2], []); await c.close(); return '兩個分頁輪流畫';
}
async function dialogs() {
  const c = await open(layout('390'), { h: 844 }), p = await c.newPage(), err = watch(p); p.setDefaultTimeout(8000); await p.route('**/data/k/2330.json', async r => { await new Promise(f => setTimeout(f, 700)); await r.continue(); }); await visit(p, 'hold'); await p.waitForSelector('#many');
  const n0 = (await get(p, 'tx')).length; await p.click('#add'); await p.waitForSelector('dialog #ti'); await p.fill('#ti', '2330'); await p.fill('#tq', '1000'); await p.fill('#tp', '2290'); const save = p.locator('dialog button.main').last(); await save.click(); await save.click({ force: true }).catch(() => {}); await p.waitForTimeout(1600); for (let i = 0; i < 3 && (await get(p, 'tx')).length === n0; i++) { await save.click(); await p.waitForTimeout(900); }
  assert.equal((await get(p, 'tx')).length, n0 + 1, '連按兩下只能記一筆'); await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  await p.click('#many'); await p.fill('#pp', '台積電 2330 1000 1850\n看不懂的一行'); const r = await p.locator('dialog').boundingBox(); await p.mouse.click(5, 5); await p.mouse.click(r.x + 4, r.y + 4); assert.ok(await p.locator('#pp').isVisible(), '打了字以後，點到旁邊不能關掉'); assert.match(await p.locator('#pr').innerText(), /1,000 股/);
  await p.click('dialog button.main'); await p.waitForTimeout(400); assert.equal(await p.inputValue('#pp'), '看不懂的一行', '看不懂的那行要留著'); assert.deepEqual(err, []); await c.close(); return '視窗、連按兩下、貼上';
}
async function typing() {
  const c = await open(layout('390'), { h: 844 }), p = await c.newPage(), err = watch(p); p.setDefaultTimeout(8000); await visit(p, 'news'); await p.click('[data-t=co]'); await p.click('#nq'); const cd = await c.newCDPSession(p);
  for (const text of ['ㄊ', 'ㄊㄞ', '台']) await cd.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length }); await cd.send('Input.insertText', { text: '台' }); await p.waitForTimeout(200); assert.equal(await p.inputValue('#nq'), '台', '注音組字不能亂掉'); assert.deepEqual(err, []); await c.close(); return '注音輸入';
}
try { const r = await Promise.allSettled([drawing('1280'), drawing('390'), every(), pro(), finger(), twoTabs(), dialogs(), typing()]); for (const x of r) console.log(x.status === 'fulfilled' ? `✓ ${x.value}` : `✗ ${x.reason?.message?.split('\n').slice(0, 6).join('\n  ')}`); if (r.some(x => x.status === 'rejected')) process.exitCode = 1; } finally { await stop(); }
