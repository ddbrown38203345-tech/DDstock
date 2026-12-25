// 個股歷史的整理：補上官方最新一根、刪掉休市日的假 K 棒、找出漏掉的日子、除權息調整、籌碼與財報接續。全部是純函式，方便測試。
// b＝{ bars: [[日期, 開, 高, 低, 收, 量], …], adj: [還原後收盤, …] }

// 除權息後的參考價 ÷ 前一天收盤（和交易所公式相同）。e：{ cash 現金股利, stock 每股配股, sub 每股可認購, price 認購價 }
export const exFactor = (prev, e) => { const s = e.stock > 5 ? e.stock / 1000 : e.stock || 0, r = e.sub && e.price ? e.sub : 0, ref = (prev - (e.cash || 0) + r * (e.price || 0)) / (1 + s + r); return ref > 0 && ref < prev ? ref / prev : 1; };

// 只留交易日曆裡有的日子（颱風停市那天，Yahoo 會多塞一根沒有成交的 K 棒）。日曆開始之前的日子無從檢查，保留
export function tidy(b, cal) { const set = new Set(cal), from = cal[0], keep = b.bars.map(r => r[4] > 0 && (r[0] < from || set.has(r[0]))); return { bars: b.bars.filter((_, i) => keep[i]), adj: b.adj.filter((_, i) => keep[i]) }; }

// 用證交所／櫃買的官方收盤補上或更正最後一根
export function withQuote(b, q) {
  if (!q?.date || !b.bars.length) return b; const last = b.bars.at(-1), row = [q.date, q.o, q.h, q.l, q.c, q.v];
  if (q.date > last[0]) return { bars: [...b.bars, row], adj: [...b.adj, q.c] };
  if (q.date === last[0]) return { bars: [...b.bars.slice(0, -1), row], adj: [...b.adj.slice(0, -1), q.c] };
  return b;
}
// 從 from 之後，交易日曆有、但這檔沒有的日子
export function holes(b, cal, from) { if (!b.bars.length) return []; const have = new Set(b.bars.map(r => r[0])), s = from > b.bars[0][0] ? from : b.bars[0][0]; return cal.filter(d => d > s && !have.has(d)); }
// 補進漏掉的日子；還原係數沿用後一根的
export function patch(b, rows) {
  const have = new Set(b.bars.map(r => r[0])), add = rows.filter(r => r[4] > 0 && r[0] > b.bars[0][0] && !have.has(r[0])); if (!add.length) return b;
  const all = [...b.bars.map((r, i) => [r, b.adj[i] / r[4]]), ...add.map(r => [r, null])].sort((x, y) => x[0][0] < y[0][0] ? -1 : 1);
  for (let i = all.length - 1, f = 1; i >= 0; i--) { if (all[i][1] == null) all[i][1] = f; else f = all[i][1]; }
  return { bars: all.map(x => x[0]), adj: all.map(x => x[0][4] * x[1]) };
}
// 重新抓的歷史若少了以前有的日子，把以前的補回來
export const keepOld = (fresh, old) => old ? patch(fresh, old.bars) : fresh;
// 來源還沒反映除權息時，用官方公告自己算
export function applyEx(b, events = []) {
  let adj = b.adj; for (const e of events) { const i = b.bars.findIndex(r => r[0] >= e.date); if (i < 1) continue; const p = b.bars[i - 1][4], f = exFactor(p, e), now = (adj[i - 1] / p) / (adj[i] / b.bars[i][4]); if (f < 0.9985 && Math.abs(now - 1) < 5e-4) adj = adj.map((v, k) => k < i ? v * f : v); }
  return { bars: b.bars, adj };
}
// 價格一天跳動超過漲跌幅限制，代表有分割、減資或除權沒有還原，需要重抓
// 來源漏掉分割或面額變更時，股價會一天變成幾分之一。台股一天最多漲跌 10%，所以差距接近整數倍就當成分割，把更早的還原價一起調整。
// 回傳修正後的還原價；沒有需要修正時回傳 null。NICE：常見的分割與面額變更倍數
const NICE = [2, 3, 4, 5, 8, 10, 20, 25, 40, 50, 100];
export function unsplit(bars, adj) {
  let k = 1, hit = false; const out = adj.slice();
  for (let i = bars.length - 1; i > 0; i--) { out[i] = adj[i] * k; const r = adj[i] / adj[i - 1], x = r < 1 ? 1 / r : r, n = NICE.filter(v => Math.abs(x / v - 1) <= 0.12).sort((a, b) => Math.abs(x / a - 1) - Math.abs(x / b - 1))[0] || Math.round(x); if (n >= 2 && Math.abs(x / n - 1) <= 0.12) { k *= r < 1 ? 1 / n : n; hit = true; } }
  out[0] = adj[0] * k; return hit ? out : null;
}
export const jumped = (b, n = 5) => b.bars.slice(-n - 1).some((r, i, a) => i && Math.abs(r[4] / a[i - 1][4] - 1) > 0.115);

// 接上新的逐日資料（第一欄是日期），同日以新的為準，只留最近 max 筆
export function mergeRows(old = [], add = [], max = 500) { const m = new Map(old.map(r => [r[0], r])); for (const r of add) m.set(r[0], r); return [...m.values()].sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0).slice(-max); }

// 月營收歷史接上最新公布的一個月（OpenAPI 同時提供上月與去年同月，可以多補兩點）
export function mergeRev(hist = [], r) {
  const m = new Map(hist); if (r?.ym && r.rev > 0) { const y = +r.ym.slice(0, -2) + 1911, k = +r.ym.slice(-2); m.set(y * 100 + k, r.rev); if (r.mom != null && r.mom > -100) { const p = k === 1 ? (y - 1) * 100 + 12 : y * 100 + k - 1; if (!m.has(p)) m.set(p, r.rev / (1 + r.mom / 100)); } if (r.yoy != null && r.yoy > -100 && !m.has((y - 1) * 100 + k)) m.set((y - 1) * 100 + k, r.rev / (1 + r.yoy / 100)); }
  return [...m].sort((a, b) => a[0] - b[0]).slice(-60);
}
// 單季損益接上最新一季：OpenAPI 給的是今年累計，要扣掉前幾季才是單季；前幾季不齊就不硬算
export function mergeFin(hist = [], e, ratio) {
  const m = new Map(hist.map(r => [r[0], r])); if (!e?.year || !e.q) return [...m.values()]; const y = e.year + 1911, k = y * 10 + e.q; if (m.has(k)) return [...m.values()].sort((a, b) => a[0] - b[0]);
  const prev = Array.from({ length: e.q - 1 }, (_, i) => m.get(y * 10 + i + 1)); if (prev.some(p => !p)) return [...m.values()].sort((a, b) => a[0] - b[0]);
  const sub = (v, i) => v == null || prev.some(p => p[i] == null) ? null : v - prev.reduce((s, p) => s + p[i], 0), gross = e.sales != null && ratio?.gm != null ? e.sales * ratio.gm / 100 : null;
  const eps = sub(e.eps, 5); m.set(k, [k, sub(e.sales, 1), sub(gross, 2), sub(e.opIncome, 3), sub(e.netIncome, 4), eps == null ? null : Math.round(eps * 100) / 100]); return [...m.values()].sort((a, b) => a[0] - b[0]).slice(-24);
}
