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
// 沒有成交的日子（量 0、價格沿用前一天）：還原價也沿用前一個成交日。減資停牌期間，來源常把還原點放在停牌的第一天，會變成假的漲跌。
// 還沒恢復交易的不動，最後一天的還原價才會等於現價。沒有需要修正時回傳 null
export function still(bars, adj) {
  let out = null; const flat = i => { const r = bars[i]; return !(r[5] > 0) && r[1] === r[4] && r[2] === r[4] && r[3] === r[4] && Math.abs(r[4] / bars[i - 1][4] - 1) < 1e-4; };
  for (let i = 1; i < bars.length; i++) { if (!flat(i)) continue; let j = i; while (j + 1 < bars.length && flat(j + 1)) j++; if (j === bars.length - 1) break; for (let k = i; k <= j; k++) if (adj[k] !== adj[i - 1]) { out ??= adj.slice(); out[k] = adj[i - 1]; } i = j; }
  return out;
}
// 還原後一天的漲跌不該超過漲跌停（留 0.6% 給檔位）。回傳第一個可疑的日期；from：從哪天之後開始看（上市前五天沒有漲跌幅限制）。
// 平常一天不到 20 張的股票不看：沒有成交時，隔天的參考價會照掛單調整，超過 10% 是正常的
const LIMIT = 0.106, sane = r => r > 0 && Math.abs(r - 1) <= LIMIT;
export function suspect(b, from = '') {
  let vol = 0; for (let i = 1; i < b.bars.length; i++) { vol += b.bars[i - 1][5] - (i > 20 ? b.bars[i - 21][5] : 0); if (b.bars[i][0] > from && vol / Math.min(i, 20) >= 20e3 && !sane(b.adj[i] / b.adj[i - 1])) return b.bars[i][0]; } return null;
}
// 用官方逐日成交（rows，沒有還原）重建歷史：補上漏掉的日子、換掉假平盤、修正還原錯誤。refs：{ 日期: 官方參考價 ÷ 前一天收盤 }，除權息、減資、分割都算
// 有完整的官方除權息表時（full），沒列在表上、原價又沒超過漲跌停的日子就是沒有除權息，不管來源怎麼說；沒有表時先看來源的，來源超過漲跌停而原價沒有，才當作來源弄錯
export function rebuild(b, rows, refs = {}, full = false) {
  if (rows.length < 2) return b; const n = rows.length, from = rows[0][0], to = rows[n - 1][0], Y = new Map(b.bars.map((r, i) => [r[0], [b.adj[i] / r[4], r[4], r[5]]])), own = new Array(n).fill(null), F = new Array(n), ev = Object.entries(refs).filter(e => e[1] > 0);
  // 來源認為的還原係數（以官方原價為準）。來源會先除掉分割，所以要乘上兩邊的價差倍數；假平盤的價格是前一天的，倍數也沿用前一天
  for (let i = 0, k = null; i < n; i++) { const y = Y.get(rows[i][0]); if (!y) continue; if (y[2] > 0 || !(rows[i][5] > 0)) k = y[1] / rows[i][4]; if (k != null) own[i] = y[0] * k; }
  const tail = b.bars.findIndex(r => r[0] > to), post = tail < 0 ? b.bars.length : tail; F[n - 1] = own[n - 1] ?? (tail >= 0 ? b.adj[tail] / b.bars[tail][4] : 1); let late = F[n - 1];
  for (let i = n - 1; i > 0; i--) {
    const y = own[i - 1], raw = rows[i][4] / rows[i - 1][4], ref = ev.reduce((p, e) => e[0] > rows[i - 1][0] && e[0] <= rows[i][0] ? (p || 1) * e[1] : p, 0); let g = y == null ? 1 : y / late; if (Math.abs(g - 1) < 1.5e-3) g = 1;
    if (ref > 0) g = ref; else if (sane(raw) && (full || !sane(raw / g))) g = 1; F[i - 1] = F[i] * g; if (y != null) late = y;
  }
  // 停牌或整天沒有成交的日子留著，價格和還原係數沿用前一個成交日
  const R = new Map(rows.map((r, i) => [r[0], i])), quiet = b.bars.filter(r => !(r[5] > 0) && r[0] > from && r[0] < to && !R.has(r[0])).map(r => r[0]), bars = [], adj = []; let at = 0;
  for (const d of [...R.keys(), ...quiet].sort()) { const i = R.get(d); if (i != null) at = i; const r = rows[at], c = r[4]; bars.push(i != null ? r : [d, c, c, c, c, 0]); adj.push(c * F[at]); }
  const pre = b.bars.findIndex(r => r[0] >= from), head = pre > 0 ? pre : 0, k = own[0] ? F[0] / own[0] : 1;
  return { bars: [...b.bars.slice(0, head), ...bars, ...b.bars.slice(post)], adj: [...b.adj.slice(0, head).map(v => v * k), ...adj, ...b.adj.slice(post)] };
}
// 已經用官方資料重建過的，之後重抓來源時只接最新的部分和新的還原係數，不讓來源的舊錯誤蓋回去
export function carry(fresh, old) {
  const at = new Map(fresh.bars.map((r, i) => [r[0], i])), i = old.bars.findLastIndex(r => at.has(r[0]) && r[5] > 0 && fresh.bars[at.get(r[0])][5] > 0); if (i < 0) return fresh; const j = at.get(old.bars[i][0]), k = fresh.adj[j] / old.adj[i];
  return { bars: [...old.bars.slice(0, i + 1), ...fresh.bars.slice(j + 1)], adj: [...old.adj.slice(0, i + 1).map(v => v * k), ...fresh.adj.slice(j + 1)] };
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
// 歷年配息 [[日期, 現金, 配股比例], …] 來自 Yahoo，偶爾多出不存在的配股、把減資退回的股款當成股利，或金額被錯誤的分割縮小。
// 有官方參考價（ex：{ 日期: 參考價 ÷ 前一天收盤 }）時以官方為準：前一天收盤 − 參考價＝股利合計。from 是掛牌日，之前（興櫃）官方表沒有，照原樣留著；upto 是官方資料涵蓋到哪一天
export function fixDiv(dv, ex, bars, { from = '', upto = '' } = {}) {
  if (!dv || !ex) return dv; const at = new Map(bars.map((b, i) => [b[0], i]));
  return dv.map(r => {
    const [d, cash, st] = r, i = at.get(d), c = i > 0 ? bars[i - 1][4] : 0; if (d < from || d > upto || !c) return r; if (!ex[d]) return [d, 0, 0]; const sum = c * (1 - ex[d]);
    if (!st || Math.abs(sum - cash) < 0.02) return [d, Math.abs(sum - cash) < 0.02 ? cash : Math.max(0, +sum.toFixed(2)), 0];
    const s = (c - cash) / (c * ex[d]) - 1; return [d, cash, Math.abs(s - st) < 0.003 ? st : s > 0.003 ? +s.toFixed(4) : 0];
  }).filter(r => r[1] || r[2]);
}
