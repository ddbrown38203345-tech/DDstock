// 照固定規則看趨勢：找轉折、判斷高低點有沒有墊高、自動畫趨勢線、支撐壓力、缺口和背離。只描述已經發生的，不預測。不碰畫面
import { atr, rsi, sma } from './indicators.js';

const col = (b, k) => b.map(r => r[k]);
// 轉折：從高點拉回（或從低點反彈）超過 k 倍的平均波動才算。最後一個還沒確定，標 open
export function swings(bars, k = 3) {
  const A = atr(col(bars, 2), col(bars, 3), col(bars, 4)), out = []; if (bars.length < 20) return out; let dir = 0, hi = 0, lo = 0;
  for (let i = 1; i < bars.length; i++) {
    const g = (A[i] ?? A.find(x => x != null) ?? bars[i][4] * 0.02) * k; if (bars[i][2] >= bars[hi][2]) hi = i; if (bars[i][3] <= bars[lo][3]) lo = i;
    if (dir >= 0 && bars[hi][2] - bars[i][3] >= g && hi < i) { out.push({ i: hi, p: bars[hi][2], up: true }); dir = -1; lo = i; for (let j = hi + 1; j <= i; j++) if (bars[j][3] <= bars[lo][3]) lo = j; hi = i; } else if (dir <= 0 && bars[i][2] - bars[lo][3] >= g && lo < i) { out.push({ i: lo, p: bars[lo][3], up: false }); dir = 1; hi = i; for (let j = lo + 1; j <= i; j++) if (bars[j][2] >= bars[hi][2]) hi = j; lo = i; }
  }
  if (dir) { const i = dir > 0 ? hi : lo; if (i !== out.at(-1)?.i) out.push({ i, p: dir > 0 ? bars[i][2] : bars[i][3], up: dir > 0, open: true }); }
  // 和前一個同邊的比：高點更高、低點更低……
  return out.map((s, j) => { const was = out.slice(0, j).findLast(x => x.up === s.up); return { ...s, tag: was ? `${s.up ? '高' : '低'}${s.p > was.p ? '↑' : s.p < was.p ? '↓' : '＝'}` : '' }; });
}
// 現在的結構：最近兩個確定的高點和低點都墊高是往上，都降低是往下，其他算盤整
export function structure(bars, S = swings(bars)) {
  const ok = S.filter(s => !s.open), two = l => [l.filter(s => s.up).slice(-2), l.filter(s => !s.up).slice(-2)], kind = ([H, L]) => H.length < 2 || L.length < 2 ? '' : H[1].p > H[0].p && L[1].p > L[0].p ? 'up' : H[1].p <= H[0].p && L[1].p <= L[0].p ? 'dn' : 'side', [H, L] = two(ok), c = bars.at(-1)?.[4]; if (!kind([H, L])) return null;
  // 剛出現的那個轉折還沒往原本的方向走，收盤又穿過另一邊：原本的趨勢被破壞，不只是盤整
  const hh = H[1].p > H[0].p, hl = L[1].p > L[0].p, was = kind(two(ok.slice(0, -1))); let k = kind([H, L]); if (k === 'side' && (was === 'up' && c < L[1].p || was === 'dn' && c > H[1].p)) k = was; const broke = k === 'up' && c < L[1].p ? 'dn' : k === 'dn' && c > H[1].p ? 'up' : '';
  return { k, hh, hl, broke, hi: H[1], lo: L[1], key: k === 'up' ? L[1].p : k === 'dn' ? H[1].p : null };
}
// 檢查表：五項各自是偏多、偏空還是不明，再寫一句結論
export function checklist(bars, unit = '日') {
  const close = col(bars, 4), c = close.at(-1), S = swings(bars), T = structure(bars, S), m20 = sma(close, 20), m60 = sma(close, 60), row = (name, v, why) => ({ name, v, why }), out = [], up = (a, n) => a.at(-1) != null && a.at(-1 - n) != null ? Math.sign(a.at(-1) - a.at(-1 - n)) : 0;
  if (T) out.push(row('高低點', T.broke ? 0 : { up: 1, dn: -1, side: 0 }[T.k], T.broke ? `原本${T.k === 'up' ? '往上' : '往下'}，但收盤已經${T.k === 'up' ? '跌破前一個低點' : '站上前一個高點'}，結構被破壞了` : { up: '高點更高、低點也墊高', dn: '高點變低、低點也更低', side: T.hh ? '高點更高，但低點更低，上下震盪變大' : '高點變低、低點墊高，正在收斂' }[T.k]));
  if (m20.at(-1) != null) out.push(row(`20 ${unit}均線`, c > m20.at(-1) && up(m20, 3) > 0 ? 1 : c < m20.at(-1) && up(m20, 3) < 0 ? -1 : 0, `股價在${c > m20.at(-1) ? '上' : '下'}面，均線往${up(m20, 3) >= 0 ? '上' : '下'}`));
  if (m60.at(-1) != null) out.push(row(`60 ${unit}均線`, c > m60.at(-1) && up(m60, 5) > 0 ? 1 : c < m60.at(-1) && up(m60, 5) < 0 ? -1 : 0, `股價在${c > m60.at(-1) ? '上' : '下'}面，均線往${up(m60, 5) >= 0 ? '上' : '下'}`));
  const L = bars.slice(-20), uv = L.filter((b, i) => i && b[4] > L[i - 1][4]).reduce((s, b) => s + b[5], 0), dv = L.filter((b, i) => i && b[4] < L[i - 1][4]).reduce((s, b) => s + b[5], 0); if (uv + dv > 0) out.push(row('量', uv > dv * 1.2 ? 1 : dv > uv * 1.2 ? -1 : 0, `近 20 ${unit}，上漲時的量${uv > dv * 1.2 ? '比較大' : dv > uv * 1.2 ? '比較小' : '和下跌時差不多'}`));
  const D = diverge(bars, S).filter(d => d.b >= bars.length - 25).at(-1); if (D) out.push(row('背離', D.up ? 1 : -1, D.up ? '股價創新低、RSI 沒有，跌的力道變弱' : '股價創新高、RSI 沒有，漲的力道變弱'));
  const n = out.reduce((s, r) => s + r.v, 0), k = T?.broke ? 'turn' : T?.k === 'up' && n >= 2 ? 'up' : T?.k === 'dn' && n <= -2 ? 'dn' : 'side';
  return { k, rows: out, T, S, say: { up: '往上的趨勢', dn: '往下的趨勢', side: '沒有明確方向，先當盤整', turn: '原本的趨勢剛被破壞，先等新的高低點' }[k] };
}
// 自動趨勢線：連兩個同邊的轉折，之後收盤都沒有明顯穿過去。碰到越多次、越近的越好
export function autoLines(bars, S = swings(bars), near = 250) {
  const n = bars.length, a = atr(col(bars, 2), col(bars, 3), col(bars, 4)).at(-1) || bars.at(-1)[4] * 0.02, out = [];
  for (const up of [false, true]) {
    const P = S.filter(s => s.up === up && !s.open && s.i > n - near); let best = null;
    for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
      const m = (P[j].p - P[i].p) / (P[j].i - P[i].i), at = x => P[i].p + m * (x - P[i].i); if (up ? m > 0 : m < 0) continue; let ok = at(n - 1) > 0; for (let x = P[i].i; ok && x < n; x++) if (up ? bars[x][4] > at(x) + a * 0.4 : bars[x][4] < at(x) - a * 0.4) ok = false; if (!ok) continue;
      const hit = P.filter(s => s.i >= P[i].i && Math.abs(s.p - at(s.i)) < a * 0.6).length, far = Math.abs(bars.at(-1)[4] - at(n - 1)) / a, score = hit * 3 + (P[j].i - P[i].i) / 40 - far / 3; if (far < 12 && (!best || score > best.score)) best = { up, a: P[i], b: P[j], hit, score, now: at(n - 1) };
    } if (best) out.push(best);
  } return out;
}
// 支撐和壓力：轉折價位靠得很近的算同一個，至少碰過兩次。回傳離現在最近的幾個
export function levels(bars, S = swings(bars, 2), most = 4) {
  const c = bars.at(-1)[4], a = atr(col(bars, 2), col(bars, 3), col(bars, 4)).at(-1) || c * 0.02, G = []; for (const s of S.filter(s => s.i > bars.length - 500).sort((x, y) => x.p - y.p)) { const g = G.at(-1); if (g && s.p - g.p <= a) { g.L.push(s); g.p = g.L.reduce((t, x) => t + x.p, 0) / g.L.length; } else G.push({ p: s.p, L: [s] }); }
  return G.filter(g => g.L.length >= 2).map(g => ({ p: g.p, n: g.L.length, i: Math.max(...g.L.map(s => s.i)), up: g.p > c })).sort((x, y) => Math.abs(x.p - c) - Math.abs(y.p - c)).slice(0, most);
}
// 還沒補的缺口：今天的最低比昨天的最高還高（或相反），而且到現在都沒有回到那裡
export function gaps(bars, near = 120, least = 0.01) {
  const out = []; for (let i = Math.max(1, bars.length - near); i < bars.length; i++) { const p = bars[i - 1], b = bars[i], up = b[3] > p[2]; if (!up && !(b[2] < p[3])) continue; let lo = up ? p[2] : b[2], hi = up ? b[3] : p[3]; if (hi / lo - 1 < least) continue; for (let j = i + 1; j < bars.length && hi > lo; j++) if (up) hi = Math.min(hi, bars[j][3]); else lo = Math.max(lo, bars[j][2]); if (hi > lo) out.push({ i, lo, hi, up }); } return out.slice(-6);
}
// 背離：相鄰兩個高點，股價更高、RSI 卻更低（低點相反）
export function diverge(bars, S = swings(bars)) {
  const r = rsi(col(bars, 4)), out = []; for (const up of [true, false]) { const P = S.filter(s => s.up === up); for (let j = 1; j < P.length; j++) { const [a, b] = [P[j - 1], P[j]], ra = r[a.i], rb = r[b.i]; if (ra == null || rb == null || b.i - a.i > 90) continue; if (up ? b.p > a.p && rb < ra - 3 && ra > 55 : b.p < a.p && rb > ra + 3 && ra < 45) out.push({ a: a.i, b: b.i, pa: a.p, pb: b.p, up: !up }); } } return out.sort((x, y) => x.b - y.b);
}
// 均線扣抵：下一根會拿掉的那一天。現在的價格比它高，均線就會往上
export function deduct(bars, n) { const i = bars.length - n; if (i < 0) return null; return { n, i, p: bars[i][4], up: bars.at(-1)[4] > bars[i][4] }; }
// 最近一段大的走勢，拿來自動畫黃金分割
export function leg(S) { const L = S.slice(-6); let best = null; for (let i = 1; i < L.length; i++) { const d = Math.abs(L[i].p / L[i - 1].p - 1) * (1 + i / 6); if (!best || d > best.d) best = { d, a: L[i - 1], b: L[i] }; } return best; }
