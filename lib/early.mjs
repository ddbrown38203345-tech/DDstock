// 證交所的公開資料隔天清晨才換成當天的（2026/12/28 實測：檔案時間 05:20，當天 16:46 還是前一個交易日），櫃買中心當天 16:00 就換。
// 傍晚更新時，上市股票先用 Yahoo 當天的開高低收，隔天早上換回官方的。櫃買中心的網站剛好連不上時（同一天 17:17 從 GitHub 連，逾時），上櫃也這樣補。
// 2026/12/28 和官方比：上市 10 檔、上櫃 71 檔，只有 1 檔的最低價差一檔，其他開高低收全部相同；上櫃成交量差的中位數 0.03%。
// 只收「就是那一天、而且已經收盤」的報價；對不上的寧可留在前一天，畫面會標日期
import { getJSON } from './http.mjs';
import { readSpark } from '../web/core/day.js';
import { symOf } from './intraday.mjs';

const YAHOO = process.env.YAHOO_URL || 'https://query1.finance.yahoo.com', CLOSE = 810, done = d => Date.parse(`${d}T14:00:00+08:00`); // 13:30 收盤；報價慢 20 分鐘，14:00 之後就不會再變

// 官方還沒換的股票，上市和上櫃分開看。只有幾檔舊的是停牌，不用補；大半都是舊的，才是整份還沒換
export function lagging(quotes, last) {
  return ['上市', '上櫃'].flatMap(mk => { const L = Object.entries(quotes).filter(([, q]) => q.mk === mk), old = L.filter(([, q]) => !(q.date >= last)); return old.length > L.length / 2 ? old.map(([id]) => id) : []; });
}
// 一檔的回應 → 官方行情同樣的格式。old：官方前一次的；prev：前一個交易日；ex：那天有沒有除權息或分割
// final：抓的時候是不是已經過了 14:00。成交很少的股票，最後一筆可能停在 11 點；過了 14:00 就知道那是今天最後一筆，不是還在交易
export function fromChart(j, { last, prev, old, ex, final = false }) {
  const R = j?.chart?.result?.[0], m = R?.meta; if (!(m?.regularMarketPrice > 0) || !(m.regularMarketVolume > 0) || !(m.regularMarketDayHigh > 0) || !(m.regularMarketDayLow > 0)) return null;
  const at = new Date(m.regularMarketTime * 1e3 + 288e5), min = at.getUTCHours() * 60 + at.getUTCMinutes(); if (at.toISOString().slice(0, 10) !== last || !final && min < CLOSE - 5) return null;
  const o = R.indicators?.quote?.[0]?.open?.find(v => v > 0), dp = v => +v.toFixed(2); if (!(o > 0)) return null; const x = readSpark({ response: [R] }), day = x?.day.d === last ? x : null; // 只成交一兩筆的沒有走勢，但有價格
  const c = dp(m.regularMarketPrice), h = Math.max(dp(m.regularMarketDayHigh), dp(o), c), l = Math.min(dp(m.regularMarketDayLow), dp(o), c), v = m.regularMarketVolume, pv = old.date === prev ? old.c : m.previousClose ?? m.chartPreviousClose; // 昨收用官方的，沒有才用 Yahoo 的
  if (pv > 0 && !ex && Math.abs(c / pv - 1) > 0.105) return null; // 超過漲跌停，多半是分割、減資或抓錯，等官方
  return { quote: { date: last, name: old.name, o: dp(o), h, l, c, v, amt: Math.round(v * (h + l + c) / 3), chg: ex || !(pv > 0) ? null : dp(c - pv), mk: old.mk, est: 1 }, day };
}
// 回傳 { date, at, rows 行情, days 當天走勢, bad 沒拿到幾檔 }。have：同一天已經補過的，只查還缺的。連續失敗太多次就先停，不要一直撞
export async function early({ quotes, last, prev, have = null, ex = () => false, get = getJSON, stop = () => false, now = Date.now }) {
  const rows = { ...have?.rows }, days = { ...have?.days }, ids = lagging(quotes, last).filter(id => !rows[id]), final = now() >= done(last); let bad = 0, miss = 0;
  for (const id of ids) {
    if (stop() || miss >= 8) { bad++; continue; }
    try { const r = fromChart(await get(`${YAHOO}/v8/finance/chart/${symOf(id, quotes[id].mk === '上櫃')}?range=1d&interval=5m`, { tries: 2, timeout: 15000 }), { last, prev, old: quotes[id], ex: ex(id), final }); miss = 0; if (r) { rows[id] = r.quote; if (r.day) days[id] = r.day; } else bad++; }
    catch (e) { bad++; if (!/404/.test(e.message)) miss++; }
  }
  return { date: last, at: now(), rows, days, bad };
}
// 收盤後半小時內存的，報價可能還沒走完（慢 20 分鐘），要重抓
export const settled = (E, last) => E?.date === last && E.at >= done(last) && Object.keys(E.rows || {}).length > 0;
// 把當天行情放進去。本益比、淨值比、殖利率是官方照前一天收盤算的，跟著換成當天的價格
export function mergeEarly(raw, E) {
  const n = Object.keys(E?.rows || {}).length; if (!n) return raw; const quotes = { ...raw.quotes }, val = { ...raw.val }, mk = new Set(); let used = 0;
  for (const [id, q] of Object.entries(E.rows)) {
    const old = quotes[id]; if (!old || old.date >= q.date) continue; quotes[id] = q; used++; mk.add(q.mk); const v = val[id], k = q.c / old.c; // 官方已經有了，就用官方的
    if (v && k > 0) val[id] = { ...v, ...(v.pe > 0 && { pe: +(v.pe * k).toFixed(2) }), ...(v.pb > 0 && { pb: +(v.pb * k).toFixed(2) }), ...(v.yield > 0 && { yield: +(v.yield / k).toFixed(2) }) };
  }
  return { ...raw, quotes, val, ...(used && { early: { date: E.date, n: used, mk: [...mk].sort().join('、') } }) };
}
