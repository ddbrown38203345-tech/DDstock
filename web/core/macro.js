// 總經風向：美元、利率、信用、恐慌這五項，現在對股市是順風還是逆風，還有過去同樣情況時台股後來怎樣。
// 只是背景資訊，不影響紅綠燈。純函式，產生資料的程式與測試共用。
import { mean, sma } from './indicators.js';

// how：60 個交易日漲跌超過 at 才算有方向（pct 用 %，dif 用百分點，lv 看目前的高低）。flip：數字往上對股市不好
// num／den：信用用「高收益債 ETF ÷ 公債 ETF」，比值往下代表資金在躲風險
export const MACRO = [
  { id: 'usd', src: 'DXY', name: '美元指數', way: 'pct', at: 2, flip: 1, dp: 1, unit: '', good: '美元走弱', bad: '美元走強', flat: '美元沒有明顯方向', why: '美元變強時，國際資金常從新興市場撤出，台股也算在內。', link: 'i-DXY' },
  { id: 'y10', src: 'TNX', name: '美國 10 年期公債殖利率', way: 'dif', at: 0.3, flip: 1, dp: 2, unit: '%', good: '長期利率往下', bad: '長期利率往上', flat: '長期利率變化不大', why: '股票該值多少錢，會拿它當基準。升得快的時候，本益比高的科技股壓力最大。', link: 'i-TNX' },
  { id: 'fed', src: 'IRX', name: '美國短期利率（3 個月國庫券）', way: 'dif', at: 0.2, flip: 1, dp: 2, unit: '%', good: '短期利率往下，市場在等降息', bad: '短期利率往上，市場在等升息', flat: '短期利率變化不大', why: '幾乎跟著美國聯準會的政策利率走，而且會提早反應。' },
  { id: 'cred', src: 'HYG', den: 'IEF', name: '信用風險（高收益債和公債比）', way: 'pct', at: 2, dp: 3, unit: '', good: '資金願意冒險', bad: '資金在躲風險', flat: '信用市場平靜', why: '體質差的公司債被拋售，代表市場開始擔心有人還不出錢。' },
  { id: 'vix', src: 'VIX', name: 'VIX 恐慌指數', way: 'lv', lo: 16, hi: 25, dp: 1, unit: '', good: '市場平靜', bad: '市場恐慌', flat: '普通', why: '美股選擇權反映的預期波動，越高代表市場越怕。', link: 'i-VIX' },
];
export const WIN = 60, AHEAD = 20, DROP = -0.05;
// 分數：順風的項數減逆風的項數。分成五段看歷史
export const BANDS = [['b', -5, -2, '逆風多'], ['c', -1, -1, '略逆風'], ['d', 0, 0, '互相抵消'], ['e', 1, 1, '略順風'], ['f', 2, 5, '順風多']];
export const bandOf = s => BANDS.find(([, a, b]) => s >= a && s <= b)?.[0] ?? null;

// 對齊到台股的交易日：台股收盤時看得到的是美國「前一天」的收盤
export function align(bars, days) { const out = new Array(days.length).fill(null); let j = -1; for (let i = 0; i < days.length; i++) { while (j + 1 < bars.length && bars[j + 1][0] < days[i]) j++; if (j >= 0) out[i] = bars[j][4]; } return out; }
// 每天的狀態：1 順風、-1 逆風、0 沒有方向、null 沒資料
export function stateOf(x, v) { return v.map((c, i) => { if (c == null) return null; if (x.way === 'lv') return c < x.lo ? 1 : c > x.hi ? -1 : 0; const p = v[i - WIN]; if (p == null || !p) return null; const g = x.way === 'pct' ? (c / p - 1) * 100 : c - p, s = g >= x.at ? 1 : g <= -x.at ? -1 : 0; return s ? (x.flip ? -s : s) : 0; }); }
// 台股從每一天收盤算起：20 個交易日後的漲跌、中途有沒有跌超過 5%
export function after(tw) { const n = tw.length; return tw.map((b, i) => { if (i + AHEAD >= n) return null; let lo = 0; for (let j = i + 1; j <= i + AHEAD; j++) lo = Math.min(lo, tw[j][3] / b[4] - 1); return [tw[i + AHEAD][4] / b[4] - 1, lo <= DROP ? 1 : 0]; }); }
const pct = v => v == null ? null : Math.round(v * 1000) / 10;
// 一組日子的成績：[天數, 平均漲跌 %, 中途跌超過 5% 的比例 %]。天數太少不列
const sum = l => l.length < 60 ? null : [l.length, pct(mean(l.map(r => r[0]))), pct(mean(l.map(r => r[1])))];

// tw：加權指數日線；src：{ DXY: 日線, … }，日線都是 [日期, 開, 高, 低, 收, 量]
export function macro(tw, src) {
  const days = tw.map(b => b[0]), F = after(tw), last = tw.length - 1, items = [], S = [];
  for (const x of MACRO) {
    const a = src[x.src], b = x.den ? src[x.den] : null; if (!(a?.length > 300) || x.den && !(b?.length > 300)) continue; const p = align(a, days), q = b && align(b, days), v = q ? p.map((c, i) => c == null || !q[i] ? null : c / q[i]) : p, s = stateOf(x, v), from = s.findIndex(k => k != null); if (from < 0 || v[last] == null || s[last] == null) continue; S.push(s);
    // 目前的數字用最新的收盤（可能比台股多一天），狀態也重算一次
    const all = days.concat('9999'), v1 = q ? align(a, all).at(-1) / align(b, all).at(-1) : align(a, all).at(-1), back = v[last - WIN + 1], chg = x.way === 'pct' ? (v1 / back - 1) * 100 : v1 - back, now = stateOf(x, [...v, v1]).at(-1), g = k => sum(F.filter((r, i) => r && s[i] === k)), ok = F.filter((r, i) => r && s[i] != null);
    items.push({ id: x.id, v: +v1.toFixed(4), chg: +chg.toFixed(2), at: a.at(-1)[0], s: now, from: days[from], base: sum(ok), st: { 1: g(1), 0: g(0), '-1': g(-1) }, spark: v.slice(-120).map(c => c == null ? null : +c.toFixed(4)) });
  }
  if (!items.length) return null; const n = items.length, tot = days.map((_, i) => { let t = 0; for (const s of S) { if (s[i] == null) return null; t += s[i]; } return t; }), okay = F.filter((r, i) => r && tot[i] != null), score = items.reduce((t, x) => t + x.s, 0);
  const eps = {}, seen = {}; tot.forEach((t, i) => { if (t == null || i + AHEAD >= tot.length) return; const k = bandOf(t); if (i - (seen[k] ?? -99) >= AHEAD) { eps[k] = (eps[k] || 0) + 1; seen[k] = i; } });
  return { asOf: items.map(x => x.at).sort().at(-1), n, score, eps, band: bandOf(score), base: sum(okay), from: days[tot.findIndex(t => t != null)], bands: Object.fromEntries(BANDS.map(([k, a, b]) => [k, sum(F.filter((r, i) => r && tot[i] != null && tot[i] >= a && tot[i] <= b))])), items, hist: tot.slice(-250).map((t, i) => [days[Math.max(0, days.length - 250) + i], t]) };
}

// ── 歷次大跌 ──
// 從高點那天算到收復高點為止。to：只算到那天（避免和後面另一次大跌混在一起）
export const DROPS = [
  { id: 'dotcom', name: '2000 年網路泡沫', top: '2000-02-17' }, { id: 'sars', name: '2002 年重挫與 SARS', top: '2002-04-22' }, { id: 'p319', name: '2004 年 319 與宏觀調控', top: '2004-03-04' }, { id: 'gfc', name: '2008 年金融海嘯', top: '2007-10-29' }, { id: 'euro', name: '2011 年歐債危機', top: '2011-01-28' }, { id: 'y2015', name: '2015 年中國股災', top: '2015-04-27' }, { id: 'trade', name: '2018 年美中貿易戰', top: '2018-01-23' }, { id: 'covid', name: '2020 年新冠疫情', top: '2020-01-14' }, { id: 'rate', name: '2022 年升息與烏俄戰爭', top: '2022-01-04' }, { id: 'yen', name: '2024 年 8 月日圓平倉', top: '2024-07-11', to: '2024-12-31' }, { id: 'tariff', name: '2025 年對等關稅', top: '2025-02-21' }, { id: 'y2026s', name: '2026 年夏天回檔', top: '2026-06-22' }, { id: 'y2026', name: '2026 年第四季急跌', top: '2026-10-06' },
];
// 同一段時間別的東西怎麼走：[代號, 名稱]
export const BESIDE = [['TWD', '美元換台幣'], ['GOLD', '黃金'], ['IEF', '美國公債 ETF'], ['DXY', '美元指數'], ['OIL', '原油'], ['BTC', '比特幣'], ['SPX', '標普 500']];
// 名單之後又跌超過 15% 的，自動加一筆（還沒有故事，只有數字）。同一波還沒漲回前高之前，都算同一次
export function newDrops(tw, list = DROPS, least = 0.15) {
  const c = tw.map(b => b[4]), at = tw.findIndex(b => b[0] === list.at(-1).top), out = []; if (at < 0) return out; let p = at + 1; while (p < c.length && c[p] < c[at]) p++; if (p >= c.length) return out; let lo = p; const push = () => { if (c[lo] / c[p] - 1 <= -least) { const d = tw[p][0]; out.push({ id: 'd' + d.slice(2).replaceAll('-', ''), name: `${d.slice(0, 4)} 年 ${+d.slice(5, 7)} 月開始的下跌`, top: d }); } };
  for (let k = p + 1; k < c.length; k++) { if (c[k] >= c[p]) { push(); p = lo = k; } else if (c[k] < c[lo]) lo = k; } push(); return out;
}
// 跌破季線之後，有多少次真的變成大跌：在季線上站了 20 天以上才跌破的算一次，看後面 60 天最多再跌多少
export function breaks(tw, { up = 20, ahead = 60, big = -0.1 } = {}) {
  const c = tw.map(b => b[4]), m = sma(c, 60), low = []; let run = 0; for (let i = 60; i < c.length; i++) { if (c[i] >= m[i]) { run++; continue; } if (run >= up && i + ahead < c.length) low.push(Math.min(...c.slice(i, i + ahead + 1)) / c[i] - 1); run = 0; }
  if (low.length < 10) return null; const s = [...low].sort((a, b) => a - b); return { n: s.length, big: s.filter(v => v <= big).length, mid: r1(s[s.length >> 1] * 100), from: tw[60][0] };
}
const gapDays = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5), r1 = v => Math.round(v * 10) / 10;
// level：每天的紅綠燈（0 紅 1 橘 2 黃 3 綠），cap：各燈號最多放幾 % 資金。有給就多算「跟著燈號調整會賠多少」
export function drops(tw, src, { list = [...DROPS, ...newDrops(tw)], level = null, cap = [], cost = 0.003 } = {}) {
  const at = new Map(tw.map((b, i) => [b[0], i])), c = tw.map(b => b[4]), out = []; let sum60 = 0; const m60 = c.map((v, i) => { sum60 += v; if (i >= 60) sum60 -= c[i - 60]; return i >= 59 ? sum60 / 60 : null; });
  for (const e of list) {
    const p = at.get(e.top); if (p == null) continue; let r = p + 1; while (r < c.length && c[r] < c[p]) r++; const end = e.to ? Math.max(p, tw.findLastIndex(b => b[0] <= e.to)) : r - 1; let t = p; for (let k = p; k <= end && k < c.length; k++) if (c[k] < c[t]) t = k; if (t === p) continue;
    let w = p + 1; for (let k = p + 1; k <= t; k++) if (c[k] / c[k - 1] < c[w] / c[w - 1]) w = k; let q = p + 1; while (q <= t && !(m60[q] && c[q] < m60[q])) q++; let lamp = null, rule = null; if (level?.[p] != null) { let v = 1, w = cap[level[p]] / 100; lamp = level[p] <= 1 ? p : null; for (let k = p + 1; k <= t; k++) { v *= 1 + (c[k] / c[k - 1] - 1) * w; const x = cap[level[k]] / 100; if (x !== w) { v *= 1 - Math.abs(x - w) * cost; w = x; } if (lamp == null && level[k] <= 1) lamp = k; } rule = r1((v - 1) * 100); } const d = i => tw[i][0], pc = (a, b) => r1((b / a - 1) * 100), step = Math.max(1, Math.ceil((t - p + 1) / 90)), path = []; for (let k = p; k < t; k += step) path.push(r1((c[k] / c[p] - 1) * 100)); path.push(pc(c[p], c[t]));
    out.push({ id: e.id, name: e.name, top: [d(p), Math.round(c[p])], low: [d(t), Math.round(c[t])], fall: pc(c[p], c[t]), days: gapDays(d(p), d(t)), worst: [d(w), pc(c[w - 1], c[w])], back: r < c.length ? [d(r), gapDays(d(t), d(r))] : null, need: pc(c[t], c[p]), m60: q <= t ? [d(q), pc(c[p], c[q])] : null, lamp: lamp == null ? null : [d(lamp), pc(c[p], c[lamp]), level[lamp]], rule, now: r < c.length ? null : pc(c[p], c.at(-1)), path, other: Object.fromEntries(BESIDE.map(([k]) => { const a = closeAt(src[k], d(p)), b = closeAt(src[k], d(t)); return [k, a && b ? pc(a, b) : null]; }).filter(x => x[1] != null)) });
  }
  return out;
}

// ── 不同的情況，什麼會漲、什麼會跌 ──
// 同一種情況也會有不同結果，所以每一種都附真實的一段期間，由程式算漲跌。from 是事情發生前最後一個收盤
export const CASES = [
  { id: 'cash', name: '大家搶現金', from: '2020-03-09', to: '2020-03-19', what: '市場急跌、有人被迫賣東西換錢。這時連黃金和公債都會被賣掉，通常只有美元會漲。', when: '2020 年疫情，最慌的 10 天' },
  { id: 'qe', name: '央行放水', from: '2020-03-23', to: '2020-12-31', what: '央行大量買債券、把錢放進市場。股票、黃金、比特幣常一起漲，美元變弱。債券多半在宣布之前就先漲完了。', when: '2020 年美國宣布無限量買債之後' },
  { id: 'cut1', name: '降息：景氣還行', from: '2019-07-31', to: '2019-12-31', what: '景氣沒有壞，央行先降息預防。通常對股票有利。', when: '2019 年的預防性降息' },
  { id: 'cut2', name: '降息：景氣變壞', from: '2007-09-18', to: '2008-03-17', what: '公司開始賺不到錢，央行才趕著降息。股票照樣跌，公債和黃金比較好。所以降息不一定是好消息，要看為什麼降。', when: '2007 年第一次降息之後的半年' },
  { id: 'hike', name: '快速升息', from: '2022-03-16', to: '2022-10-25', what: '利率拉高，錢變貴。股票、債券、黃金可能一起跌，只有美元強。這種時候「股債配置」保護不了你。', when: '2022 年美國開始升息，到台股最低點' },
  { id: 'hold', name: '利率停在高點', from: '2023-07-26', to: '2024-07-10', what: '不再升了，市場開始等降息。只要景氣沒壞，股票通常不差。', when: '2023 年最後一次升息，到隔年 7 月' },
  { id: 'war', name: '戰爭爆發', from: '2022-02-23', to: '2022-03-08', what: '原油和黃金先漲、股票先跌。影響多半只有幾個星期，除非油價一直下不來。', when: '2022 年烏俄戰爭開打的前兩週' },
  { id: 'bust', name: '經濟衰退', from: '2008-01-02', to: '2008-12-31', what: '公司獲利大減，股票和原油跌最多；錢躲進美國公債。', when: '2008 年整年' },
];
export const CASE_COLS = [['TWII', '台股'], ['IEF', '美債'], ['GOLD', '黃金'], ['DXY', '美元'], ['OIL', '原油'], ['BTC', '比特幣']];
// 收盤到收盤的漲跌（%）。那天沒開市就用前一個收盤；資料還沒開始的留空白
const closeAt = (b, d) => { if (!b?.length || b[0][0] > d) return null; let lo = 0, hi = b.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (b[m][0] <= d) lo = m; else hi = m - 1; } return gapDays(b[lo][0], d) > 10 ? null : b[lo][4]; };
export const cases = (tw, src) => CASES.map(x => ({ id: x.id, r: CASE_COLS.map(([k]) => { const b = k === 'TWII' ? tw : src[k], p = closeAt(b, x.from), q = closeAt(b, x.to); return p && q ? r1((q / p - 1) * 100) : null; }) }));
