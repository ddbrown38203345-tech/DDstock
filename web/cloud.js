// 登入與雲端同步，兩件事分開：登入只用信箱確認是誰；紀錄要不要存一份到雲端，由使用者自己打開（S.sync），沒打開就只留在這台。
// 每個 Gmail 各有一份紀錄（core/space.js），換帳號一定重新載入網頁，兩個帳號的紀錄不會混在一起
// 沒有網路時照常使用，連上後自動補同步。私人快照版沒有 Google 登入，改用 Claude 帳號附的個人儲存空間
import { store, KEPT } from './util.js';
import { CLOUD } from './config.js';
import { firebase, ready, signInURL, readReturn, claims, wrong } from './core/google.js';
import { syncOnce } from './core/sync.js';
import { syncable } from './core/merge.js';
import { claudeStore } from './core/claude.js';
import { mailOf } from './core/space.js';
import { current, how, rawKey } from './lock.js';

// kind：off 還沒設定、wait 確認中、out 沒登入、in 已登入。sync：有沒有打開同步。ask：第一次連結時兩邊各有多少資料
export const S = { kind: 'off', sync: false, who: null, at: 0, err: '', ask: null, busy: false, claude: false };
const subs = new Set(), tell = () => { for (const f of [...subs]) f(S); }; export const watch = f => { subs.add(f); f(S); return () => subs.delete(f); };
let P = null, timer = 0, going = null, dirty = false, miss = 0;
export const conf = () => { const own = store.get('cloud', null); return ready(CLOUD) ? CLOUD : ready(own) ? own : null; };
export const mine = () => store.get('auth', null)?.email || '';
export const signed = () => !!conf() && !!store.get('auth', null)?.rt;
export const home = () => location.origin + location.pathname.replace(/index\.html$/, '');
const rand = n => [...crypto.getRandomValues(new Uint8Array(n))].map(v => v.toString(16).padStart(2, '0')).join('');

// ── 同步 ──
// 比對用內容只留在記憶體，不進畫面和備份。
let review;
const later = ms => { clearTimeout(timer); timer = setTimeout(() => { timer = 0; run(); }, ms); };
// 連不上，或別台正在同步（關掉到一半的頁面最多會占住 30 秒）：5 秒後再試，還是不行就越隔越久，最久一分鐘
const again = () => later(Math.min(6e4, 5e3 * 2 ** miss++));
export function run(choice) {
  if (store.moved()) { location.reload(); return Promise.resolve(); } if (S.kind !== 'in' || !P || !S.sync) return Promise.resolve(); if (going) { dirty = true; return going; } clearTimeout(timer); timer = 0; S.busy = true; S.err = ''; tell(); const me = S.who.uid;
  going = (async () => {
    try {
      const r = await syncOnce({ store, P, uid: me, choice, review: choice ? review ?? null : undefined, auto: S.claude }); if (S.who?.uid !== me) return; if (r.state === 'gone') return quit('雲端那份已經在別的裝置刪除，這台停止同步。這台的資料都還在。', true);
      review = r.review;
      S.ask = r.state === 'ask' ? { here: r.here, there: r.there, twin: r.twin, events: r.events, linked: r.linked, changed: r.changed } : null; if (r.state === 'ok') { S.at = Date.now(); miss = 0; } if (r.more) dirty = true; if (r.down.length) dispatchEvent(new CustomEvent('dd:synced', { detail: r.down }));
    } catch (e) { console.warn('同步沒有完成：', e.message); if (e.out) quit(e.message); else { S.err = e.message; if (e.net) again(); } }
    finally { going = null; S.busy = false; tell(); if (dirty) { dirty = false; later(1500); } }
  })();
  return going;
}
// unlink：不只登出，也停止同步。平常登出或登入失效，重新登入就接著同步。別的分頁已經換了帳號時，不能動到那個人的登入
const quit = (msg, unlink) => { if (store.moved()) { location.reload(); return; } P?.forget(); if (S.claude) store.raw('nosync', 1); else store.del('auth'); if (unlink) { store.del('sync'); store.del('syncon'); } S.kind = 'out'; S.sync = false; S.who = null; S.ask = null; review = undefined; S.at = 0; S.err = msg || ''; tell(); };

// ── 登入、登出 ──
export async function signIn(hint) {
  if (S.claude) { store.del('nosync'); return begin(); } const c = conf(); if (!c) throw new Error('這個網站還沒設定 Google 登入');
  const raw = rand(16), state = rand(16), nonce = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw)))].map(v => v.toString(16).padStart(2, '0')).join('');
  if (!KEPT || !store.raw('oauth', { state, raw, nonce, at: Date.now() })) throw new Error('瀏覽器不允許儲存，沒辦法登入。請換成一般視窗再試'); location.assign(signInURL({ clientId: c.clientId, redirect: home(), state, nonce, hint }));
}
export const returning = () => !!readReturn(location.hash);
async function finish(hash) {
  const r = readReturn(hash), o = store.get('oauth', null), c = conf(), was = store.get('auth', null); store.del('oauth'); S.err = ''; S.kind = 'wait'; tell();
  try {
    if (!r || !c || !o || r.state !== o.state || Date.now() - o.at > 9e5) throw new Error('這次登入的來源對不上，為了安全沒有登入，請再按一次登入'); if (r.error) throw new Error(r.error === 'access_denied' ? '你取消了登入' : `Google 沒有完成登入（${r.error.slice(0, 40)}）`);
    const bad = wrong(claims(r.token), { clientId: c.clientId, nonce: o.nonce }); if (bad) throw new Error(bad); P = provider(c); S.who = await P.enter(r.token, o.raw); S.kind = 'in'; S.sync = false; tell();
    // 這台原本登入的另一個 Gmail 留著，之後可以直接切換
    const rest = store.get('accts', []).filter(a => a.uid !== S.who.uid); store.raw('accts', was?.rt && was.uid !== S.who.uid ? [...rest, was] : rest);
  } catch (e) { S.kind = 'out'; S.who = null; S.err = e.message; tell(); }
}
// wipe：連這台的資料一起清掉，借用別人的裝置時用。還沒上傳完就不清，免得資料不見
export async function signOut(wipe) {
  if (wipe && S.sync) { if (going) await going; await run(); if (S.err || S.ask) throw new Error('還有資料沒有同步到雲端，先不清除。請確認網路後再試'); }
  quit(''); if (wipe) for (const k of store.keys()) if (k !== 'nosync') store.del(k); store.del('accts'); store.del('space'); tell();
}
// 登出、換帳號都要重新載入，要說的話先寄放著，載入後再說
const NOTE = 'dd.say'; export const note = text => { try { sessionStorage.setItem(NOTE, text); } catch { /* 不給存就不說 */ } }, noted = () => { try { const t = sessionStorage.getItem(NOTE) || ''; sessionStorage.removeItem(NOTE); return t; } catch { return ''; } };
// 等著加進來的 Gmail：到 Google 換帳號確認時，先寄放在這個分頁，讀一次就丟
const ADD = 'dd.add'; export const want = mail => { try { sessionStorage.setItem(ADD, mail); } catch { /* 不給存就要重來一次 */ } }, wanted = () => { try { const t = sessionStorage.getItem(ADD) || ''; sessionStorage.removeItem(ADD); return t; } catch { return ''; } };
// 按「我是DD的好朋友」加進來的 Gmail，進來後自動打開同步。同樣先寄放在這個分頁，換帳號、重新載入之後才用得到
const AUTO = 'dd.auto'; export const auto = mail => { try { sessionStorage.setItem(AUTO, mail.toLowerCase()); } catch { /* 不給存就自己到帳號頁打開 */ } }, autoed = who => { try { const t = sessionStorage.getItem(AUTO); sessionStorage.removeItem(AUTO); return !!t && t === mailOf(who); } catch { return false; } };
// 現在開始看這個 Gmail 的紀錄。這台還沒有人登入過的話，原本的紀錄就歸他
function settle(who) { if (!store.get('owner', '')) store.raw('owner', mailOf(who)); store.raw('space', { email: mailOf(who) }); }
// 這台登入過的其他 Gmail。change：直接切換，不用再登入一次；part：不再留在這台
export const others = () => store.get('accts', []);
export async function change(uid) {
  const l = others(), to = l.find(a => a.uid === uid), me = store.get('auth', null); if (!to) return; if (timer || going) await Promise.race([run(), new Promise(ok => setTimeout(ok, 4000))]);
  store.raw('accts', [...l.filter(a => a.uid !== uid), ...(me?.rt ? [me] : [])]); store.raw('auth', to); settle(to); note(`現在是 ${to.email}`); location.reload();
}
export const part = uid => store.raw('accts', others().filter(a => a.uid !== uid));
export async function drop() { const all = await P.drop(); quit('', true); store.del('space'); return all; }

const provider = c => firebase({ conf: c, auth: { get: () => store.moved() ? null : store.get('auth', null), set: v => { if (!store.moved()) store.raw('auth', v); } } });
// 讀這台存著的登入狀態，不連線。登入的是誰，看的就一定是誰的紀錄：登入到一半關掉、或 1.8.3 以前登入的，在這裡補上
function init() { if (S.claude) { S.kind = 'in'; S.sync = true; S.who = { uid: P.uid }; } else { const c = conf(), a = store.get('auth', null); P = c && provider(c); S.kind = !c ? 'off' : a?.rt ? 'in' : 'out'; S.who = S.kind === 'in' ? a : null; S.sync = S.kind === 'in' && !!store.get('syncon', 0); if (S.who && mailOf(a) !== mailOf(store.get('space', null))) settle(a); } S.at = store.get('sync', null)?.at || 0; tell(); }
const begin = () => { init(); if (store.moved()) { location.reload(); return Promise.resolve(); } if (S.kind === 'in' && !S.claude && store.get('syncon', null) === null) { if (autoed(S.who)) return sync(true); follow(); } return run(); };
// 這個 Gmail 在別台打開過同步，這台也接上。在這台按過「停止同步」的不會
const follow = () => P.read().then(r => { if (r && S.kind === 'in' && !S.sync && store.get('syncon', null) === null) sync(true); }, () => {});
// 打開或停止雲端同步。停止時雲端那份留著，要刪用 drop
export function sync(on) { if (on) store.raw('syncon', 1); else store.raw('syncon', 0); S.sync = !!on; S.ask = null; review = undefined; S.err = ''; tell(); return run(); }
export function setup(c) { store.raw('cloud', c); quit(''); begin(); }
let on = false;
// back：從 Google 登入回來時網址帶的內容
export async function start(back) {
  if (on) return; on = true; store.on(k => { if (S.kind === 'in' && syncable(k)) later(2500); });
  addEventListener('online', () => later(500)); addEventListener('visibilitychange', () => { if (S.kind !== 'in') return; if (document.hidden) { if (timer) run(); } else if (Date.now() - S.at > 6e4) later(300); });
  // 別的分頁登入或登出時，這一頁跟著換
  addEventListener('storage', e => { if (S.claude || !['dd.auth', 'dd.space'].includes(e.key)) return; if (store.moved()) location.reload(); else if (e.key === 'dd.auth') { P?.forget(); begin(); } });
  if (globalThis.claude?.use) { S.kind = 'wait'; S.claude = true; tell(); P = await claudeStore(globalThis.claude).catch(() => null); if (!P) { S.kind = 'off'; tell(); return; } if (store.get('nosync', 0)) { S.kind = 'out'; tell(); return; } }
  if (!back) return begin(); await finish(back);
  // 沒有登入成功（例如按了取消）：原本登入的還在，把原因說一聲就好
  if (S.kind !== 'in') { const e = S.err; begin(); S.err = e; tell(); return; } await connect().catch(() => {}); settle(S.who); if (store.moved()) { note(`現在是 ${S.who.email}`); location.reload(); } else begin();
}

// ── 上鎖的網站 ──
// 讓現在登入的 Gmail 進得來。還沒加過的，用這台已經有的鑰匙加進去；雲端還沒有鑰匙，或換過網站密碼，也順便放上去
// 回傳 { k 鑰匙, t 手機通知的主題, url 網站的網址 }；這台也沒有鑰匙可以放的話是 null
let hub = null; export const connect = () => hub ??= admit().catch(e => { hub = null; throw e; });
async function admit() {
  const raw = rawKey(); let h; try { h = await P.hub(); } catch (e) { if (e.status !== 403 || !raw) throw e; await P.join(raw); h = await P.hub(); }
  if (h?.k && await current(h.k)) return h; if (!raw) return null; await P.share(raw); return { t: '', url: '', ...h, k: raw };
}
// 第一頁畫的時候登入流程可能還沒跑完，先用這台存著的登入狀態去讀
export const snap = async k => signed() ? (P ??= provider(conf())).board(k) : null;
// 富果金鑰：每個 Gmail 共用一份。還沒登入就沒有
export const putFg = d => P.putFg(d), dropFg = () => P.dropFg();
// 把自己的其他 Gmail 加進來，之後在任何一台用 Google 登入就進得來。本來就在名單裡的不算錯
export async function invite(mails) { P ??= provider(conf()); const have = new Set((await P.members()).map(m => m.mail)); for (const m of mails) if (!have.has(m)) await P.join(rawKey(), m); return P.members(); }
export const share = k => P.share(k), info = () => P.info(), members = () => P.members(), remove = m => P.remove(m), sendPush = (o, name) => P.sendPush(o, name), ackPush = () => P.ackPush();
// 門口（gate.js）：登入，拿打開真實行情的鑰匙；不碰這台的任何紀錄。back：從 Google 回來時網址帶的內容
// hold：這台是自己的（登出過，鑰匙還在）。沒加過的先不刪登入，等他按「我是DD的好朋友」（befriend）或訪客（decline）
// 回傳 key 鑰匙（還沒放過是空字串）、no 還沒加進來的 Gmail（gone 登入紀錄刪掉了沒；mail 是哪一個，只留在這一頁）、again 要重新登入、err 為什麼不行
export async function door(back, hold) {
  if (back) await finish(back); else init(); if (S.kind !== 'in') return { err: S.err };
  try { const h = await P.hub(); settle(S.who); return { key: h?.k || '' }; } catch (e) {
    // 登入失效：要重新登入。紀錄還看得到
    if (e.out) { quit(e.message); note(e.message); return { err: e.message, again: true }; } if (e.status !== 403) { settle(S.who); return { err: e.message }; } const mail = S.who.email;
    if (back) return hold ? { no: true, mail } : { no: true, gone: await decline(), mail };
    // 以前進得來、現在被擋：在別台按過「登出所有裝置」，連這個 Gmail 的紀錄也先收起來。只是還沒加進來的（或規則還是舊的），到「帳號與同步」處理
    const out = await P.ousted().catch(() => false); if (!out && hold) return { no: true, mail }; if (!out && how() !== 'google') return { err: e.message };
    quit(''); store.del('space'); note(`${mail} 已經在這台登出，請重新登入。這台的紀錄都還在。`); return { again: true };
  }
}
export async function befriend(k) { await P.join(k); const h = await P.hub(); settle(S.who); return h?.k || ''; }
export async function decline() { const gone = await P.leave(); quit(''); return gone; }
// 登出所有裝置：在這之前登入的，雲端規則都會擋掉，所以這台也要重新登入
export async function expire() { await P.expire(); quit(''); store.del('space'); }
// 設定只存在這個瀏覽器：別的裝置還不能登入，要把它放進網站
export const local = () => ready(CLOUD) ? null : conf();
