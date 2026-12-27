// 大戶還是散戶在買：用官方公布的四種數字判斷籌碼往哪邊集中。這不是券商分點資料，看不到是哪一家券商、哪一個人。純函式
import { CHIP } from './stock.js';

const day = d => Date.parse(d + 'T00:00:00Z') / 864e5, r1 = v => v == null || !Number.isFinite(v) ? null : +v.toFixed(1), r2 = v => v == null || !Number.isFinite(v) ? null : +v.toFixed(2);
// 建資料時算好放進總表。big：[日期, 超過 400 張 %, 超過 1,000 張 %, 總人數…]，每週一筆；margin：和 K 棒對齊的融資餘額（張）
// bg 千張大戶持股 %、bw 和上一週差幾個百分點、hw 股東人數一週增減 %、m5 融資五天增減 %。資料太舊、隔太多天或太少，就留空
export function holding({ big = [], margin = null, dates = [], last, near }) {
  const a = big.at(-1), b = big.at(-2), ok = a && day(last) - day(a[0]) <= 14, pair = ok && b && day(a[0]) - day(b[0]) <= 10, out = { bg: ok ? r1(a[2]) : null, bw: pair && a[2] != null && b[2] != null ? r2(a[2] - b[2]) : null, hw: pair && a[3] > 0 && b[3] > 0 ? r2((a[3] / b[3] - 1) * 100) : null, m5: null };
  if (margin?.length) { const at = i => margin[margin.length - dates.length + i]; let e = dates.length - 1; while (e > 0 && at(e) == null) e--; if (e >= 5 && dates[e] >= near && at(e - 5) >= 100) out.m5 = r1((at(e) / at(e - 5) - 1) * 100); }
  return out;
}

// 每一項：偏大戶 1、偏散戶 -1、沒有明顯變化 0、沒資料 null
const step = (v, t) => v == null ? null : v >= t ? 1 : v <= -t ? -1 : 0, neg = v => v == null ? null : v ? -v : 0;
export const EDGE = { bw: 0.3, hw: 1, m5: 3 };
export const SIDE = { in: ['往大戶集中', 'up'], out: ['往散戶分散', 'dn'], mix: ['看不出方向', ''], none: ['資料不夠', ''] };
const pp = (v, d = 1) => `${v > 0 ? '+' : ''}${v.toFixed(d)}`;
export function crowd(r) {
  const S = [
    { k: 'cv', name: '法人', v: r.cv == null ? null : Math.sign(r.cv), text: r.cv == null ? '沒有資料' : `近 5 天外資加投信「${CHIP[r.cv]}」`, how: '外資加投信近 5 天的買賣超，占成交量 3% 以上才算有方向。' },
    { k: 'bw', name: '千張大戶', v: step(r.bw, EDGE.bw), text: r.bw == null ? r.bg == null ? '沒有資料' : `持有 ${r.bg}%，還沒有上一週可以比` : `持有 ${r.bg}%，一週 ${pp(r.bw, 2)} 個百分點`, how: `持有超過 1,000 張的人，占全部股票的比例。一週變動 ${EDGE.bw} 個百分點以上才算。` },
    { k: 'hw', name: '股東人數', v: neg(step(r.hw, EDGE.hw)), text: r.hw == null ? '沒有上一週可以比' : `一週 ${pp(r.hw)}%`, how: `人數變少，代表股票集中到比較少的人手上。一週變動 ${EDGE.hw}% 以上才算。` },
    { k: 'm5', name: '融資', v: neg(step(r.m5, EDGE.m5)), text: r.m5 == null ? '沒有資料' : `近 5 天 ${pp(r.m5)}%`, how: `借錢買股票的多半是散戶。5 天增減 ${EDGE.m5}% 以上才算。` },
  ], known = S.filter(x => x.v != null), sum = known.reduce((s, x) => s + x.v, 0), k = known.length < 2 ? 'none' /* 只有一項不下結論；剛好兩項時，要兩項同方向才會有方向 */ : sum >= 2 ? 'in' : sum <= -2 ? 'out' : 'mix';
  return { k, sum, n: known.length, rows: S };
}
// 四張清單。股價和籌碼走不同方向的最值得多看一眼
export const LISTS = {
  in: ['往大戶集中', (r, c) => c.k === 'in', '四項裡至少兩項偏大戶，而且沒有被其他項抵銷。'],
  dip: ['跌的時候大戶在接', (r, c) => c.k === 'in' && r.r5 <= -2, '近 5 天跌 2% 以上，籌碼卻往大戶集中。大戶也會買錯，還是要看趨勢和停損。'],
  hot: ['漲的時候散戶在追', (r, c) => c.k === 'out' && r.r5 >= 2, '近 5 天漲 2% 以上，籌碼卻往散戶分散。已經買的先把停損拉好，還沒買的不要急。'],
  out: ['往散戶分散', (r, c) => c.k === 'out', '四項裡至少兩項偏散戶。'],
};
export const pickBy = (rows, k) => rows.filter(r => r.ind !== 'ETF' && r.amt >= 0.3).map(r => ({ ...r, cw: crowd(r) })).filter(r => LISTS[k][1](r, r.cw)).map(r => ({ ...r, cs: r.cw.sum }));
// 每一群裡有幾檔集中、幾檔分散。至少五檔有結果才列
export function byGroup(rows, keyOf) {
  const G = {}; for (const r of rows) { if (r.ind === 'ETF') continue; const c = crowd(r); if (c.k === 'none') continue; for (const g of keyOf(r)) { const z = G[g] ??= { g, n: 0, in: 0, out: 0 }; z.n++; if (c.k === 'in') z.in++; if (c.k === 'out') z.out++; } }
  return Object.values(G).filter(z => z.n >= 5).map(z => ({ ...z, net: (z.in - z.out) / z.n * 100 })).sort((a, b) => b.net - a.net);
}
