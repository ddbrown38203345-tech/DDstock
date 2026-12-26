// 策略教室的核心：常見 K 線策略的買賣規則、K 線型態，以及「照規則逐筆試算」。
// 產生成績單的程式和瀏覽器裡的 K 線圖共用這一份，所以圖上的買賣點和統計一定一致。
// 參數用大家最常用的數字，沒有挑過去成績最好看的。判斷只用當天收盤以前的資料。
import { rsi, highest, boll, enrich, clamp, mean } from './indicators.js';

export const BUY = 0.001425, SELL = 0.004425; // 買進手續費；賣出手續費＋證交稅
// 不同標的的費用與漲跌幅限制。ETF 證交稅 0.1%；美股沒有漲跌停；指數和族群不能直接買，只看規則的效果，不扣費用
export const COST = { stock: {}, etf: { sell: 0.002425 }, us: { cap: 0, buy: 0.001, sell: 0.001 } }, costOf = kind => COST[kind] || { cap: 0, buy: 0, sell: 0 };
export const LIQ = 3e7; // 近 20 日平均一天成交 3,000 萬元以上才算進成績單，太小的股票買不到、也賣不掉
export const START = 245; // 前一年只用來算均線，不交易

// bars：還原權息後的日線。e：enrich(bars) 的結果，已經算過就傳進來。其餘指標用到才算
export function prep(bars, e = enrich(bars)) {
  const x = { n: bars.length, d: e.date, o: e.open, h: e.high, l: e.low, c: e.close, v: e.volume, m5: e.ma5, m20: e.ma20, m60: e.ma60, m240: e.ma240, va: e.vma20, kd: e.kd, macd: e.macd, r14: e.rsi, atr: e.atr, hh60: e.hh60, ll20: e.ll20 };
  const lazy = (k, f) => Object.defineProperty(x, k, { configurable: true, get() { const v = f(); Object.defineProperty(x, k, { value: v }); return v; } });
  lazy('hh55', () => highest(x.h, 55)); lazy('hh20', () => highest(x.h, 20)); lazy('r2', () => rsi(x.c, 2)); lazy('bb', () => boll(x.c)); return x;
}
const over = (a, b, i) => a[i - 1] != null && b[i - 1] != null && a[i - 1] <= b[i - 1] && a[i] > b[i];
const lined = (x, i) => x.m60[i] != null && x.c[i] > x.m5[i] && x.m5[i] > x.m20[i] && x.m20[i] > x.m60[i];

// in／out：第 i 天收盤後看得到的訊號，隔天開盤才成交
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
];
export const RULE = Object.fromEntries(RULES.map(r => [r.id, r]));

// 停損：app＝本站規則（2.5 倍平均震幅，最近 4%、最遠 12%，和個股頁的停損價相同），數字＝固定比例，0＝不設
export const stopAt = (c, atr, how = 'app') => how === 'app' ? clamp(c - 2.5 * (atr || 0), c * 0.88, c * 0.96) / c : how ? 1 - how : 0;
// 跌停鎖死：整天只有一個價、而且跌停，想賣也賣不掉
const locked = (x, j, cap) => cap > 0 && j > 0 && x.h[j] === x.l[j] && x.c[j] <= x.c[j - 1] * (1 - cap);

// 照規則逐筆試算。收盤出現訊號，隔天開盤成交；買進後盤中碰到停損價先出場（跳空開低就用開盤價）
// 漲停開出買不到就放棄；跌停鎖死賣不掉就等到打開。cap：漲跌幅限制（美股給 0）。late：改成收盤跌破停損才算，隔天開盤賣（拿來比較用）
export function trades(x, r, { from = START, stop = 'app', cap = 0.095, buy = BUY, sell = SELL, ok = null, late = false } = {}) {
  const out = [], net = (a, b) => b * (1 - sell) / (a * (1 + buy)) - 1; let t = null;
  const done = (j, p, why) => { out.push({ ...t, x: j, p1: p, r: net(t.p0, p), why }); t = null; };
  for (let i = Math.max(from, START); i < x.n; i++) {
    if (t) {
      if (!late && t.stop && x.l[i] <= t.stop && !locked(x, i, cap)) { done(i, Math.min(x.o[i], t.stop), '停損'); continue; }
      const cut = late && t.stop && x.c[i] <= t.stop; if (!cut && !r.out(x, i)) continue; let j = i + 1; while (j < x.n && locked(x, j, cap)) j++;
      if (j >= x.n) { t.leave = true; break; } done(j, x.o[j], cut ? '停損' : '賣出訊號'); i = j - 1; continue;
    }
    if (!r.in(x, i) || ok && !ok(i)) continue; const j = i + 1;
    if (j >= x.n) { out.push({ sig: i, wait: true, k: stopAt(x.c[i], x.atr[i], stop) }); break; } // 今天才出現的訊號，還沒成交
    if (cap > 0 && x.o[j] >= x.c[i] * (1 + cap)) continue; const k = stopAt(x.c[i], x.atr[i], stop); t = { sig: i, i: j, p0: x.o[j], stop: k ? x.o[j] * k : 0 };
  }
  if (t) out.push({ ...t, x: x.n - 1, p1: x.c[x.n - 1], r: net(t.p0, x.c[x.n - 1]), why: '還抱著', open: true }); return out;
}
// 這檔現在的狀態：buy 今天出現買進訊號、sell 今天出現賣出訊號、hold 照規則還抱著、none 空手
export function stateOf(list, x) { const t = list.at(-1); return !t ? { k: 'none' } : t.wait ? { k: 'buy', d: x.d[t.sig], stop: t.k } : t.open ? { k: t.leave ? 'sell' : 'hold', d: x.d[t.i], r: t.r } : { k: 'none', d: x.d[t.x], r: t.r }; }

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
const red = (x, i) => x.c[i] > x.o[i], black = (x, i) => x.c[i] < x.o[i], long = (x, i, k, a) => Math.abs(x.c[i] - x.o[i]) > k * a;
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
// 找出最近 k 根裡的型態，一天可能不只一種
export function spot(x, k = 120) { const out = []; for (let i = Math.max(61, x.n - k); i < x.n; i++) { if (!x.atr[i - 1]) continue; const l = PATTERNS.filter(p => p.at(x, i)); if (l.length) out.push([i, l]); } return out; }
// 型態準不準：照教科書方向，實際機率比平常高多少。t 以月為單位
export const patGrade = ({ side, gap, t, n }) => !(n >= 100) || !Number.isFinite(t) || Math.abs(t) < 2 ? 'none' : Math.sign(gap) === side ? 'good' : 'bad';
export const PAT_GRADES = { good: ['方向對，但差距小', 'warning'], none: ['沒有比較準', 'mute'], bad: ['和教科書相反', 'serious'] };
