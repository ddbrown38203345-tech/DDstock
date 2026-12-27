// 手機推播：打開一次就好。之後改提醒、停損或自選，會自動送一份加密的設定，GitHub 下一次執行時取回。
// 只有上鎖的網站（GitHub Pages）才有：要用網站密碼的金鑰加密，也要有 GitHub 每天在跑。
// 要輸入過網站密碼的裝置才能開：用的是另一把鑰匙，不放上雲端
import { store, alarms, lists, PACK } from './util.js';
import { GUEST, ownKey } from './lock.js';
import { mine } from './book.js';
import { topicOf, box, pack, readBox } from './core/push.js';

const BASE = 'https://ntfy.sh', day = t => new Date((t || Date.now()) + 288e5).toISOString().slice(0, 10);
export const isOn = () => !!ownKey() && !!store.get('push', 0);
// 訪客和私人快照沒有這個功能，畫面上就不提
export const can = () => !PACK && !GUEST;
export const topic = () => topicOf(ownKey());

// 要盯的內容：自己設的提醒、持股的停損和目標；自選和持股另外讓 GitHub 優先補歷史
export function what() {
  const hold = mine.calc().hold, M = hold.map(h => [h.id, mine.memo(h.id)]), al = alarms.all().map(({ id, op, p, at, s }) => ({ id, op, p, at, ...(s > at ? { s } : {}) })), key = a => `${a.id}|${a.op}|${a.p}`, has = new Set(al.map(key));
  for (const [id, m] of M) if (m.target) { const a = { id, op: 'up', p: m.target, at: day(m.u) }; if (!has.has(key(a))) al.push(a); }
  return { al, st: M.filter(([, m]) => m.stop).map(([id, m]) => ({ id, p: m.stop, at: day(m.u) })), w: [...new Set([...hold.map(h => h.id), ...lists.ids()])].filter(id => /^\d/.test(id)) };
}
const post = async (t, body, head = {}) => { const r = await fetch(`${BASE}/${t}`, { method: 'POST', body, headers: head }).catch(() => null); if (!r) throw new Error('連不上 ntfy，請檢查網路後再試'); if (!r.ok) throw new Error(r.status === 429 ? 'ntfy 說今天送太多次了，明天會再試' : `ntfy 沒有收下（${r.status}）`); };
// 送出設定。內容和上次一樣就不送
export async function send(on = true, force = false) {
  const w = what(), h = JSON.stringify([on, w]), old = store.get('pushed', {}); if (!force && old.h === h) return false;
  const u = Date.now(); await post(box(await topic()), await pack(ownKey(), on ? { u, on: true, ...w } : { u, on: false }), { 'X-Priority': '1' }); store.raw('pushed', { u, h }); return true;
}
export const hello = async () => post(await topic(), '這是測試訊息，收到就代表手機接好了。', { 'X-Title': 'DDstock', 'X-Click': location.origin + location.pathname });
export async function turn(on) { await send(on, true); store.set('push', on ? 1 : 0); }
// GitHub 收到了沒：信箱裡有它的回條
export async function heard() {
  const p = store.get('pushed', {}); if (p.ack >= p.u) return p; const r = await fetch(`${BASE}/${box(await topic())}/json?poll=1&since=12h`).catch(() => null); if (!r?.ok) return p;
  const { ack } = await readBox(ownKey(), await r.text()); if (!ack) return p; const o = { ...store.get('pushed', {}), ack: ack.u, got: ack.at }; store.raw('pushed', o); return o;
}

// 改了提醒、停損、持股或自選：停手幾秒後自動送。打開網頁時也檢查一次；一直沒有回條的，隔天再送
let timer = 0; const soon = ms => { clearTimeout(timer); timer = setTimeout(() => { if (isOn()) send().catch(e => console.warn('推播設定沒有送出：', e.message)); }, ms); };
export function start() {
  if (!ownKey()) return; store.on(k => { if (['al', 'memo', 'tx', 'wls', 'push'].includes(k) && isOn()) soon(6000); });
  if (isOn()) { const p = store.get('pushed', {}); if (p.u && !(p.ack >= p.u) && Date.now() - p.u > 11 * 36e5) heard().then(q => { if (!(q.ack >= q.u)) return send(true, true); }).catch(() => {}); else soon(4000); }
}
