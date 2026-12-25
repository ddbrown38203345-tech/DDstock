// 我的績效：同樣的錢、同樣的時間，如果改買 0050 會怎樣；加上未來一年大概領多少股利。純函式，瀏覽器與測試共用。
import { feeOf, live, isUS, FEES } from './ledger.js';
import { asNow, indexOf, later } from './kbars.js';

const TAX0 = 0.001; // ETF 的證券交易稅
// tx：交易紀錄；K[代號] = { bars, factor, sp }（價格已換算成現在的股數）；base：0050 的 K 線；fx：美元換台幣（用現在的匯率）
// 做法：每次買進，同一天拿一樣多的錢買 0050（配息再買回來）；賣掉幾成，0050 也同一天賣掉幾成。兩邊都扣手續費和稅
export function versus(tx, K, base, { fees = {}, fx = 1 } = {}) {
  const B = base?.bars || [], all = live(tx), old = new Set(all.filter(t => t.t === 'buy' && t.d < (B[0]?.[0] || '9')).map(t => t.id)), T = all.filter(t => !old.has(t.id)), first = T.find(t => t.t === 'buy')?.d; if (!first || !B.length) return null;
  const f = { ...FEES, ...fees }, rate = f.rate * f.off / 100, end = B.length - 1, adj = i => B[i][4] * base.factor[i], at = d => Math.max(0, indexOf(B, d)), on = {}, S = {}, days = []; for (const t of T) (on[at(t.d)] ??= []).push(t);
  let pv = 0, pv0 = 0, nav = 1, nav0 = 1, top = 1, top0 = 1, dd = 0, dd0 = 0, cost = 0, most = 0;
  for (let i = at(first); i <= end; i++) {
    let inn = 0, out = 0, out0 = 0;
    for (const t of on[i] || []) {
      const x = isUS(t.id) ? fx : 1, q = +t.q || 0, p = +t.p || 0, fee = +t.fee || 0, tax = +t.tax || 0, k = K[t.id], m = k ? asNow(k, t.d, p) : 1, h = S[t.id] ??= { id: t.id, x, sh: 0, amt: 0, u: 0, c0: 0, real: 0, real0: 0, div: 0, paid: 0, j: 0 }; cost += (fee + tax) * x;
      if (t.t === 'buy') { const a = (q * p + fee) * x; h.sh += q / m; h.amt += a; h.paid += a; h.u += a / (adj(i) * (1 + rate)); h.c0 += a; inn += a; }
      else if (t.t === 'sell') { const s = Math.min(q / m, h.sh); if (!(s > 1e-9)) continue; const r = s / h.sh, got = (s * m * p - fee - tax) * x, got0 = h.u * r * adj(i) * (1 - rate - TAX0); h.real += got - h.amt * r; h.real0 += got0 - h.c0 * r; h.amt *= 1 - r; h.c0 *= 1 - r; h.u *= 1 - r; h.sh = r > 1 - 1e-9 ? 0 : h.sh - s; out += got; out0 += got0; }
      else if (t.t === 'div') { const a = (q * p - fee - tax) * x; h.div += a; out += a; }
      else if (t.t === 'stk') { if (h.sh > 0) h.sh += q / later(k?.sp, t.d); } else if (t.t === 'split' && !k && q > 0) h.sh *= q;
    }
    let V = 0, V0 = 0, P = 0, P0 = 0, put = 0; const d = B[i][0];
    for (const h of Object.values(S)) {
      const b = K[h.id]?.bars; let v = 0; if (h.sh) { let c = h.amt / h.x / h.sh; if (b?.length) { while (h.j + 1 < b.length && b[h.j + 1][0] <= d) h.j++; if (b[h.j][0] <= d) c = b[h.j][4]; } const e = feeOf({ t: 'sell', id: h.id, q: h.sh, p: c, d }, f); v = (h.sh * c - e.fee - e.tax) * h.x; }
      const v0 = h.u * adj(i) * (1 - rate - TAX0); h.gain = v - h.amt + h.real + h.div; h.gain0 = v0 - h.c0 + h.real0; V += v; V0 += v0; P += h.gain; P0 += h.gain0; put += h.amt;
    }
    const a = pv + inn, a0 = pv0 + inn; if (a > 0) nav *= (V + out) / a; if (a0 > 0) nav0 *= (V0 + out0) / a0; top = Math.max(top, nav); top0 = Math.max(top0, nav0); dd = Math.min(dd, nav / top - 1); dd0 = Math.min(dd0, nav0 / top0 - 1); pv = V; pv0 = V0; most = Math.max(most, put); days.push([d, P, P0]);
  }
  const rows = Object.values(S).filter(h => h.paid > 0).map(h => ({ id: h.id, gain: h.gain, gain0: h.gain0, paid: h.paid, pct: h.gain / h.paid * 100, pct0: h.gain0 / h.paid * 100, open: h.sh > 0, known: !!K[h.id] })).sort((a, b) => b.gain - b.gain0 - (a.gain - a.gain0));
  return { from: days[0][0], to: days.at(-1)[0], days, gain: days.at(-1)[1], gain0: days.at(-1)[2], dd: dd * 100, dd0: dd0 * 100, twr: (nav - 1) * 100, twr0: (nav0 - 1) * 100, cost, most, rows, old: [...old] };
}
// 每個月賺賠多少：月底和上個月底的差
export function monthly(days) { const m = new Map(); for (const [d, v] of days) m.set(d.slice(0, 7), v); let p = 0; return [...m].map(([k, v]) => { const r = [k, v - p]; p = v; return r; }); }

// 未來一年大概會領多少股利：假設和最近一年配得一樣多。divs[代號] = [[除息日, 每股現金, 每股配股, 殖利率, 換算成現在每股的倍數], …]
// 單筆 2 萬元以上要扣 2.11% 健保補充保費，每筆再扣匯費
export const NHI = { rate: 0.0211, min: 20000 }, WIRE = 10;
export function income(hold, divs, asOf) {
  const y = `${+asOf.slice(0, 4) - 1}${asOf.slice(4)}`, months = Array(12).fill(0);
  const rows = hold.map(h => { const l = (divs[h.id] || []).filter(d => d[0] > y && d[0] <= asOf && d[1] > 0).map(d => { const a = h.shares * d[1] * (d[4] || 1), nhi = a >= NHI.min ? Math.round(a * NHI.rate) : 0; return { d: d[0], a, nhi, net: Math.max(0, a - nhi - WIRE) }; }), sum = k => l.reduce((s, x) => s + x[k], 0); for (const x of l) months[+x.d.slice(5, 7) - 1] += x.net; return { id: h.id, n: l.length, gross: sum('a'), nhi: sum('nhi'), net: sum('net') }; }).filter(r => r.n).sort((a, b) => b.net - a.net), all = k => rows.reduce((s, r) => s + r[k], 0);
  return { rows, gross: all('gross'), nhi: all('nhi'), net: all('net'), months };
}
