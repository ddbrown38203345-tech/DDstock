// 用服務帳戶自動設定 Firebase：假的 Google 核對每一個要求，不連到真的網路
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, verify } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { gunzipSync } from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { PLACE, firebase, readKey } from '../lib/firebase.mjs';
import { config, host } from '../scripts/firebase.mjs';
import { saltOf } from '../scripts/lock.mjs';
import { bitsOf, keyOf, ownSalt, toB64 } from '../web/core/lock.js';
import { topicOf } from '../web/core/push.js';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 }), PEM = privateKey.export({ type: 'pkcs8', format: 'pem' }), BOT = 'bot@example.com', KEY = JSON.stringify({ type: 'service_account', project_id: 'demo-dd', client_email: BOT, private_key: PEM }), ROOT = new URL('../', import.meta.url), RULES = readFileSync(new URL('firebase/firestore.rules', ROOT), 'utf8');
// 假的 Google：網站、規則、資料庫都記在這裡
function google(o = {}) {
  const G = { sites: o.sites || [], rules: o.rules, docs: {}, up: new Map(), live: null, log: [], keep: 0, fail: null }, V = {}; let n = 0; const res = (status, b = {}) => ({ ok: status < 300, status, json: async () => b }), site = id => ({ name: `projects/demo-dd/sites/${id}`, defaultUrl: `https://${id}.web.app` });
  G.net = async (url, q = {}) => {
    const u = new URL(url), m = q.method || 'GET', p = u.pathname, b = typeof q.body === 'string' ? JSON.parse(q.body) : q.body; G.log.push(`${m} ${u.host}${p}`); const bad = G.fail?.(u, m); if (bad) return res(...bad);
    if (u.host === 'oauth2.googleapis.com') { const [h, c, s] = b.get('assertion').split('.'), d = JSON.parse(Buffer.from(c, 'base64url')); assert.ok(verify('RSA-SHA256', Buffer.from(`${h}.${c}`), publicKey, Buffer.from(s, 'base64url')), '簽章要對'); assert.equal(d.iss, BOT); assert.ok(d.exp - d.iat <= 3600); return res(200, { access_token: 'T', expires_in: 3600 }); }
    assert.equal(q.headers.Authorization, 'Bearer T');
    if (u.host === 'identitytoolkit.googleapis.com') return p.endsWith('/config') ? res(200, { client: { apiKey: 'AIzaSyTEST-test_1234567890abcdefghijk' } }) : res(200, { enabled: o.google !== false, clientId: '1234567890-abc123.apps.googleusercontent.com', clientSecret: 'SECRET' });
    if (u.host === 'firebaserules.googleapis.com') { if (m === 'POST' && p.endsWith('/rulesets')) { G.next = b.source.files[0].content; return res(200, { name: 'projects/demo-dd/rulesets/new' }); } if (m === 'GET' && p.endsWith('/releases/cloud.firestore')) return G.rules == null ? res(404, { error: { message: 'x' } }) : res(200, { rulesetName: 'projects/demo-dd/rulesets/old' }); if (m === 'GET') return res(200, { source: { files: [{ content: G.rules }] } }); assert.equal(m, G.rules == null ? 'POST' : 'PATCH'); assert.equal((b.release || b).rulesetName, 'projects/demo-dd/rulesets/new'); G.rules = G.next; return res(200); }
    if (u.host === 'firestore.googleapis.com') { const k = decodeURIComponent(p.split('/documents/')[1]); if (m === 'DELETE') { delete G.docs[k]; return res(200); } if (m === 'PATCH') { assert.deepEqual(u.searchParams.getAll('updateMask.fieldPaths').sort(), Object.keys(b.fields).sort()); G.docs[k] = { ...G.docs[k], ...b.fields }; return res(200); } if (k.includes('/')) return G.docs[k] ? res(200, { fields: G.docs[k] }) : res(404); const rows = Object.entries(G.docs).filter(([x]) => x.startsWith(k + '/')).map(([x, fields]) => ({ name: 'a/' + x, fields })), at = +(u.searchParams.get('pageToken') || 0); return res(200, { documents: rows.slice(at, at + 1), nextPageToken: rows.length > at + 1 ? String(at + 1) : undefined }); }
    if (u.host === 'up.example') { G.up.set(p.split('/').at(-1), Buffer.from(q.body)); return res(200); }
    if (p.endsWith('/projects/demo-dd/sites')) { if (m === 'GET') return res(200, { sites: G.sites.map(site) }); const id = u.searchParams.get('siteId'); if (o.taken?.includes(id)) return res(400, { error: { message: 'reserved' } }); G.sites.push(id); return res(200, site(id)); }
    if (p.endsWith('/versions')) { const name = `${p.slice(9)}/v${++n}`; V[name] = { config: b.config, files: {} }; return res(200, { name }); }
    if (p.endsWith(':populateFiles')) { const v = V[p.slice(9, -14)]; Object.assign(v.files, b.files); return res(200, { uploadUrl: 'https://up.example/x', uploadRequiredHashes: Object.values(b.files).filter(h => !G.up.has(h)) }); }
    if (m === 'PATCH' && V[p.slice(9)]) { assert.equal(b.status, 'FINALIZED'); V[p.slice(9)].done = true; return res(200); }
    if (p.endsWith('/releases')) { const v = V[u.searchParams.get('versionName')]; assert.ok(v.done, '檔案到齊、版本封好才能發布'); for (const h of Object.values(v.files)) assert.ok(G.up.has(h)); G.live = v; return res(200); }
    if (p.endsWith('/channels/live')) { G.keep = b.retainedReleaseCount; return res(200); } throw new Error('沒想到的要求：' + m + p);
  };
  G.F = firebase(readKey(KEY), { net: G.net, pause: 0, log() {} }); return G;
}
const site = files => { const d = mkdtempSync(tmpdir() + '/dd-fb-'); for (const [f, t] of Object.entries(files)) { mkdirSync(`${d}/${f}`.replace(/\/[^/]+$/, ''), { recursive: true }); writeFileSync(`${d}/${f}`, t); } return d; };

test('金鑰檔：複製時常見的問題自己修好；貼錯東西會說是哪一種，不帶出內容', () => {
  const o = JSON.parse(KEY), nice = JSON.stringify(o, null, 2), body = nice.slice(1, -1), want = readKey(KEY);
  for (const [name, t] of [['排好版', nice], ['前面有看不見的字', '\ufeff' + nice], ['前後多了字', '金鑰：\n' + nice + '\n以上'], ['少了大括號', body], ['少了最後的大括號', nice.slice(0, -1)], ['彎引號', nice.replace(/"/g, '”')], ['私鑰變成真的換行', nice.replace(/\\n/g, '\n')], ['Windows 的換行', nice.replace(/\n/g, '\r\n')]]) assert.deepEqual(readKey(t), want, name);
  const pem = o.private_key;
  for (const [t, re] of [["var admin = require('firebase-admin');\nvar serviceAccount = require('path/to/serviceAccountKey.json');", /範例程式碼/], ['{"web":{"client_id":"a","client_secret":"b"}}', /用戶端密鑰/], ['const firebaseConfig = { apiKey: "a" }', /登入設定/], [pem, /只貼了私鑰/], ['0123456789abcdef0123456789abcdef01234567', /編號/], [BOT, /信箱/], ['C:\\Users\\me\\Downloads\\demo-dd.json', /檔案的名稱/], ['https://console.firebase.google.com/', /網址/], [nice.slice(0, nice.indexOf('BEGIN')), /前半段/], [nice.replace(/"project_id"[^\n]*\n/, ''), /少了一部分/], ['你好', /看不出/]])
    assert.throws(() => readKey(t), e => re.test(e.message) && /^FIREBASE_KEY 不是完整的金鑰檔/.test(e.message) && ![BOT, pem.slice(40, 80), 'Users'].some(x => e.message.includes(x)), String(re));
});
test('金鑰檔：沒設定是 null，貼不完整說得清楚，錯誤說明不帶出內容', () => { assert.equal(readKey(''), null); assert.equal(readKey(undefined), null); for (const t of ['{', '{}', KEY.slice(0, 80), JSON.stringify({ project_id: 'a', client_email: BOT, private_key: 'x' })]) assert.throws(() => readKey(t), e => /完整的金鑰檔/.test(e.message) && !e.message.includes('@')); assert.equal(readKey(KEY).project, 'demo-dd'); });
test('登入設定：自己從專案讀出三個公開識別碼，寫成網頁讀得懂的檔；用戶端密鑰不會寫進去；沒開 Google 登入就說清楚', async () => {
  const d = site({ 'config.js': 'x' }); try { await config(google().F, d + '/config.js'); const t = readFileSync(d + '/config.js', 'utf8'), { CLOUD } = await import('data:text/javascript,' + encodeURIComponent(t)); assert.deepEqual(CLOUD, { apiKey: 'AIzaSyTEST-test_1234567890abcdefghijk', projectId: 'demo-dd', clientId: '1234567890-abc123.apps.googleusercontent.com' }); assert.doesNotMatch(t, /SECRET/); await assert.rejects(config(google({ google: false }).F, d + '/config.js'), /還沒開啟 Google 登入/); } finally { rmSync(d, { recursive: true, force: true }); }
});
test('網址：已經有的就沿用，不會每次都建新的；沒有才建立；名字被用走了就在後面加字', async () => {
  const a = google({ sites: ['demo-dd', 'dd-test'] }); assert.deepEqual(await a.F.site('dd-test'), { id: 'dd-test', url: 'https://dd-test.web.app/', fresh: false }); const b = google({ sites: ['demo-dd'] }); assert.equal((await b.F.site('dd-test')).fresh, true); assert.deepEqual(b.sites, ['demo-dd', 'dd-test']);
  const c = google({ sites: ['demo-dd'], taken: ['dd-test'] }), r = await c.F.site('dd-test'); assert.match(r.id, /^dd-test-\w{3,5}$/); assert.deepEqual(await c.F.site('dd-test'), { ...r, fresh: false }, '下一次要找得到加過字的那一個');
});
test('規則：內容一樣就不動；要換的時候，原本填的信箱照樣帶過去；從來沒有規則就新增', async () => {
  const me = 'own' + 'er@example.com', mine = RULES.replace(PLACE + "'", me + "'"), a = google({ rules: mine }); assert.equal(await a.F.rules(RULES), false); assert.ok(!a.log.some(x => /^(POST|PATCH) firebaserules/.test(x)));
  const b = google({ rules: `allow if mail() == '${me}';` }); assert.equal(await b.F.rules(RULES), true); assert.equal(b.rules, mine); const c = google(); assert.equal(await c.F.rules(RULES), true); assert.equal(c.rules, RULES);
});
test('整套發布：檔案內容正確、只傳缺的、只留兩版；鑰匙和通知主題算得和網頁一樣；第二次不重傳沒變的', async () => {
  const d = site({ 'index.html': '<h1>嗨</h1>', 'data/k/2330.json': 'x'.repeat(500), 'data/同樣.json': 'x'.repeat(500) }), G = google({ sites: ['demo-dd'], rules: RULES }), opt = { dir: d, want: 'dd-test', password: 'Correct-Horse-99x', repo: 'a/b', rules: RULES, rounds: 1000 };
  try {
    const r = await host(G.F, opt); assert.deepEqual([r.url, r.files, r.sent, r.fresh, r.changed], ['https://dd-test.web.app/', 3, 2, true, false]); assert.deepEqual(Object.keys(G.live.files).sort(), ['/data/k/2330.json', '/data/同樣.json', '/index.html']); const z = G.up.get(G.live.files['/index.html']); assert.equal(gunzipSync(z).toString(), '<h1>嗨</h1>'); assert.equal(createHash('sha256').update(z).digest('hex'), G.live.files['/index.html']); assert.equal(G.keep, 2); assert.equal(G.live.config.headers[0].headers['X-Robots-Tag'], 'noindex, nofollow');
    const salt = saltOf('a/b'), k = G.docs['site/key']; assert.equal(k.k.stringValue, toB64(await bitsOf(opt.password, salt, 1000))); assert.equal(k.t.stringValue, await topicOf(await keyOf(opt.password, await ownSalt(salt), 1000))); assert.equal(k.url.stringValue, r.url); assert.equal((await host(G.F, opt)).sent, 0); await assert.rejects(host(G.F, { ...opt, password: 'short' }), /SITE_PASSWORD/); assert.ok(!G.log.some(x => x.includes('/users')), '不讀使用者的紀錄');
  } finally { rmSync(d, { recursive: true, force: true }); }
});
test('自己的 Gmail 名單：名單上的都進得來；只管自己放的，網頁上加的不動；沒設或有一行打錯，不會把人移掉；不說是哪些', async () => {
  const d = site({ 'index.html': 'x' }), G = google({ sites: ['dd-test'], rules: RULES }), opt = { dir: d, want: 'dd-test', password: 'Correct-Horse-99x', repo: 'a/b', rules: RULES, rounds: 1000 }, at = m => 'members/' + m, who = () => Object.keys(G.docs).filter(k => k.startsWith('members/')).map(k => k.slice(8)).sort(), go = async mine => { const r = await host(G.F, { ...opt, mine }); assert.ok(!JSON.stringify(r).includes('@'), '回報的內容不能有信箱'); assert.equal(r.inside, who().length, '現在進得來的有幾個'); return [r.mails, r.odd]; };
  try {
    G.docs[at('web@example.com')] = { v: { integerValue: '1' }, k: { stringValue: 'K' } }; assert.deepEqual(await go(undefined), [null, 0]); assert.deepEqual(who(), ['web@example.com']);
    assert.deepEqual(await go(' A@example.com\r\nb+1@example.com，a@example.com web@example.com\n'), [[3, 2, 0], 0]); assert.deepEqual(who(), ['a@example.com', 'b+1@example.com', 'web@example.com']); assert.equal(G.docs[at('a@example.com')].g.integerValue, '1'); assert.equal(G.docs[at('web@example.com')].k.stringValue, 'K', '網頁上加的不改');
    assert.deepEqual(await go('a@example.com\nb+1example.com'), [[1, 0, 0], 1]); assert.equal(who().length, 3, '打錯一行，不能把原本的移掉'); assert.deepEqual(await go(''), [null, 0]); assert.equal(who().length, 3); assert.deepEqual(await go('a@example.com'), [[1, 0, 1], 0]); assert.deepEqual(who(), ['a@example.com', 'web@example.com']);
  } finally { rmSync(d, { recursive: true, force: true }); }
});
test('連不上會再試；權限不夠不重試，標成要人處理，信箱遮住；資料多頁都讀得到', async () => {
  const G = google(); let n = 0; G.fail = (u, m) => u.host.startsWith('firestore') && ++n < 3 ? [503, {}] : 0; await G.F.patch('push/a', { ack: 1 }); await G.F.patch('push/b', { n: '乙' }); assert.equal(n, 4); assert.deepEqual(await G.F.list('push'), [{ id: 'a', ack: 1 }, { id: 'b', n: '乙' }]); assert.deepEqual(await G.F.get('push/b'), { n: '乙' }); assert.equal(await G.F.get('push/none'), null);
  n = 0; G.fail = u => u.host.startsWith('firebasehosting') ? (n++, [403, { error: { message: `${BOT} does not have permission` } }]) : 0; await assert.rejects(G.F.site('dd-test'), e => e.fixed && e.status === 403 && !e.message.includes('@')); assert.equal(n, 1); G.fail = u => u.host.startsWith('firebasehosting') ? (n++, [500, {}]) : 0; n = 0; await assert.rejects(G.F.site('dd-test'), e => !e.fixed); assert.equal(n, 4);
});
test('流程檔：沒有金鑰就略過；設定在上鎖之後、打包之前；放到 Firebase 是另外一步，失敗不影響原本的網址；公開的檢查流程拿不到金鑰', () => {
  const r = spawnSync(process.execPath, ['scripts/firebase.mjs', '--host'], { cwd: ROOT, env: { ...process.env, FIREBASE_KEY: '', GITHUB_STEP_SUMMARY: '' }, encoding: 'utf8' }); assert.equal(r.status, 0); assert.match(r.stdout, /沒有設定 FIREBASE_KEY，略過/); const w = spawnSync(process.execPath, ['scripts/firebase.mjs', '--host'], { cwd: ROOT, env: { ...process.env, FIREBASE_KEY: '{壞的', GITHUB_STEP_SUMMARY: '' }, encoding: 'utf8' }); assert.equal(w.status, 0); assert.match(w.stdout, /::warning::.*完整的金鑰檔/); assert.doesNotMatch(w.stdout, /壞的/);
  const y = readFileSync(new URL('.github/workflows/update.yml', ROOT), 'utf8'), at = t => { const i = y.indexOf(t); assert.ok(i > 0, t); return i; }; assert.ok(at('scripts/lock.mjs') < at('firebase.mjs --config') && at('firebase.mjs --config') < at('upload-pages-artifact')); const job = y.split('\n  host:\n')[1].split('\n  record:\n')[0].split('\n  # ')[0]; assert.match(job, /needs: data/); assert.doesNotMatch(y.split('\n  deploy:\n')[1].split('\n  # ')[0], /host/); assert.doesNotMatch(job, /echo.*\$\{\{ secrets/); assert.doesNotMatch(readFileSync(new URL('.github/workflows/check.yml', ROOT), 'utf8'), /secrets\./);
});
