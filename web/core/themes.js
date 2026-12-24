// 族群資金輪動：誰正在吸金、誰在退潮，以及「照這個分數選族群」過去到底有沒有用。
import { mean, clamp } from './indicators.js';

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
// 強度分數：20 日相對強弱、5 日加速度、資金占比變化；離季線太遠會扣分（過熱）
export function themeScore(t, index, total, i) {
  const r20 = chg(t.idx, i, 20), r5 = chg(t.idx, i, 5), r60 = chg(t.idx, i, 60), m20 = chg(index, i, 20), m5 = chg(index, i, 5), m60 = chg(index, i, 60), ma60 = avg(t.idx, i, 60);
  if ([r20, r5, r60, m20, m5, m60, ma60].some(v => v == null)) return null;
  const share = k => total[k] ? t.amt[k] / total[k] : null, sh = t.idx.map((_, k) => k > i - 60 && k <= i ? share(k) : null), s5 = avg(sh, i, 5), s60 = avg(sh, i, 60);
  const heat = s5 && s60 ? s5 / s60 - 1 : 0, rs20 = (r20 - m20) * 100, rs5 = (r5 - m5) * 100, ext = (t.idx[i] / ma60 - 1) * 100;
  const score = clamp(50 + rs20 * 1.6 + rs5 * 1.5 + heat * 25 - Math.max(0, ext - 20) * 1.5, 0, 100);
  const quad = rs20 >= 0 ? (rs5 >= 0 ? '領先' : '降溫') : (rs5 >= 0 ? '轉強' : '落後');
  return { score, rs20, rs5, r5: r5 * 100, r20: r20 * 100, r60: r60 * 100, heat: heat * 100, share: s5 == null ? null : s5 * 100, ext, quad, hot: ext > 20 };
}
export function themeBacktest(themes, index, total, { h = 20, top = 3 } = {}) {
  let n = 0, win = 0; const ex = [], abs = [];
  for (let i = 80; i + h < index.length; i += h) {
    const sc = themes.map(t => ({ s: themeScore(t, index, total, i)?.score, f: chg(t.idx, i + h, h) })).filter(x => x.s != null && x.f != null); if (sc.length < top * 2) continue;
    const all = mean(sc.map(x => x.f)), best = mean(sc.sort((a, b) => b.s - a.s).slice(0, top).map(x => x.f)); n++; ex.push((best - all) * 100); abs.push(best * 100); if (best > all) win++;
  }
  return n >= 6 ? { ok: true, n, win: win / n, excess: mean(ex), ret: mean(abs), h, top } : { ok: false, n };
}
