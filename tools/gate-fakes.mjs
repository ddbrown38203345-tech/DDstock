// gate 與 gate-paths 共用的本機網站與假服務。每次呼叫 fakeCloud 都是一份獨立的雲端資料。
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { lock, saltOf, tour } from '../scripts/lock.mjs';
import { bitsOf, entryLink, makeEntry, toB64 } from '../web/core/lock.js';

export const BOSS = 'boss@example.com';
const CONF = { apiKey: 'AIzaSyTEST-test_1234567890abcdefghijk', projectId: 'demo-dd', clientId: '1234567890-abc123.apps.googleusercontent.com' }, small = { days: 700, stocks: 12, tour: true };

// ── 網站：真的程式，加上兩份編出來的資料。一份當成真的（上鎖），一份給訪客 ──
export async function fakeSite(password, sample) {
  const dir = mkdtempSync(join(tmpdir(), 'dd-gate-')), web = join(dir, 'web'), site = join(dir, 'site'); mkdirSync(web);
  for (const f of readdirSync('web')) if (!f.startsWith('data')) cpSync(join('web', f), join(web, f), { recursive: true });
  writeFileSync(join(web, 'config.js'), `export const CLOUD = ${JSON.stringify(CONF)};\n`);
  // 完整流程產生整站資料，排列組合只需兩個可彼此辨別的小行情檔。
  function data(folder, guest) {
    const f = join(folder, 'market.json');
    if (sample) {
      mkdirSync(folder, { recursive: true });
      writeFileSync(f, JSON.stringify(guest ? sample.guest : sample.locked));
    } else {
      tour(folder, small);
      if (!guest) writeFileSync(f, JSON.stringify({ ...JSON.parse(readFileSync(f, 'utf8')), demo: undefined }));
    }
  }
  data(join(web, 'data'), false);
  const { pub, secret } = await makeEntry(), DOOR = entryLink('', secret);
  const build = async pw => { await lock({ from: web, to: site, password: pw, repo: 't/ddstock', rounds: 2000, entry: pub }); data(join(site, 'tour'), true); };
  const rawOf = async pw => toB64(await bitsOf(pw, saltOf('t/ddstock'), 2000));
  await build(password);
  return { dir, site, DOOR, build, rawOf };
}
export const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };

// ── 假的 Google 和雲端。規則和 firebase/firestore.rules 說的一樣 ──
export function fakeCloud(EMU) {
  // 假憑證在 Node 與瀏覽器都能產生和讀取，不依賴 Node 專用的 Buffer。
  const b64 = o => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(o)))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
  const read = t => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(t.split('.')[1].replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0))));
  const jwt = o => `${b64({ alg: 'none', typ: 'JWT' })}.${b64(o)}.`, sec = () => Math.floor(Date.now() / 1000), docs = new Map(), gone = [], writes = [], sent = [], refused = new Set(); let old = false; // old：雲端還是舊的規則
  // 換新憑證時，登入的時間（auth_time）不變，「登出所有裝置」就是看這個
  const idOf = (m, at = sec()) => jwt({ iss: `https://securetoken.google.com/${CONF.projectId}`, aud: CONF.projectId, sub: 'u-' + m, user_id: 'u-' + m, email: m, email_verified: true, iat: sec(), auth_time: +at, exp: sec() + 3600, firebase: { sign_in_provider: 'google.com', identities: {} } }), mailOf = t => read(t).email;
  const val = (path, k) => { const v = docs.get(path)?.fields[k]; return v?.stringValue ?? (v ? +v.integerValue : undefined); };
  function store(c, method, path, body, q = new URLSearchParams()) {
    const m = c.email, fine = !(val('out/' + c.sub, 'at') > c.auth_time), member = fine && (m === BOSS || !old && docs.has('members/' + m)), no = [403, { error: { status: 'PERMISSION_DENIED', message: 'Missing or insufficient permissions.' } }], none = [404, { error: { status: 'NOT_FOUND', message: `Document "projects/demo-dd/databases/(default)/documents/${path}" not found.` } }], full = (k, d) => ({ name: 'projects/demo-dd/databases/(default)/documents/' + k, fields: d.fields, updateTime: d.at });
    if (path === 'members') return member ? [200, { documents: [...docs].filter(([k]) => k.startsWith('members/')).map(([k, d]) => full(k, d)) }] : no;
    const [coll, id] = path.split('/'), W = method === 'PATCH', mask = q.getAll('updateMask.fieldPaths'), next = { ...(mask.length && docs.get(path)?.fields), ...body?.fields };
    const board = !old && method === 'GET' && /^site\/(live|tick|us)$/.test(path); // 上了鎖的盤中快照：不用登入也讀得到
    const ok = board || (path === 'site/fg' ? !old && member && (!W || Object.keys(body.fields).every(k => 'dv'.includes(k))) : coll === 'site' ? member && (method === 'GET' || W && Object.keys(body.fields).every(k => 'kv'.includes(k))) : coll === 'members' ? W ? !old && fine && (id === m || member && /^[^@/ ]+@[^@/ ]+\.[^@/ ]+$/.test(id) && id === id.toLowerCase()) && !docs.has(path) && next.k?.stringValue === val('site/key', 'k') : member : id !== c.sub ? false : coll === 'out' ? method === 'GET' || W && !old && member && +next.at.integerValue <= Date.now() / 1000 && !(val(path, 'at') > +next.at.integerValue) : coll === 'push' ? !old && (W ? member : fine) : coll === 'users' && (W ? member : fine));
    if (!ok) return no; if (method === 'GET') return docs.has(path) ? [200, full(path, docs.get(path))] : none; if (method === 'DELETE') { docs.delete(path); return [200, {}]; } docs.set(path, { fields: next, at: new Date().toISOString() }); return [200, full(path, docs.get(path))];
  }
  const emu = async (method, path, auth, body) => { const r = await fetch(`http://${EMU}${path}`, { method, headers: { ...(auth && { Authorization: auth }), 'Content-Type': 'application/json' }, body }); return [r.status, await r.text()]; }, ROOT = `/v1/projects/${CONF.projectId}/databases/(default)/documents/`;
  // GitHub 用服務帳戶放東西、看東西：不受規則限制
  const admin = async (path, o) => { const fields = Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' ? { integerValue: String(v) } : { stringValue: v }])); if (EMU) await emu('PATCH', `${ROOT}${path}?${Object.keys(o).map(k => 'updateMask.fieldPaths=' + k).join('&')}`, 'Bearer owner', JSON.stringify({ fields })); else docs.set(path, { fields: { ...docs.get(path)?.fields, ...fields }, at: new Date().toISOString() }); };
  const peek = async path => { if (!EMU) return docs.get(path)?.fields || null; const [s, t] = await emu('GET', ROOT + encodeURI(path), 'Bearer owner'); return s === 200 ? JSON.parse(t).fields : null; };
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' };
  async function net(route, me) {
    const q = route.request(), u = new URL(q.url()), send = (s, b) => route.fulfill({ status: s, headers: cors, contentType: 'application/json', body: JSON.stringify(b) }); if (u.hostname === '127.0.0.1') return route.continue(); if (q.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (/k=[\w-]{43}/.test(u.href) || Object.values(q.headers()).some(v => /k=[\w-]{43}/.test(v))) refused.add('專用連結的鑰匙送到了 ' + u.hostname);
    if (u.hostname === 'accounts.google.com') { const p = u.searchParams; if (p.get('scope') !== 'openid email profile') throw new Error('登入要的東西變多了：' + p.get('scope')); return route.fulfill({ status: 302, headers: { Location: `${p.get('redirect_uri')}#${new URLSearchParams(me() ? { state: p.get('state'), id_token: jwt({ iss: 'https://accounts.google.com', aud: p.get('client_id'), nonce: p.get('nonce'), email: me(), name: '不該出現的姓名', picture: `https://lh3.googleusercontent.com/a/${me().replace(/\W/g, '-')}=s96-c`, exp: sec() + 3600 }) } : { state: p.get('state'), error: 'access_denied' })}` } }); }
    if (u.hostname === 'identitytoolkit.googleapis.com') { const b = q.postDataJSON(); if (u.pathname.endsWith(':delete')) { gone.push(mailOf(b.idToken)); return send(200, {}); } if (u.pathname.endsWith(':lookup')) return send(200, { users: [{ createdAt: '1790000000000', lastLoginAt: String(Date.now()) }] });
      const m = mailOf(new URLSearchParams(b.postBody).get('id_token')); return send(200, { idToken: idOf(m), refreshToken: `${sec()}:${m}`, localId: 'u-' + m, email: m, displayName: '不該出現的姓名', expiresIn: '3600' }); }
    if (u.hostname === 'securetoken.googleapis.com') { const r = new URLSearchParams(q.postData()).get('refresh_token'), i = r.indexOf(':'); if (r.startsWith('dead')) return send(400, { error: { message: 'TOKEN_EXPIRED' } }); return send(200, { id_token: idOf(r.slice(i + 1), r.slice(0, i)), refresh_token: r, expires_in: '3600' }); }
    // 頭貼：work 開頭的那個當作讀不到
    if (u.hostname === 'lh3.googleusercontent.com') { if (q.headers().referer) refused.add('讀頭貼時帶了網址'); return u.pathname.includes('/work') ? route.abort() : route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" fill="#2b7a4b"/><circle cx="48" cy="38" r="18" fill="#ffe0bd"/><path d="M12 96a36 30 0 0 1 72 0z" fill="#ffe0bd"/></svg>' }); }
    if (u.hostname === 'ntfy.sh') { sent.push([u.pathname, q.postData()]); return send(200, {}); }
    if (u.hostname !== 'firestore.googleapis.com') return route.abort(); const auth = q.headers().authorization, who = auth ? read(auth.slice(7)) : {}, commit = u.pathname.endsWith(':commit'), path = decodeURIComponent(u.pathname.split('/documents')[1].replace(/^\/|:commit$/g, '')); if (q.method() !== 'GET') writes.push(`${who.email} ${q.method()} ${path || 'commit'}`);
    if (EMU) { const [s, t] = await emu(q.method(), u.pathname + u.search, auth, q.postData() || undefined); return route.fulfill({ status: s, headers: cors, contentType: 'application/json', body: t }); }
    if (commit) { const w = q.postDataJSON().writes[0].update, k = w.name.split('/documents/')[1]; return send(...store(who, 'PATCH', k, w)); } return send(...store(who, q.method(), path, q.postDataJSON(), u.searchParams));
  }
  return { net, admin, peek, gone, writes, sent, refused, remove: m => EMU ? emu('DELETE', ROOT + 'members/' + encodeURIComponent(m), 'Bearer owner') : docs.delete('members/' + m), legacy(on) { old = on; } };
}

// 含標題、欄位、提示、錯誤與折疊標題。按鈕、空白和真正收起的內文不算。登入畫面上使用者指定的原文也不算，一個字都不能改，由 gate.mjs 逐句核對。
export function gateWords(doc = document) {
  const card = doc.querySelector('.gate'); if (!card) return 0;
  const walker = doc.createTreeWalker(card, NodeFilter.SHOW_TEXT); let all = '';
  for (let n; (n = walker.nextNode());) {
    const p = n.parentElement;
    if (p.closest('button,a,svg') || p.closest('details:not([open])') && !p.closest('summary') ||
        !p.getClientRects().length || doc.defaultView.getComputedStyle(p).visibility === 'hidden') continue;
    all += n.data;
  }
  const own = ['DD自製的台股看盤和風險控制網站', '登入只用來認出你，只會用到信箱和頭貼，並不會收集任何個人資訊。', '不用帳號也不會留下資料，功能都一樣（但數字是編的示意資料，不是真實行情）'];
  return [...own.reduce((s, x) => s.replace(x, ''), all.replace(/\s/g, ''))].length;
}
