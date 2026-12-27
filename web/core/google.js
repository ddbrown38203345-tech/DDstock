// Google 登入與 Firebase 的網路介面：直接照官方 REST 格式呼叫，不載入外部程式，瀏覽器與測試共用
const AUTH = 'https://accounts.google.com/o/oauth2/v2/auth', IDP = 'https://identitytoolkit.googleapis.com/v1/accounts:', TOKEN = 'https://securetoken.googleapis.com/v1/token', DB = 'https://firestore.googleapis.com/v1/projects/';
export const ready = c => /^[\w-]{20,80}$/.test(c?.apiKey || '') && /^[a-z][a-z0-9-]{4,40}$/.test(c?.projectId || '') && /^[\w-]{10,100}\.apps\.googleusercontent\.com$/.test(c?.clientId || '');
// 從 Firebase 主控台複製的整段文字裡，挑出需要的三個值
export function readConfig(text) { const g = k => new RegExp(`${k}["']?\\s*[:=]\\s*["']([^"'\\s]+)["']`).exec(text)?.[1] || ''; return { apiKey: g('apiKey'), projectId: g('projectId'), clientId: /[\w-]{10,100}\.apps\.googleusercontent\.com/.exec(text)?.[0] || '' }; }

// ── 登入：導向 Google，帶著一次性的 state 與 nonce，回來時逐項核對 ──
// 只要信箱，不要姓名和照片：信箱是用來核對名單的
export const signInURL = ({ clientId, redirect, state, nonce }) => `${AUTH}?${new URLSearchParams({ client_id: clientId, redirect_uri: redirect, response_type: 'id_token', scope: 'openid email', state, nonce, prompt: 'select_account' })}`;
export function readReturn(hash) { const p = new URLSearchParams(String(hash).replace(/^#/, '')); return p.get('state') && (p.get('id_token') || p.get('error')) ? { state: p.get('state'), token: p.get('id_token') || '', error: p.get('error') || '' } : null; }
export function claims(jwt) { try { return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(String(jwt).split('.')[1].replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)))); } catch { return null; } }
// 憑證必須是發給這個網站、這一次登入、還沒過期的。簽章由 Firebase 檢查
export function wrong(c, { clientId, nonce, now = Date.now() }) {
  if (!c) return 'Google 回傳的內容讀不懂'; if (c.nonce !== nonce) return '這份登入憑證不是這一次要求的'; if (c.aud !== clientId) return '這份登入憑證不是發給這個網站的';
  if (!/^(https:\/\/)?accounts\.google\.com$/.test(c.iss || '')) return '這份登入憑證不是 Google 發的'; if (!(c.exp * 1000 > now - 6e5)) return '登入憑證已過期，請確認裝置的時間正確'; return '';
}
// 雲端的錯誤代碼換成看得懂、知道要做什麼的說明
export function why(status, body) {
  const e = body?.error || {}, m = `${typeof e === 'string' ? e : ''} ${e.status || ''} ${e.message || ''}`;
  if (/CONFIGURATION_NOT_FOUND|OPERATION_NOT_ALLOWED/.test(m)) return 'Firebase 還沒開啟 Google 登入（Authentication → Sign-in method）'; if (/API key not valid|API_KEY_INVALID/i.test(m)) return '設定裡的 apiKey 不正確'; if (/referer|referrer|API_KEY_HTTP/i.test(m)) return '這把 apiKey 不允許這個網址使用，請到 Google Cloud 的憑證頁修改限制';
  if (/EMAIL_EXISTS/.test(m)) return '這個信箱註冊過了，請改按「登入」'; if (/INVALID_LOGIN_CREDENTIALS|INVALID_PASSWORD|EMAIL_NOT_FOUND/.test(m)) return '信箱或密碼不對'; if (/WEAK_PASSWORD|PASSWORD_DOES_NOT_MEET/.test(m)) return '密碼太簡單，請換長一點的';
  if (/TOO_MANY_ATTEMPTS/.test(m)) return '試太多次了，請過幾分鐘再試'; if (/INVALID_EMAIL|MISSING_EMAIL/.test(m)) return '信箱的格式不對'; if (/PASSWORD_LOGIN_DISABLED|ADMIN_ONLY_OPERATION/.test(m)) return '這個網站還沒開放用信箱註冊，請改用 Google';
  if (/INVALID_IDP_RESPONSE|INVALID_CREDENTIAL/.test(m)) return 'Firebase 不接受這次登入，請確認用戶端 ID 屬於同一個 Firebase 專案'; if (/USER_DISABLED/.test(m)) return '這個帳號已被停用'; if (/TOKEN_EXPIRED|INVALID_REFRESH_TOKEN|USER_NOT_FOUND|INVALID_ID_TOKEN|MISSING_REFRESH/.test(m)) return '登入已經失效，請重新登入。這台的資料都還在';
  if (/database .*(does not exist|not found)|has not been used in project|firestore.* disabled/i.test(m)) return '還沒建立 Firestore 資料庫'; if (status === 403) return '資料庫不允許這個帳號存取，請確認已經貼上存取規則'; if (status === 429) return '今天的免費用量用完了，明天會自動恢復同步'; return `雲端回應錯誤（${status}）`;
}

// auth：{ get(), set(v) }，保存登入憑證的地方。回傳 enter 登入、read 讀、write 寫、drop 刪除
export function firebase({ conf, auth, net = (...a) => fetch(...a), now = Date.now }) {
  let id = '', exp = 0; const key = '?key=' + encodeURIComponent(conf.apiKey), json = b => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
  async function call(url, o = {}) {
    let r; try { r = await net(url, { credentials: 'omit', cache: 'no-store', referrerPolicy: 'strict-origin-when-cross-origin', signal: AbortSignal.timeout(20000), ...o }); } catch { throw Object.assign(new Error('連不到雲端，恢復連線後會自動再試'), { net: true }); }
    const b = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(why(r.status, b)), { status: r.status, code: `${b.error?.status || ''} ${b.error?.message || b.error || ''}`, net: r.status >= 500 }); return b;
  }
  const keep = (t, sec) => { id = t; exp = now() + (+sec || 3600) * 1000; };
  async function token(force) {
    if (id && !force && now() < exp - 3e5) return id; const a = auth.get(); if (!a?.rt) throw Object.assign(new Error('登入已經失效，請重新登入。這台的資料都還在'), { out: true });
    try { const r = await call(TOKEN + key, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: a.rt }).toString() }); keep(r.id_token, r.expires_in); if (r.refresh_token && r.refresh_token !== a.rt) auth.set({ ...a, rt: r.refresh_token }); return id; }
    catch (e) { if (/TOKEN_EXPIRED|INVALID_REFRESH_TOKEN|USER_DISABLED|USER_NOT_FOUND/.test(e.code || '')) e.out = true; throw e; }
  }
  // 用信箱和密碼：密碼只送給 Google，這裡不留。沒開放這個方式時，Google 回的是 OPERATION_NOT_ALLOWED
  const byMail = async (what, email, password) => {
    let r; try { r = await call(`${IDP}${what}${key}`, json({ email, password, returnSecureToken: true })); } catch (e) { if (/OPERATION_NOT_ALLOWED/.test(e.code || '')) e.message = '這個網站還沒開放用信箱註冊，請改用 Google'; throw e; }
    if (!r.idToken || !r.refreshToken || !r.localId) throw new Error('沒有完成登入，請再試一次'); keep(r.idToken, r.expiresIn); auth.set({ rt: r.refreshToken, uid: r.localId, email: r.email || email, name: '' }); return auth.get();
  };
  const letter = b => { const o = json(b); return call(`${IDP}sendOobCode${key}`, { ...o, headers: { ...o.headers, 'X-Firebase-Locale': 'zh-TW' } }); };
  const root = `${conf.projectId}/databases/(default)/documents`, mine = () => `${root}/users/${auth.get()?.uid || ''}`, doc = () => DB + mine(), who = (mail, at = 'members') => `${DB}${root}/${at}/${encodeURIComponent(mail)}`, me = () => (auth.get()?.email || '').toLowerCase(), names = async at => ((await db(`${DB}${root}/${at}?pageSize=300`)).documents || []).map(d => decodeURIComponent(d.name.split('/').at(-1))).sort(), KEY = `${DB}${root}/site/key`;
  const none = e => e.status === 404 && !/database/i.test(e.code.replace(/databases\/\(default\)\/documents/, '')), field = v => ({ method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: v }) }); // none：資料庫在，只是還沒有這一份
  async function db(url, o = {}, again = true) { const t = await token(); try { return await call(url, { ...o, headers: { ...o.headers, Authorization: 'Bearer ' + t } }); } catch (e) { if (e.status !== 401 || !again) throw e; await token(true); return db(url, o, false); } }
  return {
    async enter(jwt, raw) {
      const go = more => call(`${IDP}signInWithIdp${key}`, json({ postBody: new URLSearchParams({ id_token: jwt, providerId: 'google.com', ...more }).toString(), requestUri: 'http://localhost', returnSecureToken: true }));
      let r; try { r = await go({}); } catch (e) { if (!/NONCE/.test(e.code || '')) throw e; r = await go({ nonce: raw }); } if (!r.idToken || !r.refreshToken || !r.localId) throw new Error('Firebase 沒有完成登入，請再試一次');
      keep(r.idToken, r.expiresIn); auth.set({ rt: r.refreshToken, uid: r.localId, email: r.email || '', name: r.displayName || '' }); return auth.get();
    },
    // 用其他信箱註冊、登入。註冊要按過確認信裡的連結才算數，免得有人拿別人的信箱來用
    join: (email, pw) => byMail('signUp', email, pw), login: (email, pw) => byMail('signInWithPassword', email, pw),
    async confirm() { await letter({ requestType: 'VERIFY_EMAIL', idToken: await token() }); }, async checked() { return claims(await token(true))?.email_verified === true; },
    // 不說這個信箱有沒有註冊過，免得被拿來查
    async reset(email) { try { await letter({ requestType: 'PASSWORD_RESET', email }); } catch (e) { if (!/EMAIL_NOT_FOUND/.test(e.code || '')) throw e; } },
    async read() { try { const r = await db(doc()); return { text: r.fields?.d?.stringValue || '', rev: r.updateTime }; } catch (e) { if (none(e)) return null; throw e; } },
    // rev：讀到的版本。雲端在這之間被別台改過就不寫入，回報 conflict 讓流程重新合併
    async write(text, rev) {
      const w = { update: { name: 'projects/' + mine(), fields: { d: { stringValue: text }, v: { integerValue: '1' } } }, currentDocument: rev ? { updateTime: rev } : { exists: false } };
      try { await db(`${DB}${root}:commit`, json({ writes: [w] })); } catch (e) { if (e.status === 409 || e.status === 404 || /FAILED_PRECONDITION/.test(e.code || '')) e.conflict = true; throw e; }
    },
    // 先刪資料，再刪登入帳號。登入太久時 Google 會要求重新登入才能刪帳號，這時回傳 false
    async drop() { try { await db(doc(), { method: 'DELETE' }); } catch (e) { if (e.status !== 404) throw e; } try { await call(`${IDP}delete${key}`, json({ idToken: await token() })); return true; } catch { return false; } },
    // 只刪登入帳號，不動資料。不在名單上的人登入過，不留下他的信箱
    async leave() { try { await call(`${IDP}delete${key}`, json({ idToken: await token() })); return true; } catch { return false; } },
    // ── 家人朋友 ──。鑰匙：名單上的人讀得到，不在名單上會是 403，主人還沒放是 null
    async key() { try { return (await db(KEY)).fields?.k?.stringValue || null; } catch (e) { if (none(e)) return null; throw e; } },
    async share(k) { await db(KEY, k ? field({ k: { stringValue: k }, v: { integerValue: '1' } }) : { method: 'DELETE' }); },
    // 名單只有主人看得到、改得了
    members: () => names('members'),
    async invite(mail) { await db(who(mail), field({ v: { integerValue: '1' } })); },
    async remove(mail) { await db(who(mail), { method: 'DELETE' }); },
    // 申請加入：每個人只能送出或收回自己的，只有主人看得到全部
    async ask() { await db(who(me(), 'requests'), field({ v: { integerValue: '1' } })); }, async unask(mail = me()) { await db(who(mail, 'requests'), { method: 'DELETE' }); }, asks: () => names('requests'),
    forget() { id = ''; exp = 0; },
  };
}
