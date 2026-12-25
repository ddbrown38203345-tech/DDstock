// 大盤紅綠燈、大跌／大漲徵兆與水位建議。規則固定寫死、不事後調參，並用歷史檢驗每一條規則到底有沒有用。
import { sma, rsi, atr, volatility, highest, clamp } from './indicators.js';

const sum = (a, i, n) => { let s = 0, k = 0; for (let j = Math.max(0, i - n + 1); j <= i; j++) if (a?.[j] != null) { s += a[j]; k++; } return k >= n * 0.8 ? s : null; };
const pctChg = (a, i, n) => a?.[i] != null && a?.[i - n] ? (a[i] / a[i - n] - 1) * 100 : null;
const f1 = (v, d = 1) => v == null ? '—' : (v > 0 ? '+' : '') + v.toFixed(d);
const carry = a => { let p = null; return (a || []).map(v => v == null ? p : (p = v)); };

// M：以台股交易日對齊的陣列。缺少的序列可省略，相關規則會顯示「無資料」並從分數中排除。
export function series(M) {
  const c = M.close, s = { ...M };
  s.ma5 = sma(c, 5); s.ma20 = sma(c, 20); s.ma60 = sma(c, 60); s.ma240 = sma(c, 240);
  s.rsi = rsi(c); s.atr = atr(M.high, M.low, c); s.v20 = volatility(c, 20); s.v120 = volatility(c, 120); s.hh60 = highest(M.high, 60);
  const has = a => a?.some(v => v != null);
  if (has(M.sox)) { s.sox = carry(M.sox); const z = s.sox.map(v => v ?? 0); s.sox20 = sma(z, 20); s.sox60 = sma(z, 60); s.soxhh = highest(z, 60); } else s.sox = null;
  s.vix = has(M.vix) ? carry(M.vix) : null; s.twd = has(M.twd) ? carry(M.twd) : null;
  for (const k of ['amount', 'foreign', 'margin', 'futOI', 'breadth']) s[k] = has(M[k]) ? M[k] : null;
  if (s.margin) s.margin = carry(s.margin); if (s.futOI) s.futOI = carry(s.futOI);
  s.fr = n => i => { const a = s.foreign && s.amount ? sum(s.foreign, i, n) : null, b = a == null ? null : sum(s.amount, i, n); return a == null || !b ? null : a / b * 100; };
  s.fr5 = c.map((_, i) => s.fr(5)(i)); s.fr20 = c.map((_, i) => s.fr(20)(i));
  s.futPct = s.futOI ? c.map((_, i) => { if (i < 250 || s.futOI[i - 249] == null) return null; let n = 0; for (let j = i - 249; j <= i; j++) if (s.futOI[j] <= s.futOI[i]) n++; return n / 250 * 100; }) : null;
  s.dist = s.amount ? c.map((_, i) => { if (i < 26 || s.amount[i - 25] == null) return null; let n = 0; for (let j = i - 24; j <= i; j++) if (c[j] / c[j - 1] - 1 <= -0.005 && s.amount[j] > s.amount[j - 1]) n++; return n; }) : null;
  return s;
}

const all = (...v) => v.every(x => x != null);
export const SIGNALS = [
  // ── 大跌前常見的徵兆 ──
  { id: 'below60', side: 'risk', name: '指數跌破季線', why: '季線是近三個月所有人的平均成本，跌破代表多數人套牢，反彈容易遇到賣壓。', on: (s, i) => all(s.ma60[i]) ? s.close[i] < s.ma60[i] : null, val: (s, i) => `距季線 ${f1((s.close[i] / s.ma60[i] - 1) * 100)}%` },
  { id: 'bear', side: 'risk', name: '均線空頭排列', why: '月線在季線下方，而且季線往下彎：中期趨勢已經轉弱。', on: (s, i) => all(s.ma60[i], s.ma60[i - 10]) ? s.ma20[i] < s.ma60[i] && s.ma60[i] < s.ma60[i - 10] : null, val: (s, i) => `季線 10 日 ${f1((s.ma60[i] / s.ma60[i - 10] - 1) * 100)}%` },
  { id: 'hot', side: 'risk', name: '漲過頭（距季線超過 10%）', why: '離平均成本太遠，獲利了結的人多，追高的勝算變差。', on: (s, i) => all(s.ma60[i]) ? s.close[i] / s.ma60[i] > 1.10 : null, val: (s, i) => `距季線 ${f1((s.close[i] / s.ma60[i] - 1) * 100)}%` },
  { id: 'dist', side: 'risk', name: '出貨日密集', why: '25 天內有 5 天以上「下跌而且量比前一天大」，像是大戶趁有人接時在賣。', on: (s, i) => s.dist?.[i] == null ? null : s.dist[i] >= 5, val: (s, i) => `25 日內 ${s.dist[i]} 天` },
  { id: 'fsell', side: 'risk', name: '外資持續賣超', why: '近 20 日外資淨賣超占大盤成交 2.5% 以上，資金正在撤出。', on: (s, i) => s.fr20[i] == null ? null : s.fr20[i] < -2.5, val: (s, i) => `20 日占成交 ${f1(s.fr20[i])}%` },
  { id: 'fut', side: 'risk', name: '外資期貨偏空', why: '外資台指期淨部位落在近一年最空的 20%，代表他們在避險或看跌。', on: (s, i) => s.futPct?.[i] == null ? null : s.futPct[i] <= 20, val: (s, i) => `淨部位 ${Math.round(s.futOI[i]).toLocaleString()} 口` },
  { id: 'margin', side: 'risk', name: '指數跌、融資卻增加', why: '散戶借錢往下接，之後若續跌會引發斷頭賣壓。', on: (s, i) => { const m = pctChg(s.margin, i, 20), p = pctChg(s.close, i, 20); return all(m, p) ? m > 2 && p < 0 : null; }, val: (s, i) => `融資 20 日 ${f1(pctChg(s.margin, i, 20))}%` },
  { id: 'soxweak', side: 'risk', name: '費半跌破季線', why: '台股半導體權重很高，費城半導體轉弱時台股通常跟著弱。', on: (s, i) => s.sox?.[i] && s.sox60[i] ? s.sox[i] < s.sox60[i] : null, val: (s, i) => `費半距季線 ${f1((s.sox[i] / s.sox60[i] - 1) * 100)}%` },
  { id: 'vix', side: 'risk', name: '恐慌指數偏高（VIX > 25）', why: '美股選擇權市場正在為大波動付保險費。', on: (s, i) => s.vix?.[i] == null ? null : s.vix[i] > 25, val: (s, i) => `VIX ${s.vix[i].toFixed(1)}` },
  { id: 'twd', side: 'risk', name: '台幣快速貶值', why: '20 日貶值超過 1.5%，常伴隨外資匯出。', on: (s, i) => { const v = pctChg(s.twd, i, 20); return v == null ? null : v > 1.5; }, val: (s, i) => `美元兌台幣 20 日 ${f1(pctChg(s.twd, i, 20))}%` },
  { id: 'narrow', side: 'risk', name: '只剩權值股在撐', why: '指數接近高點，但站上季線的股票不到 45%：漲勢不健康。', on: (s, i) => s.breadth?.[i] == null ? null : s.close[i] > s.hh60[i] * 0.97 && s.breadth[i] < 45, val: (s, i) => `站上季線 ${s.breadth[i].toFixed(0)}%` },
  { id: 'vol', side: 'risk', name: '波動突然放大', why: '近 20 日波動是平常的 1.5 倍以上，大漲大跌都容易出現，部位要縮小。', on: (s, i) => all(s.v20[i], s.v120[i]) ? s.v20[i] > s.v120[i] * 1.5 : null, val: (s, i) => `${(s.v20[i] / s.v120[i]).toFixed(1)} 倍` },
  // ── 轉強／大漲前常見的徵兆 ──
  { id: 'above20', side: 'bull', name: '站上月線且月線往上', why: '短期買盤占上風，是最基本的多方條件。', on: (s, i) => all(s.ma20[i], s.ma20[i - 5]) ? s.close[i] > s.ma20[i] && s.ma20[i] > s.ma20[i - 5] : null, val: (s, i) => `距月線 ${f1((s.close[i] / s.ma20[i] - 1) * 100)}%` },
  { id: 'golden', side: 'bull', name: '月線剛穿越季線', why: '10 天內出現黃金交叉，中期趨勢可能翻多。', on: (s, i) => all(s.ma60[i], s.ma60[i - 10]) ? s.ma20[i] > s.ma60[i] && s.ma20[i - 10] <= s.ma60[i - 10] : null, val: (s, i) => `月線距季線 ${f1((s.ma20[i] / s.ma60[i] - 1) * 100)}%` },
  { id: 'oversold', side: 'bull', name: '超賣後止跌', why: '10 天內 RSI 曾低於 30，且已站回 5 日線：恐慌賣壓可能告一段落。', on: (s, i) => { if (!all(s.rsi[i - 10])) return null; let low = false; for (let j = i - 10; j <= i; j++) low ||= s.rsi[j] < 30; return low && s.close[i] > s.ma5[i]; }, val: (s, i) => `RSI ${s.rsi[i].toFixed(0)}` },
  { id: 'fbuy', side: 'bull', name: '外資持續買超', why: '近 20 日外資淨買超占大盤成交 2.5% 以上，大資金在進場。', on: (s, i) => s.fr20[i] == null ? null : s.fr20[i] > 2.5, val: (s, i) => `20 日占成交 ${f1(s.fr20[i])}%` },
  { id: 'fturn', side: 'bull', name: '外資由賣轉買', why: '20 日還是賣超，但最近 5 日已轉為買超。', on: (s, i) => all(s.fr20[i], s.fr5[i]) ? s.fr20[i] < -0.5 && s.fr5[i] > 1 : null, val: (s, i) => `5 日占成交 ${f1(s.fr5[i])}%` },
  { id: 'flush', side: 'bull', name: '融資大減、籌碼洗清', why: '融資 20 日減少超過 8%，且指數已站回 5 日線：不穩定的籌碼多半已出場。', on: (s, i) => { const m = pctChg(s.margin, i, 20); return m == null ? null : m < -8 && s.close[i] > s.ma5[i]; }, val: (s, i) => `融資 20 日 ${f1(pctChg(s.margin, i, 20))}%` },
  { id: 'soxhigh', side: 'bull', name: '費半創 60 日新高', why: '半導體風向球領先走強。', on: (s, i) => s.sox?.[i] && s.soxhh[i] ? s.sox[i] >= s.soxhh[i] * 0.995 : null, val: (s, i) => `費半 20 日 ${f1(pctChg(s.sox, i, 20))}%` },
  { id: 'vixdown', side: 'bull', name: '恐慌快速退潮', why: 'VIX 曾高於 25，現在已從 20 日高點回落三成以上。', on: (s, i) => { if (!s.vix || s.vix[i - 19] == null) return null; let hi = 0; for (let j = i - 19; j <= i; j++) hi = Math.max(hi, s.vix[j]); return hi > 25 && s.vix[i] < hi * 0.7; }, val: (s, i) => `VIX ${s.vix[i].toFixed(1)}` },
  { id: 'thrust', side: 'bull', name: '上漲股票快速變多', why: '站上季線的股票 20 日內從三成以下回到五成以上，是全面性的買盤。', on: (s, i) => { if (s.breadth?.[i] == null || s.breadth[i - 19] == null) return null; let lo = 100; for (let j = i - 19; j <= i; j++) lo = Math.min(lo, s.breadth[j] ?? 100); return lo < 30 && s.breadth[i] > 50; }, val: (s, i) => `站上季線 ${s.breadth[i].toFixed(0)}%` },
  { id: 'breakout', side: 'bull', name: '帶量創 60 日新高', why: '突破前高而且量能放大，代表有新的錢進來。', on: (s, i) => { if (!s.amount || i < 60) return null; const a = sum(s.amount, i, 20); return a == null || s.amount[i] == null ? null : s.high[i] >= s.hh60[i] && s.close[i] > s.close[i - 1] && s.amount[i] > a / 20 * 1.1; }, val: (s, i) => `距 60 日高 ${f1((s.close[i] / s.hh60[i] - 1) * 100)}%` },
];

export const BLOCKS = [
  { id: 'trend', name: '趨勢', w: 40, tip: '指數和月線、季線、年線的關係' },
  { id: 'intl', name: '國際', w: 20, tip: '費半、VIX、台幣' },
  { id: 'money', name: '外資', w: 15, tip: '外資 5 日與 20 日買賣超占大盤成交比重' },
  { id: 'breadth', name: '廣度', w: 15, tip: '全市場股票中站上季線的比例' },
  { id: 'chips', name: '籌碼', w: 10, tip: '外資期貨部位與散戶融資' },
];
const map = (v, lo, hi) => clamp((v - lo) / (hi - lo) * 100, 0, 100);
const wavg = p => { const q = p.filter(([v]) => v != null), w = q.reduce((s, [, x]) => s + x, 0); return w ? q.reduce((s, [v, x]) => s + v * x, 0) / w : null; };

export function blocksAt(s, i) {
  if (s.ma240[i] == null || s.ma60[i - 10] == null) return null;
  const c = s.close[i], b = {};
  b.trend = (c > s.ma20[i] ? 20 : 0) + (s.ma20[i] > s.ma60[i] ? 20 : 0) + (c > s.ma60[i] ? 25 : 0) + (c > s.ma240[i] ? 20 : 0) + (s.ma60[i] > s.ma60[i - 10] ? 15 : 0);
  const tw = pctChg(s.twd, i, 20);
  b.intl = wavg([[s.sox?.[i] && s.sox60[i] ? (s.sox[i] > s.sox60[i] ? 100 : 0) : null, 40], [s.sox?.[i] && s.sox20[i] ? (s.sox[i] > s.sox20[i] ? 100 : 0) : null, 20], [s.vix?.[i] == null ? null : map(-s.vix[i], -30, -14), 25], [tw == null ? null : map(-tw, -2, 2), 15]]);
  b.money = wavg([[s.fr20[i] == null ? null : map(s.fr20[i], -4, 4), 60], [s.fr5[i] == null ? null : map(s.fr5[i], -6, 6), 40]]);
  b.breadth = s.breadth?.[i] == null ? null : map(s.breadth[i], 20, 70);
  const m = pctChg(s.margin, i, 20), p = pctChg(s.close, i, 20);
  b.chips = wavg([[s.futPct?.[i] ?? null, 60], [m == null ? null : (m > 2 && p < 0 ? 0 : m > 10 ? 25 : m < -5 && p > 0 ? 90 : 55), 40]]);
  return b;
}
export function scoreAt(s, i) { const b = blocksAt(s, i); return b && { blocks: b, score: wavg(BLOCKS.map(x => [b[x.id], x.w])) }; }

export const LEVELS = [
  { id: 'red', name: '紅燈', title: '防守', act: '不要新買進，反彈先減碼', max: 10 },
  { id: 'orange', name: '橘燈', title: '減碼觀望', act: '只留最強的，跌破停損就走', max: 30 },
  { id: 'yellow', name: '黃燈', title: '小量試單', act: '挑條件好的小買，分批、設停損', max: 55 },
  { id: 'green', name: '綠燈', title: '可以分批進場', act: '順勢持有，分批買、不追高', max: 80 },
];
// 降級立即生效、升級要連續 3 天達標，避免來回巴
export function levels(s) {
  const out = new Array(s.close.length).fill(null), sc = new Array(s.close.length).fill(null); let cur = null, up = 0;
  for (let i = 0; i < s.close.length; i++) {
    const r = scoreAt(s, i); if (!r) continue; sc[i] = r.score;
    let lv = r.score >= 65 ? 3 : r.score >= 50 ? 2 : r.score >= 35 ? 1 : 0;
    if (s.close[i] < s.ma60[i] && s.ma20[i] < s.ma60[i]) lv = Math.min(lv, 1);
    if (s.close[i] < s.ma240[i] && s.ma60[i] < s.ma60[i - 10]) lv = 0;
    if (cur == null || lv < cur) { cur = lv; up = 0; } else if (lv > cur) { if (++up >= 3) { cur = lv; up = 0; } } else up = 0;
    out[i] = cur;
  }
  return { level: out, score: sc };
}

// 每條規則的歷史成績，和平常比。
// 下跌徵兆：出現後 20 天內最深跌超過 5% 的機率；轉強徵兆：20 天後上漲、而且中途沒跌超過 5% 的機率
export function signalStats(s, { h = 20, move = 0.05 } = {}) {
  const n = s.close.length, dn = [], up = [], ret = [];
  for (let i = 0; i + h < n; i++) { let lo = Infinity; for (let j = i + 1; j <= i + h; j++) lo = Math.min(lo, s.close[j]); dn[i] = lo / s.close[i] - 1 <= -move; ret[i] = s.close[i + h] / s.close[i] - 1; up[i] = ret[i] > 0 && !dn[i]; }
  return Object.fromEntries(SIGNALS.map(g => {
    let on = 0, hit = 0, base = 0, tot = 0, r = 0, ep = 0, last = -Infinity;
    for (let i = 245; i + h < n; i++) {
      const v = g.on(s, i); if (v == null) continue;
      const y = (g.side === 'risk' ? dn : up)[i]; tot++; if (y) base++;
      if (v) { on++; r += ret[i]; if (y) hit++; if (i - last >= h) { ep++; last = i; } }
    }
    if (!tot || on < 20) return [g.id, { ok: false, ep }];
    const p = hit / on, b = base / tot, lift = p / b;
    return [g.id, { ok: true, days: on, ep, p, base: b, lift, ret: r / on * 100, grade: ep < 8 ? '樣本少' : (g.side === 'risk' ? lift : (1 - b) / (1 - p)) >= 1.2 ? '有參考性' : lift >= 1.05 ? '略有參考性' : '單看不準' }];
  }));
}

// 各燈號之後 20 天的實際結果
export function levelStats(s, lv, { h = 20, move = 0.05 } = {}) {
  return LEVELS.map((L, k) => { let n = 0, r = 0, d = 0; for (let i = 0; i + h < s.close.length; i++) if (lv[i] === k) { let lo = Infinity; for (let j = i + 1; j <= i + h; j++) lo = Math.min(lo, s.close[j]); n++; r += s.close[i + h] / s.close[i] - 1; if (lo / s.close[i] - 1 <= -move) d++; } return { id: L.id, name: L.name, max: L.max, days: n, ret: n ? r / n * 100 : null, fall: n ? d / n : null }; });
}

// 依紅綠燈調整持股水位 vs 一直抱著，看風控到底換到什麼
export function backtest(s, lv, { cost = 0.003, from = 0 } = {}) {
  const st = Math.max(from, lv.findIndex(v => v != null)), out = []; let a = 1, b = 1, pa = 1, pb = 1, da = 0, db = 0, w = LEVELS[lv[st]].max / 100, turn = 0, expo = 0;
  const yr = {};
  for (let i = st + 1; i < s.close.length; i++) {
    const r = s.close[i] / s.close[i - 1] - 1, y = s.date[i].slice(0, 4), a0 = a, b0 = b;
    a *= 1 + r * w; b *= 1 + r; expo += w;
    const nw = LEVELS[lv[i]].max / 100; if (nw !== w) { a *= 1 - Math.abs(nw - w) * cost; turn += Math.abs(nw - w); w = nw; }
    pa = Math.max(pa, a); pb = Math.max(pb, b); da = Math.min(da, a / pa - 1); db = Math.min(db, b / pb - 1);
    yr[y] ??= [1, 1]; yr[y][0] *= a / a0; yr[y][1] *= b / b0;
    if ((i - st) % 5 === 0 || i === s.close.length - 1) out.push([s.date[i], +a.toFixed(4), +b.toFixed(4)]);
  }
  const years = (s.close.length - 1 - st) / 245, cagr = v => (v ** (1 / years) - 1) * 100;
  return { from: s.date[st], years: +years.toFixed(1), rule: { cagr: cagr(a), mdd: da * 100 }, hold: { cagr: cagr(b), mdd: db * 100 }, avgExposure: expo / (s.close.length - 1 - st) * 100, turnsPerYear: turn / years, yearly: Object.entries(yr).map(([y, [p, q]]) => [y, (p - 1) * 100, (q - 1) * 100]), curve: out };
}
