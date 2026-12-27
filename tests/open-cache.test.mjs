import test from 'node:test';
import assert from 'node:assert/strict';
import { openCache, realDay } from '../lib/open-cache.mjs';

const now = Date.parse('2026-12-25T01:00:00Z'), old = { asOf: '2026-12-22', rows: { a: 0, b: 12, c: 1 } };
function setup(start, flags = {}) {
  const mem = new Map(start ? [['open/etf-size', start]] : []), warnings = [], status = [];
  const use = openCache({ read: async key => mem.get(key), write: async (k, v) => mem.set(k, v), status, warnings, now, ...flags });
  return { use, warnings, status, mem };
}
test('成功才寫入，期限內不再次請求。離線與新聞更新絕不補抓', async () => {
  let calls = 0;
  const fetch = async () => { calls++; return old; };
  const { use, status, warnings } = setup();
  assert.equal(await use('etf-size', 24, fetch), old);
  assert.equal(await use('etf-size', 24, fetch), old);
  assert.deepEqual(status.map(s => s.state), ['fresh', 'stored']);
  assert.equal(calls, 1); assert.deepEqual(warnings, []);
  const cold = setup(null, { offline: true }), warm = setup({ at: 0, data: old }, { offline: true });
  assert.equal(await cold.use('etf-size', 24, fetch), null);
  assert.equal(await warm.use('etf-size', 24, fetch), old);
  assert.equal(calls, 1);
});
test('上游拒絕、檔案空白、日期回退、日期不存在、未來日期或規模表大幅缺列都保留上次成功的資料', async () => {
  for (const value of [null, '<html>', { asOf: '2026-12-24', rows: {} }, { ...old, asOf: '2026-02-30' }, { ...old, asOf: '2026-12-18' }, { ...old, asOf: '2027-01-01' }, { ...old, rows: { a: 1 } }]) {
    const initial = { at: now - 86400e3, data: old }, { use, mem, warnings, status } = setup(initial);
    const kept = await use('etf-size', 12, async prev => { assert.equal(prev, old); if (!value) throw new Error('拒絕'); return value; });
    assert.equal(kept, old); assert.equal(mem.get('open/etf-size'), initial);
    assert.equal(status[0].state, 'stale'); assert.equal(status[0].asOf, old.asOf); assert.equal(warnings.length, 1);
  }
});
test('上次成功值與失敗的來源各自獨立，預告當沖名單可有未來適用日', async () => {
  const { use, status, warnings } = setup(), next = { ...old, asOf: '2026-12-28' };
  assert.equal(await use('chips-day-tw', 6, async () => next), next);
  assert.equal(await use('chips-foreign', 6, async () => next), null);
  assert.deepEqual(status.map(s => s.state), ['fresh', 'empty']); assert.equal(warnings[0].stale, null);
  assert.equal(realDay('2024-02-29'), true);
  assert.equal(realDay('2025-02-29'), false);
});
test('來源檢查沒通過的快取不算可用，即使尚未過期也要重抓，離線則只標成空白', async () => {
  const initial = { at: now, data: { ...old, rows: { a: 0, b: -1, c: 1 } } };
  for (const check of [t => t.rows.b >= 0, t => { if (t.rows.b < 0) throw new Error('欄位錯誤'); return true; }]) {
    const offline = setup(initial, { offline: true }), live = setup(initial);
    const calls = [], load = async previous => { calls.push(previous); return old; };
    assert.equal(await offline.use('etf-size', 24, load, check), null);
    assert.deepEqual(offline.status, [{ id: 'etf-size', state: 'empty', asOf: null, checked: null }]);
    assert.equal(offline.mem.get('open/etf-size'), initial); assert.deepEqual(calls, []);
    assert.equal(await live.use('etf-size', 24, load, check), old);
    assert.equal(await live.use('etf-size', 24, load, check), old);
    assert.deepEqual(calls, [null]); assert.deepEqual(live.status.map(s => s.state), ['fresh', 'stored']);
    assert.deepEqual(live.mem.get('open/etf-size'), { at: now, data: old });
  }
});
test('新資料沒通過來源檢查或檢查出錯，保留通過檢查的前值和時間，兩次都無效就不回傳', async () => {
  const bad = { ...old, rows: { a: -1, b: 12, c: 1 } };
  for (const check of [t => t.rows.a >= 0, async t => { if (t.rows.a < 0) throw new Error('欄位錯誤'); return true; }]) {
    for (const previous of [old, bad]) {
      const initial = { at: now - 86400e3, data: previous }, { use, mem, warnings, status } = setup(initial);
      const good = previous === old, checked = good ? new Date(initial.at).toISOString() : null;
      assert.equal(await use('etf-size', 12, async () => bad, check), good ? old : null);
      assert.equal(mem.get('open/etf-size'), initial); assert.equal(warnings.length, 1);
      assert.equal(warnings[0].stale, checked); assert.equal(status[0].checked, checked);
      assert.equal(status[0].state, good ? 'stale' : 'empty');
    }
  }
});

test('逐表用完成時間核對資料日與六小時期限，跨台北午夜後不會沿用起始時間', async () => {
  let t = Date.parse('2026-12-24T15:59:59Z');
  const { use, mem, status } = setup(null, { now: () => t }), times = [];
  const data = { ...old, asOf: '2026-12-25' };
  const check = (_, at) => { times.push(at); return true; };
  const first = await use('chips-foreign', 6, async () => { t += 2000; return data; }, check);
  const done = t;
  assert.equal(first, data);
  assert.equal(mem.get('open/chips-foreign').at, done);
  await use('chips-short', 6, async () => { t += 5000; return data; });
  assert.deepEqual(status.map(s => s.checked), ['2026-12-24T16:00:01.000Z', '2026-12-24T16:00:06.000Z']);
  let calls = 0;
  const fail = async () => { calls++; throw new Error('中斷'); };
  t = done + 6 * 3600e3 - 1;
  assert.equal(await use('chips-foreign', 6, fail, check), data);
  assert.equal(calls, 0);
  t++;
  assert.equal(await use('chips-foreign', 6, fail, check), data);
  assert.equal(calls, 1);
  assert.deepEqual(times, [done, done, done]);
  assert.deepEqual(status.slice(2).map(s => [s.state, s.checked]), [['stored', status[0].checked], ['stale', status[0].checked]]);
});

test('不採用取得時尚未發生的統計。時間為零的舊表不冒用 1970 年', async () => {
  const broken = { at: Date.parse('2026-12-21T15:59:59Z'), data: old };
  const offline = setup(broken, { offline: true }), live = setup(broken);
  assert.equal(await offline.use('etf-size', 24, null), null);
  assert.equal(await live.use('etf-size', 24, async prev => { assert.equal(prev, null); return old; }), old);
  assert.equal(live.status[0].state, 'fresh');
  const legacy = setup({ at: 0, data: old }, { offline: true });
  assert.equal(await legacy.use('etf-size', 24, null), old);
  assert.deepEqual(legacy.status[0], { id: 'etf-size', state: 'stored', asOf: old.asOf, checked: null, legacyAt: 0 });
  const fallback = setup({ at: 0, data: old });
  assert.equal(await fallback.use('etf-size', 24, async () => null), old);
  assert.deepEqual(fallback.status[0], { ...legacy.status[0], state: 'stale' });
  assert.equal(fallback.warnings[0].stale, '先前資料（無取得時間）');
  const zero = setup(null, { now: 0 });
  assert.equal(await zero.use('etf-size', 24, async () => ({ ...old, asOf: '1970-01-01' })), null);
  assert.equal(zero.mem.size, 0);
});
