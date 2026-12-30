// 盤中快照：官方資料傍晚才更新，在那之前先用 GitHub 放在自己雲端的快照（慢約 20 分鐘，內容上了鎖）。
// 訪客只要有鑰匙也看得到（不用登入，雲端規則准讀這幾份上了鎖的）。看示意資料的、只用專用連結沒登入的、或今天的官方資料已經到了，就回傳 null，畫面照用官方收盤
import { GUEST, LOCKED, SAMPLE, open } from './lock.js';
import { fromB64 } from './core/lock.js';
import { clockOf, unpackTick } from './core/day.js';
import { cls, delta, n, twDay } from './util.js';
import * as cloud from './cloud.js';

const kept = {};
// asOf：官方資料是哪一天的。回傳 { day, at, rows, when 時間, word 要怎麼說明這個價格 }
async function get(k, asOf) {
  if (SAMPLE || !LOCKED || !(GUEST || cloud.signed()) || !(asOf < twDay())) return null;
  const old = kept[k]; if (old && Date.now() - old.got < 3e5) return old.v;
  const v = await cloud.snap(k).then(async r => r?.d ? open(fromB64(r.d), k) : null).catch(e => { console.warn('盤中快照讀不到：', e.message); return null; });
  const when = v && clockOf(v.at), ok = v && v.day > asOf && v.rows ? { ...v, when, word: when >= '13:30' ? '今天的收盤價' : `今天 ${when} 的報價，慢約 20 分鐘` } : null; kept[k] = { got: Date.now(), v: ok }; return ok;
}
export const live = asOf => get('live', asOf);
// 美股晚上開盤時的快照（21:35 到 00:45 每 10 分鐘放一次）。asOf：美股收盤價是哪一天的
export async function usNow(asOf) { const b = await get('us', asOf); return b && { ...b, word: `美股 ${b.when} 的報價（台灣時間）`, of: id => unpackTick(b.tick?.[id], { d: b.day, a: 570, z: 960 }) }; }
// 加權和櫃買現在幾點。close：快照沒有這個指數時用的 [收盤, 前一天收盤]
export const indexHTML = (B, close = {}, tail = '') => [['TWII', '加權'], ['TPEX', '櫃買']].map(([k, t]) => { const x = B?.ix?.[k] || close[k]; return `<span><small>${t}</small> <b class="num ${x ? cls(x[0] - x[1]) : ''}">${x ? n(x[0], 2) : '—'}</b> ${x ? delta((x[0] / x[1] - 1) * 100) : ''}</span>`; }).join('') + tail;
export async function ticks(asOf) { const b = await get('tick', asOf); return b && { ...b, of: id => unpackTick(b.rows[id], { d: b.day }) }; }
