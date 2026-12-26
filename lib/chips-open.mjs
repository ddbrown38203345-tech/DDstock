// 個股籌碼的官方開放資料。日期各自保留，名單的適用日和交易日不必相同。
// 政府資料開放授權條款第 1 版，資料集編號見下方。停券沿用行事曆抓回來的同一份。
import { getJSON } from './http.mjs';
import { num, chipDate, parseActiveBrokers } from './providers.mjs';

const text = v => String(v ?? '').trim();
const shares = v => Number.isSafeInteger(v) && v >= 0;
const valid = id => /^\d{4,6}[A-Z]?$/.test(id);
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
      const values = [r.ShortSaleVolume, r.ShortSaleAmount, r.SBLVolume, r.SBLAmount].map(v => num(v));
      if (values.every(shares)) {
        const [marginLots, marginAmount, borrowedLots, borrowedAmount] = values;
        if ((marginLots === 0) !== (marginAmount === 0) || (borrowedLots === 0) !== (borrowedAmount === 0)) continue;
        rows[id] = { marginLots, marginAmount, borrowedLots, borrowedAmount };
      }
    } else if (kind === 'usage') {
      const rank = num(r.Rank), pct = num(r.UsageRatio);
      if (Number.isSafeInteger(rank) && rank > 0 && rank <= 20 && Number.isFinite(pct) && pct >= 0 && pct <= 100) rows[id] = { rank, pct };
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
    });
    if (!table) continue;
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
  for (const [id, start, end, why, asOf] of raw.halts || []) {
    if (!asOf || !valid(id) || !start || end < start) continue;
    const entry = out[id] ??= {};
    if (!entry.halt || asOf > entry.halt.asOf) entry.halt = { asOf, items: [] };
    if (entry.halt.asOf === asOf) entry.halt.items.push({ start, end, why });
  }
  return out;
}
