// 門口的操作測試：做一個上鎖的小網站，用看不見的瀏覽器實際走一遍主人、家人、訪客、陌生人、被移除、換密碼。改到登入、上鎖、訪客時要跑
// 用法：npm run gate             Google 和雲端都是假的，不連外、不用帳號
//       npm run gate -- shot    順便把每個畫面存成圖，放在 shots/
// 設了 FIRESTORE_EMULATOR（例如 127.0.0.1:8923）時，雲端改連 Google 官方的模擬器，連 firebase/firestore.rules 一起驗。模擬器要先載入把信箱換成 boss@example.com 的規則
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { lock, tour } from '../scripts/lock.mjs';
import { STATE } from './browser.mjs';

const { chromium } = createRequire(import.meta.url)('playwright'), SHOT = process.argv.includes('shot'), EMU = process.env.FIRESTORE_EMULATOR, PW1 = 'tango-river-47-maple', PW2 = 'maple-stone-82-cedar', BOSS = 'boss@example.com', MOM = 'mom@example.com', WHO = 'x@example.com', small = { days: 700, stocks: 12, tour: true };
const CONF = { apiKey: 'AIzaSyTEST-test_1234567890abcdefghijk', projectId: 'demo-dd', clientId: '1234567890-abc123.apps.googleusercontent.com' };

// ── 網站：真的程式，加上兩份編出來的資料。一份當成真的（上鎖），一份給訪客 ──
const dir = mkdtempSync(join(tmpdir(), 'dd-gate-')), web = join(dir, 'web'), site = join(dir, 'site'); mkdirSync(web);
for (const f of readdirSync('web')) if (!f.startsWith('data')) cpSync(join('web', f), join(web, f), { recursive: true });
writeFileSync(join(web, 'config.js'), `export const CLOUD = ${JSON.stringify(CONF)};\n`); tour(join(web, 'data'), small); { const f = join(web, 'data/market.json'); writeFileSync(f, JSON.stringify({ ...JSON.parse(readFileSync(f, 'utf8')), demo: undefined })); }
const build = async password => { await lock({ from: web, to: site, password, repo: 't/ddstock', rounds: 2000 }); tour(join(site, 'tour'), small); }; await build(PW1);
const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const srv = createServer(async (q, r) => { const p = new URL(q.url, 'http://x').pathname; try { const b = await readFile(join(site, p === '/' ? 'index.html' : decodeURIComponent(p))); r.writeHead(200, { 'Content-Type': TYPE[extname(p === '/' ? '.html' : p)] || (p === '/' ? TYPE['.html'] : 'application/octet-stream'), 'Cache-Control': 'no-cache' }); r.end(b); } catch { r.writeHead(404); r.end(); } });
await new Promise(ok => srv.listen(0, '127.0.0.1', ok)); const base = `http://127.0.0.1:${srv.address().port}/`;

// ── 假的 Google 和雲端。規則和 firebase/firestore.rules 說的一樣 ──
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url'), jwt = o => `${b64({ alg: 'none', typ: 'JWT' })}.${b64(o)}.`, sec = () => Math.floor(Date.now() / 1000), docs = new Map(), gone = [], writes = [];
const idOf = m => jwt({ iss: `https://securetoken.google.com/${CONF.projectId}`, aud: CONF.projectId, sub: 'u-' + m, user_id: 'u-' + m, email: m, email_verified: true, iat: sec() - 5, auth_time: sec() - 5, exp: sec() + 3600, firebase: { sign_in_provider: 'google.com', identities: {} } }), mailOf = t => JSON.parse(Buffer.from(t.split('.')[1], 'base64url')).email;
function store(m, method, path, body) {
  const boss = m === BOSS, member = boss || docs.has('members/' + m), no = [403, { error: { status: 'PERMISSION_DENIED', message: 'Missing or insufficient permissions.' } }], none = [404, { error: { status: 'NOT_FOUND', message: `Document "projects/demo-dd/databases/(default)/documents/${path}" not found.` } }], full = (k, d) => ({ name: 'projects/demo-dd/databases/(default)/documents/' + k, fields: d.fields, updateTime: d.at });
  if (path === 'members') return boss ? [200, { documents: [...docs].filter(([k]) => k.startsWith('members/')).map(([k, d]) => full(k, d)) }] : no; const mine = path === 'users/u-' + m, ok = path === 'site/key' ? method === 'GET' ? member : boss : path.startsWith('members/') ? boss : mine && (method !== 'PATCH' || member); if (!ok) return no;
  if (method === 'GET') return docs.has(path) ? [200, full(path, docs.get(path))] : none; if (method === 'DELETE') { docs.delete(path); return [200, {}]; } docs.set(path, { fields: body.fields, at: new Date().toISOString() }); return [200, full(path, docs.get(path))];
}
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' };
async function net(route, me) {
  const q = route.request(), u = new URL(q.url()), send = (s, b) => route.fulfill({ status: s, headers: cors, contentType: 'application/json', body: JSON.stringify(b) }); if (u.hostname === '127.0.0.1') return route.continue(); if (q.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
  if (u.hostname === 'accounts.google.com') { const p = u.searchParams; if (p.get('scope') !== 'openid email') throw new Error('登入要的東西變多了：' + p.get('scope')); return route.fulfill({ status: 302, headers: { Location: `${p.get('redirect_uri')}#${new URLSearchParams({ state: p.get('state'), id_token: jwt({ iss: 'https://accounts.google.com', aud: p.get('client_id'), nonce: p.get('nonce'), email: me, exp: sec() + 3600 }) })}` } }); }
  if (u.hostname === 'identitytoolkit.googleapis.com') { const b = q.postDataJSON(); if (u.pathname.endsWith(':delete')) { gone.push(mailOf(b.idToken)); return send(200, {}); } const m = mailOf(new URLSearchParams(b.postBody).get('id_token')); return send(200, { idToken: idOf(m), refreshToken: 'R:' + m, localId: 'u-' + m, email: m, expiresIn: '3600' }); }
  if (u.hostname === 'securetoken.googleapis.com') { const m = new URLSearchParams(q.postData()).get('refresh_token').slice(2); return send(200, { id_token: idOf(m), refresh_token: 'R:' + m, expires_in: '3600' }); }
  if (u.hostname !== 'firestore.googleapis.com') return route.abort(); const m = mailOf(q.headers().authorization.slice(7)), commit = u.pathname.endsWith(':commit'), path = decodeURIComponent(u.pathname.split('/documents')[1].replace(/^\/|:commit$/g, '')); if (q.method() !== 'GET') writes.push(`${m} ${q.method()} ${path || 'commit'}`);
  if (EMU) { const r = await fetch(`http://${EMU}${u.pathname}${u.search}`, { method: q.method(), headers: { Authorization: q.headers().authorization, 'Content-Type': 'application/json' }, body: q.postData() || undefined }); return route.fulfill({ status: r.status, headers: cors, contentType: 'application/json', body: await r.text() }); }
  if (commit) { const w = q.postDataJSON().writes[0].update, k = w.name.split('/documents/')[1]; return send(...store(m, 'PATCH', k, w)); } return send(...store(m, q.method(), path, q.postDataJSON()));
}

// ── 操作 ──
const br = await chromium.launch(), bad = [], t0 = Date.now(); let step = '', n = 0; const check = (ok, what) => { n++; if (!ok) bad.push(`${step}：${what}`); };
async function person(me, { state = {}, w = 390, ua } = {}) {
  const c = await br.newContext({ serviceWorkers: 'block', viewport: { width: w, height: 880 }, reducedMotion: 'reduce', userAgent: ua, deviceScaleFactor: SHOT ? 2 : 1 }), p = await c.newPage(), seen = []; await c.route('**/*', r => net(r, me)); p.on('request', q => seen.push(new URL(q.url()).pathname)); p.on('pageerror', e => bad.push(`${step}：程式錯誤 ${e.message}`));
  await c.addInitScript(s => { if (localStorage['t.in']) return; localStorage['t.in'] = 1; for (const [k, v] of Object.entries(s)) localStorage['dd.' + k] = JSON.stringify(v); }, state);
  const ready = async () => { await p.waitForFunction(() => document.querySelector('#view')?.children.length && ![...document.querySelectorAll('#view .loading')].some(e => e.offsetParent), null, { timeout: 15000 }); await p.waitForTimeout(150); }, go = async (h = '') => { await p.goto(base + h); await ready(); }, hash = async h => { await p.evaluate(x => { location.hash = x; }, h); await p.waitForTimeout(100); await ready(); };
  const text = () => p.evaluate(() => document.body.innerText), wait = t => p.waitForFunction(x => document.body?.innerText.includes(x) /* 換頁的瞬間還沒有 body，要繼續等 */, t, { timeout: 12000 }).then(() => true, () => false), shot = async name => { const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); check(over <= 0, `${name}左右超出 ${over}px`); if (SHOT) { mkdirSync('shots', { recursive: true }); await p.screenshot({ path: `shots/gate-${name}.png`, fullPage: true }); } };
  const kept = () => p.evaluate(() => JSON.stringify(Object.keys(localStorage).filter(k => k.startsWith('dd.')).sort().map(k => [k, localStorage[k]]))), locked = () => p.evaluate(() => document.body.classList.contains('locked')); return { c, p, seen, go, hash, text, wait, shot, kept, locked, ready };
}
const login = async x => { await x.p.click('#gg'); await x.p.waitForTimeout(400); await x.ready(); };
try {
  step = '訪客'; { const v = await person(null, { state: STATE }); await v.go(); check(await v.locked(), '一開始沒有停在門口'); check(!await v.p.$('#gpw') && !/用密碼打開/.test(await v.text()), 'Google 開通了，登入畫面還有密碼欄'); check(!v.seen.some(u => /\/(data|tour)\//.test(u)), '還沒進門就讀了資料'); await v.shot('門口'); const was = await v.kept(); await v.p.click('#tour'); check(await v.wait('你現在是 DD 的訪客'), '沒有提醒是訪客'); await v.ready(); await v.shot('訪客速報');
    for (const h of ['s-2330', 's-9991/risk', 'pick', 'hold', 'trap', 'acct', 'set']) { await v.hash(h); const t = await v.text(); check(!/讀不到/.test(t), `${h} 讀不到`); check(/你現在是 DD 的訪客/.test(t), `${h} 沒有提醒是訪客`); } check(await v.kept() === was, '動到了這台原本的紀錄'); check(!v.seen.some(u => /\/data\//.test(u)), '讀了上鎖的資料'); await v.c.close(); }
  step = '主人'; const b = await person(BOSS, { state: STATE }); await b.go('?pw'); check(!await b.p.$('#gg'), '備用入口不該有 Google 按鈕'); await b.p.fill('#gpw', 'wrong-password-1'); await b.p.click('.gate form button'); check(await b.wait('密碼不對'), '密碼錯了沒有說'); await b.p.fill('#gpw', PW1); await b.p.click('.gate form button'); await b.p.waitForFunction(() => !document.body.classList.contains('locked')); await b.ready(); check(!/訪客|示意資料/.test(await b.text()), '看到的不是真實資料');
  await b.hash('set/push'); check(await b.wait('打開推播'), '主人不能開推播'); const own = await b.kept(); await b.hash('acct'); await b.p.click('#in'); await b.p.waitForTimeout(400); await b.ready(); check(await b.wait(BOSS), '主人沒有登入成功'); check(await b.wait('輸入網站密碼，打開這個功能'), '看不到家人朋友'); await b.shot('主人還沒打開');
  await b.p.fill('#fp', 'wrong-password-1'); await b.p.click('#fk button'); check(await b.wait('密碼不對'), '打開名單時密碼錯了沒有說'); await b.p.fill('#fp', PW1); await b.p.click('#fk button'); check(await b.wait('名單上有 0 個人'), '沒有打開'); const invite = async m => { await b.p.fill('#fm', m); await b.p.click('#fa button'); return b.wait('名單上有 1 個人'); }; check(await invite('Mom@example.com'), '加不進名單'); await b.shot('主人的名單');
  check(!writes.some(w => /users|commit/.test(w)), '沒有打開同步，卻上傳了紀錄'); check((await b.kept()).includes(JSON.parse(own).find(x => x[0] === 'dd.memo')[1].slice(0, 30).replaceAll('"', '\\"')), '登入後原本的紀錄變了');
  step = '陌生人'; { const x = await person(WHO); await x.go(); await login(x); check(await x.wait('這個帳號還不在名單上') && (await x.text()).includes(WHO), '沒有說明不在名單上'); check(await x.locked() && !x.seen.some(u => /\/data\//.test(u)), '沒有擋住'); check(gone.includes(WHO), '沒有刪掉陌生人的登入紀錄'); check(!/dd\.auth/.test(await x.kept()), '這台還留著陌生人的登入'); await x.shot('不在名單上'); await x.c.close(); }
  step = '家人'; const m = await person(MOM, { state: { wl: ['2330'] } }); await m.go(); await login(m); check(!await m.locked() && m.seen.some(u => /\/data\//.test(u)), '進不去'); check(!/訪客|示意資料/.test(await m.text()), '看到的不是真實資料'); await m.hash('acct'); check(await m.wait('網站主人看不到'), '沒有說明紀錄只在這台'); await m.p.waitForTimeout(300); check(!/家人朋友/.test(await m.p.innerText('#view')), '家人看得到名單'); await m.shot('家人的帳號');
  await m.hash('set/push'); check(await m.wait('手機推播目前只有網站主人能用'), '家人開得了主人的推播'); check(await m.p.isHidden('#pb'), '家人看到管理員的按鈕'); const w0 = writes.length; await m.hash('s-2330'); await m.p.evaluate(() => { localStorage['dd.memo'] = '{}'; }); await m.p.waitForTimeout(3200); check(writes.length === w0, '沒有打開同步，卻上傳了紀錄'); await m.p.reload(); await m.ready(); check(!await m.locked(), '重新打開又要登入');
  await m.hash('acct'); await m.p.click('#syn'); check(await m.wait('✓ 已同步'), '打開同步之後沒有成功'); check(writes.some(w => w.startsWith(MOM)), '同步沒有上傳'); await m.shot('家人打開同步');
  step = '移除'; await b.p.click('[data-off]'); await b.p.click('[data-off]'); check(await b.wait('名單上有 0 個人'), '移除不了'); await m.go(); await m.p.waitForFunction(() => document.body.classList.contains('locked'), null, { timeout: 12000 }).catch(() => {}); check(await m.locked(), '移除之後還進得來'); check(!gone.includes(MOM), '把家人的帳號刪掉了，他的雲端紀錄會接不回來');
  step = '換密碼'; await invite(MOM); await m.go(); await login(m); check(!await m.locked(), '加回名單後進不去'); await build(PW2); await m.go(); check(await m.wait('網站主人換過密碼，但還沒更新給你的鑰匙'), '沒有說明換過密碼'); await b.go(); check(await b.locked(), '換密碼之後，舊的還打得開'); await b.p.fill('#gpw', PW2); await b.p.click('.gate form button'); await b.p.waitForFunction(() => !document.body.classList.contains('locked')); await b.ready(); await b.hash('acct');
  check(await b.wait('名單上有 1 個人') && !await b.p.$('#fp'), '主人在門口輸入新密碼後，名單沒有自動接上'); await m.go(); check(!await m.locked(), '鑰匙更新後，家人沒有自動進來'); await m.hash('acct'); await m.p.click('#out').catch(() => {}); await m.p.waitForFunction(() => document.body.classList.contains('locked'), null, { timeout: 12000 }).catch(() => {}); check(await m.locked(), '登出之後沒有鎖上'); await b.c.close(); await m.c.close();
  step = '管理員'; { const direct = async x => { await x.go(); await login(x); }, enter = async (x, pw) => { await x.p.fill('#gpw', pw); await x.p.click('.gate form button'); await x.p.waitForFunction(() => !document.body.classList.contains('locked')); await x.ready(); };
    // 換過密碼，先用密碼進來再登入 Google：到「家人朋友」重新打開
    await build(PW1); const v = await person(BOSS); await v.go('?pw'); await enter(v, PW1); await v.hash('acct'); await v.p.click('#in'); await v.p.waitForTimeout(400); await v.ready(); check(await v.wait('網站密碼換過了'), '沒有提醒主人重新打開'); await v.p.fill('#fp', PW1); await v.p.click('#fk button'); check(await v.wait('名單上有 1 個人'), '重新打開後名單不見了'); await v.c.close();
    // 換過密碼，直接用 Google 登入：補一次新密碼就好
    await build(PW2); const x = await person(BOSS); await direct(x); check(await x.wait('網站密碼換過了。你是管理員') && await x.locked(), '換密碼後沒有請管理員補密碼'); check(await x.p.isVisible('#gpw'), '密碼欄沒有打開'); await x.shot('管理員補密碼'); await enter(x, PW2); await x.hash('acct'); check(await x.wait('你是管理員') && await x.wait('名單上有 1 個人'), '補了密碼，名單沒有打開'); await x.shot('管理員');
    // 換一台：直接用 Google 進來，也認得是管理員
    const y = await person(BOSS); await direct(y); check(!await y.locked(), '管理員不能直接用 Google 進來'); await y.hash('acct'); check(await y.wait('你是管理員'), '沒有認出管理員'); await y.p.waitForTimeout(200); check(!/網站主人看不到/.test(await y.text()), '把管理員當成家人說明');
    // 推播要用密碼那把鑰匙：管理員從設定頁進備用入口補一次，家人看不到這個按鈕
    await y.hash('set/push'); await y.p.click('#pb'); await y.p.waitForSelector('#gpw'); await enter(y, PW2); await y.hash('set/push'); check(await y.wait('打開推播'), '管理員補了密碼還是不能開推播'); await y.c.close();
    // 還沒開通 Google：密碼是唯一的入口，一定要在
    { const o = await person(null); await o.c.route('**/config.js', r => r.fulfill({ contentType: 'text/javascript', body: "export const CLOUD = { apiKey: '', projectId: '', clientId: '' };" })); await o.go(); check(await o.p.isVisible('#gpw') && await o.wait('我是網站主人，用密碼打開'), '還沒開通 Google，卻沒有密碼欄'); await enter(o, PW2); check(!await o.locked(), '用密碼進不去'); await o.c.close(); }
    // 還沒放過鑰匙的新網站
    await x.p.evaluate(async () => (await import('./cloud.js')).family().share('')); await x.c.close(); const z = await person(BOSS); await direct(z); check(await z.wait('你是管理員，Google 登入成功了') && await z.locked(), '第一次登入沒有說明還差密碼'); await enter(z, PW2); await z.c.close(); const w = await person(BOSS); await direct(w); check(!await w.locked(), '輸入過一次密碼，下次還是不能直接登入'); await w.c.close(); }
  step = 'LINE 裡面'; { const l = await person(null, { w: 360, state: { set: { size: 'xl', theme: 'light' } }, ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Safari Line/14.0' }); await l.go(); check(!await l.p.$('#gg') && await l.wait('用瀏覽器打開'), '沒有提醒換瀏覽器'); await l.shot('LINE'); await l.c.close(); }
} catch (e) { bad.push(`${step}：做到一半停下來。${e.message.split('\n')[0]}`); }
await br.close(); srv.close(); rmSync(dir, { recursive: true, force: true });
for (const x of bad) console.log('✘ ' + x); console.log(`門口：檢查 ${n} 項，${bad.length ? `有 ${bad.length} 項不對` : '全部通過'}（${EMU ? '官方模擬器，' : ''}${Math.round((Date.now() - t0) / 1000)} 秒）`); process.exit(bad.length ? 1 : 0);
