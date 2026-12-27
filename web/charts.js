// 小圖表（SVG）：迷你 K 線、長條、折線、走勢縮圖、資金地圖。大張的互動 K 線在 kchart.js。
import { esc, n, css } from './util.js';
import { sma } from './core/indicators.js';

// 容器寬度改變時重畫；高度變動不重畫，避免來回觸發
const fit = (el, draw) => { let w = 0; const go = () => { const c = el.clientWidth; if (c && c !== w) { w = c; draw(c); } }; new ResizeObserver(go).observe(el); go(); };
const mount = (el, h, fn) => { el.style.position = 'relative'; const tip = document.createElement('div'); tip.className = 'tip'; tip.hidden = true; fit(el, w => { el.innerHTML = fn(w, h); el.append(tip); }); return tip; };
const hover = (el, tip, rows, L, html, R = 0) => {
  const mv = e => { const r = el.getBoundingClientRect(), i = Math.floor((e.clientX - r.left - L) / (r.width - L - R) * rows.length); if (i < 0 || i >= rows.length) { tip.hidden = true; return; } tip.hidden = false; tip.innerHTML = html(rows[i], i); const x = e.clientX - r.left; tip.style.left = Math.max(0, Math.min(r.width - tip.offsetWidth, x - tip.offsetWidth / 2)) + 'px'; tip.style.top = '0'; };
  el.addEventListener('pointermove', mv); el.addEventListener('pointerdown', mv); el.addEventListener('pointerleave', () => { tip.hidden = true; });
};

// 迷你 K 線：只看形狀，點下去再看大圖。bars：[[日期, 開, 高, 低, 收], …]
// end：畫到第幾根為止；vol：下面加成交量；cut：在這一天後面畫一條分隔線；marks：買賣點 [{ d 日期, buy, text }]；lines：水平線 [{ p, text }]
const MC = { 5: 'var(--m5)', 20: 'var(--m20)', 60: 'var(--m60)', 240: 'var(--m240)' }; // 和大張 K 線圖同一套顏色
export function mini(el, bars, { h = 200, count = 90, ma = [20, 60], label = 'K 線縮圖', dp = 2, end = bars.length, marks = [], lines = [], vol = false, cut = null, path = [] } = {}) {
  const from = Math.max(0, end - count), C = bars.map(b => b[4]), v = bars.slice(from, end), M = ma.map(k => sma(C, k).slice(from, end)), W = path.map(q => ({ ...q, i: v.findIndex(b => b[0] === q.d) })).filter(q => q.i >= 0), K = marks.map(m => ({ ...m, i: v.findIndex(b => b[0] >= m.d) })).filter(m => m.i >= 0);
  const all = v.flatMap(b => [b[2], b[3]]).concat(...M.map(m => m.filter(x => x != null)), lines.map(l => l.p)), hi = Math.max(...all), lo = Math.min(...all), pad = K.length ? 34 : 18, vm = vol ? Math.max(1, ...v.map(b => b[5] || 0)) : 0, ci = cut ? v.findIndex(b => b[0] > cut) : -1;
  mount(el, h, (w, HH) => { const VH = vol ? Math.round(HH * 0.18) : 0, H = HH - VH, s = w / v.length, y = p => pad + (hi - p) / (hi - lo || 1) * (H - pad * 2), bw = Math.max(1, s * 0.68), top = v.reduce((a, b, i) => b[2] > v[a][2] ? i : a, 0), low = v.reduce((a, b, i) => b[3] < v[a][3] ? i : a, 0), X = i => i * s + s / 2;
    const tag = (i, p, dy) => `<text x="${Math.max(26, Math.min(w - 26, X(i))).toFixed(1)}" y="${(y(p) + dy).toFixed(1)}" text-anchor="middle">${n(p, p >= 1000 ? 0 : dp)}</text>`;
    // 買點在 K 棒下方往上指，賣點在上方往下指，旁邊都有字，不只靠顏色分辨
    const T = K.map(m => { const text = m.text || (m.buy ? '買' : '賣'), half = [...text].reduce((s, c) => s + (c > '\u2e80' ? 6.5 : 3.8), 3), a = m.buy ? y(v[m.i][3]) + 5 : y(v[m.i][2]) - 5; return { i: m.i, buy: m.buy, text, half, a, x: Math.max(half, Math.min(w - half, X(m.i))), y0: m.buy ? a : a - 26, y1: m.buy ? a + 26 : a }; });
    // 買和賣只隔幾天時，字會疊在一起：後面的往右移，右邊不夠再把前面的往左移
    for (const p of T) for (const q of T) if (p.i < q.i && p.y0 < q.y1 && q.y0 < p.y1) { const need = p.half + q.half + 4 - (q.x - p.x), r = Math.max(0, Math.min(need, w - q.half - q.x)); if (need > 0) { q.x += r; p.x = Math.max(p.half, p.x - need + r); } }
    const mark = m => { const x = X(m.i), d = m.buy ? 1 : -1, c = m.buy ? 'var(--mark)' : 'var(--mark2)'; return `<path d="M${x.toFixed(1)} ${m.a.toFixed(1)}l-6 ${9 * d}h12z" fill="${c}"/><text x="${m.x.toFixed(1)}" y="${(m.a + (m.buy ? 22 : -13)).toFixed(1)}" text-anchor="middle" style="fill:${c};font-weight:700">${esc(m.text)}</text>`; };
    return `<svg class="mk" width="${w}" height="${HH}" role="img" aria-label="${esc(label)}">${VH ? v.map((b, i) => { const t = (b[5] || 0) / vm * (VH - 4); return `<rect x="${(X(i) - bw / 2).toFixed(1)}" y="${(HH - t).toFixed(1)}" width="${bw.toFixed(1)}" height="${t.toFixed(1)}" fill="var(--${b[4] >= b[1] ? 'up' : 'dn'})" opacity=".5"/>`; }).join('') : ''}${ci > 0 ? `<path d="M${(ci * s).toFixed(1)} 0V${HH}" stroke="var(--edge)" stroke-dasharray="3 4"/>` : ''}${lines.map(l => `<path d="M0 ${y(l.p).toFixed(1)}H${w}" stroke="var(--crit)" stroke-dasharray="4 4"/>`).join('')}${v.map((b, i) => { const x = X(i), u = b[4] >= b[1], c = u ? 'var(--up)' : 'var(--dn)', a = y(Math.max(b[1], b[4])), z = y(Math.min(b[1], b[4])); return `<path d="M${x.toFixed(1)} ${y(b[2]).toFixed(1)}V${y(b[3]).toFixed(1)}" stroke="${c}"/><rect x="${(x - bw / 2).toFixed(1)}" y="${a.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1, z - a).toFixed(1)}" fill="${c}"/>`; }).join('')}${M.map((m, j) => { let d = ''; m.forEach((p, i) => { if (p != null) d += `${d ? 'L' : 'M'}${X(i).toFixed(1)} ${y(p).toFixed(1)}`; }); return `<path d="${d}" fill="none" stroke="${MC[ma[j]] || 'var(--mute)'}" stroke-width="1.5"/>`; }).join('')}${lines.map(l => `<text x="4" y="${(y(l.p) - 5).toFixed(1)}">${esc(l.text)}</text>`).join('')}${T.length ? T.map(mark).join('') : tag(top, v[top][2], -5) + tag(low, v[low][3], 14)}${W.length ? `<path d="M${W.map(q => `${X(q.i).toFixed(1)} ${y(q.p).toFixed(1)}`).join('L')}" fill="none" stroke="var(--ink)" stroke-width="1.5" stroke-dasharray="5 4"/>` : ''}${W.filter(q => q.text).map(q => `<text x="${Math.max(16, Math.min(w - 16, X(q.i))).toFixed(1)}" y="${(y(q.p) + (q.text[0] === '高' ? -7 : 16)).toFixed(1)}" text-anchor="middle" style="font-weight:700">${esc(q.text)}</text>`).join('')}</svg>`; });
}

// 長條。color：依每一列決定顏色；tip：滑過去要顯示的文字
export function bars(el, rows, { h = 190, unit = '億', color = null, tip: text = null, label = '長條圖', x = r => r[0].slice(5) } = {}) {
  if (!rows.length) { el.innerHTML = '<p class="mute">沒有資料。</p>'; return; }
  const mx = Math.max(...rows.map(r => r[1] ?? 0), 0), mn = Math.min(...rows.map(r => r[1] ?? 0), 0), L = 56, B = 22, f = v => n(v, Math.abs(v) < 10 && v % 1 ? 1 : 0);
  // 柱子放在自己那一格的正中間；夠寬就每一根都標，免得柱子和頭尾的標籤對不起來
  const tip = mount(el, h, (w, H) => { const bw = (w - L) / rows.length, bar = Math.max(1, Math.min(24, bw - 2)), mid = i => L + (i + .5) * bw, y = v => 10 + (mx - v) / (mx - mn || 1) * (H - B - 18); return `<svg width="${w}" height="${H}" role="img" aria-label="${esc(label)}"><line x1="${L}" x2="${w}" y1="${y(0)}" y2="${y(0)}" stroke="var(--axis)"/>${[...new Set([mx, mn])].filter(v => v).map(v => `<text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${f(v)}</text>`).join('')}${rows.map((r, i) => { if (r[1] == null) return ''; const a = y(Math.max(0, r[1])), b = y(Math.min(0, r[1])); return `<rect x="${(mid(i) - bar / 2).toFixed(1)}" y="${a.toFixed(1)}" width="${bar.toFixed(1)}" height="${Math.max(1, b - a).toFixed(1)}" rx="2" fill="${color ? color(r, i) : r[1] >= 0 ? 'var(--up)' : 'var(--dn)'}"/>`; }).join('')}${bw >= 56 ? rows.map((r, i) => `<text x="${mid(i).toFixed(1)}" y="${H - 5}" text-anchor="middle">${esc(x(r))}</text>`).join('') : `<text x="${L}" y="${H - 5}">${esc(x(rows[0]))}</text><text x="${w}" y="${H - 5}" text-anchor="end">${esc(x(rows.at(-1)))}</text>`}</svg>`; });
  hover(el, tip, rows, L, text || (r => `<b>${r[1] > 0 ? '+' : ''}${n(r[1], 1)} ${esc(unit)}</b>　${esc(r[0])}`));
}

// 折線。series：[{ name, color, k（欄位索引） }]
// zero：把 0 放進範圍，並畫出「不賺不賠」那條線
export function line(el, rows, { h = 190, series = [{ k: 1, color: null, name: '' }], unit = '', d = 0, log = false, zero = false, label = '走勢折線圖' } = {}) {
  if (rows.length < 2) { el.innerHTML = '<p class="mute">資料還不夠畫圖。</p>'; return; }
  const f = v => log ? Math.log(v) : v, un = v => log ? Math.exp(v) : v, vals = rows.flatMap(r => series.map(s => r[s.k]).filter(v => v != null).map(f)).concat(zero ? [0] : []), lo = Math.min(...vals), hi = Math.max(...vals), L = 60, B = 22, far = v => Math.abs(v) > (hi - lo) * 0.09, G = zero ? [...[hi, lo].filter(far), 0] : [hi, (hi + lo) / 2, lo];
  const tip = mount(el, h, (w, H) => { const x = i => L + i / (rows.length - 1) * (w - L - 6), y = v => 8 + (hi - v) / (hi - lo || 1) * (H - B - 16); return `<svg width="${w}" height="${H}" role="img" aria-label="${esc(label)}">${G.map(v => `<line x1="${L}" x2="${w}" y1="${y(v)}" y2="${y(v)}" stroke="var(--${zero && !v ? 'axis' : 'grid'})"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${n(un(v), d)}${unit === '%' ? '%' : ''}</text>`).join('')}${series.map(s => `<path d="${rows.map((r, i) => r[s.k] == null ? '' : `${i && rows[i - 1][s.k] != null ? 'L' : 'M'}${x(i).toFixed(1)} ${y(f(r[s.k])).toFixed(1)}`).join('')}" fill="none" stroke="${s.color || 'var(--blue)'}" stroke-width="2" stroke-linejoin="round"/>`).join('')}<text x="${L}" y="${H - 5}">${esc(rows[0][0])}</text><text x="${w}" y="${H - 5}" text-anchor="end">${esc(rows.at(-1)[0])}</text></svg>`; });
  hover(el, tip, rows, L, r => series.filter(s => r[s.k] != null).map(s => `<b>${n(r[s.k], d)}${esc(unit)}</b> ${esc(s.name)}`).join('　') + `　${esc(r[0])}`);
}

// 河流圖：把每股獲利（或淨值）乘上幾個倍數，畫成由淺到深的色帶，股價在哪一帶一眼看得出來
// pts：[[日期, 股價, 每股獲利或淨值（可以沒有）, 倍數], …]；q：由小到大的倍數。直的用比例尺：漲一倍的高度都一樣，十年前的起伏才看得到
export function river(el, pts, { q, h = 240, name = '本益比', dp = 1, label = '河流圖' }) {
  const L = 50, R = 46, B = 22, T = 8, ln = Math.log, P = pts.map(p => p[1]), top = Math.max(...P), low = Math.min(...P), E = pts.filter(p => p[2]).map(p => p[2]), hi = ln(Math.max(top * 1.06, Math.min(top * 1.6, Math.max(...E) * q.at(-1)))), lo = ln(Math.min(low * 0.94, Math.max(low * 0.6, Math.min(...E) * q[0])));
  const seg = []; pts.forEach((p, i) => { if (!p[2]) return; if (i && pts[i - 1][2]) seg.at(-1).push(i); else seg.push([i]); });
  const nice = []; for (let k = -2; k < 6; k++) for (const m of [1, 2, 3, 5, 7]) { const v = m * 10 ** k; if (ln(v) > lo + (hi - lo) * 0.04 && ln(v) < hi - (hi - lo) * 0.02) nice.push(v); } const step = Math.ceil(nice.length / 4), G = nice.filter((_, i) => i % step === 0);
  const tip = mount(el, h, (w, H) => {
    const x = i => L + i / (pts.length - 1) * (w - L - R), yy = v => T + (hi - v) / (hi - lo) * (H - B - T), y = v => Math.max(T, Math.min(H - B, yy(ln(v)))), pt = (i, k) => `${x(i).toFixed(1)} ${y(pts[i][2] * q[k]).toFixed(1)}`;
    const area = k => seg.map(s => `M${s.map(i => pt(i, k)).join('L')}L${[...s].reverse().map(i => pt(i, k + 1)).join('L')}Z`).join('');
    // 右邊寫倍數；兩條線太近時字往下讓，超出範圍的不寫
    const last = pts.findLast(p => p[2]), tags = pts.at(-1)[2] ? q.map(v => [v, yy(ln(last[2] * v))]).filter(t => t[1] >= T - 1 && t[1] <= H - B + 1).sort((a, b) => a[1] - b[1]) : []; tags.forEach((t, i) => { if (i) t[1] = Math.max(t[1], tags[i - 1][1] + 14); });
    const Y = []; pts.forEach((p, i) => { if (i && p[0].slice(0, 4) !== pts[i - 1][0].slice(0, 4)) Y.push([i, p[0].slice(0, 4)]); }); const every = Math.max(1, Math.ceil(Y.length / ((w - L - R) / 46)));
    return `<svg width="${w}" height="${H}" role="img" aria-label="${esc(label)}">${G.map(v => `<line x1="${L}" x2="${w - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--grid)"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${n(v, v < 1 ? 1 : 0)}</text>`).join('')}${[.13, .27, .42, .58].slice(0, q.length - 1).map((o, k) => `<path d="${area(k)}" fill="var(--blue)" opacity="${o}"/>`).join('')}<path d="${pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p[1]).toFixed(1)}`).join('')}" fill="none" stroke="var(--ink)" stroke-width="2" stroke-linejoin="round"/>${tags.filter(t => t[1] <= H - B + 6).map(t => `<text x="${w - R + 5}" y="${(t[1] + 4).toFixed(1)}">${n(t[0], dp)}倍</text>`).join('')}${Y.filter((_, i) => (Y.length - 1 - i) % every === 0).map(([i, t]) => `<text x="${x(i).toFixed(1)}" y="${H - 5}" text-anchor="middle">${t}</text>`).join('')}</svg>`;
  });
  hover(el, tip, pts, L, p => `<b>${n(p[1], p[1] < 1000 ? 1 : 0)} 元</b>　${p[3] == null ? `沒有${esc(name)}` : `${esc(name)} ${n(p[3], dp)} 倍`}　${esc(p[0].replaceAll('-', '/'))}`, R);
}

// color：旁邊已經有今天的漲跌時用灰色，免得走勢往下、今天卻是漲，看起來互相矛盾
export const spark = (a, w = 96, h = 28, color) => { if (!a?.length) return ''; const v = a.filter(x => x != null), lo = Math.min(...v), hi = Math.max(...v); return `<svg class="spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><path d="${a.map((y, i) => `${i ? 'L' : 'M'}${(i / (a.length - 1) * (w - 4) + 2).toFixed(1)} ${(3 + (hi - y) / (hi - lo || 1) * (h - 6)).toFixed(1)}`).join('')}" fill="none" stroke="${color || (a.at(-1) >= a[0] ? 'var(--up)' : 'var(--dn)')}" stroke-width="2"/></svg>`; };

// 漲跌底色：越紅漲越多、越綠跌越多（跟著使用者選的顏色）；full＝漲跌幾 % 算最深
const rgb = v => (css(v).match(/\d+/g) || [64, 64, 64]).map(Number);
export function tint(full = 4) { const U = rgb('--up-deep'), D = rgb('--dn-deep'), F = rgb('--flat'); return v => { if (v == null) return 'transparent'; if (!v) return `rgb(${F.join(' ')})`; const t = Math.min(1, Math.abs(v) / full), c = v > 0 ? U : D; return `rgb(${F.map((x, i) => Math.round(x + (c[i] - x) * (0.25 + t * 0.75))).join(' ')})`; }; }
// 資金地圖：面積＝成交金額，顏色＝漲跌
// 把一堆數字排進長方形，面積照比例，盡量接近正方形。items：[{ v }, …]，回傳 [{ z 原本那一項, x, y, w, h }, …]
export function squarify(items, W, H) {
  const out = [], tot = items.reduce((s, x) => s + x.v, 0) || 1; let r = { x: 0, y: 0, w: W, h: H }, rest = items.map(x => ({ at: x, a: x.v / tot * W * H })).filter(x => x.a > 0).sort((a, b) => (a.at.dim ? 1 : 0) - (b.at.dim ? 1 : 0) || b.a - a.a);
  while (rest.length) {
    const side = Math.max(0.01, Math.min(r.w, r.h)); let row = [], best = Infinity; for (const it of rest) { const t = [...row, it], s = t.reduce((q, z) => q + z.a, 0), worst = Math.max(...t.map(z => Math.max(side * side * z.a / (s * s), s * s / (side * side * z.a)))); if (worst > best) break; row = t; best = worst; }
    const s = row.reduce((q, z) => q + z.a, 0), th = s / side; let o = 0; for (const z of row) { const len = z.a / th; out.push(r.w >= r.h ? { z: z.at, x: r.x, y: r.y + o, w: th, h: len } : { z: z.at, x: r.x + o, y: r.y, w: len, h: th }); o += len; }
    r = r.w >= r.h ? { x: r.x + th, y: r.y, w: r.w - th, h: r.h } : { x: r.x, y: r.y + th, w: r.w, h: r.h - th }; rest = rest.slice(row.length);
  }
  return out;
}
export function treemap(el, items) {
  const mix = tint(4);
  // 放得下才寫字：先試全名，再試簡稱和小字，最後只留前兩個字，不要留一片空白
  const len = (t, u) => [...t].reduce((q, c) => q + (c.charCodeAt(0) > 255 ? u : u * 0.62), 0), sign = z => z.chg > 0 ? '+' : '';
  const tag = (z, w, h) => {
    for (const [t, u, line, W, H, c] of [[z.name, 15.3, 19.8, w - 18, h - 14, ''], [z.short || z.name, 15.3, 19.8, w - 18, h - 14, ''], [z.short || z.name, 12.3, 15.4, w - 10, h - 8, 's']]) {
      const per = Math.floor(W / u); if (per < 2) continue; const rows = Math.ceil(len(t, u) / (per * u)), p = [`${sign(z)}${n(z.chg, 2)}%`, Math.abs(z.chg) < 0.05 ? '0.0' : `${sign(z)}${n(z.chg, 1)}`].find(x => len(x, c ? 11.6 : 13.2) <= W), room = H - rows * line, k = c ? 15 : 17.2;
      if (room >= k - 1 && p) return [c, `<b>${esc(t)}</b>${p}${room >= k * 2 && len(`${n(z.v)} 億`, 13) <= W ? `<br>${n(z.v)} 億` : ''}`];
    }
    return w >= 35 && h >= 24 ? ['s', `<b>${esc([...(z.short || z.name)].slice(0, 2).join(''))}</b>`] : ['', ''];
  };
  fit(el, W => {
    el.innerHTML = squarify(items, W, el.clientHeight).map(({ z, x, y, w, h }) => { const [c, t] = tag(z, w, h); return `<a data-i="${items.indexOf(z)}" ${c ? `class="${c}"` : ''} ${z.href ? `href="${esc(z.href)}"` : 'tabindex="0" role="button"'} title="${esc(`${z.name}　${z.chg > 0 ? '+' : ''}${n(z.chg, 2)}%　成交 ${n(z.v)} 億${z.sub ? '　' + z.sub : ''}`)}" style="left:${x + 1}px;top:${y + 1}px;width:${Math.max(0, w - 2)}px;height:${Math.max(0, h - 2)}px;background:${mix(z.chg)}">${t}</a>`; }).join('');
  });
}
// 區塊圖：大框是產業，裡面一格一檔。面積是 v，顏色看 k（正的漲色、負的跌色，到 full 就是最深）。字的大小跟著格子走，寫不下就不寫
// groups：[{ name, val 標題旁的字, items: [{ name, v, k, val 格子裡的數字, tip, href }] }]
export function heat(el, groups, { full = 4, label = '區塊圖' } = {}) {
  const mix = tint(full), wide = t => [...String(t)].reduce((q, c) => q + (c > '\u2e80' ? 1 : c === '%' ? 0.95 : 0.6), 0), base = 13 * (parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1);
  fit(el, W => {
    const H = el.clientHeight, L = groups.map((g, i) => ({ ...g, i, v: g.items.reduce((s, x) => s + x.v, 0) }));
    el.setAttribute('role', 'group'); el.setAttribute('aria-label', label);
    el.innerHTML = squarify(L, W, H).map(({ z: g, x, y, w, h }) => {
      const hs = Math.min(base, (w - 16) / Math.max(1, wide(g.name))), head = h > 40 && hs >= 9 ? 20 : 0, iw = Math.max(0, w - 2), ih = Math.max(0, h - head - 2);
      const cells = squarify(g.items, iw, ih).map(({ z, x: a, y: b, w: cw, h: ch }) => {
        const size = Math.min(26, (cw - 6) / Math.max(2, wide(z.name)), ch * 0.42), two = size >= 9 && ch >= size * 2.15 && (cw - 4) / wide(z.val) >= 9, one = size >= 9 && ch >= size * 1.15, cutTo = !one && cw >= 24 && ch >= 14 ? [...z.name].slice(0, 2).join('') : '', small = Math.max(9, Math.min(size * 0.72, (cw - 4) / Math.max(1, wide(z.val))));
        return `<a ${z.href ? `href="${esc(z.href)}"` : 'tabindex="0" role="button"'} data-g="${g.i}" data-k="${g.items.indexOf(z)}" title="${esc(`${z.name}　${z.tip || z.val}`)}" style="left:${a.toFixed(1)}px;top:${(b + head).toFixed(1)}px;width:${Math.max(0, cw - 1).toFixed(1)}px;height:${Math.max(0, ch - 1).toFixed(1)}px;background:${z.dim ? 'var(--card2)' : mix(z.k)}${z.dim ? ';color:var(--soft)' : ''}">${one ? `<b style="font-size:${size.toFixed(1)}px">${esc(z.name)}</b>${two ? `<i style="font-size:${small.toFixed(1)}px">${esc(z.val)}</i>` : ''}` : cutTo ? `<b style="font-size:10px">${esc(cutTo)}</b>` : ''}</a>`;
      }).join('');
      return `<div class="hg" style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;width:${iw.toFixed(1)}px;height:${Math.max(0, h - 2).toFixed(1)}px">${head ? `<span style="font-size:${hs.toFixed(1)}px">${esc(g.name)}${wide(g.name + ' ' + g.val) * hs + 16 < w ? ` <em>${esc(g.val)}</em>` : ''}</span>` : ''}${cells}</div>`;
    }).join('');
  });
}
// 當天走勢的小圖：中間虛線是前一天收盤，上面塗漲色、下面塗跌色。day 的格式見 core/day.js
let clip = 0;
export function dayline(el, day, { h = 150, label = '當天走勢' } = {}) {
  mount(el, h, (w, H) => {
    const N = (day.z - day.a) / day.s, v = day.p.map((p, i) => [i, p]).filter(x => x[1] != null), P = v.map(x => x[1]), hi = Math.max(...P, day.pv), lo = Math.min(...P, day.pv), pad = 15, y = p => pad + (hi - p) / (hi - lo || 1) * (H - pad * 2 - 6), x = i => i / N * w, d = v.map(([i, p], k) => `${k ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p).toFixed(1)}`).join(''), z = y(day.pv), id = 'dl' + ++clip, end = v.at(-1), up = end[1] >= day.pv, dp = day.pv >= 1000 ? 0 : 2;
    const area = `${d}L${x(end[0]).toFixed(1)} ${z.toFixed(1)}L${x(v[0][0]).toFixed(1)} ${z.toFixed(1)}Z`, top = v.reduce((a, b) => b[1] > a[1] ? b : a), low = v.reduce((a, b) => b[1] < a[1] ? b : a), tag = ([i, p], dy) => `<text x="${Math.max(22, Math.min(w - 22, x(i))).toFixed(1)}" y="${(y(p) + dy).toFixed(1)}" text-anchor="middle">${n(p, dp)}</text>`, hm = i => { const m = day.a + i * day.s; return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };
    return `<svg width="${w}" height="${H}" role="img" aria-label="${esc(`${label}：前一天收盤 ${n(day.pv, dp)}，最高 ${n(top[1], dp)}，最低 ${n(low[1], dp)}，最後 ${n(end[1], dp)}`)}"><defs><clipPath id="${id}a"><rect width="${w}" height="${Math.max(0, z).toFixed(1)}"/></clipPath><clipPath id="${id}b"><rect y="${z.toFixed(1)}" width="${w}" height="${Math.max(0, H - z).toFixed(1)}"/></clipPath></defs>${[['a', 'up'], ['b', 'dn']].map(([k, c]) => `<g clip-path="url(#${id}${k})"><path d="${area}" fill="var(--${c})" opacity=".16"/><path d="${d}" fill="none" stroke="var(--${c})" stroke-width="2" stroke-linejoin="round"/></g>`).join('')}<path d="M0 ${z.toFixed(1)}H${w}" stroke="var(--c0)" stroke-dasharray="4 4"/><circle cx="${x(end[0]).toFixed(1)}" cy="${y(end[1]).toFixed(1)}" r="3" fill="var(--${up ? 'up' : 'dn'})"/>${tag(top, -5)}${top[1] === low[1] ? '' : tag(low, 14)}${end[0] < N ? `<text x="${w}" y="${H - 2}" text-anchor="end">${hm(N)}</text>` : ''}</svg>`;
  });
}

const CAT = [1, 2, 3, 4, 5, 6].map(i => `var(--c${i})`);
export function donut(el, items, { mid = null, label = '圓環圖' } = {}) {
  const tot = items.reduce((s, x) => s + x.v, 0) || 1, solid = items.map((x, i) => ({ ...x, i })).filter(x => !x.mute), top = solid.slice(0, solid.length > 6 ? 5 : 6), rest = solid.slice(top.length), color = i => { const k = top.findIndex(x => x.i === i); return items[i].mute ? 'var(--c9)' : k >= 0 ? CAT[k] : 'var(--c0)'; };
  const parts = [...top.map(x => ({ name: x.name, v: x.v, c: color(x.i) })), ...(rest.length ? [{ name: `其他 ${rest.length} 項`, v: rest.reduce((s, x) => s + x.v, 0), c: 'var(--c0)' }] : []), ...items.filter(x => x.mute).map(x => ({ name: x.name, v: x.v, c: 'var(--c9)' }))], R = 88, r = 56, g = 2 / R; let a = -Math.PI / 2; const P = (q, w) => `${(100 + q * Math.cos(w)).toFixed(2)} ${(100 + q * Math.sin(w)).toFixed(2)}`;
  el.innerHTML = `<svg viewBox="0 0 200 200" width="200" height="200" role="img" aria-label="${esc(label)}：${esc(parts.map(p => `${p.name} ${(p.v / tot * 100).toFixed(0)}%`).join('、'))}">${parts.map(p => { const w = p.v / tot * Math.PI * 2, s = a + (parts.length > 1 ? Math.min(g / 2, w / 4) : 0), e = a + w - (parts.length > 1 ? Math.min(g / 2, w / 4) : 1e-4); a += w; const big = e - s > Math.PI ? 1 : 0; return `<path d="M${P(R, s)}A${R} ${R} 0 ${big} 1 ${P(R, e)}L${P(r, e)}A${r} ${r} 0 ${big} 0 ${P(r, s)}Z" fill="${p.c}"><title>${esc(p.name)} ${(p.v / tot * 100).toFixed(1)}%</title></path>`; }).join('')}${mid ? `<text x="100" y="${98}" text-anchor="middle" style="font-size:${mid[0].length > 7 ? 18 : 24}px;font-weight:700;fill:var(--ink)">${esc(mid[0])}</text><text x="100" y="118" text-anchor="middle">${esc(mid[1])}</text>` : ''}</svg>`; return color;
}

// 分時走勢：一分鐘一點，09:00 到 13:30，以參考價為中線。rows：[[從零點算起第幾分鐘, 價, 均價, 量], …]。回傳的 draw 可以一直更新
export function intraday(el, { h = 220, label = '分時走勢' } = {}) {
  const pic = document.createElement('div'), tip = document.createElement('div'), R = 58, A = 540, Z = 810, V = 40, hm = m => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; tip.className = 'tip'; tip.hidden = true; el.style.position = 'relative'; el.replaceChildren(pic, tip); pic.style.minHeight = h + 'px'; let W = 0, rows = [], ref = null;
  const x = m => (Math.max(A, Math.min(Z, m)) - A) / (Z - A) * (W - R), f = v => n(v, v % 1 ? 2 : 0);
  const paint = () => {
    if (!W) return; if (!rows.length) { pic.innerHTML = '<p class="mute" style="padding:80px 0;text-align:center">還沒有今天的分時資料</p>'; return; }
    const all = rows.flatMap(r => [r[1], r[2] ?? r[1]]), base = ref ?? rows[0][1], span = Math.max(...all.map(v => Math.abs(v - base)), base * 0.004) * 1.08, H = h - 20, y = v => 6 + (base + span - v) / (span * 2) * (H - V - 12), mv = Math.max(1, ...rows.map(r => r[3])), path = k => { let d = ''; for (const r of rows) if (r[k] != null) d += `${d ? 'L' : 'M'}${x(r[0]).toFixed(1)} ${y(r[k]).toFixed(1)}`; return d; }, last = rows.at(-1);
    pic.innerHTML = `<svg width="${W}" height="${h}" role="img" aria-label="${esc(`${label}，最新 ${hm(last[0])} ${f(last[1])}`)}">${[[base + span / 1.08, 'up'], [base, ''], [base - span / 1.08, 'dn']].map(([v, c]) => `<line x1="0" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="var(--${c ? 'grid' : 'axis'})"${c ? '' : ' stroke-dasharray="4 4"'}/><text x="${W - R + 6}" y="${(y(v) + 4).toFixed(1)}"${c ? ` style="fill:var(--${c})"` : ''}>${f(+v.toFixed(2))}</text>`).join('')}${rows.map(r => `<rect x="${(x(r[0]) - 0.6).toFixed(1)}" y="${(H - r[3] / mv * V).toFixed(1)}" width="1.6" height="${(r[3] / mv * V).toFixed(1)}" fill="var(--vbar)"/>`).join('')}<path d="${path(2)}" fill="none" stroke="var(--orange)" stroke-width="1.5"/><path d="${path(1)}" fill="none" stroke="var(--blue)" stroke-width="2" stroke-linejoin="round"/><circle cx="${x(last[0]).toFixed(1)}" cy="${y(last[1]).toFixed(1)}" r="4" fill="var(--blue)" stroke="var(--card)" stroke-width="2"/>${[540, 600, 660, 720, 780].map(m => `<text x="${x(m).toFixed(1)}" y="${h - 5}"${m === A ? '' : ' text-anchor="middle"'}>${hm(m)}</text>`).join('')}</svg><div class="legend"><span><i style="background:var(--blue)"></i>成交價</span><span><i style="background:var(--orange)"></i>均價</span><span>虛線是今天的參考價</span></div>`;
  };
  fit(el, w => { W = w; paint(); });
  const mv = e => { if (!rows.length) return; const r = el.getBoundingClientRect(), m = A + (e.clientX - r.left) / (W - R) * (Z - A); let b = rows[0]; for (const q of rows) if (Math.abs(q[0] - m) < Math.abs(b[0] - m)) b = q; tip.hidden = false; tip.innerHTML = `<b>${f(b[1])}</b>　${hm(b[0])}${b[2] ? `　均價 ${n(b[2], 2)}` : ''}　${n(b[3])} 張`; tip.style.left = Math.max(0, Math.min(W - tip.offsetWidth, x(b[0]) - tip.offsetWidth / 2)) + 'px'; tip.style.top = '0'; };
  el.addEventListener('pointermove', mv); el.addEventListener('pointerdown', mv); el.addEventListener('pointerleave', () => { tip.hidden = true; });
  return { draw(r, base) { rows = r; ref = base; paint(); } };
}
