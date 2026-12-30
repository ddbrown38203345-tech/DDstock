// Google 登入與 Firebase 的網路介面：直接照官方 REST 格式呼叫，不載入外部程式，瀏覽器與測試共用
const AUTH = 'https://accounts.google.com/o/oauth2/v2/auth', IDP = 'https://identitytoolkit.googleapis.com/v1/accounts:', TOKEN = 'https://securetoken.googleapis.com/v1/token', DB = 'https://firestore.googleapis.com/v1/projects/';
export const ready = c => /^[\w-]{20,80}$/.test(c?.apiKey || '') && /^[a-z][a-z0-9-]{4,40}$/.test(c?.projectId || '') && /^[\w-]{10,100}\.apps\.googleusercontent\.com$/.test(c?.clientId || '');
// 從 Firebase 主控台複製的整段文字裡，挑出需要的三個值
export function readConfig(text) { const g = k => new RegExp(`${k}["']?\\s*[:=]\\s*["']([^"'\\s]+)["']`).exec(text)?.[1] || ''; return { apiKey: g('apiKey'), projectId: g('projectId'), clientId: /[\w-]{10,100}\.apps\.googleusercontent\.com/.exec(text)?.[0] || '' }; }

// 一段文字裡的信箱，全部小寫、不重複。odd 是不像信箱的
export function mailsIn(text) { const all = [...new Set(String(text || '').toLowerCase().split(/[\s,;，、；]+/).filter(Boolean))], ok = m => m.length < 100 && /^[\w.+-]+@[\w-]+(\.[\w-]+)+$/.test(m); return { all: all.filter(ok), odd: all.filter(m => !ok(m)) }; }

// ── 登入：導向 Google，帶著一次性的 state 與 nonce，回來時逐項核對 ──
// 信箱用來認帳號，頭貼放在選單和帳號頁。要頭貼（profile）時 Google 會一起給姓名，這裡不存也不顯示
// hint：這次想登入哪一個 Gmail，Google 的畫面會先選好
export const signInURL = ({ clientId, redirect, state, nonce, hint }) => `${AUTH}?${new URLSearchParams({ client_id: clientId, redirect_uri: redirect, response_type: 'id_token', scope: 'openid email profile', state, nonce, ...(hint ? { login_hint: hint } : { prompt: 'select_account' }) })}`;
export function readReturn(hash) { const p = new URLSearchParams(String(hash).replace(/^#/, '')); return p.get('state') && (p.get('id_token') || p.get('error')) ? { state: p.get('state'), token: p.get('id_token') || '', error: p.get('error') || '' } : null; }
export function claims(jwt) { try { return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(String(jwt).split('.')[1].replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)))); } catch { return null; } }
// 只認 Google 放頭貼的地方，其他網址一律不用
export const photoOf = u => /^https:\/\/lh3\.googleusercontent\.com\/[\w./=-]{1,500}$/.test(u || '') ? u : '';
// 憑證必須是發給這個網站、這一次登入、還沒過期的。簽章由 Firebase 檢查
export function wrong(c, { clientId, nonce, now = Date.now() }) {
  if (!c) return 'Google 回傳的內容讀不懂'; if (c.nonce !== nonce) return '這份登入憑證不是這一次要求的'; if (c.aud !== clientId) return '這份登入憑證不是發給這個網站的';
  if (!/^(https:\/\/)?accounts\.google\.com$/.test(c.iss || '')) return '這份登入憑證不是 Google 發的'; if (!(c.exp * 1000 > now - 6e5)) return '登入憑證已過期，請確認裝置的時間正確'; return '';
}
// 雲端的錯誤代碼換成看得懂、知道要做什麼的說明
export function why(status, body) {
  const e = body?.error || {}, m = `${typeof e === 'string' ? e : ''} ${e.status || ''} ${e.message || ''}`;
  if (/CONFIGURATION_NOT_FOUND|OPERATION_NOT_ALLOWED/.test(m)) return 'Firebase 還沒開啟 Google 登入（Authentication → Sign-in method）'; if (/API key not valid|API_KEY_INVALID/i.test(m)) return '設定裡的 apiKey 不正確'; if (/referer|referrer|API_KEY_HTTP/i.test(m)) return '這把 apiKey 不允許這個網址使用，請到 Google Cloud 的憑證頁修改限制';
  if (/INVALID_IDP_RESPONSE|INVALID_CREDENTIAL/.test(m)) return 'Firebase 不接受這次登入，請確認用戶端 ID 屬於同一個 Firebase 專案'; if (/USER_DISABLED/.test(m)) return '這個帳號已被停用'; if (/TOKEN_EXPIRED|INVALID_REFRESH_TOKEN|USER_NOT_FOUND|INVALID_ID_TOKEN|MISSING_REFRESH/.test(m)) return '登入已經失效，請重新登入。這台的資料都還在';
  if (/database .*(does not exist|not found)|has not been used in project|firestore.* disabled/i.test(m)) return '還沒建立 Firestore 資料庫'; if (status === 403) return '雲端不讓這個 Gmail 存取。可能還沒加進來，或按過「登出所有裝置」：請打開專用連結，再登入一次'; if (status === 429) return '今天的免費用量用完了，明天會自動恢復同步'; return `雲端回應錯誤（${status}）`;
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
  const root = `${conf.projectId}/databases/(default)/documents`, mine = () => `${root}/users/${auth.get()?.uid || ''}`, doc = () => DB + mine(), at = (coll, id) => `${DB}${root}/${coll}/${encodeURIComponent(id)}`, uid = () => auth.get()?.uid || '', me = () => (auth.get()?.email || '').toLowerCase(), KEY = at('site', 'key'), ONE = { integerValue: '1' }, only = (...k) => '?' + k.map(x => 'updateMask.fieldPaths=' + x).join('&');
  const none = e => e.status === 404 && !/database/i.test(e.code.replace(/databases\/\(default\)\/documents/, '')), field = v => ({ method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: v }) }); // none：資料庫在，只是還沒有這一份
  async function db(url, o = {}, again = true) { const t = await token(); try { return await call(url, { ...o, headers: { ...o.headers, Authorization: 'Bearer ' + t } }); } catch (e) { if (e.status !== 401 || !again) throw e; await token(true); return db(url, o, false); } }
  return {
    async enter(jwt, raw) {
      const go = more => call(`${IDP}signInWithIdp${key}`, json({ postBody: new URLSearchParams({ id_token: jwt, providerId: 'google.com', ...more }).toString(), requestUri: 'http://localhost', returnSecureToken: true }));
      let r; try { r = await go({}); } catch (e) { if (!/NONCE/.test(e.code || '')) throw e; r = await go({ nonce: raw }); } if (!r.idToken || !r.refreshToken || !r.localId) throw new Error('Firebase 沒有完成登入，請再試一次');
      keep(r.idToken, r.expiresIn); auth.set({ rt: r.refreshToken, uid: r.localId, email: r.email || '', photo: photoOf(claims(jwt)?.picture || r.photoUrl) }); return auth.get();
    },
    async read() { try { const r = await db(doc()); return { text: r.fields?.d?.stringValue || '', rev: r.updateTime }; } catch (e) { if (none(e)) return null; throw e; } },
    // rev：讀到的版本。雲端在這之間被別台改過就不寫入，回報 conflict 讓流程重新合併
    async write(text, rev) {
      const w = { update: { name: 'projects/' + mine(), fields: { d: { stringValue: text }, v: { integerValue: '1' } } }, currentDocument: rev ? { updateTime: rev } : { exists: false } };
      try { await db(`${DB}${root}:commit`, json({ writes: [w] })); } catch (e) { if (e.status === 409 || e.status === 404 || /FAILED_PRECONDITION/.test(e.code || '')) e.conflict = true; throw e; }
    },
    // 先刪紀錄、通知設定和名單上的自己，再刪登入帳號。登入太久時 Google 會要求重新登入才能刪帳號，這時回傳 false
    async drop() { for (const [url, old] of [[doc()], [at('push', uid()), 1], [at('members', me()), 1]]) try { await db(url, { method: 'DELETE' }); } catch (e) { if (e.status !== 404 && !(old && e.status === 403)) throw e; } try { await call(`${IDP}delete${key}`, json({ idToken: await token() })); return true; } catch { return false; } },
    // 只刪登入帳號：不是從專用連結進來的 Gmail，不留下他的信箱。萬一雲端有這個帳號的紀錄就不刪，免得接不回來
    async leave() { try { if (await this.read()) return false; await call(`${IDP}delete${key}`, json({ idToken: await token() })); return true; } catch { return false; } },
    // ── 網站 ──。k 打開真實行情的鑰匙、t 手機通知的主題、url 網站的網址；後兩個由 GitHub 放。沒有加進來的 Gmail 會是 403，還沒放是 null
    async hub() { try { const f = (await db(KEY)).fields || {}; const s = (k, ok) => ok.test(f[k]?.stringValue || '') ? f[k].stringValue : ''; return { k: s('k', /./), t: s('t', /^[\w-]{3,64}$/), url: s('url', /^https:\/\/[\w.-]+\/$/) }; } catch (e) { if (none(e)) return null; throw e; } },
    // 盤中快照：GitHub 放的，內容上了鎖。k：live 每檔的現價和成交金額、tick 當天走勢。還沒放、或雲端規則還是舊的，回傳 null。guest：訪客，不帶登入
    // brief：只問幾點放的，不下載內容
    async board(k, guest, brief) { try { const f = (await (guest ? call : db)(at('site', k) + (brief ? '?mask.fieldPaths=at' : ''))).fields || {}; return { d: f.d?.stringValue || '', at: +f.at?.integerValue || 0 }; } catch (e) { if (none(e) || e.status === 403) return null; throw e; } },
    // 富果行情金鑰（上了鎖的文字）。讀用 board('fg')
    async putFg(d) { await db(at('site', 'fg'), field({ d: { stringValue: d }, v: ONE })); },
    async dropFg() { try { await db(at('site', 'fg'), { method: 'DELETE' }); } catch (e) { if (e.status !== 404) throw e; } },
    async share(k) { await db(KEY + only('k', 'v'), field({ k: { stringValue: k }, v: ONE })); },
    // 把現在這個 Gmail 加進來：交出專用連結裡的鑰匙，規則核對過才收。mail：進得來的人，把自己的另一個 Gmail 加進來
    async join(k, mail = me()) { await db(at('members', mail) + '?currentDocument.exists=false', field({ v: ONE, k: { stringValue: k } })); },
    // fixed：GitHub 的名單（MY_GMAILS）放上來的，只在這裡移除的話，下次發布會再加回來
    async members() { return ((await db(`${DB}${root}/members?pageSize=300`)).documents || []).map(d => decodeURIComponent(d.name.split('/').at(-1))); },
    // 登出所有裝置（1.8.4 之前貼的規則沒有這一項，會是 403，標成 old）：記下現在的時間，在這之前登入的，規則一律不給讀寫。時間用 Google 給的，不看這台的時鐘
    async expire() { try { await db(at('out', uid()), field({ at: { integerValue: String(claims(await token(true)).iat) } })); } catch (e) { e.old = e.status === 403; throw e; } },
    // 被擋（403）的時候問一下：是不是在別台按過「登出所有裝置」。auth_time 是這台登入的時間
    async ousted() { try { return +(await db(at('out', uid()))).fields?.at?.integerValue > claims(await token()).auth_time; } catch (e) { if (none(e) || e.status === 403) return false; throw e; } },
    // Google 記下的第一次和最近一次登入時間
    async info() { const u = (await call(`${IDP}lookup${key}`, json({ idToken: await token() }))).users?.[0]; return { first: +u?.createdAt || 0, last: +u?.lastLoginAt || 0 }; },
    // 手機通知要盯的內容。ack 是 GitHub 收到的那一份的時間
    async sendPush(o, name) { await db(at('push', uid()) + only('d', 'u', 'n'), field({ d: { stringValue: JSON.stringify(o) }, u: { integerValue: String(o.u) }, n: { stringValue: name } })); },
    async ackPush() { try { const f = (await db(at('push', uid()))).fields || {}; return { u: +f.ack?.integerValue || 0, at: +f.got?.integerValue || 0 }; } catch (e) { if (none(e)) return { u: 0, at: 0 }; throw e; } },
    forget() { id = ''; exp = 0; },
  };
}
