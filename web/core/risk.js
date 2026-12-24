// 風控：該買多少、何時出場、部位有沒有過度集中。金額單位：元。
import { atr, sma } from './indicators.js';

export const FEE = 0.001425, TAX = 0.003;
export const cost = (buy, sell, shares) => Math.round(buy * shares * FEE) + Math.round(sell * shares * (FEE + TAX));

// 先決定「賠了最多賠多少」，再反推能買幾股
export function positionSize({ capital, riskPct = 1, entry, stop, maxPct = 20, exposureMax = 100, invested = 0 }) {
  if (!(capital > 0) || !(entry > 0) || !(stop > 0)) return { ok: false, reason: '請填入資金、買進價與停損價（選了股票會自動帶入）' };
  if (stop >= entry) return { ok: false, reason: '停損價要低於買進價' };
  const perShare = entry - stop + entry * FEE + stop * (FEE + TAX), budget = capital * riskPct / 100;
  const byRisk = Math.floor(budget / perShare), byCap = Math.floor(capital * maxPct / 100 / entry), byLight = Math.max(0, Math.floor((capital * exposureMax / 100 - invested) / entry));
  const shares = Math.min(byRisk, byCap, byLight), limit = shares === byLight ? '大盤燈號的水位上限' : shares === byCap && byCap < byRisk ? `單一個股不超過 ${maxPct}%` : `每筆最多賠 ${riskPct}%`;
  return { ok: true, shares, lots: Math.floor(shares / 1000), odd: shares % 1000, amount: shares * entry, pct: shares * entry / capital * 100, loss: shares * perShare, lossPct: shares * perShare / capital * 100, stopPct: (stop / entry - 1) * 100, limit };
}

// 賠掉 x% 之後，要漲多少才能回本
export const recover = lossPct => lossPct >= 100 ? Infinity : (1 / (1 - lossPct / 100) - 1) * 100;

export const EXITS = [
  { id: 'hold', name: '什麼都不做（抱到現在）' },
  { id: 'stop8', name: '固定停損 8%，沒有停利' },
  { id: 'trail15', name: '從最高收盤回落 15% 就賣' },
  { id: 'atr3', name: '移動停利（22 日高點 − 3 倍 ATR）' },
  { id: 'ma20', name: '連兩天收在月線下就賣' },
  { id: 'ma60', name: '跌破季線就賣' },
];
// 回放：同一筆買進，換不同出場規則結果差多少。以收盤價判斷、隔日開盤價成交，不偷看未來。
export function replay(bars, buyDate, entry) {
  const s = bars.findIndex(b => b[0] >= buyDate); if (s < 0 || s >= bars.length - 1) return null;
  const px = entry > 0 ? entry : bars[s][4], C = bars.map(b => b[4]), H = bars.map(b => b[2]), A = atr(H, bars.map(b => b[3]), C), m20 = sma(C, 20), m60 = sma(C, 60);
  let top = px, topI = s; for (let i = s; i < bars.length; i++) if (C[i] > top) { top = C[i]; topI = i; }
  const run = id => {
    let hi = px;
    for (let i = s; i < bars.length - 1; i++) {
      hi = Math.max(hi, C[i]); let out = false;
      if (id === 'stop8') out = C[i] <= px * 0.92;
      else if (id === 'trail15') out = C[i] <= hi * 0.85;
      else if (id === 'atr3' && A[i]) { let h = px; for (let j = Math.max(s, i - 21); j <= i; j++) h = Math.max(h, H[j]); out = C[i] <= h - 3 * A[i]; }
      else if (id === 'ma20' && i > s && m20[i]) out = C[i] < m20[i] && C[i - 1] < m20[i - 1];
      else if (id === 'ma60' && m60[i]) out = C[i] < m60[i];
      if (out) return { exit: bars[i + 1][0], price: bars[i + 1][1] || C[i + 1], held: false };
    }
    return { exit: bars.at(-1)[0], price: C.at(-1), held: true };
  };
  return { start: bars[s][0], entry: px, peak: { date: bars[topI][0], price: top, pct: (top / px - 1) * 100 }, results: EXITS.map(e => { const r = run(e.id); return { ...e, ...r, pct: (r.price * (1 - FEE - TAX) / (px * (1 + FEE)) - 1) * 100 }; }) };
}

// 持股體檢
export function portfolio(positions, { capital, exposureMax }) {
  const rows = positions.map(p => { const value = p.price * p.shares, costAmt = p.cost * p.shares, pnl = value - costAmt - cost(p.cost, p.price, p.shares); return { ...p, value, pnl, pnlPct: pnl / costAmt * 100, stopHit: p.stop > 0 && p.price <= p.stop, trailHit: p.trail > 0 && p.price <= p.trail && p.price > p.cost, risk: Math.max(0, p.price - (p.stop || p.price * 0.9)) * p.shares }; });
  const total = rows.reduce((s, r) => s + r.value, 0), base = Math.max(capital || 0, total), by = {};
  for (const r of rows) by[r.theme || '未分類'] = (by[r.theme || '未分類'] || 0) + r.value;
  const themes = Object.entries(by).map(([name, v]) => ({ name, value: v, pct: base ? v / base * 100 : 0 })).sort((a, b) => b.value - a.value), alerts = [];
  for (const r of rows) {
    if (r.stopHit) alerts.push(['critical', `${r.name} 已跌破停損價 ${r.stop}，照計畫出場，不要攤平`]);
    else if (r.trailHit) alerts.push(['serious', `${r.name} 跌破移動停利 ${r.trail.toFixed(1)}，先落袋保住獲利`]);
    else if (r.pnlPct <= -15) alerts.push(['serious', `${r.name} 已虧 ${Math.abs(r.pnlPct).toFixed(0)}%，要漲 ${recover(Math.abs(r.pnlPct)).toFixed(0)}% 才回本`]);
    if (!r.stop) alerts.push(['warning', `${r.name} 沒有設停損價`]);
    if (base && r.value / base > 0.25) alerts.push(['warning', `${r.name} 占 ${(r.value / base * 100).toFixed(0)}%，單一個股超過 25%`]);
  }
  for (const t of themes) if (t.pct > 40 && t.name !== 'ETF') alerts.push(['serious', `「${t.name}」占 ${t.pct.toFixed(0)}%，同族群會一起跌，建議降到 40% 以下`]);
  const expo = base ? total / base * 100 : 0; if (exposureMax != null && expo > exposureMax + 5) alerts.push(['serious', `持股水位 ${expo.toFixed(0)}%，高於目前燈號建議上限 ${exposureMax}%`]);
  const order = { critical: 0, serious: 1, warning: 2 }; alerts.sort((a, b) => order[a[0]] - order[b[0]]);
  return { rows, total, exposure: expo, themes, alerts, pnl: rows.reduce((s, r) => s + r.pnl, 0), openRisk: rows.reduce((s, r) => s + r.risk, 0) };
}
