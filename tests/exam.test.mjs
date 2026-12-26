// 觀念測驗：出題順序、選項打亂、記對錯、哪一類比較弱
import test from 'node:test'; import assert from 'node:assert/strict';
import { pick, mix, mark, report, ROUND } from '../web/core/exam.js';

const Q = Array.from({ length: 30 }, (_, i) => ({ q: `題目 ${i}`, a: ['甲', '乙', '丙', '丁'], ok: i % 4, why: '說明', lv: 1 + i % 3, g: i < 15 ? '風控' : '籌碼' }));
test('沒做過的先出，再來是答錯的，已經會的排最後', () => { const s = { ok: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14], miss: [15, 16, 17, 18, 19, 20, 21] }, a = pick(Q, s).map(r => r.i); assert.equal(a.length, ROUND); assert.ok(a.slice(0, 8).every(i => i >= 22), String(a)); assert.ok(a.slice(8).every(i => i >= 15 && i <= 21)); });
test('可以只練一種難度、一類、或只練答錯的', () => { assert.ok(pick(Q, {}, { lv: 2 }).every(r => r.lv === 2)); assert.ok(pick(Q, {}, { g: '籌碼' }).every(r => r.g === '籌碼')); assert.deepEqual(pick(Q, { miss: [3, 7] }, { miss: true }).map(r => r.i).sort(), [3, 7]); });
test('選項打亂後，還是只有一個正確答案，而且是同一個', () => { for (const r of Q) { const m = mix(r); assert.deepEqual(m.map(x => x[0]).sort(), [...r.a].sort()); assert.deepEqual(m.filter(x => x[1]).map(x => x[0]), [r.a[r.ok]]); } });
test('同一題只記最近一次的結果', () => { let s = mark({}, 5, false); assert.deepEqual(s, { ok: [], miss: [5] }); s = mark(s, 5, true); assert.deepEqual(s, { ok: [5], miss: [] }); assert.deepEqual(mark(s, 5, true), { ok: [5], miss: [] }); });
test('做過 5 題以上、答對不到八成的那一類，才建議先補；題庫沒有的題號不算', () => { const r = report(Q, { ok: [0, 1, 2, 3, 15, 999], miss: [16, 17, 18, 19] }); assert.equal(r.weak, '籌碼'); assert.deepEqual([r.n, r.done, r.ok, r.miss], [30, 9, 5, 4]); assert.equal(report(Q, { ok: [0], miss: [1] }).weak, null); });
