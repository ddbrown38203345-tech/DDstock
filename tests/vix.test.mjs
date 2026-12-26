// VIX 準不準的檢驗、美股自己的大盤狀況、美股名單
import test from 'node:test'; import assert from 'node:assert/strict';
import { USES, ZONES, HOLD, zoneOf, vixTest, usMarket } from '../web/core/vix.js'; import { analyze } from '../web/core/stock.js'; import { health } from '../web/core/health.js'; import { US, US_GROUPS } from '../lib/universe.mjs';
import { rng, walk, weekdaysBack } from '../lib/demo.mjs';

const N = 3000, day = weekdaysBack('2026-12-24', N), bar = (d, c, o = c) => [d, o, Math.max(o, c) * 1.001, Math.min(o, c) * 0.999, c, 1], spikes = Array.from({ length: 24 }, (_, i) => 320 + i * 110).filter(i => i < N - 80);
const V = day.map((d, i) => bar(d, spikes.some(s => i >= s && i < s + 5) ? 32 : 18)), at = (T, id, k = 'SPX') => T.mk[k].sig[USES.findIndex(u => u.id === id)];
// 每次 VIX 衝上 30 之後，隔天起漲 60 天；其他時間不動
const grow = (up, from = 1) => { let c = 100; return day.map((d, i) => { const o = c, s = spikes.find(s => i >= s + from && i < s + from + HOLD); if (s != null) c *= 1 + up * (1 + (s % 3) / 10); return bar(d, c, o); }); };

test('真的有用的訊號抓得到；反過來就不能過關', () => { const T = vixTest({ VIX: V, SPX: grow(0.002) }); assert.ok(at(T, 'b30').ok, JSON.stringify(at(T, 'b30'))); assert.ok(at(T, 'b30').x > 0); assert.ok(T.ok.some(([k, id]) => k === 'SPX' && id === 'b30')); const D = vixTest({ VIX: V, SPX: grow(-0.002) }); assert.equal(at(D, 'b30').ok, false, '之後會跌，不能當買點'); assert.equal(at(D, 's25').ok, true, '當賣點才對'); });
test('只有前半段有用的不算過關', () => { let c = 100; const half = day.map((d, i) => { const o = c, s = spikes.find(s => i > s && i <= s + HOLD); if (s != null) c *= s < N / 2 ? 1.004 : 0.9995; return bar(d, c, o); }), r = at(vixTest({ VIX: V, SPX: half }), 'b30'); assert.ok(r.half[0] > 0 && r.half[1] < 0); assert.equal(r.ok, false); });
test('沒有偷看：訊號當天的漲跌不算進來，進場是之後第一個開盤', () => { let c = 100; const same = day.map((d, i) => { const o = c; if (spikes.includes(i)) c *= 1.1; return bar(d, c, o); }), r = at(vixTest({ VIX: V, SPX: same }), 'b30'); assert.ok(r.x < 0.5, `當天大漲 10% 不能算成績：${r.x}`); const T = vixTest({ VIX: V, SPX: same }); assert.ok(T.mk.SPX.stay.find(x => x[0] === 'v30')[1] > 0, '看到之前已經抱著，那天的漲幅才算得到'); });
test('和 VIX 沒有關係的走勢，不會硬說有用', () => { let hit = 0; for (let s = 1; s <= 12; s++) hit += vixTest({ VIX: V, SPX: walk(rng(s), day, 100, 0.01) }).ok.length; assert.ok(hit <= 3, `12 次亂數過關 ${hit} 個`); });
test('分區間沒有空隙；資料太短就不做', () => { assert.deepEqual([0, 14.99, 15, 20, 25, 29.9, 30, 80].map(zoneOf), [0, 0, 1, 2, 3, 3, 4, 4]); assert.equal(ZONES.length, 5); assert.equal(vixTest({ VIX: V.slice(0, 200), SPX: grow(0) }), null); assert.equal(vixTest({}), null); });

test('美股看自己的大盤：標普 500 跌破 200 日線，條件再好也先觀察', () => {
  const up = day.map((d, i) => bar(d, 100 + i * 0.1)), dn = [...up.slice(0, -1), bar(day.at(-1), 200)]; assert.equal(usMarket({ SPX: up }).lv, 2); const M = usMarket({ SPX: dn, VIX: V }); assert.equal(M.lv, 1); assert.equal(M.spx.up, false); assert.equal(M.vix.v, 18); assert.equal(M.vix.fall, null, '沒有檢驗結果就不寫機率'); assert.equal(usMarket({}), null);
  // 找一檔剛好是「可以分批買」的走勢，同一天換成大盤不好，就要變成先觀察
  let seen = 0; for (let s = 1; s < 60 && seen < 3; s++) { const b = walk(rng(s), day.slice(-400), 100, 0.01, null, 1, 0.002), a = analyze({ bars: b, level: 2, kind: 'us' }); if (a.act !== 'buy') continue; seen++; const x = analyze({ bars: b, level: 1, kind: 'us' }); assert.equal(x.act, 'watch'); assert.match(x.title, /標普 500/); assert.doesNotMatch(x.title, /燈號/); } assert.ok(seen, '樣本裡至少要有一檔可以買的');
});
test('持股水位：兩個市場都有的時候，寫清楚各占多少', () => { const r = (id, us) => ({ id, name: id, group: id, value: 300, price: 10, cost: 10, stop: 9, pnlPct: 0, us }), why = rows => health({ rows, capital: 1000, light: { max: 30, name: '紅燈' } }).list.find(x => x.k === 'level').why; assert.match(why([r('2330', false), r('NVDA', true)]), /台股 30%、美股 30%/); assert.doesNotMatch(why([r('2330', false)]), /美股/); });

test('美股名單：代號不重複、每一檔都有分組和說明，使用者問過的都在', () => {
  const g = new Set(US_GROUPS.map(x => x[0])), id = US.map(u => u.id); assert.equal(new Set(id).size, id.length); assert.equal(g.size, US_GROUPS.length); for (const u of US) { assert.match(u.id, /^[A-Z]{1,5}(-[A-Z])?$/); assert.ok(g.has(u.g) && u.name && u.desc?.length >= 2, u.id); } for (const [k, t] of US_GROUPS) { assert.match(k, /^[a-z]{2,8}$/, '會放進網址'); assert.ok(t && US.some(u => u.g === k), k); }
  for (const x of 'MU AMD NVDA SPCX MRVL SNDK NBIS AVGO MSTR ARM AXTI AXTX GOOGL AAOI RKLB'.split(' ')) assert.ok(id.includes(x), x); assert.deepEqual(US.filter(u => u.lev).map(u => u.id), ['AXTX']);
});
