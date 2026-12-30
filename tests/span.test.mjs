// 短中長期、貴不貴、通知、漲停跌停的判斷
import test from 'node:test'; import assert from 'node:assert/strict';
import { ADVICE, SPANS, codeOf, decode, spans, stateAt, sum, versus } from '../web/core/span.js'; import { enrich } from '../web/core/indicators.js';
import { band, perOf, worth } from '../web/core/value.js'; import { KEEP, gather, merge, tidy, unread } from '../web/core/inbox.js'; import { atLimit, breadth, limits, nowRows, packBoard } from '../web/core/day.js'; import { widen } from '../web/core/screen.js';

const at = i => new Date(Date.UTC(2024, 0, 1) + i * 864e5).toISOString().slice(0, 10), line = (n, f, v = () => 1e6) => Array.from({ length: n }, (_, i) => { const c = f(i); return [at(i), c, c * 1.01, c * 0.99, c, v(i)]; });
const up = line(400, i => 100 * 1.001 ** i), dn = line(400, i => 100 * 0.999 ** i), hot = line(400, i => i < 380 ? 100 : 100 * 1.03 ** (i - 379)), row = (o = {}) => ({ id: '1', name: '甲', c: 100, asOf: '2026-12-30', w: '', cv: 0, hz: '---', ...o });

test('三段趨勢：一路漲是向上，一路跌是向下，短時間噴太高是漲多了，資料不夠長就不說', () => {
  assert.equal(codeOf(enrich(up)), 'uuu'); assert.equal(codeOf(enrich(dn)), 'ddd'); assert.equal(codeOf(enrich(hot))[0], 'h'); assert.equal(codeOf(enrich(up.slice(0, 100))), 'uu '); assert.equal(codeOf(enrich(line(400, () => 50))), '---');
  assert.deepEqual(decode('uh ').map(x => x.state), ['up', 'hot', null]); assert.deepEqual(decode(undefined).map(x => x.state), [null, null, null]);
  const o = { c: [1, 10], m5: [1, 9], m20: [null, 8] }; assert.equal(stateAt({ ...o, m60: [], m240: [] }, 1, SPANS[0]), null, '慢線前幾天沒有值，不能硬判斷');
});
test('適不適合買：向下就說不適合；漲多了要等；碰到不能買的底線，向上也不能說可以', () => {
  const L = b => spans({ bars: b, raw: b }), f = (x, k) => x.find(s => s.k === k); assert.ok(L(dn).every(s => s.advice === 'no')); assert.equal(f(L(hot), 's').advice, 'wait'); assert.ok(Object.keys(ADVICE).includes(f(L(up), 'm').advice)); assert.notEqual(f(L(up), 'm').advice, 'no');
  assert.ok(spans({ bars: up, raw: up, stop: '被列為處置股' }).every(s => s.advice === 'no' && s.why === '被列為處置股')); assert.ok(spans({ bars: up, raw: up, hold: ['大盤紅燈'] }).every(s => s.advice !== 'ok'), '有要保守的理由，就不能說可以考慮');
  const s = f(L(up.slice(0, 100)), 'l'); assert.equal(s.state, null); assert.equal(typeof sum(L(up)), 'string'); for (const x of [...L(up), ...L(dn), ...L(hot)]) assert.doesNotMatch(JSON.stringify([x.why, x.line, x.more]), /NaN|undefined|Infinity|null元/);
  const V = versus({ bars: up, raw: up, a: null, q: null }); assert.ok(V.up > V.dn); assert.doesNotMatch(JSON.stringify(V), /NaN|undefined/);
});
test('自己算本益比：財報公布期限過了才用，不會偷看後面的；虧損沒有本益比', () => {
  const fin = [20241, 20242, 20243, 20244, 20251].map(k => [k, 1, 1, 1, 1, 1]), bars = line(520, () => 100), P = perOf(bars, fin), first = P[0][0]; assert.ok(first > '2025-03-31', `年報 3/31 才公布，${first} 就用了`); assert.ok(P.every(x => Math.abs(x[1] - 25) < 1e-9 && x[2] === null));
  assert.ok(perOf(bars, fin.map(r => [...r.slice(0, 5), -1])).every(x => x[1] === null)); assert.deepEqual(perOf(bars, []), []); assert.deepEqual(perOf(bars, fin.slice(0, 3)), [], '不到四季不算');
});
test('便宜價、合理價、偏貴價：從低到高，等於過去的倍數乘現在的每股獲利；沒有獲利不寫', () => {
  const bars = line(700, i => 100 + 20 * Math.sin(i / 40)), rows = bars.filter((_, i) => i % 5 === 0).map(b => [b[0], b[4] / 5, null]), b = band(rows, bars, 1, []), w = worth(b, bars.at(-1)[4]); assert.ok(w && w.lo <= w.cheap && w.cheap < w.fair && w.fair < w.dear && w.dear <= w.hi); assert.ok(Math.abs(w.fair - b.q[2] * 5) < 0.5, `${w.fair}`); assert.ok(w.cheap > 79 && w.dear < 121);
  assert.equal(worth(b, w.cheap - 1).zone, 'cheap'); assert.equal(worth(b, w.dear + 1).zone, 'dear'); assert.equal(worth(null, 100), null); assert.equal(worth({ ...b, now: null }, 100), null); assert.equal(worth(b, 0), null);
});

test('通知：碰到停損、被處置、大賣、到價、趨勢改變、公告，各一則；別人的股票不說', () => {
  const o = { asOf: '2026-12-30', today: '2026-12-31', light: { since: 1, name: '黃燈', level: 2, prev: 1, act: '可以慢慢買', max: 60 }, rows: { 1: row({ c: 90, w: 'punish', cv: -2, hz: 'd--' }), 2: row({ id: '2', name: '乙', hz: 'hu-' }), 9: row({ id: '9', name: '別人', w: 'stop', cv: -2 }) }, held: ['1'], ids: ['2'], stops: { 1: 95 }, hits: [{ id: '2', key: '>=|99', text: '漲到 99', now: '收盤 100' }], last: { 1: 'u--', 2: 'uu-' }, kinds: { ex: '除息' }, events: [['2027-01-01', 'hol', null, '元旦', null], ['2027-01-01', 'ex', '2', '每股 1 元', null], ['2026-12-31', 'ex', '9', '', null], ['2027-01-20', 'ex', '1', '太久以後', null]], news: [['2026-12-30', '17:00', '2', '董事會決議', '增資'], ['2026-12-30', '17:00', '9', '別人的', '']] };
  const { list, last } = gather(o), t = list.map(x => x.t).join('\n'); for (const w of ['大盤燈號換成黃燈', '甲碰到停損', '甲被列為處置股票', '甲被外資和投信大賣', '乙到了你設的提醒', '甲趨勢變了', '明天休市', '乙明天除息', '乙公告']) assert.ok(t.includes(w), `${w}\n${t}`); assert.doesNotMatch(t, /別人|太久/); assert.ok(!/乙趨勢變了/.test(t), '「漲多了」還是向上，不算變'); assert.deepEqual(last, { 1: 'd--', 2: 'hu-' });
  assert.equal(list.find(x => x.t === '甲碰到停損').lv, 'critical'); assert.match(list.find(x => x.t === '甲趨勢變了').s, /短期從向上變成向下/); assert.doesNotMatch(JSON.stringify(list), /undefined|null|NaN/);
  assert.equal(gather({ ...o, last }).list.filter(x => /趨勢變了/.test(x.t)).length, 0, '同一份資料再看一次，不會又說變了'); assert.deepEqual(gather({ asOf: '2026-12-30' }), { list: [], last: {} });
});
test('通知併進舊的：同一則不重複、已讀的還是已讀、新的在前面、最多留 60 則', () => {
  const m = (i, d, lv = 'info') => ({ i: `${d}|${i}`, d, lv, t: '標題', s: '', h: '#home' }), a = [{ ...m('a', '2026-12-29'), r: 1 }], L = merge(a, [m('a', '2026-12-29'), m('b', '2026-12-30'), m('c', '2026-12-30', 'critical')]); assert.deepEqual(L.map(x => x.i.split('|')[1]), ['c', 'b', 'a']); assert.equal(L[2].r, 1); assert.equal(unread(L), 2);
  assert.equal(merge([], Array.from({ length: 99 }, (_, i) => m('x' + i, '2026-12-30'))).length, KEEP);
  const bad = tidy({ list: [m('ok', '2026-12-30'), { ...m('x', '2026-12-30'), h: 'javascript:alert(1)' }, { ...m('y', '2026-12-30'), lv: 'constructor' }, null, 5], last: [] }); assert.deepEqual(bad.list.map(x => x.i), ['2026-12-30|ok']); assert.deepEqual(bad.last, {}); assert.deepEqual(tidy(null), { list: [], last: {} });
});

test('漲停跌停的價格照跳動單位往內取，和交易所的算法一樣', () => {
  for (const [pv, u, d] of [[100, 110, 90], [12.35, 13.55, 11.15], [2300, 2530, 2070], [49.95, 54.9, 45], [9.95, 10.9, 8.96], [454.5, 499.5, 409.5], [95.5, 105, 86], [1000, 1100, 900]]) assert.deepEqual(limits(pv), { up: u, dn: d }, String(pv)); assert.equal(limits(0), null); assert.equal(limits(null), null);
  const r = (c, pv, ind = '半導體業') => ({ id: '1', c, pv, chg: (c / pv - 1) * 100, amt: 1, ind }); assert.deepEqual([r(110, 100), r(90, 100), r(109.5, 100), r(130, 100), r(110, 100, 'ETF')].map(atLimit), [1, -1, 0, 0, 0], '剛上市沒有限制的和 ETF 都不算');
  assert.deepEqual(breadth([r(110, 100), r(90, 100), r(100, 100), r(101, 100), r(120, 100, 'ETF'), { c: null, chg: null }]), { up: 2, dn: 1, flat: 1, top: 1, bot: 1, n: 4, amt: 4 });
});
test('快照帶著今天的最高最低；盤中的列用快照的昨收，除權息當天的漲停才會對', () => {
  const x = { c: 110, h: 111, l: 99, pv: 100, v: 1e6, day: { p: [100, 110] } }, { live } = packBoard({ 1: x, 2: { ...x, l: null } }); assert.deepEqual(live[1], [110, 10, 1.1, 100, 111, 99]); assert.equal(live[2].length, 4); assert.equal(nowRows([row({ pv: 105 })], live)[0].pv, 100);
});
test('選股的短中長期：沒有資料一律算不符合', () => { const w = hz => widen({ ind: '半導體業', w: '', th: '', hz }); assert.deepEqual([w('uh-').up_s, w('uh-').up_m, w('uh-').up_l, w('uh-').nohot, w('u--').nohot], [1, 1, 0, 0, 1]); for (const v of [undefined, '', '   ']) assert.deepEqual([w(v).up_s, w(v).up_m, w(v).up_l, w(v).nohot], [0, 0, 0, 0]); });
