// 小圖表（SVG）：迷你 K 線、長條、折線、走勢縮圖、資金地圖。大張的互動 K 線在 kchart.js。
import { esc, n, css } from './util.js';
import { sma } from './core/indicators.js';

// 容器寬度改變時重畫；高度變動不重畫，避免來回觸發
const fit = (el, draw) => { let w = 0; const go = () => { const c = el.clientWidth; if (c && c !== w) { w = c; draw(c); } }; new ResizeObserver(go).observe(el); go(); };
const mount = (el, h, fn) => { el.style.position = 'relative'; const tip = document.createElement('div'); tip.className = 'tip'; tip.hidden = true; fit(el, w => { el.innerHTML = fn(w, h); el.append(tip); }); return tip; };
const hover = (el, tip, rows, L, html) => {
  const mv = e => { const r = el.getBoundingClientRect(), i = Math.floor((e.clientX - r.left - L) / (r.width - L) * rows.length); if (i < 0 || i >= rows.length) { tip.hidden = true; return; } tip.hidden = false; tip.innerHTML = html(rows[i], i); const x = e.clientX - r.left; tip.style.left = Math.max(0, Math.min(r.width - tip.offsetWidth, x - tip.offsetWidth / 2)) + 'px'; tip.style.top = '0'; };
  el.addEventListener('pointermove', mv); el.addEventListener('pointerdown', mv); el.addEventListener('pointerleave', () => { tip.hidden = true; });
};

// 迷你 K 線：只看形狀，點下去再看大圖。bars：[[日期, 開, 高, 低, 收], …]
export function mini(el, bars, { h = 200, count = 90, ma = [20, 60], label = 'K 線縮圖', dp = 2 } = {}) {
  const C = bars.map(b => b[4]), v = bars.slice(-count), M = ma.map(k => sma(C, k).slice(-count)), color = { 5: '#d8d8d8', 20: '#338ced', 60: '#e76624' };
  const all = v.flatMap(b => [b[2], b[3]]).concat(...M.map(m => m.filter(x => x != null))), hi = Math.max(...all), lo = Math.min(...all);
  mount(el, h, (w, H) => { const s = w / v.length, y = p => 6 + (hi - p) / (hi - lo || 1) * (H - 12), bw = Math.max(1, s * 0.68), top = v.reduce((a, b, i) => b[2] > v[a][2] ? i : a, 0), low = v.reduce((a, b, i) => b[3] < v[a][3] ? i : a, 0);
    const tag = (i, p, dy) => { const x = i * s + s / 2, end = x > w / 2; return `<text x="${(end ? x - 5 : x + 5).toFixed(1)}" y="${Math.max(12, Math.min(H - 4, y(p) + dy)).toFixed(1)}" ${end ? 'text-anchor="end"' : ''}>${n(p, p >= 1000 ? 0 : dp)}</text>`; };
    return `<svg width="${w}" height="${H}" role="img" aria-label="${esc(label)}">${v.map((b, i) => { const x = i * s + s / 2, u = b[4] >= b[1], c = u ? 'var(--up)' : 'var(--dn)', a = y(Math.max(b[1], b[4])), z = y(Math.min(b[1], b[4])); return `<path d="M${x.toFixed(1)} ${y(b[2]).toFixed(1)}V${y(b[3]).toFixed(1)}" stroke="${c}"/><rect x="${(x - bw / 2).toFixed(1)}" y="${a.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1, z - a).toFixed(1)}" fill="${c}"/>`; }).join('')}${M.map((m, j) => { let d = ''; m.forEach((p, i) => { if (p != null) d += `${d ? 'L' : 'M'}${(i * s + s / 2).toFixed(1)} ${y(p).toFixed(1)}`; }); return `<path d="${d}" fill="none" stroke="${color[ma[j]] || '#999'}" stroke-width="1.5"/>`; }).join('')}${tag(top, v[top][2], 4)}${tag(low, v[low][3], 6)}</svg>`; });
}

// 長條。color：依每一列決定顏色；tip：滑過去要顯示的文字
export function bars(el, rows, { h = 190, unit = '億', color = null, tip: text = null, label = '長條圖', x = r => r[0].slice(5) } = {}) {
  if (!rows.length) { el.innerHTML = '<p class="mute">沒有資料。</p>'; return; }
  const mx = Math.max(...rows.map(r => r[1] ?? 0), 0), mn = Math.min(...rows.map(r => r[1] ?? 0), 0), L = 56, B = 22, f = v => n(v, Math.abs(v) < 10 && v % 1 ? 1 : 0);
  const tip = mount(el, h, (w, H) => { const bw = (w - L) / rows.length, y = v => 10 + (mx - v) / (mx - mn || 1) * (H - B - 18); return `<svg width="${w}" height="${H}" role="img" aria-label="${esc(label)}"><line x1="${L}" x2="${w}" y1="${y(0)}" y2="${y(0)}" stroke="#555"/>${[...new Set([mx, mn])].filter(v => v).map(v => `<text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${f(v)}</text>`).join('')}${rows.map((r, i) => { if (r[1] == null) return ''; const a = y(Math.max(0, r[1])), b = y(Math.min(0, r[1])); return `<rect x="${(L + i * bw + 1).toFixed(1)}" y="${a.toFixed(1)}" width="${Math.max(1, Math.min(24, bw - 2)).toFixed(1)}" height="${Math.max(1, b - a).toFixed(1)}" rx="2" fill="${color ? color(r, i) : r[1] >= 0 ? 'var(--up)' : 'var(--dn)'}"/>`; }).join('')}<text x="${L}" y="${H - 5}">${esc(x(rows[0]))}</text><text x="${w}" y="${H - 5}" text-anchor="end">${esc(x(rows.at(-1)))}</text></svg>`; });
  hover(el, tip, rows, L, text || (r => `<b>${r[1] > 0 ? '+' : ''}${n(r[1], 1)} ${esc(unit)}</b>　${esc(r[0])}`));
}

// 折線。series：[{ name, color, k（欄位索引） }]
export function line(el, rows, { h = 190, series = [{ k: 1, color: null, name: '' }], unit = '', d = 0, log = false, label = '走勢折線圖' } = {}) {
  const f = v => log ? Math.log(v) : v, un = v => log ? Math.exp(v) : v, vals = rows.flatMap(r => series.map(s => f(r[s.k]))), lo = Math.min(...vals), hi = Math.max(...vals), L = 60, B = 22;
  const tip = mount(el, h, (w, H) => { const x = i => L + i / (rows.length - 1) * (w - L - 6), y = v => 8 + (hi - v) / (hi - lo || 1) * (H - B - 16); return `<svg width="${w}" height="${H}" role="img" aria-label="${esc(label)}">${[hi, (hi + lo) / 2, lo].map(v => `<line x1="${L}" x2="${w}" y1="${y(v)}" y2="${y(v)}" stroke="#2c2c2c"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${n(un(v), d)}</text>`).join('')}${series.map(s => `<path d="${rows.map((r, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(f(r[s.k])).toFixed(1)}`).join('')}" fill="none" stroke="${s.color || 'var(--blue)'}" stroke-width="2" stroke-linejoin="round"/>`).join('')}<text x="${L}" y="${H - 5}">${esc(rows[0][0])}</text><text x="${w}" y="${H - 5}" text-anchor="end">${esc(rows.at(-1)[0])}</text></svg>`; });
  hover(el, tip, rows, L, r => series.map(s => `<b>${n(r[s.k], d)}${esc(unit)}</b> ${esc(s.name)}`).join('　') + `　${esc(r[0])}`);
}

export const spark = (a, w = 96, h = 28) => { if (!a?.length) return ''; const v = a.filter(x => x != null), lo = Math.min(...v), hi = Math.max(...v); return `<svg width="${w}" height="${h}" aria-hidden="true"><path d="${a.map((y, i) => `${i ? 'L' : 'M'}${(i / (a.length - 1) * (w - 4) + 2).toFixed(1)} ${(3 + (hi - y) / (hi - lo || 1) * (h - 6)).toFixed(1)}`).join('')}" fill="none" stroke="${a.at(-1) >= a[0] ? 'var(--up)' : 'var(--dn)'}" stroke-width="2"/></svg>`; };

// 漲跌底色：越紅漲越多、越綠跌越多（跟著使用者選的顏色）；full＝漲跌幾 % 算最深
const rgb = v => (css(v).match(/\d+/g) || [64, 64, 64]).map(Number);
export function tint(full = 4) { const U = rgb('--up-deep'), D = rgb('--dn-deep'); return v => { if (v == null) return 'transparent'; const t = Math.min(1, Math.abs(v) / full), c = v > 0 ? U : D; return `rgb(${[64, 64, 64].map((x, i) => Math.round(x + (c[i] - x) * (0.25 + t * 0.75))).join(' ')})`; }; }
// 資金地圖：面積＝成交金額，顏色＝漲跌
export function treemap(el, items) {
  const mix = tint(4);
  // 放得下才寫字：先估名稱會占幾行
  const tag = (z, w, h) => { const rows = Math.ceil([...z.name].reduce((s, c) => s + (c.charCodeAt(0) > 255 ? 15.5 : 9), 0) / (w - 18)), room = h - 14 - rows * 19; return w < 50 || room < 16 ? '' : `<b>${esc(z.name)}</b>${z.chg > 0 ? '+' : ''}${n(z.chg, 2)}%${room >= 34 ? `<br>${n(z.v)} 億` : ''}`; };
  fit(el, W => {
    const H = el.clientHeight, out = [], tot = items.reduce((s, x) => s + x.v, 0); let r = { x: 0, y: 0, w: W, h: H }, rest = items.map(x => ({ ...x, a: x.v / tot * W * H })).sort((a, b) => b.a - a.a);
    while (rest.length) { const side = Math.min(r.w, r.h); let row = [], best = Infinity; for (const it of rest) { const t = [...row, it], s = t.reduce((q, z) => q + z.a, 0), worst = Math.max(...t.map(z => Math.max(side * side * z.a / (s * s), s * s / (side * side * z.a)))); if (worst > best) break; row = t; best = worst; } const s = row.reduce((q, z) => q + z.a, 0), th = s / side; let o = 0; for (const z of row) { const len = z.a / th; out.push(r.w >= r.h ? { z, x: r.x, y: r.y + o, w: th, h: len } : { z, x: r.x + o, y: r.y, w: len, h: th }); o += len; } r = r.w >= r.h ? { x: r.x + th, y: r.y, w: r.w - th, h: r.h } : { x: r.x, y: r.y + th, w: r.w, h: r.h - th }; rest = rest.slice(row.length); }
    el.innerHTML = out.map(({ z, x, y, w, h }) => `<a ${z.href ? `href="${esc(z.href)}"` : 'tabindex="0"'} title="${esc(`${z.name}　${z.chg > 0 ? '+' : ''}${n(z.chg, 2)}%　成交 ${n(z.v)} 億${z.sub ? '　' + z.sub : ''}`)}" style="left:${x + 1}px;top:${y + 1}px;width:${Math.max(0, w - 2)}px;height:${Math.max(0, h - 2)}px;background:${mix(z.chg)}">${tag(z, w, h)}</a>`).join('');
  });
}

// 圓環圖：最多六塊，其餘併成「其他」；回傳第 i 項的顏色，讓旁邊的清單對得起來
const CAT = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23'];
export function donut(el, items, { mid = null, label = '圓環圖' } = {}) {
  const tot = items.reduce((s, x) => s + x.v, 0) || 1, solid = items.map((x, i) => ({ ...x, i })).filter(x => !x.mute), top = solid.slice(0, solid.length > 6 ? 5 : 6), rest = solid.slice(top.length), color = i => { const k = top.findIndex(x => x.i === i); return items[i].mute ? '#4a4a4a' : k >= 0 ? CAT[k] : '#8a8a8a'; };
  const parts = [...top.map(x => ({ name: x.name, v: x.v, c: color(x.i) })), ...(rest.length ? [{ name: `其他 ${rest.length} 項`, v: rest.reduce((s, x) => s + x.v, 0), c: '#8a8a8a' }] : []), ...items.filter(x => x.mute).map(x => ({ name: x.name, v: x.v, c: '#4a4a4a' }))], R = 88, r = 56, g = 2 / R; let a = -Math.PI / 2; const P = (q, w) => `${(100 + q * Math.cos(w)).toFixed(2)} ${(100 + q * Math.sin(w)).toFixed(2)}`;
  el.innerHTML = `<svg viewBox="0 0 200 200" width="200" height="200" role="img" aria-label="${esc(label)}：${esc(parts.map(p => `${p.name} ${(p.v / tot * 100).toFixed(0)}%`).join('、'))}">${parts.map(p => { const w = p.v / tot * Math.PI * 2, s = a + (parts.length > 1 ? Math.min(g / 2, w / 4) : 0), e = a + w - (parts.length > 1 ? Math.min(g / 2, w / 4) : 1e-4); a += w; const big = e - s > Math.PI ? 1 : 0; return `<path d="M${P(R, s)}A${R} ${R} 0 ${big} 1 ${P(R, e)}L${P(r, e)}A${r} ${r} 0 ${big} 0 ${P(r, s)}Z" fill="${p.c}"><title>${esc(p.name)} ${(p.v / tot * 100).toFixed(1)}%</title></path>`; }).join('')}${mid ? `<text x="100" y="${98}" text-anchor="middle" style="font-size:${mid[0].length > 7 ? 18 : 24}px;font-weight:700;fill:var(--ink)">${esc(mid[0])}</text><text x="100" y="118" text-anchor="middle">${esc(mid[1])}</text>` : ''}</svg>`; return color;
}
