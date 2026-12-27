// 個股歷史的整理：補上官方最新一根、刪掉休市日的假 K 棒、找出漏掉的日子、除權息調整、籌碼與財報接續。全部是純函式，方便測試。
// b＝{ bars: [[日期, 開, 高, 低, 收, 量], …], adj: [還原後收盤, …], sp: [[分割或減資的日期, 價格變成幾倍], …] }
// 價格一律是「現在的股數」：分割與減資之前的價格換算過，現金股利和配股不動（算在還原價裡）
import { reportMonth, reportQuarter } from './company-open.mjs';
import { later, epsK, dayNo, dayStr } from '../web/core/kbars.js';
// 第 i 天是不是沒有成交：沒有量，價格也和前一天一樣（來源漏了量、但收盤價有變的不算；整檔都沒有量的，例如指數，也不算）
export const idle = bars => { const live = bars.some(r => r[5] > 0); return i => live && i > 0 && !(bars[i][5] > 0) && bars[i][4] === bars[i - 1][4]; };
const times = (r, k) => k === 1 ? r : [r[0], r[1] * k, r[2] * k, r[3] * k, r[4] * k, r[5] / k];
// 兩份分割清單合成一份：前後半個月內是同一件事，以第一份為準
export const addSp = (known = [], more = []) => [...known, ...more.filter(s => !known.some(o => Math.abs(Date.parse(o[0]) - Date.parse(s[0])) < 15 * 864e5))].sort((a, b) => a[0] < b[0] ? -1 : 1);
// 官方逐日成交是當天的原價，換算成現在的股數
export const toNow = (rows, sp) => sp?.length ? rows.map(r => times(r, later(sp, r[0]))) : rows;

// 除權息後的參考價 ÷ 前一天收盤（和交易所公式相同）。e：{ cash 現金股利, stock 每股配股, sub 每股可認購, price 認購價 }
export const exFactor = (prev, e) => { const s = e.stock > 5 ? e.stock / 1000 : e.stock || 0, r = e.sub && e.price ? e.sub : 0, ref = (prev - (e.cash || 0) + r * (e.price || 0)) / (1 + s + r); return ref > 0 && ref < prev ? ref / prev : 1; };

// 只留交易日曆裡有的日子（颱風停市那天，Yahoo 會多塞一根沒有成交的 K 棒）。日曆開始之前的日子無從檢查，保留
export function tidy(b, cal) { const set = new Set(cal), from = cal[0], keep = b.bars.map(r => r[4] > 0 && (r[0] < from || set.has(r[0]))); return { bars: b.bars.filter((_, i) => keep[i]), adj: b.adj.filter((_, i) => keep[i]) }; }

// 存在快取裡的歷史再清一次：第一次抓的時候如果剛好沒有官方日曆，停市日的假 K 棒會一直留著，之後重抓又被當成「以前有的日子」補回來。
// 只刪日曆範圍內、沒有開市、又沒有量的；沒有要刪的回傳 null
export function ghosts(bars, cal) { if (!cal?.length) return null; const set = new Set(cal), a = cal[0], z = cal.at(-1), keep = bars.map(r => r[0] < a || r[0] > z || set.has(r[0]) || r[5] > 0); return keep.every(Boolean) ? null : keep; }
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
// 兩份歷史最後一個都有成交的日子 [在 fresh 的位置, 在 old 的位置, 價格差幾倍]；上次之後又分割過，倍數就不是 1
const meet = (fresh, old) => { const at = new Map(fresh.bars.map((r, i) => [r[0], i])), i = old.bars.findLastIndex(r => at.has(r[0]) && r[5] > 0 && fresh.bars[at.get(r[0])][5] > 0); if (i < 0) return null; const j = at.get(old.bars[i][0]), q = fresh.bars[j][4] / old.bars[i][4]; return [j, i, Math.abs(q - 1) > 0.02 ? q : 1]; };
// 重新抓的歷史若少了以前有的日子，把以前的補回來
export const keepOld = (fresh, old) => { const m = old && meet(fresh, old); return m ? patch(fresh, old.bars.map(r => times(r, m[2]))) : fresh; };
// 除權息日期一天一天累積。還沒到的日子以最新預告為準：改期之後，舊的那天不能留著，不然會還原兩次
export const mergeEx = (old = [], fresh, last) => [...new Map([...old.filter(e => e.date <= last || fresh.some(x => x.date === e.date)), ...fresh].map(e => [e.date, e])).values()];
// 來源還沒反映除權息時，用官方公告自己算
export function applyEx(b, events = []) {
  let adj = b.adj; for (const e of events) { const i = b.bars.findIndex(r => r[0] >= e.date); if (i < 1) continue; const p = b.bars[i - 1][4], f = exFactor(p, e), now = (adj[i - 1] / p) / (adj[i] / b.bars[i][4]); if (f < 0.9985 && Math.abs(now - 1) < 5e-4) adj = adj.map((v, k) => k < i ? v * f : v); }
  return { bars: b.bars, adj };
}
// 價格一天跳動超過漲跌幅限制，代表有分割、減資或除權沒有還原，需要重抓
// 來源漏掉分割或面額變更時，股價會一天變成幾分之一。台股一天最多漲跌 10%，所以差距接近整數倍就當成分割，把更早的還原價一起調整。
// 掛牌前（興櫃）沒有漲跌幅限制，一天漲一倍可能是真的，來源也常有好幾個月的假平線，所以只認停牌 3 到 15 天之後的
// 整根 K 線也要落在那個倍數附近：國外成分的 ETF 沒有漲跌幅限制，盤中真的可能漲一倍、跌一半（00887 在 2024 年 10 月）。
// 幾天之內跳過去又跳回來，是來源那幾天的價格寫錯，不是分割：價格照倍數改回來，成交量不動；那幾天沒有成交的，沿用前一天。超過 100 倍的也不是分割，只改價格，不列進 sp
// 回傳修正後的 { bars, adj, sp }；沒有需要修正時回傳 null。NICE：常見的分割與面額變更倍數
const NICE = [2, 3, 4, 5, 8, 10, 20, 25, 40, 50, 100];
// 中間斷了一年以上（離開市場、重新登錄興櫃）：以前的價格和現在無關，只留後面那段。回傳從第幾根開始
export function lately(bars) { let a = 0; for (let i = 1; i < bars.length; i++) if (Date.parse(bars[i][0]) - Date.parse(bars[i - 1][0]) > 366 * 864e5) a = i; while (a && a < bars.length - 1 && !(bars[a][5] > 0)) a++; return a; }
export function unsplit(bars, adj, listed = '') {
  let k = 1, p = 1; const A = adj.slice(), B = bars.slice(), ev = [], fits = (i, g) => { const q = bars[i - 1][4] * g; return bars[i][2] / q < 1.15 && bars[i][3] / q > 0.85; }, halt = i => { let n = 0; for (let j = i - 1; j > 0 && !(bars[j][5] > 0) && bars[j][4] === bars[j - 1][4]; j--) n++; return n >= 3 && n <= 15; };
  for (let i = bars.length - 1; i > 0; i--) { A[i] = adj[i] * k; B[i] = times(bars[i], p); const r = adj[i] / adj[i - 1], x = r < 1 ? 1 / r : r, n = NICE.filter(v => Math.abs(x / v - 1) <= 0.12).sort((a, b) => Math.abs(x / a - 1) - Math.abs(x / b - 1))[0] || Math.round(x); if (!(n >= 2 && Math.abs(x / n - 1) <= 0.12)) continue;
    const g = r < 1 ? 1 / n : n, c = bars[i][4] / bars[i - 1][4], raw = Math.abs(Math.log(c / g)) < Math.abs(Math.log(c)); if (halt(i) || bars[i][0] >= listed && (!raw || fits(i, g))) { k *= g; if (raw) { p *= g; ev.unshift([i, g]); } } }
  A[0] = adj[0] * k; B[0] = times(bars[0], p); if (k === 1 && !ev.length) return null;
  for (let j = 0; j < ev.length - 1;) {
    const [i, g] = ev[j], [e, h] = ev[j + 1]; if (e - i > 5 || Math.abs(g * h - 1) > 1e-6) { j++; continue; } const c = B[i - 1][4];
    for (let x = i; x < e; x++) if (bars[x][5] > 0) B[x] = [...B[x].slice(0, 5), B[x][5] * h]; else { B[x] = [bars[x][0], c, c, c, c, 0]; A[x] = A[i - 1]; } ev.splice(j, 2);
  }
  return { bars: B, adj: A, sp: ev.filter(([, g]) => g <= 100 && g >= 0.01).map(([i, g]) => [bars[i][0], g]) };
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
// 有完整的官方除權息表時（full），沒列在表上、原價又沒超過漲跌停的日子就是沒有除權息，不管來源怎麼說（分割與減資是另一張表，採用了就照來源的算）；沒有表時先看來源的，來源超過漲跌停而原價沒有，才當作來源弄錯
// 最後換算成現在的股數。sp：可能的分割與減資，幅度大的要和官方原價的跳動對得上才採用（減資退還現金、當天又跌停時，跳動會比倍數小很多，但一定超過漲停）
// listed：掛牌日。掛牌前（興櫃）沒有漲跌停、官方表也沒有列，所以除權息照來源的還原係數，不看兩邊的價差：興櫃交易到下午三點，來源常只記到一點半，
// 六成的日子會差 1% 到 5%，當成股價調整就會越積越多；整段都差同一個倍數的是現金增資，和掛牌後一樣不調整。剛掛牌的十天也沒有漲跌停可以核對，只看官方表
export function rebuild(b, rows, refs = {}, full = false, sp = [], listed = '') {
  if (rows.length < 2) return b; const real = sp.filter(([d, m]) => { const i = rows.findIndex(r => r[0] >= d), c = i > 0 ? rows[i][4] / rows[i - 1][4] : m; return Math.abs(Math.log(m)) < 0.2 || Math.abs(Math.log(c / m)) < Math.abs(Math.log(c)) || !sane(c) && c > 1 === m > 1; }), now = rows.map(r => later(real, r[0])), n = rows.length, from = rows[0][0], to = rows[n - 1][0], Y = new Map(b.bars.map((r, i) => [r[0], [b.adj[i] / r[4], r[4], r[5]]])), own = new Array(n).fill(null), F = new Array(n), ev = Object.entries(refs).filter(e => e[1] > 0);
  // 來源認為的還原係數（以官方原價為準）。來源會先除掉分割，所以要乘上兩邊的價差倍數；假平盤的價格是前一天的，倍數也沿用前一天
  const on = rows.findIndex(r => r[0] >= listed), early = listed < from ? 0 : on < 0 ? n : on + 10;
  for (let i = 0, k = null; i < n; i++) { const y = Y.get(rows[i][0]); if (!y) continue; if (i < early) k = now[i]; else if (y[2] > 0 || !(rows[i][5] > 0)) k = y[1] / rows[i][4]; if (k != null) own[i] = y[0] * k; }
  const tail = b.bars.findIndex(r => r[0] > to), post = tail < 0 ? b.bars.length : tail; F[n - 1] = own[n - 1] ?? (tail >= 0 ? b.adj[tail] / b.bars[tail][4] : 1); let late = F[n - 1];
  for (let i = n - 1; i > 0; i--) {
    const y = own[i - 1], raw = rows[i][4] / rows[i - 1][4], ref = ev.reduce((p, e) => e[0] > rows[i - 1][0] && e[0] <= rows[i][0] ? (p || 1) * e[1] : p, 0); let g = y == null ? 1 : y / late; if (Math.abs(g - 1) < 1.5e-3) g = 1;
    if (ref > 0) g = ref; else if (now[i - 1] === now[i] && rows[i][0] >= listed && (i < early ? full : sane(raw) && (full || !sane(raw / g)))) g = 1; F[i - 1] = F[i] * g; if (y != null) late = y;
  }
  // 停牌或整天沒有成交的日子留著，價格和還原係數沿用前一個成交日
  const R = new Map(rows.map((r, i) => [r[0], i])), quiet = b.bars.filter(r => !(r[5] > 0) && r[0] > from && r[0] < to && !R.has(r[0])).map(r => r[0]), bars = [], adj = []; let at = 0;
  for (const d of [...R.keys(), ...quiet].sort()) { const i = R.get(d); if (i != null) at = i; const r = times(rows[at], now[at]), c = r[4]; bars.push(i != null ? r : [d, c, c, c, c, 0]); adj.push(rows[at][4] * F[at]); }
  // 比官方更早的日子留著來源的。掛牌前兩邊的價格可能整段差一個倍數（現金增資），用最早 15 天的中位數接起來
  const pre = b.bars.findIndex(r => r[0] >= from), head = pre > 0 ? pre : 0, gap = rows.slice(0, 15).flatMap((r, i) => Y.has(r[0]) ? [Y.get(r[0])[1] / r[4] / now[i]] : []).sort((x, y) => x - y), lv = early && gap[gap.length >> 1] || 1, k = (own[0] ? F[0] / own[0] : 1) / lv;
  return { bars: [...b.bars.slice(0, head).map(r => lv === 1 ? r : [r[0], ...r.slice(1, 5).map(v => v / lv), r[5]]), ...bars, ...b.bars.slice(post)], adj: [...b.adj.slice(0, head).map(v => v * k), ...adj, ...b.adj.slice(post)], sp: real };
}
// 已經用官方資料重建過的，之後重抓來源時只接最新的部分和新的還原係數，不讓來源的舊錯誤蓋回去；最後幾天來源剛好漏掉的，留著原本官方的
export function carry(fresh, old) {
  const m = meet(fresh, old); if (!m) return fresh; const [j, i, q] = m, k = fresh.adj[j] / old.adj[i];
  return patch({ bars: [...old.bars.slice(0, i + 1).map(r => times(r, q)), ...fresh.bars.slice(j + 1)], adj: [...old.adj.slice(0, i + 1).map(v => v * k), ...fresh.adj.slice(j + 1)] }, old.bars.slice(i + 1).map(r => times(r, q)));
}
// 還原係數往回看只會變小：每次除權息，都讓更早的價格打折。往回變大，代表漏掉了分割或減資，或把兩邊收盤價算法的差異當成股價調整。回傳最近的那一天
export function climbs(b) { let f = 1; for (let i = b.bars.length - 1; i >= 0; i--) { const g = b.adj[i] / b.bars[i][4]; if (i < b.bars.length - 1 && g / f > 1.01) return b.bars[i + 1][0]; f = g; } return null; }
export const jumped = (b, n = 5) => b.bars.slice(-n - 1).some((r, i, a) => i && Math.abs(r[4] / a[i - 1][4] - 1) > 0.115);

// 接上新的逐日資料（第一欄是日期），同日以新的為準，只留最近 max 筆
export function mergeRows(old = [], add = [], max = 500) { const m = new Map(old.map(r => [r[0], r])); for (const r of add) m.set(r[0], r); return [...m.values()].sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0).slice(-max); }

// 月營收歷史接上最新公布的一個月（OpenAPI 同時提供上月與去年同月，可以多補兩點）
export function mergeRev(hist = [], r) {
  const m = new Map(hist), ym = reportMonth(r?.ym);
  if (ym && Number.isFinite(r.rev)) {
    const [y, k] = ym.split('-').map(Number);
    m.set(y * 100 + k, r.rev);
    // 公告可以是零或負。年增、月增的分母可能取絕對值，不能從增減率反推基期正負。
    function fill(key, amount, change) {
      if (Number.isFinite(m.get(key))) return;
      if (Number.isFinite(amount)) m.set(key, amount);
      else if (!r.market && r.rev > 0 && Number.isFinite(change) && change > -100) m.set(key, r.rev / (1 + change / 100)); // 舊快取
    }
    fill(k === 1 ? (y - 1) * 100 + 12 : y * 100 + k - 1, r.previous, r.mom);
    fill((y - 1) * 100 + k, r.yearAgo, r.yoy);
  }
  return [...m].sort((a, b) => a[0] - b[0]).slice(-60);
}
// 單季損益接上最新一季：OpenAPI 給的是今年累計，要扣掉前幾季才是單季；前幾季不齊就不硬算。ev＝分割、減資和全部的配股，shares＝現在的股數
export function mergeFin(hist = [], e, ratio, ev = [], shares) {
  const m = new Map(hist.map(r => [r[0], r])), all = () => [...m.values()].sort((a, b) => a[0] - b[0]); if (!e?.year || !e.q) return all(); const y = e.year + 1911, k = y * 10 + e.q; if (m.has(k)) return all();
  const prev = Array.from({ length: e.q - 1 }, (_, i) => m.get(y * 10 + i + 1)); if (prev.some(p => !p)) return all();
  const sub = (v, i) => v == null || prev.some(p => p[i] == null) ? null : v - prev.reduce((s, p) => s + p[i], 0);
  // 比率表和累計損益表可能先後更新，不能把不同季的數字相乘。舊快取沒有期別。
  const sameQuarter = ratio?.period ? ratio.period === reportQuarter(e) : !ratio?.market;
  const gross = e.sales != null && e.sales !== 0 && ratio?.gm != null && sameQuarter ? e.sales * ratio.gm / 100 : null;
  // 每股盈餘：今年配過股的，累計用的是配股後的股數，前幾季要先換算成同樣的股數才能減
  const base = later(ev, dayStr(dayNo(`${y}-${String(e.q * 3).padStart(2, '0')}-28`) + 32)), f = p => epsK(p, ev, shares) / base, eps = e.eps == null || prev.some(p => p[5] == null) ? null : e.eps - prev.reduce((s, p) => s + p[5] * f(p), 0);
  // 淨利：官方累計含少數股東，歷史只算母公司，不能直接減。用每股盈餘 × 股數推回來，股數取前四季裡每股盈餘最大的那季（四捨五入的影響最小）
  const ref = all().slice(-4).filter(p => p[4] / p[5] > 0).sort((a, b) => Math.abs(b[5]) - Math.abs(a[5]))[0], net = eps != null && ref ? eps * ref[4] / ref[5] / f(ref) : sub(e.netIncome, 4);
  m.set(k, [k, sub(e.sales, 1), sub(gross, 2), sub(e.opIncome, 3), net, eps == null ? null : Math.round(eps * 100) / 100]); return all().slice(-24);
}
// 官方除權息結果表有沒有涵蓋這檔：來源的配息、配股日大半都在表上才採用。對方一時出錯給了空的表，才不會把配息全刪掉
export const trusted = (dv, ex, bars = []) => { const d = (dv || []).filter(r => r[1] > 0 || r[2] > 0), on = onBars(ex, bars), at = to(bars); return d.filter(r => on[at(r[0])]).length >= d.length / 2; };
// 除權息日遇到颱風臨時休市，官方表有時仍寫原定的那天、來源寫恢復交易那天。比對之前都先換成「那天或之後的第一個交易日」
const to = bars => { const D = bars.map(r => r[0]); return d => D.find(x => x >= d) || d; };
export const onBars = (ex, bars) => { const at = to(bars), m = {}; for (const [d, k] of Object.entries(ex || {})) { const t = at(d); m[t] = (m[t] || 1) * k; } return m; };
// 歷年配息 [[日期, 現金, 配股比例, 現金殖利率 %], …] 來自 Yahoo，偶爾多出不存在的配股、把減資退回的股款當成股利，或金額被錯誤的分割縮小。
// 有官方參考價（ex：{ 日期: 參考價 ÷ 前一天收盤 }）時以官方為準：前一天收盤 − 參考價＝股利合計。from 是掛牌日，之前（興櫃）官方表沒有，照原樣留著；upto 是官方資料涵蓋到哪一天
export function fixDiv(dv, ex, bars, { from = '', upto = '', sp = [] } = {}) {
  if (!dv || !ex) return dv; const on = onBars(ex, bars), at = to(bars), used = new Set(dv.map(r => at(r[0]))), gap = (a, b) => Math.abs(Date.parse(a) - Date.parse(b));
  return dv.map(r => {
    const [d0, cash, st] = r; if (d0 < from || d0 > upto || !(bars[0]?.[0] < at(d0))) return r;
    // 來源的日期偶爾差幾天：那天官方沒有、五天內卻有一筆沒人認的，就是同一筆，日期以官方為準
    const day = on[at(d0)] ? at(d0) : Object.keys(on).filter(x => !used.has(x) && gap(x, d0) <= 5 * 864e5).sort((a, b) => gap(a, d0) - gap(b, d0))[0], f = on[day], d = day === at(d0) ? d0 : day;
    const i = bars.findIndex(b => b[0] >= day), c = i > 0 ? bars[i - 1][4] / later(sp, bars[i - 1][0]) : 0; if (!f || !c) return [d0, 0, 0, 0]; const sum = c * (1 - f), row = (v, k) => [d, v, k, Math.round(v / c * 1e5) / 1e3];
    if (!st || Math.abs(sum - cash) < 0.02) return row(Math.abs(sum - cash) < 0.02 ? cash : Math.max(0, +sum.toFixed(2)), 0);
    // 配股比例對、只有現金被除過倍數的，把現金乘回去
    const by = v => (c - v) / (c * f) - 1, s = by(cash), fit = [cash, cash * (1 + st)].find(v => Math.abs(by(v) - st) < 0.003); return fit != null ? row(+fit.toFixed(4), st) : row(cash, s > 0.003 ? +s.toFixed(4) : 0);
  }).filter(r => r[1] || r[2]);
}
// ETF 沒有配股，官方表又完整：照官方的日期一筆一筆列。金額用來源的（日期差幾天算同一筆），對不上或來源沒有的用參考價推算
export function etfDiv(dv, ex, bars, { upto = '', sp = [] } = {}) {
  if (!dv || !ex) return dv; const t = Date.parse, near = d => dv.filter(r => r[1] > 0 && Math.abs(t(r[0]) - t(d)) <= 5 * 864e5).sort((a, b) => Math.abs(t(a[0]) - t(d)) - Math.abs(t(b[0]) - t(d)))[0];
  const rows = Object.entries(onBars(ex, bars)).sort((a, b) => a[0] < b[0] ? -1 : 1).map(([d, k]) => { const i = bars.findIndex(r => r[0] >= d); if (i < 1) return null; const c = bars[i - 1][4] / later(sp, bars[i - 1][0]), sum = c * (1 - k), y = near(d), v = y && Math.abs(y[1] - sum) < 0.02 ? y[1] : +sum.toFixed(2); return v > 0 ? [d, v, 0, Math.round(v / c * 1e5) / 1e3] : null; });
  return [...rows.filter(Boolean), ...dv.filter(r => r[0] > upto)];
}
// 每一次配息，還原價的變化要等於（前一天收盤 − 現金）÷（1＋配股）÷ 前一天收盤。對不上，代表來源的金額或還原價有一個是錯的。回傳對不上的日期
export function oddDiv(b, dv) {
  // 沒有成交的日子不看：和之前最後一個、之後第一個有成交的日子比
  const f = k => b.adj[k] / b.bars[k][4], n = b.bars.length, off = idle(b.bars);
  return (dv || []).filter(([d, cash, st, yd]) => { const i = b.bars.findIndex(r => r[0] >= d); if (i < 1 || cash && !yd) return false; let h = i - 1, g = i; while (h > 0 && off(h)) h--; while (g < n - 1 && off(g)) g++; const want = (1 - yd / 100) / (1 + st); return ![0, 1, 2, 3].some(j => g + j < n && Math.abs(f(h) / f(g + j) / want - 1) < 0.004); }).map(r => r[0]);
}
