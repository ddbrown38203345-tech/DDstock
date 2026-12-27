// 以瀏覽器儲存空間不足為例，真的按設定頁的確認按鈕。雲端與 DOM 都用記憶體替身。
import './dom.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { syncOnce } from '../web/core/sync.js';
import { encode } from '../web/core/merge.js';

let blocked, message;
class BrowserStorage {
  getItem(k) { return this[k] ?? null; }
  setItem(k, v) { if (blocked?.(k, v)) throw new Error('QuotaExceededError'); this[k] = v; }
  removeItem(k) { if (blocked?.(k)) throw new Error('無法移除'); delete this[k]; }
}
Object.defineProperty(globalThis, 'localStorage', { value: new BrowserStorage(), configurable: true });
globalThis.self = globalThis;
globalThis.fetch = async () => { throw new Error('測試不可連線'); };
document.body.append = e => { message = e.textContent; };
const { store, hush } = await import('../web/util.js');
const { default: settings } = await import('../web/views/settings.js');
const { start, S, watch, run } = await import('../web/cloud.js');
const before = { cap: 50, tm: { cap: 10, notes: 7 } };
const fresh = { tx: [{ i: 'buy1', t: 'buy', id: '9991', d: '2026-12-24', q: 10, p: 100 }], cap: 999, rules: { risk: 2 } };
const remote = encode({ data: fresh, t: { tx: 100, cap: 100, rules: 100 } });
const read = () => Object.fromEntries(store.keys().map(k => [k, store.get(k)]));
const heard = [];
store.on(k => heard.push([k, read()]));
function reset(data = before) {
  blocked = null; message = ''; heard.length = 0; location.hash = '#settings';
  for (const k of store.keys()) store.del(k);
  for (const [k, v] of Object.entries(data)) store.raw(k, v);
}
function restore() {
  // 設定頁有分頁和可以拖拉的清單，替身要有它們會用到的動作。這裡只測還原，所以分頁是空的
  const part = () => ({ querySelector: box.querySelector, querySelectorAll: () => [], addEventListener() {}, children: [] }), nodes = {}, box = { querySelector: s => nodes[s] ??= part(), querySelectorAll: () => [] };
  const close = settings(box, null, 'data');
  try {
    nodes['#bk'].value = remote;
    nodes['#rs'].onclick();
    nodes.button.onclick();
    return message;
  } finally { close(); hush(); }
}

test('備份還原寫到一半或最後修改時間寫不進去，舊值和原本不存在的欄位都要復原，不通知同步', () => {
  for (const key of ['dd.rules', 'dd.tm']) {
    reset(); blocked = k => k === key;
    assert.match(restore(), /還原沒有完成/);
    assert.deepEqual(read(), before); assert.deepEqual(heard, []); assert.equal(location.hash, '#settings');
  }
});
test('讀不到的原值不能當成沒有資料，還原失敗時保留原文', () => {
  reset();
  localStorage['dd.rules'] = '{';
  assert.match(restore(), /還原沒有完成/);
  assert.equal(localStorage['dd.rules'], '{'); assert.equal(store.get('cap'), 50);
  assert.equal(store.get('tx', null), null); assert.deepEqual(heard, []);
});
test('完整還原後才通知每個變更，收到通知時已讀得到全部欄位及其修改時間。重複還原不重傳', () => {
  reset(); assert.equal(restore(), '已還原');
  const done = read();
  assert.equal(done.tx[0].q, 10); assert.equal(done.cap, 999); assert.equal(done.rules.risk, 2);
  assert.equal(done.tm.notes, 7); assert.equal(location.hash, '#watch');
  assert.deepEqual(heard.map(([k]) => k), ['tx', 'cap', 'rules']);
  for (const [k, data] of heard) { assert.deepEqual(data, done); assert.ok(data.tm[k] > 10); }
  heard.length = 0; restore(); assert.deepEqual(heard, []); assert.deepEqual(read(), done);
});
test('復原時再遇到錯誤或其他頁已修改，明確告知並繼續復原其餘欄位', () => {
  for (const another of [false, true]) {
    reset();
    blocked = (k, v) => {
      if (k === 'dd.rules' && another) localStorage['dd.cap'] = '77';
      return k === 'dd.rules' || k === 'dd.cap' && v === '50';
    };
    assert.match(restore(), /部分資料未能復原/);
    assert.deepEqual(read(), { ...before, cap: another ? 77 : 999 });
    assert.deepEqual(heard, []);
  }
});

test('選用雲端的整份內容時，移除失敗、資料或同步記號寫入失敗，都不留下半套本機內容', async () => {
  const initial = { ...before, al: [{ id: '9991', op: 'up', p: 105, at: '2026-12-24' }] };
  const P = { read: async () => ({ text: remote }), write: async () => assert.fail('不應上傳') };
  for (const key of ['dd.al', 'dd.rules', 'dd.tm', 'dd.sync']) {
    reset(initial); blocked = k => k === key;
    await assert.rejects(syncOnce({ store, P, uid: 'test', choice: 'cloud' }), /沒有同步完成/);
    assert.deepEqual(read(), initial); assert.deepEqual(heard, []);
  }
});

test('合併仍先上傳再寫回。本機寫入失敗只復原本機，保留舊的同步基準', async () => {
  const initial = { ...before, cap: 120, tm: { cap: 200 }, sync: { uid: 'test', at: 40, base: {} } };
  reset(initial); blocked = k => k === 'dd.sync';
  let sent;
  const P = { read: async () => ({ text: remote }), write: async t => { assert.deepEqual(read(), initial); sent = JSON.parse(t); } };
  await assert.rejects(syncOnce({ store, P, uid: 'test' }), /已上傳到雲端.*這台無法儲存.*沒有同步完成/);
  assert.equal(sent.data.cap, 120); assert.equal(sent.data.tx.length, 1);
  assert.deepEqual(read(), initial); assert.deepEqual(heard, []);
});

test('雲端畫面收到本機失敗時不更新成功時間，清出空間重試才通知畫面', async () => {
  reset(); blocked = k => k === 'dd.rules';
  const events = [];
  globalThis.dispatchEvent = e => events.push(e.type);
  const head = { get: async () => ({ exists: true, data: () => ({ g: '1', d: remote }) }) };
  const db = { collection: () => ({ doc: () => head }) };
  globalThis.claude = { use: async k => k === 'db' ? db : { id: async () => 'test' } };
  const idle = new Promise(resolve => watch(s => { if (!s.busy && (s.err || s.at)) resolve(); }));
  await start(); await idle;
  assert.match(S.err, /沒有同步完成/); assert.equal(S.at, 0);
  assert.deepEqual(read(), before); assert.deepEqual(events, []);
  blocked = null; await run();
  assert.equal(S.err, ''); assert.ok(S.at > 0); assert.deepEqual(events, ['dd:synced']);
  assert.equal(read().sync.uid, 'test'); assert.equal(read().cap, 999); assert.deepEqual(heard, []);
});
