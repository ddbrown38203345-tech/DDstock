// 自己修復：什麼時候再試、什麼時候補跑、什麼時候不要動
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { care, plan, wake } from '../scripts/care.mjs';
import { failText } from '../scripts/notify.mjs';

const now = Date.parse('2026-12-27T12:00:00Z'), run = (conclusion, hours, o = {}) => ({ id: 7, status: 'completed', conclusion, run_attempt: 1, updated_at: new Date(now - hours * 36e5).toISOString(), ...o });
test('失敗了再試，最多三遍；程式或密碼的問題不重試；正在跑的不打擾', () => {
  const ok = run('success', 5), P = (runs, steps) => plan({ runs, steps, now }).do; assert.equal(P([ok]), ''); assert.equal(P([run('failure', 0), ok], ['Run npm run verify']), 'rerun'); assert.equal(P([run('failure', 0, { run_attempt: 2 }), ok]), 'rerun'); assert.equal(P([run('failure', 0, { run_attempt: 3 }), ok]), '');
  assert.equal(P([run('failure', 0), ok], ['測試程式']), ''); assert.equal(P([run('failure', 0), ok], ['上鎖']), ''); assert.equal(P([{ ...ok, status: 'queued', conclusion: null }, run('failure', 1)]), ''); assert.equal(P([]), '');
});
test('超過 30 小時沒有成功就補跑，試過三遍的也一樣', () => { assert.equal(plan({ runs: [run('success', 31)], now }).do, 'start'); assert.equal(plan({ runs: [run('success', 29)], now }).do, ''); assert.equal(plan({ runs: [run('failure', 1, { run_attempt: 3 }), run('success', 40)], now }).do, 'start'); assert.equal(plan({ runs: [run('cancelled', 1)], now }).do, 'start'); });
test('自己停掉的流程不會被打開；真的做的時候才會動到 GitHub', async () => {
  const list = [{ id: 1, state: 'active', path: '.github/workflows/a.yml' }, { id: 2, state: 'disabled_manually', path: '.github/workflows/b.yml' }, { id: 3, state: 'disabled_inactivity', path: '.github/workflows/c.yml' }, { id: 4, state: 'active', path: 'dynamic/pages' }]; assert.deepEqual(wake(list), [1, 3]);
  const go = async dry => { const log = []; const p = await care({ repo: 'a/b', token: 't', dry, now, log() {}, get: async (u, o) => { const path = u.split('/a/b/')[1]; if (o.method !== 'GET') log.push(`${o.method} ${path}`); return { ok: true, status: o.method === 'GET' ? 200 : 204, json: async () => path.includes('/jobs') ? { jobs: [{ steps: [{ name: 'Run npm run verify', conclusion: 'failure' }] }] } : path.includes('update.yml') ? { workflow_runs: [run('failure', 0), run('success', 6)] } : { workflows: list } }; } }); return [p.do, log]; };
  assert.deepEqual(await go(true), ['rerun', []]); assert.deepEqual(await go(false), ['rerun', ['PUT actions/workflows/1/enable', 'PUT actions/workflows/3/enable', 'POST actions/runs/7/rerun-failed-jobs']]);
});
test('流程檔裡的步驟名稱對得上，不然會一直重試沒救的', () => { const u = readFileSync(new URL('../.github/workflows/update.yml', import.meta.url), 'utf8'); assert.match(u, /name: 測試程式\n\s+id: test\n\s+run: npm test/); assert.match(u, /name: 上鎖\n\s+id: pages/); assert.match(readFileSync(new URL('../.github/workflows/care.yml', import.meta.url), 'utf8'), /workflows: \[更新看盤資料\]/); });
test('失敗的通知：第一遍說會自己再試，第二遍不吵，第三遍或沒救的才請人看', () => { assert.match(failText(1, false), /自己再試/); assert.equal(failText(2, false), ''); assert.match(failText(3, false), /試了 3 遍/); assert.match(failText(1, true), /看原因/); assert.doesNotMatch(failText(1, true), /再試/); });
