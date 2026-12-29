// 用 Firebase 的服務帳戶金鑰（GitHub Secrets 的 FIREBASE_KEY）替網站做事：放規則、放鑰匙、發布網站、讀各帳號的手機通知設定。
// 直接照 Google 官方的 REST 規格呼叫，不用第三方套件。金鑰和使用者的信箱都不會印出來
import { createHash, createSign } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const HOST = 'https://firebasehosting.googleapis.com/v1beta1/', RULES = 'https://firebaserules.googleapis.com/v1/', IDT = 'https://identitytoolkit.googleapis.com/v2/', DB = 'https://firestore.googleapis.com/v1/', OAUTH = 'https://oauth2.googleapis.com/token';
export const PLACE = '你的信箱@gmail.com';
// 金鑰檔的內容。沒有設回傳 null。複製時常見的問題自己修好：前後多了字、少了最外面的大括號、引號變成彎的、私鑰裡的 \n 變成真的換行
const parse = t => { try { return JSON.parse(t); } catch { return null; } }, whole = o => !!(o?.project_id && o.client_email && /BEGIN PRIVATE KEY/.test(o.private_key || ''));
function mend(text) {
  const t = text.replace(/[\u200b\u2060\ufeff]/g, '').replace(/[“”„＂]/g, '"').replace(/"[^"]*"/g, m => m.replace(/\r?\n/g, '\\n')), a = t.indexOf('{'), b = t.lastIndexOf('}');
  return [parse(text), parse(t.slice(a, b + 1)), parse(`{${t.replace(/^[\s,{]+|[\s,}]+$/g, '')}}`)].find(whole);
}
// 貼錯時說出貼成了什麼。執行紀錄是公開的，所以只說是哪一種，不帶出內容
const KINDS = [
  [/initializeApp|credential\.cert|require\(|path\/to\/serviceAccountKey/, '貼成了 Firebase 畫面上的範例程式碼'],
  [/"(web|installed)"\s*:|client_secret/, '貼成了 Google 登入的用戶端密鑰檔'], [/apiKey|authDomain/, '貼成了網頁用的登入設定'], [/"project_info"/, '貼成了 Android 用的設定檔'],
  [/^-+BEGIN/, '只貼了私鑰那一段'], [/^[0-9a-f]{40}$/i, '只貼了金鑰的編號'], [/^https?:\/\/\S+$/, '貼成了網址'], [/^[^\s{}"]+@[^\s{}"]+$/, '貼成了服務帳戶的信箱'], [/^[^\n{}]+\.json"?$/, '貼成了檔案的名稱或位置'],
  [/BEGIN PRIVATE KEY/, '是對的檔案，但少了一部分'], [/service_account|private_key/, '只貼到前半段，後面被切掉了'],
];
export function readKey(text) {
  const t = String(text || '').trim(); if (!t) return null; const o = mend(t); if (o) return { project: o.project_id, email: o.client_email, pem: o.private_key };
  const kind = KINDS.find(([re]) => re.test(t))?.[1] || '看不出貼的是什麼'; throw new Error(`FIREBASE_KEY 不是完整的金鑰檔：${kind}（共 ${t.length} 個字，完整的大約 2,300 個字）。請把下載的 .json 整個打開，從第一個 { 到最後一個 } 全部貼進去`);
}
const clean = s => String(s).replace(/[\w.+-]+@[\w.-]+/g, '（信箱）').slice(0, 300), wait = ms => new Promise(ok => setTimeout(ok, ms)), str = v => ({ stringValue: String(v) }), int = v => ({ integerValue: String(v) });
export const field = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' ? int(v) : str(v)]));

export function firebase(acc, { net = fetch, now = Date.now, pause = 1000, log = console.log } = {}) {
  let tok = '', till = 0; const P = `projects/${acc.project}`;
  async function token() {
    if (tok && now() < till) return tok; const b = o => Buffer.from(JSON.stringify(o)).toString('base64url'), t = Math.floor(now() / 1000), head = `${b({ alg: 'RS256', typ: 'JWT' })}.${b({ iss: acc.email, scope: 'https://www.googleapis.com/auth/cloud-platform https://www.googleapis.com/auth/firebase', aud: OAUTH, iat: t, exp: t + 3600 })}`;
    let sig; try { sig = createSign('RSA-SHA256').update(head).sign(acc.pem, 'base64url'); } catch { throw new Error('FIREBASE_KEY 裡的私鑰不完整，請重新貼一次'); }
    const r = await go(OAUTH, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${sig}` }) }), o = await r.json().catch(() => ({}));
    if (!o.access_token) throw Object.assign(new Error('Google 不接受 FIREBASE_KEY。金鑰可能已經刪掉或停用，請重新產生一把'), { fixed: true }); tok = o.access_token; till = now() + 3e6; return tok;
  }
  // 連不上、太忙或對方出錯，等一下再試，最多四次
  async function go(url, o, n = 0) { let r; try { r = await net(url, { ...o, signal: AbortSignal.timeout(60000) }); } catch (e) { if (n < 3) { await wait(pause * 2 ** n); return go(url, o, n + 1); } throw new Error('連不上 Google', { cause: e }); } if ((r.status === 429 || r.status >= 500) && n < 3) { await wait(pause * 2 ** n); return go(url, o, n + 1); } return r; }
  // fixed：再試也一樣，要人去改設定
  async function api(url, method = 'GET', body) {
    const r = await go(url, { method, headers: { Authorization: `Bearer ${await token()}`, ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body) }), o = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(clean(`Google 回應 ${r.status}：${o.error?.message || ''}`)), { status: r.status, fixed: r.status < 500 && r.status !== 429 }); return o;
  }
  const doc = path => `${DB}${P}/databases/(default)/documents/${path}`, val = f => f?.stringValue ?? (f?.integerValue == null ? undefined : +f.integerValue);
  const F = {
    // ── 資料庫。服務帳戶不受規則限制，所以只碰需要的這幾份，不去讀使用者的紀錄（users）
    async list(coll) { const out = []; let page = ''; do { const r = await api(`${doc(coll)}?pageSize=300${page && '&pageToken=' + encodeURIComponent(page)}`); for (const d of r.documents || []) out.push({ id: d.name.split('/').at(-1), ...Object.fromEntries(Object.entries(d.fields || {}).map(([k, v]) => [k, val(v)])) }); page = r.nextPageToken || ''; } while (page); return out; },
    // 一份文件的內容；還沒有是 null
    async get(path) { try { return Object.fromEntries(Object.entries((await api(doc(path))).fields || {}).map(([k, v]) => [k, val(v)])); } catch (e) { if (e.status === 404) return null; throw e; } },
    patch: (path, o) => api(`${doc(path)}?${Object.keys(o).map(k => 'updateMask.fieldPaths=' + k).join('&')}`, 'PATCH', { fields: field(o) }),
    del: path => api(doc(path), 'DELETE'),
    // 使用者自己的 Gmail 名單：在名單上的都進得來。只管自己放的那幾份（g），網頁上加的不動；從名單拿掉的就移除（sure 是 false 時不移除：有一行打錯了，分不出是拿掉還是打錯）。回傳 [名單幾個, 新加幾個, 移除幾個]
    async members(mails, sure = true) {
      const at = m => 'members/' + encodeURIComponent(m), has = await F.list('members'), was = new Map(has.map(d => [d.id, d])), add = mails.filter(m => !was.has(m)), off = has.filter(d => sure && d.g === 1 && !mails.includes(d.id));
      for (const m of add) await F.patch(at(m), { v: 1, g: 1 }); for (const d of off) await F.del(at(d.id)); return [mails.length, add.length, off.length];
    },
    // ── 登入要用的三個公開識別碼：從專案自己的設定讀出來，不用人抄
    async config() {
      const [c, g] = [await api(`${IDT}${P}/config`), await api(`${IDT}${P}/defaultSupportedIdpConfigs/google.com`)]; if (!g.enabled) throw new Error('Firebase 還沒開啟 Google 登入（Authentication → Sign-in method）');
      return { apiKey: c.client?.apiKey || '', projectId: acc.project, clientId: g.clientId || '' };
    },
    // ── 規則：內容有變才換。原本填在規則裡的信箱照樣帶過去，不會寫進專案，也不印出來
    async rules(text) {
      const name = `${P}/releases/cloud.firestore`; let old = '', has = true; try { const r = await api(RULES + name), s = await api(RULES + r.rulesetName); old = s.source?.files?.[0]?.content || ''; } catch (e) { if (e.status !== 404) throw e; has = false; }
      const mail = [...old.matchAll(/== '([^'\s]+@[^'\s]+)'/g)].map(m => m[1]).find(m => m !== PLACE), next = mail ? text.replace(`'${PLACE}'`, () => `'${mail}'`) : text; if (next === old) return false;
      const { name: set } = await api(`${RULES}${P}/rulesets`, 'POST', { source: { files: [{ name: 'firestore.rules', content: next }] } }), release = { name, rulesetName: set };
      if (has) await api(RULES + name, 'PATCH', { release }); else await api(`${RULES}${P}/releases`, 'POST', release); return true;
    },
    // ── 網站的位址：已經有這個名字開頭的就用它，沒有才建立；名字被別人用走了，就在後面加幾個字。回傳 { id, url, fresh 是不是剛建立的 }
    async site(want) {
      const all = (await api(`${HOST}${P}/sites?pageSize=100`)).sites || [], of = s => ({ id: s.name.split('/').at(-1), url: `${(s.defaultUrl || '').replace(/\/$/, '')}/` }), had = all.map(of).find(s => s.id === want || s.id.startsWith(want + '-')); if (had) return { ...had, fresh: false };
      for (const id of [want, ...Array.from({ length: 3 }, () => `${want}-${Math.random().toString(36).slice(2, 7)}`)]) try { return { ...of(await api(`${HOST}${P}/sites?siteId=${id}`, 'POST', {})), fresh: true }; } catch (e) { if (![400, 409].includes(e.status)) throw e; }
      throw Object.assign(new Error(`取不到 ${want} 開頭的網址`), { fixed: true });
    },
    // ── 發布：列出每個檔案壓縮後的指紋，Google 說缺哪些就傳哪些，全部到齊才換成新的一版
    async deploy(dir, id, { at = 12 } = {}) {
      const S = `sites/${id}`, files = {}, body = new Map();
      for (const e of readdirSync(dir, { recursive: true, withFileTypes: true })) if (e.isFile()) { const p = `${e.parentPath}/${e.name}`, z = gzipSync(readFileSync(p), { level: 9 }), h = createHash('sha256').update(z).digest('hex'); files['/' + p.slice(dir.length).replaceAll('\\', '/').replace(/^\/+/, '')] = h; body.set(h, p); }
      if (!files['/index.html']) throw new Error('要發布的資料夾裡沒有 index.html');
      // 不給搜尋引擎收錄，也不准別的網站把它包在裡面
      const v = await api(`${HOST}${S}/versions`, 'POST', { config: { headers: [{ glob: '**', headers: { 'Cache-Control': 'max-age=600', 'X-Robots-Tag': 'noindex, nofollow', 'X-Frame-Options': 'DENY', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' } }] } });
      const list = Object.entries(files), need = new Set(); let to = ''; for (let i = 0; i < list.length; i += 1000) { const r = await api(`${HOST}${v.name}:populateFiles`, 'POST', { files: Object.fromEntries(list.slice(i, i + 1000)) }); to = r.uploadUrl || to; for (const h of r.uploadRequiredHashes || []) need.add(h); }
      const queue = [...need], one = async () => { for (let h; (h = queue.pop());) { const r = await go(`${to}/${h}`, { method: 'POST', headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/octet-stream' }, body: gzipSync(readFileSync(body.get(h)), { level: 9 }) }); if (!r.ok) throw new Error(`上傳檔案時 Google 回應 ${r.status}`); } };
      await Promise.all(Array.from({ length: at }, one)); await api(`${HOST}${v.name}?updateMask=status`, 'PATCH', { status: 'FINALIZED' }); await api(`${HOST}${S}/releases?versionName=${v.name}`, 'POST', {});
      // 每次的檔案都重新加密過，內容全部不同。只留前兩版，免費的空間才不會用完
      await api(`${HOST}${S}/channels/live?updateMask=retainedReleaseCount`, 'PATCH', { retainedReleaseCount: 2 }).catch(e => log(`::notice::沒有設定只留兩版：${e.message}`));
      return { files: list.length, sent: need.size };
    },
  };
  return F;
}
