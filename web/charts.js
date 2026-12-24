import { createChart, CandlestickSeries, HistogramSeries, LineSeries, LineStyle } from './vendor/lightweight-charts.mjs';
import { esc, n, delta } from './util.js';
import { sma, kd, macd, rsi } from './core/indicators.js';

const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const watch = (el, draw) => { const ro = new ResizeObserver(() => draw()); ro.observe(el); };

// K 線：主圖＋均線＋量，下方可加法人或技術指標副圖
export function kline(el, bars, { inst = null, sub = 'inst', lines = [], count = 120, zh = true } = {}) {
  el.replaceChildren(); const up = css('--up'), dn = css('--dn'), C = bars.map(b => b[4]);
  const ch = createChart(el, { autoSize: true, layout: { background: { color: 'transparent' }, textColor: css('--mute'), fontSize: 12, panes: { separatorColor: css('--line') } }, grid: { vertLines: { visible: false }, horzLines: { color: '#262626' } }, rightPriceScale: { borderVisible: false }, timeScale: { borderVisible: false, rightOffset: 3 }, localization: { locale: 'zh-TW', dateFormat: 'yyyy/MM/dd' }, crosshair: { mode: 0 } });
  const k = ch.addSeries(CandlestickSeries, { upColor: up, borderUpColor: up, wickUpColor: up, downColor: dn, borderDownColor: dn, wickDownColor: dn, priceLineVisible: false });
  k.setData(bars.map(b => ({ time: b[0], open: b[1], high: b[2], low: b[3], close: b[4] })));
  const line = (vals, color, pane = 0, title = '') => { const s = ch.addSeries(LineSeries, { color, lineWidth: 2, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, title }, pane); s.setData(vals.map((v, i) => v == null ? null : { time: bars[i][0], value: v }).filter(Boolean)); return s; };
  [[5, '#cfcfcf'], [20, css('--blue')], [60, css('--orange')]].forEach(([p, c]) => line(sma(C, p), c));
  for (const l of lines) if (l.v > 0) k.createPriceLine({ price: l.v, color: l.c, lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: l.t });
  const hist = (vals, pane, fmt) => { const s = ch.addSeries(HistogramSeries, { priceLineVisible: false, lastValueVisible: false, priceFormat: fmt || { type: 'volume' } }, pane); s.setData(vals); return s; };
  hist(bars.map((b, i) => ({ time: b[0], value: (b[5] || 0) / (zh ? 1000 : 1), color: (i ? b[4] >= bars[i - 1][4] : true) ? up + '99' : dn + '99' })), 1);
  if (sub === 'inst' && inst?.length) { hist(inst.map(r => ({ time: r[0], value: r[1] / 1000, color: r[1] >= 0 ? up : dn })), 2); hist(inst.map(r => ({ time: r[0], value: r[2] / 1000, color: r[2] >= 0 ? up : dn })), 3); }
  if (sub === 'kd') { const d = kd(bars.map(b => b[2]), bars.map(b => b[3]), C); line(d.k, css('--blue'), 2); line(d.d, css('--orange'), 2); }
  if (sub === 'macd') { const m = macd(C); hist(m.hist.map((v, i) => v == null ? null : { time: bars[i][0], value: v, color: v >= 0 ? up : dn }).filter(Boolean), 2, { type: 'price', precision: 2, minMove: 0.01 }); line(m.dif, css('--blue'), 2); line(m.signal, css('--orange'), 2); }
  if (sub === 'rsi') line(rsi(C), css('--blue'), 2);
  const ps = ch.panes(); ps.forEach((p, i) => p.setStretchFactor(i === 0 ? 5 : 1.2));
  ch.timeScale().setVisibleLogicalRange({ from: bars.length - count, to: bars.length + 2 });
  const tip = document.createElement('div'); tip.className = 'tip'; tip.hidden = true; el.style.position = 'relative'; el.append(tip); const at = new Map(bars.map((b, i) => [b[0], i]));
  ch.subscribeCrosshairMove(e => { const i = at.get(e.time); if (i == null || !e.point) { tip.hidden = true; return; } const b = bars[i], p = bars[i - 1]?.[4]; tip.hidden = false; tip.style.left = '8px'; tip.style.top = '4px'; tip.innerHTML = `<b>${esc(b[0])}</b>　開 ${n(b[1], 2)}　高 ${n(b[2], 2)}　低 ${n(b[3], 2)}　收 <b>${n(b[4], 2)}</b> ${p ? delta((b[4] / p - 1) * 100) : ''}`; });
  return () => ch.remove();
}

const mount = (el, h, fn) => { el.style.position = 'relative'; const tip = document.createElement('div'); tip.className = 'tip'; tip.hidden = true; const draw = () => { const w = el.clientWidth; if (!w) return; el.innerHTML = fn(w, h); el.append(tip); }; draw(); watch(el, draw); return tip; };
// 正負長條（買賣超）
export function bars(el, rows, { h = 190, unit = '億', color = null } = {}) {
  const mx = Math.max(1, ...rows.map(r => Math.abs(r[1]))), L = 52, B = 22;
  const tip = mount(el, h, (w, H) => { const bw = (w - L) / rows.length, y = v => (H - B) / 2 - v / mx * ((H - B) / 2 - 8); return `<svg width="${w}" height="${H}" role="img" aria-label="每日買賣超長條圖"><line x1="${L}" x2="${w}" y1="${y(0)}" y2="${y(0)}" stroke="#555"/>${[mx, -mx].map(v => `<text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${n(v)}</text>`).join('')}${rows.map((r, i) => { const a = y(Math.max(0, r[1])), b = y(Math.min(0, r[1])), bh = Math.max(1, b - a); return `<rect data-i="${i}" x="${L + i * bw + 1}" y="${a}" width="${Math.max(1, Math.min(24, bw - 2))}" height="${bh}" rx="2" fill="${color || (r[1] >= 0 ? css('--up') : css('--dn'))}"/>`; }).join('')}<text x="${L}" y="${H - 5}">${esc(rows[0]?.[0].slice(5))}</text><text x="${w}" y="${H - 5}" text-anchor="end">${esc(rows.at(-1)?.[0].slice(5))}</text></svg>`; });
  hover(el, tip, rows, L, r => `<b>${r[1] > 0 ? '+' : ''}${n(r[1], 1)} ${unit}</b>　${esc(r[0])}`);
}
const hover = (el, tip, rows, L, html) => { const mv = e => { const r = el.getBoundingClientRect(), i = Math.floor((e.clientX - r.left - L) / (r.width - L) * rows.length); if (i < 0 || i >= rows.length) { tip.hidden = true; return; } tip.hidden = false; tip.innerHTML = html(rows[i]); const x = e.clientX - r.left; tip.style.left = Math.max(0, Math.min(r.width - tip.offsetWidth, x - tip.offsetWidth / 2)) + 'px'; tip.style.top = '0'; }; el.addEventListener('pointermove', mv); el.addEventListener('pointerdown', mv); el.addEventListener('pointerleave', () => { tip.hidden = true; }); };
// 折線。series：[{ name, color, k（欄位索引） }]
export function line(el, rows, { h = 190, series = [{ k: 1, color: null, name: '' }], unit = '', d = 0, log = false } = {}) {
  const f = v => log ? Math.log(v) : v, all = rows.flatMap(r => series.map(s => f(r[s.k]))), lo = Math.min(...all), hi = Math.max(...all), L = 60, B = 22, un = v => log ? Math.exp(v) : v;
  const tip = mount(el, h, (w, H) => { const x = i => L + i / (rows.length - 1) * (w - L - 6), y = v => 8 + (hi - v) / (hi - lo || 1) * (H - B - 16); return `<svg width="${w}" height="${H}" role="img" aria-label="走勢折線圖">${[hi, (hi + lo) / 2, lo].map(v => `<line x1="${L}" x2="${w}" y1="${y(v)}" y2="${y(v)}" stroke="#2c2c2c"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${n(un(v), d)}</text>`).join('')}${series.map(s => `<path d="${rows.map((r, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(f(r[s.k])).toFixed(1)}`).join('')}" fill="none" stroke="${s.color || css('--blue')}" stroke-width="2" stroke-linejoin="round"/>`).join('')}<text x="${L}" y="${H - 5}">${esc(rows[0][0])}</text><text x="${w}" y="${H - 5}" text-anchor="end">${esc(rows.at(-1)[0])}</text></svg>`; });
  hover(el, tip, rows, L, r => series.map(s => `<b>${n(r[s.k], d)}${unit}</b> ${esc(s.name)}`).join('　') + `　${esc(r[0])}`);
}
export const spark = (a, w = 96, h = 28) => { if (!a?.length) return ''; const v = a.filter(x => x != null), lo = Math.min(...v), hi = Math.max(...v); return `<svg width="${w}" height="${h}" aria-hidden="true"><path d="${a.map((y, i) => `${i ? 'L' : 'M'}${(i / (a.length - 1) * (w - 4) + 2).toFixed(1)} ${(3 + (hi - y) / (hi - lo || 1) * (h - 6)).toFixed(1)}`).join('')}" fill="none" stroke="${a.at(-1) >= a[0] ? 'var(--up)' : 'var(--dn)'}" stroke-width="2"/></svg>`; };
// 資金熱力圖：面積＝成交金額，顏色＝漲跌
const mix = v => { const t = Math.min(1, Math.abs(v) / 4), g = [64, 64, 64], c = v > 0 ? [176, 38, 46] : [8, 116, 98]; return `rgb(${g.map((x, i) => Math.round(x + (c[i] - x) * (0.25 + t * 0.75))).join(' ')})`; };
export function treemap(el, items) {
  const draw = () => {
    const W = el.clientWidth, H = el.clientHeight; if (!W) return; const out = [], tot = items.reduce((s, x) => s + x.v, 0); let r = { x: 0, y: 0, w: W, h: H }, rest = items.map(x => ({ ...x, a: x.v / tot * W * H })).sort((a, b) => b.a - a.a);
    while (rest.length) { const side = Math.min(r.w, r.h); let row = [], best = Infinity; for (const it of rest) { const t = [...row, it], s = t.reduce((q, z) => q + z.a, 0), worst = Math.max(...t.map(z => Math.max(side * side * z.a / (s * s), s * s / (side * side * z.a)))); if (worst > best) break; row = t; best = worst; } const s = row.reduce((q, z) => q + z.a, 0), th = s / side; let o = 0; for (const z of row) { const len = z.a / th; out.push(r.w >= r.h ? { z, x: r.x, y: r.y + o, w: th, h: len } : { z, x: r.x + o, y: r.y, w: len, h: th }); o += len; } r = r.w >= r.h ? { x: r.x + th, y: r.y, w: r.w - th, h: r.h } : { x: r.x, y: r.y + th, w: r.w, h: r.h - th }; rest = rest.slice(row.length); }
    el.innerHTML = out.map(({ z, x, y, w, h }) => `<a ${z.href ? `href="${z.href}"` : 'tabindex="0"'} title="${esc(`${z.name}　${z.chg > 0 ? '+' : ''}${n(z.chg, 2)}%　成交 ${n(z.v)} 億${z.sub ? '　' + z.sub : ''}`)}" style="left:${x + 1}px;top:${y + 1}px;width:${Math.max(0, w - 2)}px;height:${Math.max(0, h - 2)}px;background:${mix(z.chg)}">${w > 62 && h > 40 ? `<b>${esc(z.name)}</b>${z.chg > 0 ? '+' : ''}${n(z.chg, 2)}%${h > 62 ? `<br>${n(z.v)} 億` : ''}` : ''}</a>`).join('');
  }; draw(); watch(el, draw);
}
