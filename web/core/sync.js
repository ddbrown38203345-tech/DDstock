// 同步流程：讀雲端 → 和這台合併 → 上傳 → 寫回這台。上傳時雲端剛好被別台改過，就重讀再合併一次
import { merge, encode, decode, syncable, count, twins, based } from './merge.js';

export function snapshot(store) { const data = {}, t = {}, tm = store.get('tm', {}); for (const k of store.keys()) if (syncable(k)) { const v = store.get(k, null); if (v !== null) { data[k] = v; t[k] = tm[k] || 0; } } return { data, t }; }
function put(store, out, keys) { const tm = store.get('tm', {}); for (const k of keys) { if (out.data[k] === undefined) { store.del(k); delete tm[k]; } else { if (!store.raw(k, out.data[k])) throw new Error('這台瀏覽器的儲存空間不夠，沒有同步完成'); tm[k] = out.t[k] || 0; } } store.raw('tm', tm); }
const size = d => { const c = count(d); return c.tx + c.notes + c.scr + c.watch + c.al + c.memo; }, wait = ms => new Promise(ok => setTimeout(ok, ms));

// store：{ get, raw（不觸發同步的寫入）, del, keys }。P：{ read(), write(text, rev), lazy 還沒有紀錄時先不在雲端建立 }
// choice：第一次把這台接上雲端、兩邊又都有資料時，使用者選的做法（both 合併，相同的買賣只留一份；all 合併，全部都留；cloud 用雲端；here 用這台）
// auto：不用問、直接合併（私人快照版）；但兩邊有一模一樣的買賣時還是要問
// 回傳 state：ok 完成、ask 要使用者選、gone 雲端那份已經在別處刪除
export async function syncOnce({ store, P, uid, choice, auto = false }) {
  for (let i = 0; i < 5; i++) {
    const cur = await P.read(), last = store.get('sync', null), linked = last?.uid === uid; if (!cur && linked) return { state: 'gone', down: [] };
    // 兩邊都先經過同一套格式檢查再比較，避免格式細節不同而一直重傳
    let cut = []; const mine = () => { const s = decode(encode(snapshot(store)), { strict: true }); if (cut.length) s.data.tx = s.data.tx?.filter(t => !cut.includes(t.i)); return s; }, cloud = decode(cur?.text, { strict: true }); let local = mine(); const both = !linked && size(local.data) > 0 && size(cloud.data) > 0;
    // 舊版 wl 只留在這台。還沒存成群組時，不可讓下載的群組把原本的清單藏起來。
    if (store.get('pos', [])?.length && cloud.data.tx?.length) throw new Error('這台還有舊版持股，已暫停同步。請先開啟持股頁，核對期初股數和停損後再試。');
    const old = store.get('wl', null);
    if (cloud.data.wls && !local.data.wls && Array.isArray(old) && old.length) throw new Error('這台還有舊版自選，已暫停同步。請先到「自選」替原本的群組改名並存好，再試一次。');
    if (both && !choice) { const twin = twins(local.data.tx, cloud.data.tx).length; if (auto && !twin) choice = 'all'; else return { state: 'ask', down: [], here: count(local.data), there: count(cloud.data), twin }; }
    if (both && choice === 'both') { cut = twins(local.data.tx, cloud.data.tx); local = mine(); }
    // 明選其中一份時不合併，兩份加起來超額也能依使用者的選擇完成同步。
    let r;
    if (both && choice === 'cloud') r = { out: cloud, up: false, down: [...new Set([...Object.keys(local.data), ...Object.keys(cloud.data)])] };
    else if (both && choice === 'here') r = { out: local, up: true, down: [] };
    else r = merge(local, cloud, linked ? last.base : {});
    if (!cur && P.lazy && !Object.keys(r.out.data).length) return { state: 'ok', down: [] };
    if (r.up || !cur) {
      const text = encode(r.out); if (new TextEncoder().encode(text).length > 95e4) throw new Error('資料太多，超過雲端單一帳號的上限，請刪掉一些不需要的筆記');
      try { await P.write(text, cur?.rev); } catch (e) { if (!e.conflict) throw e; await wait(150 * (i + 1)); continue; }
    }
    // 上傳要時間，這段時間使用者可能又改了東西，所以寫回前再和現在的內容合併一次
    const now = mine(), late = JSON.stringify(now) !== JSON.stringify(local), m = late ? merge(now, r.out, choice === 'cloud' ? local.data : based(local.data)) : r;
    if (cut.length && !m.down.includes('tx')) m.down.push('tx'); put(store, m.out, m.down); store.raw('sync', { uid, at: Date.now(), base: based(r.out.data) });
    return { state: 'ok', down: m.down, sent: r.up || !cur, more: late };
  }
  throw Object.assign(new Error('別的裝置正在同步，稍後會自動再試'), { net: true });
}
