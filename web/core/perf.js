// 我的績效：同樣的錢、同樣的時間，如果改買 0050 會怎樣；加上未來一年大概領多少股利。純函式，瀏覽器與測試共用。
import { feeOf, isUS, FEES, missing, postings, sameCut, withCuts } from './ledger.js';
import { indexOf, later } from './kbars.js';

const TAX0 = 0.001; // ETF 的證券交易稅
// tx：交易紀錄；K[代號] = { bars, factor, sp }（價格已換算成現在的股數）；base：0050 的 K 線；fx：美元換台幣（用現在的匯率）
// 做法：每次買進，同一天拿一樣多的錢買 0050（配息再買回來）；賣掉幾成，0050 也同一天賣掉幾成。兩邊都扣手續費和稅
export function versus(tx, K, base, { fees = {}, fx = 1, cuts } = {}) {
  const B = base?.bars; if (!B?.length) return null;
  // 頁面直接沿用持股頁的分割判斷，包含使用者按過「不用」的選擇。單獨呼叫才自行查找。
  const all = postings(withCuts(tx, cuts ?? missing(tx, {}, B.at(-1)[0], [], K))).rows;
  const old = new Set(all.filter(({ t }) => t.t === 'buy' && t.d < B[0][0]).map(({ t }) => t.id)), T = all.filter(({ t }) => !old.has(t.id)), first = T.find(({ t }) => t.t === 'buy')?.t.d; if (!first) return null;
  const f = { ...FEES, ...fees }, rate = f.rate * f.off / 100, end = B.length - 1, adj = i => B[i][4] * base.factor[i], at = d => Math.max(0, indexOf(B, d)), on = {}, S = {}, days = [], chart = {};
  for (const row of T) {
    const { t } = row;
    (on[at(t.d)] ??= []).push(row);
    // 只有已換算的歷史 K 線才要換股數。手填的減資或分割即使沒有 K 線，也照帳本逐筆取整。
    if (t.t !== 'split' || !(t.q > 0)) continue;
    const sp = K[t.id]?.sp || [], match = sp.find(([d]) => d === t.d) || sp.find(([d]) => sameCut(t, t.id, d));
    if (match) (chart[t.id] ??= []).push([t.d, match[1]]);
  }
  let pv = 0, pv0 = 0, nav = 1, nav0 = 1, top = 1, top0 = 1, dd = 0, dd0 = 0, cost = 0, most = 0; const NV = [], NV0 = [], RT = [], RT0 = [];
  for (let i = at(first); i <= end; i++) {
    let inn = 0, out = 0, out0 = 0;
    for (const { t, before, after } of on[i] || []) {
      const x = isUS(t.id) ? fx : 1, q = +t.q || 0, p = +t.p || 0, fee = +t.fee || 0, tax = +t.tax || 0, h = S[t.id] ??= { id: t.id, x, sh: 0, amt: 0, u: 0, c0: 0, real: 0, real0: 0, div: 0, paid: 0, j: 0 }; cost += (fee + tax) * x;
      h.sh = after / later(chart[t.id], t.d);
      if (t.t === 'buy') { const a = (q * p + fee) * x; h.amt += a; h.paid += a; h.u += a / (adj(i) * (1 + rate)); h.c0 += a; inn += a; }
      else if (t.t === 'sell') { const s = Math.min(q, before), r = after ? s / before : 1, got = (s * p - fee - tax) * x, got0 = h.u * r * adj(i) * (1 - rate - TAX0); h.real += got - h.amt * r; h.real0 += got0 - h.c0 * r; h.amt *= 1 - r; h.c0 *= 1 - r; h.u *= 1 - r; out += got; out0 += got0; }
      else if (t.t === 'div') { const a = (q * p - fee - tax) * x; h.div += a; out += a; }
    }
    let V = 0, V0 = 0, P = 0, P0 = 0, put = 0; const d = B[i][0];
    for (const h of Object.values(S)) {
      const b = K[h.id]?.bars; let v = 0; if (h.sh) { let c = h.amt / h.x / h.sh; if (b?.length) { while (h.j + 1 < b.length && b[h.j + 1][0] <= d) h.j++; if (b[h.j][0] <= d) c = b[h.j][4]; } const e = feeOf({ t: 'sell', id: h.id, q: h.sh, p: c, d }, f); v = (h.sh * c - e.fee - e.tax) * h.x; }
      const v0 = h.u * adj(i) * (1 - rate - TAX0); h.gain = v - h.amt + h.real + h.div; h.gain0 = v0 - h.c0 + h.real0; V += v; V0 += v0; P += h.gain; P0 += h.gain0; put += h.amt;
    }
    const a = pv + inn, a0 = pv0 + inn; if (a > 0) nav *= (V + out) / a; if (a0 > 0) nav0 *= (V0 + out0) / a0; if (a > 0 && a0 > 0) { RT.push((V + out) / a - 1); RT0.push((V0 + out0) / a0 - 1); } NV.push([d, nav]); NV0.push([d, nav0]); top = Math.max(top, nav); top0 = Math.max(top0, nav0); dd = Math.min(dd, nav / top - 1); dd0 = Math.min(dd0, nav0 / top0 - 1); pv = V; pv0 = V0; most = Math.max(most, put); days.push([d, P, P0]);
  }
  const rows = Object.values(S).filter(h => h.paid > 0).map(h => ({ id: h.id, gain: h.gain, gain0: h.gain0, paid: h.paid, pct: h.gain / h.paid * 100, pct0: h.gain0 / h.paid * 100, open: h.sh > 0, known: !!K[h.id] })).sort((a, b) => b.gain - b.gain0 - (a.gain - a.gain0));
  return { from: days[0][0], to: days.at(-1)[0], days, gain: days.at(-1)[1], gain0: days.at(-1)[2], dd: dd * 100, dd0: dd0 * 100, twr: (nav - 1) * 100, twr0: (nav0 - 1) * 100, under: under(NV), under0: under(NV0), tail: tail(RT), tail0: tail(RT0), cost, most, rows, old: [...old] };
}
// 低潮有多久：從最高點跌下來，到再回到那個高點，最久經過幾個交易日。list：[[日期, 淨值], …]，淨值不受中間加錢或賣出影響。open：到現在還沒回去；now：現在離最高點幾 %、已經幾天
export function under(list) {
  let top = 0, best = { n: 0, from: null, to: null, open: false }; if (!list.length) return null;
  for (let i = 1; i < list.length; i++) { const back = list[i][1] >= list[top][1] - 1e-12, n = i - top; if ((back ? n > 1 : true) && n > best.n) best = { n, from: list[top][0], to: list[i][0], open: !back }; if (back) top = i; }
  const z = list.length - 1; return { ...best, now: { pct: (list[z][1] / list[top][1] - 1) * 100, n: z - top } };
}
// 最糟的 5% 交易日平均一天賠多少；手上有股票的日子不到 100 天就不算
export function tail(rs, least = 100) { if (rs.length < least) return null; const k = Math.floor(rs.length * 0.05); return { n: k, of: rs.length, avg: [...rs].sort((a, b) => a - b).slice(0, k).reduce((s, v) => s + v, 0) / k * 100 }; }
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

// 兩邊相比怎麼說：都賠錢的時候不能寫「多賺」
export const versusWord = (a, b) => a >= b ? (a < 0 ? '少賠' : '多賺') : b < 0 ? '多賠' : '少賺';
// 依照「賺得多不多、跌得深不深」給一句建議：[顏色, 標題, 說明]。時間太短時先不下結論
// broke：有幾項沒照風控規則。輸贏再好看，沒照規則就先講這個；todo 是該去哪裡處理
export function verdict(r, broke = 0, todo = '先處理') {
  const more = r.gain < 0 ? '賠得比較少' : '賺得多', less = r.gain < 0 ? '賠得比較多' : '賺得少', win = r.gain >= r.gain0, calm = r.dd >= r.dd0 - 1, y = (Date.parse(r.to) - Date.parse(r.from)) / 864e5 / 365.25, fix = broke ? `現在有 ${broke} 項沒照風控規則，${todo}。` : '';
  if (y < 0.25) return [broke ? 'warning' : 'mute', '時間還太短', `不到三個月的輸贏多半是運氣。${fix || '先看有沒有照計畫停損，比較不用急。'}`];
  const note = y < 1 ? '時間還不到一年，運氣的成分很大。' : '';
  if (win && calm) return [broke ? 'warning' : 'good', `${more}，跌得也沒有比較深`, `${broke ? `結果不錯，但${fix}` : '維持現在的做法就好。'}${note}`];
  if (win) return ['warning', `${more}，但中途跌得比較深`, `${r.gain < 0 ? '這次比較好，不代表風險比較小。' : '多賺的是用比較大的風險換來的。'}加碼之前，先確認自己撐得過 ${Math.round(Math.abs(r.dd))}% 的下跌。${fix}${note}`];
  if (calm) return ['warning', `${less}，但中途跌得比較淺`, `${fix || '如果你要的是睡得安穩，這樣沒有問題。想多賺一點，可以把一部分換成 0050 這類市值型 ETF。'}${note}`];
  return ['serious', `${less}，跌得又比較深`, `把大部分的錢放在 0050 這類市值型 ETF，自己選股的錢先縮到三成以下，等紀錄變好再加回來。${fix}${note}`];
}
