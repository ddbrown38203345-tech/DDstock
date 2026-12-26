// 看圖練習：給一張停在過去某一天的 K 線，決定隔天要不要買；買了就設停損，最多抱 20 個交易日。純函式，瀏覽器與測試共用。
import { FEE, TAX } from './risk.js';
import { traded } from './kbars.js';

export const HOLD = 20, BACK = 130, STOP = [0.04, 0.12];
// 停損距離：2.5 倍日常震幅，限制在 4% 到 12%，和個股頁的算法一樣
export const room = (close, atr) => Math.min(STOP[1], Math.max(STOP[0], 2.5 * atr / close));
// bars：還原後日 K；i：決定的那一天；dist：停損距離。隔天開盤買，跌到停損價就賣（跳空跌破就用開盤價），否則第 20 天收盤賣
// pct 是這樣做扣掉手續費和稅之後的報酬；held 是不設停損、抱到最後的報酬
export function play(bars, i, dist, days = HOLD) {
  const a = bars[i + 1], end = i + days; if (!a || !(a[1] > 0) || !traded(a) || end >= bars.length) return null;
  const e = a[1], stop = e * (1 - dist), cost = (FEE * 2 + TAX) * 100, pct = p => (p / e - 1) * 100 - cost; let x = null, hi = a[2], lo = a[3];
  for (let k = i + 1; k <= end; k++) { const b = bars[k]; if (!x && b[3] <= stop) x = { exit: b[0], price: Math.min(b[1], stop), how: 'stop', n: k - i }; hi = Math.max(hi, b[2]); lo = Math.min(lo, b[3]); }
  x ??= { exit: bars[end][0], price: bars[end][4], how: 'time', n: days };
  return { buy: a[0], entry: e, stop, ...x, pct: pct(x.price), held: pct(bars[end][4]), top: (hi / e - 1) * 100, low: (lo / e - 1) * 100 };
}
// 可以出題的日子：前面要夠算季線，後面要留 20 天看結果
export const pickDay = (n, rnd = Math.random) => { const a = BACK, z = n - HOLD - 2; return z <= a ? -1 : a + Math.floor(rnd() * (z - a + 1)); };

export const ZERO = { n: 0, all: 0, buy: 0, sum: 0, win: 0, up: 0, down: 0, skip: 0, dodge: 0 };
// 記一題：all 是每題都買的總和，dodge 是跳過而且買了會賠的題數
export function tally(s, bought, pct) {
  const o = { ...ZERO, ...s }; o.n++; o.all += pct; if (bought) { o.buy++; o.sum += pct; if (pct > 0) { o.win++; o.up += pct; } else o.down += pct; } else { o.skip++; if (pct <= 0) o.dodge++; } return o;
}
const f = v => `${v > 0 ? '+' : ''}${v.toFixed(1)}%`;
// 成績單的一句話和建議
export function report(s) {
  const o = { ...ZERO, ...s }; if (!o.n) return null; const lose = o.buy - o.win, avg = o.buy ? o.sum / o.buy : null, base = o.all / o.n, up = o.win ? o.up / o.win : null, down = lose ? o.down / lose : null;
  const head = o.buy ? `買了 ${o.buy} 次，平均每次 ${f(avg)}` : `${o.n} 題都跳過，還沒有買過`, tips = [];
  if (o.n < 20) tips.push(`再做 ${20 - o.n} 題，成績才比較看得出實力，現在多半是運氣。`);
  else if (o.buy >= 5) tips.push(avg - base > 0.5 ? `比每題都買（平均 ${f(base)}）好，你挑的時機有幫助。` : avg - base < -0.5 ? `比每題都買（平均 ${f(base)}）還差。先只買「股價在季線上、離月線不遠」的圖試試看。` : `和每題都買（平均 ${f(base)}）差不多，代表看圖挑時機還沒有幫到忙。這很正常，大多數人都是這樣。`);
  if (o.buy >= 5 && up != null && down != null) tips.push(`賺的時候平均 ${f(up)}，賠的時候平均 ${f(down)}。${up > -down ? '賺的比賠的大，就算猜錯一半也不會虧。' : '賠的比賺的大，要猜對一大半才不會虧。'}`);
  if (o.n >= 10 && o.buy / o.n > 0.85) tips.push('你幾乎每題都買。看不懂的就跳過，也是一種能力。');
  return { head, tips, avg, base, up, down, rate: o.buy ? o.win / o.buy * 100 : null };
}
