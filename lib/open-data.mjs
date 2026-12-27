// 只在既有的資料更新工作中執行。離線重算和新聞快更都只讀快取。
import { activityOpen } from './activity-open.mjs';
import { chipsOpen } from './chips-open.mjs';
import { etfOpen } from './etf-open.mjs';
import { economyOpen } from './economy-open.mjs';
import { openCache, realDay, taipeiDay } from './open-cache.mjs';
import { filingsOK, fundOK, seriesOK } from './verify-open.mjs';
import { reportMonth, reportQuarter } from './company-open.mjs';

// 欄名改了仍可能有完整的代號和期別。分欄檢查，不能用另一欄的數字頂替。
// 不要求金融業有營業利益、主動式 ETF 有追蹤指數，或董監都有設質股數。
const count = v => Number.isSafeInteger(v) && v >= 0;
const number = Number.isFinite;
function coreValues(key, r) {
  if (key === 'listed') return [/^[1-9]\d{3}$/.test(r.id) && typeof r.name === 'string' && !!r.name.trim()];
  if (key === 'valuation' || key === 'ratios') {
    const fields = (key === 'valuation' ? [r.pe, r.pb, r.yield] : [r.gm, r.om, r.nm]).map(number);
    return [fields.some(Boolean), ...fields];
  }
  if (key === 'revenue') return [number(r.rev)];
  if (key === 'eps') return [number(r.netIncome), number(r.eps)];
  if (key === 'balance') return [number(r.debt) && r.debt >= 0, number(r.cur) && r.cur >= 0];
  if (key === 'directors') return [count(r[0])];
  if (key === 'etf') return [count(r[2]) && r[2] > 0, typeof r[0] === 'string' && !!r[0].trim()];
  // 集保舊版三欄，新增的兩個級距人數要成對出現。
  return [number(r[0]) && number(r[1]) && r[1] >= 0 && r[1] <= r[0] && r[0] <= 100 && count(r[2]) &&
    (r.length === 3 || r.length === 5 && count(r[3]) && count(r[4]) && r[4] <= r[3] && r[3] <= r[2])];
}

// 任一市場整批回退、缺列或缺主要數值，交給既有 cached() 沿用上次完整的表。
export function guardTable(key, next, prev, now = Date.now()) {
  const today = new Date(now + 8 * 3600e3).toISOString().slice(0, 10);
  // 公司名單、估值和財務比率分市場檢查各欄完整性。新比率表另保留累計季度。
  const spot = ['listed', 'valuation', 'ratios'].includes(key);
  const dated = key === 'tdcc/latest' || key === 'etf', monthly = key === 'revenue' || key === 'directors';
  const limit = dated ? today : monthly ? today.slice(0, 7) : today.slice(0, 4) + '-Q' + Math.ceil(+today.slice(5, 7) / 3);
  const fail = () => { throw new Error('資料筆數、期別或主要欄位異常'); };
  const group = () => ({ size: 0, latest: '', valid: [] });
  function summary(t, fresh) {
    const all = group(), groups = { all, 上市: group(), 上櫃: group() };
    const rows = dated || key === 'directors' ? t?.rows : t;
    const d = key === 'tdcc/latest' ? t?.date : t?.at, day = realDay(d) ? d : null;
    for (const [id, r] of Object.entries(rows || {})) {
      const market = key === 'directors' ? t.markets?.[id] : r?.market;
      const date = spot ? (key === 'ratios' ? r?.period : null) : dated ? day : monthly ? reportMonth(key === 'directors' ? t.months?.[id] ?? t.ym : r?.ym) : reportQuarter(r);
      // 原版快取沒有市場別，資產負債表也沒有季別。舊表只比對已知的欄位。
      const split = !dated && (market === '上市' || market === '上櫃');
      if (fresh && (!r || !spot && (!date || date > limit) || !dated && !split)) fail();
      if (fresh && key === 'ratios' && date != null && (typeof date !== 'string' || !/^\d{4}-Q[1-4]$/.test(date) || +date.slice(0, 4) <= 1911 || date > limit)) fail();
      const values = coreValues(key, r || {});
      if (key === 'etf') values.push(!!t.ids?.rows?.[id]);
      for (const g of split ? [all, groups[market]] : [all]) {
        g.size++;
        if (date && date <= limit && date > g.latest) g.latest = date;
        values.forEach((ok, i) => { g.valid[i] = (g.valid[i] || 0) + Number(ok); });
      }
    }
    return groups;
  }
  const current = summary(next, true), baseline = summary(prev, false);
  if (key === 'etf' && next?.ids && next.ids.asOf !== next.at) fail();
  for (const name of dated ? ['all'] : ['all', '上市', '上櫃']) {
    const a = current[name], b = baseline[name];
    if (!a.size || a.size < b.size * 0.65 || a.latest < b.latest) fail();
    // 尚無各市場的舊基準也要攔下整欄缺漏，例如本益比全空會被當成全數虧損。
    if (spot && a.valid.some(n => !n)) fail();
    // 容許個別公司未報或分母為零。第一次至少要有主欄，已有的其他欄也不能整批消失。
    if (a.valid[0] < Math.max(1, Math.floor(a.size * 0.65)) || a.valid.some((n, i) => n < (b.valid[i] || 0) * 0.65)) fail();
  }
  return next;
}

// 先驗證每一個來源，再把多張月表組成個股資料。壞列不能讓其他來源停更，或蓋過上一次的正確資料。
function monthTable(id, table) {
  const { asOf, rows } = table, month = asOf.slice(0, 7);
  if (Array.isArray(rows) || new Date(Date.parse(asOf) + 864e5).getUTCDate() !== 1) return false;
  const inMonth = (_, d) => realDay(d) && d.slice(0, 7) === month;
  const key = k => /^\d{8}[A-Z]?$/.test(k);
  return Object.entries(rows).every(([k, v]) => {
    if (id === 'etf-fee') return /^\d{8}$/.test(k) && fundOK({ feeDay: asOf, fee: v }, inMonth);
    if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
    if (id === 'etf-size') return key(k) && /^TW000[A-Z0-9]{6}\d$/.test(v.isin) && inMonth(null, v.sizeDay)
      && (v.size == null || fundOK({ sizeDay: v.sizeDay, size: v.size }, inMonth));
    if (id === 'etf-div') {
      const fund = k.split('/')[0];
      return key(fund) && k === [fund, v.ex, v.ccy].join('/') && fundOK({ dividends: [v] }, inMonth);
    }
    if (id !== 'etf-custody' || !/^00\d{2,3}[A-Z0-9]?$/.test(k)) return false;
    if (v.base != null && !(Number.isSafeInteger(v.base) && v.base >= 0)) return false;
    return Object.keys(v).every(f => ['base', 'holders', 'custody', 'change', 'changePct'].includes(f))
      && fundOK({ ...v, custodyDay: asOf }, inMonth);
  });
}

export async function collectOpen(raw, opts = {}) {
  const status = [], warnings = opts.warnings || [], use = openCache({ ...opts, status, warnings });
  const fund = (id, hours, load) => use(id, hours, load, table => monthTable(id, table));
  const economic = (id, hours, load) => use(id, hours, load, (table, time) => {
    const at = (key, d) => key === id && realDay(d) && d === table.asOf;
    if (id.startsWith('tw-')) return seriesOK(table, id.slice(3), at);
    return filingsOK({ id: id.slice(4), us: true, statements: table }, { at, today: taipeiDay(time) }, false);
  });
  const [chips, funds, economy, activity] = await Promise.all([
    chipsOpen(use, raw), etfOpen(fund, { ids: raw.etf?.ids }), economyOpen(economic), activityOpen(use, opts.now),
  ]);
  return { status: status.sort((a, b) => a.id.localeCompare(b.id)), chips, funds, activity, ...economy };
}

// 保留相同市場的項目。若股票換市場，不拿舊市場的名單或交易條件誤套。
export function chipFor(entry, market) {
  if (!entry || !['上市', '上櫃'].includes(market)) return null;
  const { day, otherDay, ...otc } = entry;
  const result = market === '上櫃' ? otc : {};
  const match = [day, otherDay].find(d => d?.market === market);
  if (match) result.day = match;
  return Object.keys(result).length ? result : null;
}
