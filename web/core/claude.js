// 私人快照版的雲端：Claude 帳號附的個人儲存空間，每個人只讀寫得到自己的那一份。
// 平台沒有交易機制，後寫的會蓋掉先寫的，所以寫入前先借一把短期的鎖，再確認雲端還是剛才讀到的版本。
// 單一文件有大小上限，太長時切成幾段放到另一組位置，全部寫完才換過去，中途關掉也不會壞
const CUT = 6e4, HOLD = 3e4, WAIT = 1e4;
const sleep = ms => new Promise(ok => setTimeout(ok, ms)), rand = n => [...crypto.getRandomValues(new Uint8Array(n))].map(v => v.toString(16).padStart(2, '0')).join('');
// 切段時不從表情符號中間切開，否則傳輸後會變成亂碼
export function chop(text, cut = CUT) { const out = []; for (let i = 0; i < text.length;) { let j = Math.min(text.length, i + cut); const c = text.charCodeAt(j - 1); if (j < text.length && c >= 0xd800 && c < 0xdc00) j--; out.push(text.slice(i, j)); i = j; } return out; }

// net：等一下再試就好；conflict：別台剛寫過，要重讀再合併；都沒有：重試也沒用，直接告訴使用者
const fault = (m, o) => Object.assign(new Error(m), { mine: true, ...o }), busy = () => fault('別的裝置正在同步，稍後會自動再試', { net: true });
const LOST = ['revoked', 'not_granted', 'capability_disabled', 'capability_removed'];
const wrap = e => e?.mine ? e : e?.code === 'quota_exceeded' ? fault('雲端空間滿了，這次沒有存上去') : e?.code === 'invalid_argument' ? fault('你在這個頁面沒有存檔的權限，紀錄會留在這個瀏覽器') : LOST.includes(e?.code) ? fault('和雲端的連線中斷了，重新打開頁面就會恢復') : fault('連不到雲端，稍後會自動再試', { net: true });

// C：頁面上的 claude 物件。連不到、沒登入或沒有權限時回傳 null，網頁就只用瀏覽器存
export async function claudeStore(C, { cut = CUT, pause = 700, me = rand(8) } = {}) {
  if (!C?.use) return null; const [db, user] = await Promise.all([C.use('db'), C.use('user')]), id = await user?.id(); if (!db || !id) return null;
  const col = db.collection('data/users/' + id), head = col.doc('sync'), lock = col.doc('lock');
  const soon = p => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error('慢')), WAIT); })]).catch(e => { throw wrap(e); }).finally(() => clearTimeout(t)); };
  // 還沒跟雲端確認過的內容不能當真，尤其是「沒有資料」
  const fresh = async ref => { for (let i = 0; i < 4; i++) { const s = await soon(ref.get()); if (!s.metadata?.fromCache) return s; await sleep(pause); } throw fault('連不到雲端，稍後會自動再試', { net: true }); };
  // 借鎖。平台不支援時照常寫，仍然有版本核對把關
  const hold = async () => { let r; try { r = await soon(lock.acquire({ holder: me, ttlMs: HOLD })); } catch (e) { if (e.net) throw e; return; } if (!r.acquired) throw fault('別的裝置正在同步', { conflict: true }); };
  const free = () => { lock.acquire({ holder: me, ttlMs: 1000 }).catch(() => {}); };
  return {
    uid: id, lazy: true,
    async read() {
      for (let i = 0; i < 4; i++) {
        const s = await fresh(head); if (!s.exists) return null; const h = s.data(); if (!h.n) return { text: h.d || '', rev: h.g };
        const p = await Promise.all(Array.from({ length: h.n }, (_, k) => fresh(col.doc(`part-${h.slot}-${k}`)))); if (p.every(x => x.exists && x.data().g === h.g)) return { text: p.map(x => x.data().d).join(''), rev: h.g }; await sleep(pause);
      }
      throw busy();
    },
    async write(text, rev) {
      await hold(); let at = Date.now(), sent = false;
      try {
        const s = await fresh(head), h = s.exists ? s.data() : {}; if (h.g !== rev) throw fault('雲端剛被更新', { conflict: true });
        const g = rand(8), parts = text.length > cut ? chop(text, cut) : [], slot = h.slot === 'a' ? 'b' : 'a';
        for (const [k, d] of parts.entries()) { if (Date.now() - at > HOLD / 3) { await hold(); at = Date.now(); } sent = true; await soon(col.doc(`part-${slot}-${k}`).set({ g, d })); }
        if (sent) await hold(); sent = true; await soon(head.set(parts.length ? { g, n: parts.length, slot, at: Date.now() } : { g, n: 0, slot: h.slot || 'b', d: text, at: Date.now() })); free();
      } catch (e) { if (!sent) free(); throw e; } // 寫到一半出錯時不提早還鎖：那次寫入可能晚點才到，不能讓它蓋掉別台的
    },
    async drop() { const del = k => soon(col.doc(k).delete()); await del('sync'); for (let i = 0; i < 4; i++) { const s = await soon(col.get()); if (!s.docs.length && !s.metadata?.fromCache) break; for (const d of s.docs) await del(d.id); } return true; },
    forget() {},
  };
}
