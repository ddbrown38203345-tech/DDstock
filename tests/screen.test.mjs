// 自訂選股：條件判斷、內建組合、存檔格式
import test from 'node:test';
import assert from 'node:assert/strict';
import { F, FIELDS, SETS, hit, run, say, make, widen, cleanConds } from '../web/core/screen.js';
import { readBackup, makeBackup } from '../web/core/backup.js';
import { RULES } from '../web/core/strategy.js';

const R = [{ id: '1', ts: 3, d20: 1, pe: 10, debt: 80, ind: '金融保險業' }, { id: '2', ts: 2, d20: 1, pe: null, debt: 80, ind: '半導體業' }, { id: '3', ts: 5, d20: -1, pe: 30, debt: 20, ind: '半導體業' }];
test('連續 3 日投信買超＋站上月線：逐條篩選並記下剩幾檔', () => { const r = run(R, [{ f: 'ts', op: '>=', v: 3 }, { f: 'd20', op: '>=', v: 0 }]); assert.deepEqual(r.rows.map(x => x.id), ['1']); assert.deepEqual(r.left, [2, 1]); });
test('沒有資料算不符合；金融業不看負債比；介於含兩端', () => { assert.equal(hit(R[1], { f: 'pe', op: '<=', v: 99 }), false); assert.equal(hit(R[0], { f: 'debt', op: '<=', v: 50 }), true); assert.equal(hit(R[1], { f: 'debt', op: '<=', v: 50 }), false); assert.equal(hit(R[0], { f: 'ts', op: 'in', v: 1, w: 3 }), true); assert.equal(hit(R[2], { f: 'ts', op: 'in', v: 1, w: 3 }), false); });
test('是非題由總表算出來', () => { const g = widen({ ind: '半導體業', pe: 15, epsTTM: 5, op: 10, pt: 11, ni: 9, rev: 20, rc: 12, w: '', th: 'icd' }); assert.deepEqual([g.pass, g.healthy, g.clean, g.nocyc], [1, 1, 1, 1]); const b = widen({ ind: '半導體業', pe: 40, epsTTM: 5, op: 10, pt: 11, ni: 9, rev: 20, rc: 12, w: 'punish', th: 'mem' }); assert.deepEqual([b.pass, b.healthy, b.clean, b.nocyc], [0, 1, 0, 0]); });
test('每個欄位都有說明與預設值，內建組合只用認得的欄位', () => { for (const [, l] of Object.entries(FIELDS)) for (const x of l) { assert.ok(x[1] && x[3], x[0]); const c = make(x[0]); assert.deepEqual(cleanConds([c]), [c], x[0]); assert.ok(say(c)); } for (const s of SETS) { assert.deepEqual(cleanConds(s[2]), s[2], s[0]); assert.ok(F[s[3]], s[0]); } });
test('條件的白話說法', () => { assert.equal(say({ f: 'd20', op: '>=', v: 0 }), '站上月線'); assert.equal(say({ f: 'd60', op: '<=', v: 0 }), '跌破季線'); assert.equal(say({ f: 'ts', op: '>=', v: 3 }), '投信連續買超 3天 以上'); assert.equal(say({ f: 'pass' }), '通過兩大條件'); });
test('壞掉或惡意的條件會被丟掉，不會進到畫面', () => { assert.deepEqual(cleanConds([{ f: '__proto__', op: '>=', v: 1 }, { f: 'pe', op: 'eval', v: 1 }, { f: 'pe', op: '<=', v: 'x' }, { f: 'pe', op: 'in', v: 1 }, null, 5, { f: 'pe', op: '<=', v: '20', z: '<b>' }]), [{ f: 'pe', op: '<=', v: 20 }]); assert.deepEqual(cleanConds('x'), []); });
test('備份與還原：交易、計畫、筆記、規則、選股都收得回來，怪東西進不來', () => {
  const d = { tx: [{ i: 'abcd01', t: 'buy', id: '2330', d: '2026-01-02', q: 1000, p: 100, fee: 20, tax: 0, n: '期初', u: 5 }, { i: 'x', t: 'buy' }, { i: 'abcd02', t: 'hack', id: '2330', d: '2026-01-02', q: 1, p: 1 }], memo: { 2330: { stop: 90, target: null, s: '', why: '第一行\n第二行', u: 1 }, '<img>': {} }, notes: [{ i: 'abcd03', k: 'plan', t: '波段', b: '買\n賣', d: '2026-01-02', id: '', u: 2 }], rules: { one: 15, group: 999 }, fee: { off: 0.6, min: 1, rate: 0.1425 }, scr: [{ i: 'abcd04', n: '投信', c: [{ f: 'ts', op: '>=', v: 3 }], s: 'tp', r: -1, th: 'mkt', d: '2026-01-02', u: 3 }], skip: ['2330|2026-03-17', '<x>'] };
  const r = readBackup(JSON.stringify(makeBackup(Object.keys(d), k => d[k]))).data; assert.equal(r.tx.length, 1); assert.deepEqual(r.tx[0], d.tx[0]); assert.deepEqual(Object.keys(r.memo), ['2330']); assert.equal(r.memo[2330].why, '第一行\n第二行'); assert.deepEqual(r.notes, d.notes); assert.deepEqual(r.rules, { one: 15 }); assert.deepEqual(r.fee, { off: 0.6, min: 1, rate: 0.1425 }); assert.deepEqual(r.scr, d.scr); assert.deepEqual(r.skip, ['2330|2026-03-17']);
});
test('內建組合都不會選到沒人交易的股票', () => { for (const [id, , conds] of SETS) assert.ok(conds.some(c => c.f === 'amt' && c.op === '>=' && c.v >= 0.5) || conds.some(c => c.f === 'cap' && c.op === '>=' && c.v >= 1000), id); });
test('策略訊號可以當選股條件：每一種策略都有，總表的代號展開成是或不是', () => {
  const l = FIELDS.策略訊號, g = widen({ ind: '半導體業', sg: 'kd brk60', w: '', th: '' }), z = widen({ ind: '半導體業', w: '', th: '' }); assert.equal(l.length, RULES.length); assert.deepEqual(l.map(x => x[0]), RULES.map(r => 'g_' + r.id)); assert.deepEqual([g.g_kd, g.g_brk60, g.g_rsi, z.g_kd], [1, 1, 0, 0]);
  assert.deepEqual(run([{ id: 'a', ...g }, { id: 'b', ...z }], [make('g_kd')]).rows.map(r => r.id), ['a']); assert.match(say(make('g_kd')), /KD/); assert.deepEqual(cleanConds([make('g_kd'), { f: 'g_nope', op: '=', v: 1 }]).length, 1);
});

test('備份與還原：選股的產業範圍、推播開關、看圖成績都在；亂填的範圍退回全市場', () => {
  const d = { scr: [{ i: 'aaaaaaaa1', n: '半導體', c: [{ f: 'pass' }], th: 'i:半導體業', u: 1 }, { i: 'aaaaaaaa2', n: '怪', c: [], th: 'i:<b>', u: 1 }, { i: 'aaaaaaaa3', n: '族群', c: [], th: 'foundry', u: 1 }], push: 5, quiz: { n: 2 } }, r = readBackup(JSON.stringify({ app: 'ddstock', v: 1, data: d })).data; assert.deepEqual(r.scr.map(s => s.th), ['i:半導體業', 'mkt', 'foundry']); assert.equal(r.push, 1); assert.equal(r.quiz.n, 2);
});
test('總表展開：燈號說「避開」的不算可以看，只有「可分批」才算可以買', () => { const w = act => widen({ id: '1101', act, w: '' }); assert.deepEqual(['buy', 'hold', 'watch', 'hot', 'avoid', undefined].map(a => [w(a).ok, w(a).go]), [[1, 1], [1, 0], [1, 0], [1, 0], [0, 0], [0, 0]]); });
