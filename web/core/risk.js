// 風控：該買多少、何時出場、部位有沒有過度集中。金額單位：元。
import { atr, sma } from './indicators.js';
import { traded } from './kbars.js';

export const FEE = 0.001425, TAX = 0.003;
// 掛單的跳動單位：股票越貴跳越大，ETF 50 元以下 0.01、以上 0.05
export const tick = (p, etf = false) => etf ? (p < 50 ? 0.01 : 0.05) : p < 10 ? 0.01 : p < 50 ? 0.05 : p < 100 ? 0.1 : p < 500 ? 0.5 : p < 1000 ? 1 : 5;
export const onTick = (p, etf = false) => { if (!(p > 0)) return p; const t = tick(p, etf); return Math.round(Math.round(p / t + 1e-9) * t * 100) / 100; }; // 剛好在兩檔中間的一律往上，不受小數誤差影響
export const cost = (buy, sell, shares) => Math.round(buy * shares * FEE) + Math.round(sell * shares * (FEE + TAX));

// 先決定「賠了最多賠多少」，再反推能買幾股
// fee、tax：費率，美股用自己券商的；金額單位要一致（美股先把資金換成美元）。min：每次手續費最少收多少，金額小的時候影響很大
export function positionSize({ capital, riskPct = 1, entry, stop, maxPct = 20, exposureMax = 100, invested = 0, fee = FEE, tax = TAX, min = 0 }) {
  if (!(capital > 0) || !(entry > 0) || !(stop > 0)) return { ok: false, reason: '請填入資金、買進價與停損價（選了股票會自動帶入）' };
  if (stop >= entry) return { ok: false, reason: '停損價要低於買進價' };
  const a = entry - stop + stop * tax, b = entry * fee, s = stop * fee, budget = capital * riskPct / 100, lose = q => q ? q * a + Math.max(min, q * b) + Math.max(min, q * s) : 0;
  // 買和賣的手續費各自「照比例」或「最低收費」取大的，四種組合都要在額度以內
  const byRisk = Math.max(0, Math.floor(Math.min(budget / (entry - stop + entry * fee + stop * (fee + tax)), ...(min ? [(budget - min) / (a + b), (budget - min) / (a + s), (budget - 2 * min) / a] : [])))), byCap = Math.floor(capital * maxPct / 100 / entry), byLight = Math.max(0, Math.floor((capital * exposureMax / 100 - invested) / entry));
  const shares = Math.min(byRisk, byCap, byLight), limit = shares === byLight ? '大盤燈號的水位上限' : shares === byCap && byCap < byRisk ? `單一個股不超過 ${maxPct}%` : `每筆最多賠 ${riskPct}%`;
  return { ok: true, shares, lots: Math.floor(shares / 1000), odd: shares % 1000, amount: shares * entry, pct: shares * entry / capital * 100, loss: lose(shares), lossPct: lose(shares) / capital * 100, small: shares * s < min, stopPct: (stop / entry - 1) * 100, limit };
}

// 賠掉 x% 之後，要漲多少才能回本
export const recover = lossPct => lossPct >= 100 ? Infinity : (1 / (1 - lossPct / 100) - 1) * 100;

export const EXITS = [
  { id: 'hold', name: '什麼都不做（抱到現在）' },
  { id: 'stop8', name: '跌 8% 就停損，沒有停利' },
  { id: 'trail15', name: '從最高收盤回落 15% 就賣' },
  { id: 'atr3', name: '移動停利（22 日高點 − 3 倍 ATR）' },
  { id: 'ma20', name: '連兩天收在月線下就賣' },
  { id: 'ma60', name: '跌破季線就賣' },
];
// 回放：同一筆買進，換不同出場規則結果差多少。固定停損碰到就賣（跳空跌破用開盤價，跌停鎖死就等打開）；其他以收盤價判斷、隔日開盤價成交，不偷看未來。
export function replay(bars, buyDate, entry) {
  const s = bars.findIndex(b => b[0] >= buyDate); if (s < 0 || s >= bars.length - 1) return null;
  const px = entry > 0 ? entry : bars[s][4], C = bars.map(b => b[4]), H = bars.map(b => b[2]), A = atr(H, bars.map(b => b[3]), C), m20 = sma(C, 20), m60 = sma(C, 60);
  let top = px, topI = s; for (let i = s; i < bars.length; i++) if (C[i] > top) { top = C[i]; topI = i; }
  const run = id => {
    if (id === 'stop8') { const p = px * 0.92, i = bars.findIndex((b, j) => j > s && b[3] <= p && traded(b) && !(b[2] === b[3] && C[j] <= C[j - 1] * 0.905)); if (i > 0) return { exit: bars[i][0], price: Math.min(bars[i][1] || p, p), held: false }; }
    let hi = px;
    for (let i = s; i < bars.length - 1; i++) {
      hi = Math.max(hi, C[i]); let out = false;
      if (id === 'trail15') out = C[i] <= hi * 0.85;
      else if (id === 'atr3' && A[i]) { let h = px; for (let j = Math.max(s, i - 21); j <= i; j++) h = Math.max(h, H[j]); out = C[i] <= h - 3 * A[i]; }
      else if (id === 'ma20' && i > s && m20[i]) out = C[i] < m20[i] && C[i - 1] < m20[i - 1];
      else if (id === 'ma60' && m60[i]) out = C[i] < m60[i];
      if (out) { const j = bars.findIndex((b, k) => k > i && traded(b)); if (j < 0) break; return { exit: bars[j][0], price: bars[j][1] || C[j], held: false }; }
    }
    return { exit: bars.at(-1)[0], price: C.at(-1), held: true };
  };
  return { start: bars[s][0], entry: px, peak: { date: bars[topI][0], price: top, pct: (top / px - 1) * 100 }, results: EXITS.map(e => { const r = run(e.id); return { ...e, ...r, pct: (r.price * (1 - FEE - TAX) / (px * (1 + FEE)) - 1) * 100 }; }) };
}

const ret = c => c.map((v, i) => i ? Math.log(v / c[i - 1]) : 0);
// 近 250 天，大盤漲跌 1% 時這檔平均漲跌幾 %
export function beta(a, b, days = 250) { const m = new Map(b.map((r, i, x) => [r[0], i ? Math.log(r[4] / x[i - 1][4]) : null])), R = ret(a.map(r => r[4])), p = a.map((r, i) => [R[i], m.get(r[0])]).slice(1).slice(-days).filter(x => x[1] != null); if (p.length < 60) return null; const my = p.reduce((s, x) => s + x[0], 0) / p.length, mx = p.reduce((s, x) => s + x[1], 0) / p.length; let c = 0, v = 0; for (const [y, x] of p) { c += (y - my) * (x - mx); v += (x - mx) ** 2; } return v ? c / v : null; }
