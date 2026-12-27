// 風控：該買多少、何時出場、部位有沒有過度集中。金額單位：元。
import { feeOf, isUS, taxRate } from './ledger.js';
import { atr, sma } from './indicators.js';
import { traded } from './kbars.js';

export const FEE = 0.001425, TAX = 0.003;
// 掛單的跳動單位：股票越貴跳越大，ETF 50 元以下 0.01、以上 0.05
export const tick = (p, etf = false) => etf ? (p < 50 ? 0.01 : 0.05) : p < 10 ? 0.01 : p < 50 ? 0.05 : p < 100 ? 0.1 : p < 500 ? 0.5 : p < 1000 ? 1 : 5;
// 用整數分找相鄰兩檔的中點，剛好一半往上，避免 50.05 ÷ 0.1 低於 500.5。
export const onTick = (p, etf = false) => {
  if (!(p > 0)) return p;
  const step = Math.round(tick(p, etf) * 100), low = Math.floor(p * 100 / step) * step;
  return (p >= (low + step / 2) / 100 ? low + step : low) / 100;
};
export const cost = (buy, sell, shares) => Math.round(buy * shares * FEE) + Math.round(sell * shares * (FEE + TAX));

// 試算與模擬下單都用帳本的每筆費稅。沒選代號時按一般台股算，不能把空字串當成美股。
const cents = v => Math.round(v * 100);
// 按分報價的股票用整數分算總額，避免 1.01 元 × 6 股加 20 元比 26.06 元多一點。
const amount = (q, price, fee = 0) => cents(price) / 100 === price ? (q * cents(price) + cents(fee)) / 100 : q * price + fee;
const buyFee = (q, entry, { id, d, fees }) => feeOf({ t: 'buy', id: id || '0', q, p: entry, d }, fees).fee;
export const buyCost = (q, entry, trade) => amount(q, entry, buyFee(q, entry, trade));
export function stopLoss(q, trade) {
  const { entry, stop, id, d, fees } = trade, sell = feeOf({ t: 'sell', id: id || '0', q, p: stop, d }, fees);
  // 一般報價用整數分算價差，避免 9.71 − 9.70 比一分多一點，剛好碰到上限少買一股。手填更細的價位保留原值。
  const a = cents(entry), b = cents(stop), charges = buyFee(q, entry, trade) + sell.fee + sell.tax;
  return a / 100 === entry && b / 100 === stop ? ((a - b) * q + cents(charges)) / 100 : (entry - stop) * q + charges;
}

// 多買一股，付款或停損損失只會增加。二分搜尋能處理最低費、折扣和整元捨去，不用猜每股費用。
function most(high, fits) {
  let low = 0; high = Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, high));
  while (low < high) {
    const q = low + Math.ceil((high - low) / 2);
    if (fits(q)) low = q; else high = q - 1;
  }
  return low;
}
export function affordable(cash, entry, trade, want = Number.MAX_SAFE_INTEGER) {
  if (!(cash > 0 && entry > 0 && want > 0)) return 0;
  const high = Math.min(Math.floor(want), Math.ceil(cash / entry)), fits = q => buyCost(q, entry, trade) <= cash;
  return fits(high) ? high : most(high, fits);
}

// 單檔與大盤水位按市值；風險額度按一買一賣的價差與費稅。美股先把資金與持股換成美元。
export function positionSize(trade) {
  const { capital, riskPct = 1, entry, stop, maxPct = 20, exposureMax = 100, invested = 0, investedHere = 0 } = trade;
  if (![capital, entry, stop].every(v => Number.isFinite(v) && v > 0)) return { ok: false, reason: '請填入資金、買進價與停損價（選了股票會自動帶入）' };
  if (stop >= entry) return { ok: false, reason: '停損價要低於買進價' };
  // 只有明訂純比例費率的舊呼叫沿用該假設。畫面傳入代號、日期和帳本設定，逐筆計費。
  const { fee = FEE, tax = TAX } = trade;
  const ratesOnly = trade.id == null && trade.fees == null && (trade.fee != null || trade.tax != null);
  const lossOf = ratesOnly ? q => q * (entry - stop + entry * fee + stop * (fee + tax)) : q => stopLoss(q, trade);
  const budget = capital * riskPct / 100, fits = q => lossOf(q) <= budget;
  const byValue = room => { const q = Math.max(0, Math.floor(room / entry)); return amount(q + 1, entry) <= room ? q + 1 : q; };
  const byCap = byValue(capital * maxPct / 100 - investedHere), byLight = byValue(capital * exposureMax / 100 - invested);
  const shares = most(Math.min(byCap, byLight), fits), loss = lossOf(shares), value = amount(shares, entry);
  const limit = shares === byLight ? '大盤燈號的水位上限' : shares === byCap && fits(shares + 1) ? `單一個股不超過 ${maxPct}%` : `每筆最多賠 ${riskPct}%`;
  return { ok: true, shares, lots: Math.floor(shares / 1000), odd: shares % 1000, amount: value, pct: value / capital * 100, loss, lossPct: loss / capital * 100, stopPct: (stop / entry - 1) * 100, limit };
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
export function replay(bars, buyDate, entry, { id = '0', us = 0 } = {}) { // id：算手續費和稅用，美股和 ETF 不一樣；us：美股手續費 %
  const fee = isUS(id) ? us / 100 : FEE;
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
  return { start: bars[s][0], entry: px, peak: { date: bars[topI][0], price: top, pct: (top / px - 1) * 100 }, results: EXITS.map(e => { const r = run(e.id); return { ...e, ...r, pct: (r.price * (1 - fee - taxRate(id, r.exit) / 100) / (px * (1 + fee)) - 1) * 100 }; }) };
}

const ret = c => c.map((v, i) => i ? Math.log(v / c[i - 1]) : 0);
// 近 250 天，大盤漲跌 1% 時這檔平均漲跌幾 %
export function beta(a, b, days = 250) { const m = new Map(b.map((r, i, x) => [r[0], i ? Math.log(r[4] / x[i - 1][4]) : null])), R = ret(a.map(r => r[4])), p = a.map((r, i) => [R[i], m.get(r[0])]).slice(1).slice(-days).filter(x => x[1] != null); if (p.length < 60) return null; const my = p.reduce((s, x) => s + x[0], 0) / p.length, mx = p.reduce((s, x) => s + x[1], 0) / p.length; let c = 0, v = 0; for (const [y, x] of p) { c += (y - my) * (x - mx); v += (x - mx) ** 2; } return v ? c / v : null; }
