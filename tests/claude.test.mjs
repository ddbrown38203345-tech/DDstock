// 私人快照版的雲端：照平台說明做一個假的儲存空間（路徑規則、大小上限、先回舊內容、短期鎖、後寫的蓋掉先寫的）來測
import test from 'node:test';
import assert from 'node:assert/strict';
import { claudeStore, chop } from '../web/core/claude.js';
import { syncOnce } from '../web/core/sync.js';

const no = (code, message = code) => { throw { code, message }; };
// 一個雲端，很多人、很多裝置共用。F.fail(動作, 路徑) 可以指定要出什麼錯
function platform() {
  const docs = new Map(), lease = new Map(), F = { docs, lease, now: 0, log: [], fail: null, cached: new Set(), get writes() { return F.log.filter(x => x.startsWith('set')).length; } };
  const seg = (p, even) => { const s = p.split('/'); if ((s.length % 2 === 0) !== even || s.some(x => !/^[\w\-.~:@+]{1,200}$/.test(x))) throw new TypeError('路徑不合規則：' + p); return p; };
  const run = async (op, p) => { await null; F.log.push(`${op} ${p}`); const e = F.fail?.(op, p); if (e) no(e); };
  F.claude = uid => {
    const mine = p => p.startsWith(`data/users/${uid}/`), snap = (id, v, fromCache = false) => ({ id, exists: v !== undefined, data: () => v === undefined ? undefined : Object.freeze(JSON.parse(v)), metadata: { fromCache, hasPendingWrites: false } });
    const doc = p => ({ id: p.split('/').at(-1), path: seg(p, true),
      async get() { await run('get', p); if (F.cached.has(uid)) return snap(this.id, undefined, true); return snap(this.id, mine(p) ? docs.get(p) : undefined); },
      async set(v) { await run('set', p); if (!mine(p)) no('invalid_argument'); const s = JSON.stringify(v); if (!v || typeof v !== 'object' || Array.isArray(v) || new TextEncoder().encode(s).length > 256 * 1024) no('invalid_argument', '太大'); docs.set(p, s.toWellFormed()); assert.equal(s, s.toWellFormed()); assert.ok(!/\\ud[89ab]/.test(s.replace(/\\ud[89ab]..\\ud[c-f]../g, '')), '不能有切一半的表情符號'); },
      async delete() { await run('delete', p); if (!mine(p)) no('invalid_argument'); docs.delete(p); },
      async acquire({ holder, ttlMs }) { await run('acquire', p); assert.ok(typeof holder === 'string'); const l = lease.get(p); if (l && l.until > F.now && l.holder !== holder) return { acquired: false, expiresAt: '' }; lease.set(p, { holder, until: F.now + Math.min(6e5, Math.max(1000, ttlMs || 3e4)) }); if (!docs.has(p)) docs.set(p, '{}'); return { acquired: true, holder }; } });
    const collection = p => ({ path: seg(p, false), doc: id => doc(p + '/' + id), async get() { await run('list', p); const l = [...docs].filter(([k]) => mine(k) && k.startsWith(p + '/') && k.split('/').length === p.split('/').length + 1).map(([k, v]) => snap(k.split('/').at(-1), v)); return { docs: l, size: l.length, empty: !l.length, metadata: { fromCache: false } }; } });
    return { use: async name => name === 'db' ? { doc, collection } : name === 'user' ? { id: async () => uid } : null };
  };
  return F;
}
const open = (F, uid = 'U1', o = {}) => claudeStore(F.claude(uid), { pause: 1, cut: 50, ...o });
const device = () => { const m = new Map(); return { get: (k, d) => m.has(k) ? JSON.parse(m.get(k)) : d, raw: (k, v) => { m.set(k, JSON.stringify(v)); return true; }, del: k => m.delete(k), keys: () => [...m.keys()], set(k, v) { if (m.get(k) === JSON.stringify(v)) return; this.raw(k, v); this.raw('tm', { ...this.get('tm', {}), [k]: Date.now() }); } }; };
const buy = (i, o = {}) => ({ i, t: 'buy', id: '2330', d: '2026-01-02', q: 1000, p: 100, fee: 0, tax: 0, n: '', u: Date.now(), ...o });

test('沒有提供儲存空間、沒登入時回傳 null，不會出錯', async () => { assert.equal(await claudeStore(undefined), null); assert.equal(await claudeStore({}), null); assert.equal(await claudeStore({ use: async () => null }), null); assert.equal(await claudeStore({ use: async k => k === 'user' ? { id: async () => null } : { collection: () => assert.fail('沒有身分就不該讀寫') } }), null); });
test('長短內容讀回來一字不差，表情符號不會被切壞', async () => {
  assert.deepEqual(chop('abcdef', 4), ['abcd', 'ef']); assert.deepEqual(chop('abc😀d', 4), ['abc', '😀d']); assert.deepEqual(chop('', 4), []);
  const F = platform(), P = await open(F); assert.equal(await P.read(), null); let rev; for (const text of ['短的', '長'.repeat(120), '停損📉'.repeat(99), '又變短', '😀'.repeat(77)]) { await P.write(text, rev); const r = await P.read(); assert.equal(r.text, text); assert.notEqual(r.rev, rev); rev = r.rev; }
  const big = await open(F, 'U2', { cut: undefined }), t = '記📈"\\\n'.repeat(3e4); await big.write(t, undefined); assert.equal((await big.read()).text, t); assert.ok([...F.docs].filter(([k]) => k.includes('/U2/part')).length >= 3);
});
test('每個人只看得到自己的；版本對不上就不寫', async () => { const F = platform(), A = await open(F, 'U1'), B = await open(F, 'U2'); await A.write('甲的', undefined); assert.equal(await B.read(), null); await assert.rejects(A.write('舊版', undefined), e => e.conflict === true); assert.equal((await A.read()).text, '甲的'); });
test('還沒跟雲端確認的「沒有資料」不能當真', async () => { const F = platform(), P = await open(F), D = device(); D.set('tx', [buy('aaaa1')]); F.cached.add('U1'); await assert.rejects(syncOnce({ store: D, P, uid: 'U1' }), e => e.net === true); assert.equal(F.writes, 0); F.cached.clear(); await syncOnce({ store: D, P, uid: 'U1' }); assert.match((await P.read()).text, /aaaa1/); });
test('別台拿著鎖時不寫；寫到一半斷掉，舊的內容還在，鎖過期後可以重來', async () => {
  const F = platform(), A = await open(F, 'U1', { me: 'A' }), B = await open(F, 'U1', { me: 'B' }), one = '第一版'.repeat(40), two = '第二版'.repeat(40); await A.write(one, undefined); F.now += 2000; const { rev } = await A.read();
  F.fail = (op, p) => op === 'set' && p.endsWith('-1') && 'unavailable'; await assert.rejects(A.write(two, rev), e => e.net === true); F.fail = null; assert.deepEqual(await B.read(), { text: one, rev }); await assert.rejects(B.write(two, rev), e => e.conflict === true); F.now += 31000; await B.write(two, rev); assert.equal((await A.read()).text, two);
});
test('錯誤說明看得懂；平台不支援鎖時仍然能存', async () => {
  const F = platform(), P = await open(F); for (const [code, re, net] of [['quota_exceeded', /空間滿了/, undefined], ['invalid_argument', /沒有存檔的權限/, undefined], ['revoked', /重新打開/, undefined], ['unavailable', /自動再試/, true], ['resource_exhausted', /自動再試/, true]]) { F.fail = op => op === 'set' && code; await assert.rejects(P.write('x', undefined), e => re.test(e.message) && e.net === net, code); F.now += 31000; }
  F.fail = op => op === 'acquire' && 'capability_removed'; await P.write('可以', undefined); assert.equal((await P.read()).text, '可以');
});
test('打開網頁但沒有任何紀錄時，不會先存一份空的上去', async () => { const F = platform(), P = await open(F), D = device(); D.raw('mode', 'easy'); const r = await syncOnce({ store: D, P, uid: 'U1' }); assert.equal(r.state, 'ok'); assert.equal(F.docs.size, 0); assert.equal(D.get('sync'), undefined); D.set('tx', [buy('aaaa1')]); await syncOnce({ store: D, P, uid: 'U1' }); assert.ok(F.docs.has('data/users/U1/sync')); });
test('刪除雲端資料會清得一乾二淨，別台知道後停止同步', async () => {
  const F = platform(), P = await open(F), Q = await open(F), A = device(), B = device(); A.set('tx', [buy('aaaa1'), buy('aaaa2')]); await syncOnce({ store: A, P, uid: 'U1' }); F.now += 2000; await syncOnce({ store: B, P: Q, uid: 'U1' }); assert.equal(B.get('tx').length, 2); await P.drop(); assert.equal(F.docs.size, 0); assert.equal((await syncOnce({ store: B, P: Q, uid: 'U1' })).state, 'gone'); assert.equal(F.docs.size, 0); assert.equal(B.get('tx').length, 2);
});
test('三台隨機增刪改、同時同步：最後每台都一樣，沒刪的一筆都沒少', async () => {
  // 十五回合各用自己的雲端和裝置，同時進行：碰到別台正在同步時會真的等一下再試，依序做要一分多鐘
  await Promise.all(Array.from({ length: 15 }, async (_, round) => {
    let s = 11 + round * 7919; const rnd = n => (s = (s * 1103515245 + 12345) % 2147483648) % n, F = platform(), D = [], alive = new Set(); for (let i = 0; i < 3; i++) D.push({ d: device(), P: await open(F, 'U1', { me: 'M' + i, cut: 400 }) }); let id = 0, clock = Date.now(); const go = async x => { F.now += 1500; try { await syncOnce({ store: x.d, P: x.P, uid: 'U1', choice: 'both' }); } catch (e) { assert.ok(e.net, e.message); } };
    for (let k = 0; k < 30; k++) { const x = D[rnd(3)], tx = x.d.get('tx', []), op = rnd(5); clock++; if (op < 2) { const i = 'item' + ++id; alive.add(i); x.d.set('tx', [...tx, buy(i, { u: clock, p: 100 + id, n: '備註😀'.repeat(rnd(9)) })]); } else if (op === 2 && tx.some(t => !t.x)) { const t = tx.filter(t => !t.x)[0]; alive.delete(t.i); x.d.set('tx', tx.map(y => y.i === t.i ? { ...y, x: 1, u: clock } : y)); } else if (op === 3) await go(x); else await Promise.all(D.map(go)); }
    for (let k = 0; k < 3; k++) for (const x of D) { F.now += 31000; await go(x); } for (const x of D) assert.deepEqual(x.d.get('tx', []).filter(t => !t.x).map(t => t.i).sort(), [...alive].sort());
  }));
});

test('私人連結裡存檔走平台的下載功能；使用者按不要、或這個 App 不能存檔時，說清楚', async () => {
  await import('./dom.mjs'); const { saveFile } = await import('../web/util.js'), old = document.body.append, said = [], got = []; let fail = null; document.body.append = e => said.push(e.textContent);
  try {
    globalThis.claude = { use: async n => n === 'downloads' ? { save: async o => { if (fail) throw { code: fail }; got.push(o); } } : null };
    assert.equal(await saveFile('a.csv', '內容', 'text/csv', '存好了'), ''); assert.deepEqual(got, [{ filename: 'a.csv', data: '內容' }]); assert.equal(said.at(-1), '存好了');
    fail = 'declined'; assert.equal(await saveFile('a.csv', 'x', 'text/csv'), '沒有存檔'); assert.equal(said.at(-1), '沒有存檔'); fail = 'host_unavailable'; await saveFile('a.csv', 'x', 'text/csv'); assert.match(said.at(-1), /改用電腦/); assert.equal(got.length, 1, '失敗時不會再試一次');
    globalThis.claude = { use: async () => null }; assert.equal(await saveFile('a.csv', 'x', 'text/csv'), '這裡不能存檔'); assert.equal(said.at(-1), '這裡不能存檔');
  } finally { delete globalThis.claude; document.body.append = old; }
});

test('私人連結裡只有能安裝時才出現「裝成電腦 App」；已經裝好的改成打開', async () => {
  await import('./dom.mjs'); const { install } = await import('../web/pwa.js'), b = {}, box = () => ({ innerHTML: '', isConnected: true, querySelector: () => b }), wait = () => new Promise(r => setTimeout(r, 5)); let state = 'available', did = [];
  const I = { state: async () => state, request: async () => { did.push('裝'); state = 'installed'; }, open: async () => { did.push('開'); } };
  try {
    globalThis.claude = { use: async () => ({ install: I }) }; const e = box(); install(e); await wait(); assert.match(e.innerHTML, /裝成電腦 App.*安裝/s); await b.onclick(); await wait(); assert.match(e.innerHTML, /打開 App/); await b.onclick(); assert.deepEqual(did, ['裝', '開']);
    for (const d of [null, { install: { ...I, state: async () => 'unavailable' } }, { install: I, fs: {} }]) { globalThis.claude = { use: async () => d }; const x = box(); install(x); await wait(); assert.equal(x.innerHTML, ''); }
  } finally { delete globalThis.claude; }
});
