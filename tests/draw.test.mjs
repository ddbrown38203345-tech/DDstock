// 專業看圖：畫線工具、復原、分價量、指標總覽和明天的門檻價
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { EMOJI, GROUPS, INKS, MOST, QUICK, STROKE, TEXT, TOOLS, ahead, goal, goalShort, history, listed, next, odds, oddsShort, pointsOf, profile, shift, style, thin, tidy, turn, withPoints } from '../web/core/ink.js';
import { geo, grip, hit, regress, valueArea, vwapFrom, waveRules } from '../web/core/draw.js';
import { readBackup } from '../web/core/backup.js'; import { PANEL } from '../web/core/panels.js';
import { RULES, RULE, edge, prep } from '../web/core/strategy.js'; import { rng, walk, weekdaysBack } from '../lib/demo.mjs';

const ICON = Object.fromEntries([...readFileSync(new URL('../web/kui.js', import.meta.url), 'utf8').matchAll(/\b(\w+): 'M/g)].map(m => [m[1], 1])), near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} ≠ ${b}`), P = (d, p) => ({ d, p }), A = P('2026-12-01', 100), B = P('2026-12-10', 90), E = P('2026-12-10', 120);
const back = ink => readBackup(JSON.stringify({ app: 'ddstock', v: 1, data: { 'ink.2330': ink } })).data['ink.2330'];

test('每一種畫線存進備份再還原，一個欄位都不少；舊的三種照樣能用', () => {
  const l = [{ id: 'a1', t: 'h', a: A }, { id: 'a2', t: 'l', a: A, b: B }, { id: 'a3', t: 'f', a: A, b: B }, { id: 'a4', t: 'c', a: A, b: B, e: E, k: 'b', w: 3 }, { id: 'a5', t: 'b', a: A, b: B, s: 1 }, { id: 'a6', t: 'p', a: A, b: B, e: E, z: 1 }, { id: 'a7', t: 'm', a: A, x: '跌破就賣', k: 'o' }];
  assert.deepEqual(back(l), l);
  // 每一種工具都要存得起來：點數剛好、名稱、圖示和分組都有
  const day = i => `2026-11-${String(i + 1).padStart(2, '0')}`; for (const [t, x] of Object.entries(TOOLS)) {
    assert.ok(ICON[t], `${t} 沒有圖示`); assert.ok(x.name && x.hint && (x.g === 'tool' || GROUPS.some(g => g[0] === x.g)), t); if (QUICK.includes(t)) { assert.equal(tidy({ id: 'q', t, a: A, b: B }), null, `${t} 不存`); continue; }
    const n = ['p', 'ps'].includes(t) ? 3 : x.many || x.free ? 7 : x.points, L = Array.from({ length: n }, (_, i) => P(day(i), 100 + i)), s = { ...withPoints({ id: 'z' + t, t, ...(['m', 'co'].includes(t) ? { x: '說明' } : t === 'em' ? { x: EMOJI[3] } : {}) }, L), k: 'b' }; assert.deepEqual(back([s]), [s], t); assert.equal(pointsOf(s).length, n); assert.equal(Boolean(s.q), listed(t));
    if (n > 1 && !x.many && !x.free) assert.deepEqual(back([withPoints({ id: 'y', t, x: '字' }, L.slice(0, n - 1))]), [], `${t} 少一點就不要`); for (let i = 1; i < x.points && !x.free; i++) assert.ok(next(t, i), `${t} 第 ${i} 點要有提示`);
  }
});
test('備份檔裡看不懂的畫線、樣式和超長的文字：不要或改回預設，不會帶進畫面', () => {
  assert.deepEqual(back([{ id: 'x', t: 'c', a: A, b: B }, { id: 'x', t: 'zz', a: A }, { id: 'x', t: 'constructor', a: A }, { id: 'x', t: 'm', a: A, x: '  ' }, { id: 'x', t: 'l', a: A, b: { d: '壞的', p: 1 } }, null]), []);
  const [s] = back([{ id: '<b>1', t: 'm', a: A, x: '長'.repeat(99), k: '__proto__', w: 9, i: 'yes', o: 5, s: 'x', z: 'yes', evil: 1 }]); assert.deepEqual(s, { id: 'b1', t: 'm', a: A, x: '長'.repeat(TEXT) }); assert.deepEqual(style({ k: 'y', w: 2, s: 0, z: 0 }), {}, '預設值不用存');
  assert.equal(MOST, 60); assert.equal(back([{ id: 'x', t: 'em', a: A, x: '<img>' }])[0].x, EMOJI[0], '表情只能是清單裡的');
  const long = back([{ id: 'x', t: 'br', q: Array.from({ length: 200 }, (_, i) => ({ d: '2026-11-02', p: 100 + i, o: i ? 9 : 0.254, bad: 1 })) }])[0]; assert.equal(long.q.length, STROKE); assert.deepEqual(long.q.slice(0, 2), [{ d: '2026-11-02', p: 100, o: 0.25 }, { d: '2026-11-02', p: 101 }]);
});
test('風險框：目標先抓停損距離的兩倍，賺賠比照目標算', () => { assert.equal(goal(100, 92), 116); const o = odds(100, 92, 116); near(o.risk, -8); near(o.gain, 16); near(o.rr, 2); assert.equal(odds(100, 100, 120).rr, 0, '停損等於買進價時不能除以零'); assert.equal(goalShort(100, 108), 84); const s = oddsShort(100, 108, 84); near(s.risk, -8); near(s.gain, 16); near(s.rr, 2); assert.ok(goalShort(100, 160) > 0, '目標價不能變成負的'); });
test('通道：第三點決定另一邊離多遠，兩邊永遠平行；按 Shift 轉到最近的 15 度', () => {
  const [p, q] = shift({ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 5, y: 25 }); assert.deepEqual([p, q], [{ x: 0, y: 20 }, { x: 10, y: 30 }]); assert.deepEqual(shift({ x: 3, y: 0 }, { x: 3, y: 9 }, { x: 3, y: 4 })[0], { x: 3, y: 4 });
  const t = turn({ x: 0, y: 0 }, { x: 100, y: 4 }); near(t.y, 0); near(t.x, Math.hypot(100, 4)); const u = turn({ x: 0, y: 0 }, { x: 10, y: 11 }); near(u.x, u.y);
});
test('點得到每一種圖形，也只有選到的端點才能拖', () => {
  const b = { id: 'b', t: 'b', a: { x: 10, y: 10 }, b: { x: 60, y: 60 } }, c = { id: 'c', t: 'c', a: { x: 0, y: 100 }, b: { x: 50, y: 100 }, e: { x: 20, y: 140 } }, p = { id: 'p', t: 'p', a: { x: 200, y: 50 }, b: { x: 200, y: 80 }, e: { x: 200, y: 10 } }, m = { id: 'm', t: 'm', a: { x: 300, y: 50 }, x: '跌破就賣' }, S = [b, c, p, m];
  assert.equal(hit(S, { x: 12, y: 30 }, 400), 'b'); assert.equal(hit(S, { x: 35, y: 35 }, 400), null, '點方框裡面不算，才不會擋住看圖'); assert.equal(hit(S, { x: 390, y: 141 }, 400), 'c', '通道的另一邊往右延伸也點得到'); assert.equal(hit(S, { x: 270, y: 79 }, 400), 'p'); assert.equal(hit(S, { x: 340, y: 45 }, 400), 'm');
  assert.equal(grip(p, { x: 203, y: 82 }), 1); assert.equal(grip(p, { x: 240, y: 65 }), -1); assert.equal(grip(m, { x: 300, y: 50 }), -1, '文字整塊拖，沒有端點');
});
const day2 = weekdaysBack('2026-12-24', 120), wave = walk(rng(5), day2, 100, 0.015), env = { W: 600, H: 300, x: i => 5 * i, y: p => 300 - p, bars: wave, num: v => v.toFixed(1), brief: v => String(Math.round(v)), idx: d => day2.indexOf(d), price: q => q.p };
const put = (t, L, o = {}) => { const src = withPoints({ id: t, t, x: '字', ...o }, L), v = { ...withPoints(src, L.map(q => ({ x: env.x(env.idx(q.d)), y: env.y(q.p) }))), src }; return { ...v, g: geo(v, env) }; };
test('每一種工具，從第一點到最後一點都畫得出來，而且點得到自己', () => {
  for (const [t, x] of Object.entries(TOOLS)) { const n = ['p', 'ps'].includes(t) ? 3 : x.free || x.many ? 6 : x.points, price = t === 'p' ? [100, 90, 120] : t === 'ps' ? [100, 110, 80] : [100, 140, 115, 160, 120, 150, 110], L = Array.from({ length: n }, (_, i) => P(day2[20 + i * 12], price[i])); for (let i = 1; i <= n; i++) for (const z of put(t, L.slice(0, i)).g) { assert.ok(['l', 'p', 'e', 't'].includes(z.k), t); const bad = JSON.stringify(z, (k, v) => typeof v === 'number' && !Number.isFinite(v) ? '壞' : v).includes('壞'); assert.ok(!bad, `${t} 第 ${i} 點算出不是數字的座標`); }
    if (t === 'r' || t === 'zm') continue; const s = put(t, L), a = pointsOf(s)[0], near2 = { mu: [0, 10], md: [0, -10], pt: [10, 0], el: [0, (pointsOf(s)[1]?.y - a.y) / 2], aw: null, vp: [0, 5], rg: null, ft: [0, 0] }[t]; if (near2 === null) { assert.ok(s.g.some(z => !z.ghost && z.k !== 't'), t); continue; } const [dx, dy] = near2 || [0, 0]; assert.equal(hit([s], { x: a.x + dx, y: a.y + dy }, 600, 9, env), t, `${t} 點不到`); }
});
test('回歸通道、定錨均價、分價量的七成、五浪規則', () => {
  const line = Array.from({ length: 20 }, (_, i) => ['d', 0, 0, 0, 10 + i * 2, 1]), R = regress(line, 0, 19); near(R.from, 10); near(R.to, 48); near(R.dev, 0); near(R.r, 1); assert.equal(regress(line, 3, 4), null, '兩根不算');
  const V = vwapFrom([['a', 1, 12, 8, 10, 100], ['b', 1, 22, 18, 20, 300]], 0); near(V[0].m, 10); near(V[1].m, 17.5); near(V[1].sd, Math.sqrt((100 * 100 + 400 * 300) / 400 - 17.5 ** 2)); assert.equal(vwapFrom([['a', 1, 1, 1, 1, 0]], 0)[0], null);
  assert.deepEqual(valueArea([1, 2, 10, 5, 1].map(v => ({ v }))), { poc: 2, a: 2, b: 3 }); assert.equal(valueArea([{ v: 0 }]), null);
  assert.deepEqual(waveRules([100, 120, 110, 150, 130, 160]), []); assert.deepEqual(waveRules([100, 120, 95, 110, 105, 130]), ['第 2 浪跌破起點', '第 3 浪最短', '第 4 浪碰到第 1 浪']); assert.deepEqual(waveRules([160, 140, 150, 110, 130, 100]), [], '往下的五浪也適用');
});
test('筆刷：直線上多餘的點拿掉，轉彎的留著，再長也不超過上限', () => { assert.equal(thin(Array.from({ length: 50 }, (_, i) => ({ x: i, y: i }))).length, 2); assert.equal(thin([{ x: 0, y: 0 }, { x: 10, y: 20 }, { x: 20, y: 0 }]).length, 3); const z = Array.from({ length: 900 }, (_, i) => ({ x: i, y: i % 2 * 40 })); const t = thin(z); assert.ok(t.length <= STROKE && t[0] === z[0] && t.at(-1) === z.at(-1)); });
test('圖上能選的顏色都是樣式表有的變數', () => { const css = readFileSync(new URL('../web/styles.css', import.meta.url), 'utf8'); for (const [v] of Object.values(INKS)) assert.ok(css.includes(v + ':'), v); });
test('復原和重做：退回去再畫新的，就不能重做舊的；最多記 50 步', () => {
  const h = history([]); assert.equal(h.canUndo, false); h.set([1]); h.set([1, 2]); assert.deepEqual(h.undo(), [1]); assert.equal(h.canRedo, true); assert.deepEqual(h.redo(), [1, 2]); h.undo(); h.set([1, 3]); assert.equal(h.canRedo, false); assert.deepEqual(h.undo(), [1]); assert.deepEqual(h.undo(), []); assert.deepEqual(h.undo(), []);
  for (let i = 0; i < 80; i++) h.set([i]); let n = 0; while (h.canUndo) { h.undo(); n++; } assert.equal(n, 50);
});
test('分價量：每個價位加起來等於總量，跳空沒成交的價位是零', () => {
  const bars = Array.from({ length: 10 }, (_, i) => ['d', 0, i < 5 ? 12 : 32, i < 5 ? 10 : 30, 11, 100]), v = profile(bars, 22); near(v.reduce((s, x) => s + x.v, 0), 1000); near(v[0].v, 250); near(v[10].v, 0); near(v.at(-1).v, 250); assert.deepEqual(profile(bars.slice(0, 3)), []); assert.deepEqual(profile(bars.map(b => [...b.slice(0, 5), 0])), [], '指數沒有量，不畫');
});
test('右邊的空白日期：日線跳過週末，月底不會跳過二月', () => { assert.deepEqual(ahead('2026-12-24', 'D', 3), ['2026-12-25', '2026-12-28', '2026-12-29']); assert.deepEqual(ahead('2026-12-24', 'W', 2), ['2026-12-31', '2027-01-07']); assert.deepEqual(ahead('2026-12-31', 'M', 3), ['2027-01-31', '2027-02-28', '2027-03-31']); });

const days = weekdaysBack('2026-12-24', 700), many = Array.from({ length: 8 }, (_, k) => walk(rng(31 + k), days, 60, 0.02));
test('指標總覽：只有偏多、偏空和沒資料三種，資料不夠的那幾天留空', () => {
  for (const unit of ['D', 'W']) { const l = PANEL.sum.calc({ bars: many[0], unit, chip: {}, days: many[0].length }); assert.equal(l.length, 4, '沒有法人資料就不列'); for (const s of l) { assert.equal(s.v.length, many[0].length); assert.ok(s.v.every(v => [1, -1, null].includes(v)), s.name); } assert.equal(l[1].v[58], null); assert.notEqual(l[1].v[59], null); }
  assert.match(PANEL.sum.how, /不能當成五個人都同意/);
});
test('明天的門檻價：收在那裡就會出現訊號，差一點點就不會', () => {
  let n = 0; for (const b of many) for (const r of RULES) for (const side of ['sell', 'buy']) {
    const e = edge(b, r, side); if (!e || e.now) continue; n++; const c = b.at(-1)[4], vol = b.slice(-20).reduce((s, x) => s + x[5], 0) / 20, on = p => { const x = prep([...b.slice(-520), ['9999-12-31', c, Math.max(c, p), Math.min(c, p), p, vol]]); return !!(side === 'buy' ? r.in : r.out)(x, x.n - 1); };
    assert.ok(on(e.p), `${r.id} ${side} 到了要有訊號`); assert.ok(!on(e.p + (c - e.p) * 0.02), `${r.id} ${side} 還差一點不能有`); assert.ok(Math.abs(e.p / c - 1) <= 0.1 + 1e-9, '台股一天最多一成'); assert.equal(e.up, e.p > c);
  } assert.ok(n > 40, `只試到 ${n} 個`);
});
test('明天的門檻價：要看整根 K 棒的買進規則和資料不夠的股票，不猜', () => { assert.equal(edge(many[0].slice(0, 200), RULE.ma20, 'buy'), null); for (const r of RULES.filter(r => ['kd', 'bos', 'donch'].includes(r.id))) assert.equal(edge(many[0], r, 'buy'), null, r.id); });
