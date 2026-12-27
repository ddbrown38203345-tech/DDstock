// 疊在主圖上的指標：每一個用哪些資料、怎麼算、給新手的一句話。只有計算、不碰畫面。
// 每個回傳 [{ name, v: 和 K 棒一樣長的數列, color, dash?: 1 虛線, dot?: 1 只畫點, up?: 每一根是不是偏多, fwd?: 往右移幾根 }]，沒有資料的位置是 null
import { atr, ema, highest, lowest } from './indicators.js';
import { padLeft, roll } from './kbars.js';

const col = (b, k) => b.map(r => r[k]);
const line = (name, v, color, o = {}) => ({ name, v, color, ...o });
// 每到新的一段（日線每月、週線每季、月線每年）就重新算的成交量加權平均價
const seg = (d, u) => u === 'D' ? d.slice(0, 7) : u === 'W' ? d.slice(0, 5) + Math.floor((+d.slice(5, 7) - 1) / 3) : d.slice(0, 4);
export function vwap(bars, unit = 'D') { let now = '', v = 0, pv = 0; return bars.map(b => { const s = seg(b[0], unit); if (s !== now) { now = s; v = pv = 0; } v += b[5]; pv += (b[2] + b[3] + b[4]) / 3 * b[5]; return v ? pv / v : null; }); }
// 上一段的最高和最低
export function last(bars, unit = 'D') { let now = '', hi = null, lo = null, ph = null, pl = null; const H = [], L = []; for (const b of bars) { const s = seg(b[0], unit); if (s !== now) { ph = hi; pl = lo; hi = b[2]; lo = b[3]; now = s; } else { hi = Math.max(hi, b[2]); lo = Math.min(lo, b[3]); } H.push(ph); L.push(pl); } return [H, L]; }
// SuperTrend：用平均波動算出一條跟著走的停損線，收盤穿過去就換邊
export function supertrend(bars, n = 10, k = 3) {
  const A = atr(col(bars, 2), col(bars, 3), col(bars, 4), n), v = [], up = []; let hi = null, lo = null, on = true;
  bars.forEach((b, i) => {
    if (A[i] == null) { v.push(null); up.push(null); return; } const m = (b[2] + b[3]) / 2, c0 = bars[i - 1][4], u = m + k * A[i], d = m - k * A[i];
    hi = hi == null || u < hi || c0 > hi ? u : hi; lo = lo == null || d > lo || c0 < lo ? d : lo; if (on && b[4] < lo) { on = false; hi = u; } else if (!on && b[4] > hi) { on = true; lo = d; } v.push(on ? lo : hi); up.push(on);
  }); return { v, up };
}
// 拋物線 SAR：起步 0.02，每創新高（低）加 0.02，最多 0.2
export function sar(bars, step = 0.02, most = 0.2) {
  const n = bars.length, v = new Array(n).fill(null), up = new Array(n).fill(null); if (n < 3) return { v, up }; let on = bars[1][4] >= bars[0][4], ep = on ? bars[0][2] : bars[0][3], s = on ? bars[0][3] : bars[0][2], a = step;
  for (let i = 1; i < n; i++) {
    const [, , h, l] = bars[i], p1 = bars[i - 1], p2 = bars[Math.max(0, i - 2)]; s += a * (ep - s); s = on ? Math.min(s, p1[3], p2[3]) : Math.max(s, p1[2], p2[2]);
    if (on ? l < s : h > s) { on = !on; s = on ? Math.min(ep, l) : Math.max(ep, h); ep = on ? h : l; a = step; } else if (on ? h > ep : l < ep) { ep = on ? h : l; a = Math.min(most, a + step); } v[i] = s; up[i] = on;
  } return { v, up };
}
const half = (b, n) => { const h = highest(col(b, 2), n), l = lowest(col(b, 3), n); return h.map((x, i) => x == null ? null : (x + l[i]) / 2); };
export function ichimoku(bars) { const t = half(bars, 9), k = half(bars, 26); return { t, k, a: t.map((x, i) => x == null || k[i] == null ? null : (x + k[i]) / 2), b: half(bars, 52) }; }
// 法人的推算成本：近 60 期買超的那幾天，用當天均價加權。只看買超，不知道他們實際的成交價和賣掉哪些，所以是推算
export function costLine(bars, net, n = 60) {
  const q = bars.map((b, i) => net[i] > 0 ? [net[i], (b[2] + b[3] + b[4]) / 3 * net[i]] : [0, 0]); let v = 0, pv = 0; const first = net.findIndex(x => x != null);
  return bars.map((_, i) => { v += q[i][0]; pv += q[i][1]; if (i >= n) { v -= q[i - n][0]; pv -= q[i - n][1]; } return first < 0 || i < first + 19 || v <= 1e-9 ? null : pv / v; });
}
const flow = (c, k) => roll(padLeft(c.chip[k], c.days), c.end, 'sum'), vol = c => c.bars.some(b => b[5] > 0), many = n => c => c.bars.length > n;
export const OVERS = [
  { id: 'ema', name: 'EMA 12、26', group: '均線', how: '指數平均線，最近的價格算得比較重，轉得比一般均線快。12 在 26 上面偏多。MACD 就是這兩條的差。', has: many(26), calc: c => { const v = col(c.bars, 4); return [line('EMA 12', ema(v, 12), '--c3'), line('EMA 26', ema(v, 26), '--c5')]; } },
  { id: 'vwap', name: 'VWAP 均價', group: '均線', how: '把成交量算進去的平均價，日線每個月重算一次。在它上面，代表這個月買的人平均是賺的。', has: vol, calc: c => [line('VWAP', vwap(c.bars, c.unit), '--c4')] },
  { id: 'cost', name: '法人推算成本', group: '籌碼', how: '近 60 期外資、投信買超那幾天的平均價，買得多的那天算得比較重。官方沒有公布他們的成交價，這是推算。股價跌到附近，常會看到有人討論法人會不會護盤，但不保證會撐住。', has: c => !!(c.chip.f && c.chip.t), calc: c => [line('外資成本', costLine(c.bars, flow(c, 'f')), '--c1', { dash: 1 }), line('投信成本', costLine(c.bars, flow(c, 't')), '--c5', { dash: 1 })] },
  { id: 'st', name: 'SuperTrend 停損線', group: '趨勢', how: '用平均波動算出一條跟著股價走的線。在股價下面（漲色）當移動停損，收盤跌破就翻到上面（跌色）。盤整時會一直來回翻，容易被洗。', has: many(11), calc: c => { const x = supertrend(c.bars); return [line('SuperTrend', x.v, '--up', { up: x.up })]; } },
  { id: 'sar', name: 'SAR 拋物線', group: '趨勢', how: '一點一點跟著股價走，越走越貼近。點從下面跳到上面，代表這段漲勢的停損點到了。只適合有明確趨勢的時候。', has: many(5), calc: c => { const x = sar(c.bars); return [line('SAR', x.v, '--up', { up: x.up, dot: 1 })]; } },
  { id: 'ichi', name: '一目均衡表', group: '趨勢', how: '中間塗色的是雲。股價在雲上面偏多、下面偏空、裡面是不明。雲越厚，越不容易一次穿過去。', has: many(53), calc: c => { const x = ichimoku(c.bars); return [line('轉換線 9', x.t, '--c1'), line('基準線 26', x.k, '--c2'), line('雲 A', x.a, '--up', { fwd: 26, cloud: 1 }), line('雲 B', x.b, '--dn', { fwd: 26, cloud: 1 })]; } },
  { id: 'dc', name: '唐奇安通道 20', group: '通道', how: '近 20 期的最高和最低。站上前一天的上緣就是創 20 期新高，海龜交易法用它進場。', has: many(20), calc: c => [line('20 期高', highest(col(c.bars, 2), 20), '--c0', { dash: 1 }), line('20 期低', lowest(col(c.bars, 3), 20), '--c0', { dash: 1 })] },
  { id: 'kc', name: '肯特納通道', group: '通道', how: '20 期 EMA 上下各兩倍平均波動。布林通道縮到它裡面，代表波動變得很小，之後常會有比較大的動作，但不知道往哪邊。', has: many(20), calc: c => { const v = col(c.bars, 4), m = ema(v, 20), a = atr(col(c.bars, 2), col(c.bars, 3), v, 10), k = s => m.map((x, i) => x == null || a[i] == null ? null : x + s * 2 * a[i]); return [line('肯特納上', k(1), '--c6', { dash: 1 }), line('肯特納下', k(-1), '--c6', { dash: 1 })]; } },
  { id: 'hl', name: '上一段高低點', group: '通道', how: '上個月（週線看上一季、月線看去年）的最高和最低，很多人拿來當壓力和支撐。', has: many(30), calc: c => { const [h, l] = last(c.bars, c.unit); return [line('上一段最高', h, '--c2', { dash: 1, step: 1 }), line('上一段最低', l, '--c1', { dash: 1, step: 1 })]; } },
];
export const OVER = Object.fromEntries(OVERS.map(o => [o.id, o]));
// 平均 K 線：把開高低收平均過，趨勢看起來比較順，但上面的價格不是真的成交價
export function heikin(bars) { let o = null, c = null; return bars.map(b => { const nc = (b[1] + b[2] + b[3] + b[4]) / 4, no = o == null ? (b[1] + b[4]) / 2 : (o + c) / 2; o = no; c = nc; return [b[0], no, Math.max(b[2], no, nc), Math.min(b[3], no, nc), nc, b[5]]; }); }
