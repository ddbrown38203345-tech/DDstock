// 使用者自己的紀錄：交易、每檔的計畫、策略、筆記與風控規則。只做紀錄，不會下單。
// 每一筆都有編號與修改時間，兩台裝置同步時才知道哪一筆比較新；刪除只做記號，其他裝置才會跟著刪
import { store, loadK, load, fileOf } from './util.js';
import { book as calc, value, peak, feeOf, newId, dayGain, live, missing, withCuts, saleConflict, oversoldAfter, TYPES, FEES } from './core/ledger.js';
import { RULES } from './core/health.js';
import { qualify, rowFund, rowCyclic } from './core/stock.js';

const put = (key, list, item) => { const i = list.findIndex(x => x.i === item.i); if (i < 0) list.push(item); else list[i] = item; return store.set(key, list); };
// 交易欄位都是純量。同步會重排欄位，要逐欄比對內容、修改時間與刪除記號。
export const sameTx = (a, b) => !!a && !!b && Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(k => Object.hasOwn(b, k) && a[k] === b[k]);
export const AUTO = '自動補記';
// 刪除後若又補過同一次分割或股利，復原舊筆會重算一次。手動分筆領息和同日多筆買賣不受影響。
const repeated = (tx, row) => ['split', 'stk', 'div'].includes(row.t) && tx.some(t =>
  !t.x && t.id === row.id && t.d === row.d && t.t === row.t && t.q === row.q && t.p === row.p &&
  (row.t === 'split' || t.n === AUTO || row.n === AUTO));
// 與備份、同步的上限一致。已刪除的交易仍要占一筆，才能讓其他裝置也刪除。
const MAX_TX = 5000;
const pending = '舊版持股與停損尚未轉入帳本，原始資料已保留。請確認儲存空間及筆數後重新整理。';
// 舊版只記股數與成本，第一次用到時轉成「期初」買進紀錄
function migrate() {
  const old = store.get('pos', null);
  if (!Array.isArray(old) || !old.length || old.length > MAX_TX || store.get('tx', []).length) return;
  const now = Date.now(), d = new Date(now + 288e5).toISOString().slice(0, 10);
  const tx = old.map((p, k) => ({ i: newId(now + k), t: 'buy', id: p.id, d, q: p.shares, p: p.cost, fee: 0, tax: 0, n: '從舊版轉入，日期請自行修正', u: now }));
  const before = store.get('memo', null), times = store.get('tm', null), plans = { ...before }, stops = old.filter(p => p.stop > 0);
  for (const p of stops) plans[p.id] = { ...plans[p.id], stop: p.stop, u: now };
  // 先存停損，最後才寫交易。任一步失敗都保留 pos，下一次仍可重試。
  if (stops.length && (Object.keys(plans).length > 1000 || !store.set('memo', plans))) return;
  if (!store.set('tx', tx)) {
    if (stops.length) {
      const restore = (k, v) => v == null ? store.del(k) : store.raw(k, v);
      restore('memo', before); restore('tm', times);
    }
    return;
  }
  store.del('pos');
}
export const mine = {
  tx() { migrate(); return store.get('tx', []); },
  // 轉入尚未成功時，不能先寫入其他新交易，否則下次會誤認已轉入。
  addIssue(count, tx = store.get('tx', [])) {
    const old = !tx.length && store.get('pos', null);
    if (Array.isArray(old) && old.length) return pending;
    return count > 0 && tx.length + count > MAX_TX ? `交易紀錄最多 ${MAX_TX} 筆，含已刪除的紀錄。這次要新增 ${count} 筆，超過上限，沒有寫入。原有紀錄仍可修改。` : '';
  },
  // 交易和自動補記的分割一次寫入。儲存失敗時也不更動原來的計畫。
  put(t, extra = []) {
    const tx = this.tx(), was = t.i && tx.find(x => x.i === t.i), now = Date.now();
    if (was?.x || this.addIssue(extra.length + (was ? 0 : 1), tx)) return false;
    const next = { ...t, i: t.i || newId(now), u: now };
    // 表單另檢查賣單本身。這裡也要保護已入帳的其他賣單，同日先後採實際寫入的編號。
    const bad = saleConflict(tx, next, extra);
    if (bad && bad.i !== next.i) return false;
    for (const x of extra) tx.push({ fee: 0, tax: 0, ...x, i: newId(now), u: now });
    if (!put('tx', tx, next)) return false;
    mine.settle(t.id); if (was && was.id !== t.id) mine.settle(was.id);
    return true;
  },
  add(list) { return !!this.addBatch(list); },
  addBatch(list) { return this.tryAdd(list).added || null; },
  // 傳回這次實際寫入的紀錄。復原時不能把另一頁稍後新增的交易當成同一批。
  tryAdd(list) {
    const tx = this.tx(), issue = this.addIssue(list.length, tx);
    if (issue) return { error: issue };
    const now = Date.now(), added = list.map((t, k) => ({ fee: 0, tax: 0, n: '', ...t, i: newId(now + k), u: now }));
    const ids = new Set(added.map(t => t.id));
    if (added.some(t => t.t !== 'div')) {
      // 同批的買進要合起來檢查，可能剛好一起補足原先缺少的股數。
      const affected = tx.filter(t => ids.has(t.id)), bad = oversoldAfter(affected, [...affected, ...added]);
      if (bad) return { error: `新增會讓 ${bad.id} 在 ${bad.d} 的賣出超過當時持股，整批未寫入。請先核對交易紀錄。` };
    }
    if (!store.set('tx', [...tx, ...added])) return { error: '瀏覽器不允許儲存，整批未寫入' };
    for (const id of ids) mine.settle(id);
    return { added };
  },
  undoBatch(added) {
    const tx = this.tx(), by = new Map(added.map(t => [t.i, t])), found = tx.filter(t => by.has(t.i));
    if (found.length !== added.length || found.some(t => !sameTx(t, by.get(t.i)))) return '這批補記已有變動，請到交易紀錄確認';
    const now = Date.now(), next = tx.map(t => by.has(t.i) ? { ...t, x: 1, u: now } : t);
    const bad = added.some(t => t.t !== 'div') && oversoldAfter(tx, next);
    if (bad) return `復原會讓 ${bad.id} 在 ${bad.d} 的賣出股數超過當時持股，整批未復原。請到交易紀錄確認`;
    if (!store.set('tx', next)) return '瀏覽器不允許儲存，沒有復原';
    for (const id of new Set(added.map(t => t.id))) mine.settle(id);
    return '';
  },
  // 刪除與復原也會改變後續交易的可用股數。自動補記的分割跟原交易一起檢查、一次寫入。
  changeDeleted(i, deleted, expected) {
    const tx = this.tx(), current = tx.find(t => t.i === i);
    if (!current || !!current.x === deleted || expected && !sameTx(current, expected)) return '這筆紀錄在另一頁有變動，請關閉後重新確認';
    if (!deleted && repeated(tx, current)) return `${current.id} 在 ${current.d} 已有相同的${TYPES[current.t]}紀錄，沒有復原。請先核對交易紀錄。`;
    const now = Date.now(), next = tx.map(t => t.id === current.id ? { ...t } : t), row = next.find(t => t.i === i);
    row.u = now;
    if (deleted) {
      row.x = 1;
      if (row.t === 'buy') {
        const first = live(next).find(t => t.id === row.id && t.t === 'buy');
        for (const t of next) {
          if (t.id === row.id && !t.x && t.t === 'split' && t.n === AUTO && (!first || first.d >= t.d)) {
            t.x = 1; t.u = now;
          }
        }
      }
    } else delete row.x;
    const affected = t => t.id === row.id, bad = oversoldAfter(tx.filter(affected), next.filter(affected));
    if (bad) return `${deleted ? '刪除' : '復原'}會讓 ${bad.id} 在 ${bad.d} 的賣出超過當時持股。請先核對當天的交易。`;
    if (!store.set('tx', next)) return '瀏覽器不允許儲存，交易未更動';
    mine.settle(current.id);
    return '';
  },
  drop(i) { return !this.changeDeleted(i, true); },
  back(i, expected) { return !this.changeDeleted(i, false, expected); },
  fees: () => ({ ...FEES, ...store.get('fee', {}) }), feeOf: t => feeOf(t, mine.fees()),
  memo: id => store.get('memo', {})[id] || {}, setMemo(id, o) { const m = store.get('memo', {}); m[id] = { ...m[id], ...o, u: Date.now() }; return store.set('memo', m); },
  // 賣光之後把計畫收進 old，重新買進時會再問一次；那筆賣出刪掉或改成沒賣光，就放回來
  settle(id) {
    const all = store.get('memo', {}), m = all[id]; if (!m) return; const r = mine.calc(), h = r.hold.find(x => x.id === id), ends = r.closed.filter(c => c.id === id && c.end), last = ends.at(-1), past = m.old || [], now = m.stop || m.target || m.why || m.s, on = u => new Date((u || 0) + 288e5).toISOString().slice(0, 10), put = o => { all[id] = { ...o, u: Date.now() }; store.set('memo', all); };
    if (now && last && (m.u || 0) <= (mine.tx().find(t => t.i === last.i)?.u || 0) && (!h || h.first >= last.d && on(m.u) <= last.d)) put({ stop: null, target: null, s: '', why: '', old: [...past, { i: last.i, d: last.d, stop: m.stop || null, target: m.target || null, s: m.s || '', why: m.why || '' }].slice(-10) });
    else if (h && !now && past.length && !ends.some(c => c.i === past.at(-1).i)) { const { i: _, d: __, ...p } = past.at(-1); put({ ...p, old: past.slice(0, -1) }); }
  },
  // 一筆賣出當時用的計畫：那一段已經賣光的收在 old，還沒賣光的就是現在這份
  planOf(c) { const m = mine.memo(c.id); return (m.old || []).find(o => o.d > c.d || o.d === c.d && o.i >= c.i) || m; },
  rules: () => ({ ...RULES, ...store.get('rules', {}) }), cap: () => +store.get('cap', 0) || 0,
  notes: k => store.get('notes', []).filter(x => !x.x && (!k || x.k === k)).sort((a, b) => a.d < b.d ? 1 : a.d > b.d ? -1 : a.i < b.i ? 1 : -1), putNote(o) { return put('notes', store.get('notes', []), { ...o, i: o.i || newId(), u: Date.now() }); }, dropNote(i) { const o = store.get('notes', []).find(x => x.i === i); return !!o && put('notes', store.get('notes', []), { ...o, x: 1, u: Date.now() }); },
  calc: () => calc(mine.tx()),
  has: id => mine.calc().hold.some(h => h.id === id),
  // 一檔的持股，手上有它的 K 線時用。還沒補記的分割先照新的股數算；cuts：還沒補記的
  own(id, K, asOf) { const tx = mine.tx().filter(t => t.id === id), cuts = missing(tx, {}, asOf, store.get('skip', []), { [id]: K }); return { h: calc(withCuts(tx, cuts)).hold[0] || null, cuts }; },
};
// 整本帳。買進之後才分割或減資、又還沒補記的，先照新的股數算：不然賺錢的股票會變成大賠，健檢也會叫人賣。cuts：還沒補記的
export async function ledger(by) {
  const tx = mine.tx(), M = await load('market').catch(() => null), first = {}; for (const t of live(tx)) if (t.t === 'buy') first[t.id] ??= t.d;
  const late = Object.keys(first).filter(id => by[id]?.sp?.some(s => s[0] > first[id])), K = Object.fromEntries(await Promise.all(late.map(async id => [id, await loadK(fileOf(id)).catch(() => null)])));
  const cuts = late.length ? missing(tx, {}, M?.asOf || '', store.get('skip', []), K) : [], T = withCuts(tx, cuts); return { ...calc(T), tx: T, cuts, M };
}
// 目前持股加上現價、計畫與總表資料。deep＝另外讀 K 線算「最多曾賺多少」
export async function holdings(by, { deep = false, themes = [] } = {}) {
  const r = await ledger(by), M = r.M, fx = M?.indices.find(x => x.k === 'TWD')?.c || 32, gain = dayGain(r.tx, by, M?.asOf || ''), rows = value(r.hold, by, { fx, fees: mine.fees(), gain, asOf: M?.asOf }), day = Object.entries(gain).reduce((s, [id, v]) => s + v * (/^\d/.test(id) ? 1 : fx), 0);
  // 最多曾經賺多少，和損益用同一把尺（扣掉買賣的手續費和稅），同一張卡上才不會有兩種報酬率
  const top = (h, k) => { const p = k ? peak(h, k.bars, k.factor, k.sp) : null; return p && { ...p, pct: ((1 + h.pnlPct / 100) * (1 + p.pct / 100) / (1 + p.now / 100) - 1) * 100, now: h.pnlPct }; };
  const K = deep ? await Promise.all(rows.map(h => loadK(fileOf(h.id)).catch(() => null))) : [], D = deep ? await Promise.all(rows.map(h => load('s/' + fileOf(h.id)).catch(() => null))) : [], grp = {}; for (const t of themes) for (const x of t.members) grp[x.id] ??= t.name;
  return { ...r, fx, K, D, day, rows: rows.map((h, i) => { const s = by[h.id] || {}, m = mine.memo(h.id), us1 = !/^\d/.test(h.id), etf = /^00/.test(h.id) || s.g === 'etf' && !s.lev; return { ...h, name: s.name || h.id, group: etf ? 'ETF' : us1 ? '美股' + (s.g && s.g !== 'etf' ? s.ind : '') : grp[h.id] || s.ind || '其他', stop: m.stop || null, target: m.target || null, plan: m, w: s.w || '', tr: s.tr || '', ...(q => ({ ok2: q ? q.pass : null, why2: q?.why || '' }))(etf || us1 || !s.name ? null : qualify(rowFund(s))), cyc: !etf && !us1 && !!s.name && rowCyclic(s), etf, us: us1, amt: s.amt ?? null, act: s.act, trail: D[i]?.a?.levels?.trail ?? null, stopHint: D[i]?.a?.levels?.stop ?? s.stop ?? null, peak: top(h, K[i]), row: s }; }).sort((a, b) => b.value - a.value) };
}
