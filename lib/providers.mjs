// 免費資料源的抓取與解析。證交所／櫃買欄位對照參考了 EquiLens（MIT，https://github.com/wakin61043/tw-trading-dashboard）。
// 來源：證交所與櫃買中心的 OpenAPI、集保開放資料、FinMind API；長期日 K 與國際指數用 Yahoo Finance（沒有官方開放介面，只適合個人使用）。
// 證交所網站（www、mis 開頭的網址）的使用條款禁止用程式自動下載，所以這裡不抓；要看盤中報價時由畫面連到官方網頁。
import { getJSON, getText } from './http.mjs';
import { INDUSTRY } from './universe.mjs';
import { fmURL, parseInstStock, parseTotalInst, parseMarginHist, parseRevHist, parseFinHist } from '../web/core/finmind.js';
export { parseInstStock, parseTotalInst, parseMarginHist, parseRevHist, parseFinHist };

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
  // 還在交易中的最後一根不是收盤價，先拿掉；匯率全天交易，保留最新值
  const now = r.meta?.currentTradingPeriod?.regular, lastT = r.timestamp.at(-1); if (now && r.meta.instrumentType !== 'CURRENCY' && out.length > 1 && lastT >= now.start && Date.now() / 1000 < now.end) { out.pop(); a.pop(); }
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

// ── 三大法人個股買賣超（單位：股）──
// 上櫃：櫃買中心 OpenAPI，一次拿到全部上櫃股票最新一日 → { date, rows: { 代號: [外資, 投信, 自營] } }
export function parseInstOTC(rows) {
  const m = {}; let date = null;
  for (const r of rows) { const id = code(r.SecuritiesCompanyCode); if (!isKnown(id)) continue; date ??= rocDate(r.Date); const v = re => num(pick(r, re)) || 0; m[id] = [v(/^Foreign\s*Investors\s*Include\s*Mainland\s*Area\s*Investors\s*-\s*Difference$/i), v(/^SecuritiesInvestmentTrustCompanies-Difference$/i), v(/^Dealers\s*-\s*Difference$/i)]; }
  return { date, rows: m };
}
export const instOTC = async () => parseInstOTC(await getJSON(TP + 'tpex_3insti_daily_trading'));
// 上市（以及上櫃的歷史）：FinMind 逐檔查詢 → [[日期, 外資, 投信, 自營], …]
export const instStock = async (id, from) => parseInstStock(await finmind('TaiwanStockInstitutionalInvestorsBuySell', { data_id: id, start_date: from }));
// 單檔日成交（官方資料整理），用來補 Yahoo 漏掉的日子 → [[日期, 開, 高, 低, 收, 量], …]
export const priceStock = async (id, from) => (await finmind('TaiwanStockPrice', { data_id: id, start_date: from })).filter(r => r.close > 0 && r.open > 0).map(r => [r.date, r.open, r.max, r.min, r.close, r.Trading_Volume]);
// 融資融券歷史（張）→ [[日期, 融資餘額, 融券餘額], …]
export const marginHist = async (id, from) => parseMarginHist(await finmind('TaiwanStockMarginPurchaseShortSale', { data_id: id, start_date: from }));
// 月營收歷史（元）→ [[年*100+月, 營收], …]
export const revHist = async (id, from) => parseRevHist(await finmind('TaiwanStockMonthRevenue', { data_id: id, start_date: from }));
// 單季損益歷史（元）→ [[年*10+季, 營收, 毛利, 營業利益, 稅後淨利, EPS], …]
export const finHist = async (id, from) => parseFinHist(await finmind('TaiwanStockFinancialStatements', { data_id: id, start_date: from }));

// ── FinMind（免費；有 FINMIND_TOKEN 時額度較高）──
export async function finmind(dataset, params) {
  const token = process.env.FINMIND_TOKEN, b = await getJSON(fmURL(dataset, params), { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (b.status !== 200 || !Array.isArray(b.data)) throw new Error(`FinMind ${dataset}：${b.msg || '格式錯誤'}`); return b.data;
}
// 證交所當月每日指數與成交值（官方、免金鑰）→ [日期, 開, 高, 低, 收, 成交值]
export function parseIndexMonth(hist, trade) { const a = Object.fromEntries(trade.map(r => [r.Date, num(r.TradeValue)])); return hist.map(r => [rocDate(r.Date), num(r.OpeningIndex), num(r.HighestIndex), num(r.LowestIndex), num(r.ClosingIndex), a[r.Date] || 0]).filter(r => r[0] && r[4] > 0); }
export const indexMonth = async () => parseIndexMonth(await getJSON(TW + 'indicesReport/MI_5MINS_HIST'), await getJSON(TW + 'exchangeReport/FMTQIK'));
// 交易日曆（含未來日期；證交所的休市日清單在年底只剩隔年，會漏掉今年最後幾天）
export const tradingDates = async () => (await finmind('TaiwanStockTradingDate', { start_date: new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10) })).map(r => r.date).sort();
export const taiex = async from => (await finmind('TaiwanStockPrice', { data_id: 'TAIEX', start_date: from })).map(r => [r.date, r.open, r.max, r.min, r.close, r.Trading_money]).filter(r => r[4] > 0);
// 三大法人整體買賣超（元）
export const totalInst = async from => parseTotalInst(await finmind('TaiwanStockTotalInstitutionalInvestors', { start_date: from }));
export function parseTotalMargin(rows) { const m = {}; for (const r of rows) if (r.name === 'MarginPurchaseMoney') m[r.date] = r.TodayBalance; return m; }
export const totalMargin = async from => parseTotalMargin(await finmind('TaiwanStockTotalMarginPurchaseShortSale', { start_date: from }));
export function parseFutures(rows) { const m = {}; for (const r of rows) if (/外資/.test(r.institutional_investors)) m[r.date] = r.long_open_interest_balance_volume - r.short_open_interest_balance_volume; return m; }
export const futures = async from => parseFutures(await finmind('TaiwanFuturesInstitutionalInvestors', { data_id: 'TX', start_date: from }));

// 櫃買指數（FinMind 長歷史）→ 與 taiex 相同格式
export const otcIndex = async from => (await finmind('TaiwanStockPrice', { data_id: 'TPEx', start_date: from })).map(r => [r.date, r.open, r.max, r.min, r.close, r.Trading_money]).filter(r => r[4] > 0);

// ── 財務體質 ──
// 毛利率、營業利益率、稅後純益率（最新一季累計，%）
export function parseRatios(rows) { const m = {}; for (const r of rows) { const id = code(pick(r, /公司代號|CompanyCode/)); if (isStock(id)) m[id] = { gm: num(pick(r, /^毛利率/)), om: num(pick(r, /^營業利益率/)), nm: num(pick(r, /^稅後純益率/)) }; } return m; }
export const ratios = async () => parseRatios([...await getJSON(TW + 'opendata/t187ap17_L'), ...await getJSON(TP + 'mopsfin_187ap17_O')]);
// 負債比、流動比（最新一季，%）與每股淨值；金融業的報表格式不同，不適用這兩項
export function parseBalance(rows) { const m = {}; for (const r of rows) { const id = code(pick(r, /公司代號|CompanyCode/)); if (!isStock(id)) continue; const a = num(r['資產總計']), l = num(r['負債總計']), ca = num(r['流動資產']), cl = num(r['流動負債']); m[id] = { debt: a > 0 && l != null ? l / a * 100 : null, cur: cl > 0 && ca != null ? ca / cl * 100 : null, bvps: num(r['每股參考淨值']) }; } return m; }
export const balance = async () => parseBalance([...await getJSON(TW + 'opendata/t187ap07_L_ci'), ...await getJSON(TP + 'mopsfin_t187ap07_O_ci')]);
// 董監事持股設質比率（%）。來源把同一級距的公司寫在同一格："3040      遠見  99.36\r\n…"
export function parsePledge(rows) { const m = {}; for (const r of rows) for (const l of String(pick(r, /公司名稱|CompanyName/) || '').split(/\r?\n/)) { const x = /^\s*(\d{4})\s+\S+.*?([\d.]+)\s*$/.exec(l); if (x) m[x[1]] = +x[2]; } return m; }
export const pledge = async () => parsePledge([...await getJSON(TW + 'opendata/t187ap09_L'), ...await getJSON(TP + 'mopsfin_t187ap09_O')]);

// ── 交易所風險警示 ──
const CN = { 零: 0, 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
export const cnNum = s => { if (/^\d+$/.test(s)) return +s; const m = /^([一二兩三四五六七八九]?)(十?)([一二三四五六七八九]?)$/.exec(s); return !m || !s ? null : m[2] ? (m[1] ? CN[m[1]] : 1) * 10 + (m[3] ? CN[m[3]] : 0) : CN[s] ?? null; };
const period = s => { const d = String(s || '').split(/[~～-]/).map(x => rocDate(x)); return d.length === 2 && d[0] && d[1] ? d : null; };
const gapMin = s => { const m = /約每\s*([\d零一二兩三四五六七八九十]+)\s*分鐘/.exec(String(s || '')); return m ? cnNum(m[1]) : null; };
// → { 代號: [{ k: 種類, from, to, min, note }] }；種類：punish 處置、near 快被處置、notice 注意、alter 變更交易（全額交割）、stop 停止交易
export function parseFlags({ punishL = [], punishO = [], noticeL = [], noticeO = [], nearL = [], nearO = [], alterL = [], modeO = [] }) {
  const m = {}, put = (id, f) => { id = code(id); if (!isKnown(id)) return; const l = m[id] ??= [], same = l.find(x => x.k === f.k); if (!same) l.push(f); else if (f.to && f.to > (same.to || '')) Object.assign(same, f); };
  for (const r of punishL) { const p = period(r.DispositionPeriod); if (p) put(r.Code, { k: 'punish', from: p[0], to: p[1], min: gapMin(r.Detail) }); }
  for (const r of punishO) { const p = period(r.DispositionPeriod); if (p) put(r.SecuritiesCompanyCode, { k: 'punish', from: p[0], to: p[1], min: gapMin(r.DisposalCondition) }); }
  for (const r of noticeL) put(r.Code, { k: 'notice', from: rocDate(r.Date), note: String(r.TradingInfoForAttention || '').trim().slice(0, 160) });
  for (const r of noticeO) put(r.SecuritiesCompanyCode, { k: 'notice', from: rocDate(r.Date), note: String(r.TradingInformation || '').trim().slice(0, 160) });
  for (const r of nearL) put(r.Code, { k: 'near' }); for (const r of nearO) put(r.SecuritiesCompanyCode, { k: 'near' });
  for (const r of alterL) put(r.Code, { k: 'alter' });
  const Y = v => /[YＹ]/.test(String(v || '')); for (const r of modeO) { if (Y(r.SuspensionOfTrading)) put(r.SecuritiesCompanyCode, { k: 'stop' }); else if (Y(r.AlteredTrading) || Y(r.ManagedStock)) put(r.SecuritiesCompanyCode, { k: 'alter' }); }
  return m;
}
export async function flags() {
  const T = f => getJSON(TW + f), O = f => getJSON(TP + f);
  const [punishL, noticeL, nearL, alterL] = [await T('announcement/punish'), await T('announcement/notice'), await T('announcement/notetrans'), await T('exchangeReport/TWT85U')];
  const [punishO, noticeO, nearO, modeO] = [await O('tpex_disposal_information'), await O('tpex_trading_warning_information'), await O('tpex_trading_warning_note'), await O('tpex_cmode')];
  return parseFlags({ punishL, punishO, noticeL, noticeO, nearL, nearO, alterL, modeO });
}
// 除權息預告 → { 代號: { date, cash, stock, sub, price } }（現金股利元、每股配股、現增認購比率與價格）；同一檔取最近一次
export function parseExDiv(l, o) {
  const m = {}, put = (id, x) => { id = code(id); if (!isKnown(id) || !x.date) return; (m[id] ??= []).push(x); };
  for (const r of l) put(r.Code, { date: rocDate(r.Date), cash: num(r.CashDividend), stock: num(r.StockDividendRatio) || 0, sub: num(r.SubscriptionRatio) || 0, price: num(r.SubscriptionPricePerShare) || 0 });
  for (const r of o) put(r.SecuritiesCompanyCode, { date: rocDate(r.ExRrightsExDividendDate), cash: num(r.CashDividend), stock: num(r.StockDividendRatio) || 0, sub: num(r.SubscriptionRatioToNewSharesIssued) || 0, price: num(r.SubscriptionPricePerShare) || 0 });
  for (const k in m) m[k].sort((a, b) => a.date < b.date ? -1 : 1); return m;
}
export const exDiv = async () => parseExDiv(await getJSON(TW + 'exchangeReport/TWT48U_ALL'), await getJSON(TP + 'tpex_exright_prepost'));
// 內部人申報轉讓：只留可能在市場上賣出的方式；信託、贈與不算
export function parseInsider(rows) { const m = {}; for (const r of rows) { const id = code(pick(r, /公司代號|CompanyCode/)), how = String(pick(r, /轉讓方式$/) || ''); if (!isStock(id) || !how || /信託|贈與|洽特定/.test(how)) continue; const sh = num(pick(r, /^預定轉讓總股數-自有持股/)) || 0; if (!sh) continue; const t = m[id] ??= { shares: 0, who: [] }; t.shares += sh; const w = String(pick(r, /身分$/) || '').trim(); if (w && !t.who.includes(w)) t.who.push(w); } return m; }
export const insider = async () => parseInsider([...await getJSON(TW + 'opendata/t187ap12_L'), ...await getJSON(TP + 'mopsfin_t187ap12_O')]);
// 集保戶股權分散表（每週）→ { date, rows: { 代號: [400 張以上 %, 1000 張以上 %, 股東人數] } }
export function parseTDCC(csv) {
  const m = {}; let date = null;
  for (const l of csv.replace(/^\uFEFF/, '').split(/\r?\n/).slice(1)) { const [d, id0, lv, people, , pct] = l.split(','), id = code(id0); if (!isKnown(id) || !pct) continue; date ??= `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`; const t = m[id] ??= [0, 0, 0], k = +lv, p = +pct || 0; if (k >= 12 && k <= 15) t[0] += p; if (k === 15) t[1] += p; if (k === 17) t[2] = num(people) || 0; }
  for (const k in m) { m[k][0] = Math.round(m[k][0] * 100) / 100; m[k][1] = Math.round(m[k][1] * 100) / 100; } return { date, rows: m };
}
export const tdcc = async () => parseTDCC(await getText('https://opendata.tdcc.com.tw/getOD.ashx?id=1-5'));
