// 各天期的大跌機率與漲跌範圍：把歷史上每一段走勢，依「現在的波動／當時的波動」放大或縮小，再統計結果。
// 波動有延續性，所以「會不會大跌」可以估；漲跌方向沒有，所以上漲機率只給長期平均，不假裝能預測。
import { clamp, lowest } from './indicators.js';

// dd：這段期間內，收盤價最深跌超過幾 % 算「大跌」
export const HORIZONS = [
  { h: 1, label: '1 天', dd: 2 }, { h: 3, label: '3 天', dd: 3 }, { h: 5, label: '1 週', dd: 3 }, { h: 7, label: '7 個交易日', dd: 4 },
  { h: 20, label: '1 個月', dd: 5 }, { h: 120, label: '半年', dd: 10 }, { h: 240, label: '1 年', dd: 15 },
];
// 個股波動大，「大跌」的門檻要放寬
export const STOCK_HORIZONS = HORIZONS.map((x, i) => ({ ...x, dd: [5, 7, 8, 10, 15, 25, 35][i] }));

const FIRST = 250, LONG = 20;
function rms(c, w) { const o = Array(c.length).fill(null); let s = 0; const r = c.map((v, i) => i ? Math.log(v / c[i - 1]) ** 2 : 0); for (let i = 1; i < c.length; i++) { s += r[i]; if (i > w) s -= r[i - w]; if (i >= w) o[i] = Math.sqrt(Math.max(s, 1e-12) / w); } return o; }

// 每個天期先算好：之後 h 天內的最深跌幅（對數），以及上漲／大跌次數的前綴和。索引 j 只用到 j + h 以前的價格
export function prepare(x, horizons) {
  const c = x.close, n = c.length, v20 = rms(c, 20), v60 = rms(c, 60), v250 = rms(c, 250), out = {};
  out.short = v20; out.long = c.map((_, i) => v250[i] ? Math.sqrt((v20[i] ** 2 + v60[i] ** 2 + v250[i] ** 2) / 3) : null);
  for (const { h, dd } of horizons) { const lo = lowest(c, h), fall = c.map((v, j) => j + h < n ? Math.log(lo[j + h] / v) : null), cut = Math.log(1 - dd / 100); let d = 0, t = 0; out[h] = { fall, cut, cum: c.map((v, j) => { if (j >= FIRST && j + h < n) { t++; if (fall[j] <= cut) d++; } return [t, d]; }) }; }
  return out;
}

// drift：若提供（大盤長期日均對數報酬），會先扣掉個股自己過去的平均漲幅再換成大盤的，
// 避免「過去三年漲十倍的股票，模型就說未來一年中位數 +100%」這種倖存者偏誤。
export function forecast(x, { t = x.close.length - 1, horizons = HORIZONS, drift = null, pre = prepare(x, horizons) } = {}) {
  const c = x.close; if (t < FIRST) return null;
  const own = Math.log(c[t] / c[FIRST]) / (t - FIRST || 1), mu = drift ?? own;
  return horizons.map(({ h, label, dd }) => {
    const m = t - h - FIRST + 1, nEff = Math.floor(m / h); if (m < 120 || nEff < 3) return { h, label, ok: false };
    const { fall, cut, cum } = pre[h], long = h > LONG, V = long ? pre.long : pre.short, r = new Float64Array(m); let hit = 0, ups = 0;
    for (let i = 0; i < m; i++) { const j = FIRST + i, k = clamp(V[t] / V[j], 0.25, 4), e = Math.log(c[j + h] / c[j]) - own * h; if (fall[j] * k <= cut) hit++; if (e + mu * h > 0) ups++; r[i] = e * (long ? Math.sqrt(k) : k) + mu * h; }
    r.sort(); const [tot, falls] = cum[t - h], ddBase = falls / tot, pct = q => { const z = (m - 1) * q, a = Math.floor(z), b = Math.min(a + 1, m - 1); return (Math.exp(r[a] + (r[b] - r[a]) * (z - a)) - 1) * 100; };
    // 超過一個月，波動會慢慢回到平常水準：機率和平常各取一半，範圍的縮放開根號並放寬到 7%～93%，回測涵蓋率才接近八成
    const p = hit / m, tail = long ? 0.07 : 0.1;
    return { h, label, ok: true, base: ups / m, dd, ddP: long ? (p + ddBase) / 2 : p, ddBase, n: m, nEff, conf: nEff >= 200 ? '高' : nEff >= 60 ? '中' : '低', p10: pct(tail), p50: pct(0.5), p90: pct(1 - tail), worst: pct(0) };
  });
}

// 逐步前推驗證：站在過去每一天、只用當天以前的資料估計，再和實際結果比對。
// ddSkill > 0 代表比「永遠猜平常機率」準；<= 0 代表這個天期沒有參考價值。coverage：實際結果落在範圍內的比例
export function validate(x, { horizons = HORIZONS, step = 5, start = 1250, drift = null } = {}) {
  const pre = prepare(x, horizons), c = x.close, n = c.length;
  return horizons.map(z => {
    const { h, label, dd } = z; let ds = 0, db = 0, cnt = 0, cover = 0;
    for (let t = start; t + h < n; t += step) {
      const [f] = forecast(x, { t, horizons: [z], drift, pre }) || []; if (!f?.ok) continue;
      const real = (c[t + h] / c[t] - 1) * 100, fell = pre[h].fall[t] <= pre[h].cut ? 1 : 0;
      ds += (f.ddP - fell) ** 2; db += (f.ddBase - fell) ** 2; cnt++; if (real >= f.p10 && real <= f.p90) cover++;
    }
    return cnt < 30 ? { h, label, dd, ok: false, n: cnt } : { h, label, dd, ok: true, n: cnt, ds, db, ddSkill: 1 - ds / db, coverage: cover / cnt };
  });
}
