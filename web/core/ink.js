// 畫線工具的清單和存檔格式：有哪些工具、每種要點幾個位置、怎麼存、復原。每種長什麼樣子在 core/draw.js。只有計算，方便測試。
// 圖形：{ id, t: 工具代號, a: { d 日期, p 價格 }, b?, e?, 點數超過三個或不固定的改用 q: [{ d, p, o? 半根以內的偏移 }],
//          k?: 顏色, w?: 粗細, s?: 線型 0～2, z?: 1 鎖住, i?: 1 藏起來, o?: 1 這種工具自己的選項, x?: 文字 }。樣式沒寫就是預設，舊的畫線照樣能用
export const GROUPS = [['line', '線和通道'], ['fib', '黃金分割'], ['pat', '型態和波浪'], ['pos', '部位和量測'], ['geo', '筆刷和形狀'], ['txt', '文字和標記']];
const T = (g, name, points, hint, o = {}) => ({ g, name, sn: o.sn || name, points, hint, ...o });
const two = '點兩個位置', tap = t => `在圖上點一下，${t}`;
// key：Alt 加這個字母。many：點數不固定，點完按 Enter 或「完成」。free：按住拖著畫
export const TOOLS = {
  l: T('line', '趨勢線', 2, '點兩個低點或兩個高點，線會往右延伸', { sn: '趨勢', key: 'T' }),
  sg: T('line', '線段', 2, two + '，只畫中間這一段'),
  ar: T('line', '箭頭', 2, '先點尾巴，再點箭頭指的地方'),
  in: T('line', '資訊線', 2, two + '，直接寫出漲跌幅、經過幾根和角度'),
  xl: T('line', '兩邊延長的線', 2, two + '，往左右一直延伸'),
  h: T('line', '水平線', 1, tap('放一條水平線'), { sn: '水平', key: 'H' }),
  hr: T('line', '水平射線', 1, tap('從這裡往右畫水平線'), { key: 'J' }),
  v: T('line', '垂直線', 1, tap('標出這一天'), { key: 'V' }),
  cr: T('line', '十字線', 1, tap('同時標出日期和價位'), { key: 'C' }),
  c: T('line', '平行通道', 3, '先點兩個低點（或兩個高點），再點另一邊', { sn: '通道' }),
  rg: T('line', '回歸通道', 2, '點開始和結束，算出這一段的平均走向和正常範圍'),
  ft: T('line', '一邊水平的通道', 3, '先點兩個點畫斜邊，再點水平那一邊的價位'),
  pf: T('line', '安德魯音叉', 3, '先點起點，再點後面的一個高點和一個低點'),
  f: T('fib', '黃金分割（回檔）', 2, '先點起漲點，再點最高點，看回檔可能停在哪', { sn: '黃金', key: 'F' }),
  fx: T('fib', '黃金分割（延伸）', 3, '點起漲點、最高點，再點回檔的低點，看下一段可能走多遠'),
  fz: T('fib', '費氏時間', 2, two + '當一個單位，往後標 1、2、3、5、8、13…'),
  ff: T('fib', '費氏扇形', 2, '先點起漲點，再點最高點'),
  gf: T('fib', '甘氏扇形', 2, '先點起點，再點一段標準斜率的終點'),
  hs: T('pat', '頭肩', 7, '依序點：起點、左肩、低點、頭、低點、右肩、終點'),
  tp: T('pat', '三角收斂', 4, '依序點四個轉折：高、低、高、低（或相反）'),
  ab: T('pat', 'ABCD', 4, '依序點 A、B、C、D'),
  xa: T('pat', 'XABCD', 5, '依序點 X、A、B、C、D'),
  e5: T('pat', '五浪', 6, '依序點起點和第 1 到第 5 浪的轉折'),
  e3: T('pat', '三浪修正', 4, '依序點起點、A、B、C'),
  p: T('pos', '做多部位', 2, '先點買進價，再點停損價，會算出賠多少、要漲多少才划算', { sn: '做多' }),
  ps: T('pos', '做空部位', 2, '先點放空價，再點停損價（要比較高）', { sn: '做空' }),
  rp: T('pos', '價格區間', 2, two + '，量價差和漲跌幅'),
  rd: T('pos', '日期區間', 2, two + '，量經過幾根、幾天、成交多少'),
  rb: T('pos', '日期和價格', 2, '點兩個對角，一次量完'),
  vp: T('pos', '區間分價量', 2, '點開始和結束，看這一段每個價位成交多少'),
  aw: T('pos', '定錨均價（VWAP）', 1, '點一根重要的 K 棒，算出從那天起大家的平均成本'),
  br: T('geo', '筆刷', 2, '按住拖著畫', { free: 1 }),
  hl: T('geo', '螢光筆', 2, '按住拖著畫，半透明的粗線', { free: 1 }),
  b: T('geo', '方框', 2, '點兩個對角，框出整理的區間', { key: 'B' }),
  el: T('geo', '橢圓', 2, '點兩個對角，圈起來'),
  tr: T('geo', '三角形', 3, '點三個角'),
  ac: T('geo', '弧線', 3, '先點兩端，再點弧線要彎到哪裡'),
  pl: T('geo', '折線', 20, '一路點下去，點兩下或按 Enter 結束', { many: 1 }),
  pa: T('geo', '路徑箭頭', 20, '一路點下去，點兩下或按 Enter 結束，最後一段有箭頭', { many: 1 }),
  m: T('txt', '文字', 1, '點一下要寫字的地方'),
  co: T('txt', '註解框', 2, '先點要說明的地方，再點文字要放哪裡'),
  pt: T('txt', '價格標籤', 1, tap('標出這個價格')),
  mu: T('txt', '向上箭頭', 1, tap('放一個向上的箭頭')),
  md: T('txt', '向下箭頭', 1, tap('放一個向下的箭頭')),
  fl: T('txt', '旗子', 1, tap('插一支旗子')),
  em: T('txt', '表情', 1, tap('貼一個表情')),
  r: T('tool', '量尺', 2, '點兩個位置，量漲跌幅和經過幾根 K 棒'),
  zm: T('tool', '放大這一段', 2, '點開始和結束，放大來看'),
};
// 只量一下、不存檔的
export const QUICK = ['r', 'zm'];
export const EMOJI = ['🔥', '👀', '⭐', '✅', '❌', '⚠️', '📌', '🎯', '💰', '🚀', '🐂', '🐻', '😀', '😱', '🤔', '💡'];
const STEP = { c: ['', '再點第二個位置', '最後點通道的另一邊'], ft: ['', '再點第二個位置', '最後點水平那一邊'], p: ['', '再點停損價'], ps: ['', '再點停損價（比放空價高）'], b: ['', '再點對角'], el: ['', '再點對角'], hs: ['', '左肩', '左肩後的低點', '頭', '頭後的低點', '右肩', '終點'].map((t, i) => i ? '再點' + t : ''), ab: ['', '再點 B', '再點 C', '再點 D'], xa: ['', '再點 A', '再點 B', '再點 C', '再點 D'], e5: ['', 1, 2, 3, 4, 5].map((t, i) => i ? `再點第 ${t} 浪` : ''), e3: ['', '再點 A', '再點 B', '再點 C'], co: ['', '再點文字要放的地方'] };
export const next = (t, n) => STEP[t]?.[n] || (TOOLS[t].many ? '繼續點，按 Enter 或「完成」結束' : TOOLS[t].points === 2 ? '再點第二個位置' : `再點第 ${n + 1} 個位置`);
export const FIB = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1], FIB_MORE = [1.272, 1.618, 2.618];
// 可以選的顏色（styles.css 的變數，深色、淺色、色弱各有一套）、粗細和線型
export const INKS = { y: ['--mark', '黃'], b: ['--c1', '藍'], o: ['--c2', '橘'], g: ['--c3', '綠'], p: ['--c5', '粉紅'], r: ['--crit', '紅'], u: ['--m120', '紫'], w: ['--ink', '黑白'], n: ['--c0', '灰'] }, WIDTHS = ['細', '中', '粗', '特粗'], DASHES = ['實線', '虛線', '點線'], TEXT = 40, MOST = 60;
// 存檔裡的樣式：認不得的一律當沒寫，用預設
export const style = s => ({ ...(Object.hasOwn(INKS, s?.k) && s.k !== 'y' ? { k: s.k } : {}), ...([1, 3, 4].includes(s?.w) ? { w: s.w } : {}), ...([1, 2].includes(s?.s) ? { s: s.s } : {}), ...(s?.z === 1 ? { z: 1 } : {}), ...(s?.i === 1 ? { i: 1 } : {}), ...(s?.o === 1 ? { o: 1 } : {}) });

// 每一種存幾個點：[最少, 最多]。三個以內存在 a、b、e，其他存在 q
export const KEYS = ['a', 'b', 'e'], STROKE = 60;
const NEED = Object.fromEntries(Object.entries(TOOLS).filter(([k]) => !QUICK.includes(k)).map(([k, t]) => [k, t.free ? [2, STROKE] : t.many ? [2, t.points] : k === 'p' || k === 'ps' ? [3, 3] : [t.points, t.points]]));
export const listed = t => (NEED[t]?.[1] ?? 0) > 3;
export const pointsOf = s => s.q || KEYS.map(k => s[k]).filter(Boolean);
export const withPoints = (s, L) => { const { a, b, e, q, ...o } = s; void a; void b; void e; void q; return listed(s.t) ? { ...o, q: L } : { ...o, ...Object.fromEntries(L.slice(0, 3).map((p, i) => [KEYS[i], p])) }; };
// 存檔的格式只有這一種：存檔、備份還原和雲端同步都先經過這裡。point：檢查一個點，不對就回 null。看不懂的整個不要
export function tidy(s, point = q => q, id = s?.id) {
  if (!Object.hasOwn(NEED, s?.t)) return null;
  const [least, most] = NEED[s.t], many = listed(s.t), raw = many ? Array.isArray(s.q) ? s.q.slice(0, most) : [] : KEYS.slice(0, most).map(k => s[k]), free = TOOLS[s.t].free;
  const q = raw.map(v => { const p = v && point(v); return p && many ? { d: p.d, p: p.p, ...(free && Number.isFinite(v.o) && v.o && Math.abs(v.o) <= 0.5 ? { o: Math.round(v.o * 100) / 100 } : {}) } : p; });
  if (q.length < least || q.some(v => !v)) return null;
  const x = s.t === 'em' ? EMOJI.includes(s.x) ? s.x : EMOJI[0] : ['m', 'co'].includes(s.t) ? String(s.x ?? '').replace(/\s+/g, ' ').trim().slice(0, TEXT) : ''; if (['m', 'co'].includes(s.t) && !x) return null;
  return { id, t: s.t, ...(many ? { q } : Object.fromEntries(q.map((v, i) => [KEYS[i], v]))), ...(x ? { x } : {}), ...style(s) };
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
export const fibLevels = (a, b, more = false) => [...FIB, ...(more ? FIB_MORE : [])].map(r => ({ r, p: b + (a - b) * r }));
// 量尺：漲跌幅、價差、根數
export const measure = (pa, pb, ia, ib) => ({ pct: pa ? (pb / pa - 1) * 100 : 0, diff: pb - pa, bars: Math.abs(ib - ia) });

// 做空：停損在上面，目標在下面
export const goalShort = (entry, stop, times = 2) => Math.max(entry * 0.01, entry - (stop - entry) * times);
export const oddsShort = (entry, stop, target) => ({ risk: (1 - stop / entry) * 100, gain: (1 - target / entry) * 100, rr: stop > entry ? (entry - target) / (stop - entry) : 0 });
// 點擊時吸附到最近的開高低收（px 以內），比較容易畫準
export function snap(bar, y, toY, px = 10) { let best = null, d = px; for (const p of [bar[2], bar[3], bar[4], bar[1]]) { const q = toY(p); if (q == null) continue; const e = Math.abs(q - y); if (e < d) { d = e; best = p; } } return best; }

// 手畫的筆跡：點太多，把幾乎在同一直線上的拿掉（Douglas–Peucker），再不夠少就放寬
export function thin(L, tol = 1.5, most = STROKE) {
  const cut = (i, j, out) => { let far = 0, at = -1; for (let k = i + 1; k < j; k++) { const d = distance(L[k], L[i], L[j]); if (d > far) { far = d; at = k; } } if (far > tol) { cut(i, at, out); out.push(at); cut(at, j, out); } };
  if (L.length < 3) return L; const out = [0]; cut(0, L.length - 1, out); out.push(L.length - 1); return out.length > most ? thin(L, tol * 1.5, most) : out.map(i => L[i]);
}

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
