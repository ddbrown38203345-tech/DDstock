// G20。只用假行情。node tools/stress.mjs [--quick] [--stops > stops.tsv]
import { rng, weekdaysBack } from '../lib/demo.mjs';
import { toNow, applyEx } from '../lib/series.mjs';
import { adjust } from '../web/core/kbars.js';
import { RULES, START, prep, trades, recap } from '../web/core/strategy.js';
import { FEE, TAX, positionSize } from '../web/core/risk.js';

const quick = process.argv.includes('--quick'), detail = process.argv.includes('--stops');
const report = detail ? console.error : console.log;
const seed = 20261224, paths = quick ? 16 : 1000, dates = weekdaysBack('2026-12-24', 1500);
const capital = 1e6, budget = capital / 100;
const kinds = ['完全隨機', '長期慢漲', '長期慢跌', '來回震盪', '突然崩跌', '連續跌停', '長期停牌', '一股拆二', '大額配息'];
const stats = () => ({ buys: 0, sales: 0, sameDay: 0, stops: 0, total: 0, over: 0, worst: null });
const byRule = RULES.map(() => ({ ...stats(), sum: 0, hold: 0, diff: 0, diff2: 0 }));
const byKind = kinds.map(stats), all = stats();
let idleBuy = 0, idleSell = 0, throughLock = 0, signalOver = 0;

// 完全隨機時，隔夜和盤中的每一步平均漲跌幅都是 0。開高低收從同一條路徑取。
function market(kind, key) {
  const r = rng(key), day = 400 + Math.floor(900 * r()), bars = [];
  const drift = kind === '長期慢漲' ? 0.001 : kind === '長期慢跌' ? -0.001 : 0;
  const split = kind === '一股拆二', div = kind === '大額配息', factor = split ? 0.5 : div ? 0.85 : 1;
  const start = 60 + 80 * r(), speed = 2 * Math.PI / (60 + 60 * r());
  let c = start;
  for (let i = 0; i < dates.length; i++) {
    const t = i - day, v = Math.floor(2e5 + 4e6 * r());
    if (t >= 0 && t < 120 && kind === '長期停牌') {
      bars.push([dates[i], c, c, c, c, 0]);
    } else if (t >= 0 && t < 6 && kind === '連續跌停') {
      c *= 0.9;
      bars.push([dates[i], c, c, c, c, 1000]);
    } else if (t >= 0 && t < 3 && kind === '突然崩跌') {
      // 有成交，第一、三天跳空，中間一天盤中才重挫。
      bars.push([dates[i], c * (t === 1 ? 1 : 0.91), c * (t === 1 ? 1.01 : 0.92), c * 0.9, c * 0.905, v]);
      c *= 0.905;
    } else {
      const swing = kind === '來回震盪' ? 0.1 * (start * (1 + 0.12 * Math.sin(speed * i)) / c - 1) : 0;
      const scale = drift ? 0.5 : 1;
      const o = t === 0 && factor !== 1 ? c * factor : c * (1 + drift + swing + (2 * r() - 1) * 0.016 * scale);
      let h = o, l = o;
      c = o;
      for (let j = 0; j < 12; j++) {
        c *= 1 + (2 * r() - 1) * 0.006 * scale;
        h = Math.max(h, c);
        l = Math.min(l, c);
      }
      bars.push([dates[i], o, h, l, c, v]);
    }
  }
  // 先產生未還原價格，再走專案的分割與除息換算。除權息當天特意不加開盤跳空。
  let adjusted = bars;
  if (split) adjusted = toNow(bars, [[dates[day], factor]]);
  if (div) {
    const close = bars.map(b => b[4]);
    const { adj } = applyEx({ bars, adj: close }, [{ date: dates[day], cash: close[day - 1] * (1 - factor) }]);
    adjusted = adjust(bars, adj.map((p, i) => p / close[i]));
  }
  if (factor !== 1 && Math.abs(adjusted[day][1] / adjusted[day - 1][4] - 1) > 1e-10) throw Error(`還原後仍有跳空，種子 ${key}`);
  return { x: prep(adjusted), day, factor };
}

// 用風控的費率另算一次，和策略逐筆及整段的報酬交叉核對。金額最後顯示時才四捨五入。
const net = (buy, sell) => sell * (1 - FEE - TAX) / (buy * (1 + FEE)) - 1;
const closeTo = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));
const money = a => a.toFixed(2);
function run(kind, key, { x, day, factor }, rule, a, b) {
  const list = trades(x, rule), result = recap(list, x);
  const fail = (why, t) => { throw Error(`${why}，${kind} 種子 ${key}，${rule.id} ${JSON.stringify(t)}`); };
  const groups = [a, b, all];
  let last = -1, held = 0, sold = 0, value = 1;
  for (const t of list) {
    if (t.wait) {
      if (t.sig !== x.n - 1 || !Number.isFinite(t.k) || t.x != null) fail('未成交訊號異常', t);
      continue;
    }
    if (!Number.isInteger(t.i) || t.i <= START || t.i >= x.n || t.i !== t.sig + 1 || t.p0 !== x.o[t.i]) fail('缺少有效買進', t);
    if (held || t.i <= last) fail('重複交易或持股重疊', t);
    if (![t.p0, t.p1, t.stop, t.r, t.goal ?? 0, t.bad ?? 0].every(Number.isFinite) || t.p1 <= 0) fail('價格或報酬異常', t);
    if (!Number.isInteger(t.x) || t.x < t.i || t.x >= x.n) fail('未買先賣或日期異常', t);
    if (!closeTo(net(t.p0, t.p1), t.r)) fail('交易成本不符', t);
    value *= 1 + net(t.p0, t.p1);
    // 換回買進當時的一股。跨事件持有時，賣價也用相同單位計算，含配息再投入。
    const f = t.i < day ? factor : 1, entry = t.p0 / f, stop = t.stop / f, exit = t.p1 / f;
    const size = positionSize({ capital, entry, stop });
    if (!size.ok || !Number.isSafeInteger(size.shares) || size.shares < 0 ||
        ![size.loss, size.lossPct, size.amount, size.pct, size.stopPct].every(Number.isFinite) ||
        size.loss > budget + 1e-8 || size.amount > capital * 0.2 + 1e-8) fail('股數、金額或預計風險異常', { t, size });
    held = size.shares;
    for (const g of groups) g.buys++;
    if (!x.v[t.i] && ++idleBuy === 1) report(`首筆停牌買進，種子 ${key}，${rule.id} 訊號 ${x.d[t.sig]}，買 ${x.d[t.i]}，停牌從 ${x.d[day]} 起`);
    if (t.open) {
      if (t.x !== x.n - 1 || t.p1 !== x.c[t.x]) fail('期末估價異常', t);
      continue;
    }
    if (!held) fail('空手賣出', t);
    if (kind === '連續跌停' && t.x >= day && t.x < day + 6) fail('鎖死時賣出', t);
    if (!x.v[t.x] && ++idleSell === 1) report(`首筆停牌賣出，種子 ${key}，${rule.id} 買 ${x.d[t.i]}，賣 ${x.d[t.x]}，停牌從 ${x.d[day]} 起`);
    const loss = held * (entry - exit + entry * FEE + exit * (FEE + TAX));
    if (!Number.isFinite(loss)) fail('損益異常', t);
    last = t.x;
    held = 0;
    sold++;
    for (const g of groups) {
      g.sales++;
      if (t.x === t.i) g.sameDay++;
    }
    const over = loss > budget + 1e-8;
    if (t.why !== '停損') {
      // 核心把已排隊的賣單記作「賣出訊號」。另列曾在鎖死期間碰到停損價的部分。
      if (kind === '連續跌停' && t.i < day + 6 && t.x === day + 6 && x.l[day + 5] <= t.stop) {
        throughLock++;
        if (over) signalOver++;
      }
      continue;
    }
    if (x.l[t.x] > t.stop || t.p1 !== Math.min(x.o[t.x], t.stop)) fail('停損成交價異常', t);
    for (const g of groups) {
      g.stops++;
      g.total += loss;
      if (over) g.over++;
      if (!g.worst || loss > g.worst.loss) g.worst = { kind, key, rule: rule.id, buy: x.d[t.i], sell: x.d[t.x], event: x.d[day], entry, stop, exit, shares: size.shares, planned: size.loss, loss };
    }
    if (detail) console.log([kind, key, rule.id, x.d[t.i], x.d[t.x], entry, stop, exit, size.shares, size.loss, loss, Number(over)].join('\t'));
  }
  const hold = net(x.o[START + 1], x.c.at(-1));
  if (![result.sum, result.hold, value, hold].every(Number.isFinite) || sold !== result.n || !closeTo(value - 1, result.sum) || !closeTo(hold, result.hold)) fail('整段報酬或筆數異常', result);
  if (kind === '完全隨機') {
    const d = result.sum - result.hold;
    a.sum += result.sum;
    a.hold += result.hold;
    a.diff += d;
    a.diff2 += d * d;
  }
}

report(`假行情，種子 ${seed}，${quick ? '快速' : '完整'}，${kinds.length} 種 × ${paths} 條 × ${dates.length} 天 × ${RULES.length} 策略`);
if (detail) console.log('市場\t種子\t策略\t買進日\t停損日\t買價\t停損價\t等值賣價\t股數\t預計賠\t實際賠\t超過一萬元');
for (const [m, kind] of kinds.entries()) {
  for (let i = 0; i < paths; i++) {
    const key = seed + m * 1000 + i, data = market(kind, key);
    RULES.forEach((rule, j) => run(kind, key, data, rule, byRule[j], byKind[m]));
  }
}
report('完全隨機，每條先扣成本再相比，單位為百分點。右三欄合計九種市場。');
report('策略\t平均報酬\t抱著\t領先\t警戒線\t判斷\t算股數\t停損\t超額');
for (const [i, g] of byRule.entries()) {
  const mean = g.diff / paths;
  // 配對差值的平均值若超過 4 倍標準誤，列為需要檢查。快速模式只列數字。
  const limit = 4 * Math.sqrt(Math.max(0, g.diff2 - paths * mean * mean) / (paths - 1) / paths);
  const warn = !quick && mean > limit;
  if (warn) process.exitCode = 1;
  report([RULES[i].name, ...[g.sum / paths, g.hold / paths, mean, limit].map(v => money(v * 100)), quick ? '樣本少' : warn ? '需檢查' : '未超過', g.buys, g.stops, g.over].join('\t'));
}
report('市場\t算股數\t賣出\t當天買賣\t停損\t超額\t平均賠\t最慘賠');
for (const [i, g] of [...byKind, all].entries()) report([kinds[i] ?? '合計', g.buys, g.sales, g.sameDay, g.stops, g.over, g.stops ? money(g.total / g.stops) : '無', g.worst ? money(g.worst.loss) : '無'].join('\t'));
const w = all.worst;
if (w) report(`最慘停損，${w.kind} 種子 ${w.key}，${w.rule}，${w.buy} 買 ${w.shares} 股，每股 ${money(w.entry)}，停損價 ${money(w.stop)}，${w.sell} 等值賣價 ${money(w.exit)}，預計賠 ${money(w.planned)} 元，實賠 ${money(w.loss)} 元${w.kind === '連續跌停' ? '，從 ' + w.event + ' 起鎖死 6 天' : ''}`);
report(`鎖死期間碰到停損價、解鎖以「賣出訊號」賣出 ${throughLock} 筆，超額 ${signalOver} 筆，另列不併入停損。`);
report(`停牌期間仍買進 ${idleBuy} 筆、賣出 ${idleSell} 筆。負股數、非有限損益、空手賣出、交易重疊均未發現。`);
