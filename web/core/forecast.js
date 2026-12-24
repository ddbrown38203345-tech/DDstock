// 各天期漲跌機率：在歷史中找出「長得像現在」的日子，看後來真的發生什麼事。
// 不是預知未來；輸出的是機率、中位數與區間，並一律和「不看盤、隨便挑一天」的基準機率並列。
import { quantile, mean, clamp } from './indicators.js';

export const HORIZONS = [
  { h: 1, label: '1 天' }, { h: 3, label: '3 天' }, { h: 5, label: '1 週' }, { h: 7, label: '7 個交易日' },
  { h: 20, label: '1 個月' }, { h: 120, label: '半年' }, { h: 240, label: '1 年' },
];

// 特徵都以自身波動度標準化，讓不同年代、不同股性的日子可以互相比較
export function features(x) {
  return x.close.map((c, i) => {
    if (i < 245 || !x.vol120[i] || !x.vol20[i]) return null;
    const v = x.vol120[i];
    return [
      clamp(Math.log(c / x.ma20[i]) / (v * Math.sqrt(20)), -3, 3),
      clamp(Math.log(c / x.ma60[i]) / (v * Math.sqrt(60)), -3, 3),
      clamp(Math.log(c / x.ma240[i]) / (v * Math.sqrt(240)), -3, 3),
      clamp(Math.log(c / x.close[i - 5]) / (v * Math.sqrt(5)), -3, 3),
      (x.rsi[i] - 50) / 15,
      clamp(Math.log(x.vol20[i] / v) * 1.5, -3, 3),
      clamp(Math.log(c / x.hh240[i]) / (v * Math.sqrt(120)), -3, 0),
    ];
  });
}

const dist = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - b[i]) ** 2; return s; };

// 時間點 t 之前所有日子，依相似度排序（各天期共用同一份排序，避免重算）
export function ranked(F, t) {
  const js = [], ds = new Float64Array(t);
  for (let j = 245; j < t; j++) if (F[j]) { js.push(j); ds[j] = dist(F[t], F[j]); }
  return js.sort((a, b) => ds[a] - ds[b]);
}
// 只取結果在 t 時已經揭曉（j + h <= t）的日子；彼此至少相隔 gap 天，避免同一段行情重複計算
export function analogs(order, t, h, { k = 60, gap = 5 } = {}) {
  const picked = [];
  for (const j of order) {
    if (j + h > t) continue;
    if (picked.every(p => Math.abs(p - j) >= gap)) { picked.push(j); if (picked.length >= k) break; }
  }
  return picked;
}

// 把互相重疊的視窗折算成「獨立樣本數」，長天期通常非常少
export function independent(idx, h) {
  let n = 0, last = -Infinity;
  for (const j of [...idx].sort((a, b) => a - b)) if (j - last >= h) { n++; last = j; }
  return n;
}

export const confidence = n => n >= 40 ? '中' : n >= 15 ? '低' : '很低';

// drift：若提供（大盤長期日均對數報酬），會先扣掉個股自己過去的平均漲幅再換成大盤的，
// 避免「過去三年漲十倍的股票，模型就說未來一年中位數 +100%」這種倖存者偏誤。
export function forecast(x, { t = x.close.length - 1, horizons = HORIZONS, k = 60, F = features(x), drift = null, cum = null } = {}) {
  if (!F[t]) return null;
  const order = ranked(F, t);
  const c = x.close, first = 245;
  const own = drift == null ? 0 : Math.log(c[t] / c[first]) / (t - first || 1);
  return horizons.map(({ h, label }) => {
    const adj = drift == null ? 0 : (drift - own) * h;
    const ret = j => Math.log(c[j + h] / c[j]) + adj;
    const idx = analogs(order, t, h, { k, gap: Math.min(10, Math.max(3, h)) });
    let ups = 0, tot = 0;
    if (cum && !adj) { const z = cum[h], e = t - h; if (e >= first) { ups = z[e][0]; tot = z[e][1]; } }
    else for (let j = first; j + h <= t; j++) if (F[j]) { tot++; if (ret(j) > 0) ups++; }
    const nEff = independent(idx, h);
    if (tot < 120 || idx.length < 15 || nEff < 3) return { h, label, ok: false };
    const base = ups / tot, r = idx.map(ret);
    // 以基準機率做收縮：獨立樣本越少，越靠近基準
    const m = 20, up = (r.filter(v => v > 0).length / r.length * nEff + base * m) / (nEff + m);
    const pct = q => (Math.exp(quantile(r, q)) - 1) * 100;
    return { h, label, ok: true, up, base, n: idx.length, nEff, conf: confidence(nEff), p10: pct(0.1), p50: pct(0.5), p90: pct(0.9), worst: (Math.exp(Math.min(...r)) - 1) * 100 };
  });
}

// 逐步前推驗證：站在過去每一天、只用當天以前的資料預測，再和實際結果比對。
// skill > 0 代表比「永遠猜基準機率」準；<= 0 代表這個天期的預測沒有參考價值。
export function validate(x, { horizons = HORIZONS, step = 5, start = 1250, k = 60, drift = null } = {}) {
  const F = features(x), c = x.close, n = c.length, cum = {}, seen = {};
  // 沒有漂移調整時，基準機率可用前綴和一次算好
  if (drift == null) for (const { h } of horizons) { let u = 0, t = 0; cum[h] = c.map((v, j) => { if (F[j] && j + h < n) { t++; if (c[j + h] > v) u++; } return [u, t]; }); }
  for (let t = start; t + Math.min(...horizons.map(z => z.h)) < n; t += step) if (F[t]) seen[t] = forecast(x, { t, horizons: horizons.filter(z => t + z.h < n), k, F, drift, cum: drift == null ? cum : null });
  return horizons.map(({ h, label }) => {
    let bs = 0, bb = 0, cnt = 0, cover = 0, callUp = 0, callUpHit = 0, callDn = 0, callDnHit = 0;
    const buckets = [0, 0, 0, 0, 0].map(() => ({ n: 0, p: 0, y: 0 }));
    for (let t = start; t + h < n; t += step) {
      const f = seen[t]?.find(z => z.h === h);
      if (!f?.ok) continue;
      const real = c[t + h] / c[t] - 1, y = real > 0 ? 1 : 0;
      bs += (f.up - y) ** 2; bb += (f.base - y) ** 2; cnt++;
      if (real * 100 >= f.p10 && real * 100 <= f.p90) cover++;
      if (f.up >= f.base + 0.05) { callUp++; callUpHit += y; }
      if (f.up <= f.base - 0.05) { callDn++; callDnHit += 1 - y; }
      const b = buckets[Math.min(4, Math.max(0, Math.floor((f.up - 0.3) / 0.1)))]; b.n++; b.p += f.up; b.y += y;
    }
    if (cnt < 30) return { h, label, ok: false, n: cnt };
    return {
      h, label, ok: true, n: cnt, bs, bb, skill: 1 - bs / bb, coverage: cover / cnt,
      callUp, upHit: callUp ? callUpHit / callUp : null, callDn, dnHit: callDn ? callDnHit / callDn : null,
      calib: buckets.filter(b => b.n >= 10).map(b => ({ n: b.n, p: b.p / b.n, y: b.y / b.n })),
    };
  });
}
export { mean };
