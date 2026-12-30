// 策略教室的成績單：把每一條 K 線規則、每一種型態，用全部上市櫃普通股近十年的還原日線重跑一次。
// 純計算、亂數固定，同樣的輸入一定得到同樣的結果。只有現在還掛牌的股票，已經下市的不在裡面，所以會比真實情況樂觀一點。
import { sma, highest, lowest, mean, volatility } from '../web/core/indicators.js';
import { prep, RULES, PATTERNS, SAYINGS, trades, shut, tally, losing, grade, patGrade, LIQ, START, BUY, SELL } from '../web/core/strategy.js';
import { LEVELS } from '../web/core/market.js';
import { chipLevel } from '../web/core/stock.js';
import { SPANS, stateAt } from '../web/core/span.js';

const DAYS = 2460, STEP = 5, HOLD = 10, YEAR = 245, H = [5, 10, 20], RH = [1, 5, 20], TOP = 20, CAP = LEVELS.map(l => l.max / 100);
export const RANKS = ['up', 'dn', 'amt', 'vr', 'm20', 'hi', 'lo', 'f', 't'];
const dice = seed => () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const WAYS3 = ['up', 'hot', 'side', 'dn'];
const net = (a, b) => b * (1 - SELL) / (a * (1 + BUY)) - 1, pct = (v, d = 2) => v == null || !Number.isFinite(v) ? null : Math.round(v * 100 * 10 ** d) / 10 ** d;
const at = (a, q) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * q))]; };
// 以月為單位算平均差距的可信度：同一個月的訊號常常一起漲跌，不能當成各自獨立
function trust(rows) { const m = {}; for (const [k, v] of rows) (m[k] ??= []).push(v); const a = Object.values(m).filter(l => l.length >= 3).map(mean); if (a.length < 12) return null; const u = mean(a), sd = Math.sqrt(mean(a.map(v => (v - u) ** 2))); return sd ? u / sd * Math.sqrt(a.length) : null; }

// dates：大盤交易日；lv：每天的燈號（0 紅～3 綠）
export function lab(dates, lv = []) {
  const W = Math.min(dates.length, DAYS), off = dates.length - W, day = dates.slice(off), pos = new Map(day.map((d, i) => [d, i])), last = W - 1, L = day.map((_, i) => lv[off + i] ?? null);
  const S = [], el = day.map(() => []), R = Object.fromEntries(RULES.map(r => [r.id, { t: [], none: [], tight: [], late: [], now: [] }])), CUT = { now: [], late: [] }, SHAPES = [...PATTERNS, ...SAYINGS], P = Object.fromEntries(SHAPES.map(p => [p.id, { hits: [], now: [] }]));
  const sum = H.map(() => new Float64Array(W)), cnt = H.map(() => new Float64Array(W)), up = H.map(() => new Float64Array(W));

  // 排行榜：每天收盤的前 TOP 名，隔天開盤買之後怎樣。一開盤就漲停的買不到，另外計算
  // 法人的歷史是從成交大的股票開始補的，所以法人的榜只和「同樣有法人資料的股票」比，不然會高估
  const RK = Object.fromEntries(RANKS.map(k => [k, day.map(() => [])])), base = () => RH.map(() => [new Float64Array(W), new Float64Array(W), new Float64Array(W)]), RB = base(), RI = base(), CV = Object.fromEntries([-2, -1, 0, 1, 2].map(k => [k, []])); // CV：籌碼一句話（大買～大賣）的每一次
  const put = (k, d, v, r) => { const l = RK[k][d]; if (l.length < TOP) l.push([v, r]); else if (v > l[TOP - 1][0]) l[TOP - 1] = [v, r]; else return; for (let j = l.length - 1; j > 0 && l[j][0] > l[j - 1][0]; j--) [l[j], l[j - 1]] = [l[j - 1], l[j]]; };

  // 短中長期：每一種趨勢出現之後的報酬、賺錢比例，和中途有沒有跌超過 dip%。每天各自加總，才能和同一天所有股票比
  const HZ = SPANS.map(() => WAYS3.map(() => Array.from({ length: 4 }, () => new Float64Array(W))));
  function horizon(x, g, ok) {
    SPANS.forEach((Q, h) => {
      const H = Q.hold, q = []; let head = 0, end = 0; // q：之後 H 天裡最低價的候選，由小到大
      for (let i = START; i + H < x.n; i++) {
        for (end = Math.max(end, i + 1); end <= i + H; end++) { while (q.length > head && x.l[q[q.length - 1]] >= x.l[end]) q.pop(); q.push(end); } while (q[head] <= i) head++;
        if (g[i] < 0 || !ok(i) || !(x.o[i + 1] > 0) || shut(x, i + 1)) continue; const s = WAYS3.indexOf(stateAt(x, i, Q)); if (s < 0) continue;
        const t = HZ[h][s], d = g[i], r = x.c[i + H] / x.o[i + 1] - 1; t[0][d] += r; t[1][d]++; if (r > 0) t[2][d]++; if (x.l[q[head]] / x.o[i + 1] - 1 <= -Q.dip / 100) t[3][d]++;
      }
    });
  }
  // 每一段、每一種趨勢：[平均, 平常, 賺錢比例, 平常, 中途大跌的比例, 平常, 次數, 可信度 t]。抱得越久，前後幾個月的結果重疊越多，可信度要打折
  function horizons() {
    return Object.fromEntries(SPANS.map((Q, h) => [Q.k, Object.fromEntries(WAYS3.map((k, s) => {
      const z = [0, 0, 0, 0, 0, 0, 0], by = {}; for (let d = 0; d < W; d++) { const t = HZ[h][s], c = t[1][d]; if (!c) continue; const sum = j => HZ[h].reduce((a, y) => a + y[j][d], 0), all = sum(1); if (all < 20) continue; const b = [0, 2, 3].map(j => sum(j) / all); [0, 2, 3].forEach((j, m) => { z[m * 2] += t[j][d]; z[m * 2 + 1] += b[m] * c; }); z[6] += c; const m = by[day[d].slice(0, 7)] ??= [0, 0]; m[0] += t[0][d] - b[0] * c; m[1] += c; }
      if (z[6] < 300) return [k, null]; const t = trust(Object.entries(by).filter(([, v]) => v[1] >= 3).flatMap(([m, v]) => Array(3).fill([m, v[0] / v[1]]))); return [k, [pct(z[0] / z[6]), pct(z[1] / z[6]), ...[2, 3, 4, 5].map(j => pct(z[j] / z[6], 0)), z[6], t == null ? null : Math.round(t / Math.sqrt(Math.max(1, Q.hold / 21)) * 10) / 10]];
    }).filter(x => x[1]))]));
  }

  // 一次餵一檔：adj 還原後日線、raw 原始日線（算成交金額）、e 已經算好的指標、on 掛牌日（之前是興櫃，沒有漲跌幅限制，不算）、inst 法人買賣超 [[日期, 外資股數, 投信股數], …]
  function add(id, adj, raw, e, { on = '', name = id, inst = null } = {}) {
    if (adj.length < START + 60) return; const x = prep(adj, e), liq = sma(raw.map(b => b[4] * b[5]), 20), ok = i => liq[i] >= LIQ && x.d[i] >= on, q = S.length, g = x.d.map(d => pos.get(d) ?? -1), o = new Float32Array(W), c = new Float32Array(W);
    for (let i = 0; i < x.n; i++) if (g[i] >= 0) { o[g[i]] = x.o[i]; c[g[i]] = x.c[i]; } for (let d = 1; d < W; d++) if (!c[d]) c[d] = c[d - 1];
    // 選股用的特徵，每 5 天留一次
    const v120 = volatility(x.c, 120), top = highest(x.c, 240), f = {}; for (let i = START; i < x.n; i++) if (g[i] >= 0 && ((last - g[i]) % STEP === 0) && ok(i) && (!on || x.d[i - 60] >= on)) f[g[i]] = [v120[i], x.c[i] / top[i], x.c[i] > x.m60[i] ? 1 : 0, x.c[i] / x.c[i - 120] - 1];
    S.push({ id, name, o, c, f, amt: liq[x.n - 1] || 0, end: g[x.n - 1] === last });
    for (let i = START; i < x.n; i++) { if (g[i] < 0 || !ok(i)) continue; el[g[i]].push(q); H.forEach((h, k) => { if (i + h < x.n && x.o[i + 1] > 0 && !shut(x, i + 1)) { const r = x.c[i + h] / x.o[i + 1] - 1; sum[k][g[i]] += r; cnt[k][g[i]]++; if (r > 0) up[k][g[i]]++; } }); }
    horizon(x, g, ok);
    const I = inst?.length ? new Map(inst.map((r, k) => [r[0], k])) : null, bot = lowest(x.c, 240); for (let i = START; i < x.n; i++) {
      if (g[i] < 0 || !ok(i)) continue; const d = g[i], open = x.o[i + 1], no = !(open > 0) || shut(x, i + 1) || open / x.c[i] - 1 >= 0.095, r = i + 1 >= x.n ? null : no ? 0 : RH.map(h => i + h < x.n ? x.c[i + h] / open - 1 : null), money = raw[i][4] * raw[i][5], chg = x.c[i] / x.c[i - 1] - 1, j = I?.get(x.d[i]), p = j == null ? null : inst[j];
      if (r) for (const B of p ? [RB, RI] : [RB]) RH.forEach((_, k) => { if (r[k] == null) return; B[k][0][d] += r[k]; B[k][1][d]++; if (r[k] > 0) B[k][2][d]++; });
      if (chg > 0) put('up', d, chg, r); if (chg < 0) put('dn', d, -chg, r); put('amt', d, money, r); if (x.va[i - 1] > 0) put('vr', d, x.v[i] / x.va[i - 1], r); put('m20', d, x.c[i] / x.c[i - 20] - 1, r); if (x.c[i] >= top[i]) put('hi', d, money, r); if (x.c[i] <= bot[i]) put('lo', d, money, r);
      if (r && p && j >= 4 && inst[j - 4][0] === x.d[i - 4]) { let net = 0, vol = 0; for (let k = 0; k < 5; k++) { net += inst[j - k][1] + inst[j - k][2]; vol += raw[i - k][5]; } const lv = vol > 0 ? chipLevel(net / vol * 100) : null; if (lv != null) CV[lv].push([d, r]); }
      if (p) { if (p[1] > 0) put('f', d, p[1] * raw[i][4], r); if (p[2] > 0) put('t', d, p[2] * raw[i][4], r); }
    }
    for (const r of RULES) {
      const z = R[r.id], inn = new Uint8Array(x.n), out = new Uint8Array(x.n); for (let i = START; i < x.n; i++) { if (ok(i) && r.in(x, i)) inn[i] = 1; if (r.out(x, i)) out[i] = 1; } const fast = { in: (_, i) => inn[i], out: (_, i) => out[i], ...(r.plan && { plan: (_, i) => r.plan(x, i) }) };
      for (const t of trades(x, fast)) { if (t.wait) { if (g[t.sig] === last) z.now.push(q); continue; } if (g[t.i] < 0 || g[t.x] < 0 || t.open) continue; z.t.push({ q, a: g[t.i], b: g[t.x], p0: t.p0, p1: t.p1, r: t.r, s: t.why === '停損' }); if (t.why === '停損') CUT.now.push(t.r); }
      for (const [k, stop] of [['none', 0], ['tight', 0.08]]) for (const t of trades(x, fast, { stop })) if (!t.wait && !t.open) z[k].push(t.r);
      for (const t of trades(x, fast, { late: true })) if (!t.wait && !t.open) { z.late.push(t.r); if (t.why === '停損') CUT.late.push(t.r); }
    }
    for (let i = START; i < x.n; i++) { if (g[i] < 0 || !ok(i) || !x.atr[i - 1] || i + 1 < x.n && shut(x, i + 1)) continue; for (const p of SHAPES) if (p.at(x, i)) { P[p.id].hits.push([g[i], ...H.map(h => i + h < x.n ? x.c[i + h] / x.o[i + 1] - 1 : null)]); if (g[i] === last) P[p.id].now.push(q); } }
  }

  // 最多同時 HOLD 檔、每檔各放一份資金，訊號太多就隨機挑，跑很多次看運氣好壞差多少。light：照燈號限制總水位
  function book(T, { runs = 30, light = false } = {}) {
    const by = Array.from({ length: W }, () => []); for (const t of T) by[t.a].push(t); const d0 = Math.min(W - 2, START + 1), res = [];
    for (let k = 0; k < runs; k++) {
      const rnd = dice(97 + k * 7919); let cash = 1, hand = [], peak = 1, mdd = 0, eq = 1;
      for (let d = d0; d < W; d++) {
        let held = 0; const keep = []; for (const p of hand) { if (p.t.b <= d) cash += p.n * p.t.p1 * (1 - SELL); else { keep.push(p); held += p.n * S[p.t.q].c[d - 1]; } } hand = keep; eq = cash + held; const room = light ? CAP[L[d - 1] ?? 1] : 1;
        if (by[d].length && hand.length < HOLD) { const c = by[d].map(t => [rnd(), t]).sort((a, b) => a[0] - b[0]); for (const [, t] of c) { if (hand.length >= HOLD) break; if (hand.some(p => p.t.q === t.q)) continue; const w = Math.min(eq / HOLD, cash / (1 + BUY), eq * room - held); if (w < eq / HOLD / 2) break; cash -= w * (1 + BUY); held += w; hand.push({ t, n: w / t.p0 }); } }
        eq = cash; for (const p of hand) eq += p.n * S[p.t.q].c[d]; if (eq > peak) peak = eq; if (eq / peak - 1 < mdd) mdd = eq / peak - 1;
      }
      res.push([eq ** (YEAR / (W - d0)) - 1, mdd]);
    }
    const col = k => res.map(r => r[k]); return { cagr: [0.5, 0.1, 0.9].map(q => pct(at(col(0), q), 1)), mdd: pct(at(col(1), 0.5), 1) };
  }

  function rule(r, etf) {
    const z = R[r.id], T = z.t, rnd = dice(7), rows = [], half = START + (W - START) / 2, H1 = [], H2 = [], E = []; let base = 0, bn = 0;
    for (const t of T) {
      const pool = el[t.a - 1] || []; let u = 0, m = 0; for (let k = 0; k < 6 && pool.length; k++) { const s = S[pool[Math.floor(rnd() * pool.length)]]; if (s.o[t.a] > 0 && s.o[t.b] > 0) { u += net(s.o[t.a], s.o[t.b]); m++; } }
      if (m) { base += u / m; bn++; const g = t.r - u / m; rows.push([day[t.a].slice(0, 7), g]); (t.a < half ? H1 : H2).push(g); } if (etf?.o[t.a] > 0 && etf.o[t.b] > 0) E.push(net(etf.o[t.a], etf.o[t.b]));
    }
    const a = tally(T.map(t => t.r)), edge = mean(rows.map(x => x[1])), t = trust(rows), h1 = mean(H1), h2 = mean(H2), brief = l => { const y = tally(l); return { win: pct(y.win, 0), avg: pct(y.avg), p5: pct(y.p5, 1), worst: pct(y.worst, 1) }; };
    // 舉例：近三年、成交夠大的股票裡，最接近「平均一次賺」和「平均一次賠」的那兩筆，不挑最漂亮的
    const eg = [a.up, a.dn].map((want, k) => { let b = null, bd = Infinity; for (const x of T) { const n = x.b - x.a; if (x.a < W - 3 * YEAR || n < 4 || n > 110 || S[x.q].amt < 5e8 || (k ? x.r >= 0 : x.r <= 0)) continue; const d = Math.abs(x.r - want); if (d < bd) { bd = d; b = x; } } return b && { id: S[b.q].id, name: S[b.q].name, buy: day[b.a], sell: day[b.b], r: pct(b.r, 1), stop: b.s ? 1 : 0 }; });
    return { id: r.id, n: a.n, win: pct(a.win, 0), avg: pct(a.avg), up: pct(a.up, 1), dn: pct(a.dn, 1), p5: pct(a.p5, 1), worst: pct(a.worst, 1), days: Math.round(mean(T.map(x => x.b - x.a)) || 0), lose: a.n ? losing(a.win) : null, base: pct(bn ? base / bn : null), etf: pct(mean(E)), edge: pct(edge), t: t == null ? null : Math.round(t * 10) / 10, h1: pct(h1), h2: pct(h2), grade: grade({ edge, t: t ?? NaN, h1, h2, n: a.n }), port: book(T), light: book(T, { light: true }), none: brief(z.none), tight: brief(z.tight), late: brief(z.late), lv: [0, 1, 2, 3].map(k => { const l = T.filter(t => L[t.a - 1] === k).map(t => t.r), y = tally(l); return [l.length, pct(y.win, 0), pct(y.avg)]; }), eg, now: z.now.sort((x, y) => S[y].amt - S[x].amt).map(q => S[q].id) };
  }

  function pattern(p) {
    const { hits, now } = P[p.id], o = { id: p.id, n: hits.length, now: now.sort((x, y) => S[y].amt - S[x].amt).map(q => S[q].id) };
    H.forEach((h, k) => { const a = hits.filter(x => x[k + 1] != null && cnt[k][x[0]] >= 20), up1 = mean(a.map(x => x[k + 1] > 0 ? 1 : 0)), up0 = mean(a.map(x => up[k][x[0]] / cnt[k][x[0]])), m1 = mean(a.map(x => x[k + 1])), m0 = mean(a.map(x => sum[k][x[0]] / cnt[k][x[0]])); o['d' + h] = [pct(up1, 1), pct(up0, 1), pct(m1), pct(m0)]; if (h === 10) { const t = trust(a.map(x => [day[x[0]].slice(0, 7), x[2] - sum[1][x[0]] / cnt[1][x[0]]])); o.t = t == null ? null : Math.round(t * 10) / 10; o.grade = patGrade({ side: p.side, gap: m1 - m0, t: t ?? NaN, n: a.length }); } });
    return o;
  }

  // 上榜之後：和同一天所有股票的平均比。d1、d5、d20：[平均, 平常, 賺錢比例, 平常, 可信度 t, 評價]
  const ranking = k => after(RK[k].flatMap((l, d) => l.map(x => [d, x[1]])), k === 'f' || k === 't' ? RI : RB);
  function after(list, B) {
    const o = {}, gaps = RH.map(() => []); let miss = 0, all = 0, from = '~'; const S1 = RH.map(() => [0, 0, 0, 0, 0]);
    for (const [d, r] of list) { if (r == null) continue; all++; if (!r) { miss++; continue; } if (day[d] < from) from = day[d]; RH.forEach((_, j) => { const c = B[j][1][d]; if (r[j] == null || c < 100) return; const z = S1[j], b = B[j][0][d] / c; z[0] += r[j]; z[1] += b; z[2] += r[j] > 0 ? 1 : 0; z[3] += B[j][2][d] / c; z[4]++; gaps[j].push([day[d].slice(0, 7), r[j] - b]); }); }
    if (all < 500 || !S1.every(z => z[4])) return null; RH.forEach((h, j) => { const z = S1[j], t = trust(gaps[j]), g = (z[0] - z[1]) / z[4] * 100, need = [0.1, 0.2, 0.5][j]; o['d' + h] = [pct(z[0] / z[4]), pct(z[1] / z[4]), pct(z[2] / z[4], 0), pct(z[3] / z[4], 0), t == null ? null : Math.round(t * 10) / 10, t >= 2 && g >= need ? 'good' : t <= -2 && g <= -need ? 'bad' : 'none']; });
    return { ...o, n: all, from, miss: pct(miss / all, 0) };
  }

  // 每 20 個交易日換一次股，各放一份。起點錯開四次，避免剛好挑到好日子；報酬取中間、回檔取最深
  function monthly(pick, N = 20) {
    const runs = [0, 5, 10, 15].map(sh => {
      const d0 = START + 1; let cash = 1, hand = new Map(), peak = 1, mdd = 0, turn = 0, eq = 1; const yr = {};
      for (let d = d0; d < W; d++) {
        const f = d - 1; if (((last - f) % 20 + 20) % 20 === sh) {
          const u = []; for (const s of S) { const z = s.f[f]; if (z && s.o[d] > 0) u.push({ s, vol: z[0], hi: z[1], up: z[2], mom: z[3] }); } const want = pick(u).slice(0, N).map(z => z.s), set = new Set(want); let tot = cash; for (const [s, n] of hand) tot += n * s.c[d - 1]; const each = tot / N;
          for (const [s, n] of hand) { const p = s.o[d] || s.c[d - 1], to = set.has(s) ? each : 0; if (n * p > to * 1.15) { const k = n - to / p; cash += k * p * (1 - SELL); turn += k * p / tot; if (to) hand.set(s, to / p); else hand.delete(s); } }
          for (const s of want) { const p = s.o[d], have = (hand.get(s) || 0) * p; if (have < each * 0.85) { const w = Math.min(each - have, cash / (1 + BUY)); if (w > 0) { cash -= w * (1 + BUY); hand.set(s, (hand.get(s) || 0) + w / p); } } }
        }
        eq = cash; for (const [s, n] of hand) eq += n * s.c[d]; peak = Math.max(peak, eq); mdd = Math.min(mdd, eq / peak - 1); yr[day[d].slice(0, 4)] = eq;
      }
      return { eq, mdd, turn, yr, cagr: eq ** (YEAR / (W - d0)) - 1 };
    }).sort((a, b) => a.eq - b.eq), mid = runs[1], u = S.filter(s => s.end && s.f[last]).map(s => ({ s, vol: s.f[last][0], hi: s.f[last][1], up: s.f[last][2], mom: s.f[last][3] }));
    return { ...sums(mid.eq, Math.min(...runs.map(r => r.mdd)), mid.yr), turn: Math.round(mid.turn / ((W - START) / YEAR) * 10) / 10, now: pick(u).slice(0, N).map(z => z.s.id) };
  }
  const sums = (eq, mdd, yr) => { const y = Object.entries(yr), ys = y.map(([k, v], i) => [k, pct(v / (i ? y[i - 1][1] : 1) - 1, 1)]).slice(1); return { cagr: pct(eq ** (YEAR / (W - START - 1)) - 1, 1), mdd: pct(mdd, 1), years: ys, bad: ys.reduce((a, b) => b[1] < a[1] ? b : a, ys[0] || ['', 0]) }; };
  // 單一 ETF：w(i) 是第 i 天收盤後決定、隔天開盤調整到的水位
  function single(bars, w) {
    const b = bars.filter(r => pos.has(r[0])), c = b.map(r => r[4]), s = b.findIndex(r => pos.get(r[0]) >= START + 1); if (s < 1) return null; let e = 1, k = 1, m = 0, q = w(s - 1, b, c), turn = 0; const yr = {};
    for (let i = s; i < b.length; i++) { const to = w(i - 1, b, c); if (i > s) e *= 1 + q * (b[i][1] / c[i - 1] - 1); if (Math.abs(to - q) > 0.01) { turn += Math.abs(to - q); e *= 1 - Math.abs(to - q) * (BUY + 0.001425 + 0.001) / 2; q = to; } e *= 1 + q * (c[i] / b[i][1] - 1); k = Math.max(k, e); m = Math.min(m, e / k - 1); yr[b[i][0].slice(0, 4)] = e; }
    return { ...sums(e, m, yr), turn: Math.round(turn / ((W - START) / YEAR) * 10) / 10 };
  }

  // etf：0050 還原後日線；long：[[名稱, 日線], …] 拿來算「抱多久才不容易賠」
  function done({ etf = null, long = [] } = {}) {
    const e = etf && (() => { const o = new Float32Array(W); for (const b of etf) { const p = pos.get(b[0]); if (p != null) o[p] = b[1]; } return { o }; })(), by = (k, d = 1) => u => [...u].sort((a, b) => d * (a[k] - b[k]) || (a.s.id < b.s.id ? -1 : 1)), calm = u => by('vol')(u).slice(0, Math.floor(u.length / 2)), ma = (c, i, n) => { let s = 0; for (let j = i - n + 1; j <= i; j++) s += c[j]; return s / n; };
    const ways = etf ? [['etf', single(etf, () => 1)], ['etfl', single(etf, (i, b) => CAP[L[pos.get(b[i][0])] ?? 1])], ['etfy', single(etf, (i, b, c) => i >= 239 && c[i] > ma(c, i, 240) ? 1 : 0)]] : [];
    if (S.length >= 200) ways.push(['calm', monthly(u => by('vol')(u.filter(z => z.up)))], ['calmhi', monthly(u => by('hi', -1)(calm(u)))], ['mom', monthly(by('mom', -1))]);
    const cut = l => { const y = tally(l); return [y.n, pct(y.avg, 1), pct(y.p5, 0)]; }; // 碰到停損的那些交易：[次數, 平均, 最慘的 5%]
    return { asOf: day[last], from: day[Math.min(last, START + 1)], n: S.length, hold: HOLD, runs: 30, cut: { now: cut(CUT.now), late: cut(CUT.late) }, rules: RULES.map(r => rule(r, e)), pats: PATTERNS.map(pattern), says: SAYINGS.map(pattern), ranks: Object.fromEntries(RANKS.map(k => [k, ranking(k)]).filter(x => x[1])), chips: Object.fromEntries(Object.entries(CV).map(([k, l]) => [k, after(l, RI)]).filter(x => x[1])), spans: horizons(), ways: ways.filter(w => w[1]).map(([id, w]) => ({ id, ...w })), long: long.map(([name, b]) => ({ name, ...patience(b) })) };
  }
  return { add, done, size: () => S.length };
}

// 任何一天買進、抱 N 年賺錢的比例；每月固定金額買、連續 N 年賺錢的比例。值都是 %：[年數, 賺錢比例, 最差, 中間]
export function patience(bars, years = [1, 2, 3, 5, 7, 10, 15, 20]) {
  const c = bars.map(b => b[4]), m = bars.filter((b, i) => !i || b[0].slice(0, 7) !== bars[i - 1][0].slice(0, 7)).map(b => b[4]), row = (y, a) => { const s = a.sort((p, q) => p - q); return [y, Math.floor(s.filter(r => r > 0).length / s.length * 1000) / 10, pct(s[0], 0), pct(s[s.length >> 1], 0)]; };
  return { from: bars[0]?.[0], once: years.filter(y => c.length > y * YEAR + YEAR).map(y => row(y, c.slice(0, -y * YEAR).map((p, i) => c[i + y * YEAR] / p - 1))), dca: years.filter(y => m.length > y * 12 + 12).map(y => row(y, m.slice(0, -y * 12).map((_, i) => { let u = 0; for (let k = i; k < i + y * 12; k++) u += 1 / m[k]; return u * m[i + y * 12] / (y * 12) - 1; }))) };
}
