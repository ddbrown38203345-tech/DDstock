// 技術指標。輸入為由舊到新的數字陣列；資料不足的位置一律回傳 null，不補值。
export function sma(a, n) {
  const out = new Array(a.length).fill(null);
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    sum += a[i];
    if (i >= n) sum -= a[i - n];
    if (i >= n - 1) out[i] = sum / n;
  }
  return out;
}

export function ema(a, n) {
  const out = new Array(a.length).fill(null), k = 2 / (n + 1);
  if (a.length < n) return out;
  let v = a.slice(0, n).reduce((s, x) => s + x, 0) / n;
  out[n - 1] = v;
  for (let i = n; i < a.length; i++) out[i] = v = a[i] * k + v * (1 - k);
  return out;
}

// Wilder RSI
export function rsi(close, n = 14) {
  const out = new Array(close.length).fill(null);
  let up = 0, dn = 0;
  for (let i = 1; i < close.length; i++) {
    const d = close[i] - close[i - 1], u = Math.max(d, 0), w = Math.max(-d, 0);
    if (i <= n) { up += u / n; dn += w / n; } else { up = (up * (n - 1) + u) / n; dn = (dn * (n - 1) + w) / n; }
    if (i >= n) out[i] = dn === 0 ? (up === 0 ? 50 : 100) : 100 - 100 / (1 + up / dn);
  }
  return out;
}

// 台股慣用 KD(9,3,3)，初始值 50
export function kd(high, low, close, n = 9) {
  const k = new Array(close.length).fill(null), d = new Array(close.length).fill(null);
  let pk = 50, pd = 50;
  for (let i = n - 1; i < close.length; i++) {
    let hh = -Infinity, ll = Infinity;
    for (let j = i - n + 1; j <= i; j++) { hh = Math.max(hh, high[j]); ll = Math.min(ll, low[j]); }
    const rsv = hh === ll ? 50 : (close[i] - ll) / (hh - ll) * 100;
    pk = pk * 2 / 3 + rsv / 3; pd = pd * 2 / 3 + pk / 3;
    k[i] = pk; d[i] = pd;
  }
  return { k, d };
}

export function macd(close, fast = 12, slow = 26, signal = 9) {
  const f = ema(close, fast), s = ema(close, slow);
  const dif = close.map((_, i) => f[i] == null || s[i] == null ? null : f[i] - s[i]);
  const start = dif.findIndex(x => x != null), sig = new Array(close.length).fill(null);
  if (start >= 0) ema(dif.slice(start), signal).forEach((v, i) => { sig[start + i] = v; });
  return { dif, signal: sig, hist: dif.map((v, i) => v == null || sig[i] == null ? null : v - sig[i]) };
}

// 平均真實波幅：一天「正常」會震多少
export function atr(high, low, close, n = 14) {
  const out = new Array(close.length).fill(null);
  let v = 0;
  for (let i = 1; i < close.length; i++) {
    const tr = Math.max(high[i] - low[i], Math.abs(high[i] - close[i - 1]), Math.abs(low[i] - close[i - 1]));
    if (i <= n) v += tr / n; else v = (v * (n - 1) + tr) / n;
    if (i >= n) out[i] = v;
  }
  return out;
}

// 區間最高／最低：單調佇列，每根只進出一次
function extreme(a, n, keep) {
  const out = new Array(a.length).fill(null), q = []; let head = 0;
  for (let i = 0; i < a.length; i++) {
    while (q.length > head && !keep(a[q[q.length - 1]], a[i])) q.pop();
    q.push(i); if (q[head] <= i - n) head++;
    if (i >= n - 1) out[i] = a[q[head]];
  }
  return out;
}
export const highest = (a, n) => extreme(a, n, (x, y) => x > y);
export const lowest = (a, n) => extreme(a, n, (x, y) => x < y);

// 布林通道：中線 ± k 倍標準差（母體標準差，和台股軟體一致）
export function boll(close, n = 20, k = 2) {
  const mid = sma(close, n), up = new Array(close.length).fill(null), dn = new Array(close.length).fill(null);
  for (let i = n - 1; i < close.length; i++) { let q = 0; for (let j = i - n + 1; j <= i; j++) q += (close[j] - mid[i]) ** 2; const s = Math.sqrt(q / n); up[i] = mid[i] + k * s; dn[i] = mid[i] - k * s; }
  return { mid, up, dn };
}
// 乖離率：離平均成本多遠（%）
export const bias = (close, n = 20) => sma(close, n).map((m, i) => m == null ? null : (close[i] / m - 1) * 100);
// 威廉指標：0 最強、−100 最弱
export function williams(high, low, close, n = 14) { const h = highest(high, n), l = lowest(low, n); return close.map((c, i) => h[i] == null ? null : h[i] === l[i] ? -50 : (h[i] - c) / (h[i] - l[i]) * -100); }
// 能量潮：上漲日加量、下跌日減量
export function obv(close, volume) { let v = 0; return close.map((c, i) => { if (i) v += c > close[i - 1] ? volume[i] : c < close[i - 1] ? -volume[i] : 0; return v; }); }
// 趨向指標 DMI：+DI、−DI 看方向，ADX 看趨勢強不強（Wilder 平滑）
export function dmi(high, low, close, n = 14) {
  const len = close.length, pdi = new Array(len).fill(null), mdi = new Array(len).fill(null), adx = new Array(len).fill(null); let tr = 0, p = 0, m = 0, sum = 0, a = null;
  for (let i = 1; i < len; i++) {
    const u = high[i] - high[i - 1], d = low[i - 1] - low[i], pm = u > d && u > 0 ? u : 0, mm = d > u && d > 0 ? d : 0, t = Math.max(high[i] - low[i], Math.abs(high[i] - close[i - 1]), Math.abs(low[i] - close[i - 1]));
    if (i <= n) { tr += t; p += pm; m += mm; } else { tr += t - tr / n; p += pm - p / n; m += mm - m / n; }
    if (i < n) continue; pdi[i] = tr ? p / tr * 100 : 0; mdi[i] = tr ? m / tr * 100 : 0;
    const s = pdi[i] + mdi[i], dx = s ? Math.abs(pdi[i] - mdi[i]) / s * 100 : 0;
    if (i < 2 * n - 1) sum += dx; else { a = a == null ? (sum + dx) / n : (a * (n - 1) + dx) / n; adx[i] = a; }
  }
  return { pdi, mdi, adx };
}
// 離前高多遠：從近 n 根的最高收盤算起的跌幅（%），看現在套牢多深
export const drawdown = (close, n = 240) => { const out = new Array(close.length).fill(null); let q = [], head = 0; for (let i = 0; i < close.length; i++) { while (q.length > head && close[q[q.length - 1]] <= close[i]) q.pop(); q.push(i); if (q[head] <= i - n) head++; out[i] = (close[i] / close[q[head]] - 1) * 100; } return out; };

// 波段轉折點：比前後各 k 根都高（低）的那一根。要等後面 k 根走完才能確認，所以第 i 天只看得到 i − k 以前的
// H、L：轉折高點、低點是第幾根；nh、nl：到第 i 天為止已經確認幾個
export function swings(high, low, k = 5) {
  const n = high.length, H = [], L = [], nh = new Int32Array(n), nl = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const j = i - k; if (j >= k) { let a = true, b = true; for (let m = 1; m <= k && (a || b); m++) { if (high[j] <= high[j - m] || high[j] < high[j + m]) a = false; if (low[j] >= low[j - m] || low[j] > low[j + m]) b = false; } if (a) H.push(j); if (b) L.push(j); }
    nh[i] = H.length; nl[i] = L.length;
  }
  return { H, L, nh, nl };
}

// 日報酬（對數）標準差，未年化
export function volatility(close, n = 20) {
  const out = new Array(close.length).fill(null);
  let s = 0, q = 0; const r = [0];
  for (let i = 1; i < close.length; i++) {
    r[i] = Math.log(close[i] / close[i - 1]); s += r[i]; q += r[i] * r[i];
    if (i > n) { s -= r[i - n]; q -= r[i - n] * r[i - n]; }
    if (i >= n) out[i] = Math.sqrt(Math.max(0, q / n - (s / n) ** 2));
  }
  return out;
}

export const quantile = (a, q) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y), p = (s.length - 1) * q, i = Math.floor(p);
  return s[i] + (s[Math.min(i + 1, s.length - 1)] - s[i]) * (p - i);
};
export const mean = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
export const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

// bars：[[日期, 開, 高, 低, 收, 量], …] → 各欄陣列與常用指標
export function enrich(bars) {
  const date = bars.map(b => b[0]), open = bars.map(b => b[1]), high = bars.map(b => b[2]), low = bars.map(b => b[3]), close = bars.map(b => b[4]), volume = bars.map(b => b[5] || 0);
  return {
    date, open, high, low, close, volume,
    ma5: sma(close, 5), ma10: sma(close, 10), ma20: sma(close, 20), ma60: sma(close, 60), ma120: sma(close, 120), ma240: sma(close, 240),
    vma20: sma(volume, 20), rsi: rsi(close), kd: kd(high, low, close), macd: macd(close), atr: atr(high, low, close),
    vol20: volatility(close, 20), vol120: volatility(close, 120), hh240: highest(high, 240), hh60: highest(high, 60), ll20: lowest(low, 20),
  };
}
