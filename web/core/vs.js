// 個股比較：把幾檔的走勢放在同一個起點、比每一項數字誰比較好。純函式，瀏覽器與測試共用。

// list：[{ id, bars }]，bars 是還原後的日 K；從 from 那天開始算漲跌幾 %
// 以第一檔的交易日為準，別的市場沒開盤就沿用前一天；比較晚上市的從它自己的第一天開始算（late＝那一天）
export function align(list, from) {
  const D = list[0]?.bars.filter(b => b[0] >= from).map(b => b[0]) || []; if (D.length < 2) return null;
  const S = list.map(({ id, bars }) => {
    let j = -1, base = null, top = 0, dd = 0, late = null;
    const v = D.map(d => { while (j + 1 < bars.length && bars[j + 1][0] <= d) j++; if (j < 0) return null; const p = bars[j][4]; if (base == null) { base = p; if (d > D[0]) late = d; } top = Math.max(top, p); dd = Math.min(dd, p / top - 1); return (p / base - 1) * 100; });
    return { id, v, ret: v.at(-1), dd: dd * 100, late };
  });
  return { rows: D.map((d, i) => [d, ...S.map(s => s.v[i])]), stat: S.map(({ v, ...s }) => s) };
}
// 近 n 天每天漲跌的數列，日期對齊，給「走勢有多像」用。list：還原後日 K 的陣列
export function daily(list, n = 120) {
  if (!list.length) return []; const D = list[0].slice(-n - 1).map(b => b[0]);
  return list.map(a => { const c = new Map(a.slice(-n * 2).map(b => [b[0], b[4]])); let p = null; return D.map(d => p = c.get(d) ?? p).map((v, i, q) => i ? (v && q[i - 1] ? v / q[i - 1] - 1 : 0) : null).slice(1); });
}
// 哪幾檔的數字最好：dir 1＝越大越好、-1＝越小越好、0＝不比。都一樣或只有一檔有數字時不標
export function best(vals, dir) {
  const a = vals.filter(v => v != null && Number.isFinite(v)); if (!dir || a.length < 2) return vals.map(() => false); const t = dir > 0 ? Math.max(...a) : Math.min(...a); return a.every(v => v === t) ? vals.map(() => false) : vals.map(v => v === t);
}
// 網址裡的「2330,2454」→ 代號清單：只留認得的，不重複，最多 max 檔
export const parseIds = (s, ok, max = 4) => [...new Set(String(s || '').split(',').map(x => x.trim().toUpperCase()).filter(x => x && ok(x)))].slice(0, max);
// 同類裡市值最大的幾檔，不含自己：先找同族群，沒有族群就找同產業。rows：總表
export function peers(r, rows, k = 2) {
  const th = (r?.th || '').split(' ').filter(Boolean)[0], same = th ? x => (x.th || '').split(' ').includes(th) : r?.ind && r.ind !== 'ETF' ? x => x.ind === r.ind : null;
  return same ? rows.filter(x => x.id !== r.id && same(x)).sort((a, b) => (b.cap || 0) - (a.cap || 0)).slice(0, k).map(x => x.id) : [];
}
