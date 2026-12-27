// npm run demo 後執行 node tools/journeys.mjs。八項操作各自從速報開始，在示意帳本量點擊和捲動。
// 例如 node tools/journeys.mjs 360 2 4 只測其中兩條路徑。node tools/journeys.mjs survey 另列各頁第一屏的小按鈕統計。
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { start, layout, STATE, PAGES } from './browser.mjs';
import { TOOLS } from '../web/core/ink.js';
import { SETS } from '../web/core/screen.js';

const widths = { 390: [844, '390'], 360: [800, '360:xx:pro:light'], 1280: [900, '1280'] };
const survey = process.argv[2] === 'survey', selected = process.argv.slice(survey ? 3 : 2), folder = 'shots/journeys';
assert.equal(JSON.parse(readFileSync(new URL('../web/data/market.json', import.meta.url), 'utf8')).demo, true, '只用示意資料，請先 npm run demo');
assert.ok(selected.every(v => Object.hasOwn(widths, v) || /^[1-8]$/.test(v)), '可指定 390、360、1280 和 1 到 8 的操作編號');
mkdirSync(folder, { recursive: true });
const { open, watch, visit, stop } = await start(), issues = [];
// 另列全站第一屏統計，含按鈕和用按鈕呈現的連結。固定選單另在操作流程檢查，不重複計算。
async function overview(w) {
  const [h, size] = widths[w], c = await open(layout(size), { h }), p = await c.newPage(), errors = watch(p);
  let total = 0, small = 0;
  const affected = [], notes = [], kinds = new Map();
  try {
    await p.clock.setFixedTime(new Date('2026-12-24T16:00:00+08:00'));
    for (const name of PAGES) {
      assert.equal(await visit(p, name), false, name + ' 卡在讀取');
      const counts = await p.evaluate(() => {
        const visible = e => {
          const b = e.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
          return b.width && b.height && e.contains(document.elementFromPoint(x, y));
        };
        const list = [...document.querySelectorAll('#view :is(button:not(:disabled),a.btn,[role=button])')].filter(visible);
        const fonts = new Set([...document.querySelectorAll('#view :is(small,.mute,p.info)')].filter(e => visible(e) && !e.closest('button,table,svg') && e.innerText.trim()).map(e => getComputedStyle(e).fontSize));
        const tiny = list.filter(e => { const b = e.getBoundingClientRect(); return b.width < 44 || b.height < 44; });
        const types = tiny.map(e => e.matches('.tm') ? '行內名詞' : e.closest('th') ? '表頭' : e.closest('.mon') ? '月曆' : e.closest('.seg') ? '切換' : e.closest('.kc') ? '看圖' : '其他');
        return [list.length, tiny.length, fonts.size, types];
      });
      total += counts[0]; small += counts[1];
      if (counts[1]) affected.push(name + '(' + counts[1] + ')');
      if (counts[2] > 2) notes.push(name + '(' + counts[2] + ')');
      for (const kind of counts[3]) kinds.set(kind, (kinds.get(kind) || 0) + 1);
    }
    assert.deepEqual(errors, []);
    console.log(w, PAGES.length + ' 頁', total + ' 個可見按鈕', small + ' 個未滿 44px', affected.length + ' 頁需留意', affected.join('、'));
    console.log(w, notes.length + ' 頁有三種以上說明字級', notes.join('、'));
    console.log(w, '小按鈕分布', Object.fromEntries(kinds));
  } finally { await c.close(); }
}
// 數字不輸出。獨立用既有的月損益函式，核對帳本和同額買 0050 的當月結果。
async function checkMonth(p) {
  const ok = await p.evaluate(async () => {
    const { load, loadK, fileOf, all, n } = await import('/util.js'), { mine } = await import('/book.js');
    const { monthly, versus, versusWord } = await import('/core/perf.js'), { live } = await import('/core/ledger.js'), { checkup } = await import('/checkup.js');
    const tx = mine.tx(), ids = [...new Set(live(tx).filter(t => t.t === 'buy').map(t => t.id))];
    const K = Object.fromEntries(await Promise.all(ids.map(async id => [id, await loadK(fileOf(id))])));
    const m = await load('market'), { H } = await checkup(await all(), { themes: (await load('themes')).themes, light: m.light });
    const r = versus(tx, K, await loadK('0050'), { fees: mine.fees(), fx: m.indices.find(x => x.k === 'TWD').c, cuts: H.cuts });
    const own = monthly(r.days).at(-1)[1], fund = monthly(r.days.map(([day, , value]) => [day, value])).at(-1)[1];
    const actual = [...document.querySelectorAll('#pfs .amt')].map(e => e.textContent);
    const [first, last] = [...document.querySelectorAll('#pfs p')].map(e => e.textContent);
    const money = v => (v < 0 ? '賠 ' : '賺 ') + n(Math.abs(v)) + ' 元';
    return [own, fund, own - fund].every((v, i) => actual[i] === n(Math.abs(v))) &&
      first.includes('你' + money(own)) && last.includes('會' + money(fund)) && last.includes(versusWord(own, fund));
  });
  assert.ok(ok, '當月賺賠或比較差額和每月資料不同');
}
async function measure(w, n) {
  const [h, size] = widths[w], blank = { hi: 1, cap: 1000000, set: {} };
  const c = await open(layout(size), { h, state: [1, 6, 8].includes(n) ? STATE : blank }), p = await c.newPage(), errors = watch(p);
  p.setDefaultTimeout(10000);
  let clicks = 0, scrolls = 0;
  const bad = new Set(), loc = s => p.locator(s).first(), check = (ok, why) => { if (!ok) bad.add(why); };
  const photo = async name => {
    // 只在拍照時把示意金額本身塗灰，讓背後帳本的灰塊留在彈窗下方。
    await p.screenshot({ path: folder + '/' + w + '-' + name + '.png', style: `
      .amt,.amtc,#out .als li>span{background:#777!important;color:transparent!important;text-shadow:none!important}
      :is(.amt,.amtc,#out .als li>span) *{visibility:hidden!important}
    ` });
  };
  // 中心點若在畫面外或被固定選單遮住，每次最多捲可見區的 70%。橫向選單和視窗內也算。
  const visible = async s => loc(s).evaluate(e => {
    const b = e.getBoundingClientRect(), at = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
    return !!(b.width && b.height && at && e.contains(at));
  });
  async function see(s) {
    await loc(s).waitFor();
    for (let i = 0; i < 30 && !await visible(s); i++) {
      const moved = await loc(s).evaluate(e => {
        const b = e.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
        const move = (box, pos, delta, size) => {
          const prev = box[pos]; box[pos] += Math.max(-size * 0.7, Math.min(delta, size * 0.7)); return box[pos] !== prev;
        };
        for (let box = e.parentElement; box && box !== document.body; box = box.parentElement) {
          const r = box.getBoundingClientRect(), style = getComputedStyle(box);
          if ((x < r.left || x > r.right) && /auto|scroll/.test(style.overflowX) && move(box, 'scrollLeft', x - r.left - r.width / 2, r.width)) return true;
          if ((y < r.top || y > r.bottom) && /auto|scroll/.test(style.overflowY) && move(box, 'scrollTop', y - r.top - r.height / 2, r.height)) return true;
        }
        return move(document.scrollingElement, 'scrollTop', y - innerHeight / 2, innerHeight);
      });
      if (!moved) break;
      scrolls++; await p.waitForTimeout(80);
    }
    assert.ok(await visible(s), s + ' 捲動後仍被遮住');
  }
  // 手指要 44px。電腦的看圖工具列照專業看圖軟體的密度，用滑鼠點 32px 就夠
  async function sizeCheck(s, min = w === 1280 && /data-(tool|fly|ink)/.test(s) ? 32 : 44) {
    const small = await p.locator(s).evaluateAll((es, min) => es.filter(e => {
      const b = e.getBoundingClientRect();
      return b.width > 0 && b.height > 0 && (b.width < min || b.height < min);
    }).length, min);
    check(!small, s + ` 可點範圍小於 ${min}px`);
  }
  async function click(s) {
    await see(s); await sizeCheck(s);
    await loc(s).click();
    clicks++;
  }
  async function type(s, v) { await click(s); await loc(s).fill(v); }
  async function stock(id) {
    await type('#q', id); await click('#hits a[href="#s-' + id + '"]');
    await loc('#vd .verdict').waitFor();
    const lines = await loc('.title>div:first-child>small').evaluate(e => e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight));
    check(lines <= 2, '公司分類在窄欄擠成多行');
  }
  try {
    await p.clock.setFixedTime(new Date('2026-12-24T16:00:00+08:00'));
    assert.equal(await visit(p, 'home'), false);
    assert.ok(await p.getByText('示意資料', { exact: false }).count(), '只可用示意資料');
    if (n === 1) {
      const urgent = '.priority a[href="#s-2330/my"]';
      await loc(urgent).waitFor();
      check(await visible(urgent), '第一屏看不到停損急件');
      await see(urgent);
      assert.match(await loc(urgent).innerText(), /停損/);
      await photo('home');
    } else if (n === 2) {
      await stock('2303'); await photo('stock');
      assert.match(await loc('#vd').innerText(), /本益比/);
      check(await visible('#calc'), '個股第一屏缺少試算入口');
      check(await loc('#calc').textContent() === '試算股數', '個股和風控的試算按鈕名稱不一致');
      if (!await loc('#calc').isVisible()) await click('#pv summary');
      await click('#calc');
      await loc('#res .price').waitFor();
      const { rows, cols } = JSON.parse(readFileSync(new URL('../web/data/stocks.json', import.meta.url), 'utf8')), item = rows.find(r => r[cols.indexOf('id')] === '2303');
      assert.equal(+await loc('#ent').inputValue(), +item[cols.indexOf('c')].toFixed(2));
      assert.equal(+await loc('#stp').inputValue(), item[cols.indexOf('stop')]);
      check(await visible('#res .price'), '進試算後還要找股數');
      await photo('risk'); await see('#res .price');
      assert.match(await loc('#res .price').innerText(), /[1-9][\d,]* 股/);
      check(/先不要買/.test(await loc('#res').innerText()), '從觀察股進試算時缺少先不要買的提示');
      check(/試算上限/.test(await loc('#res').innerText()), '觀察時的數字應標明只是試算上限');
      assert.match(await loc('#res').innerText(), /觀察/);
    } else if (n === 3) {
      await click('#tabs a[href="#hold"]');
      await click('#add');
      await p.waitForFunction(() => typeof document.querySelector('#ti')?.stock === 'function');
      await photo('record'); await sizeCheck('#tk button');
      await type('#ti', '2303'); await click('#ti-l button[data-id="2303"]');
      await type('#td', '2026-12-23'); await type('#tq', '200'); await type('#tp', '354');
      await click('dialog[open] button.main'); await loc('#ps').waitFor(); await photo('stop');
      await sizeCheck('dialog [data-v]');
      check(/碰到就賣/.test(await loc('label[for=ps]').innerText()), '停損規則的用詞不一致');
      await type('#ps', '340'); await click('dialog[open]:has(#ps) button.main');
      await p.waitForFunction(() => JSON.parse(localStorage['dd.memo'] || '{}')['2303']?.stop === 340);
      assert.equal(await p.evaluate(() => JSON.parse(localStorage['dd.tx']).filter(x => x.id === '2303' && x.t === 'buy').length), 1);
    } else if (n === 4) {
      await click('#tabs a[href="#pick"]'); await loc('#sets [data-set="grow"]').waitFor();
      await photo('pick'); await click('#togo'); await sizeCheck('#edit'); // 上面是資金區塊圖，按一下跳到條件
      const label = await loc('#sets [data-set="grow"]').innerText(), growth = SETS.find(x => x[0] === 'grow');
      check(/本益比/.test(label), '選成長組合前不清楚有本益比限制');
      check(label.includes(growth[1]), '成長組合的名稱和存入自選時不一致');
      check(await visible('#sets [data-set="grow"]'), '成長條件藏在橫向選單外');
      await click('#sets [data-set="grow"]');
      await loc('#sets [data-set="grow"][aria-pressed="true"]').waitFor();
      assert.match(await loc('#tags').innerText(), /兩大條件/);
      assert.match(await loc('#out h2').innerText(), /可分批/);
      check(await visible('#out h2'), '選好條件還要找結果');
      await photo('growth'); await see('#out h2');
      const criteria = await p.evaluate(() => JSON.parse(localStorage['dd.pick3']).c.map(x => x.f));
      assert.ok(criteria.includes('pass') && criteria.includes('rc'), '沿用本益比與營收成長篩選');
      const pick = await p.evaluate(() => JSON.parse(localStorage['dd.pick3']));
      assert.deepEqual([pick.c, pick.sort, pick.dir], growth.slice(2, 5));
    } else if (n === 5) {
      await stock('2330'); await click('#tb-k'); await loc('.kc-plot canvas').waitFor();
      await p.waitForTimeout(300); await photo('chart'); await sizeCheck('.kc-bar [data-unit]'); await sizeCheck('.kc-bar [data-do=in],.kc-bar [data-do=out],.kc-bar [data-do=full]');
      check(await loc('[data-do=bar]').isVisible(), '畫線藏在工具內');
      if (!await loc('[data-tool=p]').isVisible()) {
        if (!await loc('[data-do=bar]').isVisible()) await click('[data-do=tools]');
        await click('[data-do=bar]'); await p.waitForTimeout(160);
      }
      if (!await loc('[data-tool=p]').isVisible()) await click(`.kc-ink [data-fly="${TOOLS.p.g}"]`); // 手機一格是一組，點開才有風險框
      await click('[data-tool=p]'); await p.waitForTimeout(160);
      const plot = loc('.kc-plot');
      const free = () => plot.evaluate(e => {
        const b = e.getBoundingClientRect();
        return [150, 210].every(y => e.contains(document.elementFromPoint(b.left + 160, b.top + y)));
      });
      if (!await free()) {
        await plot.evaluate(e => e.scrollIntoView({ block: 'center', behavior: 'instant' })); scrolls++; await p.waitForTimeout(240);
      }
      assert.ok(await free(), '風險框的位置被擋住');
      for (const y of [150, 210]) {
        const b = await plot.boundingBox(); await p.mouse.click(b.x + 160, b.y + y); clicks++; await p.waitForTimeout(130);
      }
      await click('[data-ink=plan]'); await loc('dialog #ps').waitFor();
      assert.ok(+await loc('#ps').inputValue() > 0 && +await loc('#pgo').inputValue() > +await loc('#ps').inputValue(), '風險框帶入停損和目標');
    } else if (n === 6) {
      await click('#tabs a[href="#hold"]'); await click('#view a[href="#perf"]');
      const diff = '#pfs p:last-of-type';
      await loc(diff).waitFor(); await p.waitForTimeout(150); await photo('perf');
      check(await visible(diff), '警告把績效比較推到第一屏之外');
      const month = '[data-sp="month"]';
      if (await loc(month).count()) {
        await click(month); await photo('month');
        assert.match(await loc('#pfs').innerText(), /12 月/);
        assert.match(await loc(diff).innerText(), /0050/);
        await checkMonth(p);
        check(await visible(diff), '切到當月後沒有同屏結果');
      } else {
        await see('#mo'); check(false, '每月圖沒有 0050 對照');
      }
      const warnings = '#out details:has(button[data-e])';
      check(!!await loc(warnings).count(), '修正紀錄未收為可展開的一行');
      await sizeCheck('#out [data-sp]');
      // 任務完成後才複驗各按鈕和其他分頁，這些動作不算在所需步數。
      if (await loc(warnings).count()) {
        await loc(warnings + ' summary').click(); await sizeCheck('#out button[data-e]');
        assert.ok(await loc(warnings + ' button[data-e]').isVisible(), '要修正的紀錄必須能開啟');
        await loc(warnings + ' button[data-e]').click(); await loc('dialog #td').waitFor();
        await p.keyboard.press('Escape');
        for (const k of ['habit', 'div', 'vs']) {
          await loc('#tb-' + k).click(); assert.ok(await loc(warnings).isVisible(), '換分頁仍需要看得到修正提示');
        }
        for (const k of ['year', 'ytd', 'all']) {
          await loc('[data-sp="' + k + '"]').click();
          await loc('[data-sp="' + k + '"][aria-pressed=true]').waitFor();
        }
      }
    } else if (n === 7) {
      await click('#menu'); await photo('favorites'); await sizeCheck('#drawer [data-look]'); await click('#drawer [data-fav]');
      await loc('#dwf a[href="#home"]').waitFor();
      assert.ok(await p.evaluate(() => JSON.parse(localStorage['dd.fav']).some(x => x.h === 'home')));
      await p.reload(); await loc('#menu').click(); await loc('#dwf a[href="#home"]').waitFor();
    } else {
      await click('#menu');
      const font = '#drawer [data-look="size:' + (w === 360 ? 'xx' : 'l') + '"]';
      if (await loc(font).getAttribute('aria-pressed') !== 'true') await click(font);
      await click('#drawer [data-look="veil:1"]'); await photo('prefs'); await sizeCheck('#drawer [data-look]');
      assert.deepEqual(await p.evaluate(() => {
        const d = JSON.parse(localStorage['dd.set']); return [d.size, d.veil];
      }), [w === 360 ? 'xx' : 'l', '1']);
      await p.reload(); await loc('#menu').waitFor();
      assert.equal(await p.evaluate(() => JSON.parse(localStorage['dd.set']).veil), '1');
      assert.equal(await visit(p, 'hold'), false);
      await loc('.kpis .amt').waitFor();
      assert.ok(await loc('.kpis .amt').evaluate(e => getComputedStyle(e).color === 'rgba(0, 0, 0, 0)'), '重整後到持股，金額仍要遮起來');
    }
    assert.deepEqual(errors, []);
  } catch (e) {
    await photo('error-' + n).catch(() => {});
    bad.add('操作中斷 ' + e.message.split('\n').slice(0, 3).join(' '));
  } finally { await c.close(); }
  if (bad.size) issues.push(...bad);
  console.log(w, n, clicks + ' 下', scrolls + ' 捲', [...bad].join('、') || '✓');
}
try {
  for (const w of [390, 360, 1280]) if (!selected.some(v => v.length > 1) || selected.includes(String(w))) {
    if (survey) { await overview(w); continue; }
    for (let n = 1; n <= 8; n++) if (!selected.some(v => v.length === 1) || selected.includes(String(n))) await measure(w, n);
  }
  if (issues.length) process.exitCode = 1;
} finally { await stop(); }
