// 登入與同步：憑證核對、過期換新、兩台同時上傳、第一次連結、隨機操作後每台都要一樣
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ready, readConfig, signInURL, readReturn, claims, wrong, why, firebase } from '../web/core/google.js';
import { syncOnce } from '../web/core/sync.js';
import { count } from '../web/core/merge.js';

const CONF = { apiKey: 'AIzaSyTEST-test_1234567890abcdefghijk', projectId: 'demo-dd', clientId: '1234567890-abc123.apps.googleusercontent.com' }, jwt = o => ['e30', Buffer.from(JSON.stringify(o)).toString('base64url'), 'x'].join('.');
test('設定：從主控台複製的整段文字找出三個值；少一個就不算設定好', () => {
  const c = readConfig(`const firebaseConfig = {\n  apiKey: "${CONF.apiKey}",\n  authDomain: "demo-dd.firebaseapp.com",\n  projectId: "demo-dd",\n  appId: "1:2:web:3"\n};\n${CONF.clientId}`); assert.deepEqual(c, CONF); assert.ok(ready(c)); assert.equal(ready({ ...c, clientId: '' }), false); assert.equal(ready({ ...c, projectId: '../x' }), false); assert.deepEqual(readConfig('亂打'), { apiKey: '', projectId: '', clientId: '' });
});
test('登入網址只要信箱，不要名字和照片；回來的憑證逐項核對', () => {
  const u = new URL(signInURL({ clientId: CONF.clientId, redirect: 'https://a.github.io/DD/', state: 's1', nonce: 'n1' })); assert.equal(u.host, 'accounts.google.com'); assert.equal(u.searchParams.get('scope'), 'openid email'); assert.equal(u.searchParams.get('redirect_uri'), 'https://a.github.io/DD/');
  const good = { nonce: 'n1', aud: CONF.clientId, iss: 'https://accounts.google.com', exp: 2000, name: '王小明' }, at = { clientId: CONF.clientId, nonce: 'n1', now: 1e6 }; assert.deepEqual(claims(jwt(good)), good); assert.equal(wrong(good, at), '');
  for (const o of [{ nonce: 'x' }, { aud: 'x' }, { iss: 'https://evil.example' }, { exp: 100 }]) assert.notEqual(wrong({ ...good, ...o }, at), ''); assert.notEqual(wrong(null, at), ''); assert.equal(claims('亂碼'), null);
  assert.deepEqual(readReturn('#state=s&id_token=t'), { state: 's', token: 't', error: '' }); assert.equal(readReturn('#error=access_denied&state=s').error, 'access_denied'); assert.equal(readReturn('#home'), null); assert.equal(readReturn('#id_token=t'), null);
});
// 假的 Google／Firebase：檢查送出的格式，並可指定要出什麼錯
function fakeNet() {
  const docs = new Map(), log = []; let tick = 0, ids = 0; const F = { docs, log, valid: new Set(), bad: null, nonce: false, rt: true }, res = (status, b) => ({ ok: status < 300, status, json: async () => b }), err = (status, st, message) => res(status, { error: { code: status, status: st, message } });
  F.net = async (url, o = {}) => {
    const u = new URL(url), b = o.body; log.push(`${o.method || 'GET'} ${u.host}${u.pathname}`); if (F.bad) { const x = F.bad(u, o); if (x === 'net') throw new TypeError('斷線'); if (x) return err(...x); }
    if (u.host.startsWith('identitytoolkit')) { if (u.pathname.endsWith(':delete')) return res(200, {}); const p = new URLSearchParams(JSON.parse(b).postBody); if (F.nonce && !p.get('nonce')) return err(400, 'INVALID_ARGUMENT', 'MISSING_OR_INVALID_NONCE : Nonce is missing in the request.'); const t = 'id' + ++ids; F.valid.add(t); return res(200, { localId: 'U1', idToken: t, refreshToken: 'R1', expiresIn: '3600', email: 'a@example.com', displayName: '王小明' }); }
    if (u.host.startsWith('securetoken')) { if (!F.rt || new URLSearchParams(b).get('refresh_token') !== 'R1') return err(400, '', 'TOKEN_EXPIRED'); const t = 'id' + ++ids; F.valid.add(t); return res(200, { id_token: t, refresh_token: 'R1', expires_in: '3600', user_id: 'U1' }); }
    if (!F.valid.has((o.headers?.Authorization || '').slice(7))) return err(401, 'UNAUTHENTICATED', 'bad token'); if (u.pathname.endsWith(':commit')) { const [w] = JSON.parse(b).writes, k = '/v1/' + w.update.name, d = docs.get(k), c = w.currentDocument; if (c.exists === false && d) return err(409, 'ALREADY_EXISTS', 'x'); if (c.updateTime && c.updateTime !== d?.updateTime) return err(400, 'FAILED_PRECONDITION', 'x'); docs.set(k, { fields: w.update.fields, updateTime: 't' + ++tick }); return res(200, {}); }
    const k = u.pathname, d = docs.get(k);
    if (o.method === 'DELETE') { docs.delete(k); return res(200, {}); } return d ? res(200, d) : err(404, 'NOT_FOUND', 'Document "projects/demo-dd/databases/(default)/documents/users/U1" not found.');
  };
  return F;
}
const session = (F, clock = { t: 0 }) => { let a = null; const auth = { get: () => a, set: v => { a = v; } }; return { auth, clock, P: firebase({ conf: CONF, auth, net: F.net, now: () => clock.t }) }; };
test('換成 Firebase 登入、快過期先換新、被拒絕就換新再試一次', async () => {
  const F = fakeNet(), s = session(F); assert.deepEqual(await s.P.enter(jwt({}), 'raw'), { rt: 'R1', uid: 'U1', email: 'a@example.com', name: '王小明' }); assert.equal(await s.P.read(), null); await s.P.write('內容', undefined); const r = await s.P.read(); assert.equal(r.text, '內容');
  F.log.length = 0; s.clock.t = 3500e3; await s.P.read(); assert.match(F.log[0], /securetoken/); F.valid.clear(); F.log.length = 0; await s.P.read(); assert.equal(F.log.length, 3, '401 之後換新並重試'); await assert.rejects(s.P.write('舊版', 't0'), e => e.conflict === true); await assert.rejects(s.P.write('x', undefined), e => e.conflict === true);
  F.nonce = true; assert.equal((await session(F).P.enter(jwt({}), 'raw')).uid, 'U1'); assert.equal(await s.P.drop(), true); assert.equal(await s.P.read(), null);
});
test('登入失效要回報，斷線不能當成登出；錯誤說明看得懂', async () => {
  const F = fakeNet(), s = session(F); await s.P.enter(jwt({}), 'raw'); s.P.forget(); F.rt = false; await assert.rejects(s.P.read(), e => e.out === true && /重新登入/.test(e.message)); F.rt = true; F.bad = () => 'net'; await assert.rejects(s.P.read(), e => e.net === true && !e.out);
  F.bad = u => u.host.startsWith('firestore') && [403, 'PERMISSION_DENIED', 'Missing or insufficient permissions.']; await assert.rejects(s.P.read(), /存取規則/); F.bad = u => u.host.startsWith('firestore') && [404, 'NOT_FOUND', 'The database (default) does not exist for project demo-dd']; await assert.rejects(s.P.read(), /還沒建立 Firestore/);
  assert.match(why(400, { error: { message: 'API key not valid. Please pass a valid API key.' } }), /apiKey/); assert.match(why(400, { error: { message: 'CONFIGURATION_NOT_FOUND' } }), /還沒開啟 Google 登入/); assert.match(why(429, {}), /免費用量/);
});

// ── 多台裝置 ──
const device = () => { const m = new Map(); return { get: (k, d) => m.has(k) ? JSON.parse(m.get(k)) : d, raw: (k, v) => { m.set(k, JSON.stringify(v)); return true; }, del: k => m.delete(k), keys: () => [...m.keys()], set(k, v) { if (m.get(k) === JSON.stringify(v)) return; this.raw(k, v); this.raw('tm', { ...this.get('tm', {}), [k]: Date.now() }); } }; };
const cloud = () => { let d = null, n = 0; const C = { writes: 0, hook: null, get text() { return d?.text; }, wipe() { d = null; }, P: { read: async () => d && { ...d }, write: async (text, rev) => { if (C.hook) { const h = C.hook; C.hook = null; await h(); } if (d?.rev !== rev) throw Object.assign(new Error('x'), { conflict: true }); C.writes++; d = { text, rev: ++n }; } } }; return C; };
const buy = (i, o = {}) => ({ i, t: 'buy', id: '2330', d: '2026-01-02', q: 1000, p: 100, fee: 0, tax: 0, n: '', u: Date.now(), ...o }), go = (C, D, choice) => syncOnce({ store: D, P: C.P, uid: 'U1', choice });
test('第一台上傳、第二台下載；沒有修改時不重傳', async () => {
  const C = cloud(), A = device(), B = device(); A.set('tx', [buy('aaaa1')]); A.set('rules', { one: 15 }); A.raw('auth', { rt: '秘密' }); assert.equal((await go(C, A)).state, 'ok'); assert.ok(!C.text.includes('秘密')); const r = await go(C, B); assert.deepEqual(r.down.sort(), ['rules', 'tx']); assert.deepEqual(B.get('tx'), A.get('tx')); assert.equal(C.writes, 1); await go(C, A); await go(C, B); assert.equal(C.writes, 1);
});
test('第一次連結時兩邊都有資料：先問，再照選擇做', async () => {
  const make = async () => { const C = cloud(), A = device(), B = device(); A.set('tx', [buy('aaaa1')]); await go(C, A); B.set('tx', [buy('bbbb1', { p: 101 })]); B.set('cap', 5); return { C, B }; };
  let { C, B } = await make(), r = await go(C, B); assert.equal(r.state, 'ask'); assert.equal(r.here.tx, 1); assert.equal(C.writes, 1); assert.equal(B.get('sync'), undefined); await go(C, B, 'both'); assert.deepEqual(B.get('tx').map(t => t.i), ['aaaa1', 'bbbb1']);
  ({ C, B } = await make()); await go(C, B, 'cloud'); assert.deepEqual(B.get('tx').map(t => t.i), ['aaaa1']); assert.equal(B.get('cap'), undefined); assert.equal(C.writes, 1); ({ C, B } = await make()); await go(C, B, 'here'); assert.deepEqual(JSON.parse(C.text).data.tx.map(t => t.i), ['bbbb1']);
});
test('同一筆買賣兩台都記過：會先問；選「合併」只留一份，選「全部留」就兩筆都在', async () => {
  const make = async (...b) => { const C = cloud(), A = device(), B = device(); A.set('tx', [buy('aaaa1'), buy('aaaa2', { p: 90 })]); await go(C, A); B.set('tx', b); return { C, A, B }; };
  let { C, B } = await make(buy('bbbb1'), buy('bbbb2', { p: 95 })), r = await go(C, B); assert.deepEqual([r.state, r.twin], ['ask', 1]); await go(C, B, 'both'); assert.deepEqual(B.get('tx').map(t => t.i), ['aaaa1', 'aaaa2', 'bbbb2']); assert.deepEqual(JSON.parse(C.text).data.tx.map(t => t.i), ['aaaa1', 'aaaa2', 'bbbb2']);
  ({ C, B } = await make(buy('bbbb1'))); await go(C, B, 'both'); assert.deepEqual(B.get('tx').map(t => t.i), ['aaaa1', 'aaaa2']);
  ({ C, B } = await make(buy('bbbb1'))); await go(C, B, 'all'); assert.deepEqual(B.get('tx').map(t => t.i), ['aaaa1', 'aaaa2', 'bbbb1']);
  ({ C, B } = await make(buy('bbbb1', { p: 101 }))); r = await syncOnce({ store: B, P: C.P, uid: 'U1', auto: true }); assert.equal(r.state, 'ok', '私人快照版沒有重複就直接合併'); assert.equal(B.get('tx').length, 3);
  ({ C, B } = await make(buy('bbbb1'))); assert.equal((await syncOnce({ store: B, P: C.P, uid: 'U1', auto: true })).state, 'ask', '有重複就算是自動合併也要先問');
});
test('兩台同時上傳：後到的重新合併，不會蓋掉前一台', async () => { const C = cloud(), A = device(), B = device(); await go(C, A); await go(C, B); A.set('tx', [buy('aaaa1')]); B.set('tx', [buy('bbbb1')]); C.hook = () => go(C, B); await go(C, A); assert.deepEqual(JSON.parse(C.text).data.tx.map(t => t.i), ['aaaa1', 'bbbb1']); });
test('上傳途中又改了東西：新的修改不會被寫回的內容蓋掉', async () => { const C = cloud(), A = device(); A.set('tx', [buy('aaaa1')]); A.set('wls', { cur: 0, g: [{ n: '甲', ids: ['2330', '2317'] }] }); await go(C, A); A.set('tx', [...A.get('tx'), buy('aaaa2')]); C.hook = () => { A.set('tx', [...A.get('tx'), buy('aaaa3')]); A.set('wls', { cur: 0, g: [{ n: '甲', ids: ['2330'] }] }); }; const r = await go(C, A); assert.ok(r.more); assert.deepEqual(A.get('tx').map(t => t.i), ['aaaa1', 'aaaa2', 'aaaa3']); assert.deepEqual(A.get('wls').g[0].ids, ['2330']); await go(C, A); assert.deepEqual(count(JSON.parse(C.text).data), { ...count({}), tx: 3, watch: 1 }); });
test('雲端資料在別台刪掉後，這台不會自己又傳上去；換另一個帳號登入要重新確認', async () => { const C = cloud(), A = device(); A.set('tx', [buy('aaaa1')]); await go(C, A); C.wipe(); assert.equal((await go(C, A)).state, 'gone'); assert.equal(C.text, undefined); const D = cloud(), Z = device(); Z.set('tx', [buy('zzzz1')]); await syncOnce({ store: Z, P: D.P, uid: 'U2' }); assert.equal((await syncOnce({ store: A, P: D.P, uid: 'U2' })).state, 'ask'); });
test('雲端內容壞掉時不動這台的資料', async () => { const A = device(); A.set('tx', [buy('aaaa1')]); await assert.rejects(syncOnce({ store: A, uid: 'U1', P: { read: async () => ({ text: '{壞掉', rev: 1 }), write: async () => assert.fail('不該上傳') } }), /格式不對/); assert.equal(A.get('tx').length, 1); });
test('三台隨機增刪改、隨機同步：最後每台都一樣，沒刪的一筆都沒少', async () => {
  let s = 7; const rnd = n => (s = (s * 1103515245 + 12345) % 2147483648) % n; for (let round = 0; round < 25; round++) {
    const C = cloud(), D = [device(), device(), device()], alive = new Set(), watch = new Set(); let id = 0, clock = Date.now(); for (const d of D) await go(C, d, 'both');
    for (let k = 0; k < 40; k++) {
      const d = D[rnd(3)], tx = d.get('tx', []), w = d.get('wls', { cur: 0, g: [{ n: '甲', ids: [] }] }), op = rnd(6); clock++;
      if (op === 0) { const i = 'item' + ++id; alive.add(i); d.set('tx', [...tx, buy(i, { u: clock })]); } else if (op === 1 && tx.some(t => !t.x)) { const t = tx.filter(t => !t.x)[0]; alive.delete(t.i); d.set('tx', tx.map(x => x.i === t.i ? { ...x, x: 1, u: clock } : x)); }
      else if (op === 2) { const c = String(1000 + ++id); watch.add(c); w.g[0].ids.push(c); d.set('wls', w); } else if (op === 3 && w.g[0].ids.length) { watch.delete(w.g[0].ids[0]); w.g[0].ids.shift(); d.set('wls', w); } else await go(C, d);
    }
    for (let k = 0; k < 2; k++) for (const d of D) await go(C, d); const live = d => (d.get('tx') || []).filter(t => !t.x).map(t => t.i).sort(), wl = d => [...(d.get('wls')?.g[0]?.ids || [])].sort(); for (const d of D) { assert.deepEqual(live(d), [...alive].sort()); assert.deepEqual(wl(d), [...watch].sort()); } const n = C.writes; for (const d of D) await go(C, d); assert.equal(C.writes, n, '沒有修改就不再上傳');
  }
});
test('網頁上可複製的存取規則，和專案裡的規則檔相同', () => { const js = readFileSync(new URL('../web/views/acct.js', import.meta.url), 'utf8'), t = /export const RULES = `([\s\S]+?)`;/.exec(js)[1]; assert.equal(t, readFileSync(new URL('../firebase/firestore.rules', import.meta.url), 'utf8')); });
test('家人朋友：鑰匙、名單的格式；不在名單上是 403，主人還沒放是 null；陌生人的登入紀錄刪得掉', async () => {
  const F = fakeNet(), s = session(F), log = []; await s.P.enter(jwt({}), 'raw'); let say = () => [200, {}]; const P = firebase({ conf: CONF, auth: s.auth, now: () => 0, net: async (u, o = {}) => { if (/securetoken|identitytoolkit/.test(u)) return F.net(u, o); log.push([o.method || 'GET', decodeURIComponent(new URL(u).pathname.split('/documents/')[1]), o.body]); const [st, b] = say(); return { ok: st < 300, status: st, json: async () => b }; } });
  say = () => [200, { fields: { k: { stringValue: 'KEY' } } }]; assert.equal(await P.key(), 'KEY'); say = () => [404, { error: { status: 'NOT_FOUND', message: 'Document "projects/demo-dd/databases/(default)/documents/site/key" not found.' } }]; assert.equal(await P.key(), null); say = () => [403, { error: { status: 'PERMISSION_DENIED', message: 'x' } }]; await assert.rejects(P.key(), e => e.status === 403);
  say = () => [200, { documents: [{ name: 'projects/demo-dd/databases/(default)/documents/members/b+1@example.com' }, { name: 'x/members/a@example.com' }] }]; assert.deepEqual(await P.members(), ['a@example.com', 'b+1@example.com']); say = () => [200, {}]; assert.deepEqual(await P.members(), []);
  log.length = 0; await P.invite('b+1@example.com'); await P.remove('b+1@example.com'); await P.share('KEY'); await P.share(''); assert.deepEqual(log.map(x => x.slice(0, 2)), [['PATCH', 'members/b+1@example.com'], ['DELETE', 'members/b+1@example.com'], ['PATCH', 'site/key'], ['DELETE', 'site/key']]); assert.deepEqual(JSON.parse(log[2][2]), { fields: { k: { stringValue: 'KEY' }, v: { integerValue: '1' } } }); F.log.length = 0; await P.leave(); assert.ok(F.log.some(x => x.endsWith('accounts:delete')));
});
test('用信箱註冊：密碼只送給 Google；要按過確認信才算數；申請只能送自己的；錯誤說明看得懂', async () => {
  const log = []; let a = null, ok = false, bad = null; const auth = { get: () => a, set: v => { a = v; } }, id = () => jwt({ email: 'Aunt@example.net', email_verified: ok });
  const P = firebase({ conf: CONF, auth, now: () => 0, net: async (u, o = {}) => { const x = new URL(u); log.push([o.method || 'GET', x.host.split('.')[0], decodeURIComponent(x.pathname.split(/\/documents\/|\/v1\//).at(-1)), o.body]); if (bad) return { ok: false, status: 400, json: async () => ({ error: { message: bad } }) }; return { ok: true, status: 200, json: async () => x.host.startsWith('securetoken') ? { id_token: id(), refresh_token: 'R', expires_in: '3600' } : { idToken: id(), refreshToken: 'R', localId: 'U9', email: 'Aunt@example.net', expiresIn: '3600' } }; } });
  assert.deepEqual(await P.join('Aunt@example.net', 'long-enough-1'), { rt: 'R', uid: 'U9', email: 'Aunt@example.net', name: '' }); assert.ok(!JSON.stringify(a).includes('long-enough'), '密碼不能留在這台'); await P.confirm(); assert.equal(await P.checked(), false); ok = true; assert.equal(await P.checked(), true, '按過確認信之後要看得出來');
  log.length = 0; await P.ask(); await P.unask(); await P.unask('b@example.com'); assert.deepEqual(log.map(x => [x[0], x[2]]), [['PATCH', 'requests/aunt@example.net'], ['DELETE', 'requests/aunt@example.net'], ['DELETE', 'requests/b@example.com']]); assert.deepEqual(JSON.parse(log[0][3]), { fields: { v: { integerValue: '1' } } }, '申請裡不放別的東西');
  bad = 'OPERATION_NOT_ALLOWED'; await assert.rejects(P.join('a@example.net', 'x'), /還沒開放用信箱註冊/); bad = 'EMAIL_EXISTS'; await assert.rejects(P.join('a@example.net', 'x'), /註冊過了/); bad = 'INVALID_LOGIN_CREDENTIALS'; await assert.rejects(P.login('a@example.net', 'x'), /信箱或密碼不對/); bad = 'WEAK_PASSWORD : Password should be at least 6 characters'; await assert.rejects(P.join('a@example.net', 'x'), /密碼太簡單/); bad = 'TOO_MANY_ATTEMPTS_TRY_LATER : x'; await assert.rejects(P.login('a@example.net', 'x'), /試太多次/);
  bad = 'EMAIL_NOT_FOUND'; await P.reset('nobody@example.net'); // 不說有沒有註冊過
});
test('存取規則：Gmail 只認 Google 登入，管理員也是；申請只有管理員看得到全部', () => {
  const t = readFileSync(new URL('../firebase/firestore.rules', import.meta.url), 'utf8'); assert.match(t, /email_verified == true && \(google\(\) \|\| !mail\(\)\.matches/); assert.match(t, /function owner\(\) \{ return signed\(\) && google\(\) &&/); assert.match(t, /match \/requests\/\{email\} \{\s+allow get, list: if owner\(\);/);
});
