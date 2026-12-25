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
// end：畫到第幾根為止；marks：買賣點 [{ d 日期, buy, text }]；lines：水平線 [{ p, text }]
const MC = { 5: '#d8d8d8', 20: '#338ced', 60: '#e76624', 240: '#e24d8b' }; // 和大張 K 線圖同一套顏色
export function mini(el, bars, { h = 200, count = 90, ma = [20, 60], label = 'K 線縮圖', dp = 2, end = bars.length, marks = [], lines = [] } = {}) {
  const from = Math.max(0, end - count), C = bars.map(b => b[4]), v = bars.slice(from, end), M = ma.map(k => sma(C, k).slice(from, end)), K = marks.map(m => ({ ...m, i: v.findIndex(b => b[0] >= m.d) })).filter(m => m.i >= 0);
  const all = v.flatMap(b => [b[2], b[3]]).concat(...M.map(m => m.filter(x => x != null)), lines.map(l => l.p)), hi = Math.max(...all), lo = Math.min(...all), pad = K.length ? 34 : 18;
  mount(el, h, (w, H) => { const s = w / v.length, y = p => pad + (hi - p) / (hi - lo || 1) * (H - pad * 2), bw = Math.max(1, s * 0.68), top = v.reduce((a, b, i) => b[2] > v[a][2] ? i : a, 0), low = v.reduce((a, b, i) => b[3] < v[a][3] ? i : a, 0), X = i => i * s + s / 2;
    const tag = (i, p, dy) => `<text x="${Math.max(26, Math.min(w - 26, X(i))).toFixed(1)}" y="${(y(p) + dy).toFixed(1)}" text-anchor="middle">${n(p, p >= 1000 ? 0 : dp)}</text>`;
    // 買點在 K 棒下方往上指，賣點在上方往下指，旁邊都有字，不只靠顏色分辨
    const mark = m => { const b = v[m.i], x = X(m.i), a = m.buy ? y(b[3]) + 5 : y(b[2]) - 5, d = m.buy ? 1 : -1, c = m.buy ? '#ffd35c' : '#ffffff'; return `<path d="M${x.toFixed(1)} ${a.toFixed(1)}l-6 ${9 * d}h12z" fill="${c}"/><text x="${Math.max(24, Math.min(w - 24, x)).toFixed(1)}" y="${(a + (m.buy ? 22 : -13)).toFixed(1)}" text-anchor="middle" style="fill:${c};font-weight:700">${esc(m.text || (m.buy ? '買' : '賣'))}</text>`; };
    return `<svg width="${w}" height="${H}" role="img" aria-label="${esc(label)}">${lines.map(l => `<path d="M0 ${y(l.p).toFixed(1)}H${w}" stroke="#dc3c3d" stroke-dasharray="4 4"/><text x="4" y="${(y(l.p) - 5).toFixed(1)}">${esc(l.text)}</text>`).join('')}${v.map((b, i) => { const x = X(i), u = b[4] >= b[1], c = u ? 'var(--up)' : 'var(--dn)', a = y(Math.max(b[1], b[4])), z = y(Math.min(b[1], b[4])); return `<path d="M${x.toFixed(1)} ${y(b[2]).toFixed(1)}V${y(b[3]).toFixed(1)}" stroke="${c}"/><rect x="${(x - bw / 2).toFixed(1)}" y="${a.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1, z - a).toFixed(1)}" fill="${c}"/>`; }).join('')}${M.map((m, j) => { let d = ''; m.forEach((p, i) => { if (p != null) d += `${d ? 'L' : 'M'}${X(i).toFixed(1)} ${y(p).toFixed(1)}`; }); return `<path d="${d}" fill="none" stroke="${MC[ma[j]] || '#999'}" stroke-width="1.5"/>`; }).join('')}${K.length ? K.map(mark).join('') : tag(top, v[top][2], -5) + tag(low, v[low][3], 14)}</svg>`; });
}

// 長條。color：依每一列決定顏色；tip：滑過去要顯示的文字
export function bars(el, rows, { h = 190, unit = '億', color = null, tip: text = null, label = '長條圖', x = r => r[0].slice(5) } = {}) {
  if (!rows.length) { el.innerHTML = '<p class="mute">沒有資料。</p>'; return; }
  const mx = Math.max(...rows.map(r => r[1] ?? 0), 0), mn = Math.min(...rows.map(r => r[1] ?? 0), 0), L = 56, B = 22, f = v => n(v, Math.abs(v) < 10 && v % 1 ? 1 : 0);
  const tip = mount(el, h, (w, H) => { const bw = (w - L) / rows.length, y = v => 10 + (mx - v) / (mx - mn || 1) * (H - B - 18); return `<svg width="${w}" height="${H}" role="img" aria-label="${esc(label)}"><line x1="${L}" x2="${w}" y1="${y(0)}" y2="${y(0)}" stroke="#555"/>${[...new Set([mx, mn])].filter(v => v).map(v => `<text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${f(v)}</text>`).join('')}${rows.map((r, i) => { if (r[1] == null) return ''; const a = y(Math.max(0, r[1])), b = y(Math.min(0, r[1])); return `<rect x="${(L + i * bw + 1).toFixed(1)}" y="${a.toFixed(1)}" width="${Math.max(1, Math.min(24, bw - 2)).toFixed(1)}" height="${Math.max(1, b - a).toFixed(1)}" rx="2" fill="${color ? color(r, i) : r[1] >= 0 ? 'var(--up)' : 'var(--dn)'}"/>`; }).join('')}<text x="${L}" y="${H - 5}">${esc(x(rows[0]))}</text>${rows.length > 1 ? `<text x="${w}" y="${H - 5}" text-anchor="end">${esc(x(rows.at(-1)))}</text>` : ''}</svg>`; });
  hover(el, tip, rows, L, text || (r => `<b>${r[1] > 0 ? '+' : ''}${n(r[1], 1)} ${esc(unit)}</b>　${esc(r[0])}`));
}

// 折線。series：[{ name, color, k（欄位索引） }]
export function line(el, rows, { h = 190, series = [{ k: 1, color: null, name: '' }], unit = '', d = 0, log = false, label = '走勢折線圖' } = {}) {
  if (rows.length < 2) { el.innerHTML = '<p class="mute">資料還不夠畫圖。</p>'; return; }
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

// 分時走勢：一分鐘一點，09:00 到 13:30，以參考價為中線。rows：[[從零點算起第幾分鐘, 價, 均價, 量], …]。回傳的 draw 可以一直更新
export function intraday(el, { h = 220, label = '分時走勢' } = {}) {
  const pic = document.createElement('div'), tip = document.createElement('div'), R = 58, A = 540, Z = 810, V = 40, hm = m => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; tip.className = 'tip'; tip.hidden = true; el.style.position = 'relative'; el.replaceChildren(pic, tip); pic.style.minHeight = h + 'px'; let W = 0, rows = [], ref = null;
  const x = m => (Math.max(A, Math.min(Z, m)) - A) / (Z - A) * (W - R), f = v => n(v, v % 1 ? 2 : 0);
  const paint = () => {
    if (!W) return; if (!rows.length) { pic.innerHTML = '<p class="mute" style="padding:80px 0;text-align:center">還沒有今天的分時資料</p>'; return; }
    const all = rows.flatMap(r => [r[1], r[2] ?? r[1]]), base = ref ?? rows[0][1], span = Math.max(...all.map(v => Math.abs(v - base)), base * 0.004) * 1.08, H = h - 20, y = v => 6 + (base + span - v) / (span * 2) * (H - V - 12), mv = Math.max(1, ...rows.map(r => r[3])), path = k => { let d = ''; for (const r of rows) if (r[k] != null) d += `${d ? 'L' : 'M'}${x(r[0]).toFixed(1)} ${y(r[k]).toFixed(1)}`; return d; }, last = rows.at(-1);
    pic.innerHTML = `<svg width="${W}" height="${h}" role="img" aria-label="${esc(`${label}，最新 ${hm(last[0])} ${f(last[1])}`)}">${[[base + span / 1.08, 'up'], [base, ''], [base - span / 1.08, 'dn']].map(([v, c]) => `<line x1="0" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="${c ? '#2c2c2c' : '#777'}"${c ? '' : ' stroke-dasharray="4 4"'}/><text x="${W - R + 6}" y="${(y(v) + 4).toFixed(1)}"${c ? ` style="fill:var(--${c})"` : ''}>${f(+v.toFixed(2))}</text>`).join('')}${rows.map(r => `<rect x="${(x(r[0]) - 0.6).toFixed(1)}" y="${(H - r[3] / mv * V).toFixed(1)}" width="1.6" height="${(r[3] / mv * V).toFixed(1)}" fill="#5c6470"/>`).join('')}<path d="${path(2)}" fill="none" stroke="var(--orange)" stroke-width="1.5"/><path d="${path(1)}" fill="none" stroke="var(--blue)" stroke-width="2" stroke-linejoin="round"/><circle cx="${x(last[0]).toFixed(1)}" cy="${y(last[1]).toFixed(1)}" r="4" fill="var(--blue)" stroke="var(--card)" stroke-width="2"/>${[540, 600, 660, 720, 780].map(m => `<text x="${x(m).toFixed(1)}" y="${h - 5}"${m === A ? '' : ' text-anchor="middle"'}>${hm(m)}</text>`).join('')}</svg><div class="legend"><span><i style="background:var(--blue)"></i>成交價</span><span><i style="background:var(--orange)"></i>均價</span><span>虛線是今天的參考價</span></div>`;
  };
  fit(el, w => { W = w; paint(); });
  const mv = e => { if (!rows.length) return; const r = el.getBoundingClientRect(), m = A + (e.clientX - r.left) / (W - R) * (Z - A); let b = rows[0]; for (const q of rows) if (Math.abs(q[0] - m) < Math.abs(b[0] - m)) b = q; tip.hidden = false; tip.innerHTML = `<b>${f(b[1])}</b>　${hm(b[0])}${b[2] ? `　均價 ${n(b[2], 2)}` : ''}　${n(b[3])} 張`; tip.style.left = Math.max(0, Math.min(W - tip.offsetWidth, x(b[0]) - tip.offsetWidth / 2)) + 'px'; tip.style.top = '0'; };
  el.addEventListener('pointermove', mv); el.addEventListener('pointerdown', mv); el.addEventListener('pointerleave', () => { tip.hidden = true; });
  return { draw(r, base) { rows = r; ref = base; paint(); } };
}
