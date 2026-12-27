// 策略教室的核心：常見 K 線策略的買賣規則、K 線型態，以及「照規則逐筆試算」。
// 產生成績單的程式和瀏覽器裡的 K 線圖共用這一份，所以圖上的買賣點和統計一定一致。
// 參數用大家最常用的數字，沒有挑過去成績最好看的。判斷只用當天收盤以前的資料。
import { rsi, highest, lowest, boll, enrich, swings, clamp, mean } from './indicators.js';

export const BUY = 0.001425, SELL = 0.004425; // 買進手續費；賣出手續費＋證交稅
// 不同標的的費用與漲跌幅限制。ETF 證交稅 0.1%；美股沒有漲跌停；指數和族群不能直接買，只看規則的效果，不扣費用
export const COST = { stock: {}, etf: { sell: 0.002425 }, us: { cap: 0, buy: 0.001, sell: 0.001 } }, costOf = kind => COST[kind] || { cap: 0, buy: 0, sell: 0 };
export const LIQ = 3e7; // 近 20 日平均一天成交 3,000 萬元以上才算進成績單，太小的股票買不到、也賣不掉
export const START = 245; // 前一年只用來算均線，不交易

// bars：還原權息後的日線。e：enrich(bars) 的結果，已經算過就傳進來。其餘指標用到才算
export function prep(bars, e = enrich(bars)) {
  const x = { n: bars.length, d: e.date, o: e.open, h: e.high, l: e.low, c: e.close, v: e.volume, m5: e.ma5, m20: e.ma20, m60: e.ma60, m240: e.ma240, va: e.vma20, kd: e.kd, macd: e.macd, r14: e.rsi, atr: e.atr, hh60: e.hh60, ll20: e.ll20, vol: e.volume.some(v => v > 0) };
  const lazy = (k, f) => Object.defineProperty(x, k, { configurable: true, get() { const v = f(); Object.defineProperty(x, k, { value: v }); return v; } });
  lazy('hh55', () => highest(x.h, 55)); lazy('hh20', () => highest(x.h, 20)); lazy('r2', () => rsi(x.c, 2)); lazy('bb', () => boll(x.c)); lazy('ll60', () => lowest(x.l, 60)); lazy('vh120', () => highest(x.v, 120)); lazy('sw', () => swings(x.h, x.l)); lazy('fv', () => gaps(x)); lazy('ob', () => blocks(x)); lazy('zz', () => zigzag(x)); return x;
}
const lo = (a, s, e) => { let v = Infinity; for (let i = s; i <= e; i++) if (a[i] < v) v = a[i]; return v; }, hi = (a, s, e) => { let v = -Infinity; for (let i = s; i <= e; i++) if (a[i] > v) v = a[i]; return v; };
// 第 i 天看得到的、倒數第 k 個波段高點（低點）的價格與位置，還沒有就回 null
const topAt = (x, i, k = 0) => { const q = x.sw.nh[i] - 1 - k; return q >= 0 ? x.sw.H[q] : null; }, botAt = (x, i, k = 0) => { const q = x.sw.nl[i] - 1 - k; return q >= 0 ? x.sw.L[q] : null; }, top = (x, i, k = 0) => { const j = topAt(x, i, k); return j == null ? null : x.h[j]; }, bot = (x, i, k = 0) => { const j = botAt(x, i, k); return j == null ? null : x.l[j]; };
// 最近兩個波段的高低點都墊高（1）、都下移（−1）、其他（0）
export const structure = (x, i) => { const a = top(x, i), b = top(x, i, 1), c = bot(x, i), d = bot(x, i, 1); return b == null || d == null ? 0 : a > b && c > d ? 1 : a < b && c < d ? -1 : 0; };
// 失衡缺口（FVG）：第三根的最低價比第一根的最高價還高，中間那根是長紅。回傳到第 i 天為止最近一個缺口的第三根
function gaps(x) { const o = new Int32Array(x.n).fill(-1); for (let g = 2, cur = -1; g < x.n; g++) { if (x.l[g] > x.h[g - 2] && x.atr[g - 2] && x.c[g - 1] - x.o[g - 1] > x.atr[g - 2]) cur = g; o[g] = cur; } return o; }
// 訂單塊（OB）：收盤第一次突破前波高點的那天，往回 10 根內最後一根黑 K。at：突破那天，k：黑 K 那天
function blocks(x) { const at = new Int32Array(x.n).fill(-1), k = new Int32Array(x.n).fill(-1); for (let g = 20, a = -1, j = -1; g < x.n; g++) { const s = top(x, g); if (s && x.c[g] > s && x.c[g - 1] <= s) for (let m = g - 1; m >= g - 10; m--) if (x.c[m] < x.o[m]) { j = m; a = g; break; } at[g] = a; k[g] = j; } return { at, k }; }
// 高低交替的最近四個轉折：[是不是高點, 第幾根, 價格]
function zigzag(x) {
  const { H, L, nh, nl } = x.sw, Z = [], out = new Array(x.n).fill(null); let a = 0, b = 0, snap = null;
  const add = (t, j) => { const v = t ? x.h[j] : x.l[j], e = Z.at(-1); if (e && e[0] === t) { if (t ? v < e[2] : v > e[2]) return; Z[Z.length - 1] = [t, j, v]; } else Z.push([t, j, v]); if (Z.length > 8) Z.shift(); snap = Z.slice(-4); };
  for (let i = 0; i < x.n; i++) { while (a < nh[i] || b < nl[i]) { if (b >= nl[i] || a < nh[i] && H[a] <= L[b]) add(1, H[a++]); else add(0, L[b++]); } out[i] = snap; }
  return out;
}
// 諧波型態：X 低、A 高、B 低、C 高，今天跌到 D 點。比例用 Scott Carney 書上的定義，留一點誤差。[名稱, B 回檔 XA 的比例, D 回檔 XA 的比例]
export const HARMONIC = [['加特利', [0.568, 0.668], [0.746, 0.826]], ['蝙蝠', [0.352, 0.53], [0.846, 0.926]], ['蝴蝶', [0.736, 0.836], [1.2, 1.34]], ['螃蟹', [0.352, 0.648], [1.55, 1.7]]];
export function harmonic(x, i) {
  const z = x.zz[i]; if (!z || z.length < 4 || !z[3][0]) return null; const [X, A, B, C] = z.map(e => e[2]), r = A - X; if (!(r > 3 * x.atr[i]) || !(B > X && C <= A && C > B)) return null;
  const ab = (A - B) / r, bc = (C - B) / (A - B), D = lo(x.l, z[3][1], i), d = (A - D) / r; if (bc < 0.382 || bc > 0.886 || x.l[i] > D) return null;
  const f = HARMONIC.find(([, p, q]) => ab >= p[0] && ab <= p[1] && d >= q[0] && d <= q[1]); return f ? { name: f[0], A, D, z } : null;
}
// 一段漲勢：從最近的波段低點到之後的最高點。漲不到 10% 或不到 4 倍平常震幅的不算
function leg(x, i) { const a = botAt(x, i); if (a == null || i - a > 120) return null; const L = x.l[a], H = hi(x.h, a, i), R = H - L; if (!(R >= 4 * x.atr[i]) || H / L < 1.1) return null; let b = a; for (let k = a; k <= i; k++) if (x.h[k] === H) b = k; return i - b < 2 ? null : { L, H, R, b }; }
// MACD 底背離：近 15 天的低點比前一個波段低點更低，DIF 卻比較高，而且兩次都在零軸下
function diverge(x, i, up) { const p = up ? x.l : x.h, S = up ? x.sw.L : x.sw.H, s = up ? 1 : -1, dif = x.macd.dif; let j = Math.max(0, i - 14); for (let k = j; k <= i; k++) if ((p[k] - p[j]) * s <= 0) j = k; let q = (up ? x.sw.nl : x.sw.nh)[i] - 1; while (q >= 0 && S[q] > j - 5) q--; if (q < 0) return false; const m = S[q]; return j - m <= 60 && (p[j] - p[m]) * s < 0 && (dif[j] - dif[m]) * s > 0 && dif[m] * s < 0; }
const red = (x, i) => x.c[i] > x.o[i], black = (x, i) => x.c[i] < x.o[i], inside = (x, i) => x.h[i - 1] < x.h[i - 2] && x.l[i - 1] > x.l[i - 2], never = () => false, vol3 = (x, i) => (x.v[i] + x.v[i - 1] + x.v[i - 2]) / 3;
const over = (a, b, i) => a[i - 1] != null && b[i - 1] != null && a[i - 1] <= b[i - 1] && a[i] > b[i];
const lined = (x, i) => x.m60[i] != null && x.c[i] > x.m5[i] && x.m5[i] > x.m20[i] && x.m20[i] > x.m60[i];

// in／out：第 i 天收盤後看得到的訊號，隔天開盤才成交。plan：買進時就定好的 [目標價, 看錯的價位]，收盤到了就隔天開盤賣
// web：網路筆記和影片裡常見的方法，規則是照最常見的講法寫成可以檢查的條件。fx：原本多用在外匯、加密貨幣短線圖的
export const RULES = [
  { id: 'brk60', name: '帶量突破季高', type: '順勢', one: '股價站上近三個月的最高點，而且成交量明顯放大。', buy: '收盤價高於前 60 天的最高價，當天成交量是前 20 天平均的 1.5 倍以上。', sell: '收盤跌破季線（60 日平均價）。',
    why: '近三個月買的人全部賺錢，上面沒有急著解套的賣壓；量放大，代表有人願意用更高的價格買。', see: ['看近三個月有沒有一條明顯的「天花板」', '收盤站上天花板，那天的量柱也比前面高一截', '買進後只看季線：沒跌破就抱著，跌破就賣'],
    trap: '大部分的突破都會失敗，要靠少數幾次大漲補回來。賺一點就跑、或連輸幾次就放棄，剩下的就只有賠錢的那些。', ma: [20, 60], sub: 'vol', in: (x, i) => x.c[i] > x.hh60[i - 1] && x.va[i - 1] > 0 && x.v[i] >= 1.5 * x.va[i - 1], out: (x, i) => x.c[i] < x.m60[i] },
  { id: 'brk55', name: '海龜突破', type: '順勢', one: '創 55 天新高就買，跌破 20 天新低就賣。1980 年代「海龜交易員」用的方法。', buy: '收盤價高於前 55 天的最高價。', sell: '收盤價低於前 20 天的最低價。',
    why: '不預測，只跟著走：真正的大波段一定會經過「創新高」這一關，所以不會錯過。', see: ['找出近 55 天的最高點，畫一條水平線', '收盤站上那條線的隔天買', '之後看近 20 天的最低點，收盤跌破才賣'],
    trap: '盤整的時候會一直買在高點、賣在低點。規則很簡單，難的是連輸好幾次以後還照做。', ma: [20, 60], sub: 'vol', in: (x, i) => x.c[i] > x.hh55[i - 1], out: (x, i) => x.c[i] < x.ll20[i - 1] },
  { id: 'pull20', name: '多頭回檔到月線', type: '回檔', one: '趨勢向上的股票拉回月線附近，又站穩的那天買，不追高。', buy: '季線往上、月線在季線之上；當天最低價碰到月線附近（1% 以內），收盤站在月線上，而且收紅。', sell: '收盤跌破季線（60 日平均價）。',
    why: '買在平均成本附近，錯了離停損近，賠得比較少；趨勢還在，對了可以抱比較久。', see: ['先確定季線往上，月線在季線上面', '等股價跌回月線附近，不要在半空中買', '那天收紅、收在月線上，隔天再買'],
    trap: '季線走平或往下時不要用，那不是回檔，是在轉弱。', ma: [20, 60], sub: 'vol', in: (x, i) => x.m60[i] > x.m60[i - 10] && x.m20[i] > x.m60[i] && x.l[i] <= x.m20[i] * 1.01 && x.c[i] > x.m20[i] && x.c[i] > x.o[i], out: (x, i) => x.c[i] < x.m60[i] },
  { id: 'bull', name: '均線多頭排列', type: '順勢', one: '股價、5 日線、月線、季線由上往下排好的第一天買。', buy: '收盤價 > 5 日線 > 月線 > 季線，而且是剛排好的第一天。', sell: '收盤跌破月線（20 日平均價）。',
    why: '短、中期買的人都賺錢，方向一致。', see: ['把 5 日、20 日、60 日均線打開', '三條線由上往下排好，股價在最上面', '跌破月線就賣'],
    trap: '等到全部排好，通常已經漲了一段。盤整時會排好又散掉，來回被洗。', ma: [5, 20, 60], sub: 'vol', in: (x, i) => lined(x, i) && !lined(x, i - 1), out: (x, i) => x.c[i] < x.m20[i] },
  { id: 'ma20', name: '站上月線', type: '順勢', one: '股價從月線下面站回上面，而且月線往上。最多人教的入門方法。', buy: '收盤從月線（20 日平均價）下方站到上方，而且月線比 5 天前高。', sell: '收盤跌破月線。',
    why: '月線是近一個月大家的平均成本，站上去代表多數人由賠轉賺。', see: ['打開 20 日均線', '收盤站上去、線也往上，隔天買', '收盤跌破就賣，不要等'],
    trap: '假突破非常多，常常剛買就跌破。手續費和稅會吃掉大部分的獲利。', ma: [20], sub: 'vol', in: (x, i) => x.c[i] > x.m20[i] && x.c[i - 1] <= x.m20[i - 1] && x.m20[i] > x.m20[i - 5], out: (x, i) => x.c[i] < x.m20[i] },
  { id: 'gc60', name: '月線穿過季線（黃金交叉）', type: '順勢', one: '20 日線由下往上穿過 60 日線時買，穿回去就賣。', buy: '月線從季線下方穿到上方。', sell: '月線跌回季線下方（死亡交叉）。',
    why: '中期的平均成本開始往上，用來抓大波段。', see: ['打開 20 日和 60 日均線', '月線往上穿過季線，隔天買', '月線往下穿回去，隔天賣'],
    trap: '反應很慢：交叉時常常已經漲了一大段，賣出時也已經跌了一大段。', ma: [20, 60], sub: 'macd', in: (x, i) => over(x.m20, x.m60, i), out: (x, i) => x.m20[i] < x.m60[i] },
  { id: 'gc20', name: '5 日線穿過月線', type: '順勢', one: '短線版的黃金交叉，很多看盤軟體都會標出來。', buy: '5 日線從月線下方穿到上方。', sell: '5 日線跌回月線下方。',
    why: '一週的平均成本高過一個月的，代表最近有人在追。', see: ['打開 5 日和 20 日均線', '5 日線往上穿過月線，隔天買', '穿回去就賣'],
    trap: '盤整時一個月會交叉好幾次，買賣太頻繁，成本很可觀。', ma: [5, 20], sub: 'vol', in: (x, i) => over(x.m5, x.m20, i), out: (x, i) => x.m5[i] < x.m20[i] },
  { id: 'y240', name: '站上年線', type: '順勢', one: '股價站上 240 日線時買，跌破就賣。常被當成多頭和空頭的分界。', buy: '收盤從年線（240 日平均價）下方站到上方。', sell: '收盤跌破年線。',
    why: '年線是近一年大家的平均成本。用在大盤或 ETF 上，可以避開最長的下跌段。', see: ['打開 240 日均線', '收盤站上去就買', '收盤跌破就賣'],
    trap: '個股在年線附近來回的次數很多，大部分都是小賠出場。', ma: [240], sub: 'vol', in: (x, i) => over(x.c, x.m240, i), out: (x, i) => x.c[i] < x.m240[i] },
  { id: 'macd', name: 'MACD 柱翻紅', type: '指標', one: 'MACD 柱狀體由負轉正時買，轉負就賣。', buy: 'MACD(12, 26, 9) 柱狀體由負轉正。', sell: '柱狀體轉負。',
    why: '短期的上漲速度開始超過中期，動能轉強。', see: ['副圖換成 MACD', '柱狀體從 0 以下翻到 0 以上，隔天買', '翻回 0 以下，隔天賣'],
    trap: '它只告訴你「正在變快」，不代表會漲很久。單獨使用沒有比較準，拿來確認趨勢就好。', ma: [20, 60], sub: 'macd', in: (x, i) => x.macd.hist[i - 1] != null && x.macd.hist[i - 1] <= 0 && x.macd.hist[i] > 0, out: (x, i) => x.macd.hist[i] < 0 },
  { id: 'kd', name: 'KD 低檔黃金交叉', type: '指標', one: 'KD 在 20 以下交叉向上時買，80 以上交叉向下時賣。最有名的入門指標。', buy: 'K 值在 20 以下時，由下往上穿過 D 值。', sell: 'K 值在 80 以上時，由上往下穿過 D 值。',
    why: '想買在跌深、賣在漲多。', see: ['副圖換成 KD', 'K 線（藍）在 20 以下穿過 D 線（橘），隔天買', '在 80 以上往下穿過，隔天賣'],
    trap: 'KD 在低檔，往往是因為股票正在下跌。下跌的股票可以一直「超賣」，交叉好幾次還在跌。', ma: [20, 60], sub: 'kd', in: (x, i) => x.kd.k[i - 1] < 20 && over(x.kd.k, x.kd.d, i), out: (x, i) => x.kd.k[i - 1] > 80 && over(x.kd.d, x.kd.k, i) },
  { id: 'rsi', name: 'RSI 超賣反彈', type: '反彈', one: 'RSI 跌到 30 以下，再站回 30 時買，漲回月線就賣。', buy: 'RSI(14) 從 30 以下回到 30 以上。', sell: '收盤回到月線之上。',
    why: '跌太急的股票常常會反彈一小段。', see: ['副圖換成 RSI', '跌破 30 以後又站回來，隔天買', '收盤碰到月線就賣，不貪心'],
    trap: '贏的次數很多，但每次只賺一點，偶爾一次大跌就全部吐回去。看起來很穩，其實不是。', ma: [20, 60], sub: 'rsi', in: (x, i) => x.r14[i - 1] < 30 && x.r14[i] >= 30, out: (x, i) => x.c[i] >= x.m20[i] },
  { id: 'bb', name: '布林下緣反彈', type: '反彈', one: '股價跌出布林通道下緣，又站回來時買，漲回中線就賣。', buy: '前一天收盤在布林通道(20, 2) 下緣之外，今天收盤站回通道內。', sell: '收盤回到中線（月線）之上。',
    why: '股價大部分時間在通道裡，跑出去以後常會回來。', see: ['在「指標」打開布林通道', '收盤跌出下緣，隔天又站回來', '漲回中線就賣'],
    trap: '真正的大跌，就是一路沿著下緣往下走。勝率高，但賠的時候特別大。', ma: [20], sub: 'vol', boll: true, in: (x, i) => x.c[i - 1] < x.bb.dn[i - 1] && x.c[i] >= x.bb.dn[i], out: (x, i) => x.c[i] >= x.bb.mid[i] },
  { id: 'rsi2', name: '多頭急跌撿便宜', type: '反彈', one: '年線之上的股票突然急跌兩三天時買，一反彈就賣。', buy: '收盤在年線之上，而且 2 日 RSI 低於 10（連跌兩三天的意思）。', sell: '收盤站回 5 日線。',
    why: '長期趨勢向上的股票，短線急跌常常是過度反應。', see: ['先確定股價在年線之上', '連跌兩三天、跌得又急，隔天買', '漲回 5 日線就賣，通常只抱幾天'],
    trap: '一次只賺一點點，扣掉手續費和稅幾乎不剩。遇到壞消息連續跌停，一次可以賠掉十幾次的獲利。', ma: [5, 240], sub: 'vol', in: (x, i) => x.c[i] > x.m240[i] && x.r2[i] < 10, out: (x, i) => x.c[i] > x.m5[i] },
  { id: 'dry', web: 1, name: '縮量回檔再轉強', type: '回檔', one: '多頭的股票拉回幾天、量也縮小，等它重新轉強的那天才買。', buy: '季線往上、收盤在季線上；前三天的平均量不到 20 日均量的七成，而且離 20 天高點拉回 3% 以上；今天收紅、收盤高過昨天最高價、量也比昨天大。', sell: '收盤跌破季線（60 日平均價）。',
    why: '拉回時量縮，代表急著賣的人不多。等重新有人追價才進場，比猜低點安全。', see: ['先確定季線往上，股價在季線上面', '拉回那幾天，量柱越來越矮', '等一根紅 K 收過昨天最高價、量也放大，隔天再買'],
    trap: '量縮也可能只是沒有人要買。沒等到轉強那一天就先接，很容易一路接到跌破季線。', ma: [20, 60], sub: 'vol', in: (x, i) => x.m60[i] > x.m60[i - 10] && x.c[i] > x.m60[i] && vol3(x, i - 1) < 0.7 * x.va[i - 1] && x.c[i - 1] < x.hh20[i - 1] * 0.97 && red(x, i) && x.c[i] > x.h[i - 1] && x.v[i] > x.v[i - 1], out: (x, i) => x.c[i] < x.m60[i] },
  { id: 'bos', web: 1, fx: 1, name: '結構突破（BOS）', type: '順勢', one: '高點和低點都一個比一個高的股票，收盤再越過前一個波段高點就買。', buy: '最近兩個波段的高點、低點都墊高，今天收盤第一次高過前一個波段高點。', sell: '收盤跌破前一個波段低點。',
    why: '高低點都墊高，就是上升趨勢的定義；再越過前高，代表趨勢還在走。', see: ['在圖上標出最近兩個高點和兩個低點', '兩個都是後面的比較高，才算上升結構', '收盤越過前一個高點，隔天買；跌破前一個低點就賣'],
    trap: '前一個低點常常離得很遠，看錯一次賠得比較多。波段高低點要等後面五根 K 線走完才能確認，當下看到的不一定算數。', ma: [20, 60], sub: 'vol', in: (x, i) => structure(x, i) > 0 && x.c[i] > top(x, i) && x.c[i - 1] <= top(x, i), out: (x, i) => x.c[i] < bot(x, i) },
  { id: 'choch', web: 1, fx: 1, name: '結構轉換（CHoCH）', type: '反轉', one: '高低點一路往下的股票，第一次收過前一個波段高點時買，想抓反轉的起點。', buy: '最近兩個波段的高點、低點都下移，今天收盤第一次高過前一個波段高點。', sell: '收盤跌破前一個波段低點。',
    why: '「一直創新低」的節奏被打斷，代表賣的人可能沒力了。', see: ['在圖上標出最近兩個高點和兩個低點', '兩個都是後面的比較低，才算下降結構', '收盤第一次越過前一個高點，隔天買'],
    trap: '跌深的股票常常突破一次、又再破底。只有一次突破，還不能說趨勢已經反轉。', ma: [20, 60], sub: 'vol', in: (x, i) => structure(x, i) < 0 && x.c[i] > top(x, i) && x.c[i - 1] <= top(x, i), out: (x, i) => x.c[i] < bot(x, i) },
  { id: 'inside', web: 1, name: '母子線突破', type: '型態', one: '昨天的 K 線整根縮在前天裡面，今天收盤突破前天的高點就買。', buy: '昨天的最高、最低價都在前天（母線）的範圍內，今天收盤高於前天的最高價。', sell: '收盤跌破月線，或跌破母線的最低價。',
    why: '波動縮小代表買賣雙方都在等，突破的那一邊常被當成接下來的方向。', see: ['找一根比較長的 K 線，隔天整根縮在它裡面', '收盤站上長 K 的最高價，隔天買', '跌破長 K 的最低價，或跌破月線就賣'],
    trap: '這種圖太常見，很多突破走沒幾天就回頭。盤整時會一直小賠出場。', ma: [20, 60], sub: 'vol', in: (x, i) => inside(x, i) && x.c[i] > x.h[i - 2], out: (x, i) => x.c[i] < x.m20[i], plan: (x, i) => [0, x.l[i - 2]] },
  { id: 'fvg', web: 1, fx: 1, name: '失衡缺口回補（FVG）', type: '回檔', one: '急漲時三根 K 線留下的缺口，等股價跌回缺口又收紅時買。', buy: '20 天內出現過向上的失衡缺口（第三根的最低價高於第一根的最高價，中間是長紅），股價第一次跌回缺口裡，收在缺口下緣之上而且收紅。', sell: '收盤漲回缺口之後的最高價（目標），或收盤跌破缺口下緣（看錯）。',
    why: '說法是漲得太快，很多買單沒成交，價格會回來補。', see: ['找一根長紅，前一根的最高價和後一根的最低價沒有重疊', '中間空出來的那一段就是缺口', '股價跌回缺口又收紅，隔天買'],
    trap: '缺口不一定會補。真正強的股票根本不回頭，會跌回來的，常常是已經轉弱的。', ma: [20, 60], sub: 'vol', in: (x, i) => { const g = x.fv[i - 1]; return g >= 0 && i - g >= 2 && i - g <= 20 && x.l[i] <= x.l[g] && x.c[i] >= x.h[g - 2] && red(x, i) && lo(x.l, g + 1, i - 1) > x.l[g]; }, out: never, plan: (x, i) => { const g = x.fv[i - 1]; return [hi(x.h, g - 1, i), x.h[g - 2]]; } },
  { id: 'fib', web: 1, name: '黃金分割回檔（0.5～0.618）', type: '回檔', one: '一段漲勢拉回一半到六成時買，費波那契最常見的用法。', buy: '從最近的波段低點漲 10% 以上，之後第一次拉回到漲幅的 50%～61.8%，而且收紅。', sell: '收盤漲到「拉回的低點加上前一段漲幅」（目標），或收盤跌破 78.6% 的位置（看錯）。',
    why: '很多人都看同一組比例，那裡可能有人會買。比例本身沒有神奇的力量。', see: ['用畫線工具，從這一段的最低點拉到最高點', '看股價有沒有拉回到 50%～61.8% 之間', '在那裡收紅，隔天買；跌破 78.6% 就賣'],
    trap: '起點和終點換一個位置，算出來的價位就全部不一樣。事後看很準，當下很難選對。', ma: [20, 60], sub: 'vol', in: (x, i) => { const g = red(x, i) && leg(x, i); return !!g && x.l[i] <= g.H - 0.5 * g.R && x.c[i] >= g.H - 0.618 * g.R && lo(x.l, g.b, i - 1) > g.H - 0.5 * g.R; }, out: never, plan: (x, i) => { const g = leg(x, i); return [x.l[i] + g.R, g.H - 0.786 * g.R]; } },
  { id: 'macdv', web: 1, name: 'MACD 底背離', type: '指標', one: '股價又創波段新低、MACD 卻沒有跟著更低，等柱狀體翻正時買。', buy: '近 15 天的低點比前一個波段低點更低，DIF 卻比較高（兩次都在零軸下），然後 MACD 柱狀體由負轉正。', sell: 'MACD 柱狀體轉負。',
    why: '股價還在跌，但是跌的速度變慢了。', see: ['副圖換成 MACD', '比較前後兩個低點：股價更低、DIF 更高', '等柱狀體翻到 0 以上，隔天再買'],
    trap: '下跌的股票可以連續背離好幾次還在跌。背離只代表變慢，不代表轉彎。', ma: [20, 60], sub: 'macd', in: (x, i) => x.macd.hist[i - 1] != null && x.macd.hist[i - 1] <= 0 && x.macd.hist[i] > 0 && diverge(x, i, true), out: (x, i) => x.macd.hist[i] < 0 },
  { id: 'sweep', web: 1, fx: 1, name: '假跌破（掃停損）', type: '反彈', one: '盤中跌破前 20 天低點又拉回來收紅時買。網路上叫「流動性掃蕩」或「獵殺停損」。', buy: '當天最低價跌破前 20 天的最低價，收盤又站回它上面，而且收紅。', sell: '收盤漲到前 20 天的最高價（目標），或收盤跌破訊號那天的最低價（看錯）。',
    why: '說法是大戶故意跌破支撐，讓散戶停損，撿完便宜再往上拉。這只是猜測，K 線看不出是誰在買賣。', see: ['畫出前 20 天的最低點', '盤中跌破它，收盤又收回來，而且是紅 K', '隔天買，再跌破那天的低點就賣'],
    trap: '會破底的股票多半正在走弱。今天收回來，過幾天又再破一次的非常多。', ma: [20, 60], sub: 'vol', in: (x, i) => x.l[i] < x.ll20[i - 1] && x.c[i] > x.ll20[i - 1] && red(x, i), out: never, plan: (x, i) => [x.hh20[i - 1], x.l[i]] },
  { id: 'ob', web: 1, fx: 1, name: '訂單塊回測（OB）', type: '回檔', one: '突破之前最後一根黑 K 的範圍叫「訂單塊」，股價跌回這裡又收紅時買。', buy: '收盤突破前一個波段高點後 40 天內，股價第一次跌回「突破前最後一根黑 K」的高低範圍，收在它的低點之上而且收紅。', sell: '收盤漲回突破後的最高價（目標），或收盤跌破那根黑 K 的低點（看錯）。',
    why: '說法是大戶在那裡還有沒買完的單。這沒辦法從 K 線證明；台股每天公布三大法人買賣超，不需要用猜的。', see: ['找到股價突破前高的那一天', '往回找最後一根黑 K，把它的高低點框起來', '股價跌回框裡又收紅，隔天買'],
    trap: '突破以後又跌回原點，代表這次突破大多已經失敗了。', ma: [20, 60], sub: 'vol', in: (x, i) => { const j = x.ob.k[i - 1], g = x.ob.at[i - 1]; return j >= 0 && i - g >= 2 && i - g <= 40 && x.l[i] <= x.h[j] && x.c[i] >= x.l[j] && red(x, i) && lo(x.l, g, i - 1) > x.h[j]; }, out: never, plan: (x, i) => [hi(x.h, x.ob.at[i - 1], i), x.l[x.ob.k[i - 1]]] },
  { id: 'harm', web: 1, fx: 1, name: '諧波型態（XABCD）', type: '型態', one: '用四段漲跌的比例找轉折點：加特利、蝙蝠、蝴蝶、螃蟹。跌到算出來的 D 點又收紅就買。', buy: '波段高低點連成 X、A、B、C，今天跌到符合比例的 D 點，是 C 點以後的最低價，而且收紅。', sell: '收盤漲回 A 到 D 這一段的 61.8%（目標），或收盤跌破 D 點（看錯）。',
    why: '說法是漲跌的比例會重複出現。常看到的「高勝率」沒有附上可以檢查的紀錄。', see: ['連出 X、A、B、C 四個轉折點', '量出 B 和 D 各回檔了多少，對照型態的標準比例', '跌到 D 點又收紅，隔天買'],
    trap: '轉折點要選哪幾個，每個人不一樣，很容易為了湊比例去挪。越跌越多時，也會剛好「符合」另一種型態。', ma: [20, 60], sub: 'vol', in: (x, i) => red(x, i) && !!harmonic(x, i), out: never, plan: (x, i) => { const z = harmonic(x, i); return [z.D + 0.618 * (z.A - z.D), z.D]; } },
];
export const RULE = Object.fromEntries(RULES.map(r => [r.id, r]));

// 停損：app＝本站規則（2.5 倍平均震幅，最近 4%、最遠 12%，和個股頁的停損價相同），數字＝固定比例，0＝不設
export const stopAt = (c, atr, how = 'app') => how === 'app' ? clamp(c - 2.5 * (atr || 0), c * 0.88, c * 0.96) / c : how ? 1 - how : 0;
// 跌停鎖死：整天只有一個價、而且跌停，想賣也賣不掉
const locked = (x, j, cap) => cap > 0 && j > 0 && x.h[j] === x.l[j] && x.c[j] <= x.c[j - 1] * (1 - cap);

// 停牌或沒人成交：沒有量、整天只有一個價（沿用前一天的）。那天買不到也賣不掉。整檔都沒有量的（指數）不看這一項
export const shut = (x, j) => x.vol && !(x.v[j] > 0) && x.h[j] === x.l[j];

// 照規則逐筆試算。收盤出現訊號，隔天開盤成交；買進後盤中碰到停損價先出場（跳空開低就用開盤價）
// 漲停開出或隔天停牌，買不到就放棄；跌停鎖死或停牌，賣不掉就等到能賣的那天。cap：漲跌幅限制（美股給 0）。late：改成收盤跌破停損才算，隔天開盤賣（拿來比較用）
export function trades(x, r, { from = START, stop = 'app', cap = 0.095, buy = BUY, sell = SELL, ok = null, late = false } = {}) {
  const out = [], net = (a, b) => b * (1 - sell) / (a * (1 + buy)) - 1; let t = null;
  const done = (j, p, why) => { out.push({ ...t, x: j, p1: p, r: net(t.p0, p), why }); t = null; };
  for (let i = Math.max(from, START); i < x.n; i++) {
    if (t) {
      if (!late && t.stop && x.l[i] <= t.stop && !locked(x, i, cap) && !shut(x, i)) { done(i, Math.min(x.o[i], t.stop), '停損'); continue; }
      const cut = late && t.stop && x.c[i] <= t.stop, hit = t.goal && x.c[i] >= t.goal || t.bad && x.c[i] < t.bad; if (!cut && !hit && !r.out(x, i)) continue; let j = i + 1; while (j < x.n && (locked(x, j, cap) || shut(x, j))) j++;
      if (j >= x.n) { t.leave = true; break; } done(j, x.o[j], cut || j > i + 1 && t.stop && x.o[j] <= t.stop ? '停損' : '賣出訊號'); /* 等到能賣的時候已經跌破停損，就算停損，才不會低估停損會賠多少 */ i = j - 1; continue;
    }
    if (!r.in(x, i) || ok && !ok(i)) continue; const j = i + 1;
    if (j >= x.n) { out.push({ sig: i, wait: true, k: stopAt(x.c[i], x.atr[i], stop) }); break; } // 今天才出現的訊號，還沒成交
    if (shut(x, j) || cap > 0 && x.o[j] >= x.c[i] * (1 + cap)) continue; const k = stopAt(x.c[i], x.atr[i], stop), [goal = 0, bad = 0] = r.plan?.(x, i) || []; t = { sig: i, i: j, p0: x.o[j], stop: k ? x.o[j] * k : 0, ...(goal && { goal }), ...(bad && { bad }) };
  }
  if (t) out.push({ ...t, x: x.n - 1, p1: x.c[x.n - 1], r: net(t.p0, x.c[x.n - 1]), why: '還抱著', open: true }); return out;
}
// 這檔現在的狀態：buy 今天出現買進訊號、sell 今天出現賣出訊號、hold 照規則還抱著、none 空手
export function stateOf(list, x) { const t = list.at(-1); return !t ? { k: 'none' } : t.wait ? { k: 'buy', d: x.d[t.sig], stop: t.k } : t.open ? { k: t.leave ? 'sell' : 'hold', d: x.d[t.i], r: t.r } : { k: 'none', d: x.d[t.x], r: t.r }; }

// 明天收盤到哪個價位，這個規則就會出現訊號。假設明天的成交量和最近平均一樣、開在今天收盤價，一格一格試出來，不是預測。
// 只算「看收盤價」的規則；要看整根 K 棒形狀的回 null。side：'sell' 抱著時看賣出、'buy' 空手時看買進。回傳 { p, up: 往上碰到還是往下碰到 }；明天一天之內碰不到回 null
const BY_CLOSE = new Set(['bull', 'ma20', 'gc60', 'gc20', 'y240', 'macd', 'rsi', 'rsi2', 'bb']);
export function edge(bars, r, side, cap = 0.1) {
  if (bars.length < START + 5 || side === 'buy' && !BY_CLOSE.has(r.id) || side === 'sell' && r.out === never) return null;
  const B = bars.slice(-520), last = B.at(-1), c = last[4], vol = mean(B.slice(-20).map(b => b[5] || 0)), room = cap || 0.15, f = side === 'buy' ? r.in : r.out;
  const on = p => { const x = prep([...B, ['9999-12-31', c, Math.max(c, p), Math.min(c, p), p, vol]]); return !!f(x, x.n - 1); };
  if (on(c)) return { p: c, now: true }; const STEP = 12;
  for (let k = 1; k <= STEP; k++) for (const s of side === 'sell' && r.type !== '反彈' ? [-1, 1] : [1, -1]) {
    let a = c * (1 + s * room * (k - 1) / STEP), b = c * (1 + s * room * k / STEP); if (!on(b)) continue;
    for (let i = 0; i < 9; i++) { const m = (a + b) / 2; if (on(m)) b = m; else a = m; } return { p: b, up: s > 0 };
  }
  return null;
}
// 這檔照規則從頭做到現在：做幾次、贏幾次、連續做下來的報酬（賺賠都滾進去），和同一天起一直抱著比
export function recap(list, x, { from = START, buy = BUY, sell = SELL } = {}) { const t = list.filter(t => !t.wait), k = t.filter(t => !t.open), i = Math.max(from, START) + 1; return { n: k.length, win: k.filter(t => t.r > 0).length, sum: t.reduce((s, t) => s * (1 + t.r), 1) - 1, hold: i < x.n ? x.c[x.n - 1] * (1 - sell) / (x.o[i] * (1 + buy)) - 1 : null, from: x.d[i] ?? null }; }

// 一批報酬率（小數）→ 勝率、平均賺賠、最慘的 5% 等
export function tally(rs) {
  if (!rs.length) return { n: 0 }; const s = [...rs].sort((a, b) => a - b), w = s.filter(r => r > 0), l = s.filter(r => r <= 0);
  return { n: s.length, win: w.length / s.length, avg: mean(s), up: mean(w), dn: mean(l), med: s[s.length >> 1], p5: s[Math.floor(s.length * 0.05)], worst: s[0], best: s.at(-1) };
}
// 做 k 次，通常最多會連輸幾次（勝率 p）
export const losing = (p, k = 50) => p >= 1 ? 0 : p <= 0 ? k : Math.max(1, Math.round(Math.log(k * p) / -Math.log(1 - p)));
// 評價：edge 是每筆比「同一天隨便買一檔、抱一樣久」多賺多少，t 是以月為單位的可信度，h1／h2 是前後兩半各自的結果
// 要差得夠多（好的至少 0.2 個百分點、差的至少 0.3）、又不像運氣（t 超過 2），而且好的要前後兩半都比較好，才給評價
export const GRADES = { good: ['略有優勢', 'good'], small: ['優勢很小', 'warning'], none: ['看不出差別', 'mute'], bad: ['比隨便買差', 'serious'] };
export const grade = ({ edge, t, h1, h2, n }) => !(n >= 100) || !Number.isFinite(t) ? 'none' : t <= -2 && edge <= -0.003 ? 'bad' : t >= 2 && edge >= 0.002 && h1 > 0 && h2 > 0 ? (edge >= 0.0075 ? 'good' : 'small') : 'none';

// ── K 線型態 ──
// side：教科書說會漲（1）還是會跌（−1）。draw：示意圖，每根 [開, 高, 低, 收]，0～10 的相對位置
const shape = (x, i) => ({ b: Math.abs(x.c[i] - x.o[i]), up: x.h[i] - Math.max(x.c[i], x.o[i]), lo: Math.min(x.c[i], x.o[i]) - x.l[i], r: x.h[i] - x.l[i], a: x.atr[i - 1] });
const long = (x, i, k, a) => Math.abs(x.c[i] - x.o[i]) > k * a;
export const PATTERNS = [
  { id: 'engU', name: '多頭吞噬', tag: '吞噬', side: 1, book: '下跌中，今天的紅 K 把昨天的黑 K 整根包住，代表買方反攻，準備止跌。', draw: [[7, 7.5, 4.5, 5], [4.6, 8.4, 4.2, 8]], at: (x, i) => { const s = shape(x, i); return black(x, i - 1) && red(x, i) && x.o[i] <= x.c[i - 1] && x.c[i] >= x.o[i - 1] && s.b > 0.4 * s.a && x.c[i - 1] < x.m20[i - 1]; } },
  { id: 'hammer', name: '錘子線', tag: '錘子', side: 1, book: '跌到近期低點，留下長長的下影線，代表低檔有人接。', draw: [[8, 8.3, 6.6, 7], [6.8, 7, 4.8, 5.2], [5, 5.4, 1.5, 5.3]], at: (x, i) => { const s = shape(x, i); return s.lo >= 2 * s.b && s.up <= 0.3 * s.b + 0.1 * s.r && s.r > 0.8 * s.a && x.l[i] <= x.ll20[i - 1] * 1.01; } },
  { id: 'morn', name: '早晨之星', tag: '晨星', side: 1, book: '長黑之後出現一根小 K，隔天長紅收復一半以上，常被當成底部。', draw: [[8.5, 8.8, 4.6, 5], [4.4, 4.9, 3.6, 4.1], [4.6, 8, 4.4, 7.7]], at: (x, i) => { const a = x.atr[i - 1]; return black(x, i - 2) && long(x, i - 2, 0.6, a) && !long(x, i - 1, 0.3, a) && red(x, i) && x.c[i] > (x.o[i - 2] + x.c[i - 2]) / 2 && Math.max(x.o[i - 1], x.c[i - 1]) <= x.c[i - 2] + 0.2 * a && x.c[i - 2] < x.m20[i - 2]; } },
  { id: 'harU', name: '多頭孕線', tag: '孕線', side: 1, book: '長黑之後，隔天的小紅 K 縮在黑 K 裡面，代表賣壓變小。', draw: [[8.5, 8.9, 3, 3.4], [4.8, 6.4, 4.5, 6]], at: (x, i) => black(x, i - 1) && long(x, i - 1, 1, x.atr[i - 1]) && red(x, i) && x.c[i] < x.o[i - 1] && x.o[i] > x.c[i - 1] && x.c[i - 1] < x.m20[i - 1] },
  { id: 'three', name: '紅三兵', tag: '三兵', side: 1, book: '連三根實體紅 K，一根比一根高，代表買方很穩。', draw: [[2, 4.4, 1.7, 4], [3.4, 6.4, 3.1, 6], [5.4, 8.4, 5.1, 8]], at: (x, i) => { const a = x.atr[i - 1]; return [0, 1, 2].every(k => red(x, i - k) && long(x, i - k, 0.3, a)) && x.c[i] > x.c[i - 1] && x.c[i - 1] > x.c[i - 2] && x.o[i] < x.c[i - 1] && x.o[i] > x.o[i - 1] && x.o[i - 1] < x.c[i - 2] && x.o[i - 1] > x.o[i - 2]; } },
  { id: 'gapU', name: '帶量跳空向上', tag: '跳空↑', side: 1, book: '今天最低價比昨天最高價還高，中間留下缺口，量也放大，代表買氣很急。', draw: [[2, 3.6, 1.8, 3.2], [3, 4.4, 2.6, 4], [5.8, 8.4, 5.4, 8]], at: (x, i) => x.l[i] > x.h[i - 1] + 0.2 * x.atr[i - 1] && x.c[i] > x.o[i] * 0.995 && x.v[i] > 1.5 * x.va[i - 1] },
  { id: 'longR', name: '帶量長紅突破', tag: '長紅', side: 1, book: '一根又長又有量的紅 K，收盤創 20 天新高，代表攻擊開始。', draw: [[3, 4, 2.6, 3.6], [3.6, 4.2, 3, 3.3], [3.5, 9, 3.3, 8.7]], at: (x, i) => x.c[i] - x.o[i] > 1.2 * x.atr[i - 1] && x.c[i] > x.hh20[i - 1] && x.v[i] > 1.5 * x.va[i - 1] },
  { id: 'engD', name: '空頭吞噬', tag: '吞噬', side: -1, book: '上漲中，今天的黑 K 把昨天的紅 K 整根包住，代表賣方反撲，要小心反轉。', draw: [[4, 7, 3.6, 6.6], [7, 7.4, 2.8, 3.2]], at: (x, i) => { const s = shape(x, i); return red(x, i - 1) && black(x, i) && x.o[i] >= x.c[i - 1] && x.c[i] <= x.o[i - 1] && s.b > 0.4 * s.a && x.c[i - 1] > x.m20[i - 1]; } },
  { id: 'star', name: '流星線', tag: '流星', side: -1, book: '漲到近期高點，留下長長的上影線，代表高檔有人大賣。', draw: [[2, 4.2, 1.8, 4], [4, 6.2, 3.8, 5.8], [5.6, 9.4, 5.2, 5.4]], at: (x, i) => { const s = shape(x, i); return s.up >= 2 * s.b && s.lo <= 0.3 * s.b + 0.1 * s.r && s.r > 0.8 * s.a && x.h[i] >= x.hh20[i - 1] * 0.99; } },
  { id: 'eve', name: '黃昏之星', tag: '夜星', side: -1, book: '長紅之後出現一根小 K，隔天長黑跌掉一半以上，常被當成頭部。', draw: [[2, 6, 1.7, 5.6], [6.2, 7, 5.8, 6.5], [5.8, 6, 2.2, 2.6]], at: (x, i) => { const a = x.atr[i - 1]; return red(x, i - 2) && long(x, i - 2, 0.6, a) && !long(x, i - 1, 0.3, a) && black(x, i) && x.c[i] < (x.o[i - 2] + x.c[i - 2]) / 2 && Math.min(x.o[i - 1], x.c[i - 1]) >= x.c[i - 2] - 0.2 * a && x.c[i - 2] > x.m20[i - 2]; } },
  { id: 'doji', name: '高檔十字線', tag: '十字', side: -1, book: '漲到近期最高，開盤和收盤幾乎一樣，代表多空拉鋸，可能要轉彎。', draw: [[3, 5, 2.8, 4.8], [5, 7.2, 4.8, 7], [7.6, 9.2, 6, 7.65]], at: (x, i) => { const s = shape(x, i); return s.b < 0.1 * s.r && s.r > 0.6 * s.a && x.h[i] >= x.hh60[i - 1] * 0.99; } },
  { id: 'bigB', name: '高檔爆量長黑', tag: '爆量黑', side: -1, book: '在高點附近收一根長黑，量是平常的兩倍以上，代表大戶可能在出貨。', draw: [[3, 5.2, 2.8, 5], [5, 7.8, 4.8, 7.6], [8, 8.4, 3.4, 3.8]], at: (x, i) => x.o[i] - x.c[i] > x.atr[i - 1] && x.v[i] > 2 * x.va[i - 1] && x.h[i] >= x.hh60[i - 1] * 0.97 },
  { id: 'crow', name: '黑三兵', tag: '黑三', side: -1, book: '連三根實體黑 K，一根比一根低，代表賣方很穩。', draw: [[8, 8.3, 5.6, 6], [6.6, 6.9, 3.6, 4], [4.6, 4.9, 1.6, 2]], at: (x, i) => { const a = x.atr[i - 1]; return [0, 1, 2].every(k => black(x, i - k) && long(x, i - k, 0.3, a)) && x.c[i] < x.c[i - 1] && x.c[i - 1] < x.c[i - 2] && x.o[i] > x.c[i - 1] && x.o[i] < x.o[i - 1] && x.o[i - 1] > x.c[i - 2] && x.o[i - 1] < x.o[i - 2]; } },
  { id: 'gapD', name: '帶量跳空向下', tag: '跳空↓', side: -1, book: '今天最高價比昨天最低價還低，留下往下的缺口，代表賣壓很急。', draw: [[8, 8.4, 6.8, 7.2], [7.2, 7.4, 6, 6.4], [4.4, 4.7, 1.8, 2.4]], at: (x, i) => x.h[i] < x.l[i - 1] - 0.2 * x.atr[i - 1] && x.v[i] > 1.2 * x.va[i - 1] },
  { id: 'longB', name: '帶量長黑跌破', tag: '長黑', side: -1, book: '一根又長又有量的黑 K，收盤創 20 天新低，代表支撐失守。', draw: [[6.4, 7, 5.6, 6], [6, 6.8, 5.5, 6.5], [6.3, 6.5, 1.2, 1.5]], at: (x, i) => x.o[i] - x.c[i] > 1.2 * x.atr[i - 1] && x.c[i] < x.ll20[i - 1] && x.v[i] > 1.2 * x.va[i - 1] },
];
export const PATTERN = Object.fromEntries(PATTERNS.map(p => [p.id, p]));

// ── 量價口訣 ──
// 書上和網路筆記常見的說法，寫成可以檢查的條件，和型態用同一套算法。side：照說法接下來會漲（1）還是會跌（−1）；turn：說的是「要反轉了」
const flat = (x, i) => { const s = shape(x, i); return s.b < 0.1 * s.r && s.r > 0.6 * s.a; }, jump = (x, i) => x.c[i] / x.c[i - 1] - 1, three = (x, i) => x.c[i] / x.c[i - 3] - 1, huge = (x, i) => x.v[i] > 3 * x.va[i - 1] && x.v[i] > x.vh120[i - 1];
export const SAYINGS = [
  { id: 'vUp', side: 1, name: '放量上漲，會續漲', say: '漲的那天量也放大，代表有人願意追價，後面還會漲。', def: '在季線之上，當天漲 2% 以上，量是 20 日均量的 1.5 倍以上。', at: (x, i) => jump(x, i) > 0.02 && x.v[i] > 1.5 * x.va[i - 1] && x.c[i] > x.m60[i] },
  { id: 'vPull', side: 1, name: '多頭縮量回檔，是洗盤', say: '上升趨勢裡下跌、量卻縮小，代表只是洗掉短線的人，不是真的要跌。', def: '季線往上、收盤在季線上，三天跌 3% 以上，三天的均量不到 20 日均量的七成。', at: (x, i) => three(x, i) < -0.03 && vol3(x, i) < 0.7 * x.va[i] && x.c[i] > x.m60[i] && x.m60[i] > x.m60[i - 10] },
  { id: 'vDry', side: 1, turn: 1, name: '空頭縮量下跌，快止跌了', say: '跌到沒有量，代表想賣的都賣完了，準備反彈。', def: '季線往下、收盤在季線下，三天跌 3% 以上，三天的均量不到 20 日均量的七成。', at: (x, i) => three(x, i) < -0.03 && vol3(x, i) < 0.7 * x.va[i] && x.c[i] < x.m60[i] && x.m60[i] < x.m60[i - 10] },
  { id: 'vDown', side: -1, name: '放量下跌，會續跌', say: '跌的那天量放大，代表有人急著出場，後面還會跌。', def: '當天跌 2% 以上，量是 20 日均量的 1.5 倍以上。', at: (x, i) => jump(x, i) < -0.02 && x.v[i] > 1.5 * x.va[i - 1] },
  { id: 'vThin', side: -1, turn: 1, name: '價漲量縮，漲不久', say: '股價往上、量卻變少，代表沒有人跟，很快會跌回來。', def: '三天漲 3% 以上，三天的均量不到 20 日均量的七成。', at: (x, i) => three(x, i) > 0.03 && vol3(x, i) < 0.7 * x.va[i] },
  { id: 'hugeLo', side: 1, turn: 1, name: '低檔天量，是底部', say: '跌到低點突然爆出大量，代表有大戶在接，底部到了。', def: '創 60 天新低，量是 20 日均量的三倍以上，也是半年最大量。', at: (x, i) => huge(x, i) && x.l[i] <= x.ll60[i - 1] },
  { id: 'hugeHi', side: -1, turn: 1, name: '高檔天量，是頭部', say: '漲到高點爆出天量，代表大戶在出貨，天價不遠了。', def: '創 60 天新高，量是 20 日均量的三倍以上，也是半年最大量。', at: (x, i) => huge(x, i) && x.h[i] >= x.hh60[i - 1] },
  { id: 'dojiHi', side: -1, turn: 1, name: '高檔十字又放量，要反轉', say: '漲到高點，開盤和收盤一樣、量又放大，代表多空換手，要往下了。', def: '在 60 天高點附近，實體不到整根的一成，量是 20 日均量的 1.5 倍以上。', at: (x, i) => flat(x, i) && x.h[i] >= x.hh60[i - 1] * 0.99 && x.v[i] > 1.5 * x.va[i - 1] },
  { id: 'dojiLo', side: 1, turn: 1, name: '低檔十字又縮量，要反彈', say: '跌到低點出現十字、量又縮小，代表賣壓用完了。', def: '在 60 天低點附近，實體不到整根的一成，量不到 20 日均量的七成。', at: (x, i) => flat(x, i) && x.l[i] <= x.ll60[i - 1] * 1.01 && x.v[i] < 0.7 * x.va[i - 1] },
  { id: 'swLo', side: 1, turn: 1, name: '假跌破收回，會大漲', say: '跌破支撐又收回來，是大戶在騙停損單，接下來會往上。', def: '盤中跌破前 20 天低點，收盤站回去而且收紅。', at: (x, i) => x.l[i] < x.ll20[i - 1] && x.c[i] > x.ll20[i - 1] && red(x, i) },
  { id: 'swHi', side: -1, turn: 1, name: '假突破收黑，會大跌', say: '衝過前高又掉下來，是大戶在騙人追高，接下來會往下。', def: '盤中突破前 20 天高點，收盤掉回去而且收黑。', at: (x, i) => x.h[i] > x.hh20[i - 1] && x.c[i] < x.hh20[i - 1] && black(x, i) },
  { id: 'inUp', side: 1, name: '母子線往上突破，會續漲', say: '縮在裡面整理完，往哪邊突破就往哪邊走。', def: '昨天整根縮在前天裡，今天收盤高過前天最高價。', at: (x, i) => inside(x, i) && x.c[i] > x.h[i - 2] },
  { id: 'inDn', side: -1, name: '母子線往下跌破，會續跌', say: '縮在裡面整理完，往哪邊突破就往哪邊走。', def: '昨天整根縮在前天裡，今天收盤低過前天最低價。', at: (x, i) => inside(x, i) && x.c[i] < x.l[i - 2] },
  { id: 'dvUp', side: 1, turn: 1, name: 'MACD 底背離，要漲了', say: '股價創新低、MACD 沒有，代表跌勢快結束。', def: '近 15 天低點比前一個波段低，DIF 卻比較高，柱狀體剛翻正。', at: (x, i) => x.macd.hist[i - 1] <= 0 && x.macd.hist[i] > 0 && diverge(x, i, true) },
  { id: 'dvDn', side: -1, turn: 1, name: 'MACD 頂背離，要跌了', say: '股價創新高、MACD 沒有，代表漲勢快結束。', def: '近 15 天高點比前一個波段高，DIF 卻比較低，柱狀體剛翻負。', at: (x, i) => x.macd.hist[i - 1] >= 0 && x.macd.hist[i] < 0 && diverge(x, i, false) },
  { id: 'xabcd', side: 1, turn: 1, name: '諧波跌到 D 點，要反彈', say: '四段漲跌的比例都對上了，D 點就是買點。', def: '符合加特利、蝙蝠、蝴蝶或螃蟹的比例，今天是 C 點以後的最低價。', at: (x, i) => !!harmonic(x, i) },
  { id: 'brkLow', side: -1, name: '跌破前波低點，會轉弱', say: '高低點本來一路墊高，跌破前一個低點，代表趨勢可能結束了。', def: '最近的波段高點還在墊高，今天收盤第一次跌破前一個波段低點。', at: (x, i) => { const s = bot(x, i); return s != null && top(x, i) > top(x, i, 1) && x.c[i] < s && x.c[i - 1] >= s; } },
];
export const SAYING = Object.fromEntries(SAYINGS.map(p => [p.id, p]));
// 找出最近 k 根裡的型態，一天可能不只一種
export function spot(x, k = 120) { const out = []; for (let i = Math.max(61, x.n - k); i < x.n; i++) { if (!x.atr[i - 1]) continue; const l = PATTERNS.filter(p => p.at(x, i)); if (l.length) out.push([i, l]); } return out; }
// 型態準不準：照教科書方向，實際機率比平常高多少。t 以月為單位
export const patGrade = ({ side, gap, t, n }) => !(n >= 100) || !Number.isFinite(t) || Math.abs(t) < 2 ? 'none' : Math.sign(gap) === side ? 'good' : 'bad';
export const PAT_GRADES = { good: ['方向對，但差距小', 'warning'], none: ['沒有比較準', 'mute'], bad: ['和教科書相反', 'serious'] };
