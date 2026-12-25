// 登入與雲端同步。沒登入時一切照舊，資料只在瀏覽器；登入後多存一份到雲端，換手機也看得到。
// 沒有網路時照常使用，連上後自動補同步。私人快照版沒有 Google 登入，改用 Claude 帳號附的個人儲存空間
import { store, KEPT } from './util.js';
import { CLOUD } from './config.js';
import { firebase, ready, signInURL, readReturn, claims, wrong } from './core/google.js';
import { syncOnce } from './core/sync.js';
import { syncable } from './core/merge.js';
import { claudeStore } from './core/claude.js';

// kind：off 還沒設定、wait 確認中、out 沒登入、in 已登入。ask：第一次連結時兩邊各有多少資料
export const S = { kind: 'off', who: null, at: 0, err: '', ask: null, busy: false, claude: false };
const subs = new Set(), tell = () => { for (const f of [...subs]) f(S); }; export const watch = f => { subs.add(f); f(S); return () => subs.delete(f); };
let P = null, timer = 0, going = null, dirty = false, miss = 0;
export const conf = () => { const own = store.get('cloud', null); return ready(CLOUD) ? CLOUD : ready(own) ? own : null; };
export const home = () => location.origin + location.pathname.replace(/index\.html$/, '');
const rand = n => [...crypto.getRandomValues(new Uint8Array(n))].map(v => v.toString(16).padStart(2, '0')).join('');

// ── 同步 ──
const later = ms => { clearTimeout(timer); timer = setTimeout(() => { timer = 0; run(); }, ms); };
// 連不上，或別台正在同步（關掉到一半的頁面最多會占住 30 秒）：5 秒後再試，還是不行就越隔越久，最久一分鐘
const again = () => later(Math.min(6e4, 5e3 * 2 ** miss++));
export function run(choice) {
  if (S.kind !== 'in' || !P) return Promise.resolve(); if (going) { dirty = true; return going; } clearTimeout(timer); timer = 0; S.busy = true; S.err = ''; tell(); const me = S.who.uid;
  going = (async () => {
    try {
      const r = await syncOnce({ store, P, uid: me, choice: choice || (S.claude && !store.get('sync', null) ? 'both' : undefined) }); if (S.who?.uid !== me) return; if (r.state === 'gone') return quit('雲端那份已經在別的裝置刪除，這台停止同步。這台的資料都還在。', true);
      S.ask = r.state === 'ask' ? { here: r.here, there: r.there } : null; if (r.state === 'ok') { S.at = Date.now(); miss = 0; } if (r.more) dirty = true; if (r.down.length) dispatchEvent(new CustomEvent('dd:synced', { detail: r.down }));
    } catch (e) { console.warn('同步沒有完成：', e.message); if (e.out) quit(e.message); else { S.err = e.message; if (e.net) again(); } }
    finally { going = null; S.busy = false; tell(); if (dirty) { dirty = false; later(1500); } }
  })();
  return going;
}
// 主動停止後，下次打開也不要自己又同步起來
const quit = (msg, unlink) => { P?.forget(); if (S.claude) store.raw('nosync', 1); else store.del('auth'); if (unlink) store.del('sync'); S.kind = 'out'; S.who = null; S.ask = null; S.at = 0; S.err = msg || ''; tell(); };

// ── 登入、登出 ──
export async function signIn() {
  if (S.claude) { store.del('nosync'); return begin(); } const c = conf(); if (!c) throw new Error('這個網站還沒設定 Google 登入');
  const raw = rand(16), state = rand(16), nonce = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw)))].map(v => v.toString(16).padStart(2, '0')).join('');
  if (!KEPT || !store.raw('oauth', { state, raw, nonce, at: Date.now() })) throw new Error('瀏覽器不允許儲存，沒辦法登入。請換成一般視窗再試'); location.assign(signInURL({ clientId: c.clientId, redirect: home(), state, nonce }));
}
export const returning = () => !!readReturn(location.hash);
export async function finish(hash) {
  const r = readReturn(hash), o = store.get('oauth', null), c = conf(); store.del('oauth'); S.err = ''; S.kind = 'wait'; tell();
  try {
    if (!r || !c || !o || r.state !== o.state || Date.now() - o.at > 9e5) throw new Error('這次登入的來源對不上，為了安全沒有登入，請再按一次登入'); if (r.error) throw new Error(r.error === 'access_denied' ? '你取消了登入' : `Google 沒有完成登入（${r.error.slice(0, 40)}）`);
    const bad = wrong(claims(r.token), { clientId: c.clientId, nonce: o.nonce }); if (bad) throw new Error(bad); P = provider(c); S.who = await P.enter(r.token, o.raw); S.kind = 'in'; tell(); await run();
  } catch (e) { S.kind = 'out'; S.who = null; S.err = e.message; tell(); }
}
// wipe：連這台的資料一起清掉，借用別人的裝置時用。還沒上傳完就不清，免得資料不見
export async function signOut(wipe) {
  if (wipe) { if (going) await going; await run(); if (S.err || S.ask) throw new Error('還有資料沒有同步到雲端，先不清除。請確認網路後再試'); }
  quit(''); if (wipe) for (const k of store.keys()) if (!['cloud', 'nosync'].includes(k)) store.del(k); tell();
}
export async function drop() { const all = await P.drop(); quit('', true); return all; }

const provider = c => firebase({ conf: c, auth: { get: () => store.get('auth', null), set: v => { store.raw('auth', v); } } });
function begin() { if (S.claude) { S.kind = 'in'; S.who = { uid: P.uid }; } else { const c = conf(), a = store.get('auth', null); P = c && provider(c); S.kind = !c ? 'off' : a?.rt ? 'in' : 'out'; S.who = S.kind === 'in' ? a : null; } S.at = store.get('sync', null)?.at || 0; tell(); if (S.kind === 'in') return run(); }
export function setup(c) { store.raw('cloud', c); quit(''); begin(); }
let on = false;
// back：從 Google 登入回來時網址帶的內容
export async function start(back) {
  if (on) return; on = true; store.saved = k => { if (S.kind === 'in' && syncable(k)) later(2500); };
  addEventListener('online', () => later(500)); addEventListener('visibilitychange', () => { if (S.kind !== 'in') return; if (document.hidden) { if (timer) run(); } else if (Date.now() - S.at > 6e4) later(300); });
  // 別的分頁登入或登出時，這一頁跟著換
  addEventListener('storage', e => { if (e.key === 'dd.auth' && !S.claude) { P?.forget(); begin(); } });
  if (globalThis.claude?.use) { S.kind = 'wait'; S.claude = true; tell(); P = await claudeStore(globalThis.claude).catch(() => null); if (!P) { S.kind = 'off'; tell(); return; } if (store.get('nosync', 0)) { S.kind = 'out'; tell(); return; } }
  if (back) return finish(back); begin();
}
