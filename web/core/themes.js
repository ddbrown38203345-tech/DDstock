// 族群資金輪動：誰正在吸金、誰在退潮，以及「照這個分數選族群」過去到底有沒有用。
import { mean } from './indicators.js';

const chg = (a, i, n) => a[i] && a[i - n] ? a[i] / a[i - n] - 1 : null;
const avg = (a, i, n) => { const s = a.slice(Math.max(0, i - n + 1), i + 1).filter(v => v != null); return s.length >= n * 0.7 ? mean(s) : null; };

// members：{ id, close[], amount[] } 皆已對齊大盤交易日。回傳等權族群指數與成交金額
export function themeSeries(members, n) {
  const idx = [], amt = []; let v = 100;
  for (let i = 0; i < n; i++) {
    const r = members.map(m => m.close[i] && m.close[i - 1] ? m.close[i] / m.close[i - 1] - 1 : null).filter(x => x != null && Math.abs(x) < 0.25);
    if (r.length) v *= 1 + mean(r); idx.push(r.length ? v : i && idx[i - 1] ? v : null);
    amt.push(members.reduce((s, m) => s + (m.amount[i] || 0), 0));
  }
  return { idx, amt };
}
// 族群 K 線：每天把成分股的「開、高、低、收 ÷ 前一天收盤」平均後連乘，每檔權重相同。
// 成分股的最高、最低不在同一時間出現，所以上下影線會比真的指數長一點。members 另外要有 open[]、high[]、low[]；量＝成交金額（億元）
export function themeBars(members, dates) {
  const out = []; let v = 100;
  for (let i = 1; i < dates.length; i++) {
    let o = 0, h = 0, l = 0, c = 0, n = 0, amt = 0;
    for (const m of members) { amt += m.amount[i] || 0; const p = m.close[i - 1], x = m.close[i]; if (!p || !x || Math.abs(x / p - 1) >= 0.25) continue; o += m.open[i] / p; h += m.high[i] / p; l += m.low[i] / p; c += x / p; n++; }
    if (!n) { if (out.length) out.push([dates[i], v, v, v, v, amt / 1e8]); continue; }
    out.push([dates[i], v * o / n, v * h / n, v * l / n, v * c / n, amt / 1e8]); v *= c / n;
  }
  return out;
}
// 強弱：20 日相對強弱、5 日加速度、資金占比變化；離季線太遠會扣分（過熱）
export function themeScore(t, index, total, i) {
  const r20 = chg(t.idx, i, 20), r5 = chg(t.idx, i, 5), r60 = chg(t.idx, i, 60), m20 = chg(index, i, 20), m5 = chg(index, i, 5), m60 = chg(index, i, 60), ma60 = avg(t.idx, i, 60);
  if ([r20, r5, r60, m20, m5, m60, ma60].some(v => v == null)) return null;
  const share = k => total[k] ? t.amt[k] / total[k] : null, sh = t.idx.map((_, k) => k > i - 60 && k <= i ? share(k) : null), s5 = avg(sh, i, 5), s60 = avg(sh, i, 60);
  const heat = s5 && s60 ? s5 / s60 - 1 : 0, rs20 = (r20 - m20) * 100, rs5 = (r5 - m5) * 100, ext = (t.idx[i] / ma60 - 1) * 100;
  const raw = 50 + rs20 * 1.6 + rs5 * 1.5 + heat * 25 - Math.max(0, ext - 20) * 1.5; // 只用來排名次
  const quad = rs20 >= 0 ? (rs5 >= 0 ? '領先' : '降溫') : (rs5 >= 0 ? '轉強' : '落後');
  return { raw, rs20, rs5, r5: r5 * 100, r20: r20 * 100, r60: r60 * 100, heat: heat * 100, share: s5 == null ? null : s5 * 100, ext, quad, hot: ext > 20 };
}
// 「領先」只給強度前 10 名，而且近 20 天真的有漲；其餘贏大盤的叫「偏強」，不然一大半的族群都是領先，等於沒有篩選
export const LEAD = 10;
// score（強度）：贏過百分之幾的族群，最強的 100、最弱的 0
export function settle(list) { const V = list.filter(Boolean).sort((a, b) => b.raw - a.raw), top = new Set(V.slice(0, LEAD)); V.forEach((x, i) => { x.score = V.length > 1 ? (1 - i / (V.length - 1)) * 100 : 100; }); for (const x of list) if (x?.quad === '領先' && !(top.has(x) && x.r20 > 0)) x.quad = '偏強'; return list; }
// 五種狀態的意思，以及風控優先的做法
export const QUAD = {
  領先: { tip: '比大盤強又在加速，排在前 10 名', todo: '資金正在進來。想買就挑族群裡離月線近的，不要追離月線最遠的那一檔。' },
  偏強: { tip: '比大盤強，但還不突出', todo: '有些只是跌得比大盤少。先看它能不能擠進前 10 名，不急著買。' },
  轉強: { tip: '之前落後，最近開始贏大盤', todo: '可能是新的一波，也可能只是跌深反彈。先觀察能不能連續贏大盤兩週，再小量試。' },
  降溫: { tip: '之前很強，最近開始輸大盤', todo: '已持有的把移動停利拉高，不要加碼；這是抱上去又抱下來最常發生的階段。' },
  落後: { tip: '比大盤弱，還沒有起色', todo: '先不要碰。跌深不等於便宜，等狀態變成「轉強」再看。' },
};
// 大盤紅燈時，再強的族群也先觀察，和封面的建議一致
export const todo = (k, light) => light?.level === 0 && ['領先', '偏強', '轉強'].includes(k) ? '大盤是紅燈，先放進觀察名單，不要新買進。等燈號轉好，再挑離月線近的。' : QUAD[k].todo;
export function themeBacktest(themes, index, total, { h = 20, top = 5 } = {}) {
  let n = 0, win = 0; const ex = [], abs = [];
  for (let i = 80; i + h < index.length; i += h) {
    const sc = themes.map(t => ({ s: themeScore(t, index, total, i)?.raw, f: chg(t.idx, i + h, h) })).filter(x => x.s != null && x.f != null); if (sc.length < top * 2) continue;
    const all = mean(sc.map(x => x.f)), best = mean(sc.sort((a, b) => b.s - a.s).slice(0, top).map(x => x.f)); n++; ex.push((best - all) * 100); abs.push(best * 100); if (best > all) win++;
  }
  return n >= 6 ? { ok: true, n, win: win / n, excess: mean(ex), ret: mean(abs), h, top } : { ok: false, n };
}
