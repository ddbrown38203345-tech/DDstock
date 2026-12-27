import { periodKey, dayNo, dayStr, indexOf } from './kbars.js';
// 提醒的判斷與說法。網頁和每天自動推播的程式共用，所以是純函式。
// 提醒：{ id 代號, op 種類, p 數值或畫線資料, at 設定時看到的是哪一天的收盤, s 設定當天（比 at 晚才記） }；r 是總表的一列（c 收盤、chg 漲跌 %、vr 量比、d20 d60 d240 離均線 %）
const MA = { 20: '月線', 60: '季線', 240: '年線' }, n = v => (+v).toLocaleString('en-US', { maximumFractionDigits: 2 });
// 提醒表單的六個固定條件。圖上另可設定會隨時間變動的到價線，需帶入 K 棒才能計算。
export const OPS = {
  up: { name: '股價漲到', unit: '元', hit: (r, p) => r.c != null && r.c >= p, say: p => `漲到 ${n(p)}`, now: r => `收盤 ${n(r.c)}` },
  dn: { name: '股價跌到', unit: '元', hit: (r, p) => r.c != null && r.c <= p, say: p => `跌到 ${n(p)}`, now: r => `收盤 ${n(r.c)}` },
  pu: { name: '單日漲幅達到', unit: '%', v: 5, hit: (r, p) => r.chg != null && r.chg >= p, say: p => `單日漲 ${n(p)}% 以上`, now: r => `當天漲 ${n(r.chg)}%` },
  pd: { name: '單日跌幅達到', unit: '%', v: 5, hit: (r, p) => r.chg != null && r.chg <= -p, say: p => `單日跌 ${n(p)}% 以上`, now: r => `當天跌 ${n(-r.chg)}%` },
  vol: { name: '爆量：成交量是平常的', unit: '倍', v: 2, hit: (r, p) => r.vr != null && r.vr >= p, say: p => `成交量達平常 ${n(p)} 倍`, now: r => `當天的量是平常 ${n(r.vr)} 倍` },
  ma: { name: '收盤跌破均線', unit: '日', v: 60, hit: (r, p) => r['d' + p] != null && r['d' + p] < 0, say: p => `跌破${MA[p]}`, now: (r, p) => `收盤低於${MA[p]} ${n(-r['d' + p])}%` },
};
// 圖上的兩個點跟著當時的顯示方式換算，存下日期和價位。p 沿用提醒的識別欄位，
// 讓備份、同步和手機設定都能辨認同價、不同條的線。到價計算不依賴螢幕座標。
const unitNames = { D: '日線', W: '週線', M: '月線' };
const edgeNames = { l: '趨勢線', u: '通道上緣', d: '通道下緣' };
const validDay = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(d)) && dayStr(dayNo(d)) === d;
const positive = p => Number.isFinite(p) && p > 0;
export const isLine = a => a?.op === 'lineUp' || a?.op === 'lineDn';
// 手機設定只有一封的空間。日期用日序、價位保留小數八位，再將整數寫成 36 進位。
const SCALE = 1e8;
const compact = n => n.toString(36);
function numberOf(s) {
  const n = Number.parseInt(s, 36);
  return Number.isSafeInteger(n) && n >= 0 && compact(n) === s ? n : NaN;
}
export function readLine(a) {
  if (!isLine(a) || typeof a.p !== 'string' || a.p.length > 128 || !validDay(a.at)) return null;
  const [key, unit, edge, x1, y1, x2, y2, mode, ...rest] = a.p.split(':');
  if (!/^\w{1,20}$/.test(key) || !Object.hasOwn(unitNames, unit) || !Object.hasOwn(edgeNames, edge) || rest.length || !['log', 'lin'].includes(mode)) return null;
  const i = numberOf(x1), j = numberOf(x2), p1 = numberOf(y1) / SCALE, p2 = numberOf(y2) / SCALE;
  if (!(i < j && j <= dayNo(a.at)) || !positive(p1) || !positive(p2)) return null;
  const d1 = dayStr(i), d2 = dayStr(j);
  if (periodKey[unit](d1) === periodKey[unit](d2)) return null;
  return { key, unit, edge, d1, p1, d2, p2, log: mode === 'log' };
}

// 跳過沒有 K 棒的日期。週線、月線始終用設定當時的週期，即使後來改看日線。
const periods = new WeakMap();
function positions(bars, unit) {
  if (!periods.has(bars)) periods.set(bars, {});
  const saved = periods.get(bars);
  if (!saved[unit]) {
    let prev, i = -1;
    saved[unit] = bars.map(([d]) => { const k = periodKey[unit](d); if (k !== prev) i++; prev = k; return i; });
  }
  return saved[unit];
}
const project = (x, y, t, log) => log ? x * (y / x) ** t : x + (y - x) * t;
const tidyPrice = x => +x.toPrecision(12);

// d 是端點對準的那一天。at 是落筆時最後一根日 K，兩者可以相隔好幾年。
// 分割只調整落筆後發生的部分，既有提醒另以提醒設定日計算。原圖不回寫。
export function pointPrice(q, last, sp) {
  if (!positive(q?.p)) return null;
  if (q.at == null) return q.p;
  if (!validDay(q.at) || !validDay(last) || q.at > last) return null;
  let price = q.p;
  for (const [d, f] of sp || []) {
    if (d <= q.at || d > last) continue;
    if (!validDay(d) || !positive(f)) return null;
    price *= f;
  }
  return positive(price) ? price : null;
}

export function lineAlarms(id, shape, K, { unit, adj, close, log = false }) {
  if (!['l', 'c'].includes(shape?.t) || !Object.hasOwn(unitNames, unit) || !positive(close) || !K?.bars?.length) return [];
  const at = K.bars.at(-1)[0], pos = positions(K.bars, unit);
  const point = q => {
    if (!q || !validDay(q.d)) return null;
    const i = indexOf(K.bars, q.d);
    const raw = pointPrice(q, at, K.sp);
    if (i < 0 || K.bars[i][0] !== q.d || raw == null || adj && !positive(K.factor?.[i])) return null;
    return { d: q.d, i: pos[i], p: raw * (adj ? K.factor[i] : 1) };
  };
  let a = point(shape.a), b = point(shape.b);
  if (!a || !b || a.i === b.i) return [];
  if (a.i > b.i) [a, b] = [b, a];
  const y = i => project(a.p, b.p, (i - a.i) / (b.i - a.i), log);
  let lines = [['l', a.p, b.p]];
  if (shape.t === 'c') {
    const e = point(shape.e);
    if (!e) return [];
    const base = y(e.i), move = v => log ? v * (e.p / base) : v + (e.p - base);
    lines = [[e.p > base ? 'd' : 'u', a.p, b.p]];
    if (tidyPrice(base) !== tidyPrice(e.p)) {
      const edge = e.p > base ? 'u' : 'd', x = move(a.p), z = move(b.p);
      if (positive(x) && positive(z)) lines.push([edge, x, z]);
      else if (!log) {
        // 下緣回推到原日期可能低於零。改用同一條線最近兩根 K 棒，仍須兩點都有效。
        const last = pos.at(-1), i = pos.lastIndexOf(last - 1);
        const prev = move(y(last - 1)), now = move(y(last));
        if (i >= 0 && positive(prev) && positive(now)) lines.push([edge, prev, now, K.bars[i][0], at]);
      }
    }
  }
  return lines.flatMap(([edge, x, z, d1 = a.d, d2 = b.d]) => {
    const p = [shape.id, unit, edge, compact(dayNo(d1)), compact(Math.round(x * SCALE)), compact(dayNo(d2)), compact(Math.round(z * SCALE)), log ? 'log' : 'lin'].join(':');
    const alarm = { id, op: 'lineUp', p, at }, target = linePrice(alarm, { line: K, asOf: at });
    if (target == null) return [];
    if (close > target) alarm.op = 'lineDn';
    return [alarm];
  });
}

// K 線已按目前股數編製，還原係數只負責權息。設定後的分割要另外乘一次。
// 盤中有今天的報價、還沒有今天的 K 棒，才多算一根，遇到長假不補空白日。
export function linePrice(a, r) {
  const line = readLine(a), K = r?.line;
  if (!line || !K?.bars?.length || K.factor?.length !== K.bars.length) return null;
  const { unit, d1, p1, d2, p2, log } = line, { bars, factor, sp } = K;
  const last = bars.at(-1)[0], today = r.asOf || last, current = today > last;
  if (today < a.at || today !== last && !(r.live && current)) return null;
  const [i, j, k] = [d1, d2, a.at].map(d => indexOf(bars, d));
  if (bars[i]?.[0] !== d1 || bars[j]?.[0] !== d2 || bars[k]?.[0] !== a.at) return null;
  const pos = positions(bars, unit), extra = current && periodKey[unit](today) !== periodKey[unit](last) ? 1 : 0;
  const value = project(p1, p2, (pos.at(-1) + extra - pos[i]) / (pos[j] - pos[i]), log);
  const split = (sp || []).filter(([d]) => d > a.at && d <= today).reduce((v, [, f]) => v * f, 1);
  const price = value * (factor[k] / factor.at(-1)) * split * (current ? r.ratio ?? 1 : 1);
  return positive(price) ? tidyPrice(price) : null;
}

function lineText(a, r) {
  const line = readLine(a);
  if (!line) return '';
  const price = linePrice(a, r);
  const name = (a.op === 'lineDn' ? '跌破' : '突破') + unitNames[line.unit] + edgeNames[line.edge];
  const dates = `${line.d1} 到 ${line.d2}`;
  return `${name}（${dates}）${price == null ? '' : `，${r.asOf || r.line.bars.at(-1)[0]} 線價 ${n(price)}`}`;
}

export function hit(a, r) {
  if (!isLine(a)) return !!(r && Object.hasOwn(OPS, a.op) && OPS[a.op].hit(r, a.p));
  const price = linePrice(a, r);
  return price != null && positive(r.c) && (a.op === 'lineUp' ? r.c >= price : r.c <= price);
}
export const say = (a, r) => isLine(a) ? lineText(a, r) : OPS[a.op]?.say(a.p) || '';
export const now = (a, r) => isLine(a) ? `收盤 ${n(r.c)}` : OPS[a.op]?.now(r, a.p) || '';
// 設好價位之後股票才分割或減資：換算成現在的股數，不然會誤報跌破停損，或該提醒的不提醒。at：設定日；r.sp：[[日期, 價格變成幾倍], …]；r.c：現價。
// 停止交易那幾天設的，分不出填的是舊價還是新價，就看哪個比較接近現價
export function refit(p, at, r, today = new Date(Date.now() + 288e5).toISOString().slice(0, 10)) {
  const ev = at ? (r?.sp || []).filter(e => e[0] > at && e[0] <= today) : [], k = ev.reduce((x, e) => x * e[1], 1), far = v => Math.abs(Math.log(v / r.c)); if (!(p > 0) || Math.abs(k - 1) < 1e-6) return p;
  return ev.every(e => Date.parse(e[0]) - Date.parse(at) <= 12 * 864e5) && r.c > 0 && far(p) < far(p * k) ? p : Math.round(p * k * 100) / 100;
}
// 個股計畫的停損和目標。修改時間記成分割那天：使用者之後在別台改的才算比較新，不會被自動換算蓋掉
export function refitMemo(m, r, today = new Date(Date.now() + 288e5).toISOString().slice(0, 10)) {
  const at = m.u ? new Date(m.u + 288e5).toISOString().slice(0, 10) : '', stop = refit(m.stop, at, r, today), target = refit(m.target, at, r, today);
  return stop === m.stop && target === m.target ? m : { ...m, stop, target, u: Date.parse(r.sp.filter(e => e[0] <= today).at(-1)[0] + 'T00:00:00+08:00') };
}
export const isPrice = a => a.op === 'up' || a.op === 'dn';
// 盤中有沒有碰到。q：{ c 現價, h 今天最高, l 今天最低, pv 參考價 }。今天碰過就算，回傳碰到的那個價格；今天才設的只看現在，不算設定之前的高低點。
// 均線和爆量要等收盤才算得準，盤中不判斷
export function touched(a, q, today) {
  if (isLine(a)) {
    if (!positive(q?.c)) return null;
    const up = a.op === 'lineUp', high = positive(q.h) ? q.h : q.c, low = positive(q.l) ? q.l : q.c;
    const v = (a.s || a.at) === today ? q.c : up ? Math.max(high, q.c) : Math.min(low, q.c);
    return hit(a, { ...q, c: v, asOf: today, live: true }) ? v : null;
  }
  if (!['up', 'dn', 'pu', 'pd'].includes(a.op) || !(q?.c > 0)) return null; const up = a.op === 'up' || a.op === 'pu', v = (a.s || a.at) === today ? q.c : up ? Math.max(q.h ?? q.c, q.c) : Math.min(q.l ?? q.c, q.c);
  return OPS[a.op].hit({ c: v, chg: q.pv > 0 ? Math.round((v / q.pv - 1) * 1e4) / 100 : null }, a.p) ? v : null;
}
// 還差多少（只有價位型算得出來）
export function gap(a, r) {
  const p = isLine(a) ? linePrice(a, r) : isPrice(a) ? a.p : null;
  if (isLine(a) && p == null) return '缺少這段交易資料，暫時無法計算';
  return p && r?.c ? `還差 ${Math.abs((p / r.c - 1) * 100).toFixed(1)}%` : '還沒發生';
}
export const clean = (a, ID, day) => ID.test(a?.id || '') && (isLine(a) ? readLine(a) : Object.hasOwn(OPS, a.op) && Number.isFinite(+a.p) && +a.p > 0 && (a.op !== 'ma' || MA[+a.p])) ? { id: a.id, op: a.op, p: isLine(a) ? a.p : +a.p, at: day(a.at) ? a.at : '', ...(day(a.s) && day(a.at) && a.s > a.at ? { s: a.s } : {}) } : null;
