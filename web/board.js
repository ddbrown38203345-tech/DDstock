// 盤中快照：官方資料傍晚才更新，在那之前先用 GitHub 放在自己雲端的快照（慢約 20 分鐘，內容上了鎖）。
// 訪客只要有鑰匙也看得到（不用登入，雲端規則准讀這幾份上了鎖的）。看示意資料的、只用專用連結沒登入的、或今天的官方資料已經到了，就回傳 null，畫面照用官方收盤
import { GUEST, LOCKED, SAMPLE, open } from './lock.js';
import { fromB64 } from './core/lock.js';
import { clockOf, unpackTick } from './core/day.js';
import { cls, delta, md, n, twDay } from './util.js';
import * as cloud from './cloud.js';

const kept = {}, have = {}, fans = new Set();
// asOf：官方資料是哪一天的。回傳 { day, at, rows, when 時間, word 要怎麼說明這個價格 }
// 有新快照的記不到兩分鐘；沒有的不記，只讓同時來問的共用一次，下一頁會再問
async function get(k, asOf) {
  if (SAMPLE || !LOCKED || !(GUEST || cloud.signed()) || !(asOf < twDay())) return null;
  const old = kept[k]; if (old && Date.now() - old.got < 11e4) return old.p; const now = kept[k] = { got: Date.now() };
  return now.p = read(k, asOf).catch(e => { console.warn('盤中快照讀不到：', e.message); return null; }).then(v => { if (!v && kept[k] === now) delete kept[k]; return v; });
}
// 先只問幾點放的，和手上的一樣、或還是之前的，就不下載。整份有幾百 KB，手機才不會一直抓
async function read(k, asOf) {
  const at = (await cloud.snap(k, true))?.at; if (!at || twDay(at * 1e3) <= asOf) return null;
  if (have[k]?.at !== at) { const r = await cloud.snap(k), v = r?.d ? await open(fromB64(r.d), k) : null; have[k] = { at: r?.at, v }; setTimeout(() => fans.forEach(f => f())); }
  const v = have[k].v; if (!v?.rows || !(v.day > asOf)) return null; const when = clockOf(v.at); return { ...v, when, word: when >= '13:30' ? '今天的收盤價' : `今天 ${when} 的報價，慢約 20 分鐘` };
}
export const live = asOf => get('live', asOf);
// 盤中一直看有沒有換新的快照，別的畫面先拿到也會一起換：有才叫 fn(快照, 是不是第一次)。畫面在背景時不看，回來馬上看一次。回傳停止的函式
const HOT = () => { const h = new Date(Date.now() + 288e5).getUTCHours(); return h >= 9 && h < 15 || h >= 21 || h < 2; };
export function follow(asOf, fn, read = live) {
  let last = 0, timer = 0, off = false; const look = async () => { clearTimeout(timer); if (off) return; if (!document.hidden) { const b = await read(asOf).catch(() => null); if (off) return; if (b && b.at !== last) { const first = !last; last = b.at; fn(b, first); } } timer = setTimeout(look, HOT() ? 12e4 : 9e5); }, back = () => { if (!document.hidden) look(); };
  document.addEventListener('visibilitychange', back); fans.add(look); look(); return () => { off = true; fans.delete(look); clearTimeout(timer); document.removeEventListener('visibilitychange', back); };
}
// 使用者自己要求更新（下拉）：不管剛剛問過沒有，都再問一次，開著的畫面一起換。回傳現在的快照
export async function again(asOf) { for (const k of Object.keys(kept)) delete kept[k]; const b = await live(asOf); await Promise.all([...fans].map(f => f())); return b; }
// 換上新的價格，漲了閃一下紅、跌了閃一下綠（顏色照漲跌的設定）。系統設成減少動態的不閃
export function blink(e, html) {
  if (!e || e.innerHTML === html) return; const num = () => parseFloat(e.textContent.replace(/[^\d.-]/g, '')), a = num(); e.innerHTML = html; const b = num(); if (!(a !== b && Number.isFinite(a) && Number.isFinite(b))) return;
  e.classList.remove('fu', 'fd'); void e.offsetWidth; e.classList.add(b > a ? 'fu' : 'fd');
}
// 美股晚上開盤時的快照（21:35 到 00:45 每 10 分鐘放一次）。asOf：美股收盤價是哪一天的
export async function usNow(asOf) { const b = await get('us', asOf); return b && { ...b, word: `美股 ${b.when} 的報價（台灣時間）`, of: id => unpackTick(b.tick?.[id], { d: b.day, a: 570, z: 960 }) }; }
// 加權和櫃買現在幾點。close：快照沒有這個指數時用的 [收盤, 前一天收盤, 日期]，會標明是幾號收盤，不會看成現在的
export const indexHTML = (B, close = {}, tail = '') => [['TWII', '加權'], ['TPEX', '櫃買']].map(([k, t]) => { const now = B?.ix?.[k], x = now || close[k]; return `<span><small>${t}</small> <b class="num ${x ? cls(x[0] - x[1]) : ''}">${x ? n(x[0], 2) : '—'}</b> ${x ? delta((x[0] / x[1] - 1) * 100) : ''}${B?.ix && !now && x?.[2] ? ` <small>${md(x[2])} 收盤</small>` : ''}</span>`; }).join('') + tail;
export async function ticks(asOf) { const b = await get('tick', asOf); return b && { ...b, of: id => unpackTick(b.rows[id], { d: b.day }) }; }
