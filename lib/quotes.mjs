// 盤中報價：開盤日定時檢查停損和到價用（scripts/notify.mjs --live）。
// 有富果金鑰就用即時價；沒有就用 Yahoo，官方說明寫台股慢 20 分鐘：https://help.yahoo.com/kb/SLN2310.html
import { getJSON } from './http.mjs';
import { dayOf, quote } from '../web/core/live.js';

const YAHOO = process.env.YAHOO_URL || 'https://query1.finance.yahoo.com', FUGLE = process.env.FUGLE_URL || 'https://api.fugle.tw', EACH = 20, MAX = 50; // Yahoo 一次最多 20 檔；富果一分鐘 60 次，留一點給自己看盤用
// 只收 day 這一天的：還沒開盤、休市、停止交易的，報價會停在前一天
export const parseSpark = (j, day) => Object.fromEntries((j?.spark?.result || []).map(x => [String(x.symbol).split('.')[0], x.response?.[0]?.meta]).filter(([, m]) => m?.regularMarketPrice > 0 && dayOf(m.regularMarketTime * 1e3) === day).map(([id, m]) => [id, { c: m.regularMarketPrice, h: m.regularMarketDayHigh ?? null, l: m.regularMarketDayLow > 0 ? m.regularMarketDayLow : null, pv: m.previousClose ?? m.chartPreviousClose ?? null, at: m.regularMarketTime * 1e3, late: true }]));

// otc：代號 → 是不是上櫃，不知道的兩種都查。回傳 { 代號: { c 現價, h 最高, l 最低, pv 昨收, at 時間, late 是不是慢 20 分鐘的 } }
export async function quotes(ids, { otc = {}, day, key = '', get = getJSON } = {}) {
  const q = {}; let bad = null;
  if (key) for (const id of ids.slice(0, MAX)) { try { const x = quote(await get(`${FUGLE}/marketdata/v1.0/stock/intraday/quote/${id}`, { headers: { 'X-API-KEY': key }, tries: 1, timeout: 10000 })); if (x?.p && x.day === day) q[id] = { c: x.p, h: x.h, l: x.l, pv: x.ref, at: x.at }; } catch (e) { bad = e; if (!/404/.test(e.message)) break; } } // 金鑰不對或次數用完，就改用 Yahoo
  const list = ids.filter(id => !q[id]).flatMap(id => otc[id] == null ? [`${id}.TW`, `${id}.TWO`] : [`${id}.${otc[id] ? 'TWO' : 'TW'}`]);
  for (let i = 0; i < list.length; i += EACH) { try { Object.assign(q, parseSpark(await get(`${YAHOO}/v7/finance/spark?symbols=${list.slice(i, i + EACH).map(encodeURIComponent).join(',')}&range=1d&interval=1d`), day)); } catch (e) { if (!/404/.test(e.message)) bad = e; } } // 一檔都查不到時 Yahoo 回 404
  if (!Object.keys(q).length && bad) throw bad; return q;
}
