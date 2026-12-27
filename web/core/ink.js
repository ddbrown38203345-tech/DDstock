// 畫線工具的計算：把「日期＋價格」換成畫面座標、判斷點到哪條線、黃金分割與量尺。只有計算，方便測試。
// 圖形：{ id, t: 'h' 水平線 | 'l' 趨勢線 | 'c' 平行通道 | 'b' 方框 | 'f' 黃金分割 | 'p' 風險框 | 'm' 文字 | 'r' 量尺, a: { d 日期, p 價格 }, b?: { d, p }, e?: 通道另一邊的點、風險框的目標,
//          k?: 顏色, w?: 粗細 1～3, s?: 線型 0～2, z?: 1 鎖住, x?: 文字 }。k、w、s、z 沒寫就是預設，舊的畫線照樣能用
export const TOOLS = {
  h: { name: '水平線', sn: '水平', points: 1, hint: '在圖上點一下，放一條水平線' },
  l: { name: '趨勢線', sn: '趨勢', points: 2, hint: '點兩個低點或兩個高點，線會往右延伸' },
  c: { name: '平行通道', sn: '通道', points: 3, hint: '先點兩個低點（或兩個高點），再點另一邊' },
  b: { name: '方框', sn: '方框', points: 2, hint: '點兩個對角，框出整理的區間' },
  f: { name: '黃金分割', sn: '黃金', points: 2, hint: '先點起漲點，再點最高點，看回檔可能停在哪' },
  p: { name: '風險框', sn: '風險', points: 2, hint: '先點買進價，再點停損價，會算出賠多少、要漲多少才划算' },
  m: { name: '文字', sn: '文字', points: 1, hint: '點一下要寫字的地方' },
  r: { name: '量尺', sn: '量尺', points: 2, hint: '點兩個位置，量漲跌幅和經過幾根 K 棒' },
};
export const NEXT = { l: '再點第二個位置', c: '再點第二個位置', c2: '最後點通道的另一邊', b: '再點對角', f: '再點第二個位置', p: '再點停損價', r: '再點第二個位置' };
export const FIB = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
// 可以選的顏色（styles.css 的變數，深色、淺色、色弱各有一套）、粗細和線型
export const INKS = { y: ['--mark', '黃'], b: ['--c1', '藍'], o: ['--c2', '橘'], g: ['--c3', '綠'], p: ['--c5', '粉紅'] }, WIDTHS = ['細', '中', '粗'], DASHES = ['實線', '虛線', '點線'], TEXT = 40, MOST = 40;
// 存檔裡的樣式：認不得的一律當沒寫，用預設
export const style = s => ({ ...(Object.hasOwn(INKS, s?.k) && s.k !== 'y' ? { k: s.k } : {}), ...([1, 3].includes(s?.w) ? { w: s.w } : {}), ...([1, 2].includes(s?.s) ? { s: s.s } : {}), ...(s?.z === 1 ? { z: 1 } : {}) });

// 存檔的格式只有這一種：存檔、備份還原和雲端同步都先經過這裡。point：檢查一個點，不對就回 null。看不懂的整個不要
const NEED = { h: 1, m: 1, l: 2, f: 2, b: 2, c: 3, p: 3 };
export function tidy(s, point = q => q, id = s?.id) {
  const n = Object.hasOwn(NEED, s?.t) ? NEED[s.t] : 0, q = ['a', 'b', 'e'].slice(0, n).map(k => point(s[k])), x = String(s?.x ?? '').replace(/\s+/g, ' ').trim().slice(0, TEXT);
  return !n || q.some(v => !v) || s.t === 'm' && !x ? null : { id, t: s.t, a: q[0], ...(q[1] ? { b: q[1] } : {}), ...(q[2] ? { e: q[2] } : {}), ...(s.t === 'm' ? { x } : {}), ...style(s) };
}
// 風險框：買進、停損、目標。目標沒填時，先抓停損距離的兩倍
export const goal = (entry, stop, times = 2) => entry + (entry - stop) * times;
export const odds = (entry, stop, target) => ({ risk: (stop / entry - 1) * 100, gain: (target / entry - 1) * 100, rr: entry > stop ? (target - entry) / (entry - stop) : 0 });

// 點到線段（往右無限延伸時 ray＝true）的距離
export function distance(p, a, b, ray = false) {
  const dx = b.x - a.x, dy = b.y - a.y, len = dx * dx + dy * dy; if (!len) return Math.hypot(p.x - a.x, p.y - a.y);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len; t = Math.max(0, ray && dx > 0 ? t : Math.min(1, t)); return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}
// 兩點依時間由左到右排好
export const ordered = (a, b) => a.x <= b.x ? [a, b] : [b, a];
// 趨勢線延伸到畫面右緣的位置
export const extend = (a, b, w) => b.x <= a.x ? b : { x: w, y: a.y + (b.y - a.y) * (w - a.x) / (b.x - a.x) };
// 通道另一邊：第三點離第一條線的垂直距離，整條線平移過去
export const shift = (a, b, e) => {
  // 日線切到週、月線，兩端點可能落在同一根。直線要沿橫向移到第三點，否則兩邊會疊在一起。
  if (a.x === b.x) return [{ x: e.x, y: e.y }, { x: e.x, y: e.y + b.y - a.y }];
  const dy = e.y - (a.y + (b.y - a.y) * (e.x - a.x) / (b.x - a.x));
  return [{ x: a.x, y: a.y + dy }, { x: b.x, y: b.y + dy }];
};
// 按著 Shift：把第二點轉到最近的 15 度，距離不變
export function turn(a, b, step = 15) { const r = Math.hypot(b.x - a.x, b.y - a.y), k = Math.round(Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI / step) * step * Math.PI / 180; return { x: a.x + r * Math.cos(k), y: a.y + r * Math.sin(k) }; }
// 黃金分割：從終點往起點回檔的各個價位
export const fibLevels = (a, b) => FIB.map(r => ({ r, p: b + (a - b) * r }));
// 量尺：漲跌幅、價差、根數
export const measure = (pa, pb, ia, ib) => ({ pct: pa ? (pb / pa - 1) * 100 : 0, diff: pb - pa, bars: Math.abs(ib - ia) });

// 點擊時吸附到最近的開高低收（px 以內），比較容易畫準
export function snap(bar, y, toY, px = 10) { let best = null, d = px; for (const p of [bar[2], bar[3], bar[4], bar[1]]) { const q = toY(p); if (q == null) continue; const e = Math.abs(q - y); if (e < d) { d = e; best = p; } } return best; }

// 風險框至少畫多寬
export const MIN = 90;
// shapes 已換成座標：{ id, t, a: {x,y}, b: {x,y}, e: {x,y}, box: 文字框 }；回傳點到的圖形 id
export function hit(shapes, p, width, tol = 9) {
  let id = null, best = tol; const ray = (a, b) => { [a, b] = ordered(a, b); return distance(p, a, extend(a, b, width), false); };
  for (const s of shapes) {
    let d = Infinity;
    if (s.t === 'h') d = Math.abs(p.y - s.a.y);
    else if (s.t === 'l') d = ray(s.a, s.b);
    else if (s.t === 'c') d = Math.min(ray(s.a, s.b), ray(...shift(s.a, s.b, s.e)));
    else if (s.t === 'p') { const l = Math.min(s.a.x, s.b.x, s.e.x), r = Math.max(s.a.x, s.b.x, s.e.x, l + MIN); if (p.x >= l - tol && p.x <= r + tol) d = Math.min(...['a', 'b', 'e'].map(k => Math.abs(p.y - s[k].y))); }
    else if (s.t === 'b') { const [l, r] = [Math.min(s.a.x, s.b.x), Math.max(s.a.x, s.b.x)], [t, z] = [Math.min(s.a.y, s.b.y), Math.max(s.a.y, s.b.y)], c = [{ x: l, y: t }, { x: r, y: t }, { x: r, y: z }, { x: l, y: z }]; d = Math.min(...c.map((q, i) => distance(p, q, c[(i + 1) % 4]))); }
    else if (s.t === 'm') { const q = s.box || { l: s.a.x, r: s.a.x, t: s.a.y, b: s.a.y }; d = Math.hypot(Math.max(q.l - p.x, 0, p.x - q.r), Math.max(q.t - p.y, 0, p.y - q.b)); }
    else if (s.t === 'f') { const l = Math.min(s.a.x, s.b.x); if (p.x >= l - tol) d = Math.min(...FIB.map(r => Math.abs(p.y - (s.b.y + (s.a.y - s.b.y) * r)))); }
    if (d < best) { best = d; id = s.id; }
  }
  return id;
}
// 已選取的圖形上，手指按在哪個端點：'a'、'b'、'e'；不在端點上回傳空字串
export function grip(s, p, tol = 12) { let best = tol, at = ''; if (s.t !== 'h' && s.t !== 'm') for (const k of ['a', 'b', 'e']) if (s[k]) { const d = Math.hypot(p.x - s[k].x, p.y - s[k].y); if (d < best) { best = d; at = k; } } return at; }

// 復原與重做：只記這次打開之後的動作。list 每次都是新的陣列，舊的留著就能回去
export function history(first, most = 50) {
  let past = [], now = first, next = [];
  return { get now() { return now; }, get canUndo() { return past.length > 0; }, get canRedo() { return next.length > 0; }, set(v) { past = [...past, now].slice(-most); now = v; next = []; return now; }, undo() { if (past.length) { next = [now, ...next]; now = past.at(-1); past = past.slice(0, -1); } return now; }, redo() { if (next.length) { past = [...past, now]; [now, ...next] = next; } return now; } };
}

// 分價量：看得到的這一段，每個價位成交了多少。一天的量平均分在當天最低到最高之間。回傳 [{ lo, hi, v }]，由低到高
export function profile(bars, count = 24) {
  const L = bars.filter(b => b[5] > 0 && b[2] >= b[3] && b[3] > 0); if (L.length < 5) return [];
  const lo = Math.min(...L.map(b => b[3])), hi = Math.max(...L.map(b => b[2])); if (!(hi > lo)) return [];
  const step = (hi - lo) / count, out = Array.from({ length: count }, (_, i) => ({ lo: lo + step * i, hi: lo + step * (i + 1), v: 0 })), at = p => Math.min(count - 1, Math.max(0, Math.floor((p - lo) / step)));
  for (const b of L) { const w = b[2] - b[3], i = at(b[3]), j = at(b[2]); if (!w || i === j) { out[i].v += b[5]; continue; } for (let k = i; k <= j; k++) out[k].v += b[5] * Math.max(0, Math.min(out[k].hi, b[2]) - Math.max(out[k].lo, b[3])) / w; }
  return out;
}

// 右邊留空白用的日期：日線跳過週末（國定假日沒有扣，所以只是大概），週線加 7 天，月線加 1 個月
export function ahead(last, unit, count) {
  const out = [], t = new Date(last + 'T00:00:00Z'), day = t.getUTCDate();
  for (let i = 1; out.length < count; i++) {
    if (unit === 'M') { const m = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + i, 1)); m.setUTCDate(Math.min(day, new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth() + 1, 0)).getUTCDate())); out.push(m.toISOString().slice(0, 10)); continue; }
    const d = new Date(+t + i * (unit === 'W' ? 7 : 1) * 864e5); if (unit !== 'W' && [0, 6].includes(d.getUTCDay())) continue; out.push(d.toISOString().slice(0, 10));
  }
  return out;
}
