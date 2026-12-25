// 使用者自己的紀錄：交易、每檔的計畫、策略、筆記與風控規則。只做紀錄，不會下單。
// 每一筆都有編號與修改時間，兩台裝置同步時才知道哪一筆比較新；刪除只做記號，其他裝置才會跟著刪
import { store, loadK, load, fileOf } from './util.js';
import { book as calc, value, peak, feeOf, newId, FEES } from './core/ledger.js';
import { RULES } from './core/health.js';
import { qualify, rowFund, rowCyclic } from './core/stock.js';

const put = (key, list, item) => { const i = list.findIndex(x => x.i === item.i); if (i < 0) list.push(item); else list[i] = item; return store.set(key, list); };
// 舊版只記股數與成本，第一次用到時轉成「期初」買進紀錄
function migrate() {
  const old = store.get('pos', null); if (!Array.isArray(old)) return; const have = store.get('tx', []), now = Date.now();
  if (old.length && !have.length) { store.set('tx', old.map((p, k) => ({ i: newId(now + k), t: 'buy', id: p.id, d: new Date(now + 288e5).toISOString().slice(0, 10), q: p.shares, p: p.cost, fee: 0, tax: 0, n: '從舊版轉入，日期請自行修正', u: now }))); const m = store.get('memo', {}); for (const p of old) if (p.stop > 0) m[p.id] = { ...m[p.id], stop: p.stop, u: now }; store.set('memo', m); }
  store.del('pos');
}
export const mine = {
  tx() { migrate(); return store.get('tx', []); },
  put(t) { return put('tx', this.tx(), { ...t, i: t.i || newId(), u: Date.now() }); },
  add(list) { const now = Date.now(), all = this.tx(); list.forEach((t, k) => all.push({ fee: 0, tax: 0, n: '', ...t, i: newId(now + k), u: now })); return store.set('tx', all); },
  drop(i) { const t = this.tx().find(x => x.i === i); return !!t && put('tx', this.tx(), { ...t, x: 1, u: Date.now() }); },
  back(i) { const { x: _, ...t } = this.tx().find(x => x.i === i) || {}; return !!t.i && put('tx', this.tx(), { ...t, u: Date.now() }); },
  fees: () => ({ ...FEES, ...store.get('fee', {}) }), feeOf: t => feeOf(t, mine.fees()),
  memo: id => store.get('memo', {})[id] || {}, setMemo(id, o) { const m = store.get('memo', {}); m[id] = { ...m[id], ...o, u: Date.now() }; return store.set('memo', m); },
  rules: () => ({ ...RULES, ...store.get('rules', {}) }), cap: () => +store.get('cap', 0) || 0,
  notes: k => store.get('notes', []).filter(x => !x.x && (!k || x.k === k)).sort((a, b) => a.d < b.d ? 1 : a.d > b.d ? -1 : a.i < b.i ? 1 : -1), putNote(o) { return put('notes', store.get('notes', []), { ...o, i: o.i || newId(), u: Date.now() }); }, dropNote(i) { const o = store.get('notes', []).find(x => x.i === i); return !!o && put('notes', store.get('notes', []), { ...o, x: 1, u: Date.now() }); },
  calc: () => calc(mine.tx()),
  has: id => mine.calc().hold.some(h => h.id === id),
};
// 目前持股加上現價、計畫與總表資料。deep＝另外讀 K 線算「最多曾賺多少」
export async function holdings(by, { deep = false, themes = [] } = {}) {
  const r = mine.calc(), us = r.hold.some(h => !/^\d/.test(h.id)), fx = us ? (await load('market').catch(() => null))?.indices.find(x => x.k === 'TWD')?.c || 32 : 1, rows = value(r.hold, by, { fx, fees: mine.fees() });
  const K = deep ? await Promise.all(rows.map(h => loadK(fileOf(h.id)).catch(() => null))) : [], D = deep ? await Promise.all(rows.map(h => load('s/' + fileOf(h.id)).catch(() => null))) : [], grp = {}; for (const t of themes) for (const x of t.members) grp[x.id] ??= t.name;
  return { ...r, fx, K, D, rows: rows.map((h, i) => { const s = by[h.id] || {}, m = mine.memo(h.id), us1 = !/^\d/.test(h.id), etf = /^00/.test(h.id); return { ...h, name: s.name || h.id, group: etf ? 'ETF' : us1 ? '美股' : grp[h.id] || s.ind || '其他', stop: m.stop || null, target: m.target || null, plan: m, w: s.w || '', ok2: etf || us1 || !s.name ? null : qualify(rowFund(s)).pass, cyc: !etf && !us1 && !!s.name && rowCyclic(s), etf, us: us1, amt: s.amt ?? null, act: s.act, trail: D[i]?.a?.levels?.trail ?? null, stopHint: D[i]?.a?.levels?.stop ?? s.stop ?? null, peak: K[i] ? peak(h, K[i].bars, K[i].factor, K[i].sp) : null, row: s }; }).sort((a, b) => b.value - a.value) };
}
