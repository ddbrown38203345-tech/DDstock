// 族群：名單正確、指數與 K 線算法、強弱分數、詳細檔的統計
import test from 'node:test';
import assert from 'node:assert/strict';
import { THEMES, GROUPS } from '../lib/universe.mjs';
import { composeThemes, collector } from '../lib/themes.mjs';
import { QUAD, settle, todo, themeSeries, themeBars, themeScore, themeBacktest } from '../web/core/themes.js';
const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} ≠ ${b}`);

test('族群名單：代號格式、不重複、說明齊全、連動的族群都存在', () => {
  const ids = THEMES.map(t => t.id), g = GROUPS.map(x => x[0]); assert.equal(new Set(ids).size, ids.length); assert.ok(ids.length >= 60);
  for (const t of THEMES) {
    assert.match(t.id, /^[a-z0-9-]+$/, t.name); assert.ok(g.includes(t.group), `${t.name} 的大類`); assert.ok(t.note && t.up && t.dn && t.see, `${t.name} 的說明`); assert.ok(t.stocks.length >= 3, `${t.name} 成分股太少`); assert.equal(new Set(t.stocks.map(s => s.id)).size, t.stocks.length, `${t.name} 成分股重複`);
    for (const s of t.stocks) { assert.match(s.id, /^\d{4,6}[A-Z]?$/, t.name); assert.ok(s.desc, `${t.name} ${s.id} 沒有說明`); } for (const r of t.rel) assert.ok(ids.includes(r) && r !== t.id, `${t.name} 連動到 ${r}`);
  }
});
const stock = (id, close, amount = close.map(() => 1e8)) => ({ id, close, amount, open: close, high: close.map(c => c && c * 1.02), low: close.map(c => c && c * 0.98) });
test('族群指數：每檔權重相同，缺資料或跳動太大（分割、減資）的那天不算', () => {
  const s = themeSeries([stock('A', [100, 110, 110, 110]), stock('B', [50, 50, 25, 25]), stock('C', [null, 10, 10, 11])], 4); near(s.idx[1], 105); near(s.idx[2], 105); near(s.idx[3], 105 * (1 + 0.1 / 3)); assert.deepEqual(s.amt, [3e8, 3e8, 3e8, 3e8]);
});
test('族群 K 線的收盤和指數一致，高低包住開收', () => {
  const m = [stock('A', [100, 104, 99, 103]), stock('B', [20, 21, 21, 20])], b = themeBars(m, ['d0', 'd1', 'd2', 'd3']), s = themeSeries(m, 4); assert.deepEqual(b.map(x => x[0]), ['d1', 'd2', 'd3']); b.forEach((x, i) => { near(x[4], s.idx[i + 1]); assert.ok(x[2] >= Math.max(x[1], x[4]) && x[3] <= Math.min(x[1], x[4])); near(x[5], 2); });
});
const walk = (n, day) => { let v = 100; return Array.from({ length: n }, (_, i) => v *= 1 + day(i)); };
test('強弱分數：贏大盤又加速是領先，輸大盤是落後，資料不夠回傳 null', () => {
  const flat = walk(100, () => 0), amt = Array(100).fill(1), tot = Array(100).fill(50), T = f => ({ idx: walk(100, f), amt }); assert.equal(themeScore(T(() => 0.004), flat, tot, 99).quad, '領先'); assert.equal(themeScore(T(() => -0.004), flat, tot, 99).quad, '落後');
  assert.equal(themeScore(T(i => i > 94 ? -0.01 : 0.01), flat, tot, 99).quad, '降溫'); assert.equal(themeScore(T(i => i > 94 ? 0.01 : -0.01), flat, tot, 99).quad, '轉強'); assert.equal(themeScore(T(() => 0), flat, tot, 30), null); const x = themeScore(T(() => 0.02), flat, tot, 99); assert.ok(x.hot);
});
test('強度是贏過百分之幾的族群：最強的 100、最弱的 0，不會好幾個一起封頂；沒有分數的不排', () => {
  const L = settle([{ raw: 900, r20: 5, quad: '領先' }, null, { raw: 300, r20: 5, quad: '領先' }, { raw: -80, r20: -9, quad: '落後' }, { raw: 120, r20: -1, quad: '領先' }, { raw: 60, r20: 1, quad: '降溫' }]); assert.deepEqual(L.map(x => x && x.score), [100, null, 75, 0, 50, 25]); assert.equal(L[4].quad, '偏強', '近 20 天沒有漲的不叫領先');
});
test('輪動回測只用當時的資料：強者一直強時才會贏', () => {
  const n = 400, flat = walk(n, () => 0), tot = Array(n).fill(100), amt = Array(n).fill(1), t = Array.from({ length: 12 }, (_, k) => ({ idx: walk(n, () => (k - 6) / 4000), amt })), r = themeBacktest(t, flat, tot); assert.ok(r.ok && r.win === 1 && r.excess > 0); assert.equal(themeBacktest(t, flat.slice(0, 120), tot).ok, false);
});
test('詳細檔：中位數、營收合計年增、法人與寬度都算得對', () => {
  const t = THEMES.find(x => x.stocks.length >= 6 && x.id !== 'etf'), W = 900, dates = Array.from({ length: W }, (_, i) => new Date(Date.UTC(2023, 0, 1 + i)).toISOString().slice(0, 10)), wave = (i, k) => 0.0004 + Math.sin(i / 7 + k) * 0.012, al = {}, rows = {}, C = collector(W), idxW = walk(W, i => Math.sin(i / 9) * 0.008), totW = Array(W).fill(3e11);
  t.stocks.forEach((s, k) => { const c = walk(W, i => wave(i, k)); al[s.id] = stock(s.id, c, Array(W).fill((k + 1) * 1e8)); C.member(t.id); c.forEach((v, i) => { C.above(t.id, i, k % 2 === 0); C.inst(t.id, i, v, 1e6, -5e5, 0); }); rows[s.id] = { id: s.id, name: '股' + s.id, chg: k % 2 ? 1 : -1, amt: k + 1, pe: 10 + k, rev: 10, ry: 25, rc: 5, ok2: k === 0, f5: 2, t5: -1, f1: 1, t1: 0, f20: 3, t20: 0, cap: 100, epsTTM: k ? 5 : -1, w: k === 1 ? 'punish' : '' }; });
  const files = {}, out = composeThemes({ al, dates, idxW, totW, C, rows, us: [], drift: 0.0002, last: dates.at(-1) }, (k, v) => { files[k] = v; }), L = out.list.find(x => x.id === t.id), D = files[`s/T_${t.id}`], K = files[`k/T_${t.id}`], n = t.stocks.length;
  assert.equal(L.n, n); assert.equal(L.members[0].id, t.stocks.at(-1).id, '成分股照成交金額排'); near(L.pe, 10 + (n - 1) / 2, 0.051); assert.equal(L.pass, 1); near(D.revSum, 10 * n); near(D.revYoY, 25, 0.051); near(L.f5, 2 * n); near(L.t5, -n); assert.equal(D.loss, 1); assert.equal(D.warn, 1); assert.equal(D.cap, 100 * n); assert.equal(D.above, Math.round(Math.ceil(n / 2) / n * 100)); assert.equal(D.asOf, dates.at(-1)); assert.ok(D.fc.length >= 4);
  assert.ok(K.f.length === W && K.f.every(v => v > 0) && K.t.every(v => v < 0)); assert.ok(K.wt.every(v => v > 0 && v < 100)); assert.equal(K.theme, true); assert.ok(L.spark.length === 61 && L.spark[0] === 100);
});

test('領先只給強度前 10 名而且近 20 天有漲的，其餘贏大盤的叫偏強；大盤紅燈時一律先觀察', () => {
  const l = Array.from({ length: 14 }, (_, i) => ({ raw: 100 - i, quad: '領先', r20: i === 3 ? -1 : 5 })), s = settle([...l, { raw: 200, quad: '落後', r20: -9 }, null]); assert.equal(s.filter(x => x?.quad === '領先').length, 8); assert.equal(l[3].quad, '偏強'); assert.equal(l[9].quad, '偏強', '落後的族群也占名次'); assert.equal(s.at(-2).quad, '落後');
  for (const k of Object.keys(QUAD)) { assert.ok(QUAD[k].tip && QUAD[k].todo); assert.equal(todo(k, { level: 2 }), QUAD[k].todo); } for (const k of ['領先', '偏強', '轉強']) assert.match(todo(k, { level: 0 }), /不要新買進/); assert.equal(todo('落後', { level: 0 }), QUAD.落後.todo);
});
