// 先跑 npm run demo，再用 node tests/guide-ui.mjs [webkit]。只用本機假資料，報價用替身，不登入。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { start, layout } from '../tools/browser.mjs';
import { daily } from '../web/core/guide.js';

const read = name => JSON.parse(readFileSync(new URL('../web/' + name + '.json', import.meta.url), 'utf8'));
const market = read('data/market'), questions = read('know/quiz-risk').rows;
assert.ok(market.demo, '請先跑 npm run demo');
const { open, watch, visit, stop } = await start();
const fixed = day => new Date(day + 'T10:30:00+08:00'), day = '2026-12-29';
const k = '#pal-k ', d = '#pal-d ';

async function home(p) {
  p.setDefaultTimeout(14000);
  await p.clock.setFixedTime(fixed(day));
  assert.equal(await visit(p, 'home', 20000), false);
  await p.waitForSelector(k + '.sp'); await p.waitForSelector(d + '.sp-meter');
  assert.match(await p.locator(d + '.pal-open').innerText(), /停損.*%/);
  const [, month, date] = market.asOf.split('-');
  assert.ok((await p.locator(d + '.pal-tools small').innerText()).includes(+month + '/' + +date));
  const { width, height, action, tabs } = await p.evaluate(() => {
    const pos = s => document.querySelector(s).getBoundingClientRect();
    return { width: document.documentElement.scrollWidth, height: innerHeight, action: pos('.lamp h1+p').bottom, tabs: pos('#tabs').top };
  });
  assert.equal(width, 360);
  console.log('360 ×', height, '結論底邊', Math.ceil(action), '導覽起點', Math.floor(tabs));
  assert.ok(action <= tabs, '第一屏看不完燈號結論');
}

async function interact(p, count) {
  const first = p.locator(k + '.pal-open b'), at = s => p.locator(s).first();
  assert.equal(count(), 0); assert.equal(await at(k + '.sp').getAttribute('data-scene'), 'lens');
  assert.deepEqual(await p.locator('.pal-detail').allInnerTexts(), ['', '']);
  assert.ok((await first.innerText()).length <= 16);
  await at(k + '.sp').click({ position: { x: 30, y: 25 } });
  assert.match(await at(k + '.pal-detail').innerText(), /市場溫度/);
  await at(k + '[data-item]').click();
  assert.match(await at(k + '.pal-detail').innerText(), /12:37/);
  await at(k + '.sp').click({ position: { x: 30, y: 56 } });
  assert.doesNotMatch(await first.innerText(), /市場情緒/);
  await at(k + '[data-nx]').press('Enter');
  assert.ok(await p.evaluate(() => document.activeElement.matches('[data-nx]')));
  assert.equal(count(), 0);
  const q = daily(questions, day);
  await at(d + '[data-tool]').press('Enter'); await p.waitForSelector(d + '[data-ans]');
  assert.equal(count(), 1); assert.equal(await at(d + '.pal-detail strong').innerText(), q.q);
  await at(d + '[data-ans="' + (q.ok ? 'yes' : 'no') + '"]').press('Enter');
  assert.equal(await at(d + '.pal-detail p').innerText(), '答對了，' + q.why);
  assert.equal(await at(d + '[data-tm]').getAttribute('data-tm'), q.ref);
  await at(d + '[data-tm]').press('Enter'); await p.waitForSelector('#tmc');
  assert.ok((await at('#tmc').innerText()).includes(q.ref)); await p.keyboard.press('Escape');
  await at(d + '[data-tool]').click(); await p.clock.setFixedTime(fixed('2026-12-30')); await at(d + '[data-item]').click();
  await p.waitForSelector(d + '[data-ans]');
  const q2 = daily(questions, '2026-12-30');
  assert.equal(await at(d + '.pal-detail strong').innerText(), q2.q);
  await at(d + '[data-ans="' + (q2.ok ? 'no' : 'yes') + '"]').click();
  assert.match(await at(d + '.pal-detail p').innerText(), /^答案是/);
  assert.equal(count(), 1); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 360);
  console.log('通過　頭、時鐘、肚子、鍵盤換句、跨日答對答錯、依據和題庫按需載入');
}

async function settings(p) {
  const gate = () => p.evaluate(async () => {
    const { sprites } = await import('/sprite.js');
    const root = document.createElement('div'); document.body.append(root);
    const g = sprites(root); g.busy(true); g.cheer(true);
    root.querySelectorAll('button').forEach(b => b.click());
    const state = [root.querySelectorAll('.sp').length, !!root.querySelector('.sp-say')?.innerText, root.getAnimations({ subtree: true }).length];
    root.remove(); return state;
  });
  const still = async () => {
    await p.mouse.move(7, 70); await p.mouse.move(170, 290);
    assert.ok(await p.evaluate(() => [...document.querySelectorAll('.sp')].every(x => x.getAnimations({ subtree: true }).length === 0 &&
      (!x.querySelector('.sp-pu') || getComputedStyle(x.querySelector('.sp-pu')).transform === 'none'))));
    assert.deepEqual(await gate(), [2, true, 0]);
  };
  const set = value => p.evaluate(async v => (await import('/prefs.js')).setLook('pal', v), value);
  await still(); await p.emulateMedia({ reducedMotion: 'no-preference' });
  await set('still'); await p.locator(k + '.sp').click(); await still();
  await set('off'); assert.equal(await p.locator('.sp:visible, .pals:visible, .pal:visible').count(), 0);
  assert.deepEqual(await gate(), [0, false, 0]); await set('');
  console.log('通過　減少動態、不要動、不顯示與登入頁互動');
}

async function guardCheck(p) {
  const actual = await p.evaluate(async () => {
    const { pal } = await import('/sprite.js'), { guard, liveGuard } = await import('/core/guide.js');
    const el = document.createElement('div'); document.body.append(el);
    const get = s => el.querySelector(s), label = () => get('.pal-open b').innerText;
    const danger = { name: '甲需立刻處理', lv: 'critical', why: '提醒', items: [{ id: '1234', name: '甲' }] };
    const D = pal(el, 'd', guard([danger], { count: 2, cap: 1e6, rows: [{ name: '乙', price: 100, stop: 99 }] }));
    const first = label(), distance = el.innerText.includes('乙再跌1.0%到停損');
    D.set(guard([{ ...danger, k: 'flag', name: '持股有交易限制' }], { count: 2, cap: 1e6, rows: [{ name: '乙', price: 100, stop: 99 }] }));
    const flagged = /危險.*甲有交易限制/.test(label()) && !get('.pal-tools').innerText.includes('危險') && get('.pal-tools').innerText.includes('乙再跌1.0%到停損');
    D.set(liveGuard([{ name: '元大台灣50反1', id: '00632R', p: 100, stop: 90 }]));
    const short = label().length <= 16;
    const rows = name => liveGuard([{ name: '乙', p: 100, stop: 99 }, { name, p: 80, stop: null }]);
    D.set(rows('丙'));
    const next = get('.sp').getAttribute('aria-label').includes('下一句');
    get('.pal-open').click(); get('[data-nx]').focus(); const button = get('[data-nx]');
    D.set(rows('丙'));
    const stable = document.activeElement === button && button.isConnected;
    get('[data-nx]').click(); D.set(rows('丁'));
    const fresh = get('.pal-detail').innerText.includes('丁') && !get('.pal-detail').innerText.includes('丙');
    const focus = document.activeElement === get('[data-nx]');
    el.remove();
    return { first, distance, flagged, short, next, stable, fresh, focus };
  });
  assert.deepEqual(actual, { first: '甲需立刻處理', distance: true, flagged: true, short: true, next: true, stable: true, fresh: true, focus: true });
  console.log('通過　急件優先、長名稱、說明更新保留焦點、相同內容不重畫');
}

async function stream(p) {
  const liveDay = '2026-12-30'; // 週三，交易時間固定在台灣 10:30
  await p.clock.setFixedTime(fixed(liveDay));
  await p.evaluate(async liveDay => {
    const { pal } = await import('/sprite.js'), { mood, moodNow } = await import('/core/guide.js');
    const { Feed } = await import('/core/live.js'), { liveIndex } = await import('/live.js');
    const { twDay, twTime } = await import('/util.js');
    const data = { asOf: liveDay, light: { score: 60 }, index: { chg: 0.1 } };
    const target = document.querySelector('#pal-k'), K = pal(target, 'k', mood(data, data.asOf));
    const callbacks = {}; Feed.prototype.open = function () { this.state = 'on'; };
    Feed.prototype.want = (channel, s, cb) => { callbacks[s] = cb; return () => {}; };
    window.ticks = 0; window.hops = 0;
    target.addEventListener('animationstart', e => { if (e.animationName === 'hop') window.hops++; });
    const bars = [['2026-12-28', 0, 0, 0, 98], ['2026-12-29', 0, 0, 0, 100]];
    window.endGuideLive = liveIndex(document.createElement('div'), { TWII: bars, TPEX: bars }, '', {
      onIndex(chg, at) { window.ticks++; const now = moodNow('模擬盤中報價', chg, twDay(at), twDay(), twTime(at)); K.put(now.line, now); },
    });
    window.sample = (index, id = 'IX0001', time = Date.now()) => callbacks[id]({ symbol: id, index, time });
    window.sample(90, 'IX0001', Date.now() - 86400000);
  }, liveDay);
  await p.waitForTimeout(600);
  assert.equal(await p.evaluate(() => window.ticks), 0, '昨天的舊報價不能擋住今天的快照');
  await p.evaluate(() => window.sample(103));
  const state = () => p.evaluate(() => {
    const b = document.querySelector('#pal-k button.sp');
    return [b.dataset.scene, b.style.getPropertyValue('--sp'), b.style.getPropertyValue('--tall'), window.ticks, window.hops];
  });
  await p.waitForFunction(() => window.hops >= 1);
  assert.deepEqual(await state(), ['wipe', 'var(--up)', '1.16', 1, 1]);
  assert.equal(await p.locator(k + '.pal-open b').innerText(), '10:30 加權 +3.0%');
  await p.evaluate(() => window.sample(103)); await p.waitForFunction(() => window.ticks === 2);
  await p.waitForTimeout(500); assert.deepEqual(await state(), ['wipe', 'var(--up)', '1.16', 2, 1]);
  await p.evaluate(() => window.sample(97)); await p.waitForFunction(() => window.hops >= 2);
  assert.deepEqual(await state(), ['rain', 'var(--dn)', '0.82', 3, 2]);
  await p.evaluate(() => window.sample(45, 'IX0043')); await p.waitForTimeout(600);
  assert.deepEqual(await state(), ['rain', 'var(--dn)', '0.82', 3, 2]);
  for (const at of [null, fixed(liveDay).getTime() - 60000]) {
    await p.evaluate(at => window.sample(103, 'IX0001', at), at); await p.waitForTimeout(600);
    assert.deepEqual(await state(), ['rain', 'var(--dn)', '0.82', 3, 2], '缺時間或比上次舊的報價不能蓋掉新值');
  }
  await p.evaluate(() => window.endGuideLive());
  console.log('通過　模擬三次有效加權、一次櫃買，缺時間、前日與倒退報價不更新，變兩次只跳兩次');
}

try {
  for (const h of [800, 640]) {
    const c = await open(layout('360:xx:pro:light'), { h }), p = await c.newPage(), errors = watch(p);
    let loaded = 0;
    p.on('request', r => { if (r.url().includes('quiz-risk')) loaded++; });
    await home(p);
    if (h === 800) {
      await interact(p, () => loaded); await settings(p); await guardCheck(p); await stream(p);
    } else {
      await p.evaluate(async () => {
        const { all } = await import('/util.js'), { mine } = await import('/book.js');
        const by = await all(); mine.setMemo('2330', { stop: by['2330'].c });
        location.hash = 'live';
      });
      await p.waitForSelector('#ql .critical', { state: 'attached' });
      assert.match(await p.locator('#sum').innerText(), /碰到/);
      assert.ok((await p.locator('#ql .critical').allTextContents()).some(x => x.includes('碰到')));
      console.log('通過　剛好碰到停損，表格和摘要也不說低於');
    }
    assert.deepEqual(errors, []); await c.close();
  }
} finally { await stop(); }
