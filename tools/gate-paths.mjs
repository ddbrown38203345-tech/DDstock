// node tools/gate-paths.mjs   6 種裝置 × 4 種 Gmail × 7 種操作，兩個瀏覽器各兩種寬度。
// 網站、Google、雲端、行情全在本機。門口、帳號、設定、儲存與資料解密用網頁自己的程式。
// 只載入登入用的畫面。完整首頁、選單、推播、同步、跨帳號紀錄另由 npm run gate 驗。
import { createServer } from 'node:http';
import { readFileSync, rmSync } from 'node:fs';
import { extname, join } from 'node:path';
import { createRequire } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';
import { linkOf } from '../web/core/lock.js';
import { BOSS, TYPE, fakeCloud, fakeSite, gateWords } from './gate-fakes.mjs';

const start = Date.now(), { chromium, webkit } = createRequire(import.meta.url)('playwright');
const devices = ['全新', '專用連結', '只用 Google', '已登出', '已鎖上', '換過密碼'];
const accounts = ['已加', '名單', '未加', '已移除'], events = ['正常', '取消', '連點', '慢 3 秒', '回程斷線', '同時兩頁', '拒存'];
const sample = { locked: { asOf: '2026-01-06', index: { close: 23456 } }, guest: { asOf: '2025-12-31', index: { close: 12345 }, demo: true } };
const previous = crypto.randomUUID(), password = crypto.randomUUID();
const { site, dir, rawOf, build } = await fakeSite(previous, sample);
const key = await rawOf(password), old = await rawOf(previous), mail = 'next' + BOSS.slice(BOSS.indexOf('@'));
const member = 'members/' + mail, cache = new Map();
// 先保留舊密碼那一版的入口、加密行情。第二版沿用原來的網址來源和裝置儲存。
cache.set('previous/index.html', file('index.html'));
cache.set('previous/data/market.json', file('data/market.json'));
cache.delete('index.html'); cache.delete('data/market.json');
await build(password);

// 比照 app.js 的順序。要真的讀到市場檔、看到日期和指數，不能只看 locked 是否拿掉。
async function boot() {
  const [{ gate, recheck }, cloud, { $, store, load }, { GUEST, how }] = await Promise.all([import('/gate.js'), import('/cloud.js'), import('/util.js'), import('/lock.js')]);
  const view = $('#view'), hash = cloud.returning() ? location.hash : '';
  if (hash) history.replaceState(null, '', location.pathname);
  const back = await gate(view, hash);
  if (back) history.replaceState(null, '', '#acct');
  if (!GUEST) await cloud.start(back).then(recheck);
  if (store.moved()) return;
  const m = await load('market');
  if (!m.asOf || !Number.isFinite(m.index.close) || !!m.demo !== GUEST) throw new Error('市場檔不符');
  $('#asof').textContent = `${GUEST ? '示意資料' : '資料日'} ${m.asOf}　${m.index.close}`;
  const screen = window.frameElement.dataset.screen;
  if (!GUEST && screen) {
    if (screen === '設定') (await import('/views/settings.js')).default(view, '', 'data');
    else {
      (await import('/views/acct.js')).default(view);
      if (cloud.S.kind === 'in') await cloud.connect();
    }
  }
  globalThis.done = { guest: GUEST, via: how(), user: cloud.S.who?.email || '' };
}

// 只在送到測試瀏覽器的副本裡，把 Google 的四個服務網址指到本機。登入、核對和儲存的邏輯不動。
// 快取程式檔，否則每次導回都要讓 Playwright 攔幾十個模組。每個工作者的連接埠、儲存和假雲端都分開。
function file(path) {
  if (cache.has(path)) return cache.get(path);
  if (!/^[\w./-]+$/.test(path) || path.includes('..')) throw new Error('路徑錯誤');
  let bytes;
  if (path === 'host.html') bytes = `<!doctype html><meta charset="UTF-8"><style>body{margin:0}iframe{border:none;width:100vw;height:100vh}</style><script type="module">
    import { CLOUD as CONF } from './config.js';
    const BOSS = ${JSON.stringify(BOSS)};
    globalThis.fakeCloud = (${fakeCloud});
    globalThis.gateWords = (${gateWords});
  </script><body></body>`;
  else if (path === 'index.html') {
    const meta = readFileSync(join(site, path), 'utf8').match(/<meta name="dd-lock" [^>]*>/)[0];
    bytes = `<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${meta}<link rel="stylesheet" href="/styles.css"><body><div id="asof"></div><main id="view"></main><script type="module">(${boot})().catch(()=>{globalThis.failed=true})</script></body></html>`;
  } else {
    bytes = readFileSync(join(site, path));
    // core 是無狀態的純函式，只在外層載入一次。門口、帳號、雲端和鎖每次返回仍是新模組。
    if (path.endsWith('.js') && !path.startsWith('core/')) {
      bytes = bytes.toString().replace(/^(import|export) (.+?) from ['"]\.\.?\/core\/([\w-]+)\.js['"];/gm, (_, kind, binding, module) =>
        (kind === 'export' ? 'export ' : '') + 'const ' + binding.replace(/^\* as /,'').replaceAll(' as ', ': ') + " = window.parent.core['" + module + "'] ?? await window.parent.getCore('" + module + "');");
    }
    if (path === 'core/google.js') bytes = bytes.toString().replace(/https:\/\/(accounts\.google\.com|(?:identitytoolkit|securetoken|firestore)\.googleapis\.com)\//g, '/mock/$1/');
  }
  cache.set(path, bytes); return bytes;
}
async function local(x) {
  const server = createServer(async (q, r) => {
    const u = new URL(q.url, 'http://127.0.0.1'), path = u.pathname.slice(1) || 'index.html';
    if (u.hostname !== '127.0.0.1') return r.destroy();
    if (!path.startsWith('mock/')) {
      try {
        const data = file(path);
        r.writeHead(200, { 'Content-Type': TYPE[extname(path)] || 'application/octet-stream', 'Cache-Control': 'public,max-age=600' }); r.end(data);
      } catch { r.writeHead(404); r.end(); }
      return;
    }
    try {
      const url = 'https://' + path.slice(5) + u.search, who = x.me, cloud = x.cloud;
      if (path.startsWith('mock/accounts.google.com/')) {
        // 先離開本站，等帳號選好才帶回結果。另一頁登入時，這一頁在 Google，不會同時處理 storage 事件。
        if (x.mode === '同時兩頁' && !u.searchParams.has('back')) {
          r.writeHead(200, { 'Content-Type': TYPE['.html'], 'Cache-Control': 'no-store' });
          r.end('<script>location.replace(location.href+"&back=1")</script>'); return;
        }
        x.calls++;
        if (x.mode === '慢 3 秒') { const t = Date.now(); await delay(3001); x.waited = Date.now() - t; }
        // 兩個分頁都真的按了登入，才放行第二次登入。保留第一頁，確認它會說明為什麼需要重試。
        if (x.mode === '同時兩頁' && x.calls === 1) await new Promise(ok => { x.release = ok; r.on('close', ok); });
      }
      if (x.mode === '回程斷線' && path.includes(':signInWithIdp')) { x.cut = true; return r.destroy(); }
      if (!path.startsWith('mock/accounts.google.com/')) throw new Error('非預期的服務');
      const req = { url: () => url, method: () => q.method, headers: () => q.headers };
      await cloud.net({ request: () => req, abort: () => r.destroy(), fulfill({ status, headers, contentType, body }) {
        r.writeHead(status, { 'Cache-Control': 'no-store', ...headers, ...(contentType && { 'Content-Type': contentType }) }); r.end(body);
      } }, () => who);
    } catch { x.error = true; r.destroy(); }
  });
  server.on('connect', (_, socket) => socket.destroy());
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  return { server, base: `http://127.0.0.1:${server.address().port}/` };
}

function controls({ base, link, before, boss, width, sample }) {
  // 外層操作網頁與模擬服務。同一個分頁在 Google 往返、登出、鎖上或重載時，內層會換成一份新文件。
  // 只快取已載入的純函式，下一份登入頁可直接讀，不用逐一等動態匯入。
  const core = globalThis.core = Object.create(null);
  globalThis.getCore = async name => core[name] = await import(base + 'core/' + name + '.js');
  // 同一份假雲端在外層回應 fetch，兩個分頁共用。實際換頁繼續經本機 HTTP。
  const net = window.fetch, db = () => (window.opener || window).cloud;
  window.fetch = async (url, o = {}) => {
    if (typeof url !== 'string' || !url.startsWith('/mock/')) return net(url, o);
    if (globalThis.cut && url.includes(':signInWithIdp')) {
      globalThis.cut = false; return net(url, o);
    }
    const req = {
      url: () => 'https://' + url.slice(6), method: () => o.method || 'GET', headers: () => Object.fromEntries(new globalThis.Headers(o.headers)),
      postData: () => o.body, postDataJSON: () => o.body && JSON.parse(o.body)
    };
    return db().net({ request: () => req, abort() { throw new TypeError('連線失敗'); }, fulfill({ status, headers, body }) { return new Response(body, { status, headers }); } });
  };
  async function reset({ key, account, member, mail }) {
    const cloud = globalThis.cloud = globalThis.fakeCloud();
    await cloud.admin('site/key', { k: key, v: 1 });
    if (account === '名單') await cloud.admin(member, { g: 1, v: 1 });
    else if (account === '已加' || account === '已移除') await cloud.admin(member, { k: key, v: 1 });
    if (account === '已移除') {
      await cloud.admin('users/u-' + mail, { v: 1 }); cloud.remove(mail);
      ok(!await cloud.peek(member), '移除準備失敗');
    }
    return !!await cloud.peek(member);
  }
  let frame, max = 0;
  const doc = () => frame.contentDocument, win = () => frame.contentWindow, $ = s => doc()?.querySelector(s);
  const ok = (v, m) => { if (!v) throw new Error(m); };
  const visible = b => b && !b.disabled && b.getClientRects().length && win().getComputedStyle(b).visibility !== 'hidden';
  function click(s, twice = false) {
    const b = $(s); ok(visible(b), '找不到可用的 ' + s); b.click(); if (twice) b.click();
  }
  async function wait(f, msg) {
    const end = Date.now() + 10000;
    while (!f()) {
      ok(!win().failed, '讀取行情或畫面失敗'); ok(Date.now() < end, msg);
      await new Promise(resolve => setTimeout(resolve, 8));
    }
  }
  function words() { max = Math.max(max, globalThis.gateWords(doc())); }
  const landed = () => win().done || visible($('#gg')) || visible($('#bud')) || visible($('#stay')) || visible($('#gpw'));
  async function change(fn) {
    const was = doc(); fn();
    await wait(() => doc() !== was && landed(), '換頁沒有完成'); words();
  }
  async function go(s, screen) {
    frame?.remove(); frame = document.createElement('iframe'); frame.dataset.screen = screen; frame.src = base + s; document.body.append(frame);
    await wait(landed, '沒有出現登入或行情'); words();
    ok(win().innerWidth === width, '畫面寬度不符');
  }
  function real(user) {
    const d = win().done;
    return d && !d.guest && d.via && d.user === user && !doc().body.classList.contains('locked') &&
      $('#asof').innerText === '資料日 ' + sample.locked.asOf + '　' + sample.locked.index.close &&
      (!user || JSON.parse(localStorage.getItem('dd.auth'))?.email === user && (!frame.dataset.screen || $('#o b')?.textContent === user));
  }
  function clear() { frame?.remove(); frame = null; sessionStorage.clear(); max = 0; }
  // 每個瀏覽器和寬度都先從零做出六種裝置，原樣記下網頁留下的狀態。複製的是本機假站的
  // IndexedDB 物件（不匯出金鑰），與本機、分頁儲存。各格自同一起點進入，不繼承上一格的結果。
  const snapshots = new Map();
  async function device(state) {
    const db = await new Promise((yes, no) => {
      const r = indexedDB.open('dd-lock', 1); r.onsuccess = () => yes(r.result); r.onerror = no;
    });
    try {
      return await new Promise((yes, no) => {
        const tx = db.transaction('k', state ? 'readwrite' : 'readonly'), s = tx.objectStore('k');
        if (state) {
          s.clear(); for (const [k, value] of state.keys) s.put(value, k);
          localStorage.clear(); Object.assign(localStorage, state.local); Object.assign(sessionStorage, state.session);
          tx.oncomplete = () => yes();
        } else {
          const keys = s.getAllKeys(), vals = s.getAll();
          tx.oncomplete = () => yes({ local: { ...localStorage }, session: { ...sessionStorage }, keys: keys.result.map((k, i) => [k, vals.result[i]]) });
        }
        tx.onabort = no;
      });
    } finally { db.close(); }
  }
  async function begin(d, second) {
    clear();
    const screen = d === '只用 Google' || d === '專用連結' ? '帳號' : '';
    if (!second && !snapshots.has(d)) {
      localStorage.clear();
      await new Promise((yes, no) => { const r = indexedDB.deleteDatabase('dd-lock'); r.onsuccess = yes; r.onerror = no; });
      await go(d === '專用連結' || d === '已鎖上' ? link : d === '換過密碼' ? 'previous/index.html' + before : '', d === '已鎖上' ? '設定' : d === '已登出' ? '帳號' : screen);
      if (d === '只用 Google' || d === '已登出') {
        await change(() => click('#gg')); ok(real(boss) && win().done.via === 'google', '初次 Google 登入失敗');
        if (d === '已登出') {
          ok($('#om').innerText.includes('登出後這台還記得你'), '沒說登出後會怎樣');
          frame.dataset.screen = ''; await change(() => click('#out'));
        }
      }
      if (d === '已鎖上') {
        ok(real(''), '鎖上前沒有行情'); frame.dataset.screen = ''; await change(() => click('#lk'));
      }
      if (d === '換過密碼') {
        ok(real('') && win().done.via === 'link', '第一次使用舊站失敗');
        await go('', '');
      }
      snapshots.set(d, await device());
    } else {
      if (!second) await device(snapshots.get(d));
      await go('', screen);
    }
    if (d === '換過密碼') ok(doc().body.innerText.includes('這台的鑰匙已經失效'), '沒說這台儲存的鑰匙失效');
    const via = d === '專用連結' ? 'link' : d === '只用 Google' ? 'google' : '';
    if (via) ok(real(via === 'google' ? boss : '') && win().done.via === via, '原本的行情不符');
    else ok(doc().body.classList.contains('locked') && visible($('#gg')) && !$('#asof').innerText, '沒有回到門口');
    return !!via;
  }
  function login() { return visible($('#more')) ? '#more' : visible($('#in')) ? '#in' : '#gg'; }
  async function attempt(mode) {
    const s = login(); globalThis.cut = mode === '回程斷線';
    if (mode === '拒存') {
      const proto = win().Storage.prototype, set = proto.setItem;
      try {
        proto.setItem = () => { throw new (win().DOMException)('denied', 'QuotaExceededError'); }; click(s);
        await wait(() => doc().body.innerText.includes('不允許儲存'), '拒存沒有提醒'); words();
      } finally { proto.setItem = set; }
    } else await change(() => click(s, mode === '連點'));
  }
  function interrupted(mode, d, current) {
    // 另一頁成功時，原分頁可能收到 storage 事件後已自動跟著換好，否則須有重試提示。
    if (mode === '同時兩頁' && real(current)) return;
    const t = doc().body.innerText;
    const hint = mode === '取消' ? /你取消了登入/ : mode === '拒存' ? /換成一般視窗/ : mode === '回程斷線' ? /連不到.*重新登入/ : /再按一次登入/;
    const first = d === '只用 Google' ? boss : '';
    ok(hint.test(t) && visible($(login())), mode + '沒有說明如何重試');
    ok(d === '只用 Google' || d === '專用連結' ? real(first) : doc().body.classList.contains('locked') && !$('#asof').innerText, mode + '後狀態不符');
  }
  // left：登出過的裝置，鑰匙還在。登入紀錄要等他選了才刪，訪客那條路由 gate.mjs 走
  async function result(user, left) {
    if (win().done) { ok(real(user), '行情或登入帳號不符'); return '行情'; }
    ok(doc().body.classList.contains('locked') && !$('#asof').innerText && doc().body.innerText.includes(left ? '兩個都看真實行情' : '示意資料'), '未顯示訪客說明');
    ok(visible($('#tour')) && $('#bud')?.textContent === '我是DD的好朋友' && visible($('#bud')), '找不到加入入口'); if (left) return '示意';
    // 用另一個視框按訪客，留下原畫面走兩步確認，避免倒回上一頁又登入一次。
    const guest = document.createElement('iframe'); guest.name = 'visitor'; document.body.append(guest);
    $('#tour').target = guest.name; click('#tour');
    await wait(() => guest.contentWindow.done?.guest, '沒有進入示意資料');
    ok(guest.contentDocument.querySelector('#asof').innerText === '示意資料 ' + sample.guest.asOf + '　' + sample.guest.index.close, '訪客資料不符');
    guest.remove(); return '示意';
  }
  // 登出過的裝置，按一下就看得到行情；其他的要確認一次
  async function friend(user) { await change(() => click('#bud')); ok(real(user), '按好朋友沒有直接進來'); }
  async function add() {
    click('#bud'); await wait(() => visible($('#vouch')), '按好朋友沒有說怎麼確認'); words(); ok(doc().body.classList.contains('locked'), '沒確認就放行'); await change(() => click('#vouch'));
    ok(visible($('#stay')) && visible($('#gg')) && doc().body.innerText.includes('加進來了'), '兩步內沒有加進來');
  }
  // 從「鎖上之後登入另一個帳號」一路走到加入後看行情，再切回原帳號。
  async function switchBack(user) {
    frame.dataset.screen = '帳號';
    await change(() => click('#gg'));
    ok(real(user) && visible($('[data-to]')), '加入後切到新帳號失敗');
    await change(() => click('[data-to]')); ok(real(boss), '切回原帳號失敗');
  }
  globalThis.walk = { reset, begin, attempt, interrupted, result, add, friend, switchBack, clear, max: () => max };
}

const verify = (v, what) => { if (!v) throw new Error(what); };
async function scenario(x, p, tab, { device, account, mode }) {
  Object.assign(x, { cloud: fakeCloud(), me: BOSS, calls: 0, mode: '', cut: false, error: false, waited: 0, release: null });
  const concurrent = mode === '同時兩頁';
  const [admitted, was] = await p.evaluate(async a => [await globalThis.walk.reset(a), await globalThis.walk.begin(a.device, false)],
    { key, account, member, mail, device });
  if (concurrent) await tab.evaluate(d => globalThis.walk.begin(d, true), device);
  Object.assign(x, { me: mode === '取消' ? '' : mail, calls: 0, mode });
  const login = (page, op) => page.evaluate(arg => globalThis.walk.attempt(arg), op);
  let page = p;
  if (concurrent) {
    const first = login(p, mode).catch(e => e);
    const limit = Date.now() + 5000;
    while (!x.release && Date.now() < limit) await delay(5);
    verify(x.release, '第一個分頁沒有登入'); page = tab;
    try { await login(page, mode); } finally { x.release(); }
    const bad = await first; if (bad) throw bad;
    await p.evaluate(([op, d, user]) => globalThis.walk.interrupted(op, d, user), [mode, device, mail]);
  } else await login(page, mode);
  verify(x.calls === (concurrent ? 2 : mode === '拒存' ? 0 : 1), 'Google 次數不符');
  if (mode === '慢 3 秒') verify(x.waited >= 3000, '延遲不足三秒');
  if (mode === '回程斷線') verify(x.cut, '沒有模擬斷線');
  const retry = ['取消', '回程斷線', '拒存'].includes(mode);
  if (retry) {
    const before = await page.evaluate(async ([op, d, m]) => {
      globalThis.walk.interrupted(op, d);
      return !!await globalThis.cloud.peek(m);
    }, [mode, device, member]);
    verify(before === admitted, '重試前名單改變');
    Object.assign(x, { mode: '', me: mail, calls: 0 }); await login(page, '正常');
    verify(x.calls === 1, '重試次數不符');
  }
  const left = device === '已登出', result = await page.evaluate(a => globalThis.walk.result(...a), [mail, left]);
  verify((result === '行情') === (was || admitted), '行情種類不符');
  if (result === '示意') {
    verify(await p.evaluate(async ([m, u, a]) => !await globalThis.cloud.peek(m) && globalThis.cloud.gone.includes(u) === a, [member, mail, account === '未加' && !left]), '訪客紀錄不符');
    x.mode = ''; x.calls = 0; if (left) { await page.evaluate(user => globalThis.walk.friend(user), mail); verify(!x.calls, '按好朋友還要再登入一次'); } else { x.me = BOSS; await page.evaluate(() => globalThis.walk.add()); }
    if (device === '已鎖上' && mode === '正常') {
      x.me = mail; x.calls = 0;
      await page.evaluate(user => globalThis.walk.switchBack(user), mail);
      verify(x.calls === 1, '加入後應只需登入一次');
    }
  }
  const [added, count] = await p.evaluate(async ([m, listed]) => {
    const row = await globalThis.cloud.peek(m), size = globalThis.walk.max();
    globalThis.walk.clear();
    return [!globalThis.cloud.refused.size && !!row && (!listed || row.g?.integerValue === '1'), size];
  }, [member, account === '名單']);
  verify(added, '名單不符');
  verify(!x.error && !x.cloud.refused.size, '測試服務異常');
  const words = concurrent ? Math.max(count, await tab.evaluate(() => {
    const n = globalThis.walk.max(); globalThis.walk.clear(); return n;
  })) : count;
  return { words, cell: (retry ? '重試→' : '') + (was ? admitted ? '0換' : '0加' : result === '行情' ? '1' : left ? '示1' : '示2') };
}

const results = [];
async function worker(browser, width, jobs) {
  const x = {}, { server, base } = await local(x);
  const ctx = await browser.newContext({ viewport: { width, height: 840 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
  ctx.on('weberror', () => { x.error = true; });
  async function host(parent) {
    let p;
    if (parent) {
      [p] = await Promise.all([parent.waitForEvent('popup'), parent.evaluate(() => { window.open('./host.html'); })]);
      await p.waitForLoadState();
    } else { p = await ctx.newPage(); await p.goto(base + 'host.html'); }
    await p.evaluate(controls, { base, width, sample, link: linkOf('', key), before: linkOf('', old), boss: BOSS }); return p;
  }
  try {
    let p = await host(), tab, count = 0;
    for (const j of jobs) {
      // 每批重開操作頁，釋放換過的文件，避免 WebKit 長時間保留數百份畫面。
      if (count++ === 48) { await tab?.close(); tab = null; await p.close(); p = await host(); count = 1; }
      let r; const label = `${j.engine} ${width} ${j.device} ${j.account} ${j.mode}`;
      try {
        if (j.mode === '同時兩頁') tab ??= await host(p);
        r = await scenario(x, p, tab, j);
        if (r.words > 60) r.error = '說明 ' + r.words + ' 字';
      } catch (e) {
        x.release?.();
        // 不把網址、憑證或畫面內容放進紀錄。
        const msg = e.message.split('\n')[0].replace(/^.*?Error: /, '');
        r = { cell: '待查', error: /[@/]|[a-zA-Z0-9_-]{30}/.test(msg) ? '步驟失敗' : msg };
        await p.evaluate(() => globalThis.walk.clear());
        if (tab && j.mode === '同時兩頁') await tab.evaluate(() => globalThis.walk.clear());
      }
      results.push({ ...j, ...r }); if (r.error) console.log('✘', label, r.error);
    }
  } finally { await ctx.close(); server.close(); }
}

async function suite(engine) {
  const browser = await engine.launch({ executablePath: engine === webkit ? process.env.DDSTOCK_WEBKIT : undefined, proxy: { server: 'http://127.0.0.1:1', bypass: '127.0.0.1' } });
  try {
    await Promise.all([360, 1280].map(width => {
      const jobs = devices.flatMap(device => accounts.flatMap(account => events.map(mode => ({ device, account, mode, engine: engine.name(), width }))));
      // 慢網路與其他格交錯，等候三秒用實際時間。
      const slow = jobs.filter(j => j.mode === '慢 3 秒'), rest = jobs.filter(j => j.mode !== '慢 3 秒');
      // 跑完慢網路的工作者也能接手其他格。從共用清單同步取出，每格只會跑一次。
      function* take(first) { yield* first; while (rest.length) yield rest.shift(); }
      return Promise.all([worker(browser, width, take(slow)), worker(browser, width, take([]))]);
    }));
  } finally { await browser.close(); }
}
try {
  await Promise.all([chromium, webkit].map(suite));
  console.log('|裝置|Gmail|' + events.join('|') + '|'); console.log('|---'.repeat(events.length + 2) + '|');
  for (const d of devices) for (const a of accounts) {
    const cells = events.map(m => {
      const set = results.filter(r => r.device === d && r.account === a && r.mode === m);
      verify(set.length === 4, '少了瀏覽器或寬度');
      return [...new Set(set.map(r => r.cell))].join(' / ');
    });
    console.log(`|${d}|${a}|${cells.join('|')}|`);
  }
  console.log('0換 / 0加＝原本就有行情，換帳號 / 新加入。1＝一次登入。示1＝按好朋友就進來。示2＝示意，兩步確認加入。重試＝有提示，排除中斷後再試。');
  const errors = results.filter(r => r.error).length, time = (Date.now() - start) / 1000;
  console.log(`Chromium、WebKit 各 360 / 1280，共 ${results.length} 格，${errors} 格需檢查，最長 ${Math.max(...results.map(r => r.words || 0))} 字，${time.toFixed(1)} 秒`);
  if (errors || results.length !== 672 || time > 120) process.exitCode = 1;
} finally { rmSync(dir, { recursive: true, force: true }); }
