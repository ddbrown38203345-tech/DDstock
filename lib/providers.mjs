// 免費資料源的抓取與解析。證交所／櫃買欄位對照參考了 EquiLens（MIT，https://github.com/wakin61043/tw-trading-dashboard）。
import { getJSON } from './http.mjs';
import { INDUSTRY } from './universe.mjs';

export const num = v => { if (v == null) return null; const s = String(v).replace(/<[^>]*>/g, '').replace(/[,+\s]/g, ''); if (!s || /^-+$/.test(s) || /^(N\/A|除.*|X.*)$/i.test(s)) return null; const n = Number(s); return Number.isFinite(n) ? n : null; };
export const rocDate = s => { const m = /^(\d{2,4})[/.]?(\d{2})[/.]?(\d{2})$/.exec(String(s ?? '').trim()); if (!m) return null; const y = Number(m[1]); return `${y < 1911 ? y + 1911 : y}-${m[2]}-${m[3]}`; };
export const ymd = d => d.replace(/-/g, '');
const code = v => String(v ?? '').trim();
const isStock = id => /^[1-9]\d{3}$/.test(id);
const isKnown = id => isStock(id) || /^00\d{2,4}[A-Z]?$/.test(id);
// 欄位名稱在上市／上櫃之間不一致，用關鍵字找
const pick = (r, ...res) => { for (const re of res) for (const k in r) if (re.test(k)) return r[k]; return undefined; };

// ── Yahoo 日 K ──
export function parseYahoo(body) {
  const r = body?.chart?.result?.[0]; if (!r?.timestamp) return null;
  const q = r.indicators.quote[0], adj = r.indicators.adjclose?.[0]?.adjclose, off = r.meta?.gmtoffset ?? 0, out = [], a = [];
  r.timestamp.forEach((t, i) => {
    const c = q.close[i]; if (!(c > 0)) return;
    const d = new Date((t + off) * 1000).toISOString().slice(0, 10), o = q.open[i] > 0 ? q.open[i] : c, h = Math.max(q.high[i] || c, o, c), l = Math.min(q.low[i] > 0 ? q.low[i] : c, o, c);
    const row = [d, o, h, l, c, q.volume?.[i] || 0], ac = adj?.[i] > 0 ? adj[i] : c;
    if (out.length && out.at(-1)[0] === d) { out[out.length - 1] = row; a[a.length - 1] = ac; } else { out.push(row); a.push(ac); }
  });
  return { bars: out, adj: a, name: r.meta?.shortName || '', currency: r.meta?.currency };
}
export async function yahoo(symbol, years = 10) {
  const p2 = Math.floor(Date.now() / 1000), p1 = p2 - Math.round(years * 365.25 * 86400);
  const x = parseYahoo(await getJSON(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?period1=${p1}&period2=${p2}&interval=1d&events=div%2Csplit`));
  if (!x) throw new Error(`Yahoo 沒有 ${symbol} 的資料`); return x;
}

// ── 證交所／櫃買 OpenAPI（全市場最新一日）──
const TW = 'https://openapi.twse.com.tw/v1/', TP = 'https://www.tpex.org.tw/openapi/v1/';
export const parseList = (l, o) => [
  ...l.map(r => ({ id: code(r['公司代號']), name: code(r['公司簡稱']), industry: INDUSTRY[code(r['產業別'])] || '其他', market: '上市' })),
  ...o.map(r => ({ id: code(r.SecuritiesCompanyCode), name: code(r.CompanyAbbreviation), industry: INDUSTRY[code(r.SecuritiesIndustryCode)] || '其他', market: '上櫃' })),
].filter(r => isStock(r.id));
export const list = async () => parseList(await getJSON(TW + 'opendata/t187ap03_L'), await getJSON(TP + 'mopsfin_t187ap03_O', { timeout: 150000 }));

export function parseQuotes(l, o) {
  const q = {};
  for (const r of l) { const id = code(r.Code), c = num(r.ClosingPrice); if (isKnown(id) && c > 0) q[id] = { date: rocDate(r.Date), name: code(r.Name), o: num(r.OpeningPrice) || c, h: num(r.HighestPrice) || c, l: num(r.LowestPrice) || c, c, v: num(r.TradeVolume) || 0, amt: num(r.TradeValue) || 0, chg: num(r.Change), mk: '上市' }; }
  for (const r of o) { const id = code(r.SecuritiesCompanyCode), c = num(r.Close); if (isKnown(id) && c > 0) q[id] = { date: rocDate(r.Date), name: code(r.CompanyName), o: num(r.Open) || c, h: num(r.High) || c, l: num(r.Low) || c, c, v: num(r.TradingShares) || 0, amt: num(r.TransactionAmount) || 0, chg: num(r.Change), mk: '上櫃' }; }
  return q;
}
export const quotes = async () => parseQuotes(await getJSON(TW + 'exchangeReport/STOCK_DAY_ALL'), await getJSON(TP + 'tpex_mainboard_quotes'));

export function parseValuation(l, o) {
  const m = {};
  for (const r of l) m[code(r.Code)] = { pe: num(r.PEratio), pb: num(r.PBratio), yield: num(r.DividendYield) };
  for (const r of o) m[code(r.SecuritiesCompanyCode)] = { pe: num(r.PriceEarningRatio), pb: num(r.PriceBookRatio), yield: num(r.YieldRatio) };
  for (const k in m) if (!(m[k].pe > 0)) m[k].pe = null;
  return m;
}
export const valuation = async () => parseValuation(await getJSON(TW + 'exchangeReport/BWIBBU_ALL'), await getJSON(TP + 'tpex_mainboard_peratio_analysis'));

// 月營收（來源單位：千元 → 元）
export function parseRevenue(rows) {
  const m = {};
  for (const r of rows) { const id = code(pick(r, /公司代號|CompanyCode/)); if (!isStock(id)) continue; const k = v => v == null ? null : v * 1000; m[id] = { ym: code(pick(r, /資料年月/)), rev: k(num(pick(r, /^營業收入-當月營收/))), yoy: num(pick(r, /^營業收入-去年同月增減/)), mom: num(pick(r, /^營業收入-上月比較增減/)), cum: k(num(pick(r, /當月累計營收/))), cumYoY: num(pick(r, /累計營業收入-前期比較增減/)) }; }
  return m;
}
export const revenue = async () => parseRevenue([...await getJSON(TW + 'opendata/t187ap05_L'), ...await getJSON(TP + 'mopsfin_t187ap05_O')]);

// 最新一季的累計損益（來源單位：千元 → 元）
export function parseEps(rows) {
  const m = {};
  for (const r of rows) {
    const id = code(pick(r, /公司代號|CompanyCode/)); if (!isStock(id)) continue; const k = v => v == null ? null : v * 1000;
    const op = k(num(pick(r, /^營業利益/))), non = k(num(pick(r, /營業外收入及支出/)));
    m[id] = { year: num(pick(r, /年度|^Year$/)), q: num(pick(r, /季別|^Season$/)), eps: num(pick(r, /每股盈餘/)), sales: k(num(pick(r, /^營業收入/))), opIncome: op, preTax: op == null || non == null ? null : op + non, netIncome: k(num(pick(r, /稅後淨利/))) };
  }
  return m;
}
export const eps = async () => parseEps([...await getJSON(TW + 'opendata/t187ap14_L'), ...await getJSON(TP + 'mopsfin_t187ap14_O')]);

// 個股融資（張）
export function parseMargin(l, o) {
  const m = {};
  for (const r of l) { const id = code(pick(r, /代號/)); if (isKnown(id)) m[id] = { bal: num(r['融資今日餘額']), prev: num(r['融資前日餘額']), limit: num(r['融資限額']), short: num(r['融券今日餘額']) }; }
  for (const r of o) { const id = code(r.SecuritiesCompanyCode); if (isKnown(id)) m[id] = { bal: num(r.MarginPurchaseBalance), prev: num(r.MarginPurchaseBalancePreviousDay), limit: num(r.MarginPurchaseQuota), short: num(r.ShortSaleBalance) }; }
  return m;
}
export const marginStock = async () => parseMargin(await getJSON(TW + 'exchangeReport/MI_MARGN'), await getJSON(TP + 'tpex_mainboard_margin_balance'));

// 公司當日重大訊息（官方公告）
export function parseNews(rows) { const m = {}; for (const r of rows) { const id = code(pick(r, /公司代號|CompanyCode/)); if (!id) continue; (m[id] ??= []).push({ date: rocDate(pick(r, /發言日期/)), title: String(pick(r, /^主旨/) ?? '').replace(/\s+/g, ' ').trim().slice(0, 160) }); } return m; }
export const news = async () => parseNews([...await getJSON(TW + 'opendata/t187ap04_L'), ...await getJSON(TP + 'mopsfin_t187ap04_O').catch(() => [])]);

// ── 三大法人個股買賣超（逐日、全市場，單位：股）→ { 代號: [外資, 投信, 自營] } ──
export function parseInst(tw, tp) {
  const m = {};
  for (const r of tw?.data || []) { const id = code(r[0]); if (isKnown(id)) m[id] = [(num(r[4]) || 0) + (num(r[7]) || 0), num(r[10]) || 0, num(r[11]) || 0]; }
  for (const r of tp?.tables?.[0]?.data || []) { const id = code(r[0]); if (isKnown(id)) m[id] = [num(r[10]) || 0, num(r[13]) || 0, num(r[22]) || 0]; }
  return m;
}
export async function inst(date) {
  const [tw, tp] = await Promise.all([
    getJSON(`https://www.twse.com.tw/rwd/zh/fund/T86?date=${ymd(date)}&selectType=ALLBUT0999&response=json`),
    getJSON(`https://www.tpex.org.tw/www/zh-tw/insti/dailyTrade?type=Daily&sect=EW&date=${date.replace(/-/g, '%2F')}&response=json`),
  ]);
  return tw?.data?.length && tp?.tables?.[0]?.data?.length ? parseInst(tw, tp) : null;
}
// 備援：FinMind 逐檔查詢 → { 日期: [外資, 投信, 自營] }
export async function instStock(id, from) {
  const m = {}; for (const r of await finmind('TaiwanStockInstitutionalInvestorsBuySell', { data_id: id, start_date: from })) { const d = m[r.date] ??= [0, 0, 0], n = r.buy - r.sell; if (/^Foreign/.test(r.name)) d[0] += n; else if (/Trust/.test(r.name)) d[1] += n; else if (/^Dealer/.test(r.name)) d[2] += n; } return m;
}

// ── FinMind（免費；有 FINMIND_TOKEN 時額度較高）──
export async function finmind(dataset, params) {
  const token = process.env.FINMIND_TOKEN, u = new URL('https://api.finmindtrade.com/api/v4/data'); u.search = new URLSearchParams({ dataset, ...params });
  const b = await getJSON(u.href, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (b.status !== 200 || !Array.isArray(b.data)) throw new Error(`FinMind ${dataset}：${b.msg || '格式錯誤'}`); return b.data;
}
// 證交所當月每日指數與成交值（官方、免金鑰）→ [日期, 開, 高, 低, 收, 成交值]
export function parseIndexMonth(hist, trade) { const a = Object.fromEntries(trade.map(r => [r.Date, num(r.TradeValue)])); return hist.map(r => [rocDate(r.Date), num(r.OpeningIndex), num(r.HighestIndex), num(r.LowestIndex), num(r.ClosingIndex), a[r.Date] || 0]).filter(r => r[0] && r[4] > 0); }
export const indexMonth = async () => parseIndexMonth(await getJSON(TW + 'indicesReport/MI_5MINS_HIST'), await getJSON(TW + 'exchangeReport/FMTQIK'));
// 交易日曆（含未來日期；證交所的休市日清單在年底只剩隔年，會漏掉今年最後幾天）
export const tradingDates = async () => (await finmind('TaiwanStockTradingDate', { start_date: new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10) })).map(r => r.date).sort();
export const taiex = async from => (await finmind('TaiwanStockPrice', { data_id: 'TAIEX', start_date: from })).map(r => [r.date, r.open, r.max, r.min, r.close, r.Trading_money]).filter(r => r[4] > 0);
// 三大法人整體買賣超（元）
export function parseTotalInst(rows) { const m = {}; for (const r of rows) { const d = m[r.date] ??= { f: 0, t: 0, d: 0 }, n = r.buy - r.sell; if (/^Foreign/.test(r.name)) d.f += n; else if (/Trust/.test(r.name)) d.t += n; else if (/^Dealer/.test(r.name)) d.d += n; } return m; }
export const totalInst = async from => parseTotalInst(await finmind('TaiwanStockTotalInstitutionalInvestors', { start_date: from }));
export function parseTotalMargin(rows) { const m = {}; for (const r of rows) if (r.name === 'MarginPurchaseMoney') m[r.date] = r.TodayBalance; return m; }
export const totalMargin = async from => parseTotalMargin(await finmind('TaiwanStockTotalMarginPurchaseShortSale', { start_date: from }));
export function parseFutures(rows) { const m = {}; for (const r of rows) if (/外資/.test(r.institutional_investors)) m[r.date] = r.long_open_interest_balance_volume - r.short_open_interest_balance_volume; return m; }
export const futures = async from => parseFutures(await finmind('TaiwanFuturesInstitutionalInvestors', { data_id: 'TX', start_date: from }));

// ── 盤中即時（證交所基本市況報導，約 5 秒更新；只有本機伺服器會用）──
export function parseMis(b) {
  return (b?.msgArray || []).map(r => { const y = num(r.y), bid = num(String(r.b || '').split('_')[0]), ask = num(String(r.a || '').split('_')[0]), z = num(r.z) ?? bid ?? ask; return { id: r.c, name: r.n, price: z, prev: y, open: num(r.o), high: num(r.h), low: num(r.l), vol: num(r.v), time: r.t, date: r.d, chg: z && y ? (z / y - 1) * 100 : null, est: num(r.z) == null, bids: String(r.b || '').split('_').filter(Boolean).map(num), asks: String(r.a || '').split('_').filter(Boolean).map(num), bv: String(r.g || '').split('_').filter(Boolean).map(num), av: String(r.f || '').split('_').filter(Boolean).map(num) }; });
}
export const mis = async keys => parseMis(await getJSON(`https://mis.twse.com.tw/stock/api/getStockInfo.jsp?ex_ch=${encodeURIComponent(keys.join('|'))}&json=1&delay=0`, { tries: 1, timeout: 8000 }));
