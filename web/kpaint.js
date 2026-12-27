// 把 core/draw.js 拆好的零件畫到畫布上。只管怎麼畫，不管是哪一種工具
import { INKS, TOOLS, pointsOf } from './core/ink.js';
import { boxOf } from './core/draw.js';

const WIDTH = [1, 1.75, 3, 4.5], DASH = [[], [7, 5], [2, 4]];
export function painter(c, { colorOf, font, zoom = 1, W, H }) {
  const face = (size, bold) => `${bold ? 600 : 400} ${Math.round(size * zoom)}px ${font}`, wide = (t, size, bold) => { c.font = face(size, bold); return c.measureText(t).width; };
  // 筆跡在兩點中間轉彎，看起來才不會一節一節
  const trace = (L, soft) => { c.beginPath(); L.forEach((q, i) => { if (!i) c.moveTo(q.x, q.y); else if (soft && i < L.length - 1) c.quadraticCurveTo(q.x, q.y, (q.x + L[i + 1].x) / 2, (q.y + L[i + 1].y) / 2); else c.lineTo(q.x, q.y); }); };
  function text(z, color) {
    const o = boxOf({ ...z, big: (z.big || 12) }, { W, H, wide }), pad = z.bare ? 0 : 4, h = (z.big || 12) * zoom * 0.72 + 3; c.font = face(z.big || 12, z.bold); c.textBaseline = 'middle';
    if (!z.bare) { c.fillStyle = z.solid ? color : colorOf('--glass'); c.fillRect(o.l, o.y - h, o.r - o.l, h * 2); if (z.frame) { c.strokeStyle = color; c.lineWidth = 1.25; c.setLineDash([]); c.strokeRect(o.l, o.y - h, o.r - o.l, h * 2); } } c.fillStyle = z.solid ? colorOf('--bg') : color; c.fillText(z.text, o.l + pad, o.y);
  }
  return {
    wide,
    draw(g, s = {}, on = false) {
      const mine = colorOf((INKS[s.k] || INKS.y)[0]), base = WIDTH[(s.w || 2) - 1] + (on ? 0.75 : 0); c.save(); c.lineJoin = c.lineCap = 'round';
      for (const z of g) {
        const color = z.c ? colorOf(z.c) : mine; if (z.k === 't') { text(z, color); continue; }
        c.strokeStyle = c.fillStyle = color; c.lineWidth = z.w ? (s.t === 'hl' ? z.w : z.w * base / 1.75) : z.thin ? Math.max(1, base - 0.5) : base; c.setLineDash(z.dash ? [5, 4] : DASH[s.s || 0]);
        if (z.k === 'l') { c.beginPath(); c.moveTo(z.a.x, z.a.y); c.lineTo(z.b.x, z.b.y); c.stroke(); continue; }
        if (z.k === 'e') { c.beginPath(); c.ellipse(z.x, z.y, Math.max(0.5, z.rx), Math.max(0.5, z.ry), 0, 0, 7); } else { if (z.L.length < 2) continue; trace(z.L, z.soft); if (z.close) c.closePath(); }
        if (z.fill) { c.globalAlpha = z.fill; c.fill(); c.globalAlpha = 1; } if (!z.bare && z.fill !== 1) { c.globalAlpha = z.alpha ?? 1; c.stroke(); c.globalAlpha = 1; }
      }
      c.restore();
    },
    // 選取時的端點
    knobs(v) {
      const mine = colorOf((INKS[v.k] || INKS.y)[0]), L = v.t === 'h' ? [{ x: W / 2, y: v.a.y }] : TOOLS[v.t].free ? [pointsOf(v)[0], pointsOf(v).at(-1)] : pointsOf(v); c.save(); c.setLineDash([]); for (const q of L) { c.beginPath(); c.arc(q.x, q.y, 6, 0, 7); c.fillStyle = colorOf('--bg'); c.fill(); c.strokeStyle = mine; c.lineWidth = 2; c.stroke(); } c.restore();
    },
  };
}
