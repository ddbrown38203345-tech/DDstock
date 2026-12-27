// 同步流程：讀雲端 → 和這台合併 → 上傳 → 寫回這台。上傳時雲端剛好被別台改過，就重讀再合併一次
import { merge, encode, decode, syncable, count, twins, based } from './merge.js';

export function snapshot(store) { const data = {}, t = {}, tm = store.get('tm', {}); for (const k of store.keys()) if (syncable(k)) { const v = store.get(k, null); if (v !== null) { data[k] = v; t[k] = tm[k] || 0; } } return { data, t }; }
// 還原與同步寫回共用。localStorage 只有單欄寫入保證，後一欄失敗就依反序復原。
// 只復原這次仍留在原處的值，不能蓋過別頁剛寫入的內容。
export function writeBatch(store, entries, message) {
  const written = [], same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  // get 讀取失敗也會回 undefined，不能把現有但讀不到的欄位當作空白。
  const read = (k, keys) => {
    const value = store.get(k);
    if (value === undefined && (keys ? keys.has(k) : store.keys().includes(k))) throw new Error(message);
    return value;
  };
  const write = (k, v) => {
    if (v !== undefined) return store.raw(k, v);
    store.del(k);
    return !store.keys().includes(k);
  };
  try {
    const keys = new Set(store.keys());
    for (const [k, v] of entries) {
      const old = read(k, keys);
      if (same(old, v)) continue;
      written.push([k, old, v]);
      if (!write(k, v)) throw new Error(message);
    }
  } catch {
    let restored = true;
    for (const [k, old, v] of written.reverse()) {
      try {
        const now = read(k);
        if (same(now, old)) continue;
        if (!same(now, v) || !write(k, old)) restored = false;
      } catch { restored = false; }
    }
    throw new Error(restored ? message : message + '。部分資料未能復原，請保留備份並核對這台的紀錄。');
  }
}
function put(store, out, keys, sync, sent) {
  const tm = { ...store.get('tm', {}) }, entries = [];
  for (const k of keys) {
    if (out.data[k] === undefined) delete tm[k];
    else tm[k] = out.t[k] || 0;
    entries.push([k, out.data[k]]);
  }
  entries.push(['tm', tm], ['sync', sync]);
  writeBatch(store, entries, (sent ? '已上傳到雲端。' : '') + '這台無法儲存，沒有同步完成。請檢查儲存空間後再同步');
}
// 一個帳號在雲端最多放多少（位元組），比規則裡的上限（字數）嚴一點，不會傳到一半才被擋
export const ROOM = 9e5, bytes = text => new TextEncoder().encode(text).length;
const size = d => { const c = count(d); return c.tx + c.notes + c.scr + c.watch + c.al + c.memo; }, wait = ms => new Promise(ok => setTimeout(ok, ms));

// 已連結的兩台也可能各自離線補記同一次配息。只比較兩邊各自新增、編號不同的股利或分割，不碰正常的分批買賣。
function events(a = [], b = []) {
  const key = x => [x.id, x.d, x.t].join('|');
  const added = (items, other) => {
    const known = new Set(other.map(x => x.i));
    return items.filter(x => !x.x && !known.has(x.i) && ['div', 'stk', 'split'].includes(x.t));
  };
  const common = (items, other) => {
    const keys = new Set(other.map(key));
    return items.filter(x => keys.has(key(x)));
  };
  const A = added(a, b), B = added(b, a), left = common(A, B), right = common(B, A);
  if (!left.length) return null;
  // 同一天仍可能有不同筆。只有內容和筆數也一致，才提供「只留一份」，連備註和費稅都要相同。
  const values = items => JSON.stringify(items.map(x => JSON.stringify([key(x), x.q, x.p, x.fee, x.tax, x.n])).sort());
  const kinds = { div: '現金股利', stk: '配股', split: '分割或減資' };
  const labels = [...new Set(left.map(x => `${x.id} ${x.d} ${kinds[x.t]}`))];
  return { left, right, detail: { labels, same: values(left) === values(right), here: left.length, there: right.length } };
}

// store：{ get, raw（不觸發同步的寫入）, del, keys }。P：{ read(), write(text, rev), lazy 還沒有紀錄時先不在雲端建立 }
// choice：第一次把這台接上雲端、兩邊又都有資料時，使用者選的做法（both 合併，相同的買賣只留一份；all 合併，全部都留；cloud 用雲端；here 用這台）
// auto：不用問、直接合併（私人快照版）；但兩邊有一模一樣的買賣時還是要問
// 回傳 state：ok 完成、ask 要使用者選、gone 雲端那份已經在別處刪除
export async function syncOnce({ store, P, uid, choice, review, auto = false }) {
  for (let i = 0; i < 5; i++) {
    const cur = await P.read(), last = store.get('sync', null), linked = last?.uid === uid; if (!cur && linked) return { state: 'gone', down: [] };
    // 兩邊都先經過同一套格式檢查再比較，避免格式細節不同而一直重傳
    const mine = () => decode(encode(snapshot(store)), { strict: true }), cloud = decode(cur?.text, { strict: true });
    const before = mine(), both = !linked && size(before.data) > 0 && size(cloud.data) > 0;
    let local = before;
    // 舊版 wl 只留在這台。還沒存成群組時，不可讓下載的群組把原本的清單藏起來。
    if (store.get('pos', [])?.length && cloud.data.tx?.length) throw new Error('這台還有舊版持股，已暫停同步。請先開啟持股頁，核對期初股數和停損後再試。');
    const old = store.get('wl', null);
    if (cloud.data.wls && !local.data.wls && Array.isArray(old) && old.length) throw new Error('這台還有舊版自選，已暫停同步。請先到「自選」替原本的群組改名並存好，再試一次。');
    const pair = events(local.data.tx, cloud.data.tx);
    // 確認只對剛才看到的內容有效。等待期間或寫入衝突後若內容有變，就重新詢問。
    const stamp = both ? JSON.stringify([uid, local.data, cloud.data]) : pair && JSON.stringify([uid, pair.left, pair.right]);
    const changed = review !== undefined && review !== stamp;
    const ask = twin => ({ state: 'ask', down: [], here: count(local.data), there: count(cloud.data), twin, linked, events: pair?.detail, review: stamp, changed });
    let cut = [];
    if (linked && pair) {
      if (review !== stamp || !(choice === 'eventsAll' || choice === 'eventsOne' && pair.detail.same)) return ask(0);
      if (choice === 'eventsOne') cut = pair.left.map(t => t.i);
    } else if (both) {
      const ids = twins(local.data.tx, cloud.data.tx);
      if (changed || (!['all', 'both', 'cloud', 'here'].includes(choice) && (!auto || ids.length || pair))) return ask(ids.length);
      if (choice === 'both') cut = ids;
    }
    const skip = new Set(cut);
    const filtered = s => skip.size ? { ...s, data: { ...s.data, tx: s.data.tx.filter(t => !skip.has(t.i)) } } : s;
    local = filtered(before);
    // 明選其中一份時不合併，兩份加起來超額也能依使用者的選擇完成同步。
    let r;
    if (both && choice === 'cloud') r = { out: cloud, up: false, down: [...new Set([...Object.keys(local.data), ...Object.keys(cloud.data)])] };
    else if (both && choice === 'here') r = { out: local, up: true, down: [] };
    else r = merge(local, cloud, linked ? last.base : {});
    if (!cur && P.lazy && !Object.keys(r.out.data).length) return { state: 'ok', down: [] };
    if (r.up || !cur) {
      const text = encode(r.out); if (bytes(text) >= ROOM) throw new Error('資料太多，超過雲端單一帳號的上限，請刪掉一些不需要的筆記');
      try { await P.write(text, cur?.rev); } catch (e) { if (!e.conflict) throw e; if (choice) review = stamp; await wait(150 * (i + 1)); continue; }
    }
    // 上傳要時間，這段時間使用者可能又改了東西，所以寫回前再和現在的內容合併一次
    const current = mine(), late = JSON.stringify(current) !== JSON.stringify(before);
    const removed = s => JSON.stringify((s.data.tx || []).filter(t => skip.has(t.i)));
    if (late && skip.size && removed(current) !== removed(before)) throw new Error('合併期間，原本相同的紀錄有變動。這台保留新內容，請核對後再同步。');
    const now = filtered(current);
    if (late && events(now.data.tx, r.out.data.tx)) throw new Error('合併期間新增了可能重複的股利或分割。這台保留新內容，請重新同步並核對。');
    const m = late ? merge(now, r.out, choice === 'cloud' ? local.data : based(local.data)) : r;
    if (cut.length && !m.down.includes('tx')) m.down.push('tx');
    const sent = r.up || !cur;
    put(store, m.out, m.down, { uid, at: Date.now(), base: based(r.out.data) }, sent);
    return { state: 'ok', down: m.down, sent, more: late };
  }
  throw Object.assign(new Error('別的裝置正在同步，稍後會自動再試'), { net: true });
}
