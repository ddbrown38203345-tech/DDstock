// 短期、中期、長期：同一套規則用三種長度各看一次，說現在是什麼趨勢、適不適合買、看到哪個價位要改變想法。
// 只描述已經發生的，不預測。網頁和產生成績單的程式（lib/lab.mjs）共用同一個判斷，成績和畫面才會一致。純函式，不碰畫面
import { enrich } from './indicators.js';
import { chipLevel } from './stock.js';

// fast、slow：快慢兩條均線；back：慢線和幾天前比；hold：成績單抱幾個交易日；far：高出慢線幾 % 算漲太多。用常見的整數，沒有挑成績最好看的
export const SPANS = [
  { k: 's', name: '短期', len: '一到兩週', fast: 5, slow: 20, back: 5, hold: 10, far: 10, dip: 5 },
  { k: 'm', name: '中期', len: '一到三個月', fast: 20, slow: 60, back: 10, hold: 60, far: 20, dip: 10 },
  { k: 'l', name: '長期', len: '半年以上', fast: 60, slow: 240, back: 20, hold: 240, far: 40, dip: 20 },
];
export const MA = { 5: '5 日線', 20: '月線', 60: '季線', 240: '年線' };
// 向上：股價和快線都在慢線上面，慢線也往上。向下是全部相反。其他都算盤整
export const TREND = { up: '向上', hot: '向上，但漲多了', side: '盤整', dn: '向下' };
export const ADVICE = { ok: '可以考慮', wait: '等拉回', watch: '先觀察', no: '不適合買' };
export const TONE = { ok: 'good', wait: 'warn', watch: 'warn', no: 'crit' };

// o：{ c 收盤, m5, m20, m60, m240 }，每一欄都是和日期對齊的陣列。資料不夠長回傳 null
export function stateAt(o, i, S) {
  const c = o.c[i], f = o['m' + S.fast][i], s = o['m' + S.slow][i], p = o['m' + S.slow][i - S.back]; if (!(c > 0) || f == null || s == null || p == null) return null;
  return c > s && f > s && s > p ? (c / s - 1) * 100 > S.far ? 'hot' : 'up' : c < s && f < s && s < p ? 'dn' : 'side';
}
const cols = bars => { const e = enrich(bars); return { c: e.close, v: e.volume, m5: e.ma5, m20: e.ma20, m60: e.ma60, m240: e.ma240, k: e.kd.k, d: e.kd.d, hist: e.macd.hist, date: e.date }; };
// 三段的代號，給總表用：u 向上、h 漲多了、- 盤整、d 向下、空格是資料不夠。例如 'd-u'
const CODE = { up: 'u', hot: 'h', side: '-', dn: 'd' }, BACK = Object.fromEntries(Object.entries(CODE).map(([k, v]) => [v, k]));
export const code = (o, i) => SPANS.map(S => CODE[stateAt(o, i, S)] || ' ').join('');
export const codeOf = e => code({ c: e.close, m5: e.ma5, m20: e.ma20, m60: e.ma60, m240: e.ma240 }, e.close.length - 1); // e：enrich 的結果
export const decode = t => SPANS.map((S, i) => ({ k: S.k, name: S.name, state: BACK[t?.[i]] || null }));

const pct = (v, d = 1) => `${v > 0 ? '+' : ''}${v.toFixed(d)}%`, num = v => Math.round(Math.abs(v)).toLocaleString('en-US');
const has = Number.isFinite;
// 上漲的日子和下跌的日子，哪邊量比較大。差不到兩成算差不多
export function push(o, i, n) {
  let u = 0, d = 0; for (let j = Math.max(1, i - n + 1); j <= i; j++) { const g = o.c[j] - o.c[j - 1]; if (g > 0) u += o.v[j]; else if (g < 0) d += o.v[j]; } if (!(u + d > 0)) return null;
  return [u > d * 1.2 ? true : d > u * 1.2 ? false : null, `近 ${n} 天，${u > d * 1.2 ? '上漲的日子量比較大' : d > u * 1.2 ? '下跌的日子量比較大' : '漲和跌的日子，量差不多'}`];
}
// 法人近 n 天合計占成交量。inst：[{ 外資加投信的張數或 null }, …] 和 K 棒靠右對齊；vol 用同樣的日子
function money(net, bars, n) {
  const N = bars.length; let last = net.length - 1; while (last >= 0 && net[last] == null) last--; if (last < n - 1 || net.length - 1 - last > 3) return null;
  let a = 0, v = 0; for (let j = last - n + 1; j <= last; j++) { a += net[j] || 0; v += (bars[N - net.length + j]?.[5] || 0) / 1000; } const p = v > 0 ? a / v * 100 : null, lv = p == null ? null : chipLevel(p); if (lv == null) return null;
  return [lv > 0 ? true : lv < 0 ? false : null, `外資加投信近 ${n} 天${a >= 0 ? '買' : '賣'}超 ${num(a)} 張（占成交 ${Math.abs(p).toFixed(1)}%）`];
}

// bars 還原後日線、raw 原始日線（算法人占比）、net 外資加投信每日張數、index 大盤收盤（和 K 棒對齊）、
// fund：{ rev 月營收年增, cum 今年累計年增, eps 近四季每股盈餘, epsWas 前四季, pe }、q：兩大條件的結果（沒有這項就不看，例如 ETF 和美股）
// stop：一定不能買的原因（處置、槓桿 ETF）；hold：先不要新買進的原因（大盤燈號、兩大條件沒過）；word：大盤怎麼稱呼
export function spans({ bars, raw = bars, net = null, index = null, fund = null, q = null, stop = '', hold = [], word = '大盤' }) {
  const o = cols(bars), i = bars.length - 1, c = o.c[i];
  return SPANS.map(S => {
    const state = stateAt(o, i, S), base = { ...S, state }; if (!state) return { ...base, why: `掛牌時間不夠長，還算不出${MA[S.slow]}的方向`, line: [], more: [] };
    const f = o['m' + S.fast][i], s = o['m' + S.slow][i], p = o['m' + S.slow][i - S.back], d = (c / s - 1) * 100, A = MA[S.fast], B = MA[S.slow];
    // 趨勢的三個根據：缺一個就不算有方向
    const line = [[c > s, `股價在${B}之${c > s ? '上' : '下'}（${pct(d)}）`], [f > s, `${A}在${B}之${f > s ? '上' : '下'}`], [s > p, `${B}${s > p ? '往上' : '往下'}（和 ${S.back} 天前比）`]], more = [];
    if (S.k === 's') {
      if (has(o.k[i]) && has(o.d[i])) more.push([o.k[i] > o.d[i], `KD：K ${o.k[i].toFixed(0)}／D ${o.d[i].toFixed(0)}，${o.k[i] > o.d[i] ? '短線動能向上' : '短線動能向下'}`]);
      const v = push(o, i, 10), m = net && money(net, raw, 5); if (v) more.push(v); if (m) more.push(m);
    } else if (S.k === 'm') {
      const g = index?.length > 60 && index.at(-1) > 0 && index.at(-61) > 0 ? (c / o.c[i - 60] - 1) * 100 - (index.at(-1) / index.at(-61) - 1) * 100 : null; if (has(g)) more.push([Math.abs(g) < 1 ? null : g > 0, Math.abs(g) < 1 ? `近 60 天和${word}差不多` : `近 60 天${g > 0 ? '贏過' : '輸給'}${word} ${Math.abs(g).toFixed(0)} 個百分點`]);
      const v = push(o, i, 40), m = net && money(net, raw, 20); if (v) more.push(v); if (m) more.push(m);
      if (has(fund?.rev)) more.push([fund.rev > 0, `最近一個月營收比去年同月${fund.rev > 0 ? '多' : '少'} ${Math.abs(fund.rev).toFixed(0)}%`]);
    } else {
      let top = 0, low = Infinity; for (let j = Math.max(0, i - 239); j <= i; j++) { if (o.c[j] > top) top = o.c[j]; if (o.c[j] < low) low = o.c[j]; }
      const off = (c / top - 1) * 100; more.push([off > -10 ? true : off < -25 ? false : null, `離一年最高的收盤 ${pct(off, 0)}，離最低 ${pct((c / low - 1) * 100, 0)}`]);
      if (has(fund?.eps) && has(fund?.epsWas) && fund.epsWas !== 0) more.push([fund.eps > fund.epsWas, `近四季每股${fund.eps >= 0 ? '賺' : '賠'} ${Math.abs(fund.eps).toFixed(2)} 元，前四季是${fund.epsWas >= 0 ? '賺' : '賠'} ${Math.abs(fund.epsWas).toFixed(2)} 元`]);
      if (has(fund?.cum)) more.push([fund.cum > 0, `今年累計營收比去年${fund.cum > 0 ? '多' : '少'} ${Math.abs(fund.cum).toFixed(0)}%`]);
      if (q) more.push([q.pass ? true : q.failed ? false : null, q.pass ? '兩大條件都通過（本益比、獲利、營收）' : q.failed ? `兩大條件沒過：${q.why}` : '財報資料不齊，兩大條件先當沒通過']);
    }
    const good = more.filter(x => x[0] === true).length, bad = more.filter(x => x[0] === false).length;
    // 適不適合買：先看趨勢，再看其他數字和底線。底線只會讓結論變保守，不會變好
    let advice = { up: 'ok', hot: 'wait', side: 'watch', dn: 'no' }[state], why = { up: `三個條件都向上，離${B} ${pct(d, 0)}`, hot: `已經比${B}高 ${d.toFixed(0)}%，跌回來的空間大`, side: '三個條件不一致，方向還沒出來', dn: `股價和${A}都在${B}下面，${B}也往下` }[state];
    if (state === 'up' && bad > good) { advice = 'watch'; why = `趨勢向上，但其他數字偏弱的比較多（${bad} 比 ${good}）`; }
    if (stop) { advice = 'no'; why = stop; } else if (hold.length && (advice === 'ok' || advice === 'wait')) { advice = 'watch'; why = `趨勢向上，但${hold[0]}`; }
    const key = { p: s, up: state === 'up' || state === 'hot', name: B };
    return { ...base, trend: TREND[state], advice, why, line, more, good, bad, key };
  });
}
// 三段合起來一句話
export function sum(L) {
  const ok = L.filter(x => x.state); if (ok.length < 2) return ''; const dir = x => x.state === 'hot' ? 'up' : x.state, one = new Set(ok.map(dir)), tail = ok.length < 3 ? '（資料不夠長的不算）' : '';
  if (one.size === 1) return { up: `${ok.length === 3 ? '三段' : '兩段'}都向上`, dn: `${ok.length === 3 ? '三段' : '兩段'}都向下，跌深不等於便宜`, side: `${ok.length === 3 ? '三段' : '兩段'}都在盤整，等方向出來` }[dir(ok[0])] + tail;
  const [a, z] = [dir(ok[0]), dir(ok.at(-1))]; return (z === 'up' && a === 'dn' ? '長線還在漲，短線正在回檔' : z === 'dn' && a === 'up' ? '短線在反彈，長線還是向下' : '三段不一致，先想好要抱多久再看那一段') + tail;
}

// 多方和空方：把看得到的理由依四個面向分兩邊。只數理由有幾個，不是勝率
export function versus({ bars, raw = bars, a, q = null }) {
  const o = cols(bars), i = bars.length - 1, out = [], put = (name, l) => { const x = l.filter(r => r && r[0] != null); if (x.length) out.push({ name, up: x.filter(r => r[0]).map(r => r[1]), dn: x.filter(r => !r[0]).map(r => r[1]) }); };
  put('技術', a?.reasons?.tech || []);
  let u = 0, d = 0; for (let j = Math.max(1, i - 19); j <= i; j++) { if (raw[j][4] > raw[j - 1][4]) u++; else if (raw[j][4] < raw[j - 1][4]) d++; }
  const avg = o.v.slice(-21, -1), m = avg.length === 20 ? avg.reduce((x, y) => x + y, 0) / 20 : 0, r = m > 0 ? o.v[i] / m : null, g = o.c[i] - o.c[i - 1], hi = Math.max(...o.c.slice(-20)), lo = Math.min(...o.c.slice(-20));
  put('價量', [push(o, i, 20), [u === d ? null : u > d, `近 20 天漲 ${u} 天、跌 ${d} 天`], r >= 1.5 && g ? [g > 0, `今天量是平常的 ${r.toFixed(1)} 倍，股價${g > 0 ? '上漲' : '下跌'}`] : null, o.c[i] === hi ? [true, '收盤是近 20 天最高'] : o.c[i] === lo ? [false, '收盤是近 20 天最低'] : null]);
  put('籌碼', a?.reasons?.chip || []);
  put('基本面', (q?.list || []).map(x => [x.ok, `${x.name}：${x.detail}`]));
  return { rows: out, up: out.reduce((s, x) => s + x.up.length, 0), dn: out.reduce((s, x) => s + x.dn.length, 0) };
}
