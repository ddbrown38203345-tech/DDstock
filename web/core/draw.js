// 每一種畫線長什麼樣子：把已經換成畫面座標的圖形，拆成線、多邊形、橢圓和文字四種零件。畫圖和「點到哪一個」用同一份零件，兩邊才不會對不起來。不碰畫面
// 零件：{ k: 'l' 線, a, b } { k: 'p' 折線或多邊形, L, close?, fill? 透明度 } { k: 'e' 橢圓, x, y, rx, ry, fill } { k: 't' 文字, x, y, text, at? 對齊, big?, box? 可以點 }
//       共同的：c 顏色變數（沒寫就用圖形自己的）、w 粗細、dash 虛線、ghost 只是裝飾，點不到
// env：{ W, H, y(價格) → 座標, x(第幾根) → 座標, bars, num, idx(日期) → 第幾根, wide(文字, 大小) → 寬 }，後面幾個沒有也能用，只是少了要算價格的標示
import { TOOLS, distance, extend, fibLevels, goal, goalShort, measure, odds, oddsShort, ordered, pointsOf, profile, shift } from './ink.js';

export const MIN = 90; // 部位框至少畫多寬
const l = (a, b, o = {}) => ({ k: 'l', a, b, ...o }), p = (L, o = {}) => ({ k: 'p', L, ...o }), t = (x, y, text, o = {}) => ({ k: 't', x, y, text, ...o });
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }), sign = (v, d = 1) => `${v > 0 ? '+' : ''}${v.toFixed(d)}`;
// 往右延伸：實線畫到第二點，後面用虛線接到畫面邊
const ray = (a, b, W) => { [a, b] = ordered(a, b); return [l(a, b), l(b, extend(a, b, W), { thin: 1, dash: 1 })]; };
const both = (a, b, W) => { if (a.x === b.x) return [l({ x: a.x, y: 0 }, { x: a.x, y: 1e4 })]; const at = x => ({ x, y: a.y + (b.y - a.y) * (x - a.x) / (b.x - a.x) }); return [l(at(0), at(W))]; };
const head = (a, b, size = 11) => { const r = Math.atan2(b.y - a.y, b.x - a.x), q = d => ({ x: b.x - size * Math.cos(r + d), y: b.y - size * Math.sin(r + d) }); return p([b, q(0.42), q(-0.42)], { close: 1, fill: 1, ghost: 1 }); };
const chain = L => L.slice(1).map((b, i) => l(L[i], b));
const names = (L, T) => T.map((x, i) => x && L[i] ? t(L[i].x, L[i].y + (L[i].y <= (L[i - 1] || L[i + 1] || L[i]).y ? -13 : 13), x, { at: 'center', bold: 1 }) : null).filter(Boolean);
const poly = (a, b) => [{ x: a.x, y: a.y }, { x: b.x, y: a.y }, { x: b.x, y: b.y }, { x: a.x, y: b.y }];
export const curve = (a, b, e, n = 24) => { const c = { x: 2 * e.x - (a.x + b.x) / 2, y: 2 * e.y - (a.y + b.y) / 2 }; return Array.from({ length: n + 1 }, (_, i) => { const u = i / n, v = 1 - u; return { x: v * v * a.x + 2 * v * u * c.x + u * u * b.x, y: v * v * a.y + 2 * v * u * c.y + u * u * b.y }; }); };

// 一段 K 棒的平均走向：最小平方法的直線，加上兩倍標準差的範圍
export function regress(bars, i, j) {
  const L = bars.slice(Math.min(i, j), Math.max(i, j) + 1).map(b => b[4]), n = L.length; if (n < 3) return null;
  const mx = (n - 1) / 2, my = L.reduce((a, b) => a + b, 0) / n; let sxy = 0, sxx = 0, syy = 0; L.forEach((v, k) => { sxy += (k - mx) * (v - my); sxx += (k - mx) ** 2; syy += (v - my) ** 2; });
  const m = sxy / sxx, from = my - m * mx, dev = Math.sqrt(L.reduce((s, v, k) => s + (v - from - m * k) ** 2, 0) / n); return { from, to: from + m * (n - 1), dev, r: syy ? sxy / Math.sqrt(sxx * syy) : 0, n };
}
// 從某一根起的成交量加權平均價，和上下一個標準差
export function vwapFrom(bars, i) {
  let v = 0, pv = 0, ppv = 0; const out = []; for (let k = Math.max(0, i); k < bars.length; k++) { const [, , h, lo, c, q] = bars[k], x = (h + lo + c) / 3; v += q; pv += x * q; ppv += x * x * q; const m = v ? pv / v : null; out.push(m == null ? null : { i: k, m, sd: Math.sqrt(Math.max(0, ppv / v - m * m)) }); }
  return out;
}
// 分價量最集中的七成：從成交最多的價位往兩邊加，直到占七成
export function valueArea(P, share = 0.7) {
  const all = P.reduce((s, q) => s + q.v, 0); if (!all) return null; let a = P.reduce((m, q, i) => q.v > P[m].v ? i : m, 0), b = a, sum = P[a].v; const poc = a;
  while (sum < all * share && (a > 0 || b < P.length - 1)) { const lo = a > 0 ? P[a - 1].v : -1, hi = b < P.length - 1 ? P[b + 1].v : -1; if (hi >= lo) sum += P[++b].v; else sum += P[--a].v; }
  return { poc, a, b };
}
// 五浪的三條規則，不合的寫出來。價格由起點到第五浪
export function waveRules(P) {
  if (P.length < 6) return []; const up = P[1] > P[0], d = (a, b) => up ? b - a : a - b, out = [];
  if (d(P[0], P[2]) <= 0) out.push('第 2 浪跌破起點'); if (d(P[2], P[3]) < d(P[0], P[1]) && d(P[2], P[3]) < d(P[4], P[5])) out.push('第 3 浪最短'); if (d(P[1], P[4]) <= 0) out.push('第 4 浪碰到第 1 浪'); return out;
}

export function geo(s, env) {
  const { W, H, y, x, num = v => v.toFixed(2), bars, idx } = env, L = pointsOf(s), [a, b, e] = L, need = TOOLS[s.t]?.points, raw = s.src ? pointsOf(s.src) : [], price = k => raw[k] && env.price ? env.price(raw[k]) : null, P = raw.map((_, k) => price(k)), full = L.length >= Math.min(need, 3) && !(need > 3 && !TOOLS[s.t].many && !TOOLS[s.t].free && L.length < need);
  const at = d => idx ? idx(d) : null, day = d => d ? d.replaceAll('-', '/') : '';
  switch (s.t) {
    case 'h': return [l({ x: 0, y: a.y }, { x: W, y: a.y }), ...(s.src ? [t(6, a.y - 11, num(raw[0].p), { ghost: 1 })] : [])];
    case 'hr': return [l(a, { x: W, y: a.y }), ...(P[0] ? [t(Math.min(a.x + 6, W - 60), a.y - 11, num(P[0]), { ghost: 1 })] : [])];
    case 'v': return [l({ x: a.x, y: 0 }, { x: a.x, y: H }), ...(raw[0] ? [t(a.x + 4, H - 12, day(raw[0].d), { ghost: 1 })] : [])];
    case 'cr': return [l({ x: 0, y: a.y }, { x: W, y: a.y }), l({ x: a.x, y: 0 }, { x: a.x, y: H }), ...(P[0] ? [t(a.x + 5, a.y - 11, `${num(P[0])}　${day(raw[0].d)}`, { ghost: 1 })] : [])];
    case 'pt': return [t(a.x + 12, a.y, P[0] ? num(P[0]) : '', { box: 1, solid: 1 }), p([{ x: a.x, y: a.y }, { x: a.x + 12, y: a.y - 7 }, { x: a.x + 12, y: a.y + 7 }], { close: 1, fill: 1 })];
    case 'mu': case 'md': { const k = s.t === 'mu' ? 1 : -1, q = (dx, dy) => ({ x: a.x + dx, y: a.y + dy * k }); return [p([q(0, 2), q(9, 13), q(4, 13), q(4, 25), q(-4, 25), q(-4, 13), q(-9, 13)], { close: 1, fill: 1, c: s.k ? undefined : k > 0 ? '--up' : '--dn' })]; }
    case 'fl': return [l(a, { x: a.x, y: a.y - 26 }), p([{ x: a.x, y: a.y - 26 }, { x: a.x + 17, y: a.y - 20 }, { x: a.x, y: a.y - 14 }], { close: 1, fill: 1 })];
    case 'em': return [t(a.x, a.y, s.x || '⭐', { at: 'center', box: 1, big: [18, 24, 32, 42][(s.w || 2) - 1], bare: 1 })];
    case 'm': return [t(a.x, a.y, s.x || '', { box: 1, big: [13, 15, 19, 24][(s.w || 2) - 1], bold: 1 })];
    case 'aw': {
      const i = raw[0] && bars ? at(raw[0].d) : null; if (i == null || i >= bars.length) return [l({ x: a.x, y: 0 }, { x: a.x, y: H }, { dash: 1 })];
      const V = vwapFrom(bars, i).filter(Boolean), line = f => V.map(q => ({ x: x(q.i), y: y(f(q)) })).filter(q => q.x != null && q.y != null); if (!V.length) return [l({ x: a.x, y: 0 }, { x: a.x, y: H }, { dash: 1 })];
      const m = line(q => q.m), z = m.at(-1); return [p(m), p(line(q => q.m + q.sd), { thin: 1, dash: 1, ghost: 1 }), p(line(q => q.m - q.sd), { thin: 1, dash: 1, ghost: 1 }), ...(z ? [t(Math.min(z.x, W) - 4, z.y - 12, `均價 ${num(V.at(-1).m)}`, { at: 'right', ghost: 1 })] : [])];
    }
  }
  if (!b) return [];
  if (s.t === 'l') return ray(a, b, W);
  if (s.t === 'xl') return both(a, b, W);
  if (s.t === 'ar') return [l(a, b), head(a, b)];
  if (s.t === 'c') { if (!e) return ray(a, b, W); const [q, r] = shift(a, b, e), [a1, b1] = ordered(a, b), [a2, b2] = ordered(q, r); return [p([a1, extend(a1, b1, W), extend(a2, b2, W), a2], { close: 1, fill: 0.12, bare: 1, ghost: 1 }), ...ray(a, b, W), ...ray(q, r, W)]; }
  if (s.t === 'in') { const m = env.price && P[1] ? measure(P[0], P[1], at(raw[0].d) ?? 0, at(raw[1].d) ?? 0) : null, c = mid(a, b), deg = Math.round(Math.atan2(a.y - b.y, Math.abs(b.x - a.x)) * 180 / Math.PI); return [l(a, b), ...(m ? [t(c.x + 8, c.y + 14, `${sign(m.pct)}%　${m.bars} 根　${deg}°`, { ghost: 1 })] : [])]; }
  if (s.t === 'b') return [p(poly(a, b), { close: 1, fill: 0.12 })];
  if (s.t === 'el') return [{ k: 'e', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, rx: Math.abs(b.x - a.x) / 2, ry: Math.abs(b.y - a.y) / 2, fill: 0.12 }];
  if (s.t === 'tr') return e ? [p([a, b, e], { close: 1, fill: 0.12 })] : [l(a, b)];
  if (s.t === 'ac') return [e ? p(curve(a, b, e)) : l(a, b)];
  if (s.t === 'br') return [p(L, { soft: 1 })];
  if (s.t === 'hl') return [p(L, { soft: 1, w: [8, 14, 20, 28][(s.w || 2) - 1], alpha: 0.35 })];
  if (s.t === 'pl') return [p(L)];
  if (s.t === 'pa') return [p(L), head(L.at(-2), L.at(-1))];
  if (s.t === 'co') return [l(a, b, { thin: 1 }), { k: 'e', x: a.x, y: a.y, rx: 3, ry: 3, fill: 1, ghost: 1 }, t(b.x, b.y, s.x || '', { box: 1, frame: 1, big: [12, 14, 18, 22][(s.w || 2) - 1] })];
  if (s.t === 'rg') {
    const i = raw[0] ? at(raw[0].d) : null, j = raw[1] ? at(raw[1].d) : null, R = bars && i != null && j != null ? regress(bars, Math.min(i, bars.length - 1), Math.min(j, bars.length - 1)) : null; if (!R) return [l(a, b)];
    const [q, r] = ordered(a, b), f = k => [{ x: q.x, y: y(R.from + k * R.dev) }, { x: r.x, y: y(R.to + k * R.dev) }], u = f(2), d = f(-2), m = f(0); if ([...u, ...d, ...m].some(z => z.y == null)) return [l(a, b)];
    return [p([...u, d[1], d[0]], { close: 1, fill: 0.12, bare: 1, ghost: 1 }), l(...u), l(...d), l(...m, { dash: 1 }), t(q.x + 4, Math.max(u[0].y, d[0].y) + 12, `${R.to >= R.from ? '往上' : '往下'}　貼合度 ${Math.abs(R.r).toFixed(2)}`, { ghost: 1 })];
  }
  if (s.t === 'ft') { if (!e) return [l(a, b)]; const q = [{ x: a.x, y: e.y }, { x: b.x, y: e.y }]; return [p([a, b, q[1], q[0]], { close: 1, fill: 0.12, bare: 1, ghost: 1 }), l(a, b), l(...q)]; }
  if (s.t === 'pf') { if (!e) return [l(a, b)]; const m = mid(b, e), far = (q, dx, dy) => { const k = dx > 0 ? (W - q.x) / dx : 1; return { x: q.x + dx * Math.max(1, k), y: q.y + dy * Math.max(1, k) }; }, dx = m.x - a.x, dy = m.y - a.y; return [p([b, far(b, dx, dy), far(e, dx, dy), e], { close: 1, fill: 0.08, bare: 1, ghost: 1 }), l(b, e, { thin: 1 }), l(a, far(m, dx, dy)), l(b, far(b, dx, dy)), l(e, far(e, dx, dy))]; }
  if (s.t === 'p' || s.t === 'ps') {
    const short = s.t === 'ps', G = short ? goalShort : goal, O = short ? oddsShort : odds, target = P[2] ?? (P[1] != null ? G(P[0], P[1]) : null), end = e || { x: b.x, y: (target != null && y ? y(target) : null) ?? a.y + (a.y - b.y) * 2 }, x0 = Math.min(a.x, b.x, end.x), w = Math.max(a.x, b.x, end.x, x0 + MIN) - x0, o = P[1] != null ? O(P[0], P[1], target) : null, ok = short ? P[1] > P[0] : P[1] < P[0], line = (q, c) => l({ x: x0, y: q }, { x: x0 + w, y: q }, { c, w: 1.5 }), box = (q, c, fill) => p(poly({ x: x0, y: a.y }, { x: x0 + w, y: q }), { close: 1, fill, bare: 1, ghost: 1, c });
    return [box(end.y, '--up', 0.18), box(b.y, '--dn', 0.24), line(a.y, '--ink'), line(b.y, '--dn'), line(end.y, '--up'), ...(o ? [ok && t(x0 + 4, end.y + (end.y < a.y ? -11 : 11), `目標 ${num(target)}　${short ? '跌' : '漲'} ${Math.abs(o.gain).toFixed(1)}%`, { c: '--ink', ghost: 1, keep: 1 }), t(x0 + 4, a.y, `${short ? '放空' : '買'} ${num(P[0])}${ok ? `　賺賠比 ${o.rr.toFixed(1)}` : ''}`, { c: '--ink', ghost: 1, keep: 1 }), t(x0 + 4, b.y + (b.y > a.y ? 11 : -11), `停損 ${num(P[1])}　${(-Math.abs(o.risk)).toFixed(1)}%`, { c: '--ink', ghost: 1, keep: 1 })].filter(Boolean) : [])];
  }
  if (['rp', 'rd', 'rb', 'r'].includes(s.t)) {
    const i = raw[0] ? at(raw[0].d) : null, j = raw[1] ? at(raw[1].d) : null, m = P[1] != null && i != null ? measure(P[0], P[1], i, j) : null, c = s.t === 'rd' ? undefined : !m || m.pct >= 0 ? '--up' : '--dn', q = mid(a, b), out = [p(poly(a, b), { close: 1, fill: 0.16, bare: s.t === 'r' ? 1 : 0, c })];
    if (s.t === 'rp' || s.t === 'rb') out.push(l({ x: q.x, y: a.y }, { x: q.x, y: b.y }, { c }), head({ x: q.x, y: a.y }, { x: q.x, y: b.y }, 9)); if (s.t === 'rd' || s.t === 'rb') out.push(l({ x: a.x, y: q.y }, { x: b.x, y: q.y }, { c }), head({ x: a.x, y: q.y }, { x: b.x, y: q.y }, 9)); if (s.t === 'r') out.push(l(a, b, { c }));
    for (const z of out) if (z.fill === 1) z.c = c;
    if (m) { const days = Math.round(Math.abs(Date.parse(raw[1].d) - Date.parse(raw[0].d)) / 864e5), vol = s.t !== 'rp' && bars ? bars.slice(Math.min(i, j), Math.max(i, j) + 1).reduce((s, z) => s + (z[5] || 0), 0) : 0, l1 = `${sign(m.pct)}%　${m.diff > 0 ? '+' : ''}${num(m.diff)}`, l2 = `${m.bars} 根　${days} 天`, top = Math.min(a.y, b.y) - 12, low = Math.max(a.y, b.y) + 13; out.push(t(q.x, s.t === 'rd' ? low : top, s.t === 'rd' ? l2 : s.t === 'r' ? `${l1}　${m.bars} 根` : l1, { at: 'center', c: '--ink', ghost: 1, keep: 1 })); if (s.t === 'rb') out.push(t(q.x, low, l2, { at: 'center', c: '--ink', ghost: 1, keep: 1 })); if (vol && s.t !== 'r' && env.brief) out.push(t(q.x, low + 19, `成交 ${env.brief(vol)}`, { at: 'center', c: '--ink', ghost: 1, keep: 1 })); }
    return out;
  }
  if (s.t === 'zm') return [p(poly({ x: a.x, y: 0 }, { x: b.x, y: H }), { close: 1, fill: 0.16 })];
  if (s.t === 'vp') {
    const i = raw[0] ? at(raw[0].d) : null, j = raw[1] ? at(raw[1].d) : null, [q, r] = ordered(a, b), edge = [l({ x: q.x, y: 0 }, { x: q.x, y: H }, { thin: 1, dash: 1 }), l({ x: r.x, y: 0 }, { x: r.x, y: H }, { thin: 1, dash: 1 })], V = bars && i != null && j != null ? profile(bars.slice(Math.min(i, j), Math.max(i, j) + 1), 30) : []; if (!V.length) return edge;
    const A = valueArea(V), most = V[A.poc].v, w = Math.max(40, r.x - q.x) * 0.75, out = V.flatMap((z, k) => { const y1 = y(z.hi), y0 = y(z.lo); return y1 == null || y0 == null || !z.v ? [] : [p(poly({ x: q.x, y: y1 + 0.5 }, { x: q.x + z.v / most * w, y: Math.max(y1 + 1.5, y0 - 0.5) }), { close: 1, fill: k === A.poc ? 0.85 : k >= A.a && k <= A.b ? 0.45 : 0.2, bare: 1, ghost: 1 })]; }), poc = (V[A.poc].lo + V[A.poc].hi) / 2, py = y(poc);
    return [...out, ...edge, ...(py == null ? [] : [l({ x: q.x, y: py }, { x: r.x, y: py }), t(q.x + 4, py - 11, `成交最多 ${num(poc)}`, { ghost: 1 }), t(q.x + 4, (y(V[A.b].hi) ?? py) - 11, `七成的量在 ${num(V[A.a].lo)}～${num(V[A.b].hi)}`, { ghost: 1 })])];
  }
  if (s.t === 'f') {
    const x0 = Math.min(a.x, b.x), lv = P[1] != null && y ? fibLevels(P[0], P[1], s.o).map(z => ({ r: z.r, p: z.p, y: y(z.p) })) : fibLevels(0, 1, s.o).map(z => ({ r: z.r, y: b.y + (a.y - b.y) * z.r }));
    const show = lv.filter(z => z.y != null); return [l(a, b, { w: 1, dash: 1 }), ...show.slice(1).map((z, k) => p(poly({ x: x0, y: show[k].y }, { x: W, y: z.y }), { close: 1, fill: k % 2 ? 0.03 : 0.07, bare: 1, ghost: 1 })), ...show.flatMap(z => [l({ x: x0, y: z.y }, { x: W, y: z.y }, { w: [0.382, 0.5, 0.618].includes(z.r) ? 1.5 : 0.9 }), ...(z.p == null ? [] : [t(Math.max(4, x0 + 4), z.y - 9, `${sign(z.r * 100).replace('+', '').replace('.0', '')}%　${num(z.p)}`, { ghost: 1 })])])];
  }
  if (s.t === 'fx') {
    if (!e) return [l(a, b, { dash: 1 })]; const R = [0, 0.382, 0.618, 1, 1.272, 1.618, ...(s.o ? [2, 2.618] : [])], lv = R.map(r => P[2] != null && y ? { r, p: P[2] + (P[1] - P[0]) * r, y: y(P[2] + (P[1] - P[0]) * r) } : { r, y: e.y + (b.y - a.y) * r }).filter(z => z.y != null && (z.p == null || z.p > 0));
    return [l(a, b, { w: 1, dash: 1 }), l(b, e, { w: 1, dash: 1 }), ...lv.flatMap(z => [l({ x: e.x, y: z.y }, { x: W, y: z.y }, { w: [0.618, 1, 1.618].includes(z.r) ? 1.5 : 0.9 }), ...(z.p == null ? [] : [t(e.x + 4, z.y - 9, `${sign(z.r * 100).replace('+', '').replace('.0', '')}%　${num(z.p)}`, { ghost: 1 })])])];
  }
  if (s.t === 'fz') { const i = raw[0] ? at(raw[0].d) : null, j = raw[1] ? at(raw[1].d) : null, step = i != null && j != null ? j - i : null; if (!step || !x) return [l(a, b, { dash: 1 })]; return [0, 1, 2, 3, 5, 8, 13, 21, 34].flatMap(k => { const q = x(i + step * k); return q == null || q < 0 || q > W ? [] : [l({ x: q, y: 0 }, { x: q, y: H }, k ? { w: 1 } : {}), t(q + 3, H - 12, String(k), { ghost: 1 })]; }); }
  if (s.t === 'ff' || s.t === 'gf') {
    const far = (dx, dy) => { const k = dx > 0 ? Math.max(1, (W - a.x) / dx) : 1; return { x: a.x + dx * k, y: a.y + dy * k }; }, dx = b.x - a.x, dy = b.y - a.y, R = s.t === 'ff' ? [[1, 1, '100'], [1, 0.618, '61.8'], [1, 0.5, '50'], [1, 0.382, '38.2']] : [[1, 1, '1×1'], [1, 2, '1×2'], [1, 4, '1×4'], [2, 1, '2×1'], [4, 1, '4×1']];
    return R.flatMap(([u, v, name], k) => { const q = far(dx * u, dy * v), z = q.x > W - 40 ? { x: W - 40, y: a.y + (q.y - a.y) * (W - 40 - a.x) / (q.x - a.x || 1) } : q; return [l(a, q, k ? { w: 1 } : {}), t(z.x, Math.max(10, Math.min((H || 1e4) - 10, z.y)), name, { ghost: 1 })]; });
  }
  if (TOOLS[s.t]?.g === 'pat') {
    const out = chain(L), ratio = (i, j, k) => P[k] != null ? Math.abs((P[k] - P[j]) / (P[j] - P[i] || 1)) : null, tag = (i, j, v) => v == null ? null : t(mid(L[i], L[j]).x, mid(L[i], L[j]).y, v.toFixed(3).replace(/0+$/, '').replace(/\.$/, ''), { at: 'center', ghost: 1 });
    if (s.t === 'ab') { if (L[2]) out.push(l(L[0], L[2], { thin: 1, dash: 1, ghost: 1 })); if (L[3]) out.push(l(L[1], L[3], { thin: 1, dash: 1, ghost: 1 })); return [...out, tag(0, 2, ratio(0, 1, 2)), tag(1, 3, ratio(1, 2, 3)), ...names(L, ['A', 'B', 'C', 'D'])].filter(Boolean); }
    if (s.t === 'xa') { const f = o => p(o, { close: 1, fill: 0.12, bare: 1, ghost: 1 }); if (L[2]) out.unshift(f([L[0], L[1], L[2]])); if (L[4]) out.unshift(f([L[2], L[3], L[4]])); return [...out, L[2] && tag(0, 2, ratio(0, 1, 2)), L[3] && tag(1, 3, ratio(1, 2, 3)), L[4] && tag(2, 4, ratio(2, 3, 4)), L[4] && P[4] != null && tag(0, 4, Math.abs((P[4] - P[1]) / (P[1] - P[0] || 1))), ...names(L, ['X', 'A', 'B', 'C', 'D'])].filter(Boolean); }
    if (s.t === 'tp') { if (!full) return out; const c = [[L[0], L[2]], [L[1], L[3]]].map(([q, r]) => both(q, r, W)[0]).map(z => l(z.a, z.b)), end = L[3].x + (L[3].x - L[0].x) * 0.6, cut = (q, r) => ({ x: Math.min(W, end), y: q.y + (r.y - q.y) * (Math.min(W, end) - q.x) / (r.x - q.x || 1) }); void c; return [p([L[0], cut(L[0], L[2]), cut(L[1], L[3]), L[1]], { close: 1, fill: 0.1, bare: 1, ghost: 1 }), l(L[0], cut(L[0], L[2])), l(L[1], cut(L[1], L[3])), ...chain(L).map(z => ({ ...z, thin: 1 })), ...names(L, ['1', '2', '3', '4'])]; }
    if (s.t === 'hs') { if (L[2]) out.unshift(p(L.slice(0, 3), { close: 1, fill: 0.1, bare: 1, ghost: 1 })); if (L[4]) out.unshift(p(L.slice(2, 5), { close: 1, fill: 0.16, bare: 1, ghost: 1 }), ...both(L[2], L[4], W).map(z => ({ ...z, dash: 1 }))); if (L[6]) out.unshift(p(L.slice(4, 7), { close: 1, fill: 0.1, bare: 1, ghost: 1 })); return [...out, ...names(L, ['', '左肩', '', '頭', '', '右肩'])]; }
    const bad = s.t === 'e5' ? waveRules(P) : []; return [...out, ...names(L, s.t === 'e5' ? ['0', '1', '2', '3', '4', '5'] : ['0', 'A', 'B', 'C']), ...(bad.length ? [t(L.at(-1).x + 8, L.at(-1).y + 24, `不合規則：${bad.join('、')}`, { c: '--crit', ghost: 1, keep: 1 })] : [])];
  }
  return [l(a, b)];
}

// 文字占的範圍。寬度沒有真的量過就用字數估
const wide = (z, env) => env?.wide ? env.wide(z.text, z.big || 12, z.bold) : [...z.text].reduce((s, c) => s + (c > '\u2e80' ? 1 : 0.6), 0) * (z.big || 12);
export function boxOf(z, env) { const w = wide(z, env) + (z.bare ? 0 : 8), h = (z.big || 12) * 0.85 + 3, W = env?.W ?? Infinity; let x = z.at === 'right' ? z.x - w : z.at === 'center' ? z.x - w / 2 : z.x; if (z.box || z.keep) x = Math.max(2, Math.min(x, W - w - 2)); const y = z.keep && env?.H ? Math.max(10, Math.min(env.H - 10, z.y)) : z.y; return { l: x, r: x + w, t: y - h, b: y + h, y }; }
function far(z, q, env) {
  if (z.k === 'l') return distance(q, z.a, z.b);
  if (z.k === 'p') { const L = z.close ? [...z.L, z.L[0]] : z.L; let d = Infinity; for (let i = 1; i < L.length; i++) d = Math.min(d, distance(q, L[i - 1], L[i])); return Math.max(0, d - (z.w || 0) / 2); }
  if (z.k === 'e') { const rx = Math.max(1, z.rx), ry = Math.max(1, z.ry), k = Math.hypot((q.x - z.x) / rx, (q.y - z.y) / ry); return Math.abs(k - 1) * Math.min(rx, ry); }
  const o = boxOf(z, env); return z.box ? Math.hypot(Math.max(o.l - q.x, 0, q.x - o.r), Math.max(o.t - q.y, 0, q.y - o.b)) : Infinity;
}
// 點到哪一個圖形：shapes 已換成座標，回傳 id；沒點到是 null
export function hit(shapes, q, W, tol = 9, env = {}) {
  let id = null, best = tol; for (const s of shapes) for (const z of s.g || geo(s, { W, H: 1e4, ...env })) { if (z.ghost) continue; const d = far(z, q, { W, ...env }); if (d < best) { best = d; id = s.id; } } return id;
}
// 已選取的圖形上，手指按在第幾個端點；不在端點上回傳 −1。只有一個點的圖形整個拖，筆跡也是
export function grip(s, q, tol = 12) { let best = tol, at = -1; const L = pointsOf(s); if (L.length > 1 && !TOOLS[s.t].free) L.forEach((v, i) => { const d = Math.hypot(q.x - v.x, q.y - v.y); if (d < best) { best = d; at = i; } }); return at; }
