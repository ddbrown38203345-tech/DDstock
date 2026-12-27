// 盤中快照：官方資料傍晚才更新，在那之前先用 GitHub 放在自己雲端的快照（慢約 20 分鐘，內容上了鎖）。
// 沒登入、當訪客、或今天的官方資料已經到了，就回傳 null，畫面照用官方收盤
import { GUEST, LOCKED, open } from './lock.js';
import { fromB64 } from './core/lock.js';
import { clockOf, unpackTick } from './core/day.js';
import { twDay } from './util.js';
import * as cloud from './cloud.js';

const kept = {};
// asOf：官方資料是哪一天的。回傳 { day, at, rows, when 時間 }
async function get(k, asOf) {
  if (GUEST || !LOCKED || !cloud.signed() || !(asOf < twDay())) return null;
  const old = kept[k]; if (old && Date.now() - old.got < 3e5) return old.v;
  const v = await cloud.snap(k).then(async r => r?.d ? open(fromB64(r.d), k) : null).catch(e => { console.warn('盤中快照讀不到：', e.message); return null; });
  const ok = v && v.day > asOf && v.rows ? { ...v, when: clockOf(v.at) } : null; kept[k] = { got: Date.now(), v: ok }; return ok;
}
export const live = asOf => get('live', asOf);
export async function ticks(asOf) { const b = await get('tick', asOf); return b && { ...b, of: id => unpackTick(b.rows[id], { d: b.day }) }; }
