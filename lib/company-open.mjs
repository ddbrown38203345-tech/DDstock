// 財報年度與營收年月是資料所屬期間。出表日可能不同，不能拿來對期。
const year = v => {
  const t = String(v ?? '').trim();
  if (/^\d{2,3}$/.test(t) && +t > 0) return 1911 + +t;
  return /^\d{4}$/.test(t) && +t > 1911 ? +t : null;
};
export function reportMonth(v) {
  const m = /^(\d{2,4})[/-]?(0[1-9]|1[0-2])$/.exec(String(v ?? '').trim());
  return m && year(m[1]) ? `${year(m[1])}-${m[2]}` : null;
}
export function reportQuarter(r) {
  return year(r?.year) && /^[1-4]$/.test(String(r.q)) ? `${year(r.year)}-Q${r.q}` : null;
}

// 轉上市時，行情與公司清單可能不同步。包含同一代號在清單中分屬兩市的情況。
function record(map, id, market) {
  if (market) map.set(id, map.has(id) && map.get(id) !== market ? null : market);
}
export function companyMarkets(raw) {
  const current = new Map();
  for (const row of raw.list || []) if (row?.id) record(current, row.id, row.market);
  for (const [id, q] of Object.entries(raw.quotes || {})) record(current, id, q?.mk);
  return current;
}

// 逐表排除市場不符的列，不改原始快取。沒有市場欄的舊資料和既有歷史仍照原方式讀取。
export function marketReports(raw, current = companyMarkets(raw)) {
  const reported = new Map(), keys = ['rev', 'eps', 'balance', 'ratios', 'val', 'marginStock'];
  // 兩份現況資料衝突，或沒有現況且報表彼此矛盾時，不猜目前屬於哪個市場。
  for (const key of keys) for (const [id, row] of Object.entries(raw[key] || {})) record(reported, id, row?.market);
  const d = raw.directors;
  for (const [id, market] of Object.entries(d?.markets || {})) record(reported, id, market);
  const keep = (id, market) => !market || market === (current.has(id) ? current : reported).get(id);
  const out = { ...raw };
  for (const key of keys) if (raw[key]) out[key] = Object.fromEntries(Object.entries(raw[key]).filter(([id, row]) => keep(id, row?.market)));
  if (d?.markets) {
    out.directors = { ...d };
    for (const key of ['rows', 'markets', 'months']) if (d[key]) out.directors[key] = Object.fromEntries(Object.entries(d[key]).filter(([id]) => keep(id, d.markets[id])));
  }
  return out;
}

const numeric = (r, keys) => Object.fromEntries(keys.filter(k => Number.isFinite(r[k])).map(k => [k, r[k]]));
const finance = t => /金融|銀行|保險|證券期貨/.test(t || '');
// s.fund 已經有營收、年增、累計損益與兩個比率。只補期別、比較基期及分子分母。
export function companyOpen(raw, id) {
  if (!raw || !/^[1-9]\d{3}$/.test(id)) return null;
  const meta = Array.isArray(raw.list) ? raw.list.filter(r => r?.id === id) : [], rev = raw.rev?.[id], eps = raw.eps?.[id], b = raw.balance?.[id], d = raw.directors;
  const markets = [...meta.map(r => r.market), raw.quotes?.[id]?.mk, rev?.market, eps?.market, b?.market, d?.markets?.[id]].filter(Boolean);
  if (new Set(markets).size > 1) return null;
  const out = {}, ym = reportMonth(rev?.ym), p = reportQuarter(eps), end = reportQuarter(b);
  if (ym && Number.isFinite(rev.rev)) out.revenue = { ym, ...numeric(rev, ['previous', 'yearAgo', 'cum', 'priorCum']) };
  if (p && [eps.opIncome, eps.netIncome, eps.eps].some(Number.isFinite)) out.profit = p;
  const fin = [...meta, eps, rev].some(r => finance(r?.industry));
  if (fin) out.financial = true;
  if (!fin && end && [b.cur, b.debt].some(Number.isFinite)) out.balance = { period: end, ...numeric(b, ['assets', 'liabilities', 'currentAssets', 'currentLiabilities']) };
  const row = d?.rows?.[id], month = reportMonth(d?.months?.[id] ?? d?.ym);
  if (month && Array.isArray(row) && Number.isSafeInteger(row[0]) && row[0] >= 0) {
    const [held, pledged] = row;
    out.directors = { ym: month, held };
    if (Number.isSafeInteger(pledged) && pledged >= 0 && pledged <= held) out.directors.pledged = pledged;
  }
  return out.revenue || out.profit || out.balance || out.directors ? out : null;
}

// 兩份報表各用自己的產業名稱與資料期別。分組只做一次，個股共用家數，百分比由畫面算。
export function industryOpen(raw) {
  const meta = new Map(), monthly = new Map(), quarterly = new Map(), out = {};
  for (const r of Array.isArray(raw?.list) ? raw.list : []) {
    if (!r?.id) continue;
    const old = meta.get(r.id);
    meta.set(r.id, old === null || old && (old.market !== r.market || old.industry !== r.industry) ? null : r);
  }
  for (const id of new Set([...Object.keys(raw?.rev || {}), ...Object.keys(raw?.eps || {})])) {
    const item = meta.get(id), r = raw.rev?.[id], e = raw.eps?.[id];
    if (!/^[1-9]\d{3}$/.test(id) || item === null) continue;
    const markets = [item?.market, raw.quotes?.[id]?.mk, r?.market, e?.market].filter(Boolean), market = markets[0];
    if (!['上市', '上櫃'].includes(market) || markets.some(v => v !== market)) continue;
    // 舊快取沒有報表產業別，才使用公司清單。營收與季報可能採用不同分類。
    const sector = x => String(x?.industry || item?.industry || '').trim();
    const ym = reportMonth(r?.ym), period = reportQuarter(e);
    if (ym && sector(r) && Number.isFinite(r.rev)) {
      const industry = sector(r), key = [market, industry, ym].join('|');
      if (!monthly.has(key)) monthly.set(key, { market, industry, ym, count: 0, base: 0, up: 0 });
      const group = monthly.get(key);
      group.count++;
      if (Number.isFinite(r.yearAgo) && r.yearAgo > 0) {
        group.base++;
        if (r.rev > r.yearAgo) group.up++;
      }
      (out[id] ??= {}).revenue = group;
    }
    if (period && sector(e) && Number.isFinite(e.netIncome)) {
      const industry = sector(e), key = [market, industry, period].join('|');
      if (!quarterly.has(key)) quarterly.set(key, { market, industry, period, count: 0, gain: 0, loss: 0 });
      const group = quarterly.get(key);
      group.count++;
      if (e.netIncome > 0) group.gain++;
      if (e.netIncome < 0) group.loss++;
      (out[id] ??= {}).profit = group;
    }
  }
  return out;
}
