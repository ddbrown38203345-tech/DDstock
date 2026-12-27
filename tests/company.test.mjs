// 公司科普：分量、賣 100 元賺多少、優缺點、同行排名。數字要對、缺資料不能亂寫
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { ETFS, KINDS, LONG, crew, hundred, paid, place, rankIn, rivals, sides, years } from '../web/core/company.js'; import { CYC } from '../web/core/co.js'; import { GROUPS } from '../web/core/etf.js';

const J = f => JSON.parse(readFileSync(new URL('../web/know/' + f, import.meta.url), 'utf8')), mk = (id, cap, o = {}) => ({ id, name: '甲' + id, ind: '半導體業', mk: '上市', th: 'a b', cap, gm: 20, rc: 0, pe: 15, roe: 10, debt: 45, amt: 5, vol: 35, epsTTM: 3, ...o });
test('在市場裡的分量：同一個市場才一起算，ETF 不算，加起來是 100%', () => {
  const R = [mk('1', 700), mk('2', 200), mk('3', 100), mk('4', 9000, { ind: 'ETF' }), mk('5', 500, { mk: '上櫃' }), mk('6', null)], p = place(R[0], R, 20000);
  assert.deepEqual([p.rank, p.of, p.w, p.word, p.pts], [1, 3, 70, '大型權值股', 140]); assert.ok(Math.abs(['1', '2', '3'].reduce((s, id) => s + place(R.find(r => r.id === id), R).w, 0) - 100) < 1e-9);
  const o = place(R[4], R, 20000); assert.deepEqual([o.rank, o.of, o.w, o.pts, o.word], [1, 1, 100, null, '上櫃的大公司']); assert.equal(place(R[3], R, 1), null); assert.equal(place(R[5], R, 1), null); assert.equal(place(undefined, R), null);
  const many = Array.from({ length: 200 }, (_, i) => mk('x' + i, 1000 - i)); assert.deepEqual([0, 9, 10, 49, 50, 149, 150].map(i => place(many[i], many).word), ['大型權值股', '大型權值股', '權值股', '權值股', '中型股', '中型股', '小型股']);
});
test('每賣 100 元：最近四季要連續才加總，不連續就用官方比率，都沒有就不寫', () => {
  const q = (k, r) => [k, r, r * 0.4, r * 0.1, r * 0.08, 1], fin = [q(20244, 999), q(20251, 100), q(20252, 100), q(20253, 100), q(20254, 100)], h = hundred(fin, null);
  assert.deepEqual([h.cost, h.fee, h.op, h.net].map(Math.round), [60, 30, 10, 8]); assert.equal(h.when, '2025 年第 1 季到 2025 年第 4 季'); assert.ok(Math.abs(h.cost + h.fee + h.op - 100) < 1e-9);
  assert.ok(hundred([q(20243, 1), q(20244, 1), q(20251, 1), q(20252, 1)]), '跨年也算連續'); const f = { gm: 50, om: 20, nm: 25, ratioPeriod: '2025-Q4' }; assert.deepEqual(hundred([q(20241, 1), q(20244, 1), q(20251, 1), q(20252, 1)], f).when, '2025-Q4'); assert.equal(hundred(fin.slice(-3), null), null); assert.equal(hundred([], { gm: 0, om: 20, nm: 25 }), null, '金融業沒有毛利'); assert.equal(hundred([q(20251, 0), q(20252, 0), q(20253, 0), q(20254, 0)], null), null);
});
test('每年獲利只收四季都齊的；連續發股利從最近一年往回數', () => {
  const fin = [[20234, 0, 0, 0, 0, 9], ...[1, 2, 3, 4].map(k => [20240 + k, 0, 0, 0, 0, 1]), ...[1, 2, 3, 4].map(k => [20250 + k, 0, 0, 0, 0, -1])], y = years(fin); assert.deepEqual(y.rows, [['2024', 4], ['2025', -4]]); assert.equal(y.win, 1); assert.equal(y.up, -8);
  const D = L => L.map(y => [`${y}-07-01`, 1, 0]); assert.equal(paid(D([2022, 2023, 2024, 2025]), '2026-03-01'), 4, '今年還沒發，從去年數'); assert.equal(paid(D([2022, 2024, 2025, 2026]), '2026-12-01'), 3); assert.equal(paid([['2025-07-01', 0, 0]], '2026-12-01'), 0); assert.equal(paid(null, '2026-12-01'), 0);
});
test('優缺點：每條都有數字；和同行比要至少五家；金融業不看負債和毛利；沒有資料就不寫', () => {
  const R = [mk('1', 10, { gm: 40, roe: 20, rc: 30, debt: 20, pe: 40 }), ...[2, 3, 4, 5, 6].map(i => mk(String(i), i))], C = crew(R[0], R, { a: '甲群' }); assert.equal(C.name, '甲群'); assert.equal(C.rows.length, 6);
  const S = sides(R[0], { crew: C, place: place(R[0], R, 1), paid: 6, div: true }), t = L => L.map(x => x[0]).join('｜'); assert.match(t(S.good), /市值排第 1.*毛利率 40%.*一年賺回 20%.*多 30%.*第 1／6.*負債只占資產 20%.*連續 6 年/); assert.match(t(S.bad), /本益比 40/); assert.ok([...S.good, ...S.bad].every(x => /\d/.test(x[0]) && x[1].length > 8));
  const few = sides(R[0], { crew: { rows: R.slice(0, 4) }, paid: 3 }); assert.doesNotMatch(t(few.good) + t(few.bad), /毛利率|本益比/); const bank = sides(mk('9', 1, { ind: '金融保險業', debt: 93, gm: 1 }), { crew: { rows: R } }); assert.doesNotMatch(t(bank.bad), /負債|毛利/);
  assert.deepEqual(sides({ id: '0' }, { crew: { rows: [] } }), { good: [], bad: [] }); assert.match(t(sides(mk('8', 1, { epsTTM: -2, roe: -9 }), { crew: { rows: R } }).bad), /每股虧 2 元/); assert.doesNotMatch(t(sides(mk('8', 1, { epsTTM: -2, roe: -9 }), { crew: { rows: R } }).bad), /一年只賺/);
});
test('同行：先用整理過的，不足再補；含自己、照市值排、不重複', () => {
  const R = [mk('1', 5), mk('2', 9), mk('3', 7, { th: 'z' }), mk('4', 8), mk('5', 99, { ind: 'ETF' })]; assert.deepEqual(rivals(R[0], R, ['3', '3', '1', '404'], 2).map(x => x.id), ['2', '3', '1']); assert.deepEqual(rivals(R[2], R, [], 5).map(x => x.id), ['3']); assert.deepEqual(rivals(null, R), []);
  assert.deepEqual(rankIn({ pe: 10 }, [9, 10, 10, 20, 30, null].map(pe => ({ pe })), 'pe', -1), { rank: 2, of: 5, mid: 10 }); assert.equal(rankIn({ pe: null }, [], 'pe'), null);
});
test('知識內容：每個題材都有說明，每種 ETF 和景氣類型都有，格式一致', () => {
  const T = J('tags.json').rows, W = J('trade.json').rows, D = J('deep.json').rows; assert.deepEqual(Object.keys(W).sort(), T.map(x => x.n).sort()); for (const [k, w] of Object.entries(W)) for (const f of ['h', 'k', 'r', 'l']) assert.ok(w[f]?.length >= 8 && /。$/.test(w[f]), `${k} ${f}`);
  for (const [k, d] of Object.entries(D)) { assert.match(k, /^(\d{4,6}[A-Z]?|[A-Z]{1,5})$/); assert.ok(d.g.length && d.b.length && d.s.length > 12 && d.v && d.l, k); } for (const k of Object.keys(GROUPS)) assert.ok(ETFS[k]?.[0].length && ETFS[k][1].length && ETFS[k][2], k); for (const k of Object.keys(CYC)) assert.equal(LONG[k].length, 2, k); for (const [k, v] of Object.entries(KINDS)) assert.ok(v.length === 4 && v[3].length === 3, k);
});
