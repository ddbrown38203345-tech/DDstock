// 只核對有提供的公開欄位。舊資料、來源停更與史料斷月都可能缺項，不拿零補缺值。
import { validActivity } from './activity-open.mjs';
import { isDeepStrictEqual } from 'node:util';
import { realDay, sourceDateOK, taipeiDay } from './open-cache.mjs';
import { reportMonth, reportQuarter } from './company-open.mjs';

const obj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const text = v => typeof v === 'string' && v.trim().length > 0;
const int = Number.isSafeInteger, num = Number.isFinite, count = v => int(v) && v >= 0;
const positive = v => num(v) && v > 0, percent = v => num(v) && v >= 0 && v <= 100;
const marketName = m => ['上市', '上櫃'].includes(m);
const defined = (v, fn) => v == null || fn(v);
const nonempty = a => Array.isArray(a) && a.length > 0;
const day = 864e5;
const monthEnd = d => realDay(d) && new Date(Date.parse(d) + day).getUTCDate() === 1;
const quarterEnd = d => monthEnd(d) && +d.slice(5, 7) % 3 === 0;
const month = (ym, today) => text(ym) && reportMonth(ym) === ym && ym <= today.slice(0, 7);
const quarter = (p, today) => text(p) && /^\d{4}-Q[1-4]$/.test(p) && +p.slice(0, 4) > 1911 && p <= today.slice(0, 4) + '-Q' + Math.ceil(+today.slice(5, 7) / 3);

// 個股明細還會用於配息檢查。只留下已讀的明細和集保週資料，不把整批歷年 K 棒放在記憶體。
export function openFiles(load) {
  const stocks = new Map(), weeks = new Map();
  function read(f, root) {
    if (root != null) return load(f, root);
    if (stocks.has(f)) return stocks.get(f);
    const v = load(f);
    if (/^s\/(?:\d[0-9A-Z]{3,9}|US_[A-Z0-9.-]+)$/.test(f)) stocks.set(f, v);
    if (/^k\/\d[0-9A-Z]{3,9}$/.test(f)) weeks.set(f.slice(2), v?.big);
    return v;
  }
  const readBig = id => weeks.has(id) ? weeks.get(id) : read('k/' + id)?.big;
  function collect(ids, us) {
    for (const id of ids) if (/^\d[0-9A-Z]{3,9}$/.test(id)) {
      read('s/' + id);
      readBig(id);
    }
    for (const r of us) if (/^[A-Z0-9.-]+$/.test(r?.id)) read('s/US_' + r.id);
    return { stocks, weeks };
  }
  return { read, readBig, collect };
}

function calendar(sources, now) {
  const today = taipeiDay(now), map = new Map(), obtained = new Map();
  const validDay = (id, d) => realDay(d) && Date.parse(d) <= now + 8 * 3600e3 + (id === 'chips-day-tw' ? 21 * day : 0);
  const ok = sources == null || Array.isArray(sources) && sources.every(s => {
    if (!obj(s) || !text(s.id) || !/^[\w-]+$/.test(s.id) || map.has(s.id)) return false;
    map.set(s.id, s);
    if (Object.hasOwn(s, 'legacyAt')) return s.legacyAt === 0 && ['stored', 'stale'].includes(s.state) && s.checked === null && sourceDateOK(s.id, s.asOf, 0, now);
    if (s.state === 'empty') return s.asOf == null && s.checked == null;
    if (!['fresh', 'stored', 'stale'].includes(s.state) || !text(s.checked) || !realDay(s.checked.slice(0, 10)) ||
        !/^T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)$/.test(s.checked.slice(10))) return false;
    const stamp = Date.parse(s.checked);
    if (!(stamp > 0) || !sourceDateOK(s.id, s.asOf, stamp, now)) return false;
    obtained.set(s.id, taipeiDay(stamp));
    return true;
  });
  // 券差可早於當期末筆。基金規模日與除息日應落在同月，且不能晚於表的資料日。
  const at = (id, d, mode) => {
    if (!validDay(id, d)) return false;
    const s = map.get(id); if (!s) return true;
    if (!realDay(s.asOf) || d > s.asOf) return false;
    return mode === 'month' ? d.slice(0, 7) === s.asOf.slice(0, 7) : mode === 'last' || d === s.asOf;
  };
  return { ok, today, at, through: id => obtained.get(id) ?? today };
}

function companyOK(s, today) {
  const c = s.company, f = s.fund || {}, p = s.peers;
  const ym = reportMonth(f.ym), period = reportQuarter({ year: f.epsYear, q: f.epsQ });
  if (f.ratioPeriod != null && !quarter(f.ratioPeriod, today)) return false;
  const hasMonth = m => month(m, today) && (!ym || ym === m);
  const hasPeriod = q => quarter(q, today) && (!period || period === q);
  if (s.etf || s.us || !defined(c, obj) || !defined(p, obj)) return false;
  if (c) {
    const { revenue: r, balance: b, directors: d } = c;
    if (![r, b, d].some(obj) && c.profit == null || !defined(c.profit, hasPeriod) || !defined(c.financial, v => typeof v === 'boolean')) return false;
    // 金融業營收可能為負。非金融業負債比也可能超過 100%，要核對分子、分母。
    if (r != null && (!obj(r) || !hasMonth(r.ym) || !['previous', 'yearAgo', 'cum', 'priorCum'].every(k => defined(r[k], num)))) return false;
    if (d != null && (!obj(d) || !month(d.ym, today) || !count(d.held) || !defined(d.pledged, v => count(v) && v <= d.held))) return false;
    if (b != null) {
      const ratio = (a, z, pct) => a == null && z == null || num(a) && a >= 0 && positive(z) && defined(pct, v => num(v) && Math.abs(v - a / z * 100) < 0.001);
      if (!obj(b) || c.financial || !quarter(b.period, today) || !ratio(b.liabilities, b.assets, f.debt) || !ratio(b.currentAssets, b.currentLiabilities, f.cur)) return false;
    }
  }
  if (!p) return true;
  const group = g => obj(g) && marketName(g.market) && (!s.market || s.market === g.market) && text(g.industry) && int(g.count) && g.count > 0;
  const { revenue: r, profit: e } = p;
  return (r != null || e != null) &&
    defined(r, x => group(x) && hasMonth(x.ym) && (!c?.revenue || c.revenue.ym === x.ym) && count(x.base) && count(x.up) && x.up <= x.base && x.base <= x.count) &&
    defined(e, x => group(x) && hasPeriod(x.period) && (!c?.profit || c.profit === x.period) && count(x.gain) && count(x.loss) && x.gain + x.loss <= x.count);
}

const topFive = a => nonempty(a) && a.length <= 5 && a.every((r, i) => Array.isArray(r) && r.length === 2 &&
  text(r[0]) && count(r[1]) && (!i || a[i - 1][1] >= r[1])) && new Set(a.map(r => r[0])).size === a.length;
function chipsOK(s, at, ranks) {
  const x = s.extraChip;
  if (!obj(x) || !marketName(s.market)) return false;
  const checks = {
    brokers: b => {
      const key = b.asOf + '/' + b.rank;
      if (!int(b.rank) || b.rank < 1 || b.rank > 30 || ranks.has(key) || !topFive(b.buy) || !topFive(b.sell)) return false;
      ranks.add(key); return true;
    },
    day: d => d.market === s.market && typeof d.mark === 'string',
    sale: h => [h.marginLots, h.marginAmount, h.borrowedLots, h.borrowedAmount].every(count)
      && (h.marginLots === 0) === (h.marginAmount === 0) && (h.borrowedLots === 0) === (h.borrowedAmount === 0),
    usage: h => int(h.rank) && h.rank > 0 && h.rank <= 20 && percent(h.pct),
    short: h => count(h.shares) && int(h.change) && count(h.shares - h.change),
    foreign: f => count(f.shares) && percent(f.pct) && defined(f.note, v => typeof v === 'string'),
    fee: f => int(f.shares) && f.shares > 0 && [f.low, f.weighted, f.high].every(num) && f.low >= 0 &&
      f.low <= f.high && f.low <= f.weighted + 1e-6 && f.weighted <= f.high + 1e-6,
    adjust: a => nonempty(a.items) && a.items.every(r => realDay(r?.start) && defined(r.resume, d => realDay(d) && d >= r.start) && defined(r.why, v => typeof v === 'string')),
    halt: a => nonempty(a.items) && a.items.every(r => realDay(r?.start) && realDay(r.end) && r.end >= r.start && defined(r.why, v => typeof v === 'string')),
  };
  const keys = Object.keys(checks).filter(k => x[k] != null);
  return keys.length > 0 && keys.every(k => {
    const id = k === 'day' ? (s.market === '上市' ? 'day-tw' : 'day-otc') : k;
    return (k === 'day' || s.market === '上櫃') && obj(x[k]) && at('chips-' + id, x[k].asOf, k === 'fee' ? 'last' : '') && checks[k](x[k]);
  });
}

function weeklyOK(rows, today) {
  if (!Array.isArray(rows)) return false;
  return rows.every((r, i) => {
    // 早期資料只有比例和總戶數。新增的兩項必須成對，零人級距可保留零。
    if (!Array.isArray(r) || ![3, 4, 6].includes(r.length) || !realDay(r[0]) || r[0] > today || i && r[0] <= rows[i - 1][0]) return false;
    if (!percent(r[1]) || !percent(r[2]) || r[2] > r[1]) return false;
    return r.length < 6 ? defined(r[3], count) : r.slice(3).every(count) && r[5] <= r[4] && r[4] <= r[3];
  });
}

export function fundOK(m, at) {
  if (!obj(m)) return false;
  const have = (...keys) => keys.some(k => m[k] != null);
  const size = have('size', 'sizeDay'), fee = have('fee', 'feeDay'), custody = have('custodyDay', 'custody', 'holders', 'holdersChange', 'change', 'changePct');
  if (size && (!count(m.size) || !at('etf-size', m.sizeDay, 'month'))) return false;
  if (fee && (!percent(m.fee) || !monthEnd(m.feeDay) || !at('etf-fee', m.feeDay))) return false;
  if (custody) {
    if (!at('etf-custody', m.custodyDay) || !monthEnd(m.custodyDay) || !have('custody', 'holders')) return false;
    for (const [q, diff] of [[m.custody, m.change], [m.holders, m.holdersChange]]) {
      if (!defined(q, count) || diff != null && (!count(q) || !int(diff) || !count(q - diff))) return false;
    }
    if (m.changePct != null) {
      const prior = m.custody - m.change;
      if (m.change == null || !num(m.changePct) || !(prior > 0) || Math.abs(m.changePct - m.change / prior * 100) > 0.005001) return false;
    }
  }
  const ds = m.dividends;
  if (ds == null) return size || fee || custody;
  const seen = new Set();
  return nonempty(ds) && ds.every(d => {
    if (!obj(d) || !at('etf-div', d.ex, 'month') || !defined(d.pay, v => realDay(v) && v >= d.ex) ||
        !text(d.ccy) || !/^[A-Z]{3}$/.test(d.ccy) || !num(d.amount) || d.amount < 0) return false;
    const k = d.ex + '/' + d.ccy; if (seen.has(k)) return false;
    seen.add(k); return true;
  });
}

export function filingsOK(s, dates, demo) {
  const f = s.statements, seen = new Set();
  const through = dates.through?.('sec-' + s.id) ?? dates.today;
  if (!s.us || !nonempty(f?.rows) || !dates.at('sec-' + s.id, f.asOf) || f.asOf !== f.rows[0]?.end) return false;
  return f.rows.every((r, i) => {
    if (!obj(r) || ![r.start, r.end, r.filed].every(realDay) || r.end > r.filed || r.filed > through || i && r.end > f.rows[i - 1].end) return false;
    if (!count(r.val) || !text(r.form) || !/^10-[QK](?:\/A)?$/.test(r.form)) return false;
    if (!(demo && r.accn == null) && (!text(r.accn) || !/^\d{10}-\d\d-\d{6}$/.test(r.accn))) return false;
    const k = r.start + '/' + r.end; if (seen.has(k)) return false;
    seen.add(k);
    const n = (Date.parse(r.end) - Date.parse(r.start)) / day + 1;
    return r.kind === 'q' ? n >= 80 && n <= 100 : r.kind === 'y' && n >= 350 && n <= 380 && r.form.startsWith('10-K');
  });
}

export function seriesOK(t, key, at) {
  if (!nonempty(t?.rows) || !at('tw-' + key, t.asOf) || t.rows.at(-1)?.[0] !== t.asOf) return false;
  const gdp = key === 'gdp', close = gdp ? quarterEnd : monthEnd;
  const rate = v => num(v) && v >= -100;
  return t.rows.every((r, i) => Array.isArray(r) && r.length === 4 && close(r[0]) && (!i || r[0] > t.rows[i - 1][0])
    && defined(r[1], rate) && r.slice(2).every(v => defined(v, gdp ? positive : rate)))
    && (gdp ? rate(t.rows.at(-1)[1]) : t.rows.at(-1).slice(2).every(rate));
}

// 一次彙總各種問題，指出出錯代號。沒有該來源的舊站檔案不要求補齊。
export function verifyOpen({ market, macro, activity, etfs = [], stocks = new Map(), weeks = new Map(), now = Date.now() }) {
  const dates = calendar(market?.sources, now), errors = [], ranks = new Set(), monthly = new Map();
  const check = (ok, note) => { if (!ok) errors.push(note); };
  check(dates.ok, '公開來源狀態或資料日');
  if (Array.isArray(market?.sources)) for (const s of market.sources) {
    if (typeof s?.id !== 'string' || !s.id.startsWith('market-') || s.state === 'empty') continue;
    const kind = s.id.slice(7);
    check(market.activity === true && obj(activity?.[kind]), '法人與券商缺少 ' + kind);
  }
  if (market?.activity || activity) {
    check(obj(activity) && Object.keys(activity).length > 0, '法人與券商補充表');
    for (const [kind, table] of Object.entries(activity || {})) {
      check(validActivity(kind, table) && dates.at('market-' + kind, table.asOf), '法人與券商 ' + kind);
    }
  }
  for (const k of ['money', 'gdp']) if (macro?.[k] != null) check(seriesOK(macro[k], k, dates.at), k === 'money' ? '貨幣月表' : 'GDP 季表');
  for (const r of etfs) {
    if (r.priceDay != null) check(realDay(r.priceDay) && r.priceDay <= dates.today, r.id + ' ETF 行情日');
    if (r.monthly != null) check(fundOK(r.monthly, dates.at), r.id + ' ETF 月表');
    monthly.set(r.id, r.monthly);
  }
  for (const [path, s] of stocks) {
    const id = path.slice(2);
    if (s?.company != null || s?.peers != null || s?.fund?.ratioPeriod != null) check(companyOK(s, dates.today), id + ' 公司或同業');
    if (s?.margin?.market) {
      const m = s.margin;
      check(marketName(m.market) && (!s.market || s.market === m.market) && (m.market === '上市' ? m.asOf == null : realDay(m.asOf) && m.asOf <= dates.today)
        && [m.bal, m.prev, m.short, m.limit].every(v => defined(v, count)), id + ' 融資餘額、限額或市場別');
    }
    if (Array.isArray(s?.exdiv)) check(s.exdiv.every(e => realDay(e?.date) && (!e.pending || e.cash == null)), id + ' 除權息日期或待公告金額');
    if (s?.extraChip != null) check(chipsOK(s, dates.at, ranks), id + ' 個股籌碼');
    if (s?.statements != null) check(id === 'US_' + s.id && filingsOK(s, dates, market?.demo), id + ' 美國申報');
    if (s?.monthly != null) check(s.etf && fundOK(s.monthly, dates.at), id + ' 個股月表');
    if (monthly.has(id)) check(isDeepStrictEqual(s?.monthly ?? null, monthly.get(id) ?? null), id + ' ETF 專區和個股月表不同');
  }
  const latest = market?.big;
  if (latest != null) check(realDay(latest) && latest <= dates.today, '集保資料日');
  for (const [id, values] of weeks) if (values != null) check(weeklyOK(values, latest ?? dates.today), id + ' 集保分級');
  return errors;
}
