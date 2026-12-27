// G32。npm run demo 後執行 node tools/chart-speed.mjs。
// --stress 只量 26 張副圖，--normal 只量一般上限 4 張，--compare 只驗並排，--shots 附照片到 shots/。
// 只用本機示意資料和獨立瀏覽器。測速不改 UI 的四張上限，另外灌滿二十六張。
import assert from 'node:assert/strict';
import { start, layout } from './browser.mjs';
import { PANELS } from '../web/core/panels.js';
const shots = process.argv.includes('--shots');
const modes = ['--stress', '--normal', '--compare'].filter(m => process.argv.includes(m));
assert.ok(modes.length <= 1, '全部都跑時不帶參數');
const run = m => !modes.length || modes.includes(m);
const { base, open, visit, watch, stop } = await start();
const middle = a => a.toSorted((x, y) => x - y)[Math.floor(a.length / 2)];
const shot = (p, name) => shots && p.screenshot({ path: `shots/g32-${name}.png` });
const frames = p => p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));

// 不同頁面（個股、指數、族群）提供不同種類的副圖。給同一張測試圖所有所需欄位。
async function stress(normal = false) {
  const ctx = await open(layout('1440'), { h: 900, state: {} });
  const p = await ctx.newPage(), errors = watch(p), all = PANELS.map(a => a.id);
  assert.equal(all.length, 26);
  const ids = normal ? ['vol', 'f', 't', 'kd'] : all;
  await p.route(base + 'g32', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><link rel="stylesheet" href="styles.css"><div id="test"></div></html>' }));
  await p.goto(base + 'g32');
  await p.evaluate(async ids => {
    const { kchart } = await import('./kchart.js');
    const bars = [];
    for (let d = Date.UTC(2019, 0, 1); bars.length < 1500; d += 864e5) {
      const day = new Date(d); if ([0, 6].includes(day.getUTCDay())) continue;
      const i = bars.length, close = 90 + i / 100 + 7 * Math.sin(i / 25) + 2 * Math.cos(i);
      bars.push([day.toISOString().slice(0, 10), close + Math.sin(i), close + 1.5, close - 1.5, close, (i % 37 + 1) * 30]);
    }
    const chip = Object.fromEntries(['f', 't', 'd', 'm', 'sh', 'wt', 'tbr', 'fut', 'temp', 'br', 'ad', 'hl']
      .map((k, j) => [k, bars.map((_, i) => Math.round(100 * Math.sin(i / 25 + j)) + (j > 2 ? 110 : 0))]));
    const big = bars.filter((_, i) => i % 5 === 0).map(([day], i) => [day, 60 + i % 10, 50 + i % 7]);
    const dots = Array.from({ length: 39 }, (_, i) => ({
      id: 't' + i, t: 'l', a: { d: bars.at(-130 + i)[0], p: 97 + i / 3 }, b: { d: bars.at(-46 + i)[0], p: 101 + i / 4 },
    }));
    localStorage['dd.ink.G32'] = JSON.stringify(dots);
    localStorage['dd.kc.stock'] = JSON.stringify({ panels: ids, snap: false, span: {}, bar: true });
    kchart(document.querySelector('#test'), { key: 'G32', bars, big, chip, ref: bars.map(b => b[4] + 40) });
    // 留足二十六個副圖的高度，每一張實際建圖，不只切換二十六次。
    if (ids.length === 26) document.querySelector('.kc-plot').style.height = '2460px';
  }, ids);
  await frames(p);
  assert.equal(ids.length, normal ? 4 : 26); assert.deepEqual(await p.locator('.kc-ph select').evaluateAll(a => a.map(s => s.value)), ids);
  const plot = p.locator('.kc-plot'), lines = () => p.evaluate(() => JSON.parse(localStorage['dd.ink.G32']));
  const regions = await plot.locator('canvas').evaluateAll(cs => {
    const boxes = cs.map(c => c.getBoundingClientRect()).filter(r => r.width > 300 && r.height > 32);
    return new Set(boxes.map(r => Math.round(r.top))).size;
  });
  assert.ok(regions >= ids.length + 1, '主圖與每一張副圖都要有畫布和足夠高度');
  await p.locator('[data-tool=h]').click();
  await plot.evaluate(e => e.scrollIntoView({ block: 'start' }));
  const box = await plot.boundingBox(), x = Math.round(box.x + (box.width - 80) / 2), y = Math.round(box.y + 100);
  await p.mouse.click(x, y);
  assert.equal((await lines()).length, 40); assert.equal((await lines()).at(-1).t, 'h');
  const session = await ctx.newCDPSession(p);
  await session.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await p.evaluate(() => {
    const now = () => window.performance.now(), state = window.stats32 = { start: Infinity };
    const draw = t => { if (t >= state.start) state.frames.push(t); requestAnimationFrame(draw); };
    requestAnimationFrame(draw);
    new window.PerformanceObserver(list => {
      for (const t of list.getEntries()) if (t.startTime >= state.start) state.tasks.push(t.duration);
    }).observe({ entryTypes: ['longtask'] });
    state.begin = () => { state.frames = []; state.tasks = []; state.start = now(); };
  });
  async function drag(dy, dx) {
    await p.mouse.move(x, y + dy); await p.mouse.down();
    await frames(p);
    await p.evaluate(() => window.stats32.begin());
    await p.mouse.move(x + dx, y + 22 - dy, { steps: 24 });
    await p.mouse.up(); await frames(p);
    const ms = await p.evaluate(() => window.performance.now() - window.stats32.start);
    await p.waitForTimeout(150);
    const { tasks, frames: f } = await p.evaluate(() => {
      const { tasks, frames, start } = window.stats32;
      window.stats32.start = Infinity;
      return { tasks: tasks.filter(Boolean), frames: frames.map(t => t - start) };
    });
    const gaps = f.filter(t => t <= ms).map((t, i) => i ? t - f[i - 1] : t);
    assert.ok(gaps.length > 1);
    return { ms, interval: middle(gaps), worst: Math.max(...gaps), tasks: tasks.length, longest: Math.max(0, ...tasks) };
  }
  for (const [label, locked] of [['拖線', false], ['平移', true]]) {
    if (locked) await p.locator('[data-do=lock]').click();
    await plot.evaluate(e => e.scrollIntoView({ block: 'start' })); await frames(p);
    const rounds = [];
    const atCenter = async () => {
      await p.mouse.move(x - 5, y + 8); await p.mouse.move(x, y + 8); await frames(p);
      return p.locator('.kc-read span').first().innerText();
    };
    for (let n = 0; n < 6; n++) {
      const before = (await lines()).at(-1).a.p, day = locked ? await atCenter() : null;
      const result = await drag(n % 2 ? 22 : 0, locked ? n % 2 ? -160 : 160 : 100);
      const after = (await lines()).at(-1).a.p;
      assert.equal(before === after, locked, '拖線應改變線的價格，平移不應修改畫線');
      if (locked) assert.notEqual(await atCenter(), day, '平移後同一個位置必須顯示另一個日期');
      if (n) rounds.push(result); // 第一趟只預熱
    }
    const med = k => +middle(rounds.map(r => r[k])).toFixed(1);
    console.log(label, `4 倍降速，40 條線、${ids.length} 張副圖，24 步 × 5 趟`, JSON.stringify(rounds.map(r => Math.round(r.ms))));
    console.log(`中位數：全程 ${med('ms')} ms、幀距 ${med('interval')} ms、最長幀距 ${med('worst')} ms、長工作 ${med('tasks')} 次、最長工作 ${med('longest')} ms（只計 50 ms 以上）`);
  }
  await session.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  assert.deepEqual(errors, []); await ctx.close();
}

async function compare() {
  const ctx = await open(layout('1280'), { state: { set: { veil: '1' } }, h: 1070 });
  await ctx.addInitScript(() => {
    sessionStorage['dd.trail'] = JSON.stringify(['2330', '2454']);
    // 不只看資訊列，也把元件實際畫到座標軸上的十字線日期留下來比對。
    const axis = window.axis32 = {}, proto = window.CanvasRenderingContext2D.prototype, paint = proto.fillText;
    proto.fillText = function (label, ...args) {
      const result = paint.call(this, label, ...args);
      if (/^\d{4}\/\d{2}\/\d{2}$/.test(label)) {
        if (this.canvas.closest('.kc-other')) axis.right = label;
        if (this.canvas.closest('.kc-plot')) axis.left = label;
      }
      return result;
    };
  });
  const p = await ctx.newPage(), errors = watch(p);
  p.setDefaultTimeout(10000);
  assert.equal(await visit(p, 's-2330/k'), false);
  const toggle = p.locator('[data-do=pair]'), left = p.locator('.kc-plot'), right = p.locator('.kc-other');
  const resize = async width => { await p.setViewportSize({ width, height: 942 }); await frames(p); };
  const mark = async () => p.locator('[data-g=focus]').getAttribute('datetime');
  const read = async () => p.locator('[data-g=peer]').innerText();
  const dates = await p.evaluate(async () => (await (await import('./util.js')).loadK('2330')).bars.map(b => b[0]));
  const endOfWeek = d => {
    const x = new Date(d); x.setUTCDate(x.getUTCDate() + 5 - x.getUTCDay());
    return dates.findLast(t => t <= x.toISOString().slice(0, 10));
  };
  const checkAxes = async (day, week) => {
    await frames(p);
    assert.deepEqual(await p.evaluate(() => window.axis32), { left: day.replaceAll('-', '/'), right: week.replaceAll('-', '/') }, '左右兩張圖的底部日期');
  };
  const noOverflow = async () => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const center = async () => { await p.locator('.kc').evaluate(e => e.scrollIntoView({ block: 'center' })); await frames(p); };
  await center(); await shot(p, 'desktop');
  assert.ok(await toggle.isVisible(), '1280 寬可以選擇並排');
  assert.ok((await toggle.boundingBox()).height >= 44, '並排開關要容易點');
  assert.equal(await right.isVisible(), false);
  await toggle.click(); await center();
  assert.ok(await right.isVisible());
  assert.equal(await right.locator('canvas').count() > 0, true);
  const q = await left.boundingBox(), r = await right.boundingBox();
  assert.ok(q.x + q.width <= r.x && Math.abs(q.y - r.y) <= 1, '兩張圖並排，不重疊');
  assert.ok(await p.locator('[data-peer=W][aria-pressed=true]').isVisible());
  await left.press('End');
  for (let i = 1; i <= 8; i++) {
    await left.press('ArrowLeft');
    const d = dates.at(-1 - i);
    assert.equal(await mark(), d, '鍵盤移動十字線');
    assert.equal(await p.locator('[data-g=peer]').getAttribute('data-end'), endOfWeek(d), '週中也要落在同週');
  }
  await p.mouse.move(q.x + q.width * .45, q.y + 130);
  await frames(p); await noOverflow();
  const picked = await mark();
  assert.ok(dates.includes(picked) && picked < dates.at(-9));
  assert.equal(await p.locator('[data-g=peer]').getAttribute('data-end'), endOfWeek(picked));
  await checkAxes(picked, endOfWeek(picked));
  await shot(p, 'day-week');
  await p.mouse.move(r.x + r.width * .48, r.y + 150); await frames(p);
  const back = await mark();
  assert.ok(back !== picked && back < dates.at(-1));
  assert.equal(back, endOfWeek(back), '週線反查最後一個交易日');
  await checkAxes(back, back);
  assert.ok((await p.locator('.kc-read').innerText()).includes(back.replaceAll('-', '/')));
  await p.locator('[data-peer=M]').click(); await left.press('Home'); await frames(p);
  assert.equal(await mark(), dates[0]);
  const firstMonth = dates.findLast(d => d.slice(0, 7) === dates[0].slice(0, 7));
  assert.equal(await p.locator('[data-g=peer]').getAttribute('data-end'), firstMonth);
  await checkAxes(dates[0], firstMonth);
  await p.mouse.move(r.x + r.width * .55, r.y + 130); await frames(p);
  const month = await mark();
  assert.equal(month, dates.findLast(d => d.slice(0, 7) === month.slice(0, 7)), '月線反查該月最後一個交易日');
  await checkAxes(month, month);
  for (const u of ['W', 'M', 'D']) {
    await p.locator(`[data-unit=${u}]`).click(); await frames(p);
    assert.ok(await right.isVisible()); assert.ok((await read()).includes('收'));
    assert.notEqual(await p.locator('[data-peer][aria-pressed=true]').getAttribute('data-peer'), u);
    assert.equal(await mark(), dates.at(-1)); await noOverflow();
  }
  // 拖動期間、放開以後都實際讀取畫面上的線。不能只改到儲存資料，畫面卻沒跟著動。
  await p.locator('[data-do=snap]').click(); await p.locator('.kc-fav [data-tool=h]').click();
  const rect = await left.boundingBox(), x = Math.round(rect.x + 160), y = Math.round(rect.y + 100);
  const painted = top => left.locator('.kc-sheet').evaluate((sheet, top) => {
    const { width } = sheet;
    const { data } = sheet.getContext('2d').getImageData(0, top - 3, width, 7);
    for (let j = 0; j < 7; j++) {
      let pixels = 0;
      for (let i = 0; i < width; i++) if (data[4 * (j * width + i) + 3]) pixels++;
      if (pixels > width * .9) return true;
    }
    return false;
  }, top);
  await p.mouse.click(x, y); await frames(p);
  assert.ok(await painted(100), '水平線顯示在落筆位置');
  await p.mouse.down(); await p.mouse.move(x, y + 45, { steps: 4 }); await frames(p);
  assert.ok(await painted(145) && !await painted(100), '放開前就應看到新位置');
  await p.mouse.up(); await frames(p);
  assert.ok(await painted(145), '放開後線留在新位置');
  await p.locator('[data-do=undo]').click(); await frames(p);
  assert.ok(!await painted(145), '復原時也要清掉畫面上的線');
  await p.locator('[data-do=snap]').click();
  await p.locator('[data-do=full]').click();
  await p.locator('.kc-head [data-nav="1"]').click();
  await p.waitForURL('**/#s-2454/k');
  await p.locator('.kc.full .kc-other canvas').first().waitFor();
  assert.match(await p.locator('.kc-head').innerText(), /2454/);
  assert.match(await right.getAttribute('aria-label'), /2454/);
  assert.equal(await right.locator('canvas').count() > 0, true);
  await p.locator('[data-do=exit]').click(); await frames(p);
  for (const w of [1279, 390, 360]) {
    await resize(w); assert.equal(await toggle.isVisible(), false);
    assert.equal(await right.locator('canvas').count(), 0);
    assert.equal(await right.isVisible(), false); await noOverflow();
    if (w < 760) {
      const second = await p.locator('.kc-read>span').nth(1).innerText();
      assert.match(second, /^收 /, '桌機縮到手機，日期後應先顯示收盤');
    }
    if (w === 390) { await center(); await shot(p, 'mobile'); }
  }
  await resize(1440); assert.ok(await toggle.isVisible());
  assert.ok(await right.isVisible()); await toggle.click();
  assert.equal(await right.locator('canvas').count(), 0); await noOverflow();
  assert.deepEqual(errors, []);
  console.log('日、週、月雙向十字線、鍵盤、畫線拖曳與復原、全螢幕換股票、1279 以下收起、恢復和關閉，均通過');
  await ctx.close();
}

try {
  if (run('--stress')) await stress();
  if (run('--normal')) await stress(true);
  if (run('--compare')) await compare();
} finally { await stop(); }
