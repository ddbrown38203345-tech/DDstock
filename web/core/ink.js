// 畫線工具的計算：把「日期＋價格」換成畫面座標、判斷點到哪條線、黃金分割與量尺。只有計算，方便測試。
// 圖形：{ id, t: 'h' 水平線 | 'l' 趨勢線 | 'f' 黃金分割 | 'r' 量尺, a: { d 日期, p 價格 }, b?: { d, p } }
export const TOOLS = { h: { name: '水平線', points: 1, hint: '在圖上點一下，放一條水平線' }, l: { name: '趨勢線', points: 2, hint: '點兩個低點或兩個高點，線會往右延伸' }, f: { name: '黃金分割', points: 2, hint: '先點起漲點，再點最高點，看回檔可能停在哪' }, r: { name: '量尺', points: 2, hint: '點兩個位置，量漲跌幅和經過幾根 K 棒' } };
export const FIB = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];

// 點到線段（往右無限延伸時 ray＝true）的距離
export function distance(p, a, b, ray = false) {
  const dx = b.x - a.x, dy = b.y - a.y, len = dx * dx + dy * dy; if (!len) return Math.hypot(p.x - a.x, p.y - a.y);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len; t = Math.max(0, ray && dx > 0 ? t : Math.min(1, t)); return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}
// 兩點依時間由左到右排好
export const ordered = (a, b) => a.x <= b.x ? [a, b] : [b, a];
// 趨勢線延伸到畫面右緣的位置
export const extend = (a, b, w) => b.x <= a.x ? b : { x: w, y: a.y + (b.y - a.y) * (w - a.x) / (b.x - a.x) };
// 黃金分割：從終點往起點回檔的各個價位
export const fibLevels = (a, b) => FIB.map(r => ({ r, p: b + (a - b) * r }));
// 量尺：漲跌幅、價差、根數
export const measure = (pa, pb, ia, ib) => ({ pct: pa ? (pb / pa - 1) * 100 : 0, diff: pb - pa, bars: Math.abs(ib - ia) });

// 點擊時吸附到最近的開高低收（px 以內），比較容易畫準
export function snap(bar, y, toY, px = 10) { let best = null, d = px; for (const p of [bar[2], bar[3], bar[4], bar[1]]) { const q = toY(p); if (q == null) continue; const e = Math.abs(q - y); if (e < d) { d = e; best = p; } } return best; }

// shapes 已換成座標：{ id, t, a: {x,y}, b: {x,y} }；回傳點到的圖形 id
export function hit(shapes, p, width, tol = 9) {
  let id = null, best = tol;
  for (const s of shapes) {
    let d = Infinity; if (s.t === 'h') d = Math.abs(p.y - s.a.y); else if (s.t === 'l') { const [a, b] = ordered(s.a, s.b); d = distance(p, a, extend(a, b, width), false); } else if (s.t === 'f') { const l = Math.min(s.a.x, s.b.x); if (p.x >= l - tol) d = Math.min(...FIB.map(r => Math.abs(p.y - (s.b.y + (s.a.y - s.b.y) * r)))); }
    if (d < best) { best = d; id = s.id; }
  }
  return id;
}
