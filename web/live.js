// 盤中即時行情的畫面：共用一條連線，個股頁、速報和「盤中看盤」頁用同一份程式。
// 沒有金鑰就完全不會連線；私人快照版不能連外，所以不提供。
import { $, esc, n, pc, cls, delta, store, alarms, toast, PACK } from './util.js';
import { GUEST, LOCKED, open, shut } from './lock.js';
import { fromB64, toB64 } from './core/lock.js';
import { clockOf } from './core/day.js';
import * as cloud from './cloud.js';
import { Feed, SYM, candles, clock, crossed, dayOf, indexOf, keyOk, quote, session } from './core/live.js';
import { intraday } from './charts.js';
import { mine } from './book.js';
import { value } from './core/ledger.js';

export const DOCS = 'https://developer.fugle.tw/account/keys';
// ── 金鑰 ──
// 登入的人：上鎖後放在自己的雲端，每個 Gmail、每台裝置共用，貼一次就好；這台只放在記憶體，不留檔案。
// 沒登入（自己電腦、只用專用連結）：存在這個瀏覽器
let shared = '', asking = null; const team = () => LOCKED && !GUEST && cloud.signed(), here = () => { const k = store.get('fg', ''); return keyOk(k) ? k : ''; };
export const keyNow = () => PACK ? '' : shared || here(), hasKey = () => !!keyNow(), isShared = () => !!shared;
// 有沒有金鑰可以用。雲端那份優先；這台還留著以前存的，就順便放上去，以後不用再貼
export const ready = () => asking ??= ask().then(r => { if (r === null) asking = null; return hasKey(); });
async function ask() {
  if (PACK || !team()) return PACK; try {
    const r = await cloud.snap('fg'), k = r?.d ? await open(fromB64(r.d), 'fg') : ''; if (keyOk(k)) { shared = k; store.del('fg'); return true; }
    if (here()) await saveKey(here()); return true;
  } catch (e) { console.warn('讀不到共用的金鑰：', e.message); return null; }
}
// 回傳存在哪裡：all 每個 Gmail 共用、here 只有這台、空字串沒存成
export async function saveKey(k) {
  if (team()) try { await cloud.putFg(toB64(await shut(k, 'fg'))); shared = k; store.del('fg'); return 'all'; } catch (e) { console.warn('金鑰沒有放上雲端：', e.message); }
  shared = ''; return store.set('fg', k) ? 'here' : '';
}
// 移除：雲端那份也刪掉，其他 Gmail 就不能用了
export async function dropKey() { if (team()) await cloud.dropFg(); shared = ''; store.del('fg'); }
// 股價照實際的檔位顯示，不四捨五入到看不出跳動
export const tick = v => v == null ? '—' : n(v, v % 1 ? 2 : 0);
const WHY = { off: '沒有連線', link: '連線中…', on: '已連線', retry: '斷線了，正在重新連線…', bad: '富果不接受這把金鑰', busy: '這把金鑰正在別的分頁或裝置連線。免費方案一次只能連一個，先關掉另一邊', gone: '連不上，已經停止嘗試' };
export const status = f => `<span class="dot" style="background:var(--${{ on: 'good', bad: 'crit', gone: 'crit', busy: 'crit' }[f.state] || 'warn'})"></span> ${WHY[f.state]}${f.why ? `：${esc(f.why)}` : ''}`;

// ── 一條共用的連線：有頁面要用才開，都離開了就關 ──
// 免費方案一把金鑰一次只能連一條。切到別的分頁或 App 就讓出來，別台才連得上；要在背景盯停損的（stay）不關
let feed = null, away = 0; const users = new Map();
export function join(say = () => {}, { stay = false } = {}) {
  if (!feed) { feed = new Feed({ Socket: WebSocket, key: keyNow(), say: f => users.forEach((_, u) => u(f)) }); } users.set(say, stay); if (feed.state === 'off') feed.open(); else queueMicrotask(() => { if (feed && users.has(say)) say(feed); });
  return { feed, leave() { users.delete(say); setTimeout(() => { if (!users.size && feed) { feed.close(); feed = null; } }, 1500); } };
}
// 換金鑰或移除金鑰時，舊的連線要關掉
export function reset() { const f = feed; feed = null; f?.close(); }
// 手機切回來時，如果已經斷線就馬上重連，不用等
addEventListener('visibilitychange', () => {
  clearTimeout(away); if (!feed) return; if (document.hidden) { if (![...users.values()].some(Boolean)) away = setTimeout(() => { if (document.hidden) feed?.close(); }, 1e4); return; }
  if (users.size && ['off', 'retry', 'gone', 'busy'].includes(feed.state)) { feed.close(); feed.open(); }
});

// 試一把金鑰：成功回傳空字串，失敗回傳原因
export const tryKey = key => new Promise(done => { let over = false; const end = t => { if (over) return; over = true; clearTimeout(timer); f.close(); done(t); }, f = new Feed({ Socket: WebSocket, key, delays: [], say: x => { if (x.state === 'on') end(''); if (x.state === 'bad') end(`富果不接受這把金鑰${x.why ? `（${x.why}）` : ''}，請確認有完整複製。`); if (x.state === 'busy') end('這把金鑰正在別的分頁或裝置連線。免費方案一次只能連一個，先關掉另一邊再試。'); if (x.state === 'gone') end('連不上富果，請檢查網路後再試一次。'); } }), timer = setTimeout(() => end('等了 12 秒沒有回應，請稍後再試。'), 12e3); f.open(); });

// 碰到停損、目標或自己設的提醒時說一次；有允許通知的話，網頁在背景也看得到。同一件事一天只說一次
const told = new Set(), line = []; let speaking = 0;
const speak = () => { const t = line.shift(); if (!t) { speaking = 0; return; } toast(t); speaking = setTimeout(speak, 3400); };
export function watchPrice(q, name) {
  const m = mine.memo(q.id), own = mine.has(q.id); for (const [k, t] of crossed(q, { stop: own ? m.stop : null, target: own ? m.target : null, alarms: alarms.all().filter(a => a.id === q.id), hit: alarms.hit, say: alarms.say })) {
    const id = `${q.day}|${q.id}|${k}`; if (told.has(id)) continue; told.add(id); const text = `${name} ${tick(q.p)}，${t}${q.slow ? clockOf(q.at) >= '13:30' ? '（今天收盤）' : '（慢約 20 分鐘的報價）' : ''}`; line.push(text); if (!speaking) speak();
    if (globalThis.Notification?.permission === 'granted') navigator.serviceWorker?.getRegistration().then(r => r ? r.showNotification('DDstock 盤中提醒', { body: text, tag: id, icon: 'icon-180.png' }) : new Notification('DDstock 盤中提醒', { body: text, tag: id })).catch(() => {});
  }
}

// ── 個股頁的即時區塊 ──
export function liveStock(el, { code, name, own }) {
  el.hidden = false; el.innerHTML = `<div class="row between"><h2 style="margin:0">盤中即時</h2><small data-s role="status"></small></div><div class="lv"><div><p class="row" style="gap:4px 12px"><span class="price num" data-p>—</span><span data-c></span></p><div data-m></div></div><div data-b></div></div><p data-k class="mute" style="margin-top:8px"></p><small>行情來自富果，用你自己的金鑰連線。下單前以券商報價為準。</small>`;
  const chart = intraday($('[data-m]', el), { label: `${name}分時走勢` }), J = join(f => { $('[data-s]', el).innerHTML = status(f); }); let q = null, L = [], day = '', raf = 0;
  const paint = () => {
    raf = 0; if (!q) return; const p = q.p ?? q.trial, chg = q.ref ? (p / q.ref - 1) * 100 : null, m = mine.memo(code), h = own(), old = q.day && q.day < dayOf(Date.now());
    $('[data-p]', el).className = `price num ${cls(chg)}`; $('[data-p]', el).textContent = tick(p); $('[data-c]', el).innerHTML = `${delta(chg)} <small>${q.p == null ? '試撮，還沒成交　' : ''}${old ? `${esc(q.day)} ` : ''}${q.at ? clock(q.at) : ''}${q.halt ? '　暫停交易' : q.up ? '　漲停' : q.dn ? '　跌停' : ''}</small>`;
    $('[data-b]', el).innerHTML = book(q); chart.draw(L, q.ref);
    const stop = m.stop, room = stop && q.p ? (1 - stop / q.p) * 100 : null, mv = h && q.p ? value([h], { [code]: { c: q.p } }, { fees: mine.fees(), asOf: q.day })[0] : null; $('[data-k]', el).className = room != null && room <= 0 ? 'critical' : 'mute'; $('[data-k]', el).textContent = [mv ? `你的成本 ${tick(+h.cost.toFixed(2))}，目前 ${pc(mv.pnlPct)}（已扣費稅）` : '', room == null ? '' : room <= 0 ? `已經跌到你的停損價 ${tick(stop)}，照計畫賣出，不要攤平` : `再跌 ${n(room, 1)}% 會碰到你的停損價 ${tick(stop)}`].filter(Boolean).join('；');
  }, soon = () => { raf ||= setTimeout(paint, 250); };
  const offs = [J.feed.want('aggregates', code, d => { const x = quote(d); if (!x) return; q = x; watchPrice(x, name); soon(); }), J.feed.want('candles', code, d => { const D = String(d?.data ? d.date : d?.date || '').slice(0, 10); if (D && D !== day) { L = []; day = D; } L = candles(L, d); soon(); })];
  return () => { clearTimeout(raf); offs.forEach(f => f()); J.leave(); };
}
// 五檔與當日數字
const book = q => { const B = q.bids, A = q.asks, max = Math.max(1, ...B.map(x => x[1]), ...A.map(x => x[1])), sb = B.reduce((s, x) => s + x[1], 0), sa = A.reduce((s, x) => s + x[1], 0), cell = (x, k) => x ? `<td class="${k}"><i style="width:${(x[1] / max * 100).toFixed(0)}%"></i><span class="num">${n(x[1], x[1] % 1 ? 2 : 0)}</span></td>` : '<td></td>', price = x => `<td class="num ${x && q.ref ? cls(x[0] - q.ref) : ''}">${x ? x[0] ? tick(x[0]) : '市價' : ''}</td>`;
  return `<table class="lv5"><caption class="sr">最佳五檔</caption><thead><tr><th>買量</th><th>買價</th><th>賣價</th><th>賣量</th></tr></thead><tbody>${[0, 1, 2, 3, 4].map(i => `<tr>${cell(B[i], 'b')}${price(B[i])}${price(A[i])}${cell(A[i], 'a')}</tr>`).join('')}</tbody></table>${sb + sa ? `<p class="row between" style="margin-top:6px"><small>委買 ${n(sb / (sb + sa) * 100)}%</small><small>委賣 ${n(sa / (sb + sa) * 100)}%</small></p>` : ''}
  <dl class="quote">${[['開盤', tick(q.o)], ['最高', tick(q.h)], ['最低', tick(q.l)], ['均價', tick(q.avg == null ? null : +q.avg.toFixed(2))], ['參考價', tick(q.ref)], ['總量', q.vol == null ? '—' : `${n(q.vol)} 張`]].map(([k, v]) => `<div><dt>${k}</dt><dd class="num">${v}</dd></div>`).join('')}</dl>`; };

// ── 加權與櫃買 ──
// 昨收取自本站的收盤資料：今天以前最後一筆
export const lastClose = (bars, today) => bars?.filter(b => b[0] < today).at(-1)?.[4] ?? null;
export function liveIndex(el, base, more = '', opt) {
  const v = {}; let t = 0, seen; const paint = () => { t = 0; const today = dayOf(Date.now()); el.innerHTML = Object.entries(SYM).map(([k, s]) => { const x = v[s], b = lastClose(base[k], x?.at ? dayOf(x.at) : today);
    // 小 K 只收今天且時間沒倒退的加權報價。重連時收到的前日資料不能擋掉當日快照。
    if (k === 'TWII' && opt?.onIndex && b && x?.at && x !== seen && x.at >= (seen?.at || 0) && dayOf(x.at) === today) {
      seen = x; opt.onIndex((x.p / b - 1) * 100, x.at);
    }
    return `<span><small>${k === 'TWII' ? '加權' : '櫃買'}</small> <b class="num ${x && b ? cls(x.p - b) : 'mute'}">${x ? n(x.p, 2) : b ? n(b, 2) : '—'}</b> ${x && b ? delta((x.p / b - 1) * 100) : ''}</span>`; }).join('') + (Object.keys(v).length ? `<small class="num">${clock(Math.max(...Object.values(v).map(x => x.at || 0)))}</small>` : '') + more; };
  paint(); const J = join(() => {}, opt), offs = Object.values(SYM).map(s => J.feed.want('indices', s, d => { const x = indexOf(d); if (x && !(x.at < v[s]?.at)) { /* 晚到的舊報價不蓋掉新的 */ v[s] = x; t ||= setTimeout(paint, 300); } })); return () => { clearTimeout(t); offs.forEach(f => f()); J.leave(); };
}
export { session };
