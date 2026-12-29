import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeFill, makeMeter, official, plus, redo, toB, toK, VER } from '../lib/fill.mjs';
import { pack, scaleOf, unpack } from '../web/core/kbars.js';

const MIN = 6e4, HOUR = 36e5, days = (from, n) => Array.from({ length: n * 2 }, (_, i) => plus(from, i)).filter(d => ![0, 6].includes(new Date(d).getUTCDay())).slice(0, n);
const CAL = days('2026-01-05', 200), LAST = CAL.at(-1), TODAY = LAST;
// 假的資料來源：prices、ex、inst、fin 由測試給；calls 記下問過什麼
const source = (o = {}) => { const calls = [], ask = (k, f) => async (id, from) => { calls.push([k, id, from]); if (o.fail?.(k, id)) throw new Error(o.fail(k, id)); return f(id, from); }; return { calls, P: {
  priceStock: ask('price', (id, from) => (o.price?.[id] || []).filter(r => r[0] >= from)), exRef: ask('ex', id => o.ex?.[id] || {}), cutRef: ask('cut', id => o.cut?.[id] || {}), instStock: ask('inst', (id, from) => (o.inst?.[id] || []).filter(r => r[0] >= from)), revHist: ask('rev', () => [[202611, 1e9]]), finHist: ask('fin', () => [[20263, 1, 1, 1, 1, 1]]), marginHist: ask('margin', () => [[LAST, 10, 1]]) } }; };
const setup = (cache, o = {}, limit = 100) => { const mem = structuredClone(cache), s = source(o), meter = makeMeter({ limit }), F = makeFill({ P: s.P, read: async n => mem[n] ?? null, write: async (n, d) => { mem[n] = d; }, log: () => {}, meter, cal: CAL, last: LAST, today: TODAY, ...o.ctx }); return { mem, meter, F, calls: s.calls }; };
const bars = (p, v = 1e6) => CAL.map((d, i) => [d, p, p + 1, p - 1, p + (i % 2 ? 0.5 : 0), v]), kOf = (b, adj = b.map(r => r[4])) => toK({ bars: b, adj });

test('免費次數：一小時內累計，跨次執行也算；滿一小時才空出來', async () => {
  let t = 1e12; const clock = () => t, m = makeMeter({ limit: 3, clock }); assert.equal(await m.call(async () => 'a'), 'a'); await m.call(async () => 1); await m.call(async () => 1); assert.equal(m.left, 0); assert.equal(await m.call(async () => 1), undefined);
  // 換一次執行、帶著同一本帳本：仍然沒有次數
  const again = makeMeter({ limit: 3, clock, book: m.book }); assert.equal(again.left, 0); const w = again.wait(1); assert.ok(w > 59 * MIN && w <= 61 * MIN + 1, String(w)); t += w + 1; again.refill(); assert.equal(again.left, 3);
});
test('被對方拒絕就全部停下，至少等 20 分鐘；其他錯誤只跳過那一次', async () => {
  let t = 1e12, said = ''; const m = makeMeter({ limit: 10, clock: () => t, onStop: e => { said = e; } }); assert.equal(await m.call(async () => { throw new Error('x：HTTP 500'); }), undefined); assert.equal(m.left, 9);
  assert.equal(await m.call(async () => { throw new Error('x：HTTP 402'); }), undefined); assert.equal(m.left, 0); assert.match(said, /402/); assert.ok(m.wait(1) >= 20 * MIN); t += 20 * MIN; assert.equal(m.wait(1), 0); m.refill(); assert.equal(m.left, 8);
});
test('兩輪靠得太近時，等免費次數恢復再補；要等太久的不等；一小時內加起來不超過上限', async () => {
  let t = 1e12, slept = 0; const clock = () => t, sleep = async ms => { slept += ms; t += ms; }, spend = async m => { let n = 0; while (m.left > 0) { await m.call(async () => { t += 900; }); n++; } return n; };
  const a = makeMeter({ limit: 250, clock }); assert.equal(await spend(a), 250); t += 44 * MIN; // 上一輪用完，44 分鐘後又開始
  const b = makeMeter({ limit: 250, clock, book: a.book }); assert.equal(b.left, 0); assert.equal(await b.pause(t, sleep), false); assert.equal(await b.pause(t + 5 * MIN, sleep), false); assert.equal(slept, 0, '要等太久的就不等');
  const end = t + 18 * MIN; let n = 0; do n += await spend(b); while (await b.pause(end, sleep)); assert.equal(n, 250, '等一下就補得完一整輪'); assert.ok(t < end + 5 * MIN);
  for (const [x] of b.book) assert.ok(b.book.reduce((s, [y, k]) => y > x - 60 * MIN && y <= x ? s + k : s, 0) <= 250);
  assert.equal(await makeMeter({ limit: 0, clock }).pause(t + MIN, sleep), false, '沒有次數可用時不會一直空轉');
  const c = makeMeter({ limit: 9, clock }); await c.call(async () => { throw new Error('HTTP 402'); }); assert.equal(await c.pause(t + 18 * MIN, sleep), false, '被拒絕就停，不會等一下又去問');
});
test('日 K 換成官方逐日成交：補回漏掉的日子、更正價格與成交量，除權息照官方參考價', async () => {
  const real = bars(100, 5e6).map((r, i) => i >= 150 ? [r[0], 95, 96, 94, 95 + (i % 2 ? 0.5 : 0), 5e6] : r), src = real.filter((_, i) => i !== 40).map((r, i) => i < 100 ? [r[0], ...r.slice(1, 5).map(v => v * 0.98), 3e6] : r); // 來源：少一天、早年價格偏低 2%、量少算
  const f = 95.5 / 100.5, { mem, F } = setup({ 'k/1111': { k: kOf(src), dv: [[CAL[150], 5, 0, 5]], sp: [], at: TODAY } }, { price: { 1111: real }, ex: { 1111: { [CAL[150]]: f } } });
  assert.equal(await F.job.bars('1111'), true); const c = mem['k/1111'], u = unpack(c.k); assert.deepEqual(u.bars.map(r => r[0]), CAL); assert.deepEqual(u.bars[40], real[40]); assert.deepEqual(u.bars[10], real[10]);
  assert.ok(Math.abs(u.factor[149] - f) < 1e-5); assert.equal(u.factor.at(-1), 1); assert.equal(c.off, TODAY); assert.equal(c.xq, TODAY); assert.ok(c.xr); assert.ok(official('1111', c)); assert.equal(F.barsDue('1111', c), false);
});
test('ETF 也換成官方價格；早期只核對過配息的 ETF 不算，會再排一次', async () => {
  const real = bars(50), { mem, F } = setup({ 'k/0099': { k: kOf(real.map(r => [r[0], ...r.slice(1, 5), 1])), dv: [], sp: [], fm: TODAY, xr: {}, xq: TODAY } }, { price: { '0099': real }, ex: { '0099': {} } });
  assert.equal(official('0099', mem['k/0099']), false); assert.equal(F.barsDue('0099', mem['k/0099']), true); await F.job.bars('0099'); assert.equal(official('0099', mem['k/0099']), true); assert.equal(unpack(mem['k/0099'].k).bars[3][5], 1e6);
  assert.equal(official('1111', { fm: TODAY }), true); // 股票以前就是整檔換掉的
});
test('官方沒有逐日成交的，三個月內不再問；抓到一半次數用完的，原本的資料不動', async () => {
  const k = kOf(bars(20)), a = setup({ 'k/2222': { k, dv: [], sp: [] } }); await a.F.job.bars('2222'); assert.equal(a.mem['k/2222'].no, TODAY); assert.equal(a.F.barsDue('2222', a.mem['k/2222']), false); assert.equal(a.F.barsDue('2222', { k, no: plus(TODAY, -91) }), true);
  const b = setup({ 'k/2222': { k, dv: [], sp: [] } }, { price: { 2222: bars(21) }, fail: x => x === 'ex' ? 'HTTP 402' : '' }); assert.equal(await b.F.job.bars('2222'), false); assert.deepEqual(b.mem['k/2222'], { k, dv: [], sp: [] });
});
test('核對之後又除權息的，要再核對；官方結果還沒出來就下次再來', async () => {
  const real = bars(100), d = CAL.at(-3), ctx = { exAll: { 1111: [{ date: d, cash: 3 }] } }, c = { k: kOf(real), dv: [], sp: [], off: CAL[100], fm: CAL[100], xr: { a: 1 }, xq: CAL[100] };
  const a = setup({ 'k/1111': c }, { price: { 1111: real }, ctx }); assert.equal(a.F.barsDue('1111', c), true); await a.F.job.bars('1111'); assert.equal(a.mem['k/1111'].xq, plus(d, -1)); assert.equal(a.F.barsDue('1111', a.mem['k/1111']), true);
  const b = setup({ 'k/1111': c }, { price: { 1111: real }, ex: { 1111: { [d]: 0.97 } }, ctx }); await b.F.job.bars('1111'); assert.equal(b.mem['k/1111'].xq, TODAY); assert.equal(b.F.barsDue('1111', b.mem['k/1111']), false);
});
test('半夜或早上補資料時，今天才要除權息的不能當成已經核對過', async () => {
  const real = bars(100), later = plus(LAST, 3), ctx = { today: later, exAll: { 1111: [{ date: later, cash: 3 }] } }, a = setup({ 'k/1111': { k: kOf(real), dv: [], sp: [] } }, { price: { 1111: [...real, [later, 97, 98, 96, 97, 1e6]] }, ex: { 1111: {} }, ctx }); await a.F.job.bars('1111'); const c = a.mem['k/1111'];
  assert.equal(c.fm, LAST); assert.equal(c.xq, LAST); assert.equal(unpack(c.k).bars.at(-1)[0], LAST); assert.equal(a.F.barsDue('1111', c), false);
  const b = setup({}, { ctx: { ...ctx, last: later, cal: [...CAL, later] } }); assert.equal(b.F.barsDue('1111', c), true);
});
test('一檔的資料有問題，不影響其他檔', async () => {
  const { F, mem } = setup({ 'k/1111': { k: 'broken' }, 'k/2222': { k: kOf(bars(20)), dv: [], sp: [] } }, { price: { 2222: bars(21) }, ex: { 2222: {} } }), q = [['bars', '1111'], ['bars', '2222']]; await F.run(q); assert.deepEqual(q, []); assert.equal(mem['k/2222'].off, TODAY);
});
test('法人資料還沒出來那天，只補更早的缺口，把次數留給別的', async () => {
  const inst = n => CAL.slice(0, n).map(d => [d, 1, 1, 1]), { F, mem, calls } = setup({ 'c/2330': { full: true, inst: inst(199) }, 'c/3333': { full: true, inst: inst(190) } }, { inst: { 2330: inst(199), 3333: inst(199) } });
  const upto = await F.ready(); assert.equal(upto, CAL[198]); const T = await F.chips(['2330', '3333', '4444'], upto); assert.deepEqual(T, [['chips', '4444'], ['chips', '3333']]); await F.run(T);
  assert.equal(mem['c/3333'].inst.at(-1)[0], CAL[198]); assert.equal(calls.find(c => c[1] === '3333')[2], plus(CAL[189], 1)); assert.equal(mem['c/4444'].full, true);
});
test('那天沒有法人買賣的，問過兩次就不再問；換了一天會再問', async () => {
  const inst = n => CAL.slice(0, n).map(d => [d, 1, 1, 1]), { F, mem, calls } = setup({ 'c/3333': { full: true, inst: inst(190) }, 'c/4444': { full: true, inst: [] } }, { inst: { 2330: inst(200), 3333: inst(190), 4444: [] } }), upto = await F.ready(); assert.equal(upto, LAST);
  for (let i = 0; i < 4; i++) await F.run(await F.chips(['3333', '4444'], upto)); assert.equal(calls.filter(c => c[1] === '3333').length, 2); assert.equal(calls.filter(c => c[1] === '4444').length, 2); assert.deepEqual(mem['c/3333'].ask, [LAST, 2]);
  assert.equal((await F.chips(['3333'], plus(LAST, 1))).length, 1, '下一個交易日');
});
test('當天融資：公布了、自己還沒有的才補；只問缺的那幾天', async () => {
  const row = d => [d, 5, 1], { F, mem, calls } = setup({ 'c/1111': { mg: [row(CAL.at(-2))] }, 'c/2222': { mg: [row(LAST)] }, 'c/3333': {} }, { margin: { 1111: [row(LAST)] } });
  assert.deepEqual(await F.margins(['1111'], CAL.at(-2)), [], '還沒公布'); assert.deepEqual(await F.margins(['1111'], null), []); const T = await F.margins(['1111', '2222', '3333', '0050'], LAST); assert.deepEqual(T, [['mg', '1111']]); await F.run(T); assert.deepEqual(mem['c/1111'].mg.map(r => r[0]), CAL.slice(-2)); assert.equal(calls.at(-1)[2], plus(CAL.at(-2), 1));
});
test('用舊方法換過的：掛牌前就有資料、或還原係數往回變大的，要重抓來源重做一次；做過就不再做', async () => {
  const real = bars(100), on = CAL[100], wrong = real.map((r, i) => r[4] * (i < 50 ? 1.08 : 1)), c = { k: kOf(real, wrong), dv: [], sp: [], off: TODAY, fm: TODAY, xq: TODAY, xr: {} }, ctx = { listed: { 1111: on } }, b = toB(c.k);
  assert.equal(redo('1111', c, b, { 1111: on }), true); assert.equal(redo('1111', c, b, {}), true, '係數往回變大'); assert.equal(redo('1111', { ...c, k: kOf(real) }, { bars: real, adj: real.map(r => r[4]) }, {}), false, '掛牌前沒有資料、係數正常的不用'); assert.equal(redo('1111', { k: c.k }, b, { 1111: on }), false, '還沒換過的照一般流程');
  const s = setup({ 'k/1111': c }, { price: { 1111: real }, ex: { 1111: {} }, ctx }), src = { bars: real, adj: real.map((r, i) => r[4] * (i < 50 ? 0.97 : 1)), sp: [] }; await s.F.job.bars('1111'); assert.equal(s.mem['k/1111'].v, undefined, '平常的核對沒有重抓來源，不算重做過'); assert.equal(redo('1111', s.mem['k/1111'], toB(s.mem['k/1111'].k), { 1111: on }), true);
  assert.equal(await s.F.job.bars('1111', src), true); const n = s.mem['k/1111'], u = unpack(n.k); assert.equal(n.v, VER); assert.ok(Math.abs(u.factor[10] - 0.97) < 1e-4 && u.factor[60] === 1, u.factor[10] + ' ' + u.factor[60]); assert.equal(redo('1111', n, toB(n.k), { 1111: on }), false);
  await s.F.job.bars('1111'); assert.equal(s.mem['k/1111'].v, VER, '之後的核對會留著記號'); const t = setup({ 'k/1111': { k: kOf(real), dv: [], sp: [] } }, { price: { 1111: real }, ex: { 1111: {} }, ctx }); await t.F.job.bars('1111'); assert.equal(t.mem['k/1111'].v, VER, '第一次換就是新方法');
});
test('排隊：有異常的最先，再來是重要的，最後才是其他；ETF 不問財報和融資', async () => {
  const ok = { k: kOf(bars(30)), dv: [], sp: [] }, odd = bars(30).map((r, i) => i < 190 ? r : [r[0], 15, 15.5, 14.5, 15, 1e6]), { F } = setup({ 'k/1111': ok, 'k/0099': ok, 'k/3333': ok, 'k/4444': { k: kOf(odd), dv: [], sp: [] } });
  const H = await F.history(['1111', '0099'], ['3333', '4444']); assert.deepEqual(H.urgent, [['bars', '4444']]); assert.deepEqual(H.top, [['bars', '1111'], ['fin', '1111'], ['bars', '0099'], ['margin', '1111']]); assert.deepEqual(H.rest, [['bars', '3333'], ['fin', '3333'], ['fin', '4444']]);
  // 官方沒有逐日成交、又有異常的：查過一次就記下來
  const none = setup({ 'k/4444': { k: kOf(odd), dv: [], sp: [] } }); await none.F.job.bars('4444'); assert.equal(none.mem['k/4444'].no, TODAY); assert.equal(none.mem['k/4444'].sus, CAL[190]); assert.deepEqual((await none.F.history([], ['4444'])).urgent, []);
  // 看過而且修不掉的異常，不會每次都排第一
  const seen = setup({ 'k/4444': { k: kOf(odd), dv: [], sp: [], sus: CAL[190] } }); assert.deepEqual((await seen.F.history([], ['4444'])).urgent, []);
  // 最近中間漏了一天的也排最前面（近 5 日漲跌會算錯）。很久以前漏的照原本順序；最後一天還沒更新的不算漏；那天之後問過官方的不再問
  const lack = i => ({ k: kOf(bars(30).filter((_, j) => j !== i)), dv: [], sp: [] }), G = await setup({ 'k/0098': lack(195), 'k/0097': lack(50), 'k/0096': lack(199), 'k/0095': { ...lack(195), off: LAST, xr: {} }, 'k/0092': { ...lack(195), off: CAL[190], xr: {} }, 'k/0091': { ...ok, off: CAL[190], xr: {}, gap: CAL[196] } }).F.history([], ['0098', '0097', '0096', '0095', '0092', '0091']);
  assert.deepEqual(G.urgent, [['bars', '0098'], ['bars', '0092']], '0092 是換成官方之後才漏的'); assert.deepEqual(G.rest, [['bars', '0097'], ['bars', '0096'], ['bars', '0091']], '0091 有幾天是先用來源補的');
  // 不在追蹤名單、但來源明顯有錯的（早年一天變兩倍），排在其他股票前面
  const twice = kOf(bars(30).map((r, i) => i < 9 ? [r[0], 15, 15.5, 14.5, 15, 1e6] : r)), J = await setup({ 'k/0094': ok, 'k/0093': { k: twice, dv: [], sp: [] } }).F.history([], ['0094', '0093']); assert.deepEqual(J.rest, [['bars', '0093'], ['bars', '0094']]);
});
test('做到次數用完就停，沒做的留在隊伍；暫時抓不到的跳過；可以留次數給別人', async () => {
  const c = Object.fromEntries(['1111', '2222', '3333'].map(id => [`c/${id}`, {}])), T = () => ['1111', '2222', '3333'].map(id => ['margin', id]);
  const a = setup(c, {}, 2), q = T(); await a.F.run(q); assert.deepEqual(q, [['margin', '3333']]); assert.equal(a.mem['c/2222'].mgFull, true);
  const b = setup(c, { fail: (k, id) => id === '2222' ? 'HTTP 500' : '' }), r = T(); await b.F.run(r); assert.deepEqual(r, []); assert.equal(b.mem['c/2222'].mgFull, undefined); assert.equal(b.mem['c/3333'].mgFull, true);
  const d = setup(c, {}, 10), s = T(); await d.F.run(s, 8); assert.deepEqual(s, [['margin', '3333']]); assert.equal(d.meter.left, 8);
});
test('兩次更新靠得很近：前一次留 30 次，後一次的大盤、法人總額和融資還問得到', async () => {
  const ids = Array.from({ length: 700 }, (_, i) => String(1000 + i)), F = m => makeFill({ P: source().P, read: async () => ({}), write: async () => {}, log: () => {}, meter: m, cal: CAL, last: LAST, today: TODAY }), T = () => ids.map(id => ['margin', id]);
  const market = async m => { let n = 0; for (let i = 0; i < 9; i++) if (await m.call(async () => 1)) n++; return n; }; // 大盤那一段最多問九次
  const a = makeMeter({ limit: 560 }); assert.equal(await market(a), 9); await F(a).run(T(), 30); assert.equal(a.left, 30);
  const b = makeMeter({ limit: 560, book: a.book }), q = T(); assert.equal(await market(b), 9, '後一次的大盤要全部問得到'); await F(b).run(q, 30); assert.equal(q.length, 700, '逐檔的等次數恢復再做'); assert.equal(b.left, 21);
  // 沒有留的時候就是 12/29 晚上的情形
  const c = makeMeter({ limit: 560 }); await F(c).run(T()); assert.equal(await market(makeMeter({ limit: 560, book: c.book })), 0);
  const code = readFileSync(new URL('../scripts/build-data.mjs', import.meta.url), 'utf8'); assert.match(code, /const KEEP = FILL \? 0 : 30;/);
  const runs = [...code.matchAll(/F\.run\((.*?)\); /g)]; assert.equal(runs.length, code.split('F.run(').length - 1); for (const [, x] of runs) assert.match(x, /KEEP/, '逐檔查的都要留次數：' + x);
});
test('換算過分割的低價存四位小數，一般股價維持兩位', () => {
  const low = [['2026-01-05', 1.1136, 1.1223, 1.1091, 1.1182, 1e6], ['2026-01-06', 1.1182, 1.13, 1.11, 1.1273, 1e6]], u = unpack(toK({ bars: low, adj: low.map(r => r[4]) })); assert.equal(scaleOf(low), 1e4); assert.ok(Math.abs(u.bars[0][4] - 1.1182) < 1e-9);
  assert.equal(scaleOf(bars(17.85)), 100); assert.equal(scaleOf([['2026-01-05', 17.85, 17.9, 17.8, 17.850000381469727, 1]]), 100); assert.equal(pack(low).s, 100); assert.deepEqual(toB(toK({ bars: bars(50), adj: bars(50).map(r => r[4]) })).bars, bars(50));
});

test('自己的自選和持股最先補；紀錄裡只寫「其中一檔」，不會把代號寫進公開的執行紀錄', async () => {
  const ok = { k: kOf(bars(30)), dv: [], sp: [] }, said = [], S = setup({ 'k/1111': ok, 'k/3333': ok }, { ctx: { first: ['3333'], log: s => said.push(s) }, fail: (k, id) => id === '3333' && k === 'price' ? 'x：HTTP 500' : '' }), H = await S.F.history(['1111'], ['3333']); assert.deepEqual(H.top.slice(0, 2), [['bars', '3333'], ['fin', '3333']]); assert.deepEqual(H.rest, []);
  assert.deepEqual((await S.F.chips(['1111', '3333'], LAST)).map(t => t[1]), ['3333', '1111']); S.mem['k/3333'].k = { bad: 1 }; await S.F.run([['bars', '3333']]); assert.doesNotMatch(said.join('\n'), /3333/);
});
