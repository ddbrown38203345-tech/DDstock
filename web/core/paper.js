// 模擬帳戶：用假錢照真的行情練習。收盤後下單，下一個交易日用開盤價成交；碰到停損自動賣掉。純函式，瀏覽器與測試共用。
// 一張單：{ i 編號, t 種類, id 代號, q 股數, d 下單前最後一個已經開盤的日子, p 下單時的收盤價（之後遇到分割時換算用）, s 停損價, u 修改時間, x 已取消 }
// 帳戶的每一個數字都從這些單重新算出來，不另外存結果，所以換裝置、補資料都不會對不起來
import { feeOf, isETF, FEES } from './ledger.js';
import { asNow, indexOf, traded } from './kbars.js';
import { onTick, affordable, buyCost } from './risk.js';
import { addDays, isRest } from './dates.js';

export const KINDS = { buy: '買進', sell: '賣出', stop: '調停損' }, START = 1e6;
const TAX0 = 0.001, RANK = { stop: 0, sell: 1, buy: 2 };
// 早上 9 點以後下的單，當天的開盤價已經知道了，所以下一個交易日才成交
export const openDay = (now = Date.now()) => { const t = new Date(now + 288e5), d = t.toISOString().slice(0, 10); return t.getUTCHours() >= 9 ? d : addDays(d, -1); };
// 預計哪一天成交（臨時休市會再往後）
export const dueDay = (d, rest) => { do d = addDays(d, 1); while (isRest(d, rest)); return d; };
// 一整天只有一個價格，而且是漲停或跌停：排隊也買不到、賣不掉
const lock = ([b, pc], up) => b[2] === b[3] && (up ? b[4] >= pc * 1.095 : b[4] <= pc * 0.905);

// 模擬帳戶只收台股與台灣 ETF。已持有的台幣市值與尚未成交的買單都要占用額度。
export function buyExposure(res, id) {
  let invested = 0, investedHere = 0;
  const add = (code, amount) => { invested += amount; if (code === id) investedHere += amount; };
  for (const h of res?.pos || []) add(h.id, h.v);
  for (const o of res?.wait || []) if (o.t === 'buy' && !o.x) add(o.id, o.q * o.p);
  return { invested, investedHere };
}

// list：全部的單；K[代號] = { bars, factor, sp }；base：0050 的 K 線；divs[代號] = [[除息日, 每股現金, 每股配股, 殖利率, 換算倍數], …]
// 一天的順序：除權息 → 開盤成交（先賣後買）→ 盤中碰到停損 → 收盤算總資產。只用當天以前的資料，不會偷看後面
export function run(list, K, base, { cash = START, fees = {}, divs = {} } = {}) {
  const L = (list || []).filter(o => !o.x && KINDS[o.t]).sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : a.i < b.i ? -1 : 1), f = { ...FEES, ...fees }, rate = f.rate * f.off / 100, B = base?.bars || [], P = {};
  const out = { cash, money: cash, total: cash, gain: 0, gain0: 0, dd: 0, dd0: 0, from: null, to: null, pos: [], wait: L, fills: [], fail: [], closed: [], days: [] }; if (!L.length) return out;
  const first = L[0].d, dates = [...new Set([B, ...[...new Set(L.map(o => o.id))].map(id => K[id]?.bars || [])].flatMap(b => b.slice(indexOf(b, first) + 1).map(x => x[0])))].sort(), j0 = indexOf(B, first) + 1, units = B[j0] ? cash / (B[j0][1] * base.factor[j0] * (1 + rate)) : 0;
  let money = cash, wait = L, was = first, top = cash, top0 = cash;
  const at = (id, d) => { const b = K[id]?.bars, j = b ? indexOf(b, d) : -1; return j >= 0 && b[j][0] === d && b[j][1] > 0 && traded(b[j]) ? [b[j], b[j - 1]?.[4] ?? b[j][1]] : null; }, no = (o, d, why) => out.fail.push({ ...o, on: d, why });
  const sell = (h, q, p, d, how, i) => {
    const e = feeOf({ t: 'sell', id: h.id, q, p, d }, f), part = h.amt * q / h.q, got = q * p - e.fee - e.tax, pnl = got - part, k = K[h.id], j = indexOf(k.bars, d); money += got;
    // after：賣掉之後到現在，股價（含息）又漲跌多少。停損之後常會想「早知道就不賣」，用數字回答
    out.closed.push({ i, id: h.id, d, q, p, cost: part / q, pnl, pct: pnl / part * 100, days: Math.round((Date.parse(d) - Date.parse(h.first)) / 864e5), how, after: (k.bars.at(-1)[4] * k.factor.at(-1) / (p * k.factor[j]) - 1) * 100 });
    out.fills.push({ i, t: 'sell', how, id: h.id, d, q, p, amt: got }); h.amt -= part; h.q -= q; if (h.q < 1e-6) delete P[h.id];
  };
  for (const d of dates) {
    for (const h of Object.values(P)) for (const x of divs[h.id] || []) if (x[0] > was && x[0] <= d) {
      const c = (x[1] || 0) * (x[4] || 1), k = 1 + (x[2] || 0), a = h.q * c, more = Math.floor(h.q * (k - 1) + 1e-6); if (!(a > 0) && !more) continue;
      // 除權息當天股價會自動往下調，停損價跟著調，才不會因為配息就被賣掉
      money += a; h.div += a; if (h.s) h.s = onTick((h.s - c) / k, isETF(h.id)); out.fills.push({ t: 'div', id: h.id, d, q: h.q, p: c, amt: a, more }); h.q += more;
    }
    const now = wait.filter(o => o.d < d && at(o.id, d)).sort((a, b) => RANK[a.t] - RANK[b.t] || (a.i < b.i ? -1 : 1)), keep = new Set(wait.filter(o => !now.includes(o)));
    for (const o of now) {
      const k = at(o.id, d), h = P[o.id], p = k[0][1], m = asNow(K[o.id], o.d, +o.p), s = o.s > 0 ? o.s * m : 0;
      if (o.t !== 'buy' && !h) no(o, d, '那時候已經沒有這檔了');
      else if (o.t === 'stop') h.s = s || null;
      else if (o.t === 'sell') { if (lock(k, false)) keep.add(o); else sell(h, h.q - o.q / m < 1 ? h.q : o.q / m, p, d, 'self', o.i); }
      else if (lock(k, true)) no(o, d, '一開盤就漲停鎖住，買不到');
      else if (s && p <= s) no(o, d, '開盤就跌破停損價，所以沒有買');
      else {
        const trade = { id: o.id, d, fees: f }, want = Math.floor(o.q / m + 1e-6), q = affordable(money, p, trade, want);
        if (!(q > 0)) { no(o, d, '錢不夠'); continue; } const paid = buyCost(q, p, trade), g = P[o.id] ??= { id: o.id, q: 0, amt: 0, div: 0, first: d, s: null }; g.q += q; g.amt += paid; if (s) g.s = Math.max(g.s || 0, s); money -= paid; out.fills.push({ i: o.i, t: 'buy', id: o.id, d, q, p, amt: -paid, less: q < want });
      }
    }
    wait = wait.filter(o => keep.has(o));
    // 跳空跌破停損就用開盤價賣；整天鎖在跌停賣不掉，隔天再試
    for (const h of Object.values(P)) { const k = h.s && at(h.id, d); if (k && k[0][3] <= h.s && !lock(k, false)) sell(h, h.q, Math.min(k[0][1], h.s), d, 'stop'); }
    let V = 0; for (const h of Object.values(P)) { const b = K[h.id].bars; h.c = b[indexOf(b, d)][4]; const e = feeOf({ t: 'sell', id: h.id, q: h.q, p: h.c, d }, f); h.v = h.q * h.c - e.fee - e.tax; V += h.v; }
    const j = indexOf(B, d), T = money + V, T0 = units && j >= j0 ? units * B[j][4] * base.factor[j] * (1 - rate - TAX0) : cash; top = Math.max(top, T); top0 = Math.max(top0, T0); out.dd = Math.min(out.dd, (T / top - 1) * 100); out.dd0 = Math.min(out.dd0, (T0 / top0 - 1) * 100); out.days.push([d, T - cash, T0 - cash]); was = d;
  }
  if (!out.days.length) return out; const [to, gain, gain0] = out.days.at(-1);
  return { ...out, money, total: cash + gain, gain, gain0, from: out.days[0][0], to, wait, pos: Object.values(P).map(h => ({ id: h.id, q: h.q, amt: h.amt, cost: h.amt / h.q, s: h.s, first: h.first, c: h.c, v: h.v, div: h.div, pnl: h.v - h.amt, pct: (h.v - h.amt) / h.amt * 100 })) };
}
