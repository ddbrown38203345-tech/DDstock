// 個股籌碼的官方開放資料。日期各自保留，名單的適用日和交易日不必相同。
// 政府資料開放授權條款第 1 版，資料集編號見下方。停券沿用行事曆抓回來的同一份。
import { getJSON } from './http.mjs';
import { realDay } from './open-cache.mjs';
import { num, chipDate, parseActiveBrokers, haltRows } from './providers.mjs';

const text = v => String(v ?? '').trim();
const shares = v => Number.isSafeInteger(v) && v >= 0;
const valid = id => /^\d{4,6}[A-Z]?$/.test(id);
const percent = v => Number.isFinite(v) && v >= 0 && v <= 100;
const saleOK = r => [r.marginLots, r.marginAmount, r.borrowedLots, r.borrowedAmount].every(shares)
  && (r.marginLots === 0) === (r.marginAmount === 0) && (r.borrowedLots === 0) === (r.borrowedAmount === 0);
const usageOK = r => Number.isSafeInteger(r.rank) && r.rank > 0 && r.rank <= 20 && percent(r.pct);
const reasons = {
  ReasonExcessiveStockPriceVolatilityFiveConsecutiveDays: '連續 5 日股價波動過大',
  ReasonExcessiveStockPriceVolatilitySixDaysOutOfTen: '10 日內有 6 日股價波動過大',
  ReasonAbnormalTradeVolumeConsecutiveDays: '連續 5 日成交量異常',
  ReasonAbnormalTradeVolumeSixDaysOutOfTen: '10 日內有 6 日成交量異常',
  ReasonShareholdingOverconcentration: '股權過度集中',
  ReasonSecondDispositionByMarketSurveillanceDepartment: '監視第二次處置',
  ReasonUponResolutionByTheSurveillanceOperationsOversightCommittee: '監視業務督導會報決議',
};

// 費率表同一天可以有多個價位，且不同股票最後出現的日期各異。用同日股數加權，沿用原表尺度。
function fees(list) {
  const rows = {}; let asOf = '';
  for (const r of list) {
    const id = text(r?.SecuritiesCompanyCode), d = chipDate(r?.Date), q = num(r?.[' LendingVolume'] ?? r?.LendingVolume), rate = num(r?.LendingFee);
    if (!d || !valid(id) || !shares(q) || !q || rate == null || rate < 0) continue;
    if (d > asOf) asOf = d;
    if (!rows[id] || d > rows[id].asOf) rows[id] = { asOf: d, shares: 0, low: rate, high: rate, weighted: 0 };
    const x = rows[id]; if (x.asOf !== d) continue;
    x.shares += q; x.low = Math.min(x.low, rate); x.high = Math.max(x.high, rate); x.weighted += q * rate;
  }
  for (const x of Object.values(rows)) x.weighted = +(x.weighted / x.shares).toFixed(6);
  return { asOf, rows };
}

export function parseChipOpen(kind, list) {
  if (kind === 'brokers') return parseActiveBrokers(list);
  if (kind === 'fee') return fees(list);
  const rows = {}, date = r => chipDate(r?.Date ?? r?.資料日期);
  let asOf = '';
  for (const r of list) { const d = date(r); if (d > asOf) asOf = d; }
  for (const r of list) {
    if (!asOf || date(r) !== asOf) continue;
    const id = text(r.SecuritiesCompanyCode ?? r.Code ?? r.證券代號);
    if (!valid(id)) continue;
    if (kind === 'day-tw' || kind === 'day-otc') {
      const mark = r.Suspension ?? r.暫停現股賣出後現款買進當沖註記;
      if (mark != null) rows[id] = { market: kind === 'day-tw' ? '上市' : '上櫃', mark: text(mark) };
    } else if (kind === 'adjust') {
      const start = chipDate(r.ReductionDate), resume = chipDate(r.TradeResumptionDate);
      if (!start || (text(r.TradeResumptionDate) && (!resume || resume < start))) continue;
      const why = Object.entries(reasons).filter(([k]) => text(r[k]) === '○').map(([, v]) => v).join('、');
      (rows[id] ??= { items: [] }).items.push({ start, resume, why });
    } else if (kind === 'sale') {
      const row = { marginLots: num(r.ShortSaleVolume), marginAmount: num(r.ShortSaleAmount), borrowedLots: num(r.SBLVolume), borrowedAmount: num(r.SBLAmount) };
      if (saleOK(row)) rows[id] = row;
    } else if (kind === 'usage') {
      const row = { rank: num(r.Rank), pct: num(r.UsageRatio) };
      if (usageOK(row)) rows[id] = row;
    } else if (kind === 'short') {
      const prev = num(r.SecuritiesBorrowingBalancePreviousDay), q = num(r.SecuritiesBorrowingBalanceOfTheMarketDay);
      if (shares(q) && shares(prev)) rows[id] = { shares: q, change: q - prev };
    } else if (kind === 'foreign') {
      const q = num(r['CurrentlySharesOC/FIHeld']), pct = text(r['PercentageOfSharesOC/FMIHeld']);
      if (shares(q) && /^\d+(?:\.\d+)?%$/.test(pct) && parseFloat(pct) <= 100) rows[id] = { shares: q, pct: parseFloat(pct), note: text(r.Note) };
    }
  }
  return { asOf, rows };
}

const urls = {
  brokers: 'tpex_active_broker_volume', // 11628
  adjust: 'tpex_margin_trading_adjust', // 20208
  'day-otc': 'tpex_securities', // 137680
  'day-tw': 'https://openapi.twse.com.tw/v1/exchangeReport/TWTB4U', // 11661
  fee: 'tpex_intraday_fee', // 17254
  short: 'tpex_margin_sbl', // 11632
  usage: 'tpex_margin_trading_margin_used', // 20212
  sale: 'tpex_short_sell', // 17249
  foreign: 'tpex_3insti_qfii', // 20214
};

// 快取存的是已換好欄名與單位的值。不能再用 num 轉型，否則破損的字串也可能通過。
const topFive = a => Array.isArray(a) && a.length > 0 && a.length <= 5 &&
  a.every((r, i) => Array.isArray(r) && r.length === 2 && typeof r[0] === 'string' && r[0].trim() &&
    shares(r[1]) && (!i || a[i - 1][1] >= r[1])) && new Set(a.map(r => r[0])).size === a.length;
const rowChecks = {
  brokers: r => Number.isSafeInteger(r.rank) && r.rank > 0 && r.rank <= 30 && topFive(r.buy) && topFive(r.sell),
  adjust: r => Array.isArray(r.items) && r.items.length > 0 && r.items.every(x => realDay(x?.start) &&
    (x.resume == null || realDay(x.resume) && x.resume >= x.start) && (x.why == null || typeof x.why === 'string')),
  'day-otc': r => r.market === '上櫃' && typeof r.mark === 'string',
  'day-tw': r => r.market === '上市' && typeof r.mark === 'string',
  fee: r => shares(r.shares) && r.shares > 0 && [r.low, r.weighted, r.high].every(Number.isFinite) &&
    r.low >= 0 && r.low <= r.high && r.weighted >= 0 && r.low <= r.weighted + 1e-6 && r.weighted <= r.high + 1e-6,
  short: r => shares(r.shares) && Number.isSafeInteger(r.change) && shares(r.shares - r.change),
  usage: usageOK,
  sale: saleOK,
  foreign: r => shares(r.shares) && percent(r.pct) && (r.note == null || typeof r.note === 'string'),
};

function validTable(kind, table) {
  const rows = table?.rows;
  if (!realDay(table?.asOf) || !rows || typeof rows !== 'object' || Array.isArray(rows)) return false;
  const entries = Object.entries(rows), ranks = new Set();
  let latest = '';
  for (const [id, row] of entries) {
    if (!valid(id) || !row || typeof row !== 'object' || Array.isArray(row) || !rowChecks[kind](row)) return false;
    if (kind === 'brokers') {
      if (ranks.has(row.rank)) return false;
      ranks.add(row.rank);
    }
    // 只有券差表逐檔存日期。其他表不能讓某一列蓋掉整表的資料日。
    if (kind === 'fee') {
      if (!realDay(row.asOf)) return false;
      if (row.asOf > latest) latest = row.asOf;
    } else if (row.asOf !== undefined && row.asOf !== table.asOf) return false;
  }
  return entries.length > 0 && (kind !== 'fee' || latest === table.asOf);
}

// 上櫃原表直接給日期。無日期的上市表才沿用既有比對法，不把推定日寫到上櫃。
export function marginDay(row, market, inferred, tradingDays) {
  if (!Number.isSafeInteger(row?.bal) || row.bal < 0 || market && row.market && row.market !== market) return null;
  const venue = row.market || market;
  const d = venue === '上櫃' ? row.asOf : venue === '上市' ? inferred : null;
  return d && tradingDays.has(d) ? d : null;
}

// 只用原表明列日期修訂當天資料。上市推定日不能覆蓋歷史，也不能把缺的融券餘額補成零。
export function dailyMargin(row, market, inferred, tradingDays, prev) {
  const date = marginDay(row, market, inferred, tradingDays);
  if (!date || prev?.[0] > date) return null;
  if (prev?.[0] === date) {
    if (row.market !== '上櫃' || row.asOf !== date) return null;
    const short = row.short ?? prev[2] ?? null;
    return row.bal === prev[1] && short === prev[2] ? null : [date, row.bal, short];
  }
  return [date, row.bal, row.short ?? null];
}

export async function chipsOpen(use, raw = {}) {
  const out = {};
  for (const [kind, path] of Object.entries(urls)) {
    const url = path.startsWith('https:') ? path : 'https://www.tpex.org.tw/openapi/v1/' + path;
    const table = await use('chips-' + kind, 6, async () => {
      const parsed = parseChipOpen(kind, await getJSON(url));
      if (!parsed.asOf || !Object.keys(parsed.rows).length) throw new Error('查無可用的籌碼資料');
      return parsed;
    }, data => validTable(kind, data));
    if (!validTable(kind, table)) continue;
    const key = kind.startsWith('day-') ? 'day' : kind;
    for (const [id, row] of Object.entries(table.rows)) {
      const entry = out[id] ??= {}, asOf = row.asOf ?? table.asOf;
      // 轉板期間，兩個交易所可能都還留著這家公司。等知道目前市場才選對應那一筆。
      if (key === 'day' && entry.day && entry.day.market !== row.market) {
        entry.otherDay = { ...row, asOf };
        continue;
      }
      if (!entry[key] || asOf > entry[key].asOf) entry[key] = { ...row, asOf };
    }
  }
  // 20198。舊快取只有前四欄，沒有上櫃資料日就不推測。
  for (const [id, start, end, why, asOf] of haltRows(raw.halts)) {
    if (!asOf) continue;
    const entry = out[id] ??= {};
    if (!entry.halt || asOf > entry.halt.asOf) entry.halt = { asOf, items: [] };
    if (entry.halt.asOf === asOf) entry.halt.items.push({ start, end, why });
  }
  return out;
}
