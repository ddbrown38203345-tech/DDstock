// 三大法人頁的市場表。券商總公司和營業據點不可相加，無資料日的兩張上市表只標取得日。
import { chipDate } from './providers.mjs';
import { getJSON } from './http.mjs';
import { realDay, taipeiDay } from './open-cache.mjs';

const urls = {
  inst: 'tpex_3insti_summary', // 11743
  intraday: 'tpex_intraday_trading_statistics', // 11627
  branches: 'tpex_daily_broker1', // 17250
  hq: 'tpex_daily_broker2', // 11739
  ownership: 'https://openapi.twse.com.tw/v1/fund/MI_QFIIS_sort_20', // 11656
  industry: 'https://openapi.twse.com.tw/v1/fund/MI_QFIIS_cat', // 11655
};
const fetched = k => k === 'industry' || k === 'ownership';
const word = v => String(v ?? '').trim();
const number = v => /^-?\d+(?:\.\d+)?$/.test(word(v)) && Number.isFinite(+v) ? +v : null;
const percent = v => word(v).endsWith('%') ? number(word(v).slice(0, -1)) : null;
const count = v => Number.isSafeInteger(v) && v >= 0;
const pct = v => Number.isFinite(v) && v >= 0 && v <= 100;
const label = v => typeof v === 'string' && v.length > 0 && v.length < 80;
const rank = v => count(v) && v > 0;
const toRow = {
  inst: r => [word(r.Investor), number(r.PurchaseAmount), number(r.SaleAmount), number(r.Net)],
  intraday: r => [chipDate(r.Date), number(r.DayTradingVolume), percent(r.DayTradingVolumeOfTheMarket),
    number(r.DayTradingValueOfBuys), percent(r.DayTradingValueOfBuyOfTheMarket), number(r.DayTradingValueOfSells), percent(r.DayTradingValueOfSellsOfTheMarket)],
  branches: r => [number(r.Ranking), word(r.Code), word(r.Name), percent(r.DayClosingRatio), percent(r.CurrentMonthClosingRatio)],
  hq: r => [number(r.Ranking), word(r.FinancialInstitutionsCode), word(r.FinancialInstitutionsName), percent(r.DayClosingRatio), percent(r.CurrentMonthClosingRatio)],
  ownership: r => [number(r.Rank), word(r.Code), word(r.Name), number(r.SharesHeldPer), number(r.SharesHeld), number(r.ShareNumber)],
  industry: r => [word(r.IndustryCat), number(r.Numbers), number(r.Percentage), number(r.ForeignMainlandAreaShare), number(r.ShareNumber)],
};
const brokerOK = ([i, id, name, d, m]) => rank(i) && /^[0-9A-Z]{3,6}$/i.test(id) && label(name) && pct(d) && pct(m);
const holding = (p, q, total) => pct(p) && count(q) && rank(total) && q <= total && Math.abs(p - q / total * 100) <= 0.011;
const valid = {
  branches: brokerOK, hq: brokerOK,
  inst: ([k, buy, sell, net]) => label(k) && count(buy) && count(sell) && Number.isSafeInteger(net) && buy - sell === net,
  intraday: ([day, q, ratio, b, bp, s, sp]) => realDay(day) && [q, b, s].every(count) && [ratio, bp, sp].every(pct),
  ownership: ([i, id, name, p, q, total]) => rank(i) && i <= 20 && /^\d{4,6}[A-Z]?$/.test(id) && label(name) && holding(p, q, total),
  industry: ([name, n, p, q, total]) => label(name) && rank(n) && holding(p, q, total),
};

export function validActivity(kind, table) {
  const rows = table?.rows;
  if (!Object.hasOwn(valid, kind) || !realDay(table?.asOf) || !!table.undated !== fetched(kind)
      || !Array.isArray(rows) || !rows.length || !rows.every(r => Array.isArray(r) && valid[kind](r))) return false;
  const key = r => kind === 'branches' || kind === 'hq' ? r[1] + '/' + r[2] : r[0];
  if (new Set(rows.map(key)).size !== rows.length) return false;
  if (kind === 'ownership') return new Set(rows.map(r => r[1])).size === rows.length;
  if (kind === 'intraday') return rows.every(([d], i) => !i || d > rows[i - 1][0]) && rows.at(-1)[0] === table.asOf;
  if (kind === 'inst') {
    const get = label => rows.find(r => r[0] === label);
    // 外資自營商已列入自營商。與合計核對時只加不含自營商的外資、投信、自營商三列。
    const match = (total, ...parts) => !!total && parts.every(Boolean) && [1, 2, 3].every(k => parts.reduce((sum, r) => sum + r[k], 0) === total[k]);
    const own = get('自營商合計'), foreign = get('外資及陸資(不含自營商)'), all = rows.filter(r => r[0].startsWith('三大法人合計'));
    if (get('外資及陸資合計') && !match(get('外資及陸資合計'), foreign, get('外資自營商'))) return false;
    if ((get('自營商(自行買賣)') || get('自營商(避險)')) && !match(own, get('自營商(自行買賣)'), get('自營商(避險)'))) return false;
    return all.length === 1 && match(all[0], foreign, get('投信'), own);
  }
  return true;
}
export function parseActivity(kind, data, collected) {
  if (!Object.hasOwn(toRow, kind) || !Array.isArray(data) || !data.length) throw new Error('市場資料格式不符');
  const dates = fetched(kind) ? [] : data.map(r => chipDate(r.Date));
  if (!dates.every(realDay) || kind !== 'intraday' && new Set(dates).size > 1) throw new Error('市場資料日期不符');
  const rows = data.map(toRow[kind]);
  if (kind === 'intraday') rows.sort((a, b) => a[0].localeCompare(b[0]));
  else if (kind === 'industry') rows.sort((a, b) => b[2] - a[2]);
  else if (kind !== 'inst') rows.sort((a, b) => a[0] - b[0]);
  const out = fetched(kind) ? { asOf: collected, undated: true, rows } : { asOf: dates.sort().at(-1), rows };
  if (!validActivity(kind, out)) throw new Error('市場資料數值或合計不符');
  return out;
}

export async function activityOpen(use, now = Date.now, json = getJSON) {
  const result = {}, clock = typeof now === 'function' ? now : () => now;
  for (const [kind, path] of Object.entries(urls)) {
    const url = path.startsWith('https://') ? path : 'https://www.tpex.org.tw/openapi/v1/' + path;
    const t = await use('market-' + kind, 6, async (_, finish = clock) => {
      const rows = await json(url, { tries: 1 });
      return parseActivity(kind, rows, taipeiDay(finish()));
    }, data => validActivity(kind, data));
    if (t && validActivity(kind, t)) result[kind] = t;
  }
  return Object.keys(result).length ? result : null;
}
